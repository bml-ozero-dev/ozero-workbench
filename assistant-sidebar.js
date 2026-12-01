(()=>{
 'use strict';
 const bridge=window.OzeroAssistantBridge;if(!bridge)return;
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons={chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3H3V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/></svg>',close:'<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>'};
 const toggle=document.createElement('button');toggle.id='assistantToggle';toggle.type='button';toggle.setAttribute('aria-controls','albumAssistant');toggle.innerHTML=icons.chat+'图册助手';document.body.append(toggle);
 const panel=document.createElement('aside');panel.id='albumAssistant';panel.className='assistant-sidebar';panel.hidden=true;panel.setAttribute('aria-label','图册助手');
 panel.innerHTML=`<header><div><strong>图册助手</strong><small>上传 · 归类 · 修改 · 撤销</small></div><button class="as-icon" data-close aria-label="收起助手">${icons.close}</button></header><div class="as-context"><b data-context-title></b><p data-context-info></p><div class="as-selection" data-selection></div><label class="as-target">当前链接<select data-target aria-label="助手当前链接"></select></label></div><div class="as-messages" data-messages aria-live="polite"></div><div class="as-error" data-error hidden role="alert"></div><form class="as-composer"><div class="as-files" data-files></div><label for="assistantInstruction" class="as-visually-hidden">告诉助手需要做什么</label><textarea id="assistantInstruction" maxlength="6000" placeholder="例如：把选中的图片归为场景图，备注改为户外使用。"></textarea><input data-file-input class="as-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple tabindex="-1"><div class="as-composer-footer"><button type="button" class="as-file-button" data-add>添加图片</button><button type="submit" class="as-send" data-send>发送并执行</button></div><p class="as-hint">仅操作当前产品；保存后立即显示，可从记录撤销。</p></form>`;
 document.body.append(panel);
 const q=s=>panel.querySelector(s),composer=q('form'),input=q('textarea'),messages=q('[data-messages]');
 let context=null,contextKey='',jobs=[],files=[],filesProduct='',busy=false,polling=new Set(),pendingRequest=null,lastProduct='',drafts=new Map(),targetTouched=false;
 const labels={planning:'正在理解要求…',ready:'修改已准备，尚未保存',applied:'已保存 · 可撤销',undone:'已撤销',answered:'回复',failed:'未执行'};
 const roleLabels={MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'规格图',DTL:'详情图',LONG:'长图'};
 const error=message=>{q('[data-error]').hidden=!message;q('[data-error]').textContent=message||'';};
 const setBusy=value=>{busy=value;q('[data-send]').disabled=value;q('[data-add]').disabled=value;input.disabled=value;q('[data-send]').textContent=value?'正在处理…':'发送并执行';};
 async function api(url,body){const response=await fetch('/api/assistant'+url,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const payload=await response.json();if(!response.ok)throw Object.assign(Error(payload.error||'请求失败'),{status:response.status});return payload;}
 function refreshContext(){
  if(!bridge.ready())return;
  const next=bridge.context();
  if(next.product!==lastProduct){if(lastProduct)drafts.set(lastProduct,input.value);input.value=drafts.get(next.product)||'';lastProduct=next.product;targetTouched=false;contextKey='';if(!panel.hidden)void loadHistory(next.product);}
  const key=JSON.stringify([next.product,next.name,next.selected.map(x=>x.key),next.imageCount,next.listings,next.listingId]);context=next;
  if(key===contextKey)return;contextKey=key;
  q('[data-context-title]').textContent=`${next.product} · ${next.name}`;
  q('[data-context-info]').textContent=next.selected.length?`已选 ${next.selected.length} 张图片 · 仅修改这些图片`:`当前产品共 ${next.imageCount} 张图片 · 可在图库勾选范围`;
  q('[data-selection]').innerHTML=next.selected.slice(0,8).map(i=>`<img src="${esc(i.url)}" alt="${esc(i.name)}">`).join('');
  const select=q('[data-target]'),previous=select.value;select.innerHTML='<option value="">只放产品图库</option>'+next.listings.map(l=>`<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');select.value=targetTouched&&next.listings.some(l=>l.id===previous)?previous:next.listingId;
 }
 function displayValue(value){if(!value?.present)return '未填写';const v=value.value;if(typeof v==='object')return v?.filename?`图片：${v.filename}`:Array.isArray(v)?v.join('、'):'归属资料';return roleLabels[v]||String(v).slice(0,160)||'留空';}
 function renderJobs(){
  const bottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<100;
  if(!jobs.length){messages.innerHTML='<div class="as-intro"><strong>直接告诉我需要改什么</strong>你可以上传新图，也可以先在图库选图，再让我归类、改备注或放到当前链接。<div class="as-suggestions"><button class="as-suggestion" data-suggestion="把选中的图片归为场景图">选中图片 → 归为场景图</button><button class="as-suggestion" data-suggestion="把选中的图片放到当前链接的主图位置">选中图片 → 放到当前链接</button><button class="as-suggestion" data-suggestion="当前产品有哪些资料还需要补充？先告诉我，不要修改。">看看还缺哪些产品资料</button></div></div>';return;}
  messages.innerHTML=jobs.map(job=>`<article class="as-job" data-job="${esc(job.id)}"><div class="as-question">${esc(job.instruction||'将图片上传到当前产品图库')}</div>${job.uploads?.length?`<div class="as-job-files">${job.uploads.map(f=>`<a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.originalName)}" title="${esc(f.originalName)}"></a>`).join('')}</div>`:''}<span class="as-status" data-status="${esc(job.status)}">${labels[job.status]||job.status}</span><div class="as-answer">${esc(job.error||job.reply||'正在结合当前产品和选图理解你的要求。')}</div>${job.changes?.length?`<details class="as-diff"><summary>查看 ${job.changes.length} 项变更</summary>${job.changes.map(c=>`<p><b>${esc(c.field)}</b>：${esc(displayValue(c.before))} → ${esc(displayValue(c.after))}</p>`).join('')}</details>`:''}${job.status==='applied'?'<button type="button" class="as-action" data-undo>撤销这次修改</button>':''}${job.status==='ready'?'<button type="button" class="as-action" data-apply>应用这些修改</button>':''}</article>`).join('');
  if(bottom)messages.scrollTop=messages.scrollHeight;
 }
 function upsert(job){if(job.product!==context?.product)return;const index=jobs.findIndex(j=>j.id===job.id);if(index>=0)jobs[index]=job;else jobs.push(job);renderJobs();}
 async function loadHistory(product){try{const result=await api('/jobs?product='+encodeURIComponent(product));if(bridge.context().product!==product)return;jobs=result.jobs;renderJobs();for(const job of jobs)if(job.status==='planning')void poll(job.id,false);}catch(e){error(e.message);}}
 async function commit(job,action){setBusy(true);error('');try{const result=await bridge.commit(job.id,action);upsert(result);contextKey='';refreshContext();}catch(e){error(e.message);}finally{setBusy(false);}}
 async function poll(id,autoApply){
  if(polling.has(id))return;polling.add(id);
  try{for(let attempt=0;attempt<180;attempt++){
   const {job}=await api('/jobs/'+id);upsert(job);
   if(job.status!=='planning'){if(job.status==='ready'&&autoApply)await commit(job,'apply');return;}
   await new Promise(r=>setTimeout(r,1000));
  }error('任务仍在处理中，稍后可重新打开助手查看记录。');}catch(e){error('暂时无法读取进度，任务不会重复发送。重新打开助手可继续查看。');}finally{polling.delete(id);}
 }
 function renderFiles(){q('[data-files]').innerHTML=files.map((f,i)=>`<div class="as-file"><img src="${esc(f.preview)}" alt="${esc(f.file.name)}"><span title="${esc(f.file.name)}">${esc(f.file.name)}</span><button type="button" data-remove="${i}" aria-label="移除 ${esc(f.file.name)}">×</button></div>`).join('');}
 async function addFiles(list){
  if(busy)return;refreshContext();if(!context)return error('请先等待产品资料加载');if(files.length&&filesProduct!==context.product)return error('已有附件属于其他货号，请切回原货号发送或先移除附件。');
  error('');filesProduct=context.product;
  for(const file of list){if(files.length>=12){error('一次最多添加 12 张图片');break;}if(!/^image\/(jpeg|png|webp|gif)$/.test(file.type)){error('请选择常用图片文件；压缩包请先解压后添加图片。');continue;}if(file.size>25*1024*1024){error('单张图片不能超过 25 兆字节');continue;}
   const preview=URL.createObjectURL(file);let dimensions={width:0,height:0};try{const img=new Image();img.src=preview;await img.decode();dimensions={width:img.naturalWidth,height:img.naturalHeight};}catch{URL.revokeObjectURL(preview);error('图片无法读取，已跳过');continue;}files.push({file,preview,...dimensions});
  }renderFiles();
 }
 async function send(event){
  event?.preventDefault();if(busy)return;refreshContext();if(!context)return error('请先选择产品');if(files.length&&filesProduct!==context.product)return error(`附件属于 ${filesProduct}，请切回该货号后发送。`);
  const instruction=input.value.trim();if(!instruction&&!files.length)return;const pinned={...context,listingId:q('[data-target]').value};setBusy(true);error('');
  try{
   if(pendingRequest){await recoverPending();return;}
   for(const file of files){if(!file.stored)file.stored=await bridge.upload(file.file);}
   const revision=await bridge.flush();
   const request={id:crypto.randomUUID(),revision,instruction,context:{selectionVersion:1,product:pinned.product,imageIds:pinned.imageIds,selectedAssetKeys:pinned.selectedAssetKeys,listingId:pinned.listingId,batch:pinned.batch,channel:pinned.channel,user:pinned.user},uploads:files.map(f=>({id:f.stored.id,url:f.stored.url,originalName:f.file.name,width:f.width,height:f.height}))};
   pendingRequest=request;sessionStorage.setItem('ozero-assistant-pending',JSON.stringify(request));
   const {job}=await api('/jobs',request);pendingRequest=null;sessionStorage.removeItem('ozero-assistant-pending');
   input.value='';drafts.delete(pinned.product);files.forEach(f=>URL.revokeObjectURL(f.preview));files=[];renderFiles();upsert(job);await poll(job.id,true);
  }catch(e){if(e.status&&e.status<500){pendingRequest=null;sessionStorage.removeItem('ozero-assistant-pending');}error(e.message||'请求未完成。附件仍保留，可重试。');}finally{setBusy(false);}
 }
 async function recoverPending(){
  const pending=pendingRequest||JSON.parse(sessionStorage.getItem('ozero-assistant-pending')||'null');if(!pending)return;
  pendingRequest=pending;
  const known=await api('/jobs/'+pending.id).catch(e=>{if(e.status===404)return null;throw e;});
  if(known){pendingRequest=null;sessionStorage.removeItem('ozero-assistant-pending');await loadHistory(context.product);void poll(known.job.id,false);return;}
  if(context?.product!==pending.context.product){error(`有一条 ${pending.context.product} 的未完成请求，请切回该货号后重新打开助手恢复。`);return;}
  if(files.length&&filesProduct!==pending.context.product){error(`现有附件属于 ${filesProduct}，请先发送或移除这些附件，再重新打开助手恢复 ${pending.context.product} 的请求。`);return;}
  if(input.value&&input.value!==pending.instruction)drafts.set(context.product,input.value);
  input.value=pending.instruction||'';filesProduct=context.product;
  for(const upload of pending.uploads||[])if(!files.some(f=>f.stored?.id===upload.id))files.push({file:{name:upload.originalName},stored:{id:upload.id,url:upload.url||''},preview:upload.url||'',width:upload.width,height:upload.height});
  renderFiles();pendingRequest=null;sessionStorage.removeItem('ozero-assistant-pending');
  error('上次请求没有创建，已恢复文字和已上传附件。请核对选图范围，再点击发送。');
 }
 async function open(){panel.hidden=false;toggle.hidden=true;toggle.setAttribute('aria-expanded','true');document.body.classList.add('assistant-open');refreshContext();if(context)await loadHistory(context.product);input.focus();try{await recoverPending();}catch{error('暂时无法核对上次请求，内容已保留，请稍后重新打开助手。');} }
 function close(){panel.hidden=true;toggle.hidden=false;toggle.setAttribute('aria-expanded','false');document.body.classList.remove('assistant-open');toggle.focus();}
 toggle.onclick=open;q('[data-close]').onclick=close;q('[data-add]').onclick=()=>q('[data-file-input]').click();q('[data-file-input]').onchange=e=>{void addFiles([...e.target.files]);e.target.value='';};q('[data-target]').onchange=()=>targetTouched=true;composer.onsubmit=send;
 q('[data-files]').onclick=e=>{const button=e.target.closest('[data-remove]');if(!button||busy)return;const i=Number(button.dataset.remove);URL.revokeObjectURL(files[i].preview);files.splice(i,1);renderFiles();};
 messages.onclick=e=>{const suggestion=e.target.closest('[data-suggestion]');if(suggestion){input.value=suggestion.dataset.suggestion;input.focus();return;}const button=e.target.closest('[data-apply],[data-undo]');if(!button||busy)return;const job=jobs.find(j=>j.id===button.closest('[data-job]').dataset.job);if(job)void commit(job,button.hasAttribute('data-undo')?'undo':'apply');};
 input.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void send();}};
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});
 panel.ondragover=e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();panel.classList.add('as-drop');}};panel.ondragleave=e=>{if(!panel.contains(e.relatedTarget))panel.classList.remove('as-drop');};panel.ondrop=e=>{e.preventDefault();panel.classList.remove('as-drop');void addFiles([...e.dataTransfer.files]);};
 setInterval(()=>{if(!panel.hidden)refreshContext();},800);
})();
