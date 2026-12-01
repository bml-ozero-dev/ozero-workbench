import { isDeepStrictEqual } from 'node:util';

const ROLES = new Set(['MAIN','SUB','SCN','SKU','DTL','LONG']);
export const FIELD_LABELS = {name:'产品名称',material:'材料说明',description:'产品说明',weightNote:'重量备注',type:'链接用途',sku:'适用规格',assetNote:'图片备注',reviewStatus:'审核状态',seq:'图片顺序',assetCategory:'素材类别',color:'图中颜色',viewAngle:'拍摄角度',manualWithdrawn:'此位置已移除'};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const clone=v=>structuredClone(v);
const text=(v,max=4000)=>{if(typeof v!=='string'||v.length>max)throw Error('填写内容必须是有效文字');return v;};
export function familyKey(state,product){let owner=product;const seen=new Set();while(state.PRODUCT_VARIANTS?.[owner]?.parentCode&&!seen.has(owner)){seen.add(owner);owner=state.PRODUCT_VARIANTS[owner].parentCode;}return Object.values(state.PRODUCT_FAMILY_DEFS||{}).find(f=>f.products?.some(p=>p.code===owner))?.key||`single-${owner}`;}
export function assetKey(item){return item.assetId?`asset:${item.assetId}`:`url:${item.url}`;}
export function scopedImages(state,product){const family=state.PRODUCT_IMAGE_RELATIONS?.[familyKey(state,product)]||{};return (state.ITEMS||[]).filter(item=>{const relation=family[assetKey(item)]||family[`url:${item.url}`];return item.spu===product&&(!Array.isArray(relation?.products)||relation.products.includes(product));});}

export function planChanges(state,context,plan,uploads=[]){
 const product=String(context.product||'');if(!own(state.NAMES,product))throw Error('当前货号不存在，请重新选择产品');
 if(!Array.isArray(plan.operations)||plan.operations.length>80)throw Error('操作数量或格式不正确');
 const next=clone(state),scope=new Map(scopedImages(state,product).map(i=>[String(i.id),i]));
 const setMeta=(key,field,value)=>{next.PRODUCT_ASSET_META??={};next.PRODUCT_ASSET_META[product]??={};next.PRODUCT_ASSET_META[product][key]??={};next.PRODUCT_ASSET_META[product][key][field]=text(value,100);};
 validateSelection(state,context);
 const allowed=new Set((context.imageIds?.length?context.imageIds:[...scope.keys()]).map(String));
 const selected=ids=>{if(!Array.isArray(ids)||!ids.length)throw Error('请先指定需要修改的图片');return [...new Set(ids.map(String))].map(id=>{if(!scope.has(id)||!allowed.has(id))throw Error('图片不在本次选中的当前产品范围内');return next.ITEMS.find(i=>String(i.id)===id);});};
 let uid=Math.max(0,...(next.ITEMS||[]).map(i=>Number(i.id)||0));
 const add=(source,listingId='',role='SUB',sku='NA')=>{
   if(!ROLES.has(role))throw Error('图片类型无效');
   const existing=next.ITEMS.find(i=>i.spu===product&&assetKey(i)===assetKey(source)&&String(i.listingId||'')===listingId&&(!listingId||(i.type===role&&i.sku===sku&&i.batch===context.batch)));
   if(existing){if(listingId&&existing.manualWithdrawn){existing.manualWithdrawn=false;existing.manualRejected=false;}return;}
   const row={id:++uid,spu:product,brand:'OZ',sku:sku||'NA',type:role,channel:context.channel||'TB',listingId,batch:context.batch||'未分批',seq:String(1+Math.max(0,...next.ITEMS.filter(i=>i.spu===product&&i.listingId===listingId&&i.type===role).map(i=>Number(i.seq)||0))).padStart(2,'0'),filename:source.originalName||source.filename||'上传图片',originalName:source.originalName||source.filename||'上传图片',url:source.url,assetId:source.assetId||'',bytes:source.bytes||0,width:source.width||0,height:source.height||0,by:context.user||'图册助手',date:'',importedAt:new Date().toISOString(),live:false,assetNote:source.assetNote||'',reviewStatus:'待检查'};
   if(listingId)row.channel=next.LISTINGS.find(l=>l.id===listingId).channel;
   next.ITEMS.push(row);
   const key=familyKey(next,product);next.PRODUCT_IMAGE_RELATIONS??={};next.PRODUCT_IMAGE_RELATIONS[key]??={};
   const inheritedProducts=[...new Set(next.ITEMS.filter(i=>assetKey(i)===assetKey(row)&&familyKey(next,i.spu)===key).map(i=>i.spu))];
   const relations=next.PRODUCT_IMAGE_RELATIONS[key];
   const relation=relations[assetKey(row)]||relations[`url:${row.url}`]||(relations[assetKey(row)]={products:inheritedProducts,skus:{},role});
   if(!relation.products.includes(product))relation.products.push(product);
   if(sku&&sku!=='NA'){relation.skus??={};relation.skus[product]=[...new Set([...(relation.skus[product]||[]),sku])];}
 };
 for(const operation of plan.operations){
   if(!operation||typeof operation!=='object')throw Error('操作格式不正确');
   if(operation.kind==='product'){
     const value=text(operation.value);const field=operation.field;
     if(field==='name'){
       if(!value.trim()||value.length>160)throw Error('产品名称不能为空或过长');next.NAMES[product]=value;
       const manual=next.PRODUCT_TASKS?.[product]?.manualCatalog;if(manual)manual.title=value;
     }else if(field==='material'){next.PRODMAT??={};next.PRODMAT[product]=value;}
     else if(field==='description'||field==='weightNote'){
       const manual=next.PRODUCT_TASKS?.[product]?.manualCatalog;if(!manual)throw Error('当前产品尚未建立手册资料');manual[field==='description'?'originalDescription':'weightNote']=value;
     }else throw Error('该资料字段不在助手可修改范围内');
   }else if(operation.kind==='image'){
     const field=operation.field,value=text(operation.value,2000);
     if(!['type','sku','assetNote','reviewStatus','seq','assetCategory','color','viewAngle'].includes(field))throw Error('该图片字段不在助手可修改范围内');
     if(field==='type'&&!ROLES.has(value))throw Error('图片类型无效');
     if(field==='seq'&&!/^\d{1,4}$/.test(value))throw Error('图片顺序应为数字');
     const rows=selected(operation.imageIds);
     for(const row of rows){
       if(['assetCategory','color','viewAngle'].includes(field)){setMeta(assetKey(row),field,value);continue;}
       row[field]=field==='seq'?value.padStart(2,'0'):value;
       const relations=next.PRODUCT_IMAGE_RELATIONS?.[familyKey(next,product)],relation=relations?.[assetKey(row)]||relations?.[`url:${row.url}`];
       if(relation&&field==='sku'){relation.skus??={};relation.skus[product]=value&&value!=='NA'?[value]:[];}
       if(relation&&field==='type'&&relation.products?.length===1)relation.role=value;
     }
   }else if(operation.kind==='import'){
     if(!Array.isArray(operation.uploadIds)||!operation.uploadIds.length)throw Error('没有待上传图片');
     const target=operation.listingId||'';
     if(target&&!next.LISTINGS?.some(l=>l.id===target&&l.spu===product))throw Error('目标链接不属于当前产品');
     for(const id of new Set(operation.uploadIds)){
       const uploaded=uploads.find(u=>u.id===id);if(!uploaded)throw Error('上传图片不属于本次请求');
       if(target&&!context.importAssetIds?.includes(id))throw Error('仅允许从指定的导入操作加入链接');
       const source={...uploaded,assetId:uploaded.id};
       const sku=text(operation.sku||'NA',100);
       if(!target||!next.ITEMS.some(row=>row.spu===product&&assetKey(row)===assetKey(source)))add(source,'',target?'SUB':operation.role||'SUB',sku);
       if(target)add(source,target,operation.role||'SUB',sku);
       for(const field of ['assetCategory','color','viewAngle'])if(operation[field])setMeta(`asset:${uploaded.id}`,field,operation[field]);
     }
   }else if(operation.kind==='remove'){
     for(const row of selected(operation.imageIds)){if(!row.listingId||!next.LISTINGS?.some(l=>l.id===row.listingId&&l.spu===product))throw Error('只能移除当前产品已分配到真实链接的位置');row.manualWithdrawn=true;row.live=false;}
   }else if(operation.kind==='listing'){
     const link=next.LISTINGS?.find(l=>l.id===operation.listingId&&l.spu===product);if(!link)throw Error('目标链接不属于当前产品');
     const rows=selected(operation.imageIds);for(const row of rows)add(row,link.id,operation.role||'MAIN',row.sku||'NA');
   }else throw Error('助手不支持此操作');
 }
 return diffState(state,next);
}

function diffState(before,after){
 const changes=[];
 const visit=(a,b,path,kind='state',id=null)=>{
   if(isDeepStrictEqual(a,b))return;
   const ao=a&&typeof a==='object'&&!Array.isArray(a),bo=b&&typeof b==='object'&&!Array.isArray(b);
   if(ao&&bo){for(const key of new Set([...Object.keys(a),...Object.keys(b)]))visit(a[key],b[key],[...path,key],kind,id);}
   else changes.push({kind,id,path,before:a===undefined?{present:false}:{present:true,value:clone(a)},after:b===undefined?{present:false}:{present:true,value:clone(b)}});
 };
 for(const table of ['NAMES','PRODMAT','PRODUCT_TASKS','PRODUCT_IMAGE_RELATIONS','PRODUCT_ASSET_META'])visit(before[table],after[table],[table]);
 for(const table of ['ITEMS','LISTINGS']){
   const a=new Map((before[table]||[]).map(i=>[String(i.id),i])),b=new Map((after[table]||[]).map(i=>[String(i.id),i]));
   for(const id of new Set([...a.keys(),...b.keys()]))visit(a.get(id),b.get(id),[],table,id);
 }
 return changes;
}
function readPatch(state,patch){
 let value=patch.kind==='state'?state:(state[patch.kind]||[]).find(i=>String(i.id)===patch.id);
 for(const part of patch.path){if(!own(value,part))return{present:false};value=value[part];}
 return value===undefined?{present:false}:{present:true,value};
}
function writePatch(state,patch,value){
 if(patch.kind!=='state'&&!patch.path.length){const rows=state[patch.kind],index=rows.findIndex(i=>String(i.id)===patch.id);if(!value.present){if(index>=0)rows.splice(index,1);}else if(index>=0)rows[index]=clone(value.value);else rows.push(clone(value.value));return;}
 let target=patch.kind==='state'?state:state[patch.kind].find(i=>String(i.id)===patch.id);
 for(const part of patch.path.slice(0,-1)){if(!own(target,part))target[part]={};target=target[part];}
 const last=patch.path.at(-1);if(value.present)target[last]=clone(value.value);else delete target[last];
}
function transform(state,changes,undo){
 for(const patch of changes){
   let actual=readPatch(state,patch),expected=undo?patch.after:patch.before;
   // The existing gallery fills these absent defaults during normal rendering.
   // Real values and every other added/changed field still block removal.
   if(undo&&patch.kind==='ITEMS'&&!patch.path.length&&!patch.before.present&&actual.present&&expected.present){
     const defaults={imageCtr:0,impressions:0,manualRejected:false,manualWithdrawn:false,imageTests:[]};
     actual={present:true,value:{...defaults,...actual.value}};expected={present:true,value:{...defaults,...expected.value}};
   }
   if(!isDeepStrictEqual(actual,expected))throw Error('相关内容已被后续修改，本次操作未执行。请核对后重新提出要求。');
 }
 if(undo){for(const patch of changes.filter(p=>p.kind==='ITEMS'&&!p.path.length&&!p.before.present)){
   const created=patch.after.value;const addedIds=new Set(changes.filter(p=>p.kind==='ITEMS'&&!p.path.length&&!p.before.present).map(p=>p.id));
   if((state.ITEMS||[]).some(i=>!addedIds.has(String(i.id))&&assetKey(i)===assetKey(created)&&i.importedAt>created.importedAt))throw Error('图片已有后续新增使用，请先撤销后续操作');
 }}
 const result=clone(state);for(const patch of (undo?[...changes].reverse():changes))writePatch(result,patch,undo?patch.before:patch.after);return result;
}
export const applyChanges=(state,changes)=>transform(state,changes,false);
export const reverseChanges=(state,changes)=>transform(state,changes,true);

export function validateSelection(state,context){
 const scoped=scopedImages(state,context.product),selectedKeys=context.selectedAssetKeys||[];
 if(selectedKeys.length&&(!context.imageIds?.length||selectedKeys.some(key=>!scoped.some(i=>assetKey(i)===key&&(context.imageIds||[]).map(String).includes(String(i.id))))))throw Error('选图中包含只有共享归属的来源图片，请先在当前产品建立图片使用，或取消这些选择。未修改其他图片。');
}
export function validateChangeScope(state,context,changes,{undo=false}={}){
 if(!own(state.NAMES,context.product))throw Error('当前产品已变化，请重新提出要求');
 if(context.familyKey&&context.familyKey!==familyKey(state,context.product))throw Error('产品分组已变化，请重新提出要求');
 const scoped=new Set(scopedImages(state,context.product).map(i=>String(i.id)));
 const imported=new Set(changes.filter(p=>p.kind==='ITEMS'&&!p.path.length&&!p.before.present&&p.after.present&&!p.after.value.listingId&&p.after.value.spu===context.product&&context.importAssetIds?.includes(p.after.value.assetId)).map(p=>assetKey(p.after.value)));
 if(context.orderGroup){const g=context.orderGroup,ids=state.ITEMS.filter(i=>i.spu===context.product&&i.listingId===g.listingId&&i.batch===g.batch&&i.type===g.type&&!i.manualWithdrawn&&!i.manualRejected).map(i=>+i.id);if(ids.length!==g.ids.length||ids.some(id=>!g.ids.includes(id)))throw Error('排序范围已有后续变化，本次未修改顺序');}
 if(!undo&&(context.imageIds||[]).some(id=>!scoped.has(String(id))))throw Error('选中图片归属已变化，请重新选择');
 for(const patch of changes){
   if(patch.kind==='ITEMS'){
     if(!undo&&context.usagePositions?.[patch.id]){const row=state.ITEMS.find(i=>String(i.id)===patch.id),expected=context.usagePositions[patch.id];if(!row||row.listingId!==expected.listingId||row.type!==expected.type||row.seq!==expected.seq)throw Error('图片使用位置已变化，请重新选择');}
     if((patch.path.length||patch.before.present||undo)&&!scoped.has(patch.id))throw Error('图片归属已变化，本次未执行修改');
     if(!patch.path.length&&patch.after.present){const row=patch.after.value;if(row.spu!==context.product)throw Error('图片超出当前产品范围');if(!undo&&row.listingId){if(!state.LISTINGS?.some(l=>l.id===row.listingId&&l.spu===context.product&&l.channel===row.channel))throw Error('目标链接已变化，请重新选择链接');if(!imported.has(assetKey(row))&&!scopedImages(state,context.product).some(i=>assetKey(i)===assetKey(row)))throw Error('原图片归属已变化，未建立新使用关系');}}
   }
   if(patch.kind==='state'&&patch.path[0]==='PRODUCT_IMAGE_RELATIONS'&&patch.path[1]&&patch.path[1]!==familyKey(state,context.product))throw Error('产品分组已变化，请重新提出要求');
   if(patch.kind==='state'&&patch.path[0]==='PRODUCT_ASSET_META'&&context.imageIds?.some(id=>!scoped.has(String(id))))throw Error('图片归属已变化，本次未修改分类');
 }
}
