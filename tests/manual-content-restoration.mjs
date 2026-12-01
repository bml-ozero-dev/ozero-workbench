import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
const between=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const db=new DatabaseSync('D:/AI-Control-Center/data/ozero-workbench/workbench.sqlite',{readOnly:true});
const original=JSON.parse(db.prepare('select payload from app_state').get().payload);db.close();
const tasks=structuredClone(original.PRODUCT_TASKS),points=structuredClone(original.PRODUCT_SELLING_POINTS);
const context=vm.createContext({console,structuredClone,safe:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),categoryProductsOf:()=>[{spu:'9059'},{spu:'09059'},{spu:'0063'}],productMatchesQuery:(code,q)=>code.includes(q),render:()=>{context.rendered=true;},productOverviewPage:3,categoryOverviewOpen:false});
vm.runInContext(between('/* MANUAL_CONTENT_RESTORE_START */','/* MANUAL_CONTENT_RESTORE_END */'),context);
const restored=context.restoreManualSellingPoints(tasks,points);
assert.deepEqual(points.TD006,original.PRODUCT_SELLING_POINTS.TD006,'保留已有手工卖点');
const products=Object.entries(tasks).filter(([,task])=>task.manualCatalog);
const missing=products.filter(([code])=>!points[code]?.length).map(([code])=>code);
assert.deepEqual(missing,[],'所有已导入手册的产品都有卖点');
assert.equal(points['9059'].some(p=>p.title==='防风防泼水'),true);
const pictures=context.manualSourceImages(tasks['9059'].manualCatalog);
assert.equal(pictures.length,1);assert.match(pictures[0].url,/p100-3\.jpg$/);
let assets=0;
for(const [,task] of products)for(const m of [task.manualCatalog,...task.manualCatalogVariants||[]]){
  for(const image of context.manualSourceImages(m)){
    assert.ok(fs.existsSync('D:/AI-Control-Center/data/ozero-workbench/'+decodeURIComponent(image.url.replace(/^\/data\//,''))),image.url);assets++;
  }
}
assert.equal(context.restoreManualSellingPoints(tasks,points),0,'重复加载不能重复添加');
points['9059']=[];context.restoreManualSellingPoints(tasks,points);assert.equal(points['9059'].length,0,'人工删除后不能复活');
assert.deepEqual(JSON.parse(JSON.stringify(context.catalogSearchProducts(' 9059 '))).map(p=>p.spu),['9059','09059']);
assert.equal(context.catalogSearchProducts('0063')[0].spu,'0063','货号保留前导零');
assert.equal(context.catalogSearchProducts('不存在').length,0);
context.searchProductCatalog();assert.equal(context.categoryOverviewOpen,true);assert.equal(context.rendered,true);assert.equal(context.productOverviewPage,0);
assert.ok(html.includes("else if(view==='board')searchProductCatalog()"),'搜索应刷新总览');
assert.ok(html.includes("categoryOverviewModel(activeCategory,query)"),'总览使用搜索结果');
assert.ok(html.includes('</details>${m.sourceSheets?.length?`<details class="mc-sources mc-source-original">'),'原图入口独立于尺寸折叠');
console.log(JSON.stringify({products:products.length,restored,missing,originalImageReferences:assets,existingSellingPointsPreserved:true,searchAndLeadingZero:true}));
