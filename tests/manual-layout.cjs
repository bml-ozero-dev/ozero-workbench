const {chromium}=require('C:/Users/12784/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const root='C:/Users/12784/AppData/Local/ms-playwright/chromium_headless_shell-1208';
const executablePath=root+'/'+fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('chrome-headless-shell.exe'));
const timer=setTimeout(()=>process.exit(1),50000);
(async()=>{
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(8000);
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('file:///C:/Users/12784/Documents/Codex/2026-10-03/new-chat/outputs/'+encodeURIComponent('产品资料-完整图册.html'));
  const reference=await page.evaluate(()=>{
   const style=selector=>{const s=getComputedStyle(document.querySelector(selector));return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight]};
   return{number:style('.weight-number'),material:style('.material-unit h4'),part:style('.material-location'),body:style('.material-fact'),gap:getComputedStyle(document.querySelector('.materials-standard-grid')).gap};
  });
  await page.goto('http://127.0.0.1:5090/?product=9046');
  await page.locator('.imported-profile').waitFor();
  const actual=await page.evaluate(()=>{
   const style=selector=>{const s=getComputedStyle(document.querySelector(selector));return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight]};
   return{number:style('.mc-weight .mc-value'),material:style('.mc-material h3'),part:style('.mc-part'),body:style('.mc-detail'),gap:getComputedStyle(document.querySelector('.mc-materials')).gap};
  });
  assert.deepEqual(actual,reference,'Typography and material spacing must match the approved catalogue');
  const results=[];
  for(const [width,columns] of [[1440,3],[900,2],[390,1]]){
   await page.setViewportSize({width,height:1000});
   const layout=await page.locator('.imported-profile').evaluate(card=>{
    const module=card.querySelector('.manual-catalog'),head=card.querySelector('.snapshot-head'),grid=card.querySelector('.mc-materials');
    const c=card.getBoundingClientRect(),m=module.getBoundingClientRect(),h=head.getBoundingClientRect();
    return{width:innerWidth,cardWidth:c.width,height:c.height,left:c.left,right:c.right,inset:m.left-c.left,alignment:Math.abs(m.left-(h.left+parseFloat(getComputedStyle(head).paddingLeft))),columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,overflow:module.scrollWidth>module.clientWidth+1,bodyFont:parseFloat(getComputedStyle(card.querySelector('.mc-detail')).fontSize)};
   });
   assert.equal(layout.columns,columns,JSON.stringify(layout));
   assert(layout.inset>=19&&layout.alignment<1,JSON.stringify(layout));
   assert(layout.left>=0&&layout.right<=width+1&&!layout.overflow,JSON.stringify(layout));
   assert(layout.bodyFont>=17);
   results.push(layout);
  }
  await page.locator('.mc-material h3').first().evaluate(e=>e.textContent='长名称适配检查：复合面料与保温层的材料名称可以自然换行');
  assert(await page.locator('.manual-catalog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  console.log(JSON.stringify({passed:true,referenceMatched:actual,results,longText:'no overflow'}));
 }finally{await browser.close();clearTimeout(timer);}
})().catch(e=>{console.error(e);clearTimeout(timer);process.exit(1)});
