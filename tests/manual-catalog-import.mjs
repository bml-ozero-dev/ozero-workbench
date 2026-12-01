import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {mergeManualCatalog,readManualSource,sourceAssetPath,manualProductCode} from '../manual-catalog-import.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/12784/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root='C:/Users/12784/AppData/Local/ms-playwright/chromium_headless_shell-1208';
const executablePath=root+'/'+fs.readdirSync(root,{recursive:true}).find(file=>file.endsWith('chrome-headless-shell.exe'));
const timeout=setTimeout(()=>{console.error('专项测试超时');process.exit(1);},45000);
let browser;
try{
  const {catalog,pages}=readManualSource(),payload=await(await fetch('http://127.0.0.1:5090/api/state')).json();
  const result=mergeManualCatalog(payload.state,catalog,pages),state=result.state;
  assert.equal(result.summary.records,142);assert.equal(result.summary.products,141);
  for(const key of Object.keys(payload.state))if(!['NAMES','PRODUCT_TASKS','PRODUCT_BATCHES','PRODMAT'].includes(key))assert.deepEqual(state[key],payload.state[key],key+' preserved');
  for(const [code,task] of Object.entries(payload.state.PRODUCT_TASKS)){
    for(const [key,value] of Object.entries(task))if(!['manualCatalog','manualCatalogVariants'].includes(key))assert.deepEqual(state.PRODUCT_TASKS[code][key],value);
    for(const old of [task.manualCatalog,...(task.manualCatalogVariants||[])].filter(Boolean)){
      const next=[state.PRODUCT_TASKS[code].manualCatalog,...(state.PRODUCT_TASKS[code].manualCatalogVariants||[])].find(m=>m.page===old.page);
      for(const [key,value] of Object.entries(old))assert.deepEqual(next[key],value,'existing '+code+' '+key);
    }
  }
  for(const [key,value] of Object.entries(payload.state.PRODUCT_TASKS['9046'].manualCatalog))assert.deepEqual(state.PRODUCT_TASKS['9046'].manualCatalog[key],value,'9046 edits preserved');
  assert.deepEqual(mergeManualCatalog(state,catalog,pages).state,state,'reimport is idempotent');
  assert(!state.PRODUCT_TASKS['TD-006']);assert(state.PRODUCT_TASKS.TD006.manualCatalog);
  assert.equal(state.PRODUCT_TASKS['1021'].manualCatalogVariants.length,1);
  const records=catalog.records.map(r=>{const t=state.PRODUCT_TASKS[manualProductCode(r.code)];return [t.manualCatalog,...(t.manualCatalogVariants||[])].find(m=>m.page===r.page);});
  for(const record of records){
    assert(record.dimensionTables.length,'missing dimensions '+record.code);
    for(const number of record.sourcePages){
      const p=pages.find(p=>p.page===number),expected=p.dimensionSupplement?.tables||p.tables.filter(t=>/尺\s*码/.test(t.rows[0]?.join('')||''));
      const actual=record.dimensionTables.filter(t=>t.page===number);
      assert.equal(actual.length,expected.length,'source table coverage '+number);
      expected.forEach((t,i)=>assert.equal(actual[i].rows.flat().join('').replace(/\s/g,''),t.rows.flat().join('').replace(/\s/g,''),'source cells retained '+number));
    }
  }
  assert.deepEqual(records.find(m=>m.page===109).dimensionTables[0].rows.slice(1),[
    ['帽子','帽长','22.5','±1.4'],['帽子','帽口宽','22.5','±1.2'],['帽子','翻边','7.5','±0.5'],['帽子','重量（克）','78','±2'],['帽子','适用头围','52-60',''],
    ['围脖','长','27','±1.4'],['围脖','宽','19','±1'],['围脖','重量（克）','67','±2'],
    ['手套','总长','21','±0.5'],['手套','掌宽','8.5','±0.3'],['手套','重量（克）','47','±2'],['手套','适合掌宽','7-9','']]);
  assert.equal(records.find(m=>m.page===70).dimensionTables[0].rows[3][1],'6.1');
  assert.equal(records.find(m=>m.page===80).dimensionTables[0].rows.at(-1)[4],'75.5');
  assert.equal(records.find(m=>m.page===132).dimensionStatus,'原手册未提供长宽尺寸');
  browser=await chromium.launch({executablePath,headless:true});const page=await browser.newPage({viewport:{width:1280,height:850}});page.setDefaultTimeout(4500);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));let saved;
  await page.route('http://127.0.0.1:5090/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:fs.readFileSync(new URL('../index.html',import.meta.url),'utf8')});
    if(url.pathname==='/api/state'){
      if(route.request().method()==='PUT'){saved=route.request().postDataJSON();return route.fulfill({json:{ok:true,updatedAt:'isolated-test'}});}
      return route.fulfill({json:{state:saved||state,updatedAt:'isolated-test'}});
    }
    if(url.pathname.startsWith('/data/offline-assets/manual-catalog/'))return route.fulfill({body:fs.readFileSync(sourceAssetPath(decodeURIComponent(url.pathname.split('/').at(-1))))});
    return route.continue();
  });
  await page.goto('http://127.0.0.1:5090/?product=1003');await page.locator('.manual-catalog').waitFor();
  const rendering=await page.evaluate(()=>{
    const result=[];
    for(const [code,task] of Object.entries(PRODUCT_TASKS))for(const m of [task.manualCatalog,...(task.manualCatalogVariants||[])].filter(Boolean)){
      importedManualSelection[code]=m.page;const box=document.createElement('div');box.innerHTML=renderImportedManual(code);
      result.push({code,page:m.page,materials:box.querySelectorAll('.mc-material').length,weights:box.querySelectorAll('.mc-weight').length,sourcePages:box.querySelectorAll('.mc-source-page').length,dimensions:[...box.querySelectorAll('.mc-dimension-section table')].map(t=>[...t.rows].map(r=>[...r.cells].map(c=>c.textContent))),notes:[...box.querySelectorAll('[data-mc-path$=".note"]')].map(e=>e.textContent),text:box.textContent.includes('undefined')});
    }
    return result;
  });
  for(const record of catalog.records){
    const row=rendering.find(r=>r.code===manualProductCode(record.code)&&r.page===record.page);
    assert(row,'all source records rendered');assert.equal(row.materials,record.materials.length);assert.equal(row.weights,record.weightGroups.reduce((n,g)=>n+g.weights.length,0));assert.equal(row.sourcePages,record.sourcePages.length);assert(!row.text);
    for(const material of record.materials)if(material.note)assert(row.notes.includes(material.note),'original remark retained');
    assert.deepEqual(row.dimensions,records.find(m=>m.page===record.page).dimensionTables.map(t=>t.rows),'dimension cells rendered '+record.code);
  }
  await page.goto('http://127.0.0.1:5090/?product='+encodeURIComponent('0001系列'));
  await page.locator('.mc-dimension-panel>summary').click();
  assert(await page.getByRole('cell',{name:'帽口宽',exact:true}).isVisible());
  assert(await page.getByRole('cell',{name:'52-60',exact:true}).isVisible());
  assert.equal(await page.locator('.mc-source-original').getAttribute('open'),null);
  await page.goto('http://127.0.0.1:5090/?product=1021');await page.locator('[data-mc-edition]').selectOption('11');assert.equal(await page.locator('.manual-catalog').getAttribute('data-manual-page'),'11');assert((await page.locator('.mc-materials').innerText()).includes('羊皮'));
  await page.goto('http://127.0.0.1:5090/?product=9004');assert((await page.locator('.mc-overview').innerText()).includes('男款'));assert((await page.locator('.mc-overview').innerText()).includes('女款'));
  await page.setViewportSize({width:390,height:844});await page.goto('http://127.0.0.1:5090/?product=TD006');await page.locator('.manual-catalog').waitFor();
  await page.locator('.mc-dimension-panel>summary').click();
  assert.equal(await page.locator('.mc-dimension-section thead th').count(),15);
  assert(await page.locator('.mc-dimension-section .mc-table-scroll').evaluate(e=>e.scrollWidth>e.clientWidth),'wide chart scrolls inside module');
  const layout=await page.locator('.manual-catalog').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,columns:getComputedStyle(e.querySelector('.mc-materials')).gridTemplateColumns}));
  assert(layout.scroll<=layout.width+2,'manual module must not overflow on narrow screens');assert.equal(layout.columns.split(' ').length,1);
  assert.equal(await page.locator('.mc-weight').count(),14);assert((await page.locator('.mc-weight-head').innerText()).includes('克 / 只'));
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,...result.summary,dimensionTables:records.reduce((n,m)=>n+m.dimensionTables.length,0),scanPages:51,allDimensionCellsRendered:true,sourceCellsRetained:true,preservedExistingData:true,narrowScreen:true,sourceIssues:records.filter(m=>m.dimensionIssues.length).map(m=>m.code),missingSourceDimensions:records.filter(m=>m.dimensionStatus).map(m=>m.code),writes:'isolated'}));
}finally{await browser?.close();clearTimeout(timeout);}
