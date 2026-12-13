'use strict';
/* Endpoint policy tests using a transactional in-memory Firestore double.
   This is not a substitute for cloud-emulator.test.cjs or physical devices. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Engine=require('../src/engine.js'),Validation=require('../functions/validation.cjs');
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
class HttpsError extends Error {constructor(code,message,details){super(message);this.code=code;this.details=details;}}
function fixture(){
  const data=new Map([['admins/admin',{enabled:true}]]);let lock=Promise.resolve();
  function snapshot(ref){const value=clone(data.get(ref.path));return {ref,exists:value!==undefined,data:()=>clone(value),get:key=>value && value[key]};}
  function ref(path){return {path,get:async()=>snapshot(ref(path)),collection:name=>collection(path+'/'+name)};}
  function collection(path){
    return {
      doc:id=>ref(path+'/'+id),
      where:(key,op,value)=>({get:async()=>({docs:[...data].filter(([p,v])=>p.startsWith(path+'/')&&p.slice(path.length+1).indexOf('/')<0&&v[key]===value).map(([p])=>snapshot(ref(p)))})})
    };
  }
  const db={collection,runTransaction(fn){const run=lock.then(async()=>{let writing=false;const writes=[];const tx={
    async get(r){if(writing)throw new Error('Firestore reads must precede writes');return snapshot(r);},
    set(r,value,options){writing=true;writes.push(()=>data.set(r.path,options&&options.merge?{...data.get(r.path),...clone(value)}:clone(value)));},
    create(r,value){writing=true;writes.push(()=>{if(data.has(r.path))throw new Error('Document already exists');data.set(r.path,clone(value));});},
    update(r,value){writing=true;writes.push(()=>{if(!data.has(r.path))throw new Error('Document missing');data.set(r.path,{...data.get(r.path),...clone(value)});});}
  };const result=await fn(tx);writes.forEach(fn=>fn());return result;});lock=run.catch(()=>{});return run;}};
  const exports={};const sandbox={exports,process:{env:{}},console,Date,Buffer,require(name){
    if(name==='firebase-functions/v2/https')return {onCall:(o,f)=>f,HttpsError};
    if(name==='firebase-admin/app')return {initializeApp:()=>{}};
    if(name==='firebase-admin/firestore')return {getFirestore:()=>db};
    if(name==='./engine.cjs')return Engine;
    if(name==='./validation.cjs')return Validation;
    return require(name);
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../functions/index.js'),'utf8'),sandbox);
  const call=(name,body,uid='admin')=>exports[name]({data:body,auth:uid?{uid}:null});
  async function setup(){let s=Engine.demoTournament();await call('vcCreate',{state:s});const r=await call('vcCommand',{tournamentId:s.id,action:{id:'start',type:'START_STAGE',payload:{}}});return r.state;}
  async function pair(s,tableId,uid){const p=await call('vcIssuePairing',{tournamentId:s.id,tableId});await call('vcClaimPairing',{token:p.token},uid);return p;}
  function state(id){return clone(data.get('vcTournaments/'+id));}
  return {call,setup,pair,state,data};
}
let n=0;
function score(s,tableId){const m=Engine.tableView(s,tableId).active;return {id:'score-'+(++n),type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:1,expectedMatchRevision:m.revision}};}
test('eight table endpoints retain simultaneous results and reject writing another table',async()=>{
  const f=fixture(),s=await f.setup();for(let i=1;i<=8;i++)await f.pair(s,String(i),'tablet'+i);
  await Promise.all(Array.from({length:8},(_,j)=>f.call('vcCommand',{tournamentId:s.id,action:score(s,String(j+1))},'tablet'+(j+1))));
  const latest=f.state(s.id);assert.equal(latest.stages[0].matches.filter(m=>m.status==='completed').length,8);
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action:score(latest,'2')},'tablet1'));
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action:{id:'settings',type:'SET_SETTINGS',payload:{patch:{winPoints:10}}}},'tablet1'));
});
test('idempotent receipts prevent duplicate scores and stale same-match revisions fail',async()=>{
  const f=fixture(),s=await f.setup();await f.pair(s,'1','tablet');const action=score(s,'1');
  const first=await f.call('vcCommand',{tournamentId:s.id,action},'tablet');
  const retry=await f.call('vcCommand',{tournamentId:s.id,action},'tablet');assert.equal(retry.duplicate,true);assert.equal(retry.state.revision,first.state.revision);
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action:{...action,id:'stale-edit'}},'admin'));
});
test('phone takeover and central mode revoke table writes but preserve management entry',async()=>{
  const f=fixture(),s=await f.setup();const p=await f.pair(s,'1','old');await assert.rejects(f.call('vcClaimPairing',{token:p.token},'other'));
  await f.pair(s,'1','phone');const action=score(s,'1');await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action},'old'));
  await f.call('vcCommand',{tournamentId:s.id,action:{id:'central',type:'SET_TABLE',payload:{tableId:'1',patch:{mode:'central'}}}});
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action},'phone'));
  const saved=await f.call('vcCommand',{tournamentId:s.id,action},'admin');assert.equal(saved.state.stages[0].matches.find(m=>m.id===action.payload.matchId).status,'completed');
});
test('moving one phone to another table does not let stale-table revocation revoke its new binding',async()=>{
  const f=fixture(),s=await f.setup();await f.pair(s,'1','phone');const next=await f.call('vcIssuePairing',{tournamentId:s.id,tableId:'2'});await assert.rejects(f.call('vcClaimPairing',{token:next.token},'phone'));await f.call('vcRevokeTable',{tournamentId:s.id,tableId:'1'});await f.pair(s,'2','phone');
  await f.call('vcRevokeTable',{tournamentId:s.id,tableId:'1'});
  const who=await f.call('vcWhoAmI',{},'phone');assert.equal(who.role,'table');assert.equal(who.tableId,'2');
  const statuses=await f.call('vcPairingStatus',{tournamentId:s.id});assert.equal(statuses.find(t=>t.tableId==='1').active,false);
  await f.call('vcCommand',{tournamentId:s.id,action:score(s,'2')},'phone');
});
test('publication and creation require trusted admin, unknown/unauthenticated users cannot score',async()=>{
  const f=fixture(),s=await f.setup();assert.equal(f.state(s.id).published,false);
  await assert.rejects(f.call('vcPublish',{tournamentId:s.id,published:true},'guest'));
  await assert.rejects(f.call('vcCreate',{state:{...s,id:s.id+'-x'}},'guest'));
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,action:score(s,'1')},null));
  await f.call('vcPublish',{tournamentId:s.id,published:true});assert.equal(f.state(s.id).published,true);
});
test('offline replay cannot silently apply a structural change against a newer server revision',async()=>{
  const f=fixture(),s=await f.setup();await f.call('vcCommand',{tournamentId:s.id,action:score(s,'1')});
  await assert.rejects(f.call('vcCommand',{tournamentId:s.id,expectedRevision:s.revision,action:{id:'offline-structural',type:'PAUSE',payload:{paused:true}}}),e=>e.code==='aborted');
  assert.equal(f.state(s.id).paused,false);
});

test('PIN registration is admin-only, requires free table and active device cannot switch',async()=>{
  const f=fixture(),s=await f.setup(),base={tournamentId:s.id};
  await assert.rejects(f.call('vcSetPairingPin',{...base,pin:'0123'},'guest'));
  await assert.rejects(f.call('vcSetPairingPin',{...base,pin:'123'}));
  await f.call('vcSetPairingPin',{...base,pin:'0123'});
  assert.equal(f.data.get('vcPairingPins/'+s.id).hash.length,64);assert.ok(!JSON.stringify(f.data.get('vcPairingPins/'+s.id)).includes('"0123"'));
  const opts=await f.call('vcTableOptions',base,'tab');assert.equal(opts.tables.length,8);assert.equal(opts.pinEnabled,true);
  await assert.rejects(f.call('vcClaimTablePin',{...base,tableId:'1',pin:'1234'},'tab'));
  const a=await f.call('vcClaimTablePin',{...base,tableId:'1',pin:'0123'},'tab');assert.equal(a.tableId,'1');
  await assert.rejects(f.call('vcClaimTablePin',{...base,tableId:'2',pin:'0123'},'tab'));
  await assert.rejects(f.call('vcClaimTablePin',{...base,tableId:'1',pin:'0123'},'phone'));
  const status=await f.call('vcPairingStatus',base);assert.equal(status.find(t=>t.tableId==='1').online,true);
  assert.equal((await f.call('vcHeartbeat',{},'tab')).active,true);
  await assert.rejects(f.call('vcRevokeTable',{...base,tableId:'1'},'tab'));
  await f.call('vcRevokeTable',{...base,tableId:'1'});assert.equal((await f.call('vcHeartbeat',{},'tab')).active,false);
  await assert.rejects(f.call('vcCommand',{...base,action:score(s,'1')},'tab'));
  await f.call('vcClaimTablePin',{...base,tableId:'2',pin:'0123'},'tab');
  await f.call('vcClaimTablePin',{...base,tableId:'1',pin:'0123'},'phone');
  await f.call('vcSetPairingPin',{...base,pin:null});assert.equal((await f.call('vcWhoAmI',{},'tab')).role,'table');
  await assert.rejects(f.call('vcClaimTablePin',{...base,tableId:'3',pin:'0123'},'guest'));
});
test('PIN guess budget is global across anonymous accounts and reset is restricted to admin',async()=>{
  const f=fixture(),s=await f.setup(),base={tournamentId:s.id,tableId:'1'};await f.call('vcSetPairingPin',{...base,pin:'5678'});
  for(let i=0;i<10;i++)await assert.rejects(f.call('vcClaimTablePin',{...base,pin:'1111'},'guest'+i));
  await assert.rejects(f.call('vcClaimTablePin',{...base,pin:'5678'},'other'),/Te veel/);
  await f.call('vcSetPairingPin',{...base,pin:'5678'});await f.call('vcClaimTablePin',{...base,pin:'5678'},'other');
});
test('simultaneous PIN claims cannot both acquire same table',async()=>{
  const f=fixture(),s=await f.setup(),base={tournamentId:s.id,tableId:'1',pin:'1234'};await f.call('vcSetPairingPin',base);
  const r=await Promise.allSettled([f.call('vcClaimTablePin',base,'tab1'),f.call('vcClaimTablePin',base,'tab2')]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
});
