/* Build self-contained HTML for GitHub Pages at repository root and Firebase Hosting in dist. No network or third party build dependencies. */
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname,src=path.join(root,'src'),dist=path.join(root,'dist');
fs.mkdirSync(path.join(dist,'kijken'),{recursive:true});
const parts={STYLE:'style.css',ENGINE:'engine.js',QR:'qrcode.js',STORE:'store.js',UI:'ui.js'};
let template=fs.readFileSync(path.join(src,'template.html'),'utf8');
for(const [marker,file] of Object.entries(parts)){
  let contents=fs.readFileSync(path.join(src,file),'utf8');
  if(marker!=='STYLE')contents=contents.replace(/<\/script/gi,'<\\/script');
  template=template.replace('/*__'+marker+'__*/',()=>contents);
}
fs.writeFileSync(path.join(dist,'index.html'),template.replace('__BUILD_MODE__','admin'));
fs.writeFileSync(path.join(dist,'kijken','index.html'),template.replace('__BUILD_MODE__','viewer').replace('<title>Vedettencup · Toernooibeheer</title>','<title>Vedettencup · Kijken</title>'));
fs.mkdirSync(path.join(root,'functions'),{recursive:true});
fs.copyFileSync(path.join(src,'engine.js'),path.join(root,'functions','engine.cjs'));
const config=path.join(root,'vedetten-config.json');
if(fs.existsSync(config))fs.copyFileSync(config,path.join(dist,'vedetten-config.json'));
else if(fs.existsSync(path.join(root,'vedetten-config.example.json')))fs.copyFileSync(path.join(root,'vedetten-config.example.json'),path.join(dist,'vedetten-config.example.json'));
fs.mkdirSync(path.join(root,'kijken'),{recursive:true});
fs.copyFileSync(path.join(dist,'index.html'),path.join(root,'index.html'));
fs.copyFileSync(path.join(dist,'kijken','index.html'),path.join(root,'kijken','index.html'));
fs.writeFileSync(path.join(root,'.nojekyll'),'');
console.log('Built index.html, kijken/index.html and matching dist copies; shared engine copied to functions/engine.cjs.');
