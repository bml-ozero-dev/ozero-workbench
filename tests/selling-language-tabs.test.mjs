import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const sandbox={};
vm.runInNewContext(readFileSync(new URL('../manual-layout.js',import.meta.url),'utf8'),sandbox);
const api=sandbox.OzeroSellingLanguage;
const source={id:'warm',title:'等车保暖',metric:'400 克／平方米',result:'中文使用结果。 ｜ 英文原文：STAYS WARM — Hands stay warm.',fact:'用户提供资料',evidence:'来源：八条简版卖点，第1条；英文原稿完整保留：1. STAYS WARM — Hands stay warm.（99） ｜ 原标注未重算'};
test('Chinese and English panels are separated without changing stored content',()=>{
 assert.ok(api,'A language-tab presenter must be available');
 const points=[source,{id:'old',title:'旧检测'}],before=JSON.stringify(points),m=api.buildModel('9002',points);
 assert.equal(m.short.length,1);assert.equal(m.legacy.length,1);
 assert.equal(m.short[0].zh,'中文使用结果。');assert.equal(m.short[0].en,'STAYS WARM — Hands stay warm.');
 assert.equal(m.short[0].raw,'1. STAYS WARM — Hands stay warm.（99）');
 const html=api.render(m);
 const zh=html.slice(html.indexOf('id="sl-panel-zh"'),html.indexOf('id="sl-panel-en"'));
 assert.doesNotMatch(zh,/STAYS WARM/);assert.match(zh,/中文使用结果/);
 assert.match(html,/id="sl-panel-en"[^>]*hidden/);assert.match(html,/role="tablist"/);
 assert.equal(JSON.stringify(points),before);
});
test('edited English is current and archived wording is retained as an archive',()=>{
 assert.ok(api);const m=api.buildModel('9002',[{...source,result:source.result.replace('Hands stay warm.','New wording.')}]);
 assert.equal(m.short[0].en,'STAYS WARM — New wording.');
 assert.match(m.short[0].raw,/Hands stay warm/);
 assert.match(api.render(m),/原始存档/);assert.match(api.render(m),/New wording/);
});
test('missing delimiters never expose the English archive as Chinese content',()=>{
 assert.ok(api);const m=api.buildModel('9002',[{...source,result:'只保留中文'}]);
 assert.equal(m.short[0].zh,'只保留中文');assert.match(m.short[0].en,/STAYS WARM/);
 assert.equal(m.short[0].archivedOnly,true);
});
test('structured copy uses the same presentation for every product and escapes HTML',()=>{
 assert.ok(api);assert.equal(api.buildModel('9014',[source]).active,true);
 const html=api.render(api.buildModel('9002',[{...source,title:'<script>bad()</script>',result:'<img src=x> ｜ 英文原文：<svg onload=x>'}]));
 assert.doesNotMatch(html,/<script>|<img|<svg/);assert.match(html,/&lt;img/);
});

test('ordinary products keep their own original points without fabricated bilingual copy',()=>{
 const points=[{id:'own',title:'耐高温',metric:'产品特性',result:'',fact:'产品手册 · 第18页'}];
 const before=JSON.stringify(points),m=api.buildModel('2416',points);
 assert.equal(m.active,false);assert.equal(m.legacy.length,1);
 assert.equal(m.legacy[0],points[0]);assert.equal(m.short.length,0);assert.equal(m.full.length,0);
 assert.equal(JSON.stringify(points),before);assert.equal(api.render(m),'');
});

test('full Chinese copy is collapsed by default without deleting its original content',()=>{
 const p={...source,evidence:source.evidence.replace('八条简版卖点，第1条','五条完整文案，第1条')};
 const html=api.render(api.buildModel('9002B',[p]));
 assert.match(html,/<details class="sl-full sl-full-disclosure">/);
 assert.match(html,/中文使用结果/);assert.match(html,/STAYS WARM/);
 assert.doesNotMatch(html,/<details class="sl-full sl-full-disclosure"[^>]*\bopen\b/);
});
