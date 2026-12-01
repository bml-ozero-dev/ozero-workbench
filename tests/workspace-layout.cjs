const {chromium}=require('C:/Users/12784/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root='C:/Users/12784/AppData/Local/ms-playwright/chromium_headless_shell-1208';
const executablePath=root+'/'+fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('chrome-headless-shell.exe'));
const timer=setTimeout(()=>process.exit(1),26000);
(async()=>{const browser=await chromium.launch({executablePath,headless:true});try{
const page=await browser.newPage();page.setDefaultTimeout(3500);
await page.route('**/api/state',r=>r.request().method()==='GET'?r.continue():r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'}));
await page.goto('http://127.0.0.1:5090/?product=9046');await page.locator('.imported-profile').waitFor();await page.locator('#businessSectionModule .asset-grid [draggable="true"]').first().waitFor({state:'attached'});
const results=[];
for(const width of [1600,900,390]){
 await page.setViewportSize({width,height:1000});await page.locator('#knowledgeTab').click();
 const layout=await page.evaluate(()=>{const e=document.querySelector('#knowledgePane .workspace-pane-scroll');return {width:innerWidth,overflow:e.scrollWidth-e.clientWidth,columns:getComputedStyle(document.querySelector('.mc-materials')).gridTemplateColumns.split(' ').length,font:getComputedStyle(document.querySelector('.mc-weight .mc-value')).fontSize,body:getComputedStyle(document.querySelector('.mc-detail')).fontSize};});assert(layout.overflow<=1,JSON.stringify(layout));assert.equal(layout.columns,width===1600?3:width===900?2:1);assert.equal(layout.font,'35px');assert.equal(layout.body,'17px');
 await page.locator('#linksTab').click();assert(await page.locator('#businessSectionModule .snapshot-business').isVisible());assert(!await page.locator('#businessSectionModule .listing-galleries').isVisible());
 await page.locator('#imagesTab').click();assert(!await page.locator('#businessSectionModule .snapshot-business').isVisible());assert(await page.locator('#businessSectionModule .listing-galleries').isVisible());assert(await page.locator('#sections').isVisible());
 const overflow=await page.locator('#listingPane .workspace-pane-scroll').evaluate(e=>e.scrollWidth-e.clientWidth);assert(overflow<=1,JSON.stringify({width,overflow}));
 await page.locator('#listingPane .workspace-pane-scroll').evaluate(e=>e.scrollTop=180);await page.locator('#linksTab').click();await page.locator('#imagesTab').click();assert.equal(await page.locator('#listingPane .workspace-pane-scroll').evaluate(e=>e.scrollTop),180);
 await page.locator('#workspaceReferenceToggle').click();assert(await page.locator('#knowledgePane').isVisible());assert.equal(await page.locator('#workspaceReferenceToggle').getAttribute('aria-expanded'),'true');await page.locator('#workspaceReferenceClose').press('Escape');assert(!await page.locator('#knowledgePane').isVisible());
 results.push({...layout,imageOverflow:overflow});
}
await page.setViewportSize({width:1600,height:1000});
const drop=await page.evaluate(()=>{const root=document.querySelector('#businessSectionModule').shadowRoot,card=root.querySelector('.asset-grid [draggable="true"]'),zone=root.querySelector('[data-gallery-dropzone]'),key=zone.dataset.galleryDropzone,before=zone.querySelectorAll('[draggable="true"]').length,dt=new DataTransfer();card.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));zone.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));card.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return {before,after:root.querySelector('[data-gallery-dropzone="'+key+'"]').querySelectorAll('[draggable="true"]').length};});assert.equal(drop.after,drop.before+1,JSON.stringify(drop));
assert.equal(await page.locator('#workspaceImageCount').innerText(),'39 张图片');assert.equal(await page.locator('#workspaceLinkCount').innerText(),'3 条链接');
console.log(JSON.stringify({passed:true,results,tabScrollRestored:true,referenceClose:true,dragAssignment:drop,dataWrites:'intercepted'}));
}finally{await browser.close();clearTimeout(timer);}})().catch(e=>{console.error(e);clearTimeout(timer);process.exit(1)});
