(async function(){
  'use strict';if(window.top!==window)return;
  const checks=[],errors=[],measurements=[];
  window.addEventListener('error',e=>errors.push(String(e.message)));
  window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  const post=data=>fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const assert=(ok,message)=>{if(!ok)throw new Error(message);};
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn,message,ms=8000){const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await delay(35);}throw new Error(message);}
  async function click(selector,doc=document){const el=doc.querySelector(selector);assert(el,'Missing button '+selector);assert(!el.disabled,'Disabled button '+selector);el.click();await delay(40);await until(()=>!VCApp.app.busy,'Action did not finish: '+selector);await delay(30);}
  async function check(name,fn){await fn();checks.push(name);await post({progress:name});}
  async function shot(name){window.scrollTo(0,0);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await delay(900);await post({_screenshot:name});}
  const state=()=>VCApp.app.state;
  let firstMatch,tournamentId;
  try{
    await until(()=>window.VCApp?.app.store&&document.querySelector('[data-action="demo"]'),'App did not boot');
    await check('Demo is a proposal with 32 couples, 8 pools and 48 first-round matches',async()=>{
      await click('[data-action="demo"]');tournamentId=state().id;
      assert(state().pairs.length===32,'Not 32 couples');assert(state().proposal.pools.length===8,'Not 8 pools');assert(state().proposal.matches.length===48,'Not 48 matches');assert(!state().activeStageId,'Demo started without management approval');
      await shot('ui-round-proposal');await click('[data-action="start-stage"]');assert(state().activeStageId==='R1','Start failed');
    });
    await check('All seven management pages render without script errors',async()=>{
      for(const page of ['overview','participants','rounds','matches','tables','settings','log']){await click(`[data-action="nav"][data-page="${page}"]`);assert(VCApp.app.page===page,'Wrong management page');assert(document.querySelector('#content').textContent.trim().length>100,'Empty page '+page);}
      await click('[data-action="nav"][data-page="overview"]');await shot('ui-admin');
    });
    await check('Tablet scores loser bankshot, confirms once and shows winner for four seconds',async()=>{
      await click('[data-action="table"][data-table="1"]');firstMatch=VCApp.engine.tableView(state(),'1').active;
      assert(VCApp.app.mode==='table','Tablet view failed');assert(location.hash.includes('mode=table'),'Tablet route is not internal');
      await click('[data-action="bank"][data-side="b"]');
      assert(VCApp.engine.tableView(state(),'1').active.bankB===1,'Bank draft missing');
      await shot('ui-tablet');
      await click(`[data-action="score"][data-winner="${firstMatch.a}"]`);
      assert(document.querySelector('#modal').open,'Winner confirmation not shown');
      await click('[data-action="save-score"]');const began=performance.now();
      assert(!document.querySelector('#winner').hidden,'Winner announcement missing');
      await delay(3500);assert(!document.querySelector('#winner').hidden,'Winner disappeared before four seconds');
      await until(()=>document.querySelector('#winner').hidden,'Winner stays longer than expected',1500);
      const duration=performance.now()-began;measurements.push({winnerAnnouncementMs:Math.round(duration)});assert(duration>=3850&&duration<4800,'Wrong announcement duration '+duration);
      const rows=VCApp.engine.standings(state(),'R1',firstMatch.poolId);
      assert(rows.find(r=>r.pairId===firstMatch.a).points===2,'Winner points incorrect');assert(rows.find(r=>r.pairId===firstMatch.b).points===1,'Losing bank point missing');
      assert(VCApp.engine.tableView(state(),'1').queue.length===4,'Next queue did not advance');
    });
    await check('Management can correct tablet result with a recorded reason',async()=>{
      await click('[data-action="admin"]');await click('[data-action="nav"][data-page="matches"]');
      await click(`[data-action="score"][data-match="${firstMatch.id}"]`);
      const select=document.querySelector('#score-winner');select.value=firstMatch.b;select.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#score-reason').value='QA: verkeerde winnaar onder toezicht hersteld';await click('[data-action="save-score"]');
      assert(state().stages[0].matches.find(m=>m.id===firstMatch.id).winner===firstMatch.b,'Correction not saved');
      assert(state().log.at(-1).reason.includes('onder toezicht'),'Correction reason not logged');
    });
    await check('Separate Kijken page opens overview, table detail and read-only scores',async()=>{
      const iframe=document.createElement('iframe');iframe.style='width:1024px;height:768px;position:fixed;left:0;top:0;z-index:10000;background:#102b26';iframe.src='/dist/kijken/index.html#tournament='+tournamentId;
      document.body.append(iframe);await until(()=>iframe.contentWindow.VCApp?.app.state,'Kijken did not load');
      const doc=iframe.contentDocument;assert(doc.querySelectorAll('.table-card').length===8,'Kijken missing tables');
      const table=doc.querySelector('[data-action="viewer-table"][data-table="1"]');assert(table,'Kijken table selector missing');table.click();await until(()=>iframe.contentWindow.VCApp.app.tableId==='1','Kijken table failed');
      assert(!doc.querySelector('[data-action="score"]'),'Viewer has score input');
      assert(doc.querySelector('.queue'),'Viewer missing queue');
      assert(doc.documentElement.scrollWidth<=1025,'Tablet viewport has horizontal overflow');
      measurements.push({viewport:'Kijken 1024x768',scrollWidth:doc.documentElement.scrollWidth});
      iframe.style.width='390px';iframe.style.height='844px';await delay(150);
      assert(doc.documentElement.scrollWidth<=391,'Mobile viewer overflows horizontally');
      measurements.push({viewport:'Kijken 390x844',scrollWidth:doc.documentElement.scrollWidth});
      await shot('ui-mobile-viewer');iframe.remove();
    });
    await check('First round completion proposes second round without starting; full 103-match flow reaches final',async()=>{
      const finish=async()=>{
        const st=state().stages.find(x=>x.id===state().activeStageId);
        for(const initial of st.matches.filter(m=>m.status==='scheduled')){
          const current=state().stages.find(x=>x.id===st.id),m=current.matches.find(x=>x.id===initial.id),pool=current.pools.find(x=>x.id===m.poolId),winner=pool?(pool.pairIds.indexOf(m.a)<pool.pairIds.indexOf(m.b)?m.a:m.b):m.a,target=m.kind==='tiebreak'?1:Math.floor(current.rules.bestOf[current.id]/2)+1;
          await VCApp.dispatch('MATCH_RESULT',{matchId:m.id,winner,framesA:winner===m.a?target:0,framesB:winner===m.b?target:0,bankA:0,bankB:0,expectedMatchRevision:m.revision});
        }
      };
      await finish();assert(state().activeStageId==='R1','Second round auto-started');
      assert(state().proposal?.id==='R2','Second-round proposal missing');assert(state().proposal.pools.filter(p=>p.division==='upper').length===4,'Upper branch incorrect');
      await click('[data-action="nav"][data-page="rounds"]');
      const p=state().proposal,p0=p.pools[0],p1=p.pools[1];
      const c0=document.querySelector(`[data-change="proposal-table"][data-pool="${p0.id}"]`);c0.value=p1.tableId;c0.dispatchEvent(new Event('change',{bubbles:true}));await delay(100);
      assert(!VCApp.engine.validateProposal(state()).ok,'Duplicate table was accepted');
      const c1=document.querySelector(`[data-change="proposal-table"][data-pool="${p1.id}"]`);c1.value=p0.tableId;c1.dispatchEvent(new Event('change',{bubbles:true}));await delay(100);
      assert(VCApp.engine.validateProposal(state()).ok,'Swapped tables rejected');
      for(const id of ['R2','QF','SF','F']){
        await click('[data-action="nav"][data-page="rounds"]');await click('[data-action="start-stage"]');assert(state().activeStageId===id,'Wrong next stage');await finish();
      }
      assert(state().stages.reduce((n,st)=>n+st.matches.length,0)===103,'Wrong total match count');
      assert(state().stages.at(-1).status==='completed','Final incomplete');await shot('ui-complete-tournament');
    });
    await check('Five-step wizard preserves ordered input and creates a draft without starting',async()=>{
      await click('[data-action="home"]');await click('[data-action="new"]');
      document.querySelector('#w-name').value='QA · eigen toernooi';document.querySelector('#w-test').checked=true;
      await click('[data-action="wizard-next"]');
      document.querySelector('#w-pairs').value=Array.from({length:32},(_,i)=>'Speler '+(i*2+1)+';Speler '+(i*2+2)).join('\n');
      await click('[data-action="wizard-next"]');assert(VCApp.app.wizard.step===2,'Participant step did not advance');
      document.querySelector('[data-setting="winPoints"]').value='3';document.querySelector('[data-setting="bankEnabled.QF"]').checked=true;
      await shot('ui-wizard-rules');await click('[data-action="wizard-next"]');
      document.querySelector('[data-setting="drawMethod"]').value='ordered';await click('[data-action="wizard-next"]');
      assert(VCApp.app.wizard.step===4,'Review step missing');await click('[data-action="wizard-create"]');
      assert(state().name==='QA · eigen toernooi','Wizard name lost');assert(!state().activeStageId,'Wizard auto-started');
      assert(state().settings.winPoints===3&&state().settings.bankEnabled.QF,'Wizard settings lost');
      assert(state().proposal.pools[0].pairIds.join(',')===state().pairs.slice(0,4).map(p=>p.id).join(','),'Ordered participants were redrawn');
    });
    assert(!errors.length,'Unexpected browser errors: '+errors.join('; '));
    await post({ok:true,checks,errors,measurements,scope:'Actual WebKitGTK DOM/IndexedDB, local mode. Firebase and physical device tests not executed.'});
  }catch(e){await post({ok:false,checks,errors,measurements,error:String(e.message||e),stack:e.stack,toast:document.querySelector('#toast')?.textContent});}
})();
