import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import {WorkbenchStore} from '../server.mjs';

const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
const between=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const context=vm.createContext({structuredClone,Date,clearTimeout,setTimeout,console,PRODUCT_TASKS:{},PRODUCT_BATCHES:{},PRODMAT:{},PTEST:{},PSELL:{},PRODUCT_SELLING_POINTS:{},ITEMS:[],currentUser:'验收',knowledgeSpu:x=>x});
vm.runInContext(between('/* MANUAL_INTAKE_MODEL_START */','/* MANUAL_INTAKE_MODEL_END */'),context);
vm.runInContext(between('function initializeProductDraft(', 'function openNewProductPicker('),context);
const source={page:89,title:'原产品',photoUrl:'/original.png',materialMass:{name:'保暖棉',value:'100',unit:'克'},materials:[{name:'塔丝隆',note:'原文备注'}],weightGroups:[{unit:'克／双',weights:[{size:'S',value:'95'}]}],dimensionTables:[{page:89,title:'尺寸',rows:[['尺码','掌宽'],['S','9']]}],trials:[{person:'旧记录'}],sourceSheets:[{page:89}],sourcePages:[89]};
const unchanged=structuredClone(source);context.importedManualOf=code=>code==='SOURCE'?source:context.PRODUCT_TASKS[code]?.manualCatalog;
context.PRODUCT_SELLING_POINTS.SOURCE=[{id:'source-point',title:'耐磨',fact:'原事实'}];
context.initializeProductDraft({code:'EMPTY',name:'空白产品'});
assert.equal(context.intakeVisible({spu:'EMPTY'}),true,'无图片的新产品必须可见');
assert.equal(context.intakeValidate(context.PRODUCT_TASKS.EMPTY.manualCatalog),'');
context.initializeProductDraft({code:'COPY',name:'独立复制'},'SOURCE');
const copy=context.PRODUCT_TASKS.COPY.manualCatalog;copy.materials[0].name='修改后的材料';copy.dimensionTables[0].rows[1][1]='10';context.PRODUCT_SELLING_POINTS.COPY[0].title='新卖点';
assert.deepEqual(source,unchanged,'独立复制不能改动原产品');assert.equal(context.PRODUCT_SELLING_POINTS.SOURCE[0].title,'耐磨');
assert.equal(copy.photoUrl,'');assert.equal(copy.trials.length,0);assert.equal(copy.sourceSheets.length,0);
context.initializeProductDraft({code:'SHARED',name:'共用款',parentCode:'SOURCE'});assert.equal(context.PRODUCT_TASKS.SHARED.manualCatalog,undefined,'共享款不覆盖原资料');
const manual=context.PRODUCT_TASKS.EMPTY.manualCatalog;
manual.materialMass.value='abc';assert.match(context.intakeValidate(manual),/数字/);manual.materialMass.value='100';assert.match(context.intakeValidate(manual),/单位/);manual.materialMass.unit='克／平方米';
manual.materials.push({name:'牛皮',part:'掌面',composition:'牛皮',note:'保留原文'});manual.trials.push({person:'甲',size:'M',width:'8.5',result:'合适'});manual.dimensionTables.push({title:'尺寸',rows:[['尺码','掌宽'],['M','9']]});
assert.equal(context.intakeValidate(manual),'');
// A realistic schema round trip preserves original notes, arbitrary dimension columns and trial records.
const folder=await fs.mkdtemp(path.join(os.tmpdir(),'ozero-intake-')),store=new WorkbenchStore(folder);
try{store.saveState({PRODUCT_TASKS:context.PRODUCT_TASKS,PRODUCT_SELLING_POINTS:context.PRODUCT_SELLING_POINTS});const loaded=store.loadState().state;assert.deepEqual(loaded.PRODUCT_TASKS.EMPTY.manualCatalog,JSON.parse(JSON.stringify(manual)));}finally{store.close();await fs.rm(folder,{recursive:true,force:true});}
// Regress a slow save followed by another edit: the next request must use the returned revision.
let release;const calls=[],notices=[];let value=1;
Object.assign(context,{window:{addEventListener(){}},document:{getElementById:()=>null},persistReady:true,persistTimer:null,persistRevision:'v1',databaseSnapshot:()=>({value}),safe:String,fetch:async(url,options)=>{calls.push(options);if(calls.length===1)await new Promise(r=>release=r);return {status:200,ok:true,json:async()=>({updatedAt:'v'+(calls.length+1)})};}});
vm.runInContext(between('let persistInFlight=null','async function refreshProductIdentityFromDatabase('),context);context.setSaveNotice=(text,error)=>notices.push({text,error});
const first=context.saveDatabase();value=2;const second=context.saveDatabase();release();assert.equal(await first,true);assert.equal(await second,true);assert.equal(calls.length,2);assert.equal(calls[1].headers['x-ozero-state-version'],'v2');assert.equal(JSON.parse(calls[1].body).value,2);
context.fetch=async()=>({status:409,ok:false,json:async()=>({})});assert.equal(await context.saveDatabase(),false);assert.equal(context.persistReady,false);assert.equal(notices.at(-1).error,true);
// All platforms remain selectable and missing links have a deliberate library destination.
const controls={'#fListing':{},'#fChannel':{}};context.$=s=>controls[s];context.linksOf=()=>[{id:'AMAZON',name:'亚马逊',channel:'AMZ'},{id:'TMALL',name:'天猫',channel:'TB'}];context.CHANNELS={AMZ:{label:'亚马逊'},TB:{label:'天猫'}};
vm.runInContext(between('function fillListingOptions(', 'function toggleSku('),context);context.fillListingOptions('EMPTY','AMAZON');assert.equal(controls['#fListing'].value,'AMAZON');assert.equal(controls['#fChannel'].value,'AMZ');context.fillListingOptions('EMPTY','missing');assert.equal(controls['#fListing'].value,'__library__');
console.log('通过：新建可见、独立复制、共享边界、指标校验、资料持久化、连续保存与冲突提示、跨平台上传入口。');

// The component snapshot must never assign unrelated images to the current product.
vm.runInContext(between('function manualBusinessLibraryModel(', 'function registerManualImageUsage('),context);
vm.runInContext(between('function businessSectionSnapshot(){', 'function syncBusinessSectionComponent(){'),context);
Object.assign(context,{cur:{spu:'NEW'},PRODUCT_IMAGE_RELATIONS:{},PRODUCT_COSTS:{},NAMES:{NEW:'新产品'},productFamilyOf:()=>({key:'single-NEW',label:'新产品',products:[{code:'NEW',name:'新产品'}]}),manualLibrarySeriesModel:family=>[{key:'new',label:'新产品',products:family.products}],productNavigationName:x=>x,manualBusinessAssetKey:x=>'asset:'+x.assetId,linksOf:()=>[],benchmarkOf:()=>[],manualBusinessPresetModel:()=>({listings:[],competitors:[]}),ITEMS:[{id:1,assetId:'old',spu:'OLD',type:'MAIN',url:'/old.png'}]});
assert.equal(context.businessSectionSnapshot().assets.length,0);
context.ITEMS.push({id:2,assetId:'new',spu:'NEW',type:'MAIN',url:'/new.png'});
assert.equal(context.businessSectionSnapshot().assets.length,1);assert.equal(context.businessSectionSnapshot().assets[0].productScope,'NEW');
context.PRODUCT_IMAGE_RELATIONS={'single-NEW':{'asset:old':{products:['NEW']}}};assert.equal(context.businessSectionSnapshot().assets.length,2);
console.log('通过：空产品图库隔离、当前产品图片、明确共用关系。');