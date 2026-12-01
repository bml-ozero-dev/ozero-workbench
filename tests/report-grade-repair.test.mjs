import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {WorkbenchStore,createWorkbenchServer} from '../server.mjs';
const root=new URL('../',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const reports=JSON.parse(html.match(/const AUTO_TEST_REPORTS=(.*);/)[1]);
const ctx=vm.createContext({});
const fix=new URL('report-grade-corrections.js',root);
if(existsSync(fix))vm.runInContext(readFileSync(fix,'utf8'),ctx);
vm.runInContext(readFileSync(new URL('report-reading.js',root),'utf8'),ctx);
test('9058 original grade five is visible and clears only its item review',()=>{
 const source=reports['编号:D220406136_2'];
 const r=ctx.OzeroReportReading.review(source);
 const item=r.items.find(i=>i.shortName==='手部灵活性');
 assert.equal(Number(item.display.value),5);
 assert.equal(item.reviewRequired,false);
 assert.equal(item.verifiedEvidence.sha256.length,64);
 assert.equal(source.items.find(i=>i.shortName==='手部灵活性').display.value,'0');
 assert.ok(r.items.some(i=>i.reviewRequired));
 assert.match(ctx.OzeroReportReading.render('9058',[r]),/5级/);
});
test('genuine zero remains zero and repeated application is stable',()=>{
 const r=ctx.OzeroReportReading.review(reports['编号:D220507309_1']);
 const item=r.items.find(i=>i.shortName==='抗撕裂');
 assert.equal(Number(item.display.value),0);
 assert.equal(item.reviewRequired,false);
 assert.equal(JSON.stringify(ctx.OzeroReportReading.review(r)),JSON.stringify(r));
});
test('unverified reports and future changed source paths are not upgraded',()=>{
 const source=reports['编号:GZHT91249453'];
 assert.equal(JSON.stringify(ctx.OzeroReportReading.review(source)),JSON.stringify(source));
 const changed={...reports['编号:D220406136_2'],sourcePath:'different.pdf'};
 assert.equal(ctx.OzeroReportReading.review(changed).items.find(i=>i.shortName==='手部灵活性').reviewRequired,true);
});
test('database groups use the same verified grade and pending status as the page',()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'grade-repair-'));
 const store=new WorkbenchStore(folder);
 try{
  const report={...reports['编号:D220406136_2'],products:[{code:'9058',productName:'9058'}]};
  store.importCatalog({reports:[report]});
  const group=store.loadProductTestGroups('9058').find(g=>g.name==='手部灵活性');
  assert.equal(group.readyCount,1);assert.equal(group.reviewCount,0);
  assert.equal(group.sources[0].resultText,'5级');
 }finally{store.database.close();rmSync(folder,{recursive:true,force:true});}
});
test('all corrected grades retain source evidence and render without pending class',()=>{
 for(const source of Object.values(reports)){
  const r=ctx.OzeroGradeCorrections.review(source);
  for(const i of r.items||[]){if(!i.verifiedEvidence)continue;
   assert.ok(Number.isInteger(i.display.value)&&i.display.value>=0&&i.display.value<=i.display.max);
   assert.equal(i.reviewRequired,false);
   assert.ok(i.originalExtraction);
   const out=ctx.OzeroReportReading.render('audit',[{...r,items:[i]}]);
   assert.doesNotMatch(out,/rr-pending/);
  }
 }
});
test('served page loads correction layer before renderer and serves the verified evidence',async()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'grade-page-'));
 const {server,store}=createWorkbenchServer({dataDirectory:folder,port:0});
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const page=await (await fetch(base)).text();
  assert.match(page,/<script src="\/report-grade-corrections.js"><\/script><script src="\/report-reading.js">/);
  const code=await (await fetch(base+'/report-grade-corrections.js')).text();
  assert.match(code,/D220406136_2/);
 }finally{await new Promise(resolve=>server.close(resolve));rmSync(folder,{recursive:true,force:true});}
});
