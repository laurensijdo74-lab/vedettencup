'use strict';
/* Run only against Firebase emulators. Never uses a production project. */
const assert = require('node:assert/strict');
const test = require('node:test');
const {createRequire} = require('node:module');
const path = require('node:path');
const Engine = require('../src/engine.js');
const projectId = process.env.GCLOUD_PROJECT || 'demo-vedettencup';
const enabled=projectId.startsWith('demo-') && !!process.env.FIRESTORE_EMULATOR_HOST && !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
test('Firebase cloud emulator: authentication, atomic writes, sessions and security rules', {
  skip:enabled?false:'Requires Auth, Firestore and Functions emulators with a demo- project; no live cloud test has run.'
}, async()=>{
const fromFunctions=createRequire(path.join(__dirname,'../functions/package.json'));
const {initializeApp}=fromFunctions('firebase-admin/app');
const {getFirestore}=fromFunctions('firebase-admin/firestore');
initializeApp({projectId});const db=getFirestore();
const authURL='http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake';
const functionURL='http://'+(process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001')+'/'+projectId+'/europe-west1/';
async function signup(email) {
  const r=await fetch(authURL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(email?{email,password:'Emulator-only-32!',returnSecureToken:true}:{returnSecureToken:true})});
  const json=await r.json();if(!r.ok)throw new Error(JSON.stringify(json));return json;
}
async function call(name,data,account) {
  const r=await fetch(functionURL+name,{method:'POST',headers:{'Content-Type':'application/json',...(account?{Authorization:'Bearer '+account.idToken}:{})},body:JSON.stringify({data})});
  const json=await r.json();if(json.error){const e=new Error(json.error.message);e.code=json.error.status;throw e;}assert.ok(r.ok);return json.result;
}
let n=0;const action=(type,payload)=>({id:'emulator-'+Date.now()+'-'+(++n),type,payload});
try {
  const admin=await signup('admin-'+Date.now()+'@vedetten.invalid');await db.doc('admins/'+admin.localId).set({enabled:true});
  const tablet1=await signup(),tablet2=await signup(),phone=await signup(),stranger=await signup();
  let state=Engine.demoTournament();state.id='emulator-'+Date.now();
  await call('vcCreate',{state},admin);
  await assert.rejects(call('vcCreate',{state:{...state,id:state.id+'-blocked'}},stranger));
  state=(await call('vcCommand',{tournamentId:state.id,action:action('START_STAGE',{})},admin)).state;
  async function pair(tableId,account){const p=await call('vcIssuePairing',{tournamentId:state.id,tableId},admin);const result=await call('vcClaimPairing',{token:p.token},account);return {p,result};}
  const token=await pair('1',tablet1);await pair('2',tablet2);
  await assert.rejects(call('vcClaimPairing',{token:token.p.token},stranger));
  const m1=Engine.tableView(state,'1').active,m2=Engine.tableView(state,'2').active;
  const resultAction=m=>action('MATCH_RESULT',{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:1,expectedMatchRevision:m.revision});
  const a1=resultAction(m1),a2=resultAction(m2);
  await Promise.all([call('vcCommand',{tournamentId:state.id,action:a1},tablet1),call('vcCommand',{tournamentId:state.id,action:a2},tablet2)]);
  state=(await db.doc('vcTournaments/'+state.id).get()).data();
  assert.equal(state.stages[0].matches.filter(m=>m.status==='completed').length,2,'Both simultaneous table results survive.');
  const revision=state.revision;
  const replay=await call('vcCommand',{tournamentId:state.id,action:a1},tablet1);assert.equal(replay.state.revision,revision);assert.equal(replay.duplicate,true);
  const next1=Engine.tableView(state,'1').active;
  await assert.rejects(call('vcCommand',{tournamentId:state.id,action:resultAction(next1)},tablet2));
  await assert.rejects(call('vcCommand',{tournamentId:state.id,action:action('SET_SETTINGS',{patch:{winPoints:7},scope:'future'})},tablet1));
  await pair('1',phone);
  await assert.rejects(call('vcCommand',{tournamentId:state.id,action:resultAction(next1)},tablet1));
  const race=await Promise.allSettled([call('vcCommand',{tournamentId:state.id,action:resultAction(next1)},phone),call('vcCommand',{tournamentId:state.id,action:resultAction(next1)},admin)]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1,'One same-match edit wins; the stale edit is rejected.');
  state=(await db.doc('vcTournaments/'+state.id).get()).data();
  await call('vcCommand',{tournamentId:state.id,action:action('SET_TABLE',{tableId:'1',patch:{mode:'central'}})},admin);
  const later=Engine.tableView(state,'1').active;await assert.rejects(call('vcCommand',{tournamentId:state.id,action:resultAction(later)},phone));
  await call('vcCommand',{tournamentId:state.id,action:resultAction(later)},admin);
  const fsURL='http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/'+projectId+'/databases/(default)/documents/vcTournaments/'+state.id;
  const direct=await fetch(fsURL,{method:'PATCH',headers:{Authorization:'Bearer '+phone.idToken,'Content-Type':'application/json'},body:JSON.stringify({fields:{name:{stringValue:'unauthorized'}}})});
  assert.equal(direct.status,403,'Direct client writes are blocked by rules.');
  const privateRead=await fetch(fsURL,{headers:{}});assert.equal(privateRead.status,403);
  await call('vcPublish',{tournamentId:state.id,published:true},admin);
  const publicRead=await fetch(fsURL);assert.equal(publicRead.status,200,'Viewer can read after explicit publication.');
  const pinAccount=await signup(),pinOther=await signup();
  const pinData={tournamentId:state.id,pin:'0123'};
  await assert.rejects(call('vcSetPairingPin',pinData,stranger));
  await call('vcSetPairingPin',pinData,admin);
  const options=await call('vcTableOptions',{tournamentId:state.id},pinAccount);assert.equal(options.pinEnabled,true);
  await assert.rejects(call('vcClaimTablePin',{...pinData,tableId:'3',pin:'9999'},pinAccount));
  await call('vcClaimTablePin',{...pinData,tableId:'3'},pinAccount);
  await assert.rejects(call('vcClaimTablePin',{...pinData,tableId:'4'},pinAccount));
  await assert.rejects(call('vcClaimTablePin',{...pinData,tableId:'3'},pinOther));
  assert.equal((await call('vcHeartbeat',{},pinAccount)).active,true);
  const pinsURL=fsURL.replace('/vcTournaments/','/vcPairingPins/');
  assert.equal((await fetch(pinsURL,{headers:{Authorization:'Bearer '+pinAccount.idToken}})).status,403,'PIN storage remains private.');
  await call('vcRevokeTable',{tournamentId:state.id,tableId:'3'},admin);
  assert.equal((await call('vcHeartbeat',{},pinAccount)).active,false);
  await assert.rejects(call('vcCommand',{tournamentId:state.id,action:resultAction(Engine.tableView(state,'3').active)},pinAccount));
  await call('vcClaimTablePin',{...pinData,tableId:'4'},pinAccount);
  await call('vcClaimTablePin',{...pinData,tableId:'3'},pinOther);
  // Reordering map keys must not invalidate a newly stored proposal after Firestore serialization.
  const second=Engine.demoTournament();second.id=state.id+'-fingerprint';
  await call('vcCreate',{state:second},admin);
  const reread=(await db.doc('vcTournaments/'+second.id).get()).data();assert.equal(Engine.validateProposal(reread).ok,true);
  await call('vcCommand',{tournamentId:second.id,action:action('START_STAGE',{})},admin);
  console.log('PASS cloud emulator v2: PIN, remote revoke, presence, private PIN storage and proposal round-trip.');
  console.log('PASS cloud emulator: role isolation, parallel scores, idempotency, same-match conflicts, takeover, central mode, rules and explicit publication.');
} finally { await db.terminate(); }
});
