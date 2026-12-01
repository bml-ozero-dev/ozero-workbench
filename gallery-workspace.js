(()=>{
 'use strict';
 const bridge=window.OzeroGalleryBridge;if(!bridge)return;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const categories=['待分类','白底图','基础产品图','成品设计图','场景素材','细节素材'];
 const roles={MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'颜色 / 规格图',DTL:'详情图',LONG:'长图'};
 let gallerySizeObserver=null,galleryScrollCleanup=null;
 let modal=null,files=[],pinned=null,busy=false,lastAction=null,operationPending=null;
 const options=(values,current)=>values.map(v=>`<option ${v===current?'selected':''}>${esc(v)}</option>`).join('');
 async function api(path,body){const r=await fetch('/api/assistant'+path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'}),p=await r.json();if(!r.ok)throw Object.assign(Error(p.error||'操作失败'),{status:r.status});return p;}
 function notice(message,job){const saveNotice=document.querySelector('#workbenchSaveNotice[data-error="false"]');if(saveNotice)saveNotice.hidden=true;let box=document.querySelector('#galleryActionNotice');if(!box){box=document.createElement('div');box.id='galleryActionNotice';box.className='gallery-action-notice';box.setAttribute('role','status');document.body.append(box);}box.replaceChildren();const label=document.createElement('span');label.textContent=message;box.append(label);if(job?.status==='applied'){const b=document.createElement('button');b.textContent='撤销这次操作';b.onclick=async()=>{b.disabled=true;try{await bridge.commit(job.id,'undo');notice('已撤销，页面已更新');}catch(e){notice(e.message,job);}};box.append(b);}const close=document.createElement('button');close.textContent='收起';close.onclick=()=>box.remove();box.append(close);}
 async function runAction(action,{instruction,uploads=[],imageIds=[],product=bridge.context().product}={}){
  if(operationPending)throw Error('正在处理另一项图片操作，请稍候');
  if(sessionStorage.getItem('ozero-gallery-pending')){void history();throw Error('上次操作结果需要核对，请先查看操作记录，避免重复执行');}
  const ctx=bridge.context();if(ctx.product!==product)throw Error('当前货号已变化，请返回原货号再执行');
  operationPending=true;
  let revision;try{revision=await bridge.flush();}catch(e){operationPending=null;throw e;}
  const id=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const request={id,revision,instruction,context:{...ctx,product,selectionVersion:1,imageIds,selectedAssetKeys:[]},uploads,directAction:action};
  operationPending=request;sessionStorage.setItem('ozero-gallery-pending',JSON.stringify(request));
  try{
   let job=(await api('/jobs',request)).job;
   for(let n=0;job.status==='planning'&&n<20;n++){await new Promise(r=>setTimeout(r,200));job=(await api('/jobs/'+job.id)).job;}
   if(job.status==='ready')job=await bridge.commit(job.id,'apply');
   if(job.status==='failed')throw Error(job.error||'操作未执行');
   if(!['applied','answered'].includes(job.status))throw Error('任务仍在处理，可打开图册助手查看记录');
   sessionStorage.removeItem('ozero-gallery-pending');lastAction=job;return job;
  }catch(e){try{const known=(await api('/jobs/'+request.id)).job;if(['applied','answered','undone','failed'].includes(known.status)){sessionStorage.removeItem('ozero-gallery-pending');if(known.status==='applied'){await bridge.commit(known.id,'apply');return known;}}}catch(readError){if(readError.status===404)sessionStorage.removeItem('ozero-gallery-pending');}throw e;}finally{operationPending=null;}
 }
 function placementNotice(job,ctx,role,listingId,assetKeys){
  const changed=job.changes.filter(p=>p.kind==='ITEMS'&&p.after?.present);
  const ids=changed.map(p=>p.id);
  if(job.status==='applied')bridge.revealPlacement({...ctx,listingId,role,ids,assetKeys});
  const destination=[ctx.listings.find(l=>l.id===listingId)?.name,ctx.batch,roles[role]].filter(Boolean).join(' · ');
  notice(job.status==='answered'?`图片已在此位置，无需重复添加 · ${destination}`:`已加入链接 · ${destination}`,job);
 }
 async function assign(keys,role,listingId){const ctx=bridge.context(),rows=bridge.rows(keys),ids=[...new Map(rows.map(i=>[i.assetId||i.url,i])).values()].map(i=>+i.id);if(!ids.length)return notice('请在图片所属产品中分配');try{const job=await runAction({kind:'assign',role,listingId},{instruction:'将选中原图加入当前链接的指定用途。',imageIds:ids});placementNotice(job,ctx,role,listingId,keys);}catch(e){notice(e.message);}}
 async function reorder(item,targetId,after=false){const rows=bridge.positionRows(item),ordered=rows.filter(i=>i.id!==item.id),at=ordered.findIndex(i=>String(i.id)===String(targetId));if(at<0)return;ordered.splice(at+Number(after),0,item);if(ordered.every((row,index)=>row.id===rows[index].id))return;try{const job=await runAction({kind:'reorder'},{instruction:'调整当前链接、当前用途内的图片顺序。',imageIds:ordered.map(i=>+i.id),product:item.spu});notice(job.status==='answered'?'顺序没有变化':'图片顺序已保存。',job);}catch(e){notice(e.message);}}
 function openCompanyLibrary(role,listingId){
  const ctx=bridge.context(),dialog=document.createElement('dialog');
  dialog.className='gallery-metadata-dialog company-library-picker';
  dialog.innerHTML=`<h2>从公司图库选图</h2><p>${esc(ctx.listings.find(l=>l.id===listingId)?.name)} · ${esc(ctx.batch)} · ${esc(roles[role])}</p><form><input type="search" aria-label="文件名或路径" placeholder="搜索文件名或路径"><label><input type="checkbox" checked> 仅显示已归类到 ${esc(ctx.product)} 的图片</label><button>搜索</button></form><p role="status"></p><div data-company-results></div><footer><button data-prev>上一页</button><button data-next>下一页</button><button data-close>关闭</button><button data-add disabled>加入所选图片</button></footer>`;
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  const status=dialog.querySelector('[role="status"]'),results=dialog.querySelector('[data-company-results]'),add=dialog.querySelector('[data-add]'),prev=dialog.querySelector('[data-prev]'),next=dialog.querySelector('[data-next]'),form=dialog.querySelector('form'),close=dialog.querySelector('[data-close]');
  let page=1,pages=1,request=0,submitting=false;
  const selected=new Map();
  const update=()=>{add.disabled=submitting||!selected.size;add.textContent=`加入所选图片（${selected.size}）`;prev.disabled=submitting||page<=1;next.disabled=submitting||page>=pages;};
  async function load(target){
   const ticket=++request;status.textContent='正在读取公司图库…';results.replaceChildren();
   try{
    const params=new URLSearchParams({page:target,q:form.querySelector('[type="search"]').value.trim(),product:form.querySelector('[type="checkbox"]').checked?ctx.product:''});
    const response=await fetch('/api/library/assets?'+params);if(!response.ok)throw Error('公司图库暂时无法读取');
    const data=await response.json();if(ticket!==request||!dialog.open)return;
    page=data.page;pages=data.pages;status.textContent=`${data.total} 张图片 · 第 ${page} / ${pages} 页`;
    for(const item of data.items){
     const card=document.createElement('label'),check=document.createElement('input'),image=document.createElement('img'),name=document.createElement('span');
     check.type='checkbox';check.disabled=Boolean(item.missing);check.checked=selected.has(item.id);
     image.loading='lazy';image.src='/api/library/assets/'+encodeURIComponent(item.id)+'/image';image.alt='';
     name.textContent=item.relative_path.split(/[\\/]/).pop();name.title=item.relative_path;
     check.onchange=()=>{if(check.checked&&selected.size>=12){check.checked=false;status.textContent='一次最多加入 12 张图片';return;}if(check.checked)selected.set(item.id,{url:image.getAttribute('src'),name:name.textContent});else selected.delete(item.id);update();};
     card.append(check,image,name);results.append(card);
    }
   }catch(e){if(ticket===request)status.textContent=e.message;}finally{if(ticket===request)update();}
  }
  close.onclick=()=>dialog.close();form.onsubmit=e=>{e.preventDefault();selected.clear();update();void load(1);};prev.onclick=()=>void load(page-1);next.onclick=()=>void load(page+1);
  add.onclick=async()=>{
   submitting=true;update();close.disabled=true;form.inert=results.inert=true;
   try{
    const uploads=[];
    for(const {url,name} of selected.values()){
     status.textContent=`正在读取 ${uploads.length+1} / ${selected.size} 张原图`;
     const response=await fetch(url);if(!response.ok)throw Error(`无法读取 ${name}`);
     const blob=await response.blob();if(!/^image\/(jpeg|png|webp|gif)$/.test(blob.type)||blob.size>25*1024*1024)throw Error(`${name} 的格式或大小不支持导入`);
     const image=await createImageBitmap(blob);const {width,height}=image;image.close();
     const stored=await bridge.upload(new File([blob],name,{type:blob.type}));uploads.push({id:stored.id,originalName:name,width,height});
    }
    if(bridge.context().batch!==ctx.batch)throw Error('当前批次已变化，请重新选择图片');
    const job=await runAction({kind:'import-to-link',role,listingId},{instruction:'从公司图库加入当前链接的指定用途。',uploads,product:ctx.product});
    dialog.close();placementNotice(job,ctx,role,listingId,uploads.map(u=>'asset:'+u.id));
   }catch(e){status.textContent=e.message;}finally{submitting=false;close.disabled=false;form.inert=results.inert=false;update();}
  };
  dialog.oncancel=e=>{if(submitting)e.preventDefault();};void load(1);
 }
 function choosePlacement(key){const ctx=bridge.context(),dlg=document.createElement('dialog');dlg.className='gallery-metadata-dialog';dlg.innerHTML=`<h2>将原图用于销售链接</h2><p>图库保留原图，每个链接用途都可以单独移除。</p><label>销售链接<select data-placement-link>${ctx.listings.map(l=>`<option value="${esc(l.id)}" ${l.id===ctx.listingId?'selected':''}>${esc(l.name)}</option>`).join('')}</select></label><label>使用位置<select data-placement-role>${Object.entries({MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'颜色 / 规格图',DTL:'详情图',LONG:'长图'}).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><footer><button data-close>取消</button><button data-place ${ctx.listings.length?'':'disabled'}>加入链接</button></footer>`;document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.querySelector('[data-place]').onclick=()=>{const link=dlg.querySelector('[data-placement-link]').value,role=dlg.querySelector('[data-placement-role]').value;if(bridge.context().product!==ctx.product)return notice('当前产品已变化，请重新选择');dlg.close();void assign([key],role,link);};dlg.showModal();}
 async function removeUsage(item){try{const job=await runAction({kind:'remove'},{instruction:`从当前链接的${({MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'颜色 / 规格图',DTL:'详情图',LONG:'长图'})[item.type]||'图片'}位置移除：${item.originalName||item.filename}`,imageIds:[Number(item.id)],product:item.spu});notice('已从此位置移除；图库原图和其他使用保留。',job);}catch(e){notice(e.message);}}
 function addRemoveButton(card,item){const b=document.createElement('button');b.type='button';b.className='gallery-usage-remove';b.textContent='从此位置移除';b.title='只移除这处链接使用，保留图库原图';b.dataset.removeUsage=String(item.id);b.onclick=e=>{e.stopPropagation();void removeUsage(item);};card.append(b);}
 function closeImport(){if(busy)return;files.forEach(f=>URL.revokeObjectURL(f.preview));files=[];modal?.close();}
 function renderFiles(){const grid=modal.querySelector('[data-intake-files]');grid.innerHTML=files.map((f,i)=>`<article class="intake-file"><img src="${esc(f.preview)}" alt="${esc(f.file.name)}"><div><strong>${esc(f.file.name)}</strong><label>素材类别<select data-file-category="${i}">${options(categories,f.assetCategory)}</select></label><label>图中颜色<input data-file-color="${i}" value="${esc(f.color)}" placeholder="例如：蓝色，不是销售色号"></label><label>拍摄角度<input data-file-angle="${i}" value="${esc(f.viewAngle)}" placeholder="例如：正反面平铺"></label></div><button type="button" data-file-remove="${i}" aria-label="移除待上传图片">移除</button></article>`).join('');grid.querySelectorAll('[data-file-category]').forEach(e=>e.onchange=()=>files[+e.dataset.fileCategory].assetCategory=e.value);grid.querySelectorAll('[data-file-color]').forEach(e=>e.oninput=()=>files[+e.dataset.fileColor].color=e.value);grid.querySelectorAll('[data-file-angle]').forEach(e=>e.oninput=()=>files[+e.dataset.fileAngle].viewAngle=e.value);grid.querySelectorAll('[data-file-remove]').forEach(e=>e.onclick=()=>{if(busy)return;URL.revokeObjectURL(files[+e.dataset.fileRemove].preview);files.splice(+e.dataset.fileRemove,1);renderFiles();});modal.querySelector('[data-intake-save]').disabled=busy||!files.length;modal.querySelector('[data-intake-save]').textContent=`保存 ${files.length} 张到产品图库`;}
 async function addFiles(list){if(busy)return;for(const file of list){if(files.length>=12){modal.querySelector('[data-intake-status]').textContent='每次最多 12 张，请分批导入';break;}if(!/^image\/(jpeg|png|webp|gif)$/.test(file.type)){modal.querySelector('[data-intake-status]').textContent='请先解压，再拖入图片文件';continue;}if(file.size>25*1024*1024){modal.querySelector('[data-intake-status]').textContent='单张图片上限 25 兆字节';continue;}const preview=URL.createObjectURL(file),img=new Image();img.src=preview;try{await img.decode();}catch{URL.revokeObjectURL(preview);continue;}files.push({file,preview,width:img.naturalWidth,height:img.naturalHeight,assetCategory:modal.querySelector('[data-intake-category]').value,color:file.name.match(/^(黑色|灰色|蓝色|浅粉|棕色|白色|粉色|红色|绿色)/)?.[1]||'',viewAngle:''});}renderFiles();}
 function openImport(incoming=[],defaultCategory='待分类'){
  if(modal?.open){if(incoming.length)void addFiles(incoming);return;}
  pinned=bridge.context();if(!modal){modal=document.createElement('dialog');modal.id='galleryIntake';modal.className='gallery-intake-dialog';document.body.append(modal);}
  modal.innerHTML=`<header><div><h2>上传到 ${esc(pinned.product)} 产品图库</h2><p>先收纳原图，再决定在哪个链接使用。无需先选主图或规格。</p></div><button type="button" data-intake-close>关闭</button></header><div class="intake-options"><label>本批默认类别<select data-intake-category>${options(categories,'待分类')}</select></label><span>图中颜色可按文件名预填，请核对；不会创建颜色子货号或修改销售规格。</span></div><div class="intake-drop" data-intake-drop><strong>把图片拖到这里</strong><span>每次最多 12 张 · 或点击选择图片</span><input type="file" multiple accept="image/*" data-intake-input aria-label="选择上传到图库的图片"></div><div data-intake-files class="intake-files"></div><footer><span data-intake-status role="status">图片将归入 ${esc(pinned.product)}，不会自动分配链接。</span><button type="button" data-intake-save disabled>保存到产品图库</button></footer>`;
  modal.oncancel=e=>{e.preventDefault();closeImport();};modal.querySelector('[data-intake-close]').onclick=closeImport;modal.querySelector('[data-intake-input]').onchange=e=>{void addFiles([...e.target.files]);e.target.value='';};modal.querySelector('[data-intake-category]').onchange=e=>{files.forEach(f=>f.assetCategory=e.target.value);renderFiles();};const drop=modal.querySelector('[data-intake-drop]');drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();void addFiles([...e.dataTransfer.files]);};
  modal.querySelector('[data-intake-save]').onclick=async()=>{
   if(busy||!files.length)return;busy=true;modal.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);const status=modal.querySelector('[data-intake-status]');
   try{if(bridge.context().product!==pinned.product)throw Error('当前货号已经变化，请关闭后重新导入');for(let i=0;i<files.length;i++){status.textContent=`正在上传 ${i+1} / ${files.length}`;if(!files[i].stored)files[i].stored=await bridge.upload(files[i].file);}const uploads=files.map(f=>({id:f.stored.id,url:f.stored.url,originalName:f.file.name,width:f.width,height:f.height,metadata:{assetCategory:f.assetCategory,color:f.color,viewAngle:f.viewAngle}}));const job=await runAction({kind:'import'},{instruction:`将 ${uploads.length} 张图片按已填写的类别、颜色和角度归入产品图库，不分配销售链接。`,uploads,product:pinned.product});busy=false;closeImport();notice('图片已进入产品图库；可按颜色筛选，再加入链接用途。',job);}catch(e){status.textContent=e.message+'；已上传附件保留在此窗口。';}finally{busy=false;modal.querySelectorAll('button,input,select').forEach(e=>e.disabled=false);if(modal.open)renderFiles();}
  };
  modal.querySelector('[data-intake-category]').value=categories.includes(defaultCategory)?defaultCategory:'待分类';modal.showModal();if(incoming.length)void addFiles(incoming);
 }
 function editMetadata(key){const metadata=bridge.metadata(key),rows=bridge.rows([key]);if(!rows.length)return notice('请在该图片所属产品中整理');const dlg=document.createElement('dialog');dlg.className='gallery-metadata-dialog';dlg.innerHTML=`<h2>整理图片分类</h2><p>只修改当前产品的素材信息，不改变链接位置或销售规格。</p><label>素材类别<select name="assetCategory">${options(categories,metadata.assetCategory||'待分类')}</select></label><label>图中颜色<input name="color" value="${esc(metadata.color)}"></label><label>拍摄角度<input name="viewAngle" value="${esc(metadata.viewAngle)}"></label><p data-error></p><footer><button data-close>取消</button><button data-save>保存分类</button></footer>`;document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.querySelector('[data-close]').onclick=()=>dlg.close();const product=bridge.context().product;dlg.querySelector('[data-save]').onclick=async()=>{const b=dlg.querySelector('[data-save]');b.disabled=true;try{const values=Object.fromEntries(['assetCategory','color','viewAngle'].map(f=>[f,dlg.querySelector(`[name="${f}"]`).value]));const job=await runAction({kind:'metadata',metadata:values},{instruction:'更新图片的素材类别、图中颜色和拍摄角度。',imageIds:rows.map(i=>+i.id),product});dlg.close();notice('图片分类已保存，链接使用位置保持不变。',job);}catch(e){dlg.querySelector('[data-error]').textContent=e.message;b.disabled=false;}};dlg.showModal();}
 function decorate(root,images,product){
  const library=root.querySelector('.asset-library');if(!library)return;
  const body=root.querySelector('[data-asset-library-body]');if(body)body.hidden=false;
  let toolbar=root.querySelector('.gallery-source-tools');if(!toolbar){toolbar=document.createElement('div');toolbar.className='gallery-source-tools';toolbar.innerHTML='<div class="source-intake"><div><strong>第一步 · 全部原图（大图库）</strong><p>所有原图统一保存在这里，再选择或拖入下方栏目。</p></div><button type="button" data-source-upload>上传图片到图库</button></div><div class="source-filters"><label>素材类别<select data-source-category><option value="">全部类别</option></select></label><label>图中颜色<select data-source-color><option value="">全部颜色</option></select></label><span data-source-count></span><button type="button" data-source-history>操作与撤销记录</button></div>';library.prepend(toolbar);toolbar.querySelector('[data-source-upload]').onclick=()=>openImport();toolbar.querySelector('[data-source-history]').onclick=()=>window.OzeroGalleryWorkspace.history();toolbar.ondragover=e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();toolbar.classList.add('drop-ready');}};toolbar.ondragleave=()=>toolbar.classList.remove('drop-ready');toolbar.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();toolbar.classList.remove('drop-ready');openImport([...e.dataTransfer.files]);}};}
  if(!toolbar.querySelector('[data-arrange-jump]')){const jump=document.createElement('button');jump.type='button';jump.dataset.arrangeJump='';jump.textContent='↓ 前往图片编排';jump.onclick=()=>document.querySelector('[data-link-image-panel]')?.scrollIntoView({behavior:'smooth',block:'start'});toolbar.querySelector('.source-filters').insertBefore(jump,toolbar.querySelector('[data-source-history]'));}
  toolbar.querySelector('.source-intake p').textContent=`共 ${images.length} 张原图 · 所有原图统一保留，下方栏目按需要使用。`;
  const category=toolbar.querySelector('[data-source-category]'),color=toolbar.querySelector('[data-source-color]');if(toolbar.dataset.product!==product){category.value='';color.value='';toolbar.dataset.product=product;}
  const previous=[category.value,color.value],cats=[...new Set(['白底图',...images.map(i=>i.metadata?.assetCategory||'待分类')])],colors=[...new Set(images.map(i=>i.metadata?.color||'未标颜色'))];category.innerHTML='<option value="">全部类别</option>'+options(cats,previous[0]);color.innerHTML='<option value="">全部颜色</option>'+options(colors,previous[1]);category.value=cats.includes(previous[0])?previous[0]:'';color.value=colors.includes(previous[1])?previous[1]:'';
  const filter=()=>{let shown=0,total=0;root.querySelectorAll('[data-asset-card]').forEach(card=>{const item=images.find(i=>i.id===card.dataset.assetId),m=item?.metadata||{},visible=(!category.value||(m.assetCategory||'待分类')===category.value)&&(!color.value||(m.color||'未标颜色')===color.value);card.hidden=!visible;total++;if(visible)shown++;});toolbar.querySelector('[data-source-count]').textContent=`显示 ${shown} / ${total} 张`;};category.onchange=color.onchange=()=>{root.querySelector('[data-clear-selection]')?.click();filter();};filter();
  root.querySelectorAll('[data-asset-card]').forEach(card=>{if(card.querySelector('[data-edit-asset-meta]'))return;const b=document.createElement('button');b.type='button';b.dataset.editAssetMeta=card.dataset.assetId;b.className='asset-metadata-edit';b.textContent='整理分类';b.onclick=e=>{e.stopPropagation();editMetadata(card.dataset.assetId);};card.querySelector('.asset-card-copy')?.append(b);});
  root.querySelectorAll('[data-asset-card]').forEach(card=>{if(card.querySelector('[data-place-asset]'))return;const b=document.createElement('button');b.type='button';b.className='asset-metadata-edit';b.dataset.placeAsset=card.dataset.assetId;b.textContent='加入链接…';b.onclick=e=>{e.stopPropagation();choosePlacement(card.dataset.assetId);};card.querySelector('.asset-card-copy')?.append(b);});
  const board=root.querySelector('[data-scope-board]');if(board&&!board.closest('details')){const details=document.createElement('details');details.className='gallery-advanced-relations';const summary=document.createElement('summary');summary.textContent='产品关系与共享范围（高级）';board.before(details);details.append(summary,board);}
 }
 function decorateBoard(panel){
  if(panel.dataset.redesigned)return;panel.dataset.redesigned='true';
  gallerySizeObserver?.disconnect();gallerySizeObserver=new ResizeObserver(entries=>entries.forEach(entry=>entry.target.ozeroUpdatePaging?.()));
  const rows=[...panel.querySelectorAll('[data-gallery-section]')],heading=panel.querySelector('.gallery-link-heading'),removeZone=panel.querySelector('.gallery-remove-zone');
  const head=document.createElement('header');head.className='usage-head';head.innerHTML='<span class="usage-step">第二步</span><h2>图片编排</h2><p>从大图库选择或拖入原图，放到下方对应栏目。移出后原图保留，操作可撤销。</p>';
  const nav=document.createElement('nav');nav.className='usage-nav';nav.setAttribute('aria-label','图片栏目快捷定位');
  const libraryButton=document.createElement('button');libraryButton.type='button';libraryButton.textContent='↑ 全部原图';libraryButton.onclick=()=>document.querySelector('ozero-business-section')?.shadowRoot?.querySelector('.asset-library')?.scrollIntoView({behavior:'smooth',block:'start'});nav.append(libraryButton);
  const shared=document.createElement('div');shared.className='usage-group';shared.dataset.group='shared';shared.innerHTML='<h3 class="usage-group-title">产品共用<small>不随销售链接切换</small></h3>';
  const linked=document.createElement('div');linked.className='usage-group';linked.dataset.group='link';
  if(heading){const text=heading.querySelector('div');text.innerHTML='<h3 class="usage-group-title">销售链接图片<small>只展示当前链接的使用位置</small></h3>';linked.append(heading);}
  const names={WHITE:'白底图',MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'颜色 / 规格图',DTL:'详情图',LONG:'长图'};
  const hints={WHITE:'各颜色的产品白底原图',MAIN:'链接首图与候选图',SUB:'展示卖点与产品信息',SCN:'使用场景与搭配',SKU:'对应销售颜色与规格',DTL:'保留手机预览与详情顺序',LONG:'竖版展示图片'};
  rows.forEach(row=>{
   const type=row.dataset.gallerySection,count=row.querySelectorAll('.gallery-thumb').length,label=row.querySelector('.shared-gallery-label'),title=document.createElement('div'),actions=document.createElement('div');title.className='block-title';title.innerHTML=`<strong>${names[type]||type}</strong><span class="block-count">${count} 张</span><small>${hints[type]||''}</small>`;actions.className='block-actions';
   row.querySelectorAll('.gallery-uploader').forEach(action=>{const isPicker=action.classList.contains('library-source');action.textContent=isPicker?'＋ 从图库选择':'导入新图';action.setAttribute('role','button');action.setAttribute('aria-label',`${names[type]} · ${isPicker?'从图库选择':'导入新图'}`);actions.append(action);});
   label.replaceChildren(title,actions);row.classList.toggle('is-empty',!count);row.setAttribute('aria-label',names[type]+'栏目');
   const strip=row.querySelector('.gallery-strip');if(strip){strip.tabIndex=0;strip.setAttribute('aria-label',names[type]+'图片，左右滚动查看');const paging=document.createElement('span');paging.className='strip-paging';for(const [text,direction] of [['←',-1],['→',1]]){const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',(direction<0?'向左':'向右')+'查看'+names[type]);b.onclick=()=>strip.scrollBy({left:direction*Math.max(200,strip.clientWidth*.8),behavior:'smooth'});paging.append(b);}const update=()=>{paging.hidden=strip.scrollWidth<=strip.clientWidth+2;paging.children[0].disabled=strip.scrollLeft<=1;paging.children[1].disabled=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-2;};strip.addEventListener('scroll',update,{passive:true});strip.ozeroUpdatePaging=update;gallerySizeObserver.observe(strip);requestAnimationFrame(update);actions.append(paging);}
   const b=document.createElement('button');b.type='button';b.dataset.usageNav=type;b.innerHTML=`${names[type]} <b>${count}</b>`;b.onclick=()=>{row.scrollIntoView({behavior:'smooth',block:'start'});nav.querySelectorAll('[aria-current]').forEach(x=>x.removeAttribute('aria-current'));b.setAttribute('aria-current','location');};nav.append(b);
   (type==='WHITE'?shared:linked).append(row);
  });
  const noLink=panel.querySelector('.gallery-no-link');if(noLink)linked.append(noLink);
  panel.replaceChildren(head,nav,shared,linked);if(removeZone)panel.append(removeZone);
  galleryScrollCleanup?.();const scroller=document.querySelector('#listingPane .workspace-pane-scroll');let frame=0;const syncActive=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!panel.isConnected)return;const edge=nav.getBoundingClientRect().bottom+80;let current=rows[0];for(const row of rows)if(row.getBoundingClientRect().top<=edge)current=row;nav.querySelectorAll('[data-usage-nav]').forEach(b=>{if(b.dataset.usageNav===current?.dataset.gallerySection)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current');});});};scroller?.addEventListener('scroll',syncActive,{passive:true});galleryScrollCleanup=()=>{cancelAnimationFrame(frame);scroller?.removeEventListener('scroll',syncActive);};syncActive();

  panel.addEventListener('dragover',e=>{const row=e.target.closest('[data-gallery-section]');panel.querySelectorAll('.is-drop-target').forEach(x=>{if(x!==row)x.classList.remove('is-drop-target');});if(row&&[...e.dataTransfer.types].some(t=>['Files','application/x-ozero-library','application/x-ozero-usage'].includes(t)))row.classList.add('is-drop-target');},true);
  const clear=()=>panel.querySelectorAll('.is-drop-target').forEach(x=>x.classList.remove('is-drop-target'));panel.addEventListener('drop',clear,true);panel.addEventListener('dragend',clear,true);panel.addEventListener('dragleave',e=>{if(!panel.contains(e.relatedTarget))clear();});
 }
 async function history(){
  const product=bridge.context().product,dialog=document.createElement('dialog');dialog.className='gallery-history-dialog';dialog.innerHTML='<header><h2>图片操作记录</h2><button data-close>关闭</button></header><div data-history>正在读取…</div>';document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.showModal();
  try{
   const {jobs}=await api('/jobs?product='+encodeURIComponent(product));let pending;try{pending=JSON.parse(sessionStorage.getItem('ozero-gallery-pending')||'null');}catch{}
   if(pending?.context.product===product){try{const j=(await api('/jobs/'+pending.id)).job;if(!jobs.some(x=>x.id===j.id))jobs.push(j);if(['applied','answered','undone','failed'].includes(j.status)){if(j.status==='applied')await bridge.commit(j.id,'apply');sessionStorage.removeItem('ozero-gallery-pending');}}catch(e){if(e.status===404)sessionStorage.removeItem('ozero-gallery-pending');else throw e;}}
   const list=dialog.querySelector('[data-history]');list.replaceChildren();
   for(const j of jobs.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt))){const row=document.createElement('article'),title=document.createElement('strong'),status=document.createElement('p');title.textContent=j.instruction||'图片操作';status.textContent=({applied:'已保存',undone:'已撤销',ready:'尚未应用',answered:'只读回复',planning:'处理中',failed:'未执行'})[j.status];row.append(title,status);
    if(['applied','ready'].includes(j.status)){const b=document.createElement('button'),action=j.status==='ready'?'apply':'undo';b.textContent=action==='apply'?'应用这次修改':'撤销这次操作';b.dataset[action==='apply'?'applyJob':'undoJob']=j.id;b.onclick=async()=>{b.disabled=true;try{const result=await bridge.commit(j.id,action);if(pending?.id===j.id)sessionStorage.removeItem('ozero-gallery-pending');b.textContent=action==='undo'?'已撤销':'已保存';notice(action==='undo'?'已撤销，页面已更新':'已保存，页面已更新',result);}catch(e){b.disabled=false;notice(e.message);}};row.append(b);}list.append(row);}
   if(!jobs.length)list.textContent='暂无操作记录';
  }catch(e){dialog.querySelector('[data-history]').textContent=e.message;}
 }

 async function classifyWhite(keys,category='白底图',product=bridge.context().product){
  try{if(bridge.context().product!==product)throw Error('当前产品已变化，请重新选择');const ids=bridge.rows(keys).map(i=>+i.id);if(!ids.length)throw Error('没有可归类的图片');const job=await runAction({kind:'metadata',metadata:{assetCategory:category}},{instruction:category==='白底图'?'将图片加入白底图栏，原图继续保留在大图库。':'将图片移出白底图栏，原图与链接用途保留。',imageIds:ids,product});notice(category==='白底图'?'已加入白底图栏，图库原图保留。':'已移出白底图栏，图库原图保留。',job);}catch(e){notice(e.message);}
 }
 window.OzeroGalleryWorkspace={decorateBoard,classifyWhite,openImport,decorate,removeUsage,addRemoveButton,editMetadata,history,runAction,assign,reorder,openCompanyLibrary};
 const initial=()=>{if(bridge.context()?.product)bridge.refresh();};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initial,{once:true});else initial();
})();
