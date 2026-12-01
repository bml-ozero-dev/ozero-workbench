const {chromium}=require('C:/Users/12784/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs=require('fs'),assert=require('node:assert/strict');
const root='C:/Users/12784/AppData/Local/ms-playwright/chromium_headless_shell-1208';
const executablePath=root+'/'+fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('chrome-headless-shell.exe'));
const timer=setTimeout(()=>process.exit(1),27000);
(async()=>{const browser=await chromium.launch({executablePath,headless:true});try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(3500);
 let saved=null,initial=null;const events=[];
 page.on('pageerror',error=>events.push({error:error.message}));
 await page.exposeFunction('recordClassify',detail=>events.push({classify:detail}));
 await page.addInitScript(()=>{document.addEventListener('ozero-classify',e=>window.recordClassify(e.detail));for(const type of ['dragstart','drop','dragend'])document.addEventListener(type,e=>window.recordClassify({event:type,target:e.composedPath()[0]?.className,effect:e.dataTransfer?.dropEffect}),true);});
 await page.route('http://127.0.0.1:5090/**',r=>{const path=new URL(r.request().url()).pathname;const file=path==='/'?'index.html':path.slice(1);return ['index.html','business-section-behavior.js','business-section-component.js'].includes(file)?r.fulfill({contentType:file.endsWith('.html')?'text/html':'text/javascript',body:fs.readFileSync('D:/AI-Control-Center/apps/ozero-workbench/'+file,'utf8')}):r.continue();});
 await page.route('**/api/state',async r=>{
   if(r.request().method()==='GET'){
     if(saved)return r.fulfill({json:{state:saved,updatedAt:'isolated-test'}});
     const response=await r.fetch();const payload=await response.json();initial=payload.state;
     return r.fulfill({response,json:payload});
   }
   saved=r.request().postDataJSON();return r.fulfill({json:{ok:true,updatedAt:'isolated-test'}});
 });
 await page.goto('http://127.0.0.1:5090/?product=9046');await page.locator('#imagesTab').click();
 const cards=page.locator('#businessSectionModule .asset-grid [draggable="true"]');await cards.last().waitFor();
 const originalCount=await cards.count();
 const listingNames=['天猫旗舰店','淘宝分销链接','亚马逊美国站主链接'];
 const jobs=[[0,'SUB'],[1,'SUB'],[2,'SUB'],[0,'MAIN'],[0,'SCN'],[0,'SKU'],[0,'DTL'],[0,'SUB']];
 for(const [index,[listingIndex,type]] of jobs.entries()){
   await cards.last().scrollIntoViewIfNeeded();const source=await cards.last().boundingBox();
   await page.mouse.move(source.x+source.width/2,source.y+45);await page.mouse.down();await page.mouse.move(source.x+source.width/2+15,source.y+50,{steps:5});
   const target=page.locator('[data-classify-listing]').filter({has:page.locator('.asset-drop-family-head strong',{hasText:listingNames[listingIndex]})}).locator(`[data-palette-image-type="${type}"]`);
   await target.waitFor({state:'visible'});await target.scrollIntoViewIfNeeded();const box=await target.boundingBox();
   assert(box.y>=0&&box.y+box.height<=800,'target must remain reachable');
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2,{steps:10});await page.mouse.move(box.x+box.width/2+1,box.y+box.height/2+1);
   assert(await target.evaluate(e=>e.classList.contains('is-asset-drop-target')),'native drag activates target');await page.mouse.up();
   await page.waitForTimeout(440);
   assert(saved,'classification persists');
   const added=saved.ITEMS.filter(item=>!initial.ITEMS.some(old=>old.id===item.id));
   assert.equal(added.length,Math.min(index+1,7),'separate usage per listing and type, duplicate ignored');
   assert.equal(await cards.count(),originalCount,'original library remains intact');
   if(index===0){await page.locator('[data-image-link-tab]',{hasText:listingNames[1]}).click();assert.equal(await page.locator('[data-library-image-type="SUB"] .gallery-thumb').count(),0,'another listing must remain empty');}
 }
 const added=saved.ITEMS.filter(item=>!initial.ITEMS.some(old=>old.id===item.id));
 assert.equal(new Set(added.map(i=>i.listingId)).size,3);
 assert.equal(new Set(added.map(i=>i.url)).size,1,'same original reused');
 assert.deepEqual(new Set(added.map(i=>i.type)),new Set(['MAIN','SUB','SCN','SKU','DTL']));
 await page.reload();await page.locator('#imagesTab').click();
 for(const name of listingNames){await page.locator('[data-image-link-tab]',{hasText:name}).click();assert.equal(await page.locator('[data-library-image-type="SUB"] .gallery-thumb').count(),1,'each listing retains its own image after reload');}
 assert.equal(await page.locator('[data-library-image-type="SCN"] .gallery-thumb').count(),0,'Amazon must not inherit Tmall scene image');
 assert(!events.some(e=>e.error),JSON.stringify(events.filter(e=>e.error))); console.log(JSON.stringify({passed:true,nativeTypeDrops:7,listingIsolation:3,duplicateDrop:true,refresh:true,originalCount,persistentWrites:'blocked; reload uses isolated saved state'}));
}finally{await browser.close();clearTimeout(timer);}})().catch(e=>{console.error(e);clearTimeout(timer);process.exit(1)});

