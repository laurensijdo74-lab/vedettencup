/* Vedettencup functional engine. Original implementation for POOL, 2026.
   No storage, UI, network or Firebase dependencies. UMD for browser and server. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VCEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = '2026.12.13-vedetten.2';
  const IDS = ['R1', 'R2', 'QF', 'SF', 'F'];
  const NAMES = { R1: '1e ronde', R2: 'Tussenronde', QF: 'Kwartfinale', SF: 'Halve finale', F: 'Finale' };
  const TABLE_COMMANDS = new Set(['MATCH_BANK', 'MATCH_RESULT', 'CLEAR_RESULT', 'PRIORITIZE_MATCH', 'PAUSE']);
  const clone = v => JSON.parse(JSON.stringify(v));
  const now = n => n || new Date().toISOString();
  const fail = (code, message, details) => { const e = new Error(message); e.code = code; if (details) e.details = details; throw e; };
  const assert = (test, code, message, details) => { if (!test) fail(code, message, details); };
  const unique = a => [...new Set(a)];
  const eqSet = (a, b) => a.length === b.length && unique(a).length === a.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');
  const hash = value => { const s = typeof value === 'string' ? value : JSON.stringify(value); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  const uid = prefix => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  function merge(a, b) { const out = clone(a); for (const k of Object.keys(b || {})) { if (['__proto__', 'prototype', 'constructor'].includes(k)) continue; const v = b[k]; out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? merge(out[k], v) : clone(v); } return out; }
  function random(seed) { let a = parseInt(hash(String(seed)), 36) >>> 0; return () => { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function shuffled(items, seed) { const out = [...items], r = random(seed); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
  function defaultSettings() { return {
    secondRound: true, winPoints: 2, bankPoints: 1, bankMax: 1,
    bankEnabled: { R1: true, R2: true, QF: false, SF: false, F: false },
    legs: { R1: 1, R2: 1 }, bestOf: { R1: 1, R2: 1, QF: 1, SF: 1, F: 1 },
    stageTables: { R1: ['1','2','3','4','5','6','7','8'], R2: ['1','2','3','4','5','6','7','8'], QF: ['1','2','3','4'], SF: ['1','2'], F: ['1'] },
    drawMethod: 'random', tableMethod: 'ordered', secondRoundMethod: 'spread', knockoutMethod: 'random',
    avoidRematches: true, extraPlaces: 0, extraMethod: 'points', extraPairIds: [],
    tieBreakers: ['playoff'], headToHead: 'wins', withdrawal: 'keep', autoPropose: true,
    arrivalTime: '12:00', startTime: '13:00', date: '2026-12-20'
  }; }
  function validateSettings(s, tables) {
    const errors = [], int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
    if (!int(s.winPoints, 1, 100)) errors.push('Punten voor winst moeten een geheel getal van 1 t/m 100 zijn.');
    if (!int(s.bankPoints, 0, 100)) errors.push('Bankshotpunten moeten een geheel getal van 0 t/m 100 zijn.');
    if (s.bankMax !== 1) errors.push('In deze versie is maximaal één bankshotbonus per koppel per wedstrijd toegestaan.');
    if (typeof s.secondRound !== 'boolean') errors.push('De tussenronde moet aan of uit staan.');
    if (!int(s.extraPlaces, 0, 16)) errors.push('Het aantal extra plaatsen moet tussen 0 en 16 liggen.');
    const enums = { drawMethod:['random','ordered','manual'], tableMethod:['ordered','random','manual'], secondRoundMethod:['spread','random','manual'], knockoutMethod:['random','seeded','manual'], extraMethod:['points','random','manual'], headToHead:['wins','points'], withdrawal:['keep','void'] };
    Object.keys(enums).forEach(k => { if (!enums[k].includes(s[k])) errors.push('Ongeldige instelling: ' + k + '.'); });
    const criteria = ['wins','headToHead','playoff','draw','manual'];
    if (!Array.isArray(s.tieBreakers) || !s.tieBreakers.length || unique(s.tieBreakers).length !== s.tieBreakers.length || s.tieBreakers.some(c => !criteria.includes(c))) errors.push('Kies een geldige volgorde voor gelijke standen.');
    if (!Array.isArray(s.extraPairIds) || unique(s.extraPairIds).length !== s.extraPairIds.length) errors.push('Extra plaatsen bevatten ongeldige of dubbele koppels.');
    IDS.forEach(id => {
      const bo = s.bestOf && s.bestOf[id];
      if (!int(bo, 1, 21) || bo % 2 !== 1) errors.push(NAMES[id] + ': best-of moet een oneven getal van 1 t/m 21 zijn.');
      if (!s.bankEnabled || typeof s.bankEnabled[id] !== 'boolean') errors.push(NAMES[id] + ': bankshotinstelling ontbreekt.');
      const t = s.stageTables && s.stageTables[id];
      if (!Array.isArray(t) || !t.length || unique(t).length !== t.length || t.some(x => typeof x !== 'string' || (tables && !tables.some(y => y.id === x)))) errors.push(NAMES[id] + ': kies bestaande, verschillende tafels.');
    });
    const qualifyingStage=s.secondRound?'R2':'R1',qualifyingTables=s.stageTables && s.stageTables[qualifyingStage];
    if(Array.isArray(qualifyingTables) && qualifyingTables.length!==8) errors.push('Voor acht kwartfinalisten gaat in dit profiel één poulewinnaar door. Kies daarom precies acht tafels/poules in '+(qualifyingStage==='R2'?'de tussenronde':'de eerste ronde')+'.');
    ['R1','R2'].forEach(id => { if (!s.legs || ![1,2].includes(s.legs[id])) errors.push(NAMES[id] + ': kies één of twee ontmoetingen per tegenstander.'); });
    return { ok: !errors.length, errors };
  }
  function normalizePairs(pairs) {
    assert(Array.isArray(pairs), 'PARTICIPANTS', 'De koppellijst is ongeldig.');
    return pairs.map((p, i) => typeof p === 'string' ? {id: 'p' + (i+1), name: p.trim(), active:true} : { ...clone(p), id: String(p.id || 'p' + (i+1)), name: String(p.name || '').trim(), active: p.active !== false });
  }
  function validatePairs(pairs, persons) {
    const errors = [], ids = [], members = [], names = [];
    for (const p of pairs) {
      if (!p.id || !/^[a-zA-Z0-9_-]{1,100}$/.test(p.id)) errors.push('Een koppel heeft een ongeldige ID.');
      if (!p.name || p.name.length > 200) errors.push('Elk koppel heeft een naam van maximaal 200 tekens nodig.');
      ids.push(p.id); names.push(p.name.trim().toLocaleLowerCase('nl'));
      if (p.playerIds) {
        if (!Array.isArray(p.playerIds) || p.playerIds.length !== 2 || p.playerIds[0] === p.playerIds[1]) errors.push('Een koppel moet uit twee verschillende spelers bestaan.');
        else p.playerIds.forEach(id => { members.push(id); if (!persons.some(x => x.id === id)) errors.push('Een gekoppelde speler ontbreekt in de spelerslijst.'); });
      }
    }
    if (unique(ids).length !== ids.length) errors.push('Koppel-IDs zijn dubbel.');
    if (unique(names).length !== names.length) errors.push('Koppelnamen zijn dubbel. Gebruik herkenbare, unieke namen.');
    if (unique(members).length !== members.length) errors.push('Een speler is aan meer dan één koppel toegewezen.');
    if (pairs.length > 128) errors.push('Maximaal 128 koppels worden ondersteund.');
    return {ok:!errors.length, errors};
  }
  function createTournament(options) {
    const o = options || {}, stamp = now(o.now);
    const tables = o.tables ? clone(o.tables).map(t => ({id:String(t.id),name:t.name || 'Tafel ' + t.id,enabled:t.enabled !== false,released:!!t.released,mode:t.mode || 'tablet',paused:!!t.paused})) : Array.from({length:8},(_,i) => ({id:String(i+1),name:'Tafel ' + (i+1),enabled:true,released:false,mode:'tablet',paused:false}));
    const settings = merge(defaultSettings(),o.settings || {}), persons = clone(o.persons || []), pairs = normalizePairs(o.pairs || []);
    const sv = validateSettings(settings,tables), pv = validatePairs(pairs,persons);
    assert(sv.ok && pv.ok,'VALIDATION',[...sv.errors,...pv.errors].join(' '));
    assert(tables.length && unique(tables.map(t => t.id)).length === tables.length,'TABLES','De tafellijst is leeg of bevat dubbele tafels.');
    return {schemaVersion:1,id:String(o.id || uid('vc')),name:String(o.name || 'Kerst Vedetten Cup 2026').slice(0,200),isTest:!!o.isTest,published:false,revision:0,createdAt:stamp,updatedAt:stamp,settings,persons,pairs,tables,stages:[],activeStageId:null,proposal:null,planningIssues:[],log:[],appliedActionIds:[],presentation:{mode:'live',awardPlace:1},paused:false};
  }
  function getStage(s,id) { return s.stages.find(x => x.id === (id || s.activeStageId)) || null; }
  function getMatch(s,id) { for (const stage of s.stages) { const match=stage.matches.find(m => m.id === id); if (match) return {stage,match}; } fail('MATCH_MISSING','Deze wedstrijd bestaat niet.'); }
  function nextStageId(s) {
    if (!s.stages.length) return 'R1';
    const last=s.stages[s.stages.length-1].id;
    if (last === 'R1') return s.settings.secondRound ? 'R2' : 'QF';
    if (last === 'R2') return 'QF'; if (last === 'QF') return 'SF'; if (last === 'SF') return 'F'; return null;
  }
  // Firestore maps do not preserve JS insertion order. Canonicalize maps, not arrays.
  const canonical = v => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])) : v;
  function sourceFingerprint(s) { const next=nextStageId(s),needed=next?s.settings.stageTables[next]:[];return hash(canonical({pairs:s.pairs.map(p => [p.id,p.active]),settings:s.settings,tables:s.tables.filter(t=>needed.includes(t.id)).map(t => [t.id,t.enabled,t.released]),stages:s.stages.map(st => [st.id,st.rules,st.matches.map(m => [m.id,m.status,m.winner,m.framesA,m.framesB,m.bankA,m.bankB,m.revision]),st.resolutions || []])})); }
  function poolFingerprint(stage,poolId) { return hash(stage.matches.filter(m => m.poolId === poolId && m.kind === 'pool').map(m => [m.id,m.status,m.winner,m.framesA,m.framesB,m.bankA,m.bankB,m.revision])); }
  const activePairs = s => s.pairs.filter(p => p.active !== false).map(p => p.id);
  function completed(stage) { return stage.matches.length > 0 && stage.matches.every(m => m.status === 'completed' || m.status === 'void'); }
  function rankingGroups(s,stage,pool) {
    const rules=stage.rules || s.settings;
    const rows=pool.pairIds.map(pairId => ({pairId,played:0,won:0,lost:0,bank:0,points:0,framesFor:0,framesAgainst:0,withdrawn:!s.pairs.find(p => p.id === pairId)?.active}));
    const byId=Object.fromEntries(rows.map(r => [r.pairId,r]));
    for (const m of stage.matches.filter(m => m.kind === 'pool' && m.poolId === pool.id && m.status === 'completed')) {
      const a=byId[m.a],b=byId[m.b]; if (!a || !b) continue;
      a.played++;b.played++; a.framesFor+=m.framesA;b.framesFor+=m.framesB;a.framesAgainst+=m.framesB;b.framesAgainst+=m.framesA;
      (m.winner===m.a?a:b).won++;(m.winner===m.a?b:a).lost++;
      a.bank+=m.bankA;b.bank+=m.bankB;
    }
    rows.forEach(r => { r.points=r.won*rules.winPoints + (rules.bankEnabled[stage.id] ? r.bank*rules.bankPoints : 0); });
    function partition(group,value) { const vals=unique(group.map(value)).sort((a,b) => b-a); return vals.map(v => group.filter(r => value(r)===v)); }
    const fp=poolFingerprint(stage,pool.id);
    function resolve(group,index) {
      if (group.length<2) return [group];
      const ids=group.map(r => r.pairId);
      const resolution=[...(stage.resolutions || [])].reverse().find(r => r.poolId === pool.id && r.sourceFingerprint === fp && eqSet(r.pairIds,ids));
      if (resolution && ['manual','draw'].includes(resolution.method)) return resolution.orderedPairIds.map(id => [byId[id]]);
      if (resolution && resolution.method==='playoff') {
        const matches=stage.matches.filter(m=>resolution.matchIds.includes(m.id));
        if (matches.length!==resolution.matchIds.length || !matches.every(m=>m.status==='completed')) return [group];
        const wins=Object.fromEntries(ids.map(id=>[id,0]));matches.forEach(m=>wins[m.winner]++);
        const parts=partition(group,r=>wins[r.pairId]);
        // A cyclic mini-pool stays tied. A narrower tie can receive another decider.
        return parts.length===1?[group]:parts.flatMap(g=>resolve(g,index));
      }
      const criterion=(rules.tieBreakers || [])[index];
      if (!criterion) return [group];
      let values=null;
      if (criterion==='wins') values=Object.fromEntries(group.map(r => [r.pairId,r.won]));
      if (criterion==='headToHead') {
        values=Object.fromEntries(ids.map(id => [id,0]));
        stage.matches.filter(m => m.kind==='pool' && m.poolId===pool.id && m.status==='completed' && ids.includes(m.a) && ids.includes(m.b)).forEach(m => {
          values[m.winner]+=rules.headToHead==='points'?rules.winPoints:1;
          if (rules.headToHead==='points' && rules.bankEnabled[stage.id]) {values[m.a]+=m.bankA*rules.bankPoints;values[m.b]+=m.bankB*rules.bankPoints;}
        });
      }
      if (values) return partition(group,r => values[r.pairId]).flatMap(g => resolve(g,index+1));
      // Draw/manual are deliberate decisions; ranking never silently draws lots.
      if (criterion==='playoff' || criterion==='draw' || criterion==='manual') return [group];
      return resolve(group,index+1);
    }
    return [...partition(rows.filter(r=>!r.withdrawn),r => r.points).flatMap(g => resolve(g,0)),...rows.filter(r=>r.withdrawn).map(r=>[r])];
  }
  function standings(s,stageId,poolId) {
    const stage=getStage(s,stageId),pool=stage?.pools.find(p => p.id===poolId); if (!pool) return [];
    let position=1;
    return rankingGroups(s,stage,pool).flatMap(group => { const rank=position;position+=group.length;return group.map(row => ({...row,rank,tied:group.length>1,unresolved:group.length>1})); });
  }
  function qualificationIssues(s,stageId) {
    const stage=getStage(s,stageId); if (!stage) return [];
    const issues=[];
    const pending=stage.matches.filter(m => m.status==='scheduled');
    if (pending.length) issues.push({code:'INCOMPLETE',message:pending.length+' wedstrijd(en) moeten nog worden afgerond.'});
    if (pending.length) return issues;
    if (!['R1','R2'].includes(stage.id)) return issues;
    const cutoff=stage.id==='R1' && s.settings.secondRound ? 2 : 1;
    for (const pool of stage.pools) {
      const rows=standings(s,stage.id,pool.id).filter(r => !r.withdrawn);
      if (rows.length<cutoff) issues.push({code:'TOO_FEW_PAIRS',message:pool.name+' heeft te weinig actieve koppels.',poolId:pool.id});
      if (rows[cutoff-1] && rows[cutoff] && rows[cutoff-1].rank===rows[cutoff].rank) {
        const group=rows.filter(r => r.rank===rows[cutoff-1].rank);
        issues.push({code:'TIE',message:pool.name+': gelijke stand op de grens voor doorstroming.',poolId:pool.id,pairIds:group.map(r=>r.pairId)});
      }
      if (stage.id==='R1' && s.settings.secondRound && s.settings.extraPlaces>0 && rows[2] && rows[3] && rows[2].rank===rows[3].rank) issues.push({code:'TIE',message:pool.name+': bepaal de derde plaats voor de extra plaatsen.',poolId:pool.id,pairIds:rows.filter(r => r.rank===rows[2].rank).map(r=>r.pairId)});
    }
    if (stage.id==='R1' && s.settings.secondRound && s.settings.extraPlaces>0 && !issues.length) {
      const candidates=stage.pools.map(p=>standings(s,stage.id,p.id).filter(r=>!r.withdrawn)[2]).filter(Boolean),count=s.settings.extraPlaces;
      if (count>candidates.length) issues.push({code:'EXTRA_COUNT',message:'Er zijn onvoldoende derde plaatsen voor het gekozen aantal extra plaatsen.'});
      else if (s.settings.extraMethod==='manual' && (s.settings.extraPairIds.length!==count || s.settings.extraPairIds.some(id=>!candidates.some(c=>c.pairId===id)))) issues.push({code:'EXTRA_MANUAL',message:'Wijs de extra plaatsen handmatig toe in de instellingen.'});
      else if (s.settings.extraMethod==='points') { const sorted=[...candidates].sort((a,b)=>b.points-a.points);if (sorted[count-1] && sorted[count] && sorted[count-1].points===sorted[count].points) issues.push({code:'EXTRA_TIE',message:'De beste nummers drie hebben evenveel punten op de selectiegrens. Kies handmatige toewijzing of loting.',pairIds:sorted.filter(r=>r.points===sorted[count].points).map(r=>r.pairId)}); }
    }
    return issues;
  }
  function roundRobin(ids,legs) {
    const ring=[...ids]; if (ring.length%2) ring.push(null); const result=[];
    for (let leg=0;leg<legs;leg++) { const list=[...ring];for (let round=0;round<list.length-1;round++) {for (let j=0;j<list.length/2;j++) {let a=list[j],b=list[list.length-1-j];if (a && b) result.push(leg%2?[b,a]:[a,b]);}list.splice(1,0,list.pop());} }
    return result;
  }
  function blankMatch(stageId,poolId,kind,tableId,order,a,b,id) { return {id:id || stageId+'-'+(poolId || 'KO')+'-'+order,stageId,poolId:poolId || null,kind,tableId:String(tableId),order,a,b,framesA:0,framesB:0,bankA:0,bankB:0,winner:null,status:'scheduled',revision:0,completedAt:null}; }
  function buildPoolMatches(proposal) { return proposal.pools.flatMap(p => roundRobin(p.pairIds,proposal.rules.legs[proposal.id] || 1).map((pair,i)=>blankMatch(proposal.id,p.id,'pool',p.tableId,i+1,pair[0],pair[1]))); }
  function distribute(ids,count,seed,method,origin,avoidRematches) {
    assert(count>0 && ids.length>=count*2,'POOL_SIZE','Er zijn minstens twee actieve koppels per poule nodig.');
    const groups=Array.from({length:count},()=>[]),caps=groups.map((_,i)=>Math.floor(ids.length/count)+(i<ids.length%count?1:0));
    let ordered=method==='random'?shuffled(ids,seed):[...ids];
    if (method==='spread' && origin) ordered=shuffled(ordered,seed).sort((a,b)=>String(origin[a]||'').localeCompare(String(origin[b]||'')));
    for (const id of ordered) {
      const candidates=groups.map((g,i)=>({i,length:g.length,repeat:origin&&avoidRematches?g.filter(x=>origin[x]===origin[id]).length:0})).filter(x=>x.length<caps[x.i]);
      if (method==='ordered' || method==='manual') candidates.sort((a,b)=>a.i-b.i); else candidates.sort((a,b)=>a.repeat-b.repeat || a.length-b.length || a.i-b.i);
      groups[candidates[0].i].push(id);
    }
    return groups;
  }
  function nextParticipants(s,id,seed) {
    if (id==='R1') return {all:activePairs(s),upper:[],lower:[]};
    const previous=s.stages[s.stages.length-1];
    const issues=qualificationIssues(s,previous.id);assert(!issues.length,'QUALIFICATION',issues.map(x=>x.message).join(' '),issues);
    if (id==='R2') {
      const upper=[],lower=[],thirds=[],origin={};
      previous.pools.forEach(pool=>{const rows=standings(s,previous.id,pool.id).filter(r=>!r.withdrawn);rows.forEach((r,i)=>{(i<2?upper:lower).push(r.pairId);origin[r.pairId]=pool.id;});if(rows[2])thirds.push(rows[2]);});
      let extra=[]; const n=s.settings.extraPlaces;
      if (n) extra=s.settings.extraMethod==='manual'?[...s.settings.extraPairIds]:s.settings.extraMethod==='random'?shuffled(thirds,seed+'-extra').slice(0,n).map(r=>r.pairId):[...thirds].sort((a,b)=>b.points-a.points).slice(0,n).map(r=>r.pairId);
      extra.forEach(id=>{upper.push(id);lower.splice(lower.indexOf(id),1);});
      return {all:[...upper,...lower],upper,lower,origin,extra};
    }
    let all;
    if (id==='QF') { all=previous.pools.map(p=>standings(s,previous.id,p.id).filter(r=>!r.withdrawn)[0]?.pairId).filter(Boolean);assert(all.length===8,'QUARTERFINALISTS','Voor de kwartfinale zijn precies acht poulewinnaars nodig. Kies acht poules in de voorgaande ronde.'); }
    else all=[...previous.matches].filter(m=>m.kind==='ko').sort((a,b)=>a.order-b.order).map(m=>m.winner);
    return {all,upper:[],lower:[]};
  }
  function buildProposal(s,id,seed) {
    assert(id && id===nextStageId(s),'STAGE_ORDER','Dit is niet de volgende ronde.');
    const data=nextParticipants(s,id,seed),rules=clone(s.settings);
    let tableIds=[...rules.stageTables[id]]; if (rules.tableMethod==='random') tableIds=shuffled(tableIds,seed+'-tables');
    tableIds.forEach(tid=>assert(s.tables.some(t=>t.id===tid && t.enabled && !t.released),'TABLE_UNAVAILABLE','Tafel '+tid+' is niet beschikbaar. Pas de tafelkeuze aan.'));
    const proposal={id,name:NAMES[id],proposalId:'proposal-'+hash(seed+'-'+sourceFingerprint(s)),seed:String(seed),status:'draft',rules,participantIds:[...data.all],pools:[],matches:[],resolutions:[],sourceFingerprint:sourceFingerprint(s),stale:false,selectedExtraPairIds:data.extra || [],priorityMatchByTable:{}};
    if (id==='R1') {
      const method=rules.drawMethod==='random'?'random':'ordered';
      const groups=distribute(data.all,tableIds.length,seed,method);
      proposal.pools=groups.map((pairIds,i)=>({id:id+'-P'+(i+1),name:'Poule '+(i+1),division:'all',pairIds,tableId:tableIds[i]}));
      proposal.matches=buildPoolMatches(proposal);
    } else if (id==='R2') {
      const count=tableIds.length;
      assert(count>=2,'POOL_COUNT','De tussenronde heeft minstens twee tafels nodig voor de twee niveaugroepen.');
      const upperCount=Math.max(1,Math.min(count-1,Math.round(count*data.upper.length/data.all.length)));
      const gu=distribute(data.upper,upperCount,seed+'-upper',rules.secondRoundMethod,data.origin,rules.avoidRematches),gl=distribute(data.lower,count-upperCount,seed+'-lower',rules.secondRoundMethod,data.origin,rules.avoidRematches);
      proposal.pools=[...gu.map(pairIds=>({division:'upper',pairIds})),...gl.map(pairIds=>({division:'lower',pairIds}))].map((p,i)=>({...p,id:id+'-P'+(i+1),name:(p.division==='upper'?'Bovenste':'Overige')+' poule '+(i+1),tableId:tableIds[i]}));
      proposal.matches=buildPoolMatches(proposal);
    } else {
      let ids=[...data.all];
      if (id==='QF') {
        if (rules.knockoutMethod==='random') ids=shuffled(ids,seed+'-KO');
        // Explicit fixed bracket uses pool order, not an undeclared comparison of pool points.
        if (rules.knockoutMethod==='seeded') {const arranged=[];while(ids.length)arranged.push(ids.shift(),ids.pop());ids=arranged;proposal.pairingDescription='Vast schema op poulevolgorde: 1–8, 2–7, 3–6, 4–5.';}
      }
      assert(ids.length==={QF:8,SF:4,F:2}[id],'KO_COUNT','Het aantal koppels klopt niet voor '+NAMES[id]+'.');
      for (let i=0;i<ids.length;i+=2) proposal.matches.push(blankMatch(id,null,'ko',tableIds[(i/2)%tableIds.length],i/2+1,ids[i],ids[i+1]));
    }
    return proposal;
  }
  function validateProposal(s,p) {
    p=p || s.proposal;const errors=[];
    if (!p) return {ok:false,errors:['Er is nog geen voorstel.']};
    if (p.id!==nextStageId(s)) errors.push('Het voorstel hoort niet bij de volgende ronde.');
    if (p.stale || p.sourceFingerprint!==sourceFingerprint(s)) errors.push('Het voorstel is verouderd door gewijzigde uitslagen of instellingen. Maak een nieuw voorstel.');
    let data;try {data=nextParticipants(s,p.id,p.seed);} catch(e) {errors.push(e.message);return {ok:false,errors};}
    const tables=s.settings.stageTables[p.id] || [];
    if (!['R1','R2'].includes(p.id)) {
      const matches=p.matches || [];
      if (!eqSet(matches.flatMap(m=>[m.a,m.b]),data.all)) errors.push('Ieder geplaatst koppel moet precies eenmaal in het knock-outschema voorkomen.');
      if (matches.length!==data.all.length/2) errors.push('Het aantal knock-outwedstrijden klopt niet.');
      matches.forEach(m=>{if(m.a===m.b)errors.push('Een koppel kan niet tegen zichzelf spelen.');if(!tables.includes(String(m.tableId)))errors.push('Een knock-outwedstrijd gebruikt geen gekozen tafel.');});
    } else {
      const pools=p.pools || [];
      if (pools.length!==tables.length) errors.push('Er moet precies één poule per gekozen tafel zijn.');
      if (!eqSet(pools.map(x=>String(x.tableId)),tables)) errors.push('Wijs iedere gekozen tafel aan precies één poule toe.');
      if (unique(pools.map(x=>x.id)).length!==pools.length) errors.push('Poule-IDs zijn dubbel.');
      if (!eqSet(pools.flatMap(x=>x.pairIds || []),data.all)) errors.push('Ieder deelnemend koppel moet precies eenmaal in de poule-indeling staan.');
      pools.forEach(pool=>{
        if (!Array.isArray(pool.pairIds) || pool.pairIds.length<2 || pool.pairIds.length>8) errors.push(pool.name+': een poule heeft minimaal twee en maximaal acht koppels.');
        if (p.id==='R2') { const allowed=pool.division==='upper'?data.upper:pool.division==='lower'?data.lower:[];if(pool.pairIds.some(id=>!allowed.includes(id)))errors.push(pool.name+': koppels uit de twee niveaugroepen mogen niet worden gemengd.'); }
      });
    }
    tables.forEach(tid=>{if(!s.tables.some(t=>t.id===tid && t.enabled && !t.released))errors.push('Tafel '+tid+' is niet beschikbaar.');});
    return {ok:!errors.length,errors:unique(errors)};
  }
  function tableView(s,tableId) {
    tableId=String(tableId);const table=s.tables.find(t=>t.id===tableId),stage=getStage(s),pool=stage?.pools.find(p=>p.tableId===tableId) || null;
    if (!table || table.released || !table.enabled) return {stage,pool,active:null,queue:[],completed:[],standings:[],status:'released'};
    const matches=stage?stage.matches.filter(m=>m.tableId===tableId).sort((a,b)=>a.order-b.order):[],done=matches.filter(m=>m.status==='completed'),pending=matches.filter(m=>m.status==='scheduled');
    const priority=stage?.priorityMatchByTable?.[tableId];
    if (priority) pending.sort((a,b)=>(a.id===priority?-1:b.id===priority?1:a.order-b.order));
    return {stage,pool,active:pending[0] || null,queue:pending.slice(1),completed:done,standings:pool?standings(s,stage.id,pool.id):[],status:s.paused || table.paused?'paused':pending.length?'playing':matches.length?'finished':'waiting'};
  }
  function guardDownstream(s,stage) { assert(!s.stages.some(st=>IDS.indexOf(st.id)>IDS.indexOf(stage.id)),'DOWNSTREAM_STARTED','Een volgende ronde is al gestart. Zet die ronde eerst bewust terug voordat u deze bronuitslag wijzigt.'); }
  function actorMayMatch(s,stage,match,actor,type) {
    guardDownstream(s,stage);
    if (actor.role==='admin') return;
    const table=s.tables.find(t=>t.id===String(actor.tableId));
    assert(table && match.tableId===table.id && stage.id===s.activeStageId,'TABLE_SCOPE','U mag alleen uitslagen voor uw eigen tafel in de huidige ronde invoeren.');
    assert(table.mode!=='central','CENTRAL_ONLY','Deze tafel wordt door de wedstrijdleiding ingevoerd.');
    assert(table.enabled && !table.released,'TABLE_UNAVAILABLE','Deze tafel is vrijgegeven.');
    assert(!s.paused && !table.paused,'PAUSED','Deze tafel staat op pauze.');
    if (type==='CLEAR_RESULT') {
      const latest=stage.matches.filter(m=>m.tableId===table.id && m.status==='completed').sort((a,b)=>(b.completedRevision || 0)-(a.completedRevision || 0) || String(b.completedAt).localeCompare(String(a.completedAt)) || b.order-a.order)[0];
      assert(match.status==='completed' && latest?.id===match.id,'TABLE_RESULT','Alleen de laatst ingevoerde uitslag kan hier worden teruggezet. Vraag de wedstrijdleiding om andere correcties.');
    } else if (type!=='PRIORITIZE_MATCH') assert(tableView(s,table.id).active?.id===match.id,'MATCH_NOT_ACTIVE','Deze wedstrijd is niet meer de actieve wedstrijd. Vernieuw de tafelweergave.');
  }
  function revisionCheck(match,p) { assert(Number.isInteger(p.expectedMatchRevision) && p.expectedMatchRevision===match.revision,'CONFLICT','Deze wedstrijd is intussen gewijzigd. Vernieuw en controleer de actuele uitslag.',{matchId:match.id,expected:p.expectedMatchRevision,actual:match.revision}); }
  function scoreSnapshot(m) { return {status:m.status,winner:m.winner,framesA:m.framesA,framesB:m.framesB,bankA:m.bankA,bankB:m.bankB,revision:m.revision,walkover:!!m.walkover}; }
  function invalidateProposal(s) { if(s.proposal && s.proposal.sourceFingerprint!==sourceFingerprint(s))s.proposal.stale=true; }
  function tryAutomaticProposal(s,seed) {
    const stage=getStage(s);if(stage)stage.status=completed(stage)?'completed':'active';
    if(s.presentation?.mode==='awards' && !s.stages.some(st=>st.id==='F' && completed(st)))s.presentation={mode:'live',awardPlace:1};
    invalidateProposal(s);
    s.planningIssues=stage?qualificationIssues(s,stage.id):[];
    if (s.settings.autoPropose && !s.proposal && nextStageId(s) && stage && completed(stage) && !s.planningIssues.length) { try{s.proposal=buildProposal(s,nextStageId(s),seed);}catch(e){s.planningIssues=[{code:e.code || 'PROPOSAL',message:e.message}];} }
  }
  function dispatch(input,action,actor) {
    actor=actor || {role:'viewer'};
    assert(action && typeof action.id==='string' && action.id.length>=1 && action.id.length<=160 && typeof action.type==='string','ACTION','Een unieke actie-ID en actietype zijn vereist.');
    assert(actor.role==='admin' || (actor.role==='table' && TABLE_COMMANDS.has(action.type)),'FORBIDDEN','U heeft geen rechten voor deze handeling.');
    assert(input && input.schemaVersion===1,'STATE','Dit is geen Vedettencup-bestand van deze versie.');
    if ((input.appliedActionIds || []).includes(action.id)) return clone(input);
    const s=clone(input),p=action.payload || {},stamp=now(actor.now),type=action.type;
    let auditBefore=null,auditAfter=null;
    if(actor.role==='table') {
      const table=s.tables.find(t=>t.id===String(actor.tableId));
      assert(table && table.enabled && !table.released,'TABLE_UNAVAILABLE','Deze tafel is niet beschikbaar.');
      assert(table.mode!=='central','CENTRAL_ONLY','Deze tafel wordt door de wedstrijdleiding ingevoerd.');
    }
    if (type==='SET_SETTINGS') {
      const proposed=merge(s.settings,p.patch || {}),v=validateSettings(proposed,s.tables);assert(v.ok,'SETTINGS',v.errors.join(' '));
      if (p.scope==='current' && s.activeStageId) {
        const stage=getStage(s);guardDownstream(s,stage);
        const allowed=['winPoints','bankPoints','bankMax','bankEnabled','tieBreakers','headToHead','withdrawal','autoPropose'];
        const keys=Object.keys(p.patch || {}).filter(k=>JSON.stringify(stage.rules[k])!==JSON.stringify(proposed[k]));
        assert(keys.every(k=>allowed.includes(k)),'SETTINGS_STRUCTURE','De structuur van een gestarte ronde kan niet stilzwijgend worden gewijzigd. Pas toekomstige rondes aan of zet deze ronde eerst terug.');
        stage.rules=merge(stage.rules,p.patch || {});
        // Existing bonus registrations remain visible; disabled bonus stops contributing points.
        stage.resolutions=[];
      }
      s.settings=proposed;invalidateProposal(s);
    } else if (type==='SET_PARTICIPANTS') {
      assert(!s.stages.length,'PARTICIPANTS_LOCKED','De eerste ronde is gestart. Zet eerst de ronde terug om deelnemers te vervangen.');
      const persons=clone(p.persons || s.persons || []),pairs=normalizePairs(p.pairs || []),v=validatePairs(pairs,persons);assert(v.ok,'PARTICIPANTS',v.errors.join(' '));
      s.pairs=pairs;s.persons=persons;invalidateProposal(s);
    } else if (type==='PROPOSE_STAGE') {
      const id=p.stageId || nextStageId(s);assert(id,'TOURNAMENT_COMPLETE','Het toernooi is uitgespeeld.');s.proposal=buildProposal(s,id,String(p.seed || action.id));s.planningIssues=[];
    } else if (type==='UPDATE_PROPOSAL') {
      assert(s.proposal && p.proposal && p.proposal.id===s.proposal.id,'PROPOSAL','Er is geen bijbehorend voorstel om te wijzigen.');
      const edit=clone(p.proposal);
      // Editable layout cannot replace rule snapshots, qualifying seed, or source identity.
      s.proposal={...s.proposal,pools:Array.isArray(edit.pools)?edit.pools:s.proposal.pools,matches:Array.isArray(edit.matches)?edit.matches:s.proposal.matches,edited:true};
      if (['R1','R2'].includes(s.proposal.id)) {
        assert(s.proposal.pools.every(pool=>Array.isArray(pool.pairIds) && pool.pairIds.length<=128),'PROPOSAL','De poule-indeling is ongeldig.');
        s.proposal.matches=buildPoolMatches(s.proposal);
      } else s.proposal.matches=s.proposal.matches.map((m,i)=>blankMatch(s.proposal.id,null,'ko',m.tableId,i+1,m.a,m.b));
      invalidateProposal(s);
    } else if (type==='START_STAGE') {
      assert(s.proposal,'PROPOSAL','Maak eerst een voorstel.');
      if(p.proposalId)assert(p.proposalId===s.proposal.proposalId,'CONFLICT','Er staat inmiddels een ander voorstel klaar.');
      if(p.sourceFingerprint)assert(p.sourceFingerprint===s.proposal.sourceFingerprint,'CONFLICT','De bron van het voorstel is gewijzigd.');
      const v=validateProposal(s);assert(v.ok,'PROPOSAL_INVALID',v.errors.join(' '),v.errors);
      const stage=clone(s.proposal);stage.status='active';stage.startedAt=stamp;stage.rules=clone(s.settings);stage.resolutions=[];stage.priorityMatchByTable={};
      if (['R1','R2'].includes(stage.id)) stage.matches=buildPoolMatches(stage);else stage.matches=stage.matches.map((m,i)=>blankMatch(stage.id,null,'ko',m.tableId,i+1,m.a,m.b));
      // A winner who subsequently withdraws retains the played result; the next opponent gets a walkover.
      for(const m of stage.matches) {
        const a=s.pairs.find(p=>p.id===m.a)?.active!==false,b=s.pairs.find(p=>p.id===m.b)?.active!==false;
        assert(a || b,'BOTH_WITHDRAWN','Beide koppels in een wedstrijd zijn afgemeld. De wedstrijdleiding moet eerst de indeling en deelname herstellen.');
        if(!a || !b){const target=Math.floor(stage.rules.bestOf[stage.id]/2)+1;Object.assign(m,{winner:a?m.a:m.b,framesA:a?target:0,framesB:b?target:0,status:'completed',walkover:true,completedAt:stamp,completedRevision:s.revision+1,revision:1,walkoverReason:'Tegenstander vóór deze ronde afgemeld'});}
      }
      const previous=getStage(s);if(previous)previous.status='completed';
      s.stages.push(stage);s.activeStageId=stage.id;s.proposal=null;s.planningIssues=[];
      tryAutomaticProposal(s,action.id);
    } else if (['MATCH_BANK','MATCH_RESULT','CLEAR_RESULT','PRIORITIZE_MATCH'].includes(type)) {
      const {stage,match}=getMatch(s,p.matchId);actorMayMatch(s,stage,match,actor,type);
      if (type!=='PRIORITIZE_MATCH') revisionCheck(match,p);
      if (type!=='PRIORITIZE_MATCH') auditBefore=scoreSnapshot(match);
      if (type==='PRIORITIZE_MATCH') {
        assert(match.status==='scheduled','MATCH_FINISHED','Deze wedstrijd is al afgehandeld.');stage.priorityMatchByTable=stage.priorityMatchByTable || {};stage.priorityMatchByTable[match.tableId]=match.id;
      } else if (type==='MATCH_BANK') {
        assert(match.status==='scheduled','MATCH_FINISHED','Wijzig een afgehandelde wedstrijd via uitslag corrigeren.');
        assert(match.kind!=='tiebreak' && stage.rules.bankEnabled[stage.id],'BANK_DISABLED','Bankshotbonus is in deze ronde niet actief.');
        assert(['a','b'].includes(p.side) && [0,1].includes(p.value),'BANK','Een bankshotbonus is nul of één.');
        match[p.side==='a'?'bankA':'bankB']=p.value;match.revision++;
      } else if (type==='MATCH_RESULT') {
        assert([match.a,match.b].includes(p.winner),'WINNER','Kies één van de twee deelnemende koppels als winnaar.');
        const bestOf=match.kind==='tiebreak'?1:(stage.rules.bestOf[stage.id] || 1),target=Math.floor(bestOf/2)+1,a=p.framesA,b=p.framesB;
        assert(Number.isInteger(a) && Number.isInteger(b) && a>=0 && b>=0 && (p.winner===match.a?a===target && b<target:b===target && a<target),'FRAMES','Deze uitslag past niet bij best-of '+bestOf+'.');
        const bankA=p.bankA===undefined?match.bankA:p.bankA,bankB=p.bankB===undefined?match.bankB:p.bankB;
        assert([0,1].includes(bankA) && [0,1].includes(bankB),'BANK','Ieder koppel kan maximaal één bankshotbonus krijgen.');
        assert((match.kind!=='tiebreak' && stage.rules.bankEnabled[stage.id]) || (!bankA && !bankB),'BANK_DISABLED','Bankshotbonus is in deze wedstrijd niet actief.');
        if (match.status==='completed') assert(typeof p.reason==='string' && p.reason.trim(),'CORRECTION_REASON','Geef een reden voor de uitslagcorrectie.');
        if (p.walkover) assert(!bankA && !bankB,'WALKOVER_BANK','Bij een niet gespeelde wedstrijd wordt geen bankshot toegekend.');
        Object.assign(match,{winner:p.winner,framesA:a,framesB:b,bankA,bankB,status:'completed',completedAt:stamp,completedRevision:s.revision+1,revision:match.revision+1,walkover:!!p.walkover});
        if (stage.priorityMatchByTable?.[match.tableId]===match.id)delete stage.priorityMatchByTable[match.tableId];
      } else {
        assert(typeof p.reason==='string' && p.reason.trim(),'CORRECTION_REASON','Geef een reden voor het terugzetten.');
        assert(match.status==='completed','MATCH_NOT_FINISHED','Deze wedstrijd heeft nog geen uitslag.');
        Object.assign(match,{winner:null,framesA:0,framesB:0,bankA:0,bankB:0,status:'scheduled',completedAt:null,revision:match.revision+1,walkover:false});
      }
      if (auditBefore)auditAfter=scoreSnapshot(match);
      tryAutomaticProposal(s,action.id);
    } else if (type==='SET_TABLE') {
      const table=s.tables.find(t=>t.id===String(p.tableId));assert(table,'TABLE','Deze tafel bestaat niet.');
      const patch=p.patch || {};
      if (patch.released===true || patch.enabled===false) {
        const pending=s.stages.some(st=>st.matches.some(m=>m.tableId===table.id && m.status==='scheduled'));
        const next=nextStageId(s),nextIndex=next?IDS.indexOf(next):IDS.length;
        const future=IDS.slice(nextIndex).filter(id=>id!=='R2' || s.settings.secondRound).some(id=>s.settings.stageTables[id].includes(table.id));
        assert(!pending && !future,'TABLE_IN_USE','Deze tafel heeft nog geplande wedstrijden of is geselecteerd voor een volgende ronde. Pas eerst de toekomstige tafelkeuze aan.');
      }
      ['name','mode','released','enabled','paused'].forEach(k=>{if(patch[k]!==undefined)table[k]=clone(patch[k]);});
      assert(['tablet','central'].includes(table.mode),'TABLE_MODE','Kies tablet of centrale invoer.');
      assert(typeof table.name==='string' && table.name.trim().length && table.name.length<=100,'TABLE_NAME','Geef een herkenbare tafelnaam.');invalidateProposal(s);
    } else if (type==='PAUSE') {
      assert(typeof p.paused==='boolean','PAUSE','Pauze moet aan of uit staan.');
      if (p.tableId!==undefined) {const table=s.tables.find(t=>t.id===String(p.tableId));assert(table,'TABLE','Deze tafel bestaat niet.');assert(actor.role==='admin' || String(actor.tableId)===table.id,'TABLE_SCOPE','U kunt alleen uw eigen tafel pauzeren.');table.paused=p.paused;}
      else {assert(actor.role==='admin','FORBIDDEN','Alleen de wedstrijdleiding kan het toernooi pauzeren.');s.paused=p.paused;}
    } else if (type==='RESOLVE_TIE' || type==='CREATE_TIEBREAK') {
      const stage=getStage(s,p.stageId),pool=stage?.pools.find(x=>x.id===p.poolId);assert(pool,'POOL','Deze poule bestaat niet.');guardDownstream(s,stage);
      assert(stage.matches.filter(m=>m.poolId===pool.id && m.kind==='pool').every(m=>m.status==='completed' || m.status==='void'),'POOL_INCOMPLETE','Maak eerst de gewone poulewedstrijden af.');
      const groups=rankingGroups(s,stage,pool),group=groups.find(g=>g.length>1 && eqSet(g.map(r=>r.pairId),p.pairIds || []));
      assert(group,'TIE_GROUP','De geselecteerde koppels vormen niet de volledige nog onbesliste gelijkestandgroep.');
      const ids=group.map(r=>r.pairId),fp=poolFingerprint(stage,pool.id),configured=stage.rules.tieBreakers || [];
      const resolution={id:uid('tie'),poolId:pool.id,pairIds:ids,sourceFingerprint:fp,createdAt:stamp,reason:String(p.reason || '')};
      if(type==='RESOLVE_TIE') {
        assert(['manual','draw'].includes(p.method),'TIE_METHOD','Kies een handmatige beslissing of loting.');
        assert(configured.includes(p.method) || resolution.reason.trim(),'TIE_OVERRIDE','Deze oplossing wijkt af van de ingestelde regels. Leg de beslissing van de wedstrijdleiding vast met een reden.');
        resolution.method=p.method;resolution.orderedPairIds=p.method==='draw'?shuffled(ids,p.seed || action.id):p.orderedPairIds;
        assert(Array.isArray(resolution.orderedPairIds) && eqSet(resolution.orderedPairIds,ids),'TIE_ORDER','Iedere betrokken deelnemer moet precies eenmaal in de beslissing voorkomen.');
      } else {
        assert(configured.includes('playoff') || resolution.reason.trim(),'TIE_OVERRIDE','Een beslissingswedstrijd staat niet in de ingestelde regels. Geef de reden van de afwijking.');
        assert(!stage.matches.some(m=>m.poolId===pool.id && m.kind==='tiebreak' && m.status==='scheduled'),'TIEBREAK_PENDING','Er staan nog beslissingswedstrijden open voor deze poule.');
        resolution.method='playoff';const maxOrder=Math.max(...stage.matches.filter(m=>m.tableId===pool.tableId).map(m=>m.order),0);
        const tb=roundRobin(ids,1).map((pair,i)=>blankMatch(stage.id,pool.id,'tiebreak',pool.tableId,maxOrder+i+1,pair[0],pair[1],stage.id+'-TB-'+hash(action.id)+'-'+(i+1)));
        resolution.matchIds=tb.map(m=>m.id);stage.matches.push(...tb);
      }
      stage.resolutions.push(resolution);tryAutomaticProposal(s,action.id);
    } else if (type==='WITHDRAW_PAIR') {
      const pair=s.pairs.find(x=>x.id===p.pairId),stage=getStage(s,p.stageId);assert(pair && (stage || !s.stages.length),'PAIR','Dit koppel of deze ronde bestaat niet.');if(stage)guardDownstream(s,stage);
      assert(['keep','void'].includes(p.mode),'WITHDRAWAL','Kies eerdere uitslagen behouden of laten vervallen.');assert(typeof p.reason==='string' && p.reason.trim(),'WITHDRAWAL_REASON','Leg de reden van terugtrekking vast.');
      if(stage && !['R1','R2'].includes(stage.id))assert(p.mode==='keep','WITHDRAWAL_KO','In de knock-outfase gaat de tegenstander door met een walkover. Kies eerdere uitslagen behouden.');
      pair.active=false;pair.withdrawnAt=stamp;pair.withdrawalReason=p.reason;
      const target=stage?Math.floor(stage.rules.bestOf[stage.id]/2)+1:1;
      (stage?.matches || []).filter(m=>m.a===pair.id || m.b===pair.id).forEach(m=>{
        if(p.mode==='void'){Object.assign(m,{status:'void',winner:null,framesA:0,framesB:0,bankA:0,bankB:0,completedAt:stamp,revision:m.revision+1});}
        else if(m.status==='scheduled'){const opponent=m.a===pair.id?m.b:m.a,winFrames=m.kind==='tiebreak'?1:target;Object.assign(m,{status:'completed',winner:opponent,framesA:opponent===m.a?winFrames:0,framesB:opponent===m.b?winFrames:0,bankA:0,bankB:0,completedAt:stamp,revision:m.revision+1,walkover:true});}
      });tryAutomaticProposal(s,action.id);
    } else if (type==='RESET_FROM_STAGE') {
      assert(IDS.includes(p.stageId) && p.confirmation===p.stageId,'RESET_CONFIRMATION','Bevestig het terugzetten met de exacte rondecode.');
      s.stages=s.stages.filter(st=>IDS.indexOf(st.id)<IDS.indexOf(p.stageId));s.activeStageId=s.stages.length?s.stages[s.stages.length-1].id:null;s.proposal=null;s.planningIssues=[];s.presentation={mode:'live',awardPlace:1};
    } else if (type==='PRESENTATION') {
      assert(['live','recap','awards'].includes(p.mode),'PRESENTATION','Deze presentatiestand bestaat niet.');
      if(p.mode==='awards')assert(s.stages.some(st=>st.id==='F' && completed(st)),'FINAL_INCOMPLETE','De prijsuitreiking kan starten na de finale.');
      assert(p.awardPlace===undefined || [1,2,3].includes(p.awardPlace),'AWARDS','Alleen winnaar, finalist en gedeelde derde plaats worden ondersteund.');s.presentation={mode:p.mode,awardPlace:p.awardPlace || 1};
    } else fail('ACTION_UNKNOWN','Onbekende handeling: '+type);
    s.revision++;s.updatedAt=stamp;s.appliedActionIds=[...(s.appliedActionIds || []),action.id].slice(-1500);
    s.log=[...(s.log || []),{id:action.id,type,at:stamp,actor:actor.role,uid:actor.uid || null,tableId:actor.tableId?String(actor.tableId):null,matchId:p.matchId || null,reason:p.reason || null,...(auditBefore?{before:auditBefore,after:auditAfter}:{}),...(type==='SET_SETTINGS'?{patch:clone(p.patch || {}),scope:p.scope || 'future'}:{})}].slice(-500);
    invalidateProposal(s);
    if(['SET_SETTINGS','RESOLVE_TIE','WITHDRAW_PAIR'].includes(type))tryAutomaticProposal(s,action.id);
    return s;
  }
  function validateState(s) {
    const errors=[];
    try {
      if(!s || s.schemaVersion!==1) return {ok:false,errors:['Geen geldig Vedettencup-bestand (schema 1).']};
      if(typeof s.id!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(s.id))errors.push('Ongeldige toernooi-ID.');
      if(typeof s.name!=='string' || !s.name.trim() || s.name.length>200)errors.push('Ongeldige toernooinaam.');
      if(!Number.isInteger(s.revision) || s.revision<0)errors.push('Ongeldige toernooiversie.');
      if(!Array.isArray(s.pairs) || !Array.isArray(s.persons) || !Array.isArray(s.tables) || !Array.isArray(s.stages))return {ok:false,errors:['Koppels, spelers, tafels of rondes ontbreken.']};
      errors.push(...validateSettings(s.settings,s.tables).errors,...validatePairs(s.pairs,s.persons).errors);
      const pairIds=s.pairs.map(p=>p.id),tableIds=s.tables.map(t=>t.id),stageIds=s.stages.map(st=>st.id),matchIds=[];
      if(unique(tableIds).length!==tableIds.length || !tableIds.length)errors.push('De tafellijst is leeg of dubbel.');
      if(unique(stageIds).length!==stageIds.length || stageIds.some((id,i)=>!IDS.includes(id) || i>0 && IDS.indexOf(id)<IDS.indexOf(stageIds[i-1])))errors.push('Rondes staan dubbel of in de verkeerde volgorde.');
      if(s.activeStageId && !stageIds.includes(s.activeStageId))errors.push('De actieve ronde ontbreekt.');
      for(const st of s.stages){
        errors.push(...validateSettings(st.rules,s.tables).errors);
        if(!Array.isArray(st.pools) || !Array.isArray(st.matches) || !Array.isArray(st.resolutions)) {errors.push('Rondegegevens zijn onvolledig.');continue;}
        for(const pool of st.pools){if(!tableIds.includes(pool.tableId) || !Array.isArray(pool.pairIds) || pool.pairIds.some(id=>!pairIds.includes(id)) || unique(pool.pairIds).length!==pool.pairIds.length)errors.push('Een poule verwijst naar onbekende of dubbele koppels/tafels.');}
        for(const m of st.matches){
          matchIds.push(m.id);
          if(!pairIds.includes(m.a) || !pairIds.includes(m.b) || m.a===m.b || !tableIds.includes(m.tableId) || m.stageId!==st.id)errors.push('Een wedstrijd verwijst naar ongeldige deelnemers, ronde of tafel.');
          if(!['pool','ko','tiebreak'].includes(m.kind) || !['scheduled','completed','void'].includes(m.status) || !Number.isInteger(m.revision) || m.revision<0)errors.push('Een wedstrijd heeft een ongeldige status.');
          if(![0,1].includes(m.bankA) || ![0,1].includes(m.bankB))errors.push('Een bankshotwaarde is ongeldig.');
          if(m.poolId){const pool=st.pools.find(p=>p.id===m.poolId);if(!pool || !pool.pairIds.includes(m.a) || !pool.pairIds.includes(m.b) || pool.tableId!==m.tableId)errors.push('Een poulewedstrijd staat bij de verkeerde poule of tafel.');}
          const target=m.kind==='tiebreak'?1:Math.floor(st.rules.bestOf[st.id]/2)+1;
          if(m.status==='completed' && (![m.a,m.b].includes(m.winner) || !Number.isInteger(m.framesA) || !Number.isInteger(m.framesB) || m.framesA<0 || m.framesB<0 || (m.winner===m.a?m.framesA!==target || m.framesB>=target:m.framesB!==target || m.framesA>=target)))errors.push('Een uitslag past niet bij de ingestelde speelvorm.');
        }
      }
      if(unique(matchIds).length!==matchIds.length)errors.push('Wedstrijd-IDs zijn dubbel.');
      if(JSON.stringify(s).length>850000)errors.push('Het bestand is te groot voor deze versie.');
    } catch(e) {errors.push('De structuur van het bestand is ongeldig: '+e.message);}
    return {ok:!errors.length,errors:unique(errors)};
  }
  function demoTournament() {
    const names=['Finn de Vries & Yara van Gent','Eline van Loon & Puck Sander','Luuk van Dam & Anne Martens','Sara Peeters & Maud van Vliet','Noah Visser & Roos Bakker','Mila de Groot & Bram Smit','Jesse Meijer & Tess de Boer','Lotte van Dijk & Daan Jansen','Sem Kok & Eva Vermeer','Nora Mulder & Tim Bos','Lars Hendriks & Isa van Leeuwen','Sophie de Wit & Milan Vos','Sam van den Berg & Emma Kuiper','Julia Kramer & Thomas van Rijn','Levi Peters & Fien Willems','Nina Scholten & Stijn Jacobs','Floris Verhoeven & Floor Dekker','Ruben van Beek & Liv Hoekstra','Zoë van Houten & Max Dijkstra','Jasper Smits & Luna van Aalst','Fenna Vink & Olivier de Haas','Tijn Sanders & Esmée Brouwer','Sven van Gils & Suze Molenaar','Elin van Es & Mees de Jong','Rosa de Lange & Bas Timmer','Joris Hermans & Lieke van Eijk','Amir Blom & Noor Aarts','Lena Post & Noud van der Meer','Diede Prins & Joep Schouten','Mats van Dalen & Cato van Hoorn','Hugo Wolters & Fleur Koster','Lynn van Zanten & Wout van der Linden'];
    const s=createTournament({name:'TEST · Vedettencup 32 koppels',isTest:true,pairs:names,settings:{drawMethod:'ordered'}});
    return dispatch(s,{id:uid('demo-proposal'),type:'PROPOSE_STAGE',payload:{seed:'vedetten32-demo'}},{role:'admin'});
  }
  return {VERSION,defaultSettings,createTournament,demoTournament,dispatch,standings,tableView,qualificationIssues,validateProposal,validateState,validateSettings,nextStageId,sourceFingerprint,roundRobin};
});
