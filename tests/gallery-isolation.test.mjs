import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function between(a,b){return html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));}
function setup(){
  const context=vm.createContext({
    cur:{spu:'9002'},PRODUCT_IMAGE_RELATIONS:{},PRODUCT_COSTS:{},LISTINGS:[],BENCHMARKS:[],
    ITEMS:[{id:1,spu:'9002',url:'/data/images/winter.jpg',type:'SUB',manualRejected:false},
      {id:2,spu:'TD006',url:'/data/images/golf.jpg',type:'MAIN',manualRejected:true,manualWithdrawn:true,imageCtr:9}],
    productFamilyOf:()=>({key:'single-9002',products:[{code:'9002'}]}),
    applyProductRelationshipAction:()=>false,linksOf:()=>[],benchmarkOf:()=>[],queueSave:()=>{},
  });
  vm.runInContext(between('function manualBusinessAssetKey','/* 手工任务数据'),context);
  vm.runInContext(between('function applyBusinessSectionComponentChange','window.ozeroBusinessBridge'),context);
  return context;
}
test('保存当前产品不改变其他产品的图片状态和指标',()=>{
  const c=setup(),before=JSON.stringify(c.ITEMS[1]);
  c.applyBusinessSectionComponentChange({spu:'9002',assets:[{id:'url:/data/images/golf.jpg',ctr:1}],productScopes:{},assignments:{}});
  assert.equal(JSON.stringify(c.ITEMS[1]),before);
});
test('拒绝把无关图片回写到当前产品',()=>{
  const c=setup();
  c.applyBusinessSectionComponentChange({spu:'9002',productScopes:{'url:/data/images/golf.jpg':'9002'},assignments:{}});
  assert.equal(c.PRODUCT_IMAGE_RELATIONS['single-9002']?.['url:/data/images/golf.jpg'],undefined);
});
test('拒绝当前产品族之外的归属目标',()=>{
  const c=setup();
  c.applyBusinessSectionComponentChange({spu:'9002',productScopes:{'url:/data/images/winter.jpg':'TD006'},assignments:{}});
  assert.equal(c.PRODUCT_IMAGE_RELATIONS['single-9002']?.['url:/data/images/winter.jpg'],undefined);
});
test('共享图片保存当前产品时保留另一产品的拒用状态',()=>{
  const c=setup();c.ITEMS.push({id:3,spu:'TD006',url:'/data/images/winter.jpg',type:'SUB',manualRejected:true});
  c.applyBusinessSectionComponentChange({spu:'9002',productScopes:{},assignments:{}});
  assert.equal(c.ITEMS[2].manualRejected,true);
});
test('旧图库撤下摘要不能撤下原图或另一链接的副图',()=>{
 const c=setup();c.ITEMS.push({...c.ITEMS[0],id:3,listingId:'other-link',manualWithdrawn:false});c.applyBusinessSectionComponentChange({spu:'9002',productScopes:{},assignments:{},withdrawnAssetIds:['url:/data/images/winter.jpg']});assert.equal(c.ITEMS[0].manualWithdrawn,undefined);assert.equal(c.ITEMS[2].manualWithdrawn,false);
});
test('空产品图库没有默认借用图片，显式关联仍可显示',()=>{
  const c=setup(),items=[c.ITEMS[1]];
  assert.equal(c.manualBusinessLibraryModel(items,{},'single-9002',['9002']).length,0);
  assert.equal(c.manualBusinessLibraryModel(items,{'single-9002':{'url:/data/images/golf.jpg':{products:['9002']}}},'single-9002',['9002']).length,1);
});

test('副图和详情分配后图库显示使用中，主图撤下不抹掉其他用途',()=>{
  const source=readFileSync(new URL('../business-section-behavior.js',import.meta.url),'utf8');
  const entry={dataset:{demoListing:'L15'}};
  const c=vm.createContext({listingEntries:()=>[entry],galleryAssignments:{L15:[]},imageById:()=>({usageListingIds:['L15']}),rejectedAssetIds:new Set(),withdrawnAssetIds:new Set(['photo'])});
  vm.runInContext(source.slice(source.indexOf('function usageEntries'),source.indexOf('function snapshotGalleryState')),c);
  assert.equal(c.statusForAsset('photo'),'used');
});

test('详情目录按已排图片的用途和顺序显示，不套用通用品牌故事',()=>{
  const c=vm.createContext({DETAIL_PLAN:[{n:'开场主视觉'},{n:'品牌故事'}]});
  vm.runInContext(between('function galleryRealSlots','function marketplaceGalleryModel'),c);
  vm.runInContext(between('function detailDirectoryModel','function renderDetailPhoneBlock'),c);
  const model=c.detailDirectoryModel([{item:{url:'a',detailTitle:'综合卖点',detailRequirement:'待校对'}},{item:{url:'b',detailTitle:'材料结构',detailRequirement:'三层材料'}}],1);
  assert.equal(model.currentPlan.name,'材料结构');assert.equal(model.currentPlan.requirement,'三层材料');
});

test('图片面板默认选择当前平台的真实链接，不落在空预留位',()=>{
  const c=vm.createContext({cur:{channel:'AMZ',batch:'20261028'},ITEMS:[],manualImageListingId:'',curListingId:'',imageListingOptions:()=>[{id:'preset',preset:true,channel:'TB'},{id:'L15',channel:'AMZ'}],platformLinksOf:()=>[],CHANNELS:{AMZ:{label:'亚马逊'}},skuDefs:()=>[],DETAIL_PLAN:[]});
  vm.runInContext(between('function marketplaceGalleryModel','function tmallGalleryModel'),c);
  assert.equal(c.marketplaceGalleryModel('9002').imageListingId,'L15');
});

test('已有分销链接匹配分销预留位，不生成重复名称',()=>{
  const c=vm.createContext({});
  vm.runInContext(between('function manualBusinessPresetModel','/* BUSINESS_SECTION_UPGRADE_MODEL_END */'),c);
  const rows=c.manualBusinessPresetModel([{id:'L16',name:'淘宝分销链接',channel:'TB'}],[]).listings;
  assert.equal(rows.filter(x=>x.name==='淘宝分销链接').length,1);
  assert.equal(rows.find(x=>x.id==='L16').name,'淘宝分销链接');
});
test('同一图片同一位置重复导入不增加记录',()=>{
  const c=setup(),stored={id:'winter',url:'/data/images/winter.jpg'};
  const draft={spu:'9002',listingId:'',batch:'20261028',type:'SUB',sku:'NA'};
  assert.equal(c.registerManualImageUsage(c.ITEMS,{...draft},stored).added,true);
  assert.equal(c.registerManualImageUsage(c.ITEMS,{...draft},stored).duplicate,true);
});
test('仅入图库的空链接不能被默认绑定到销售链接',()=>{
  const c=vm.createContext({uid:0,currentUser:'测试',BATCH_DATE:{},defaultListingId:()=> 'L-existing'});
  vm.runInContext(between('function mk(o)','function seed()'),c);
  assert.equal(c.mk({spu:'9002',listingId:'',type:'SUB',seq:1}).listingId,'');
  assert.equal(c.mk({spu:'9002',type:'SUB',seq:1}).listingId,'L-existing');
  c.ITEMS=[{id:1,listingId:'',spu:'9002',type:'SUB'}];
  vm.runInContext(between('function normalizeGalleryItems','let galleryDataMigrated'),c);
  c.normalizeGalleryItems();assert.equal(c.ITEMS[0].listingId,'');
});
test('内容编号图片在产品资料中只有一条有效图片记录',()=>{
  const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
  const c=vm.createContext({objectRecord:v=>v||{},uniqueText:vs=>[...new Set(vs.filter(Boolean))]});
  vm.runInContext(server.slice(server.indexOf('function productImagesFromPageState'),server.indexOf('export class WorkbenchStore')),c);
  const result=c.productImagesFromPageState({ITEMS:[{id:1,assetId:'hash',url:'/data/images/hash.jpg',spu:'9002',type:'SUB'}],PRODUCT_IMAGE_RELATIONS:{'single-9002':{'asset:hash':{products:['9002'],role:'SUB'}}}}).get('9002');
  assert.equal(result.length,1);assert.equal(result[0].url,'/data/images/hash.jpg');
});
test('选择一个默认链接位置只建立这一个链接',()=>{
  const c=vm.createContext({cur:{spu:'9002'},LISTINGS:[],listingUid:0,currentUser:'测试',linksOf:()=>[],imageListingOptions:()=>[{id:'a',preset:true,channel:'TB'},{id:'b',preset:true,channel:'AMZ'}]});
  vm.runInContext(between('function ensureImageListing','function classifyLibraryImages'),c);
  const chosen=c.ensureImageListing('b');assert.equal(chosen.channel,'AMZ');assert.equal(c.LISTINGS.length,1);
});
test('批量上传中断会保存成功部分并允许重试',async()=>{
  const values={fForce:{checked:false},fBy:{value:'测试'},uploadBtn:{disabled:false},fBrand:{value:'OZ'},fSpu:{value:'9002'},fListing:{value:'__library__'},fChannel:{value:'AMZ'},fType:{value:'SUB'},fBatch:{value:'20261028'}};
  let calls=0,saves=0;
  const c=vm.createContext({$:selector=>values[selector.slice(1)],staged:[{level:'ok',file:{name:'a.jpg'},seq:1},{level:'ok',file:{name:'b.jpg'},seq:2}],ITEMS:[],LISTINGS:[],currentSku:()=> 'NA',mk:o=>({...o,id:1}),registerManualImageUsage:(items,item)=>{items.push(item);return{added:true}},storeImageFile:async()=>{if(++calls===2)throw Error('network');return{id:'a',url:'/data/images/a.jpg',bytes:1}},saveDatabase:async()=>{saves++;return true},setSaveNotice:()=>{},renderStaged:()=>{},restage:()=>{values.uploadBtn.disabled=false}});
  vm.runInContext(between('let uploadInProgress=false','let offlineMaterialsCache'),c);
  await c.doUpload();assert.equal(saves,1);assert.equal(c.ITEMS.length,1);assert.equal(c.ITEMS[0].type,'SUB');assert.equal(c.ITEMS[0].originalName,'a.jpg');assert.equal(values.uploadBtn.disabled,false);
});
