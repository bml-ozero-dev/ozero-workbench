import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ctx={};
vm.runInNewContext(readFileSync(new URL('../report-reading.js',import.meta.url),'utf8'),ctx);
const api=ctx.OzeroReportReading;
const reports=['GZHT91256459','D210304049_2','D231022903_1','D180610431_1'].map(reportNo=>api.review({reportNo}));
test('9002 shows six conclusions and places every measured row once in its corresponding evidence',()=>{
 const html=api.render('9002',reports);
 assert.equal((html.match(/data-selling-standard=/g)||[]).length,6);
 assert.doesNotMatch(html,/<article class="rr-report"/);
 const keys=[];let inEvidence=0;const stack=[];
 for(const token of html.match(/<[^>]+>/g)||[]){
  if(/^<details\b/.test(token)){stack.push(/class="rr-selling-details"/.test(token));if(stack.at(-1))inEvidence++;}
  if(/^<\/details/.test(token)){if(stack.pop())inEvidence--;}
  const match=token.match(/data-reading-evidence="([^"]+)"/);
  if(match){assert.ok(inEvidence>0,match[1]);keys.push(match[1]);}
 }
 assert.equal(keys.length,15);assert.equal(new Set(keys).size,15);
 for(const r of reports)for(let i=0;i<r.reading.rows.length;i++)assert.ok(keys.includes(r.reportNo+':'+i));
 assert.equal((html.match(/data-reading-report=/g)||[]).length,4);
 assert.equal((html.match(/data-reading-certificate=/g)||[]).length,2);
});
test('only identical duplicate items collapse; differing samples and results survive without input mutation',()=>{
 const item={id:'item',name:'手部灵活性',sample:'样品甲',standard:'ISO 21420:2020',display:{kind:'grade',value:1,max:5}};
 const r={id:'report',reportNo:'R1',items:[item,item,{...item,sample:'样品乙'},{...item,display:{...item.display,value:0}}]};
 const before=JSON.stringify(r),html=api.render('other',[r,r]);
 assert.equal((html.match(/data-reading-item=/g)||[]).length,3);
 assert.equal(JSON.stringify(r),before);
 assert.match(html,/样品乙/);assert.match(html,/0级/);
 const conflict={...r,date:'different date'};
 assert.equal((api.render('other',[r,conflict]).match(/data-reading-report=/g)||[]).length,2);
});
test('a historical-only report keeps its evidence without borrowing the newer sample conclusion',()=>{
 const html=api.render('9002',[reports[3]]);
 assert.equal((html.match(/data-reading-evidence=/g)||[]).length,3);
 assert.doesNotMatch(html,/2023 年|2023年|6\.2—7\.8|纯黑款送检/);
});
