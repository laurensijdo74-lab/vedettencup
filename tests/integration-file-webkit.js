(async function(){
  if(window.top!==window)return;
  const checks=[],errors=[],originPath=location.pathname;
  window.addEventListener('error',e=>errors.push(String(e.message)));
  const post=data=>fetch(window.__VC_QA_REPORT_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn){for(let i=0;i<200;i++){if(fn())return;await wait(30);}throw Error('Local file app did not become ready');}
  async function click(selector){const b=document.querySelector(selector);if(!b)throw Error('Missing button '+selector);b.click();await wait(50);await until(()=>!VCApp.app.busy);}
  try{
    if(location.protocol!=='file:')throw Error('This test requires file://');
    await until(()=>window.VCApp?.app.store&&document.querySelector('[data-action="demo"]'));
    await click('[data-action="demo"]');await click('[data-action="start-stage"]');
    checks.push('Self-contained index.html opens and starts a local 32-couple test');
    await click('[data-action="table"][data-table="1"]');
    if(location.pathname!==originPath||VCApp.app.mode!=='table'||!location.hash.includes('mode=table')||!document.querySelector('.active-match'))throw Error('Table navigation did not stay in existing file');
    checks.push('Table view changes only hash and renders in the same local file');
    await click('[data-action="admin"]');
    if(location.pathname!==originPath||VCApp.app.mode!=='admin')throw Error('Management return failed');
    if(errors.length)throw Error(errors.join('; '));
    checks.push('Return to management keeps the tournament and same file path');
    await post({ok:true,checks,errors,storage:VCApp.app.status.label,scope:'Actual WebKitGTK file:// navigation. Other phone browsers and cross-device cloud sharing are separate deployment tests.'});
  }catch(e){await post({ok:false,checks,errors,error:String(e.message||e),stack:e.stack});}
})();
