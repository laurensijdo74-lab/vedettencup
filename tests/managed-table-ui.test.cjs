'use strict';
/* UI state/markup test with a mock DOM and cloud adapter; not a browser or live Firebase test. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../src/engine.js');
async function fixture(initialBinding=null,marker=null){
 let state=E.demoTournament();state.id='demo-managed';state=E.dispatch(state,{id:'start-mock',type:'START_STAGE',payload:{}},{role:'admin'});
 let binding=initialBinding,listener,subscription,status;
 const storage=new Map(marker?[['vc.tableDevice',marker]]:[]),elements=new Map();
 const element=(key)=>{if(!elements.has(key))elements.set(key,{innerHTML:'',hidden:true,open:false,value:'',showModal(){this.open=true;},close(){this.open=false;}});return elements.get(key);};
 const loc=new URL(marker?'https://example.invalid/':'https://example.invalid/#mode=table&tournament=demo-managed');
 const store={kind:'cloud',role:'viewer',tableId:null,async getBinding(){this.role=binding?'table':'viewer';this.tableId=binding?.tableId||null;return binding;},async getTableOptions(){return {pinEnabled:true,tables:Array.from({length:8},(_,i)=>({id:String(i+1),available:i!==1}))};},async claimTablePin(tid,tableId,pin){if(pin!=='1234')throw Error('Onjuiste pincode.');binding={role:'table',tournamentId:tid,tableId,epoch:1};await this.getBinding();return binding;},async claimPairing(){return this.claimTablePin('demo-managed','1','1234');},async heartbeat(){return {active:!!binding};},watchBinding(cb){listener=cb;return ()=>listener=null;},async get(){return structuredClone(state);},async subscribe(id,cb){subscription=cb;return ()=>subscription=null;},async list(){return [];},close(){},async dispatch(id,act){state=E.dispatch(state,act,{role:this.role,tableId:this.tableId});subscription?.(structuredClone(state));return structuredClone(state);}};
 const ctx={console,URL,URLSearchParams,Date,JSON,crypto:require('node:crypto').webcrypto,location:loc,history:{replaceState(a,b,url){loc.href=url;},pushState(a,b,url){loc.href=url;}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},document:{body:{},visibilityState:'visible',querySelector:element,addEventListener(){}},addEventListener(){},setTimeout(){return 1;},clearTimeout(){},setInterval(){return 1;},clearInterval(){},fetch:async()=>({ok:true,json:async()=>({firebase:{projectId:'demo-managed'},region:'europe-west1'})}),VCEngine:E,VC_BUILD_MODE:'admin',VCStore:{async open(opts){status=opts.onStatus;status({online:true,label:'Online bevestigd',pending:0});await store.getBinding();return store;}}};ctx.window=ctx;ctx.globalThis=ctx;
 const code=fs.readFileSync(require.resolve('../src/ui.js'),'utf8').replace('boot();\n})();','window.__uiTest={action,switchMode};window.__bootPromise=boot();\n})();');vm.runInNewContext(code,ctx);await ctx.__bootPromise;
 const html=()=>element('#app').innerHTML,app=ctx.VCApp.app,act=(a,d={})=>ctx.__uiTest.action({dataset:{action:a,...d}});
 return {html,app,element,act,storage,loc,ctx,status:online=>status({online,label:online?'Online bevestigd':'Verbinding verbroken',pending:0}),async revoke(){binding=null;listener?.({revoked:true});await new Promise(r=>setImmediate(r));}};
}
test('table setup selects free table, locks UI, keeps route on back and rejects management action',async()=>{
 const f=await fixture();assert.match(f.html(),/Kies je tafel/);assert.match(f.html(),/value="2" disabled/);assert.doesNotMatch(f.html(),/data-action="admin"/);
 f.element('#setup-table').value='1';f.element('#table-pin').value='0000';await assert.rejects(f.act('pin-claim'),/Onjuiste pincode/);f.element('#table-pin').value='1234';await f.act('pin-claim');
 assert.equal(f.app.tableId,'1');assert.equal(f.storage.get('vc.tableDevice'),'demo-managed');assert.match(f.html(),/data-action="score"/);assert.doesNotMatch(f.html(),/data-action="admin"|class="brand" href/);
 await f.act('admin');await f.ctx.__uiTest.switchMode('admin');assert.equal(f.app.mode,'table');assert.match(f.loc.hash,/mode=table/);
 f.status(false);assert.doesNotMatch(f.html(),/data-action="score"/);f.status(true);assert.match(f.html(),/data-action="score"/);
});
test('persisted binding reopens table from bare URL; remote revoke closes score dialog and allows fresh PIN pairing',async()=>{
 const f=await fixture({role:'table',tournamentId:'demo-managed',tableId:'1',epoch:1},'demo-managed');assert.equal(f.app.tableId,'1');assert.match(f.html(),/Vergrendeld|🔒/);
 f.element('#modal').open=true;f.element('#winner').hidden=false;await f.revoke();assert.equal(f.app.state,null);assert.equal(f.app.tableId,null);assert.equal(f.element('#modal').open,false);assert.equal(f.element('#winner').hidden,true);assert.match(f.html(),/Kies je tafel/);assert.doesNotMatch(f.html(),/data-action="admin"|data-action="score"/);
 f.element('#setup-table').value='3';f.element('#table-pin').value='1234';await f.act('pin-claim');assert.equal(f.app.tableId,'3');assert.match(f.html(),/Tafel 3/);
});
