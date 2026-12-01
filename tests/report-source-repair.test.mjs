import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {WorkbenchStore,createWorkbenchServer} from '../server.mjs';
const root=new URL('../',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const raw=JSON.parse(html.match(/const AUTO_TEST_REPORTS=(.*);/)[1]);
const ctx=vm.createContext({});
for(const f of ['report-source-corrections.js','report-grade-corrections.js','report-reading.js'])vm.runInContext(readFileSync(new URL(f,root),'utf8'),ctx);
const corrected=()=>ctx.OzeroSourceCorrections.expandReports(Object.values(raw));
test('2416 current report identities are separated from previous numbers and preserve real grades',()=>{
 const rs=corrected();
 const find=n=>rs.filter(r=>r.reportNo===n);
 for(const [no,prev,g] of [['GZHT91249453','',0],['GZHT91255885','GZHT91249453',0],['GZHT91261241','GZHT91255885',0],['GZHT91265275','GZHT91263008',1]]){
  const [r]=find(no);assert.equal(find(no).length,1,no);assert.equal(r.previousReportNo,prev);
  assert.equal(Number(r.items.find(i=>/灵活/.test(i.name)).display.value),g);
  assert.equal(r.reviewRequired,false);assert.ok(r.originalExtraction);
  if(no!=='GZHT91249453')assert.equal(r.items.length,1,'standalone dexterity report cannot inherit thermal results');
 }
 assert.equal(find('GZHT91263008').length,0);
 assert.equal(JSON.stringify(ctx.OzeroSourceCorrections.expandReports(rs)),JSON.stringify(rs));
});
test('original water failure and later pass remain independent evidence',()=>{
 const rs=corrected();
 const old=rs.find(r=>r.reportNo==='GZHT91214235'),later=rs.find(r=>r.reportNo==='GZHT91222087');
 assert.ok(old&&later);assert.equal(later.previousReportNo,'GZHT91214235');
 assert.ok(old.items.some(i=>Number(i.display.value)===0&&/水/.test(i.name)));
 assert.ok(later.items.some(i=>Number(i.display.value)===1&&/水/.test(i.name)));
});
test('verified ANSI and motorcycle scales override generic scales without promoting failures',()=>{
 const rs=corrected(),r=rs.find(r=>r.reportNo==='D210302872_1');
 const cut=r.items.find(i=>/切割/.test(i.name));const a=ctx.OzeroReportReading.assessment(cut);
 assert.equal(a.metric,'<A1');assert.equal(a.pending,false);assert.equal(a.scale,null);
 const puncture=r.items.find(i=>/穿刺/.test(i.name));assert.equal(puncture.display.max,5);
 assert.deepEqual(Array.from(ctx.OzeroReportReading.assessment(puncture).scale),['1','2','3','4','5']);
 const moto=rs.find(r=>r.reportNo==='GZHT91224869');
 const tear=moto.items.find(i=>/撕裂/.test(i.name)&&i.display.kind==='grade');
 assert.equal(tear.display.max,2);assert.equal(Number(tear.display.value),2);
 assert.doesNotMatch(ctx.OzeroReportReading.render('audit',[{...moto,items:[tear]}]),/≥75牛顿|4级/);
});
test('all fourteen source corrections are traced, non-mutating and render reviewed evidence',()=>{
 const before=JSON.stringify(raw),rs=corrected().filter(r=>r.sourceCorrectionVersion);
 assert.equal(rs.length,16);assert.equal(JSON.stringify(raw),before);
 for(const r of rs){
  assert.equal(r.verifiedEvidence.sha256.length,64);assert.ok(r.originalPaths.length);
  for(const i of r.items){assert.ok(i.verifiedEvidence.excerpt);assert.ok(i.sourcePages.length);assert.equal(i.reviewRequired,false);assert.equal(ctx.OzeroReportReading.assessment(i).pending,false,`${r.reportNo}:${i.name}`);}
  assert.doesNotMatch(ctx.OzeroReportReading.render('audit',[r]),/rr-pending/);
 }
 const changed={...raw['编号:GZHT91249453'],sourcePath:'future-source.pdf'};
 assert.equal(ctx.OzeroSourceCorrections.expand(changed)[0],changed);
});
test('domestic actual seam forces and impact abrasion verdict are not confused with thresholds',()=>{
 const rs=corrected();
 for(const [no,forces] of [['A2230660031101C',[220,340]],['A2230660031102C',[420,430]]]){
  const r=rs.find(x=>x.reportNo===no);assert.equal(r.items.length,6);
  const seams=r.items.filter(i=>/接缝/.test(i.name));assert.equal(seams.length,2);
  for(const force of forces)assert.ok(seams.some(i=>i.display.valueText.includes(String(force)+'牛顿')));
  for(const i of seams)assert.notEqual(ctx.OzeroReportReading.assessment(i).metric,'140');
 }
 const impact=rs.find(r=>r.reportNo==='D230715632_1').items[0];
 assert.equal(impact.display.status,'通过');assert.equal(ctx.OzeroReportReading.assessment(impact).metric,'通过');
 assert.match(impact.display.valueText,/3.2秒.*5.4秒/);
});
test('both page manuals count expanded report identities exactly once',()=>{
 for(const file of ['index.html','images.html']){
  const page=readFileSync(new URL(file,root),'utf8');
  const c=vm.createContext({OzeroSourceCorrections:ctx.OzeroSourceCorrections,OzeroReportReading:ctx.OzeroReportReading});
  vm.runInContext('const AUTO_TEST_REPORTS='+JSON.stringify(raw)+';const AUTO_PRODUCT_MANUALS={"2416":{reportIds:["编号:GZHT91249453","编号:GZHT91255885","编号:GZHT91263008"]}};const knowledgeSpu=String;'+page.match(/^function autoManualOf.*$/m)[0]+'\n'+page.match(/^function autoReportsOf.*$/m)[0]+'\nresult={reports:autoReportsOf("2416"),manual:autoManualOf("2416")}',c);
  assert.equal(c.result.reports.length,4);assert.equal(c.result.manual.reviewItemCount,0);assert.equal(c.result.manual.readyItemCount,21);assert.equal(c.result.manual.reportCount,4);
 }
});
test('database imports split identities and corrected results consistently',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'source-repair-'));const store=new WorkbenchStore(dir);
 try{
  store.importCatalog({reports:Object.values(raw).map(r=>({...r,products:[{code:'2416',productName:'2416'}]}))});
  const rows=store.database.prepare("SELECT report_no FROM reports WHERE report_no IN ('GZHT91263008','GZHT91265275','GZHT91261241','GZHT91255885','GZHT91249453','GZHT91222087')").all();
  assert.equal(rows.length,5);assert.ok(!rows.some(r=>r.report_no==='GZHT91263008'));
  const groups=store.loadProductTestGroups('2416');
  assert.ok(groups.some(g=>g.sources.some(s=>s.reportNo==='GZHT91265275'&&s.resultText.includes('1级'))));
 }finally{store.database.close();rmSync(dir,{recursive:true,force:true});}
});
test('served pages load source correction before rendering',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'source-page-'));const {server}=createWorkbenchServer({dataDirectory:dir,port:0});
 try{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
  for(const url of ['/','/images']){const p=await (await fetch(base+url)).text();assert.ok(p.indexOf('/report-source-corrections.js')>=0);assert.ok(p.indexOf('/report-source-corrections.js')<p.indexOf('/report-reading.js'));}
  const s=await fetch(base+'/report-source-corrections.js');assert.equal(s.status,200);assert.match(await s.text(),/GZHT91265275/);
 }finally{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});}
});
