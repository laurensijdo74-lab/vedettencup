const fs=require('node:fs'),path=require('node:path'),E=require('./src/engine.js');
const out=path.join(__dirname,'data');fs.mkdirSync(out,{recursive:true});
let state=E.demoTournament();state.id='test-vedettencup-32-start';state.name='TEST · Vedettencup 32 koppels · ronde 1';
state=E.dispatch(state,{id:'fixture-start-r1',type:'START_STAGE',payload:{proposalId:state.proposal.proposalId}},{role:'admin',now:'2026-12-13T12:00:00.000Z'});
fs.writeFileSync(path.join(out,'testtoernooi-32-start.json'),JSON.stringify({application:'Vedettencup',build:E.VERSION,exportedAt:'2026-12-13T12:00:00.000Z',state},null,2));
fs.writeFileSync(path.join(out,'koppels-32.txt'),state.pairs.map(p=>p.name).join('\n')+'\n');
const pools=state.stages[0].pools;
fs.writeFileSync(path.join(out,'indeling-32.csv'),'koppel;poule;tafel\n'+pools.flatMap(p=>p.pairIds.map(id=>`${state.pairs.find(x=>x.id===id).name};${p.name};${p.tableId}`)).join('\n')+'\n');
let persons=state.pairs.flatMap(p=>p.name.split(' & ').map((name,i)=>name+';'+(i?'B':'A')));
let seed=20261220;for(let i=persons.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[persons[i],persons[j]]=[persons[j],persons[i]];}
fs.writeFileSync(path.join(out,'spelers-64-A-B.txt'),persons.join('\n')+'\n');
const index=Object.fromEntries(state.pairs.map((p,i)=>[p.id,i]));let n=0;
while(true){const phase=state.stages.find(s=>s.id===state.activeStageId);
  for(const entry of phase.matches.filter(m=>m.status==='scheduled')){
    const winner=index[entry.a]<index[entry.b]?entry.a:entry.b;
    state=E.dispatch(state,{id:'simulation-score-'+(++n),type:'MATCH_RESULT',payload:{matchId:entry.id,winner,framesA:winner===entry.a?1:0,framesB:winner===entry.b?1:0,bankA:0,bankB:0,expectedMatchRevision:entry.revision}},{role:'admin'});
  }
  if(!E.nextStageId(state))break;
  if(!state.proposal)state=E.dispatch(state,{id:'simulation-propose-'+n,type:'PROPOSE_STAGE',payload:{seed:20261220}},{role:'admin'});
  const validation=E.validateProposal(state,state.proposal);if(!validation.ok)throw new Error(validation.errors.join(' '));
  state=E.dispatch(state,{id:'simulation-start-'+n,type:'START_STAGE',payload:{proposalId:state.proposal.proposalId}},{role:'admin'});
}
const report={build:E.VERSION,pairs:state.pairs.length,regularMatches:state.stages.reduce((n,s)=>n+s.matches.filter(m=>m.kind!=='tiebreak').length,0),completed:state.stages.reduce((n,s)=>n+s.matches.filter(m=>m.status==='completed').length,0),stages:state.stages.map(s=>({id:s.id,pools:s.pools.length,upper:s.pools.filter(p=>p.division==='upper').reduce((n,p)=>n+p.pairIds.length,0),lower:s.pools.filter(p=>p.division==='lower').reduce((n,p)=>n+p.pairIds.length,0),matches:s.matches.length,completed:s.matches.filter(m=>m.status==='completed').length})),winner:state.pairs.find(p=>p.id===state.stages.at(-1).matches[0].winner).name,valid:E.validateState(state)};
fs.writeFileSync(path.join(out,'simulatie-32-resultaat.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
