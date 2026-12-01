import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { planChanges, applyChanges, reverseChanges, scopedImages, FIELD_LABELS, validateSelection, validateChangeScope, familyKey } from './assistant-operations.mjs';
import { runAssistantModel, codexExecutable } from './assistant-model.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const json=(response,status,body)=>{const data=Buffer.from(JSON.stringify(body));response.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','content-length':data.length,'x-content-type-options':'nosniff'});response.end(data);};
async function bodyOf(request){let chunks=[],size=0;for await(const chunk of request){size+=chunk.length;if(size>128*1024)throw fail('请求过大',413);chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
const publicJob=row=>row?{id:row.id,product:row.product,status:row.status,instruction:row.instruction,reply:row.reply,error:row.error,createdAt:row.created_at,updatedAt:row.updated_at,changes:JSON.parse(row.changes||'[]').map(p=>({kind:p.kind,id:p.id,field:FIELD_LABELS[p.path.at(-1)]||p.path.at(-1)||'图片使用关系',before:p.before,after:p.after})),uploads:JSON.parse(row.uploads||'[]').map(u=>({id:u.id,url:u.url,originalName:u.originalName}))}:null;

export function createAssistantRoute(store,{planner=runAssistantModel}={}){
 const db=store.database;
 db.exec(`CREATE TABLE IF NOT EXISTS assistant_jobs(id TEXT PRIMARY KEY,request_hash TEXT NOT NULL,product TEXT NOT NULL,status TEXT NOT NULL,instruction TEXT NOT NULL,context TEXT NOT NULL,uploads TEXT NOT NULL DEFAULT '[]',changes TEXT NOT NULL DEFAULT '[]',reply TEXT NOT NULL DEFAULT '',error TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL);`);
 db.prepare("UPDATE assistant_jobs SET status='failed',error='服务已重启，未完成任务没有自动重发；请重新提出要求。' WHERE status='planning'").run();
 const get=id=>db.prepare('SELECT * FROM assistant_jobs WHERE id=?').get(id);
 let active=0;
 function update(id,status,reply='',error='',changes=[]){db.prepare('UPDATE assistant_jobs SET status=?,reply=?,error=?,changes=?,updated_at=? WHERE id=?').run(status,reply,error,JSON.stringify(changes),new Date().toISOString(),id);}
 async function start(input){
   if(typeof input.id!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(input.id))throw fail('请求编号无效');
   const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex'),existing=get(input.id);
   if(existing){if(existing.request_hash!==hash)throw fail('相同请求编号不能用于不同内容',409);return publicJob(existing);}
   if(active>=2)throw fail('已有任务正在处理，请稍后再试',429);
   const snapshot=store.loadState();if(input.revision!==snapshot.updatedAt)throw fail('图册已变化，请先刷新资料后再发出请求',409);
   const state=snapshot.state,raw=input.context||{},product=String(raw.product||'');
   if(raw.selectionVersion!==1)throw fail('助手已更新，请刷新图册后再发送');
   if(!state?.NAMES?.[product])throw fail('请先选择有效产品');
   const images=scopedImages(state,product);const imageIds=[...new Set((raw.imageIds||[]).map(Number))];if(imageIds.length>80||imageIds.some(id=>!images.some(i=>Number(i.id)===id)))throw fail('选图已变化，请重新选择当前产品图片');
   const context={product,familyKey:familyKey(state,product),imageIds,selectedAssetKeys:Array.isArray(raw.selectedAssetKeys)?raw.selectedAssetKeys.map(String):[],listingId:String(raw.listingId||''),batch:String(raw.batch||''),channel:String(raw.channel||'TB'),user:String(raw.user||'图册助手')};
   validateSelection(state,context);
   const uploads=(input.uploads||[]).map(u=>{const image=db.prepare('SELECT * FROM images WHERE id=?').get(String(u.id));if(!image)throw fail('上传图片尚未保存');return{id:image.id,url:`/data/images/${image.stored_name}`,originalName:String(u.originalName||image.original_name).slice(0,200),bytes:image.size,width:Number(u.width)||0,height:Number(u.height)||0};});
   if(uploads.length>12)throw fail('一次最多处理 12 张新图片');
   const direct=input.directAction;
   if(direct&&!['import','import-to-link','remove','metadata','assign','reorder'].includes(direct.kind))throw fail('不支持此直接操作');
   if(direct?.kind==='import-to-link'&&(!uploads.length||!state.LISTINGS?.some(link=>link.id===direct.listingId&&link.spu===product)))throw fail('请选择当前产品的销售链接和图片');
   if(direct?.kind==='import-to-link')context.importAssetIds=uploads.map(upload=>upload.id);
   if(['remove','reorder'].includes(direct?.kind))context.usagePositions=Object.fromEntries(images.filter(i=>imageIds.includes(Number(i.id))).map(i=>[String(i.id),{listingId:i.listingId,type:i.type,seq:i.seq}]));
   if(direct?.kind==='reorder'){const first=images.find(i=>i.id===imageIds[0]);if(!first?.listingId)throw fail('请在真实链接内排序');const group=images.filter(i=>i.listingId===first.listingId&&i.batch===first.batch&&i.type===first.type&&!i.manualWithdrawn&&!i.manualRejected);if(group.length!==imageIds.length||group.some(i=>!imageIds.includes(i.id)))throw fail('排序范围已变化，请重新拖动');context.orderGroup={listingId:first.listingId,batch:first.batch,type:first.type,ids:imageIds};}
   const instruction=String(input.instruction||'').trim();if(instruction.length>6000||(!instruction&&!uploads.length))throw fail('请输入要求或添加图片');
   const now=new Date().toISOString();db.prepare('INSERT INTO assistant_jobs(id,request_hash,product,status,instruction,context,uploads,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(input.id,hash,product,'planning',instruction,JSON.stringify(context),JSON.stringify(uploads),now,now);
   active++;
   void(async()=>{
     try{
       const relevant=(imageIds.length?images.filter(i=>imageIds.includes(Number(i.id))):images).slice(0,80);
       const manual=state.PRODUCT_TASKS?.[product]?.manualCatalog||{};
       const prompt={instruction,context,product:{name:state.NAMES[product],material:state.PRODMAT?.[product]||'',description:manual.originalDescription||'',weightNote:manual.weightNote||'',materials:manual.materials||[],listings:(state.LISTINGS||[]).filter(l=>l.spu===product).map(l=>({id:l.id,name:l.name,channel:l.channel}))},images:relevant.map(i=>({id:i.id,filename:i.originalName||i.filename,type:i.type,sku:i.sku,note:i.assetNote||'',listingId:i.listingId||'',seq:i.seq,removed:!!i.manualWithdrawn,metadata:state.PRODUCT_ASSET_META?.[product]?.[i.assetId?'asset:'+i.assetId:'url:'+i.url]||{}})),uploads,history:db.prepare("SELECT instruction,reply FROM assistant_jobs WHERE product=? AND id<>? AND status IN ('applied','answered') ORDER BY created_at DESC LIMIT 4").all(product,input.id).reverse()};
       const wanted=[...uploads,...(imageIds.length?relevant:[])];
       const imagePaths=[...new Set(wanted.map(i=>i.url?.startsWith('/data/images/')?path.join(store.imagesDirectory,path.basename(i.url)):null).filter(p=>p&&existsSync(p)&&/\.(png|jpe?g|webp|gif)$/i.test(p)))];
       let result;
       if(direct?.kind==='import')result={reply:`已准备将 ${uploads.length} 张图片归入 ${product} 素材库，未分配销售链接。`,operations:uploads.map(u=>{const metadata=(input.uploads||[]).find(v=>v.id===u.id)?.metadata||{};return{kind:'import',uploadIds:[u.id],role:'SUB',sku:'NA',assetCategory:metadata.assetCategory||'待分类',color:metadata.color||'',viewAngle:metadata.viewAngle||''};})};
       else if(direct?.kind==='import-to-link')result={reply:'已准备从公司图库加入指定链接。',operations:[{kind:'import',uploadIds:uploads.map(u=>u.id),listingId:direct.listingId,role:direct.role,sku:'NA'}]};
       else if(direct?.kind==='remove')result={reply:'仅从指定位置移除，原图与其他位置保留。',operations:[{kind:'remove',imageIds:context.imageIds}]};
       else if(direct?.kind==='metadata'){const metadata=direct.metadata||{};result={reply:'仅更新素材分类信息，链接用途和规格保持不变。',operations:['assetCategory','color','viewAngle'].filter(f=>Object.hasOwn(metadata,f)).map(field=>({kind:'image',imageIds:context.imageIds,field,value:metadata[field]}))};}
       else if(direct?.kind==='assign')result={reply:'已准备加入指定链接，原图保留。',operations:[{kind:'listing',imageIds:context.imageIds,listingId:direct.listingId,role:direct.role}]};
       else if(direct?.kind==='reorder')result={reply:'调整当前链接内的图片顺序。',operations:context.imageIds.map((id,index)=>({kind:'image',imageIds:[id],field:'seq',value:String(index+1)}))};
       else result=!instruction&&uploads.length?{reply:`将 ${uploads.length} 张图片加入 ${product} 产品图库。`,operations:[{kind:'import',uploadIds:uploads.map(u=>u.id),role:'SUB',sku:'NA'}]}:await planner(prompt,{runtimeRoot:path.join(store.dataDirectory,'assistant','runtime'),requestId:input.id,imagePaths});
       const changes=planChanges(state,context,result,uploads);
       update(input.id,changes.length?'ready':'answered',result.reply||'没有需要修改的内容。','',changes);
     }catch(error){update(input.id,'failed','',String(error.message||'处理失败').slice(0,600));}finally{active--;}
   })();
   return publicJob(get(input.id));
 }
 function commit(id,input,undo=false){
   const job=get(id);if(!job)throw fail('任务不存在',404);
   if(undo&&job.status==='undone'||!undo&&['applied','undone'].includes(job.status))return publicJob(job);
   if(job.status!==(undo?'applied':'ready'))throw fail('任务状态已变化，请刷新操作记录',409);
   const current=store.loadState();if(input.revision!==current.updatedAt)throw fail('图册已被更新，本次未覆盖任何内容。请刷新后再操作。',409);
   let state;try{const changes=JSON.parse(job.changes);validateChangeScope(current.state,JSON.parse(job.context),changes,{undo});state=(undo?reverseChanges:applyChanges)(current.state,changes);}catch(error){throw fail(error.message,409);}
   store.saveState(state,current.updatedAt,()=>db.prepare('UPDATE assistant_jobs SET status=?,updated_at=? WHERE id=?').run(undo?'undone':'applied',new Date().toISOString(),id));
   return publicJob(get(id));
 }
 return async(request,response,url)=>{
   if(!url.pathname.startsWith('/api/assistant/'))return false;
   try{
     if(!['GET','HEAD'].includes(request.method)){
       if(request.headers['sec-fetch-site']==='cross-site')throw fail('请求来源不允许',403);
       if(request.headers.origin&&new URL(request.headers.origin).host!==request.headers.host)throw fail('请求来源不允许',403);
     }
     if(request.method==='GET'&&url.pathname==='/api/assistant/status'){json(response,200,{available:existsSync(codexExecutable()),active,scope:'当前产品',fields:FIELD_LABELS});return true;}
     if(request.method==='GET'&&url.pathname==='/api/assistant/jobs'){json(response,200,{jobs:db.prepare('SELECT * FROM assistant_jobs WHERE product=? ORDER BY created_at DESC LIMIT 30').all(url.searchParams.get('product')||'').map(publicJob).reverse()});return true;}
     if(request.method==='POST'&&url.pathname==='/api/assistant/jobs'){json(response,202,{job:await start(await bodyOf(request))});return true;}
     const match=url.pathname.match(/^\/api\/assistant\/jobs\/([a-zA-Z0-9-]+)(?:\/(apply|undo))?$/);
     if(match&&request.method==='GET'&&!match[2]){const job=get(match[1]);if(!job)throw fail('任务不存在',404);json(response,200,{job:publicJob(job)});return true;}
     if(match&&request.method==='POST'&&match[2]){json(response,200,{job:commit(match[1],await bodyOf(request),match[2]==='undo')});return true;}
     throw fail('助手操作不存在',404);
   }catch(error){json(response,error.status||400,{error:error.message||'助手请求失败'});return true;}
 };
}
