"""Chromium UI regression against a mocked cloud store. No live Firebase calls.
Run with Python Playwright and Chromium (set VC_CHROMIUM_PATH if needed).
"""
import os, pathlib, json
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text()
marker='<script>/* Vedettencup functional edition'
assert marker in html
mock=r'''<script>
(()=>{
 let state=VCEngine.demoTournament();state.id='demo-managed';state=VCEngine.dispatch(state,{id:'start-mock',type:'START_STAGE',payload:{}},{role:'admin'});
 let listener=null,subscription=null;
 const getBind=()=>JSON.parse(localStorage.getItem('mockBinding')||'null');
 const store={kind:'cloud',role:'viewer',tableId:null,
  async getBinding(){const b=getBind();this.role=b?'table':'viewer';this.tableId=b?.tableId||null;return b;},
  async getTableOptions(){return {pinEnabled:true,tables:Array.from({length:8},(_,i)=>({id:String(i+1),available:i!==1}))};},
  async claimTablePin(tid,tableId,pin){if(pin!=='1234')throw Error('Onjuiste pincode.');const b={role:'table',tournamentId:tid,tableId,epoch:1};localStorage.setItem('mockBinding',JSON.stringify(b));await this.getBinding();return b;},
  async claimPairing(){return this.claimTablePin('demo-managed','1','1234');},
  async heartbeat(){return {active:!!getBind()};},watchBinding(cb){listener=cb;return ()=>listener=null;},
  async get(){return structuredClone(state);},async subscribe(id,cb){subscription=cb;return ()=>subscription=null;},
  async dispatch(id,act){state=VCEngine.dispatch(state,act,{role:this.role,tableId:this.tableId});subscription?.(structuredClone(state));return structuredClone(state);},
  async list(){return [];},close(){},
 };
 window.mockRevoke=()=>{localStorage.removeItem('mockBinding');listener?.({revoked:true});};
 window.mockOnline=(online)=>window.__testStatus({online,label:online?'Online bevestigd':'Verbinding verbroken',pending:0});
 window.VCStore={...window.VCStore,async open(opts){window.__testStatus=opts.onStatus;opts.onStatus({online:true,label:'Online bevestigd',pending:0});await store.getBinding();return store;}};
})();
</script>'''
html=html.replace(marker,mock+marker,1)
base='http://127.0.0.1:8765/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('VC_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1024,'height':768})
    def intercept(route):
        if 'vedetten-config.json' in route.request.url:
            route.fulfill(status=200,content_type='application/json',body=json.dumps({'firebase':{'projectId':'demo-managed'},'region':'europe-west1'}))
        elif route.request.url.startswith(base):
            route.fulfill(status=200,content_type='text/html',body=html)
        else: route.abort()
    context.route('**/*',intercept)
    page=context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(base+'#mode=table&tournament=demo-managed');page.locator('#setup-table').wait_for()
    assert page.locator('#setup-table option[value="2"]').is_disabled()
    page.locator('#setup-table').select_option('1');page.locator('#table-pin').fill('0000');page.locator('[data-action="pin-claim"]').click();page.wait_for_function("!VCApp.app.busy");assert page.locator('#toast').inner_text()=='Onjuiste pincode.'
    page.locator('#table-pin').fill('1234');page.locator('[data-action="pin-claim"]').click();page.locator('.tablet-head').wait_for();assert page.locator('[data-action="admin"]').count()==0;assert page.locator('.brand[data-action]').count()==0;assert page.evaluate('VCApp.app.tableId')=='1';assert page.locator('.player-win[data-action="score"]').count()==2
    page.evaluate("history.pushState(null,'','#mode=admin');dispatchEvent(new PopStateEvent('popstate'))");page.wait_for_function("location.hash.includes('mode=table')");assert page.evaluate('VCApp.app.tableId')=='1'
    page.goto(base);page.locator('.tablet-head').wait_for();assert page.evaluate('VCApp.app.tableId')=='1';assert page.locator('[data-action="admin"]').count()==0
    page.evaluate('mockOnline(false)');assert page.locator('.player-win[data-action="score"]').count()==0;page.evaluate('mockOnline(true)');assert page.locator('.player-win[data-action="score"]').count()==2
    page.locator('.player-win[data-action="score"]').first.click();page.locator('#modal').wait_for(state='visible');page.evaluate('mockRevoke()');page.locator('#setup-table').wait_for();assert not page.locator('#modal').is_visible();assert page.locator('[data-action="admin"]').count()==0;assert page.locator('.player-win').count()==0
    page.locator('#setup-table').select_option('3');page.locator('#table-pin').fill('1234');page.locator('[data-action="pin-claim"]').click();page.locator('.tablet-head').wait_for();assert page.evaluate('VCApp.app.tableId')=='3'
    assert not errors,errors
    print('PASS: mocked-cloud Chromium: free table choice, PIN error/success, no management link, back/refresh lock, offline score block, remote revoke closes modal, re-pair.')
    browser.close()
