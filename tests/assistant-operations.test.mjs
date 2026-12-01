import test from 'node:test';
import assert from 'node:assert/strict';
import { planChanges, applyChanges, reverseChanges, validateChangeScope } from '../assistant-operations.mjs';
const initial=()=>({NAMES:{'9002':'手套','8008':'其他'},PRODMAT:{},PRODUCT_TASKS:{'9002':{manualCatalog:{title:'手套',originalDescription:'原说明'}}},PRODUCT_VARIANTS:{},PRODUCT_FAMILY_DEFS:{},PRODUCT_IMAGE_RELATIONS:{},ITEMS:[{id:1,spu:'9002',assetId:'a',url:'/data/images/a.png',filename:'a.png',type:'SUB',listingId:'',batch:'20261028',sku:'NA',seq:'01'},{id:2,spu:'8008',assetId:'b',url:'/data/images/b.png',type:'SUB'}],LISTINGS:[{id:'L1',spu:'9002',channel:'TB',name:'主链接',mainUrl:null}]});
const context={product:'9002',imageIds:[1],listingId:'L1',batch:'20261028',channel:'TB',user:'测试'};
test('scoped product and image edits can be reversed without losing unrelated changes',()=>{
 const state=initial(),plan={reply:'修改',operations:[{kind:'product',field:'name',value:'新名称'},{kind:'image',imageIds:[1],field:'type',value:'SCN'}]};
 const changes=planChanges(state,context,plan,[]);const after=applyChanges(state,changes);assert.equal(after.NAMES['9002'],'新名称');assert.equal(after.ITEMS[0].type,'SCN');after.NAMES['8008']='其他新名称';
 const restored=reverseChanges(after,changes);assert.equal(restored.NAMES['9002'],'手套');assert.equal(restored.NAMES['8008'],'其他新名称');assert.equal(restored.ITEMS[0].type,'SUB');assert.deepEqual(state,initial());
});
test('rejects other products, unselected images and unsupported fields',()=>{
 for(const operation of [{kind:'image',imageIds:[2],field:'type',value:'MAIN'},{kind:'product',field:'__proto__',value:'x'},{kind:'image',imageIds:[1],field:'spu',value:'8008'},{kind:'image',imageIds:[1],field:'type',value:'WRONG'}])assert.throws(()=>planChanges(initial(),context,{operations:[operation]},[]));
});
test('undo and apply reject conflicting fields atomically',()=>{
 const changes=planChanges(initial(),context,{operations:[{kind:'product',field:'name',value:'新名称'}]},[]);const after=applyChanges(initial(),changes);after.NAMES['9002']='他人修改';assert.throws(()=>reverseChanges(after,changes),/变化|修改/);assert.throws(()=>applyChanges(after,changes),/变化|修改/);assert.equal(after.PRODUCT_TASKS['9002'].manualCatalog.title,'新名称');
});
test('uploads deduplicate and undo removes only newly registered usage',()=>{
 const uploads=[{id:'new',url:'/data/images/new.png',originalName:'新图.png',bytes:12,width:20,height:20}];const plan={operations:[{kind:'import',uploadIds:['new'],role:'SUB',sku:'黑色'}]};const changes=planChanges(initial(),context,plan,uploads);const after=applyChanges(initial(),changes);assert.equal(after.ITEMS.length,3);assert.equal(after.ITEMS[2].spu,'9002');assert.deepEqual(planChanges(after,context,plan,uploads),[]);assert.deepEqual(reverseChanges(after,changes),initial());
});
test('listing placement creates a new usage and preserves original',()=>{
 const changes=planChanges(initial(),context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'MAIN'}]},[]);const after=applyChanges(initial(),changes);assert.equal(after.ITEMS[0].listingId,'');assert.equal(after.ITEMS[2].listingId,'L1');assert.equal(after.ITEMS[2].type,'MAIN');assert.deepEqual(reverseChanges(after,changes),initial());
});
test('company-library import validates the target and adds the original and use together',()=>{
 const state=initial();
 const uploads=[{id:'new',url:'/data/images/new.jpg',originalName:'新图.jpg'}];
 const plan={operations:[{kind:'import',uploadIds:['new'],listingId:'L1',role:'SUB'}]};
 const scope={...context,imageIds:[],importAssetIds:['new']};
 assert.throws(()=>planChanges(state,context,plan,uploads),/导入操作/);
 const changes=planChanges(state,scope,plan,uploads);
 validateChangeScope(state,scope,changes);
 assert.throws(()=>validateChangeScope({...state,LISTINGS:[]},scope,changes),/链接/);
 const saved=applyChanges(state,changes);
 assert.deepEqual(saved.ITEMS.filter(i=>i.assetId==='new').map(i=>[i.listingId,i.type,i.batch]),[['','SUB','20261028'],['L1','SUB','20261028']]);
 assert.deepEqual(planChanges(saved,scope,plan,uploads),[]);
 validateChangeScope(saved,scope,changes,{undo:true});
 assert.deepEqual(reverseChanges(saved,changes),state);
});
test('multiple edits of the same field are coalesced and all selected ids are validated',()=>{
 const changes=planChanges(initial(),context,{operations:[{kind:'image',imageIds:[1],field:'assetNote',value:'a'},{kind:'image',imageIds:[1],field:'assetNote',value:'b'}]},[]);const after=applyChanges(initial(),changes);assert.equal(after.ITEMS[0].assetNote,'b');assert.deepEqual(reverseChanges(after,changes),initial());
 assert.throws(()=>planChanges(initial(),context,{operations:[{kind:'image',imageIds:[1,999],field:'assetNote',value:'b'}]},[]));
});
test('undo newly added usage tolerates only harmless default statistics added by the existing page',()=>{
 const changes=planChanges(initial(),context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'DTL'}]},[]);const after=applyChanges(initial(),changes);Object.assign(after.ITEMS.at(-1),{manualRejected:false,imageCtr:0,impressions:0,imageTests:[]});assert.deepEqual(reverseChanges(after,changes),initial());after.ITEMS.at(-1).imageTests=[{result:'new'}];assert.throws(()=>reverseChanges(after,changes));after.ITEMS.at(-1).imageTests=[];after.ITEMS.at(-1).imageCtr=5;assert.throws(()=>reverseChanges(after,changes));
});
test('first explicit relation preserves existing shared product memberships',()=>{
 const state=initial();state.PRODUCT_FAMILY_DEFS={shared:{key:'shared',products:[{code:'9002'},{code:'8008'}]}};state.ITEMS[1].assetId='a';state.ITEMS[1].url='/data/images/a.png';const changes=planChanges(state,context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'MAIN'}]},[]);const after=applyChanges(state,changes);assert.deepEqual(new Set(after.PRODUCT_IMAGE_RELATIONS.shared['asset:a'].products),new Set(['9002','8008']));
});
test('a selection containing only a shared source must never degrade into all current images',()=>{
 assert.throws(()=>planChanges(initial(),{...context,imageIds:[],selectedAssetKeys:['asset:not-a-current-row']},{operations:[{kind:'image',imageIds:[1],field:'type',value:'SCN'}]},[]),/共享|选图/);
});
test('new listing usage preserves explicit legacy URL membership over inferred native rows',()=>{
 const state=initial();state.PRODUCT_FAMILY_DEFS={shared:{key:'shared',products:[{code:'9002'},{code:'8008'}]}};state.ITEMS[1].assetId='a';state.ITEMS[1].url='/data/images/a.png';state.PRODUCT_IMAGE_RELATIONS={shared:{'url:/data/images/a.png':{products:['9002'],skus:{},role:'SUB'}}};
 const changes=planChanges(state,context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'MAIN'}]},[]);const after=applyChanges(state,changes);assert.deepEqual(after.PRODUCT_IMAGE_RELATIONS,state.PRODUCT_IMAGE_RELATIONS);assert.equal(after.ITEMS.length,3);
});
test('commit revalidates image ownership and target listing dependencies',()=>{
 const state=initial(),changes=planChanges(state,context,{operations:[{kind:'image',imageIds:[1],field:'assetNote',value:'new'}]},[]);state.PRODUCT_IMAGE_RELATIONS={'single-9002':{'asset:a':{products:['8008'],skus:{}}}};assert.throws(()=>validateChangeScope(state,context,changes),/归属/);
 const base=initial(),placements=planChanges(base,context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'MAIN'}]},[]);base.LISTINGS=[];assert.throws(()=>validateChangeScope(base,context,placements),/链接/);
});
test('metadata is separate from SKU and every listing usage',()=>{
 const state=initial(),changes=planChanges(state,context,{operations:[{kind:'image',imageIds:[1],field:'color',value:'蓝色'},{kind:'image',imageIds:[1],field:'assetCategory',value:'基础产品图'}]});const after=applyChanges(state,changes);assert.deepEqual(after.ITEMS,state.ITEMS);assert.deepEqual(after.PRODUCT_IMAGE_RELATIONS,state.PRODUCT_IMAGE_RELATIONS);assert.equal(after.PRODUCT_ASSET_META['9002']['asset:a'].color,'蓝色');assert.deepEqual(reverseChanges(after,changes),state);
});
test('remove and undo affect only one usage and retain the original and other link',()=>{
 const state=initial();state.ITEMS.push({...state.ITEMS[0],id:3,listingId:'L1',type:'MAIN'},{...state.ITEMS[0],id:4,listingId:'L2',type:'SUB'});const changes=planChanges(state,{...context,imageIds:[3]},{operations:[{kind:'remove',imageIds:[3]}]});const after=applyChanges(state,changes);assert.equal(after.ITEMS[2].manualWithdrawn,true);assert.deepEqual(after.ITEMS[0],state.ITEMS[0]);assert.deepEqual(after.ITEMS[3],state.ITEMS[3]);assert.equal(after.ITEMS.length,state.ITEMS.length);assert.deepEqual(reverseChanges(after,changes),state);
});
test('upload stores category color angle without creating sales or SKU assignments',()=>{
 const state=initial(),changes=planChanges(state,{...context,imageIds:[]},{operations:[{kind:'import',uploadIds:['new'],assetCategory:'基础产品图',color:'浅粉',viewAngle:'正反面平铺'}]},[{id:'new',url:'/data/images/new.jpg',originalName:'浅粉.jpg'}]);const after=applyChanges(state,changes);assert.equal(after.ITEMS.at(-1).listingId,'');assert.equal(after.ITEMS.at(-1).sku,'NA');assert.equal(after.PRODUCT_ASSET_META['9002']['asset:new'].viewAngle,'正反面平铺');assert.deepEqual(reverseChanges(after,changes),state);
});
test('reusing a removed position reactivates it without duplicates and undo restores removal',()=>{
 const state=initial();state.ITEMS.push({...state.ITEMS[0],id:3,listingId:'L1',type:'MAIN',manualWithdrawn:true});const changes=planChanges(state,context,{operations:[{kind:'listing',imageIds:[1],listingId:'L1',role:'MAIN'}]});const after=applyChanges(state,changes);assert.equal(after.ITEMS.length,state.ITEMS.length);assert.equal(after.ITEMS[2].manualWithdrawn,false);assert.deepEqual(reverseChanges(after,changes),state);
});
test('a pending removal cannot follow an image that moved to another position',()=>{
 const state=initial();state.ITEMS[0].listingId='L1';const ctx={...context,usagePositions:{'1':{listingId:'L1',type:'SUB',seq:'01'}}};const changes=planChanges(state,ctx,{operations:[{kind:'remove',imageIds:[1]}]});state.ITEMS[0].type='MAIN';assert.throws(()=>validateChangeScope(state,ctx,changes),/位置/);
});
