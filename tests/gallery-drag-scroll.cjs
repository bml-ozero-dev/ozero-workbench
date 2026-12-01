const {chromium}=require('C:/Users/12784/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs=require('fs'),assert=require('node:assert/strict');const root='C:/Users/12784/AppData/Local/ms-playwright/chromium_headless_shell-1208';const executablePath=root+'/'+fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('chrome-headless-shell.exe'));
const timer=setTimeout(()=>process.exit(1),25000);
(async()=>{const browser=await chromium.launch({executablePath,headless:true});try{const results=[];
for(const [width,height] of [[1600,1000],[1280,800]]){
 const page=await browser.newPage({viewport:{width,height}});page.setDefaultTimeout(4000);
 await page.route('**/api/state',r=>r.request().method()==='GET'?r.continue():r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'}));
 await page.goto('http://127.0.0.1:5090/?product=9046');await page.locator('#imagesTab').click();
 const cards=page.locator('#businessSectionModule .asset-grid [draggable="true"]');await cards.last().waitFor();
 await cards.last().scrollIntoViewIfNeeded();
 const panel=page.locator('#listingPane .workspace-pane-scroll'),side=page.locator('#businessSectionModule .tmall-gallery'),zone=page.locator('#businessSectionModule [data-gallery-dropzone]').last();
 const box=await side.boundingBox(),pane=await panel.boundingBox(),scroll=await panel.evaluate(e=>e.scrollTop);assert(scroll>1000,'must reach the bottom images');assert(box.y>=pane.y&&box.y+box.height<=pane.y+pane.height,JSON.stringify({box,pane}));
 await zone.scrollIntoViewIfNeeded();
 const source=await cards.last().boundingBox(),target=await zone.boundingBox();assert(source.y>=pane.y&&source.y+Math.min(source.height,100)<pane.y+pane.height,'source must remain on screen');assert(target.y>=pane.y&&target.y+target.height<=pane.y+pane.height,'destination must be reachable');
 const before=await zone.locator('[draggable="true"]').count();
 await page.mouse.move(source.x+source.width/2,source.y+50);await page.mouse.down();await page.mouse.move(source.x+source.width/2+12,source.y+55,{steps:5});await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:24});await page.mouse.move(target.x+target.width/2+1,target.y+target.height/2+1);await page.mouse.up();
 await page.waitForFunction(expected=>{const r=document.querySelector('#businessSectionModule').shadowRoot,z=[...r.querySelectorAll('[data-gallery-dropzone]')].at(-1);return z.querySelectorAll('[draggable="true"]').length===expected;},before+1,{timeout:3000});
 results.push({width,height,scrolled:scroll,nativeMouseDrop:true,assignedBefore:before,assignedAfter:before+1});await page.close();
}
console.log(JSON.stringify({passed:true,results,persistentWrites:'blocked in isolated browser'}));
}finally{await browser.close();clearTimeout(timer);}})().catch(e=>{console.error(e);clearTimeout(timer);process.exit(1)});
