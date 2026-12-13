(async function(){
  'use strict';
  if(window.top!==window)return;
  const checks=[],errors=[],stores=[];
  window.addEventListener('error',e=>errors.push(String(e.message)));
  window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  const post=data=>fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const assert=(ok,message)=>{if(!ok)throw new Error(message);};
  async function check(name,fn){await fn();checks.push(name);await post({progress:name});}
  async function throws(fn,message){let error;try{await fn();}catch(e){error=e;}assert(!!error,message);return error;}
  async function instance(role){
    const frame=document.createElement('iframe');frame.src='/qa-fixture?child=1';frame.style.display='none';
    const ready=new Promise(r=>frame.onload=r);document.body.append(frame);await ready;
    const store=await frame.contentWindow.VCStore.open({mode:'local',role});stores.push(store);
    assert(store.db.persistent,'The test must use real IndexedDB, not memory fallback');
    return store;
  }
  try{
    assert(window.VCEngine&&window.VCStore,'Engine/store did not load');
    const admin=await instance('admin');
    let s=VCEngine.demoTournament();
    if(!s.activeStageId){
      if(!s.proposal)s=VCEngine.dispatch(s,{id:'qa-propose',type:'PROPOSE_STAGE',payload:{}},{role:'admin'});
      s=VCEngine.dispatch(s,{id:'qa-start',type:'START_STAGE',payload:{proposalId:s.proposal.proposalId}},{role:'admin'});
    }
    await admin.create(s);const tid=s.id,tables=[];
    const saveWinner=async(store,tableId,id,winnerSide='a')=>{
      const state=await store.get(tid),m=VCEngine.tableView(state,tableId).active;
      assert(!!m,'Expected an active match at table '+tableId);
      const action={id,type:'MATCH_RESULT',payload:{matchId:m.id,winner:m[winnerSide],framesA:winnerSide==='a'?1:0,framesB:winnerSide==='b'?1:0,bankA:0,bankB:1,expectedMatchRevision:m.revision}};
      const stateAfter=await store.dispatch(tid,action);return {state:stateAfter,match:m,action};
    };
    await check('Eight iframe devices claim separate table sessions in actual IndexedDB',async()=>{
      for(let i=1;i<=8;i++){
        const table=await instance('viewer'),issued=await admin.issuePairing(tid,String(i));
        const claim=await table.claimPairing(issued.token);assert(claim.tableId===String(i),'Wrong claimed table');tables.push(table);
      }
    });
    let saved;
    await check('Concurrent results on all eight tables are preserved',async()=>{
      saved=await Promise.all(tables.map((t,i)=>saveWinner(t,String(i+1),'qa-score-'+i)));
      const state=await admin.get(tid),stage=state.stages.find(x=>x.id===state.activeStageId);
      assert(stage.matches.filter(m=>m.status==='completed').length===8,'Lost concurrent result');
      const m=saved[0].match,rows=VCEngine.standings(state,stage.id,m.poolId);
      assert(rows.find(r=>r.pairId===m.b).points===1,'Losing pair bankshot point missing');
    });
    await check('Action retry is idempotent and stale revisions cannot overwrite a result',async()=>{
      const before=await admin.get(tid);await admin.dispatch(tid,saved[0].action);
      assert((await admin.get(tid)).revision===before.revision,'Duplicate action changed state');
      await throws(()=>admin.dispatch(tid,{...saved[0].action,id:'qa-stale'}),'Stale revision accepted');
    });
    await check('Table permissions and read-only viewer are enforced',async()=>{
      const state=await admin.get(tid),m=VCEngine.tableView(state,'2').active;
      await throws(()=>tables[0].dispatch(tid,{id:'qa-cross',type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision}}),'Other table accepted');
      const viewer=await instance('viewer');
      await throws(()=>viewer.dispatch(tid,{id:'qa-viewer',type:'PAUSE',payload:{paused:true}}),'Viewer wrote');
    });
    await check('Phone takeover invalidates the previous tablet and one-time pairing token',async()=>{
      const phone=await instance('viewer'),issued=await admin.issuePairing(tid,'1');
      await phone.claimPairing(issued.token);
      await throws(()=>saveWinner(tables[0],'1','qa-revoked'),'Old tablet remained authorized');
      const other=await instance('viewer');
      await throws(()=>other.claimPairing(issued.token),'Used pairing code accepted');
      tables[0]=phone;
    });
    await check('Central fallback blocks tablet input, permits admin and keeps saved results',async()=>{
      await admin.dispatch(tid,{id:'qa-central',type:'SET_TABLE',payload:{tableId:'1',patch:{mode:'central'}}});
      await throws(()=>saveWinner(tables[0],'1','qa-central-deny'),'Tablet wrote in central mode');
      await saveWinner(admin,'1','qa-central-admin');
      const secondAdmin=await instance('admin'),state=await secondAdmin.get(tid);
      assert(state.stages.find(x=>x.id===state.activeStageId).matches.filter(m=>m.status==='completed').length===9,'Saved state missing on reopen');
    });
    await check('BroadcastChannel notifies an independent viewer when admin updates',async()=>{
      const viewer=await instance('viewer');let latest;
      const stop=await viewer.subscribe(tid,state=>{latest=state;});
      const before=(await admin.get(tid)).revision;
      await admin.dispatch(tid,{id:'qa-paused',type:'PAUSE',payload:{paused:true}});
      for(let i=0;i<30&&(!latest||latest.revision<=before);i++)await new Promise(r=>setTimeout(r,40));
      stop();assert(latest&&latest.revision>before&&latest.paused,'Viewer did not receive update');
    });
    assert(!errors.length,'Unexpected browser errors: '+errors.join('; '));
    await post({ok:true,checks,errors,storage:'Real WebKitGTK IndexedDB; independent iframe contexts',limitation:'Local integration only. Cloud Functions/Firestore rules and physical device networking still require deployed-environment tests.'});
  }catch(e){await post({ok:false,checks,errors,error:String(e.message||e),stack:e.stack});}
  finally{stores.forEach(s=>s.close());}
})();
