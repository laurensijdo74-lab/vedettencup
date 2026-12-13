/* Optional real-browser IndexedDB integration suite.
 * Run: VC_CHROMIUM_PATH=/path/to/chromium node tests/integration-browser.cjs
 * Install Playwright separately if not provided by the runtime. Missing browser
 * exits 77 (not a pass). No Firebase project or production data is contacted.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
let playwright;
try { playwright = require('playwright'); } catch (_) {
  try { playwright = require(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || '', 'playwright')); }
  catch (_) { console.error('SKIP: Playwright is not installed.'); process.exit(77); }
}
const configured = process.env.VC_CHROMIUM_PATH;
const candidates = [configured, '/usr/lib/chromium/chromium', '/opt/google/chrome/chrome', playwright.chromium.executablePath()].filter(Boolean);
const executablePath = candidates.find(p => fs.existsSync(p));
if (!executablePath) { console.error('SKIP: no executable Chromium browser; this is not a successful browser test.'); process.exit(77); }
let server, browser, context;
const reports = [];
async function check(name, fn) { await fn(); reports.push(name); console.log('PASS:', name); }
const openFixture = async role => {
  const page = await context.newPage();
  await page.goto(baseURL);
  await page.evaluate(async role => { window.qaStore = await VCStore.open({mode:'local', role}); }, role);
  return page;
};
let baseURL;
(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') {
      res.writeHead(200, {'Content-Type':'text/html'});
      res.end('<!doctype html><meta charset="utf-8"><title>Vedettencup integration fixture</title><script src="/src/engine.js"></script><script src="/src/store.js"></script>');
      return;
    }
    if (!['/src/engine.js','/src/store.js'].includes(url.pathname)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type':'application/javascript'});
    res.end(fs.readFileSync(path.join(root, url.pathname)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}/`;
  browser = await playwright.chromium.launch({executablePath, headless:true, args:['--no-sandbox']});
  context = await browser.newContext();
  const admin = await openFixture('admin');
  const tid = await admin.evaluate(async () => {
    let s = VCEngine.demoTournament();
    if (!s.activeStageId) {
      if (!s.proposal) s = VCEngine.dispatch(s,{id:'qa-propose',type:'PROPOSE_STAGE',payload:{}},{role:'admin'});
      s = VCEngine.dispatch(s,{id:'qa-start',type:'START_STAGE',payload:{proposalId:s.proposal.proposalId}},{role:'admin'});
    }
    await qaStore.create(s); return s.id;
  });
  const tables = [];
  await check('Eight independent browser pages claim eight table sessions', async () => {
    for (let i=1;i<=8;i++) {
      const token = await admin.evaluate(async ({tid,tableId}) => (await qaStore.issuePairing(tid,tableId)).token,{tid,tableId:String(i)});
      const page = await openFixture('viewer');
      const claimed = await page.evaluate(async token => await qaStore.claimPairing(token),token);
      assert.equal(claimed.tableId,String(i)); tables.push(page);
    }
  });
  await check('Eight simultaneous table results survive separate IndexedDB transactions', async () => {
    await Promise.all(tables.map((page, i) => page.evaluate(async ({tid,tableId}) => {
      const s=await qaStore.get(tid),m=VCEngine.tableView(s,tableId).active;
      return qaStore.dispatch(tid,{id:'qa-result-'+tableId,type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:1,expectedMatchRevision:m.revision}});
    },{tid,tableId:String(i+1)})));
    const s = await admin.evaluate(async tid => await qaStore.get(tid),tid);
    assert.equal(s.stages.find(x=>x.id===s.activeStageId).matches.filter(x=>x.status==='completed').length,8);
  });
  await check('A table cannot edit a different physical table', async () => {
    const rejected=await tables[0].evaluate(async tid => {
      const s=await qaStore.get(tid),m=VCEngine.tableView(s,'2').active;
      try { await qaStore.dispatch(tid,{id:'qa-cross-table',type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision}}); return false; } catch (_) { return true; }
    },tid); assert.equal(rejected,true);
  });
  await check('Phone takeover revokes the old table session and token cannot be reused', async () => {
    const issued = await admin.evaluate(async tid => await qaStore.issuePairing(tid,'1'),tid);
    const phone = await openFixture('viewer');
    await phone.evaluate(async token => await qaStore.claimPairing(token), issued.token);
    assert.equal(await tables[0].evaluate(async tid => {
      const s=await qaStore.get(tid),m=VCEngine.tableView(s,'1').active;
      try { await qaStore.dispatch(tid,{id:'qa-old-session',type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision}}); return false; } catch (_) { return true; }
    },tid),true);
    const extra = await openFixture('viewer');
    assert.equal(await extra.evaluate(async token => {try {await qaStore.claimPairing(token);return false;}catch(_){return true;}},issued.token),true);
    tables[0]=phone;
  });
  await check('Central input mode blocks table writes while admin still enters a result', async () => {
    await admin.evaluate(async tid => await qaStore.dispatch(tid,{id:'qa-central',type:'SET_TABLE',payload:{tableId:'1',patch:{mode:'central'}}}),tid);
    assert.equal(await tables[0].evaluate(async tid => {
      const s=await qaStore.get(tid),m=VCEngine.tableView(s,'1').active;
      try { await qaStore.dispatch(tid,{id:'qa-central-deny',type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision}}); return false; } catch (_) { return true; }
    },tid),true);
    await admin.evaluate(async tid => {
      const s=await qaStore.get(tid),m=VCEngine.tableView(s,'1').active;
      await qaStore.dispatch(tid,{id:'qa-central-admin',type:'MATCH_RESULT',payload:{matchId:m.id,winner:m.a,framesA:1,framesB:0,bankA:0,bankB:0,expectedMatchRevision:m.revision}});
    },tid);
  });
  await check('Viewer role is read-only and reload retains all saved results', async () => {
    const viewer=await openFixture('viewer');
    assert.equal(await viewer.evaluate(async tid => {try{await qaStore.dispatch(tid,{id:'qa-viewer-deny',type:'PAUSE',payload:{paused:true}});return false;}catch(_){return true;}},tid),true);
    await admin.reload();
    await admin.evaluate(async () => {window.qaStore=await VCStore.open({mode:'local',role:'admin'});});
    const s=await admin.evaluate(async tid=>await qaStore.get(tid),tid);
    assert.equal(s.stages.find(x=>x.id===s.activeStageId).matches.filter(x=>x.status==='completed').length,9);
  });
  console.log(JSON.stringify({browser:'Chromium',checks:reports,limitation:'Same-browser origin integration; Firebase security rules and real-device networking require separate deployment tests.'},null,2));
})().catch(err => {console.error(err); process.exitCode=1;}).finally(async () => {
  if(context)await context.close(); if(browser)await browser.close(); if(server)await new Promise(r=>server.close(r));
});
