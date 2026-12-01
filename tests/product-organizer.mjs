import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {WorkbenchStore} from '../server.mjs';

const started=performance.now();
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
const model=html.split('/* CATALOG_ORGANIZER_MODEL_START */')[1].split('/* CATALOG_ORGANIZER_MODEL_END */')[0];
const context=vm.createContext({structuredClone});vm.runInContext(model,context);
const plain=value=>JSON.parse(JSON.stringify(value));
const order=context.catalogOrdered(['A','B','C','D','E'],['B','removed','B','A']);
assert.deepEqual(plain(order),['B','A','C','D','E']);
assert.deepEqual(plain(context.catalogMove(order,['C','E'],'A')),['B','C','E','A','D']);
assert.deepEqual(plain(context.catalogMove(order,['A'],'D',true)),['B','C','D','A','E']);
assert.deepEqual(plain(context.catalogMove(order,['A','B'],'A')),plain(order));
const draft={names:{warm:'保暖',golf:'高尔夫'},assignments:{A:'warm',B:'warm',C:'golf'},order:['A','B','C'],categories:['warm','golf']};
assert.equal(context.catalogAssign(draft,['A','B','A','missing'],'missing'),false);
assert.equal(context.catalogAssign(draft,['A','B','A','missing'],'golf'),true);
assert.deepEqual(draft.assignments,{A:'golf',B:'golf',C:'golf'});
assert.deepEqual(plain(draft.order),['C','A','B']);
// Regression: selected products dragged by their picture must reach the category
// under the release point, even when the last move was over a different target.
const dragModel=html.split('/* CATALOG_ORGANIZER_DRAG_START */')[1].split('/* CATALOG_ORGANIZER_DRAG_END */')[0];
const classes={add(){},remove(){}},grip={style:{}},card={classList:classes,querySelector:()=>grip,setPointerCapture(){},hasPointerCapture:()=>true,releasePointerCapture(){}};
const dragSession={busy:false,selected:new Set(['9225','5043']),draft:{names:{golf:'高尔夫',uncategorized:'待归类'},assignments:{'9225':'golf','5043':'golf'},order:['5043','9225']}};
let destination={dataset:{orgProduct:'other'},classList:classes,getBoundingClientRect:()=>({top:0,height:100})},dropResult=null;
context.document={elementFromPoint:()=>({closest:()=>destination}),createElement:()=>({style:{},remove(){}})};
context.innerWidth=1200;context.innerHeight=900;context.organizerAutoScroll=()=>{};context.organizerStatus=()=>{};
context.organizerAssign=(codes,key)=>{dropResult={codes:plain(codes),key};context.catalogAssign(dragSession.draft,codes,key);};
context.renderOrganizerProducts=()=>{};vm.runInContext(dragModel,context);
context.bindOrganizerDrag(card,'9225',dragSession,{querySelectorAll:()=>[],contains:()=>true,appendChild(){}});
const event=(x,y,target={closest:()=>null})=>({button:0,pointerId:1,clientX:x,clientY:y,target,preventDefault(){}});
card.onpointerdown(event(400,400));card.onpointermove(event(410,410));
destination={dataset:{orgCategory:'uncategorized'},classList:classes};card.onpointerup(event(100,200));
assert.deepEqual(dropResult,{codes:['5043','9225'],key:'uncategorized'});
assert.deepEqual(dragSession.draft.assignments,{'9225':'uncategorized','5043':'uncategorized'});
card.onpointerdown(event(100,100,{closest:()=>({tagName:'INPUT'})}));assert.equal(card.onpointermove,null,'勾选控件不得启动拖动');

// Regression: mixed edits undo one action at a time, including an action already saved.
const session={draft:structuredClone(draft),category:'golf',history:[]};session.draft.tags={};
const initial=structuredClone(session.draft);
context.catalogEdit(session,'分类',d=>context.catalogAssign(d,['C'],'warm'));
context.catalogEdit(session,'用途',d=>d.tags.C=context.catalogTags('骑行，园艺，骑行; Cycling gloves'));
context.catalogEdit(session,'顺序',d=>d.order=context.catalogMove(d.order,['B'],'A'));
assert.equal(context.catalogUndo(session),'顺序');assert.equal(session.draft.assignments.C,'warm');
assert.deepEqual(plain(session.draft.tags.C),['骑行','园艺','Cycling gloves']);
assert.deepEqual(plain(context.catalogChangeSummary(initial,session.draft)),{categories:0,products:1,tags:1,order:true});
const savedDraft=structuredClone(session.draft);assert.equal(context.catalogUndo(session),'用途');
assert.deepEqual(plain(savedDraft.tags.C),['骑行','园艺','Cycling gloves']);assert.equal(session.draft.tags.C,undefined);
assert.equal(context.catalogUndo(session),'分类');assert.deepEqual(plain(session.draft),plain(initial));
assert.equal(context.catalogUndo(session),false);assert.equal(context.catalogEdit(session,'无变化',()=>{}),false);
const directory=await mkdtemp(path.join(tmpdir(),'ozero-organizer-'));
const store=new WorkbenchStore(directory);
try{
  const original={NAMES:{A:'样品'},ITEMS:[{id:'photo-A',spu:'A',url:'/photo.png'}],PRODUCT_TASKS:{A:{manualCatalog:{title:'样品',dimensionTables:[{rows:[['手长','21']]}]}}},CATNAME:draft.names,PRODCAT:{A:'warm'},PRODUCT_CATEGORY_CONFIRMATIONS:{A:'warm'}};
  const first=store.saveState(original);
  const changed=structuredClone(original);changed.PRODCAT.A='golf';changed.PRODUCT_CATEGORY_CONFIRMATIONS.A='golf';changed.CATALOG_LAYOUT={products:plain(draft.order),categories:['golf','warm'],tags:{A:['骑行','园艺']}};
  store.saveState(changed,first.updatedAt);
  const loaded=store.loadState();assert.deepEqual(loaded.state.CATALOG_LAYOUT,changed.CATALOG_LAYOUT);assert.equal(loaded.state.PRODCAT.A,'golf');
  assert.deepEqual(loaded.state.PRODUCT_TASKS,original.PRODUCT_TASKS);assert.deepEqual(loaded.state.ITEMS,original.ITEMS);
  assert.throws(()=>store.saveState(original,first.updatedAt),/另一个页面/);
}finally{store.close();await rm(directory,{recursive:true,force:true});}
console.log(JSON.stringify({passed:true,checks:'拖动排序、逐步撤销、用途标签、保存重读、尺寸图片保留、旧页面冲突保护',seconds:((performance.now()-started)/1000).toFixed(2)}));
