'use strict';
/* Exercises the real queue/reconciliation code with a fake remote command
   transport. Firebase SDK/emulator integration is deliberately a separate test. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Engine=require('../src/engine.js');const clone=x=>JSON.parse(JSON.stringify(x));
let index=0;
const act=(type,payload)=>({id:'queue-test-'+(++index),type,payload});
function prepare(){
  let server=Engine.dispatch(Engine.demoTournament(),act('START_STAGE',{}),{role:'admin'});
  const module={exports:{}},context={module,VCEngine:Engine,console,Date,Map,Set,Promise,crypto:require('node:crypto').webcrypto};context.globalThis=context;
  const source=fs.readFileSync(require.resolve('../src/store.js'),'utf8').replace('return {open,validateState,VERSION:', 'return {CloudStore,open,validateState,VERSION:');
  vm.runInNewContext(source,context);const {CloudStore}=module.exports;
  const saved=new Map(),storage={persistent:true,get:async(s,k)=>saved.has(k)?{key:k,value:clone(saved.get(k))}:undefined,putMeta:async(k,v)=>saved.set(k,clone(v)),close(){}};
  const auth={currentUser:{uid:'test-admin',email:'emulator@example.invalid'}},app={options:{projectId:'demo-queue'}};
  const statuses=[];const store=new CloudStore({onStatus:s=>statuses.push(clone(s))},storage,{},app,auth,null,null);store.role='admin';
  store.cache.set(server.id,{server:clone(server),local:clone(server),pending:[]});store.pending.set(server.id,[]);
  store.rawCall=async(name,data)=>{
    assert.equal(name,'vcCommand');
    const duplicate=server.appliedActionIds.includes(data.action.id);
    if(!duplicate && data.expectedRevision!==undefined && data.expectedRevision!==server.revision)throw Object.assign(new Error('Online toernooi is gewijzigd.'),{code:'aborted'});
    server=Engine.dispatch(server,data.action,{role:'admin'});store.serverConfirmed=true;
    return {state:clone(server),duplicate};
  };
  function apply(action){server=Engine.dispatch(server,action,{role:'admin'});return clone(server);}
  function score(state,table,winnerSide='a'){
    const m=Engine.tableView(state,table).active;
    return act('MATCH_RESULT',{matchId:m.id,winner:m[winnerSide],framesA:winnerSide==='a'?1:0,framesB:winnerSide==='b'?1:0,bankA:0,bankB:1,expectedMatchRevision:m.revision});
  }
  return {store,storage,saved,statuses,id:server.id,server:()=>clone(server),apply,score,CloudStore,auth,app};
}
test('offline central result replays alongside another table without overwriting it',async()=>{
  const f=prepare();f.store.networkOnline=false;const local=await f.store.dispatch(f.id,f.score(f.server(),'1'));
  assert.equal(local.stages[0].matches.filter(m=>m.status==='completed').length,1);assert.equal((await f.store.getPending(f.id)).length,1);
  f.apply(f.score(f.server(),'2'));await f.store.receiveServer(f.id,f.server(),true);
  const saved=await f.store.reconcile(f.id);assert.equal(saved.stages[0].matches.filter(m=>m.status==='completed').length,2);assert.equal((await f.store.getPending(f.id)).length,0);
  assert.equal(f.saved.get(f.store.cacheKey(f.id)).pending.length,0);f.store.close();
});
test('same-match conflict remains pending, survives reload and can be consciously discarded',async()=>{
  const f=prepare();f.store.networkOnline=false;await f.store.dispatch(f.id,f.score(f.server(),'1','a'));
  f.apply(f.score(f.server(),'1','b'));await f.store.receiveServer(f.id,f.server(),true);
  await assert.rejects(f.store.reconcile(f.id));assert.equal((await f.store.getPending(f.id))[0].status,'conflict');
  const restored=new f.CloudStore({},f.storage,{},f.app,f.auth,null,null);restored.role='admin';await restored.loadCache(f.id);assert.ok(restored.conflicts.get(f.id));
  const state=await restored.discardPending(f.id);assert.equal((await restored.getPending(f.id)).length,0);const m=state.stages[0].matches.find(m=>m.status==='completed');assert.equal(m.winner,m.b);
  restored.close();f.store.close();
});
test('an acknowledged-on-server but retried offline action is not counted twice',async()=>{
  const f=prepare(),action=f.score(f.server(),'1');f.store.networkOnline=false;
  await f.store.dispatch(f.id,action);f.apply(action);const before=f.server().revision;
  const final=await f.store.reconcile(f.id);assert.equal(final.revision,before);assert.equal(final.stages[0].matches.filter(m=>m.status==='completed').length,1);f.store.close();
});
test('offline table cannot silently save and unavailable durable storage blocks central queue',async()=>{
  const f=prepare();f.store.networkOnline=false;f.store.role='table';await assert.rejects(f.store.dispatch(f.id,f.score(f.server(),'1')),e=>e.code==='OFFLINE_TABLE');
  f.store.role='admin';f.storage.persistent=false;await assert.rejects(f.store.dispatch(f.id,f.score(f.server(),'1')),e=>e.code==='NO_DURABLE_STORAGE');
  assert.equal((await f.store.getPending(f.id)).length,0);f.store.close();
});
test('a queued structural decision requires the same source revision',async()=>{
  const f=prepare();f.store.networkOnline=false;await f.store.dispatch(f.id,act('PAUSE',{paused:true}));f.apply(f.score(f.server(),'2'));
  await assert.rejects(f.store.reconcile(f.id),e=>e.code==='aborted');assert.equal(f.server().paused,false);f.store.close();
});
