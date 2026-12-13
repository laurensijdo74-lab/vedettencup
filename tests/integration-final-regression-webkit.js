(async function(){
  'use strict';if(window.top!==window)return;
  const checks=[],errors=[],details={};
  const post=data=>fetch(window.__VC_QA_REPORT_URL||'/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const assert=(ok,message)=>{if(!ok)throw new Error(message);};
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn,message='Action timeout'){for(let i=0;i<200;i++){if(fn())return;await delay(35);}throw Error(message);}
  async function click(selector){const el=document.querySelector(selector);assert(el,'Missing '+selector);assert(!el.disabled,'Disabled '+selector);el.click();await delay(40);await until(()=>!VCApp.app.busy);await delay(40);}
  async function change(selector,value){const el=document.querySelector(selector);assert(el,'Missing '+selector);el.value=value;const before=VCApp.app.state.revision;el.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>VCApp.app.state.revision>before);await delay(50);}
  async function check(name,fn){await fn();checks.push(name);await post({progress:name});}
  const state=()=>VCApp.app.state;
  window.addEventListener('error',e=>errors.push(String(e.message)));
  window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  window.confirm=()=>true;
  try{
    await until(()=>window.VCApp?.app.store&&document.querySelector('[data-action="demo"]'),'App boot failed');
    await click('[data-action="demo"]');await click('[data-action="start-stage"]');
    await check('Unresolved tied ranks are not marked qualified; started-round participant edits are blocked',async()=>{
      await click('[data-action="nav"][data-page="rounds"]');assert(!document.querySelector('.standings tr.qualified'),'Tied initial rows marked qualified');
      await click('[data-action="nav"][data-page="participants"]');await click('[data-action="edit-participants"]');
      assert(!document.querySelector('#modal').open,'Participant editor opened after round start');assert(document.querySelector('#toast').textContent.includes('herstel'),'Guard did not explain deliberate recovery');
    });
    const m=VCApp.engine.tableView(state(),'1').active;
    await VCApp.dispatch('MATCH_RESULT',{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision});
    const originalDate=state().stages[0].rules.date;
    await check('Future date edit followed by current scoring recalculation preserves the stage snapshot',async()=>{
      await click('[data-action="nav"][data-page="settings"]');
      document.querySelector('[data-setting="date"]').value='2026-12-21';
      await click('[data-action="save-settings"]');assert(state().settings.date==='2026-12-21','Future date edit failed');
      assert(state().stages[0].rules.date===originalDate,'Future date changed current stage snapshot');
      document.querySelector('#settings-scope').value='current';document.querySelector('[data-setting="winPoints"]').value='3';
      await click('[data-action="save-settings"]');
      assert(state().settings.winPoints===3&&state().stages[0].rules.winPoints===3,'Current scoring patch failed');
      assert(state().settings.date==='2026-12-21'&&state().stages[0].rules.date===originalDate,'Scoring recalculation overwrote date snapshot');
      assert(VCApp.engine.standings(state(),'R1',m.poolId).find(r=>r.pairId===m.a).points===3,'Standings not recalculated');
      details.settings={futureDate:state().settings.date,stageDate:state().stages[0].rules.date,winPoints:state().stages[0].rules.winPoints};
    });
    await check('Extra-place multi-select persists two IDs; invalid last-pool table count is rejected',async()=>{
      const select=document.querySelector('[data-setting="extraPairIds"]');assert(select?.multiple,'Extra-place control is not multi-select');
      const chosen=[select.options[2].value,select.options[6].value];for(const o of select.options)o.selected=chosen.includes(o.value);
      await click('[data-action="save-settings"]');assert(JSON.stringify(state().settings.extraPairIds)===JSON.stringify(chosen),'Multi-select values not saved');
      const revision=state().revision;document.querySelector('[data-setting="stageTables.R2"]').value='1,2,3,4,5,6,7';await click('[data-action="save-settings"]');
      assert(state().revision===revision,'Invalid seven-pool last round accepted');assert(document.querySelector('#toast').textContent.includes('acht'),'Missing eight-winners validation');
      await click('[data-action="nav"][data-page="settings"]');
      document.querySelector('[data-setting="secondRound"]').value='false';
      for(const o of document.querySelector('[data-setting="extraPairIds"]').options)o.selected=false;
      await click('[data-action="save-settings"]');assert(state().settings.secondRound===false,'Direct quarterfinal setting failed');
    });
    for(const initial of state().stages[0].matches.filter(x=>x.status==='scheduled')){
      const current=state().stages[0],x=current.matches.find(x=>x.id===initial.id),p=current.pools.find(p=>p.id===x.poolId),winner=p.pairIds.indexOf(x.a)<p.pairIds.indexOf(x.b)?x.a:x.b;
      await VCApp.dispatch('MATCH_RESULT',{matchId:x.id,winner,framesA:winner===x.a?1:0,framesB:winner===x.b?1:0,bankA:0,bankB:0,expectedMatchRevision:x.revision});
    }
    await check('Manual knockout swap retains every eligible candidate and starts after a valid full swap',async()=>{
      assert(state().proposal?.id==='QF','Direct quarterfinal proposal missing');await click('[data-action="nav"][data-page="rounds"]');
      assert(document.querySelectorAll('.standings tr.qualified').length===8,'Direct knockout highlighted more than one qualifier per pool');
      const p=state().proposal,[first,second]=p.matches,originalFirst=first.a,originalSecond=second.a,eligible=p.participantIds.slice();
      await change(`[data-change="proposal-ko"][data-match="${first.id}"][data-field="a"]`,originalSecond);
      assert(!VCApp.engine.validateProposal(state()).ok,'Half swap with duplicate entrant accepted');
      const secondSelect=document.querySelector(`[data-change="proposal-ko"][data-match="${second.id}"][data-field="a"]`);
      assert([...secondSelect.options].some(o=>o.value===originalFirst),'Displaced eligible entrant disappeared from menu');
      assert(secondSelect.options.length===8&&JSON.stringify(state().proposal.participantIds)===JSON.stringify(eligible),'Eligible field changed while editing');
      await change(`[data-change="proposal-ko"][data-match="${second.id}"][data-field="a"]`,originalFirst);
      assert(VCApp.engine.validateProposal(state()).ok,'Complete swap rejected');
      await click('[data-action="start-stage"]');assert(state().activeStageId==='QF','Valid swapped bracket did not start');
      details.knockout={eligible:eligible.length,matches:state().stages.at(-1).matches.length,stage:state().activeStageId};
    });
    await check('Viewer keeps receiving live DOM updates after leaving the settings page',async()=>{
      await click('[data-action="nav"][data-page="settings"]');
      await click('[data-action="view"]');assert(VCApp.app.mode==='viewer','Viewer mode was not opened');
      const other=await VCStore.open({mode:'local',role:'admin'}),current=VCApp.engine.tableView(state(),'1').active;
      await other.dispatch(state().id,{id:'external-viewer-after-settings',type:'MATCH_RESULT',payload:{matchId:current.id,winner:current.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:current.revision}});
      await until(()=>document.querySelector('[data-action="viewer-table"][data-table="1"]')?.textContent.includes('Alle toegewezen wedstrijden zijn afgerond.'),'Viewer DOM stopped receiving external updates after settings');
      other.close();
    });
    assert(!errors.length,'Unexpected browser error '+errors.join('; '));
    await post({ok:true,checks,errors,details,scope:'Narrow final browser regression on rebuilt distribution; expected validation errors deliberately exercised.'});
  }catch(e){await post({ok:false,checks,errors,details,error:String(e.message||e),stack:e.stack,toast:document.querySelector('#toast')?.textContent});}
})();
