import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CollectionStore } from '../collections.mjs';
import { readFileSync } from 'node:fs';
const database=new DatabaseSync(':memory:');
let state={NAMES:{'001':'手套'},PRODUCT_TASKS:{'001':{manualCatalog:{title:'手套',photoUrl:'/data/offline-assets/a.png',materials:[{name:'棉'}],dimensionTables:[{rows:[['尺码','均码']]}]}}}};
const store={database,loadState:()=>({state}),loadProductKnowledge:code=>code==='001'?{images:[],sellingPoints:[]}:null,loadProductTestGroups:()=>[]};
const c=new CollectionStore(store);
const created=c.save({title:'本次产品',entries:[{code:'001'},{label:'护膝',note:'货号待确认'}]});
assert.equal(created.entries[0].product.manual.materials[0].name,'棉');
assert.equal(created.entries[1].status,'pending');
assert.throws(()=>c.save({id:created.id,title:'覆盖',entries:[]}),/版本/);
assert.throws(()=>c.save({title:'错货号',entries:[{code:'unknown'}]}),/不存在/);
const next=c.save({id:created.id,expectedRevision:1,title:'滑雪资料',entries:[{code:'001',note:'新款待确认'}]});
assert.equal(next.revision,2);assert.equal(next.entries.length,1);
assert.throws(()=>c.save({id:created.id,expectedRevision:1,title:'过期更新',entries:[]}),/版本/);
state.NAMES['001']='更新后名称';
assert.equal(new CollectionStore(store).get(created.id).entries[0].product.name,'更新后名称');
assert.equal(c.list()[0].title,'滑雪资料');
assert.equal(c.search('更新后')[0].code,'001');
const page=readFileSync(new URL('../collections.html',import.meta.url),'utf8');
new Function(page.match(/<script>([\s\S]*?)<\/script>/)[1]);
// Product-card navigation must use the existing full workbench for all entry points.
const nodes={query:{value:''},filter:{value:''},group:{value:''},title:{},note:{},count:{},grid:{innerHTML:'',querySelectorAll:()=>[]}};
const renderSource=page.slice(page.indexOf('function render()'),page.indexOf('function compareLabel()'));
const product={code:'001',name:'手套',cover:'/data/images/a.jpg',manual:null,images:[],tests:[],missing:[],url:'/?product=001'};
const renderCollection=new Function('data','selected','$','esc','codeLabel','compareLabel','researchView',renderSource+';render();');
for(const researchView of [false,true]){
renderCollection({entries:[{product}]},new Set(),id=>nodes[id],v=>String(v??''),v=>v,()=>{},researchView);
assert.equal((nodes.grid.innerHTML.match(/href="\/\?product=001"/g)||[]).length,3);
assert.match(nodes.grid.innerHTML,/<a class="cover"/);
assert.match(nodes.grid.innerHTML,/打开产品资料/);
assert.doesNotMatch(nodes.grid.innerHTML,/data-detail/);
if(researchView)assert.equal(nodes.title.textContent,'1款手套，逐款研究');
}
assert(!page.includes('function detail(index)'));
database.close();console.log('通过：集合保存、待确认项、实时资料、版本冲突、货号校验、搜索及页面脚本。');
