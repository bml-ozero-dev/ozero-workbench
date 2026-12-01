import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const sandbox={};
vm.runInNewContext(readFileSync(new URL('../manual-layout.js',import.meta.url),'utf8'),sandbox);
const model=sandbox.OzeroManualLayout.buildModel;
test('standards are grouped without duplicate reports or lost editions',()=>{
 const r={id:'r1',reportNo:'R1',items:[{name:'耐磨性',standard:'EN 388；EN 388:2016'},{name:'灵活性',standard:'EN ISO 21420:2020；ISO 21420:2020'}]};
 const x=model([r,r,{id:'r2',items:[{name:'一般要求',standard:'EN 420:2003'}]}]);
 assert.equal(x.reports.length,2); assert.equal(x.groups.length,2);
 assert.equal(x.groups.find(g=>g.key==='mechanical').reports.length,1);
 assert.equal(x.groups.find(g=>g.key==='general').reports.length,2);
 assert.ok(x.groups.find(g=>g.key==='mechanical').standards.includes('EN 388:2016'));
});
test('a different product never inherits previous report groups',()=>{
 model([{id:'9002-report',items:[{standard:'ISO 811:2018'}]}]);
 const x=model([]); assert.equal(x.groups.length,0); assert.equal(x.reports.length,0);
});
test('unknown standards remain literal and missing standards are not invented',()=>{
 const r={id:'x',items:[{name:'测试',standard:'XYZ 999:2024'},{name:'未核对',standard:''}]};
 const before=JSON.stringify(r); const x=model([r]);
 assert.equal(x.groups[0].code,'XYZ 999:2024'); assert.equal(JSON.stringify(r),before);
 assert.equal(model([{id:'empty',items:[{standard:'待复核'}]}]).groups.length,0);
});
test('ambiguous report-level standard lists do not claim item-to-standard mapping',()=>{
 const x=model([{id:'r',items:[{name:'锡元素筛查',standard:'ISO 3071:2020；ISO 14362；ASTM F2617'}]}]);
 assert.equal(x.groups.length,3); assert.ok(x.groups.every(g=>g.items.length===0));
});
test('general glove card only names standards actually registered for that product',()=>{
 assert.equal(model([{id:'old',items:[{standard:'EN 420:2003'}]}]).groups[0].code,'EN 420');
 assert.equal(model([{id:'new',items:[{standard:'EN ISO 21420:2020'}]}]).groups[0].code,'ISO 21420');
});
test('other product standards deduplicate editions without discarding source versions',()=>{
 const x=model([{id:'welding',items:[{standard:'EN 12477；EN 12477:2001；EN 12477:2001+A1:2005'},{standard:'ISO 17075；EN ISO 17075:2017'}]}]);
 assert.equal(x.groups.length,2); assert.equal(x.groups[0].code,'EN 12477');
 assert.equal(x.groups[0].standards.length,3);assert.equal(x.groups[1].code,'ISO 17075');
});
