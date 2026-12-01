import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {EventEmitter} from 'node:events';
const c={};
vm.runInNewContext(readFileSync(new URL('../report-reading.js',import.meta.url),'utf8'),c);
const api=c.OzeroReportReading;
test('复核层修正误读并保留原始提取，不修改原对象',()=>{
 const raw={reportNo:'GZHT91256459',items:[{display:{valueText:'3 cm'}}]};
 const before=JSON.stringify(raw),updated=api.review(raw);
 assert.equal(JSON.stringify(raw),before);assert.match(updated.items[0].display.valueText,/20,000/);
 assert.equal(updated.originalExtraction.items[0].display.valueText,'3 cm');
 const chemical=api.review({reportNo:'D231022903_1',items:[]});
 assert.ok(chemical.items.every(x=>x.display.status==='通过'));
});
test('各报告不串用款式和年份，不生成性能百分比',()=>{
 const r=api.review({reportNo:'D210304049_2',items:[]});
 assert.equal(r.items.length,8);assert.equal(r.items.find(i=>i.shortName==='手部灵巧度').display.value,4);
 assert.doesNotMatch(JSON.stringify(r.items.map(i=>i.editorialMetric)),/80%|25%|50%/);
 assert.strictEqual(api.review({reportNo:'unknown'}).reportNo,'unknown');
});
test('9002按四份报告和两份证书展示，其他产品不继承证书',()=>{
 const reports=['GZHT91256459','D210304049_2','D231022903_1','D180610431_1'].map(reportNo=>api.review({reportNo}));
 const html=api.render('9002',reports);
 assert.equal((html.match(/data-reading-report=/g)||[]).length,4);
 assert.equal((html.match(/data-reading-certificate=/g)||[]).length,2);
 assert.match(html,/文件标注到期/);assert.match(html,/实际使用意义/);
 assert.equal(api.render('OTHER',[]),'');
});
test('文件来源和动态文本必须转义',()=>{
 const r=api.review({reportNo:'GZHT91256459'});r.reading.title='<img src=x onerror=bad>';
 assert.doesNotMatch(api.render('9002',[r]),/<img src=x/);
});

test('卖点正面保留标准归属、全部等级和明确分母的门槛比较',()=>{
 const reports=['GZHT91256459','D210304049_2','D231022903_1','D180610431_1'].map(reportNo=>api.review({reportNo}));
 const front=api.render('9002',reports).split('<details class="rr-source-details">')[0];
 assert.equal((front.match(/class="rr-standard-label"/g)||[]).length,6);
 assert.equal((front.match(/class="rr-level-scale"/g)||[]).length,5);
 for(const percent of [300,75,210,65])assert.ok(front.includes(`高于1级门槛 ${percent}%`));
 assert.ok(front.includes('当前第 2 级'));assert.ok(front.includes('当前第 4 级'));
 assert.ok(front.includes('下一等级门槛 500次'));assert.ok(front.includes('高出委托要求 &gt;33.3%'));
 assert.ok(front.includes('比报告限值低 &gt;83.3%'));assert.doesNotMatch(front,/提升80%/);
});

test('报告下载反复背压后清除监听器，断开和错误均结束等待',async()=>{
 const source=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('async function writeResponseChunk('),source.indexOf('async function streamZip('));
 const write=vm.runInNewContext(body+';writeResponseChunk');
 const response=new EventEmitter();response.write=()=>false;
 for(let i=0;i<25;i++){const pending=write(response,Buffer.alloc(1));response.emit('drain');await pending;assert.equal(response.eventNames().length,0);}
 const closed=write(response,Buffer.alloc(1));response.emit('close');await assert.rejects(closed,/下载连接已关闭/);assert.equal(response.eventNames().length,0);
 const failed=write(response,Buffer.alloc(1));response.emit('error',new Error('模拟传输失败'));await assert.rejects(failed,/模拟传输失败/);assert.equal(response.eventNames().length,0);
});
test('全产品覆盖每份报告每个项目，保持原始数据与产品隔离',()=>{
 const src=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const parse=name=>JSON.parse(src.split('\n').find(l=>l.startsWith('const '+name+'=')).trim().slice(('const '+name+'=').length).replace(/;$/,''));
 const reports=parse('AUTO_TEST_REPORTS'),products=parse('AUTO_PRODUCT_MANUALS'),before=JSON.stringify(reports);
 for(const [spu,p] of Object.entries(products)){
  const own=p.reportIds.map(id=>reports[id]).filter(Boolean).map(api.review),html=api.render(spu,own);
  if(own.length)assert.ok(html.length>0,spu);
  if(spu==='9002')continue;
  assert.equal((html.match(/data-reading-item=/g)||[]).length,own.reduce((n,r)=>n+(r.items||[]).length,0),spu);
  assert.equal((html.match(/data-reading-report=/g)||[]).length,new Set(own.map(r=>r.id||r.reportNo)).size,spu);
  assert.doesNotMatch(html,/certificate-black-extension\.pdf|高于1级门槛 300%/,spu);
 }
 assert.equal(JSON.stringify(reports),before);
});
test('等级按标准判定，缺失标准与美标不套欧标，零级与未测分开',()=>{
 const item={name:'抗穿刺性',standard:'EN 388:2016',display:{kind:'grade',value:'4',max:5}};
 assert.equal(api.assessment(item).scale.length,4);
 assert.equal(api.assessment({...item,standard:'ANSI 105'}).scale,null);
 assert.ok(api.assessment({...item,standard:''}).pending);
 assert.equal(api.assessment({...item,display:{kind:'grade',value:'X'}}).metric,'未测试');
 assert.equal(api.assessment({...item,display:{kind:'grade',value:'0'}}).metric,'0级');
 const html=api.render('test',[{reportNo:'a',items:[{...item,display:{kind:'grade',value:'0'}}]}]);
 assert.match(html,/0级<b>当前/);assert.match(html,/≥150牛顿/);assert.doesNotMatch(html,/100%/);
});
test('化学百分比保留检测限方向，不能将错误单位与有疑问结果营销化',()=>{
 const item={name:'禁用偶氮染料',standard:'ISO 14362',display:{kind:'upper-limit',value:5,max:30,unit:'mg/kg',valueText:'<5mg/kg',status:'通过'}};
 assert.equal(api.assessment(item).metric,'>83.3%');
 assert.equal(api.assessment({...item,display:{...item.display,unit:'N'}}).metric,'待核对');
 assert.equal(api.assessment({...item,reviewRequired:true}).metric,'待核对');
 assert.equal(api.assessment({...item,display:{...item.display,valueText:'=5mg/kg'}}).metric,'待核对');
 assert.equal(api.assessment({...item,variants:[{display:{...item.display,max:10}}]}).metric,'待核对');
});
test('待解读文件仍可见，动态报告和样品文本不会执行',()=>{
 const html=api.render('other',[{id:'a',title:'空报告',items:[]},{id:'b',title:'<img onerror=bad>',items:[{name:'酸碱值',sample:'<svg onload=bad>',standard:'ISO 3071',display:{kind:'text',valueText:'<script>bad</script>'}}]}]);
 assert.match(html,/具体项目待解读/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<svg|<script/);
});
