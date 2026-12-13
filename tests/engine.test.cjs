/* Meaningful regression gates for tournament correctness and concurrent commands. */
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../src/engine.js');
let sequence=0;
const admin={role:'admin',uid:'test-admin'};
function send(s,type,payload={},actor=admin,id) {return E.dispatch(s,{id:id || 'test-action-'+(++sequence),type,payload},actor);}
function started(settings={}) {let s=E.demoTournament();if(Object.keys(settings).length){s=send(s,'SET_SETTINGS',{patch:settings,scope:'future'});s=send(s,'PROPOSE_STAGE',{seed:'test'});}return send(s,'START_STAGE',{});}
function result(s,id,winner,extra={},actor=admin) {const st=s.stages.find(st=>st.matches.some(m=>m.id===id)),m=st.matches.find(m=>m.id===id),target=m.kind==='tiebreak'?1:Math.floor(st.rules.bestOf[st.id]/2)+1;return send(s,'MATCH_RESULT',{matchId:id,winner,framesA:winner===m.a?target:0,framesB:winner===m.b?target:0,bankA:0,bankB:0,expectedMatchRevision:m.revision,...extra},actor);}
function finish(s) {let st=s.stages.find(x=>x.id===s.activeStageId);for(const original of st.matches.filter(m=>m.status==='scheduled')){st=s.stages.find(x=>x.id===s.activeStageId);const m=st.matches.find(m=>m.id===original.id),pool=st.pools.find(p=>p.id===m.poolId),winner=pool?(pool.pairIds.indexOf(m.a)<pool.pairIds.indexOf(m.b)?m.a:m.b):m.a;s=result(s,m.id,winner);}return s;}
function cyclePool(s,poolIndex=0,drawCycle=false) {const st=s.stages.find(x=>x.id===s.activeStageId),pool=st.pools[poolIndex],[a,b,c,d]=pool.pairIds;for(const m of st.matches.filter(m=>m.poolId===pool.id)){let winner;if([m.a,m.b].includes(d))winner=m.a===d?m.b:m.a;else if([m.a,m.b].includes(a)&&[m.a,m.b].includes(b))winner=a;else if([m.a,m.b].includes(b)&&[m.a,m.b].includes(c))winner=b;else winner=c;s=result(s,m.id,winner);}return s;}
test('32 profile: exactly eight four-pair pools, one per table and 48 round-one matches',()=>{
  const s=E.demoTournament();assert.equal(s.stages.length,0);assert.equal(s.proposal.id,'R1');assert.equal(s.proposal.pools.length,8);assert.ok(s.proposal.pools.every(p=>p.pairIds.length===4));assert.equal(s.proposal.matches.length,48);assert.equal(new Set(s.proposal.pools.map(p=>p.tableId)).size,8);assert.equal(E.validateProposal(s).ok,true);assert.equal(E.validateState(s).ok,true);
});
test('complete tournament keeps everybody in round two, split top two, eight winners, 103 games',()=>{
  let s=finish(started());assert.equal(s.activeStageId,'R1');assert.equal(s.proposal.id,'R2');const first=s.stages[0];const upper=first.pools.flatMap(p=>E.standings(s,'R1',p.id).slice(0,2).map(r=>r.pairId));assert.deepEqual(new Set(s.proposal.pools.filter(p=>p.division==='upper').flatMap(p=>p.pairIds)),new Set(upper));assert.equal(s.proposal.pools.length,8);assert.equal(s.proposal.pools.filter(p=>p.division==='upper').length,4);assert.equal(s.proposal.pools.filter(p=>p.division==='lower').length,4);assert.equal(new Set(s.proposal.pools.flatMap(p=>p.pairIds)).size,32);assert.equal(s.proposal.matches.length,48);
  s=send(s,'START_STAGE');assert.ok(s.stages[1].pools.every(p=>E.standings(s,'R2',p.id).every(r=>r.points===0)));
  for(const id of ['R2','QF','SF','F']){assert.equal(s.activeStageId,id);s=finish(s);if(id!=='F')s=send(s,'START_STAGE');}
  assert.deepEqual(s.stages.map(st=>st.matches.length),[48,48,4,2,1]);assert.equal(s.stages.reduce((n,st)=>n+st.matches.length,0),103);assert.equal(E.nextStageId(s),null);assert.equal(s.proposal,null);assert.equal(E.tableView(s,'1').status,'finished');assert.equal(s.stages.at(-1).status,'completed');assert.equal(E.validateState(s).ok,true);
});
test('new round is never activated automatically',()=>{const s=finish(started());assert.equal(s.stages.length,1);assert.equal(s.activeStageId,'R1');assert.equal(s.proposal.id,'R2');});
test('loss may earn one bank point; wins and points are distinct',()=>{
  let s=started(),m=s.stages[0].matches[0];s=result(s,m.id,m.a,{bankA:1,bankB:1});const rows=E.standings(s,'R1',m.poolId),a=rows.find(r=>r.pairId===m.a),b=rows.find(r=>r.pairId===m.b);assert.equal(a.won,1);assert.equal(a.points,3);assert.equal(b.won,0);assert.equal(b.lost,1);assert.equal(b.bank,1);assert.equal(b.points,1);assert.throws(()=>result(s,m.id,m.a,{bankB:2,reason:'test'}),{code:'BANK'});
});
test('bank draft does not affect standings until confirmed and match revision prevents stale result',()=>{
  let s=started(),m=s.stages[0].matches[0];const before=structuredClone(s);s=send(s,'MATCH_BANK',{matchId:m.id,side:'b',value:1,expectedMatchRevision:0},{role:'table',tableId:m.tableId});assert.ok(E.standings(s,'R1',m.poolId).every(r=>r.points===0));assert.throws(()=>send(s,'MATCH_RESULT',{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:0}),{code:'CONFLICT'});assert.deepEqual(before.stages[0].matches[0],m);
});
test('independent table actions applied to latest state preserve both results, retries idempotent',()=>{
  let s=started();const a=E.tableView(s,'1').active,b=E.tableView(s,'2').active;const action={id:'duplicate-safe-result',type:'MATCH_RESULT',payload:{matchId:a.id,winner:a.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:0}};s=E.dispatch(s,action,{role:'table',tableId:'1'});s=result(s,b.id,b.b,{}, {role:'table',tableId:'2'});const revision=s.revision;s=E.dispatch(s,action,{role:'table',tableId:'1'});assert.equal(s.revision,revision);assert.equal(s.stages[0].matches.filter(m=>m.status==='completed').length,2);
});
test('table role cannot write other tables, nonactive match, settings or start round; viewer cannot write',()=>{
  const s=started(),m=E.tableView(s,'1').active,queued=E.tableView(s,'1').queue[0];assert.throws(()=>result(s,m.id,m.a,{}, {role:'table',tableId:'2'}),{code:'TABLE_SCOPE'});assert.throws(()=>result(s,queued.id,queued.a,{}, {role:'table',tableId:'1'}),{code:'MATCH_NOT_ACTIVE'});assert.throws(()=>send(s,'SET_SETTINGS',{patch:{winPoints:5}},{role:'table',tableId:'1'}),{code:'FORBIDDEN'});assert.throws(()=>send(s,'START_STAGE',{}, {role:'table',tableId:'1'}),{code:'FORBIDDEN'});assert.throws(()=>result(s,m.id,m.a,{}, {role:'viewer'}),{code:'FORBIDDEN'});
});
test('central-only input blocks table but admin continues; pause blocks tablet',()=>{
  let s=started(),m=E.tableView(s,'1').active;s=send(s,'SET_TABLE',{tableId:'1',patch:{mode:'central'}});assert.throws(()=>result(s,m.id,m.a,{}, {role:'table',tableId:'1'}),{code:'CENTRAL_ONLY'});s=result(s,m.id,m.a);assert.equal(E.tableView(s,'1').completed.length,1);s=send(s,'PAUSE',{tableId:'2',paused:true});m=E.tableView(s,'2').active;assert.throws(()=>result(s,m.id,m.a,{}, {role:'table',tableId:'2'}),{code:'PAUSED'});assert.equal(E.tableView(s,'2').status,'paused');
});
test('prioritizing queued match returns to original skipped schedule afterwards',()=>{
  let s=started(),view=E.tableView(s,'1'),original=view.active,selected=view.queue[2];s=send(s,'PRIORITIZE_MATCH',{matchId:selected.id},{role:'table',tableId:'1'});assert.equal(E.tableView(s,'1').active.id,selected.id);s=result(s,selected.id,selected.a,{}, {role:'table',tableId:'1'});assert.equal(E.tableView(s,'1').active.id,original.id);assert.equal(s.stages[0].matches.find(m=>m.id===selected.id).order,selected.order);
});
test('3-way boundary tie blocks qualification; decider mini-pool adds no ordinary points; cycle remains unresolved',()=>{
  let s=cyclePool(started());const pool=s.stages[0].pools[0];s=finish(s);let issue=E.qualificationIssues(s).find(i=>i.poolId===pool.id);assert.equal(issue.code,'TIE');assert.equal(issue.pairIds.length,3);assert.equal(s.proposal,null);assert.throws(()=>send(s,'PROPOSE_STAGE'),{code:'QUALIFICATION'});
  const before=E.standings(s,'R1',pool.id).map(r=>[r.pairId,r.points,r.played]);s=send(s,'CREATE_TIEBREAK',{stageId:'R1',poolId:pool.id,pairIds:issue.pairIds});const tb=s.stages[0].matches.filter(m=>m.kind==='tiebreak');assert.equal(tb.length,3);const [a,b,c]=issue.pairIds;for(const m of tb){const winner=[m.a,m.b].includes(a)&&[m.a,m.b].includes(b)?a:[m.a,m.b].includes(b)&&[m.a,m.b].includes(c)?b:c;s=result(s,m.id,winner);}
  assert.deepEqual(E.standings(s,'R1',pool.id).map(r=>[r.pairId,r.points,r.played]),before);issue=E.qualificationIssues(s).find(i=>i.poolId===pool.id);assert.equal(issue.code,'TIE');assert.equal(s.proposal,null);
  s=send(s,'RESOLVE_TIE',{stageId:'R1',poolId:pool.id,pairIds:issue.pairIds,orderedPairIds:issue.pairIds,method:'manual',reason:'Wedstrijdleiding heeft aanvullende beslissing genomen'});assert.equal(E.qualificationIssues(s).length,0);assert.equal(s.proposal.id,'R2');
});
test('points precede wins and head-to-head even if bonus makes a lower win total first',()=>{
  let s=started({tieBreakers:['headToHead','playoff']}),pool=s.stages[0].pools[0],[a,b,c,d]=pool.pairIds;
  for(const m of s.stages[0].matches.filter(m=>m.poolId===pool.id)){let winner=[m.a,m.b].includes(a)?a:[m.a,m.b].includes(b)?b:[m.a,m.b].includes(c)?c:d;const banks={bankA:m.a===b?1:0,bankB:m.b===b?1:0};s=result(s,m.id,winner,banks);}
  // a has 6 points; b has 4+3=7, verifying points still precede wins/head-to-head.
  const rows=E.standings(s,'R1',pool.id);assert.equal(rows[0].pairId,b);assert.equal(rows[0].points,7);assert.equal(rows[1].won,3);
});
test('equal points are separated by an explicitly configured head-to-head result',()=>{
  let s=started({tieBreakers:['headToHead','playoff']}),pool=s.stages[0].pools[0],[a,b,c]=pool.pairIds;
  for(const m of s.stages[0].matches.filter(m=>m.poolId===pool.id)){const winner=[m.a,m.b].includes(a)?a:[m.a,m.b].includes(b)?b:c;const bonus=[m.a,m.b].includes(b) && ![m.a,m.b].includes(a);s=result(s,m.id,winner,{bankA:bonus&&m.a===b?1:0,bankB:bonus&&m.b===b?1:0});}
  const rows=E.standings(s,'R1',pool.id);assert.equal(rows[0].pairId,a);assert.equal(rows[0].points,6);assert.equal(rows[1].points,6);assert.equal(rows[0].tied,false);assert.equal(rows[1].tied,false);assert.equal(rows[1].rank,2);
});
test('irrelevant tie wholly within qualified top two does not block split',()=>{
  let s=started();const pool=s.stages[0].pools[0],[a,b,c,d]=pool.pairIds;
  for(const m of s.stages[0].matches.filter(m=>m.poolId===pool.id)){const winner=[m.a,m.b].includes(a)?a:[m.a,m.b].includes(b)?b:c;let bankA=0,bankB=0;if([m.a,m.b].includes(b) && ![m.a,m.b].includes(a)){bankA=m.a===b?1:0;bankB=m.b===b?1:0;}s=result(s,m.id,winner,{bankA,bankB});}
  s=finish(s);const rows=E.standings(s,'R1',pool.id);assert.equal(rows[0].points,6);assert.equal(rows[1].points,6);assert.equal(E.qualificationIssues(s).length,0);assert.equal(s.proposal.id,'R2');
});
test('manual draft editing preserves edits but source correction makes it stale; downstream guard works',()=>{
  let s=finish(started()),draft=structuredClone(s.proposal);[draft.pools[0].pairIds[0],draft.pools[1].pairIds[0]]=[draft.pools[1].pairIds[0],draft.pools[0].pairIds[0]];s=send(s,'UPDATE_PROPOSAL',{proposal:draft});assert.deepEqual(s.proposal.pools[0].pairIds,draft.pools[0].pairIds);const m=s.stages[0].matches[0];s=result(s,m.id,m.winner,{reason:'Controle uitslag',bankA:1});assert.equal(s.proposal.stale,true);assert.deepEqual(s.proposal.pools[0].pairIds,draft.pools[0].pairIds);assert.throws(()=>send(s,'START_STAGE'),{code:'PROPOSAL_INVALID'});s=send(s,'PROPOSE_STAGE');s=send(s,'START_STAGE');assert.throws(()=>result(s,m.id,m.winner,{reason:'Late correctie'}),{code:'DOWNSTREAM_STARTED'});s=send(s,'RESET_FROM_STAGE',{stageId:'R2',confirmation:'R2'});assert.equal(s.stages.length,1);s=result(s,m.id,m.winner,{reason:'Correctie na bewust terugzetten'});assert.equal(s.stages[0].matches[0].revision,m.revision+2);
});
test('proposal validates every pair once and distinct table assignments before start',()=>{
  let s=E.demoTournament(),draft=structuredClone(s.proposal);draft.pools[1].tableId=draft.pools[0].tableId;draft.pools[1].pairIds[0]=draft.pools[0].pairIds[0];s=send(s,'UPDATE_PROPOSAL',{proposal:draft});const v=E.validateProposal(s);assert.equal(v.ok,false);assert.ok(v.errors.some(x=>x.includes('tafel')));assert.ok(v.errors.some(x=>x.includes('koppel')));assert.throws(()=>send(s,'START_STAGE'),{code:'PROPOSAL_INVALID'});
});
test('future scoring settings leave current round unchanged; deliberate current recalculation works',()=>{
  let s=started(),m=s.stages[0].matches[0];s=result(s,m.id,m.a,{bankB:1});s=send(s,'SET_SETTINGS',{patch:{winPoints:4},scope:'future'});assert.equal(E.standings(s,'R1',m.poolId).find(r=>r.pairId===m.a).points,2);s=send(s,'SET_SETTINGS',{patch:{winPoints:4},scope:'current'});assert.equal(E.standings(s,'R1',m.poolId).find(r=>r.pairId===m.a).points,4);s=send(s,'SET_SETTINGS',{patch:{bestOf:{R1:3}},scope:'future'});assert.throws(()=>send(s,'SET_SETTINGS',{patch:{bestOf:{R1:3}},scope:'current'}),{code:'SETTINGS_STRUCTURE'});assert.equal(s.stages[0].rules.bestOf.R1,1);
});
test('best-of and bank rules are validated per stage; wrong score rejected',()=>{
  let s=started({bestOf:{R1:3},bankEnabled:{R1:false}}),m=s.stages[0].matches[0];assert.throws(()=>send(s,'MATCH_RESULT',{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:0}),{code:'FRAMES'});assert.throws(()=>result(s,m.id,m.a,{bankB:1}),{code:'BANK_DISABLED'});s=result(s,m.id,m.a,{framesA:2,framesB:1});assert.equal(s.stages[0].matches[0].framesA,2);
});
test('deciders are one frame without ordinary bonus even when the pool uses best-of-three',()=>{
  let s=finish(cyclePool(started({bestOf:{R1:3}}))),issue=E.qualificationIssues(s).find(i=>i.code==='TIE');s=send(s,'CREATE_TIEBREAK',{stageId:'R1',poolId:issue.poolId,pairIds:issue.pairIds});const m=s.stages[0].matches.find(m=>m.kind==='tiebreak');assert.throws(()=>result(s,m.id,m.a,{framesA:2}),{code:'FRAMES'});s=result(s,m.id,m.a);assert.equal(s.stages[0].matches.find(x=>x.id===m.id).framesA,1);assert.equal(E.validateState(s).ok,true);
});
test('score correction audit retains old and new winner, score and bank registration',()=>{
  let s=started(),m=s.stages[0].matches[0];s=result(s,m.id,m.a,{bankB:1});s=result(s,m.id,m.b,{reason:'Winnaar verwisseld'});let entry=s.log.at(-1);assert.equal(entry.before.winner,m.a);assert.equal(entry.before.bankB,1);assert.equal(entry.after.winner,m.b);assert.equal(entry.reason,'Winnaar verwisseld');m=s.stages[0].matches[0];s=send(s,'CLEAR_RESULT',{matchId:m.id,expectedMatchRevision:m.revision,reason:'Opnieuw invoeren'});entry=s.log.at(-1);assert.equal(entry.before.winner,m.b);assert.equal(entry.after.winner,null);assert.equal(entry.after.status,'scheduled');
});
test('table cannot be released with pending or future dependent matches',()=>{
  let s=started();assert.throws(()=>send(s,'SET_TABLE',{tableId:'8',patch:{released:true}}),{code:'TABLE_IN_USE'});s=finish(s);assert.throws(()=>send(s,'SET_TABLE',{tableId:'8',patch:{released:true}}),{code:'TABLE_IN_USE'});s=send(s,'START_STAGE');s=finish(s);const draft=structuredClone(s.proposal);s=send(s,'SET_TABLE',{tableId:'8',patch:{released:true}});assert.equal(s.tables.find(t=>t.id==='8').released,true);assert.equal(E.tableView(s,'8').status,'released');assert.equal(s.proposal.stale,false);assert.deepEqual(s.proposal.matches,draft.matches);assert.equal(E.validateProposal(s).ok,true);
});
test('fixed knock-out bracket uses pool order 1–8, 2–7, 3–6, 4–5, without comparing pool points',()=>{
  let s=finish(started({knockoutMethod:'seeded'}));s=send(s,'START_STAGE');s=finish(s);const st=s.stages[1],w=st.pools.map(p=>E.standings(s,'R2',p.id)[0].pairId);assert.deepEqual(s.proposal.matches.map(m=>[m.a,m.b]),[[w[0],w[7]],[w[1],w[6]],[w[2],w[5]],[w[3],w[4]]]);
});
test('knock-out proposal retains all eligible choices during an incomplete manual swap',()=>{
  let s=finish(started());s=send(s,'START_STAGE');s=finish(s);const ids=[...s.proposal.participantIds],draft=structuredClone(s.proposal),first=draft.matches[0].a,second=draft.matches[1].a;draft.matches[0].a=second;draft.participantIds=[second];s=send(s,'UPDATE_PROPOSAL',{proposal:draft});assert.deepEqual(s.proposal.participantIds,ids);assert.equal(E.validateProposal(s).ok,false);const fixed=structuredClone(s.proposal);fixed.matches[1].a=first;s=send(s,'UPDATE_PROPOSAL',{proposal:fixed});assert.equal(E.validateProposal(s).ok,true);assert.equal(s.proposal.participantIds.length,8);
});
test('withdrawal before first round marks the draft stale without inventing match results',()=>{
  let s=E.demoTournament();s=send(s,'WITHDRAW_PAIR',{pairId:s.pairs[0].id,mode:'keep',reason:'Vooraf afgemeld'});assert.equal(s.pairs.filter(p=>p.active).length,31);assert.equal(s.proposal.stale,true);assert.equal(s.stages.length,0);s=send(s,'PROPOSE_STAGE');assert.equal(s.proposal.pools.flatMap(p=>p.pairIds).length,31);assert.equal(E.validateProposal(s).ok,true);
});
test('withdrawal keep records remaining walkovers with no bank bonus; void does not retain points',()=>{
  let s=started(),m=s.stages[0].matches[0];s=result(s,m.id,m.a,{bankA:1});const old=s;s=send(s,'WITHDRAW_PAIR',{pairId:m.a,stageId:'R1',mode:'keep',reason:'Blessure'});const played=s.stages[0].matches.filter(x=>x.a===m.a || x.b===m.a);assert.equal(played.filter(x=>x.walkover).length,2);assert.ok(played.filter(x=>x.walkover).every(x=>x.winner!==m.a && x.bankA===0 && x.bankB===0));assert.equal(played.find(x=>x.id===m.id).bankA,1);s=send(old,'WITHDRAW_PAIR',{pairId:m.a,stageId:'R1',mode:'void',reason:'Uitgeschreven'});assert.ok(s.stages[0].matches.filter(x=>x.a===m.a || x.b===m.a).every(x=>x.status==='void'));assert.equal(E.standings(s,'R1',m.poolId).find(x=>x.pairId===m.a).points,0);
});
test('withdrawing after a knock-out win preserves that result and gives next opponent a walkover',()=>{
  let s=finish(started());s=send(s,'START_STAGE');s=finish(s);s=send(s,'START_STAGE');s=finish(s);const winner=s.stages[2].matches[0].winner,oldResult=structuredClone(s.stages[2].matches[0]);s=send(s,'WITHDRAW_PAIR',{pairId:winner,stageId:'QF',mode:'keep',reason:'Moet onverwacht naar huis'});assert.deepEqual(s.stages[2].matches[0],oldResult);s=send(s,'PROPOSE_STAGE');s=send(s,'START_STAGE');const m=s.stages[3].matches.find(m=>m.a===winner || m.b===winner);assert.equal(m.status,'completed');assert.equal(m.walkover,true);assert.notEqual(m.winner,winner);assert.equal(m.bankA+m.bankB,0);assert.equal(E.validateState(s).ok,true);
});
test('clearing a finished final resets a previously selected awards presentation',()=>{
  let s=finish(started());while(E.nextStageId(s)){s=send(s,'START_STAGE');s=finish(s);}s=send(s,'PRESENTATION',{mode:'awards'});const m=s.stages.at(-1).matches[0];s=send(s,'CLEAR_RESULT',{matchId:m.id,expectedMatchRevision:m.revision,reason:'Uitslag finale controleren'});assert.equal(s.presentation.mode,'live');assert.equal(s.stages.at(-1).status,'active');assert.throws(()=>send(s,'PRESENTATION',{mode:'awards'}),{code:'FINAL_INCOMPLETE'});
});
test('ordered imports preserve pairs and duplicate persons cannot be paired twice',()=>{
  const s=E.demoTournament();assert.deepEqual(s.proposal.pools[0].pairIds,s.pairs.slice(0,4).map(p=>p.id));assert.throws(()=>E.createTournament({persons:[{id:'a'},{id:'b'},{id:'c'}],pairs:[{id:'1',name:'A + B',playerIds:['a','b']},{id:'2',name:'A + C',playerIds:['a','c']}]}),{code:'VALIDATION'});
});
test('JSON import validator rejects unknown pairs, doubled matches and malformed frames',()=>{
  let s=started();s.stages[0].matches[0].a='missing';assert.equal(E.validateState(s).ok,false);s=started();s.stages[0].matches.push(structuredClone(s.stages[0].matches[0]));assert.equal(E.validateState(s).ok,false);s=started();const m=s.stages[0].matches[0];s=result(s,m.id,m.a);s.stages[0].matches[0].framesA=99;assert.equal(E.validateState(s).ok,false);
});
test('single and double round robin contain the right number of unique opponents',()=>{for(const n of [3,4,5,6]){const ids=Array.from({length:n},(_,i)=>'p'+i);for(const legs of [1,2]){const rr=E.roundRobin(ids,legs);assert.equal(rr.length,n*(n-1)/2*legs);for(const id of ids)assert.equal(rr.filter(p=>p.includes(id)).length,(n-1)*legs);}}});
test('six, seven, nine or ten final-phase pools are rejected before play because exactly eight winners must qualify',()=>{
  const tables=Array.from({length:10},(_,i)=>({id:String(i+1)})),pairs=E.demoTournament().pairs;
  for(const count of [6,7,9,10])for(const secondRound of [true,false]){
    const id=secondRound?'R2':'R1',chosen=tables.slice(0,count).map(t=>t.id);
    assert.throws(()=>E.createTournament({tables,pairs,settings:{secondRound,stageTables:{[id]:chosen}}}),e=>e.code==='VALIDATION' && e.message.includes('precies acht tafels/poules'));
    const valid=E.createTournament({tables,pairs,settings:{secondRound}});
    assert.throws(()=>send(valid,'SET_SETTINGS',{patch:{stageTables:{[id]:chosen}},scope:'future'}),e=>e.code==='SETTINGS' && e.message.includes('precies acht tafels/poules'));
    assert.equal(valid.stages.length,0);
  }
});
test('round one may use six to ten tables while round two still has eight qualifying pools',()=>{
  const tables=Array.from({length:10},(_,i)=>({id:String(i+1)})),pairs=E.demoTournament().pairs;
  for(const count of [6,7,8,9,10]){
    let s=E.createTournament({tables,pairs,settings:{stageTables:{R1:tables.slice(0,count).map(t=>t.id)}}});s=send(s,'PROPOSE_STAGE');assert.equal(s.proposal.pools.length,count);assert.equal(E.validateProposal(s).ok,true);assert.equal(s.settings.stageTables.R2.length,8);
  }
});

test('proposal fingerprint is independent of Firestore map key order but not rule changes',()=>{
 const sortMaps=v=>Array.isArray(v)?v.map(sortMaps):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().reverse().map(k=>[k,sortMaps(v[k])])):v;
 let s=E.demoTournament();const shuffled=sortMaps(s);assert.equal(E.sourceFingerprint(s),E.sourceFingerprint(shuffled));assert.equal(E.validateProposal(shuffled).ok,true);s=send(shuffled,'START_STAGE');s=finish(s);assert.equal(s.proposal.id,'R2');const sorted=sortMaps(s);assert.equal(E.validateProposal(sorted).ok,true);sorted.settings.winPoints=7;assert.equal(E.validateProposal(sorted).ok,false);
});
