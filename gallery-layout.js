/* gallery-layout.js — 图片工作区布局层（配套 gallery-layout.css）
 * 加载顺序：必须放在 /gallery-workspace.js 之后。
 * 作用：
 *   1. 宽屏（图片区宽度 ≥ 900px）把「大图库」放在左侧固定栏、「图片编排」放在右侧，拖放距离从几千像素降到一屏内；
 *      窄屏退回上下排列，大图库限制高度、内部滚动。
 *   2. 编排区顶部吸顶条：标题 + 当前销售链接选择（原 select 节点移入，原 onchange 不变）+ 栏目标签 + 图册助手入口。
 *      栏目标签同时是投放目标：把大图库原图拖到「副图」标签即可放入。
 *   3. 在大图库选中原图后，每个栏目出现「放入已选 N 张」，一键放入，不必拖。
 *   4. 大图库卡片压缩：用途改为一行「本链接 副1 · 详情1 · 另 1 条链接」，状态改称「未进链接 / 已进链接」，
 *      白底图加角标；整理分类 / 加入链接 按钮缩短。
 *   5. 修复：拖本地文件到链接栏目（主图、副图…）时栏目高亮但放下无效，现在转交该栏目原有的「导入新图」处理。
 * 边界：只调用 OzeroGalleryWorkspace.assign / classifyWhite / openImport 与 OzeroGalleryBridge 的只读方法；
 *       不改数据结构，不创建 SKU，不自动分配链接，不删除素材。
 */
(()=>{
 'use strict';
 const ws=window.OzeroGalleryWorkspace,bridge=window.OzeroGalleryBridge;
 if(!ws||!bridge||ws.__gwLayout)return;
 ws.__gwLayout=true;
 
 const CONFIG={
  sideMin:820,          // 图片区宽度 ≥ 此值：左右两栏
  arrangeNarrow:720,    // 编排列宽度 < 此值：详情手机预览改为上下排列
  compact:560,          // 图片区宽度 < 此值：手机布局
  routeTopbarUpload:true// 在「图片工作区」点顶部「+ 上传图片」时，打开大图库上传（先收纳原图），而非直接放入链接的旧抽屉
 };
 const LIB_MIME='application/x-ozero-library';
 const ROLE={WHITE:'白底图',MAIN:'主图',SUB:'副图',SCN:'场景图',SKU:'颜色 / 规格图',DTL:'详情图',LONG:'长图'};
 const SHORT={MAIN:'主',SUB:'副',SCN:'场景',SKU:'规格',DTL:'详情',LONG:'长图'},ORDER=['MAIN','SUB','SCN','SKU','DTL','LONG'];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const host=()=>document.getElementById('businessSectionModule');
 const pane=()=>document.getElementById('listingPane');
 const scroller=()=>pane()?.querySelector('.workspace-pane-scroll');
 const isImages=()=>host()?.getAttribute('workspace-view')==='images'&&!!pane()&&!pane().hidden;
 const currentLink=()=>{const s=document.querySelector('#listingPane [data-current-image-link]');return s&&!s.disabled?s.value:'';};
 const selectedKeys=()=>[...(host()?.shadowRoot?.querySelectorAll('[data-asset-card][aria-selected="true"]')||[])].map(n=>n.dataset.assetId).filter(Boolean);
 const hasLib=e=>[...(e.dataTransfer?.types||[])].includes(LIB_MIME);
 const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
 
 /* ---------- 大图库（Shadow DOM 内）样式：注入到组件 shadowRoot ---------- */
 const SHADOW_CSS=`
 :host([workspace-view="images"][gw-layout]) .listing-galleries{padding:0}
 :host([workspace-view="images"][gw-layout]) .asset-library{display:flex;flex-direction:column;max-height:var(--gw-lib-h,none);margin:0;overflow:hidden}
 :host([workspace-view="images"][gw-layout]) .asset-library>.gallery-source-tools{order:1;flex:none;padding:14px 16px 10px}
 :host([workspace-view="images"][gw-layout]) .asset-library-head{display:none}
 :host([workspace-view="images"][gw-layout]) .asset-toolbar{order:2;flex:none;padding:8px 16px;gap:8px 10px;background:#faf7f0}
 :host([workspace-view="images"][gw-layout]) .asset-library-body{order:3;flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0;scrollbar-width:thin}
 :host([workspace-view="images"][gw-layout]) .gallery-advanced-relations{order:4;flex:none;max-height:38%;overflow:auto;margin:0;padding:0 16px;border-top:1px solid #e3dccf;background:#fbf9f4}
 :host([workspace-view="images"][gw-layout]) .asset-guide{display:none}
 :host([workspace-view="images"][gw-layout]) .asset-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;padding:12px}
 :host([workspace-view="images"][gw-layout="side"]) .asset-grid{grid-template-columns:repeat(auto-fill,minmax(118px,1fr))}
 :host([workspace-view="images"][gw-compact]) .asset-grid{grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;padding:10px}
 :host([workspace-view="images"][gw-layout]) .source-intake{margin-bottom:10px;gap:8px 10px;flex-wrap:wrap;align-items:flex-start}
 :host([workspace-view="images"][gw-layout]) .source-intake>div:first-child{flex:1 1 170px;min-width:0}
 :host([workspace-view="images"][gw-layout]) .source-intake strong{font-size:18px}
 :host([workspace-view="images"][gw-layout]) .source-intake p{font-size:12px;margin:2px 0 0;line-height:1.5}
 :host([workspace-view="images"][gw-layout]) .gw-intake-actions{display:flex;gap:6px;flex:none}
 :host([workspace-view="images"][gw-layout]) .gw-intake-actions button{white-space:nowrap}
 :host([workspace-view="images"][gw-layout]) .gw-intake-actions [data-source-history]{margin:0;background:transparent}
 :host([workspace-view="images"][gw-layout]) .source-filters{gap:6px 8px;font-size:12px}
 :host([workspace-view="images"][gw-layout]) .source-filters label{gap:5px}
 :host([workspace-view="images"][gw-layout]) .gallery-source-tools button,:host([workspace-view="images"][gw-layout]) .gallery-source-tools select{padding:6px 9px;font-size:12px}
 :host([workspace-view="images"][gw-layout]) [data-source-count]{color:#7a7468}
 :host([workspace-view="images"][gw-layout="side"]) [data-arrange-jump]{display:none}
 :host([workspace-view="images"][gw-layout]) .asset-filters{flex-wrap:wrap;gap:4px}
 :host([workspace-view="images"][gw-layout]) .asset-filter{font-size:12px;padding:5px 9px}
 :host([workspace-view="images"][gw-layout]) .asset-tools{gap:6px;flex-wrap:wrap}
 :host([workspace-view="images"][gw-layout]) .selection-summary,:host([workspace-view="images"][gw-layout]) .quiet-action{font-size:12px}
 :host([workspace-view="images"][gw-layout]) .asset-library:not(.is-selection-mode) .selection-summary,:host([workspace-view="images"][gw-layout]) .asset-library:not(.is-selection-mode) [data-clear-selection]{display:none}
 :host([workspace-view="images"][gw-layout]) .asset-card{padding:3px;border-radius:8px}
 :host([workspace-view="images"][gw-layout]) .asset-card-copy{margin-top:3px;padding:6px 6px 7px}
 :host([workspace-view="images"][gw-layout]) .asset-card-copy b{font-size:12px}
 :host([workspace-view="images"][gw-layout]) .asset-card-heading{gap:4px}
 :host([workspace-view="images"][gw-single-product]) .asset-product-code{display:none}
 :host([workspace-view="images"][gw-layout]) .asset-metadata{font-size:11px;margin:2px 0 0;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 :host([workspace-view="images"][gw-layout]) .asset-card.gw-usage-ready .asset-usage{display:none}
 :host([workspace-view="images"][gw-layout]) .gw-usage{margin-top:3px;font-size:11px;line-height:1.5;color:#8a7d6c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 :host([workspace-view="images"][gw-layout]) .gw-usage.is-current{color:#46603d;font-weight:600}
 :host([workspace-view="images"][gw-layout]) .asset-metadata-edit{font-size:11px;padding:3px 8px;margin:6px 4px 0 0}
 :host([workspace-view="images"][gw-layout]) .asset-select-marker{width:24px;height:24px;left:5px;top:5px;font-size:12px}
 :host([workspace-view="images"][gw-layout]) .asset-state{right:5px;top:5px;font-size:10px;padding:3px 6px}
 :host([workspace-view="images"][gw-layout]) .asset-metric{margin-top:5px;padding-top:5px;font-size:10px}
 :host([workspace-view="images"][gw-layout]) .asset-card.gw-is-white .asset-card-visual::after{content:'白底图';position:absolute;left:5px;bottom:5px;z-index:2;font-size:10px;line-height:1;padding:4px 6px;border-radius:4px;background:#e7eced;color:#44565c;border:1px solid #c6d1d4}
 `;
 function ensureShadowStyle(){
  const sr=host()?.shadowRoot;if(!sr||sr.getElementById('gw-layout-shadow'))return;
  const style=document.createElement('style');style.id='gw-layout-shadow';style.textContent=SHADOW_CSS;sr.append(style);
 }
 
 /* ---------- 布局模式 ---------- */
 function updateLayout(){
  const p=pane(),sc=scroller(),h=host();if(!p||!sc||!h)return;
  const on=isImages();document.body.classList.toggle('gw-images',on);
  if(!on){delete p.dataset.gwLayout;h.removeAttribute('gw-layout');h.removeAttribute('gw-compact');return;}
  const w=sc.clientWidth;if(!w)return;
  const mode=w>=CONFIG.sideMin?'side':'stack',libW=mode==='side'?Math.round(Math.min(460,Math.max(300,w*.34))):w,arrange=mode==='side'?w-libW-18:w;
  const modeChanged=p.dataset.gwLayout!==mode;
  if(modeChanged)p.dataset.gwLayout=mode;
  if(h.getAttribute('gw-layout')!==mode)h.setAttribute('gw-layout',mode);
  p.style.setProperty('--gw-lib-w',libW+'px');
  p.toggleAttribute('data-gw-arrange-narrow',arrange<CONFIG.arrangeNarrow);
  p.toggleAttribute('data-gw-compact',w<CONFIG.compact);h.toggleAttribute('gw-compact',w<CONFIG.compact);
  if(mode==='side'){const col=sc.querySelector(':scope>.workspace-image-extra:not(#manualSourceGallery)')?.getBoundingClientRect();if(col?.width){p.style.setProperty('--gw-arrange-cx',Math.round(col.left+col.width/2)+'px');p.style.setProperty('--gw-arrange-w',Math.round(col.width)+'px');}}
  ensureShadowStyle();sizeLibrary();
  if(modeChanged)sc.dispatchEvent(new Event('scroll'));
 }
 function sizeLibrary(){
  const p=pane(),sc=scroller(),h=host(),box=document.getElementById('manualBusinessUpgrade'),lib=h?.shadowRoot?.querySelector('.asset-library');
  if(!p?.dataset.gwLayout||!sc||!box||!lib)return;
  const H=sc.clientHeight;let v;
  if(p.dataset.gwLayout==='side'){const off=lib.getBoundingClientRect().top-box.getBoundingClientRect().top;v=H-Math.max(0,off)-16;}
  else v=Math.min(Math.max(Math.round(H*.7),340),720);
  h.style.setProperty('--gw-lib-h',Math.max(300,Math.round(v))+'px');
 }
 
 /* ---------- 放入：只调用现有动作 ---------- */
 function flash(message){
  let box=document.querySelector('#galleryActionNotice');
  if(!box){box=document.createElement('div');box.id='galleryActionNotice';box.className='gallery-action-notice';box.setAttribute('role','status');document.body.append(box);}
  box.replaceChildren();const label=document.createElement('span');label.textContent=message;const close=document.createElement('button');close.type='button';close.textContent='收起';close.onclick=()=>box.remove();box.append(label,close);
 }
 async function place(type,keys){
  // 并发与失败提示由 gallery-workspace.js 的 runAction 统一处理（正在处理时会提示，不会重复执行）
  keys=[...new Set(keys||[])];if(!keys.length)return;
  const ctx=bridge.context();
  if(type==='WHITE'){
   const fresh=keys.filter(k=>bridge.metadata(k)?.assetCategory!=='白底图');
   if(!fresh.length)return flash('所选原图已在白底图栏');
   return ws.classifyWhite(fresh,'白底图',ctx.product);
  }
  const link=currentLink();if(!link)return flash('还没有销售链接，请先在「链接与成本」建立链接');
  return ws.assign(keys,type,link);
 }
 
 /* ---------- 编排区增强 ---------- */
 function bindNavDrop(btn,type){
  btn.title=`把大图库原图拖到这里，放入${ROLE[type]||type}`;
  btn.addEventListener('dragover',e=>{if(!hasLib(e)||(type!=='WHITE'&&!currentLink()))return;e.preventDefault();e.dataTransfer.dropEffect='copy';btn.classList.add('gw-drop-ready');});
  btn.addEventListener('dragleave',()=>btn.classList.remove('gw-drop-ready'));
  btn.addEventListener('drop',e=>{
   btn.classList.remove('gw-drop-ready');const raw=e.dataTransfer?.getData(LIB_MIME);if(!raw)return;
   e.preventDefault();e.stopPropagation();let data;try{data=JSON.parse(raw);}catch{return;}
   if(data.spu&&data.spu!==bridge.context().product)return flash('这张原图属于其他货号，请在所属产品中编排');
   void place(type,data.assetIds||[]);
  });
 }
 function bindRowFileDrop(row){
  // 原「导入新图」卡片的 ondragover 判断 dataTransfer.files.length，浏览器在拖动过程中该值为 0，导致放不下；
  // 且整个栏目会因 decorateBoard 的捕获监听而高亮。这里在栏目层接受文件，并转交原导入处理函数。
  const up=row.querySelector('.block-actions .gallery-uploader:not(.library-source)');
  if(!up||typeof up.ondrop!=='function'||row.dataset.gwFileDrop)return;row.dataset.gwFileDrop='true';
  row.addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();e.dataTransfer.dropEffect='copy';});
  row.addEventListener('drop',e=>{
   if(e.defaultPrevented||!e.dataTransfer?.files?.length)return;
   e.preventDefault();up.ondrop({dataTransfer:e.dataTransfer,target:up,currentTarget:up,preventDefault(){},stopPropagation(){}});
  });
 }
 function enhanceBoard(panel){
  if(!panel||panel.dataset.gwEnhanced)return;panel.dataset.gwEnhanced='true';
  const product=bridge.context().product;
  const head=panel.querySelector('.usage-head'),nav=panel.querySelector('.usage-nav');
  const shared=panel.querySelector('.usage-group[data-group="shared"]'),linked=panel.querySelector('.usage-group[data-group="link"]');
  const label=panel.querySelector('.gallery-link-heading label'),select=label?.querySelector('select');
  const linkId=select&&!select.disabled?select.value:'',linkName=linkId?(select.selectedOptions[0]?.textContent||'').trim():'';// 此时面板尚未插入页面，只能读面板内的选择框
 
  const bar=document.createElement('div');bar.className='gw-arrange-bar';
  bar.innerHTML='<div class="gw-bar-top"><div class="gw-bar-title"><strong>图片编排</strong><span data-gw-hint></span></div><div class="gw-bar-link"></div><button type="button" class="gw-bar-assistant" aria-controls="albumAssistant">图册助手</button></div>';
  const slot=bar.querySelector('.gw-bar-link');
  if(label&&linkName){label.classList.add('gw-link-picker');slot.append(label);}
  else slot.innerHTML='<span class="gw-no-link">还没有销售链接 · 目前只能整理白底图</span>';
  const ctx=bridge.context();
  if(ctx.batches.length){
   const batchLabel=document.createElement('label'),batch=document.createElement('select');
   batchLabel.className='gw-link-picker';batchLabel.append('批次');batch.setAttribute('aria-label','当前批次');
   batch.replaceChildren(...ctx.batches.map(value=>new Option(value,value)));batch.value=ctx.batch;
   batch.onchange=()=>bridge.selectBatch(batch.value);batchLabel.append(batch);slot.append(batchLabel);
  }
  bar.querySelector('.gw-bar-assistant').onclick=()=>document.getElementById('assistantToggle')?.click();
 
  if(nav){
   const back=nav.firstElementChild;if(back&&!back.dataset.usageNav)back.classList.add('gw-to-library');
   const white=nav.querySelector('[data-usage-nav="WHITE"]'),firstLink=nav.querySelector('[data-usage-nav]:not([data-usage-nav="WHITE"])');
   if(white){const s=document.createElement('span');s.className='gw-nav-sep';s.textContent='产品共用';white.before(s);}
   if(firstLink){const s=document.createElement('span');s.className='gw-nav-sep is-link';s.textContent='当前链接';firstLink.before(s);}
   nav.querySelectorAll('[data-usage-nav]').forEach(b=>bindNavDrop(b,b.dataset.usageNav));
   bar.append(nav);
  }
  if(head){head.hidden=true;head.before(bar);}else panel.prepend(bar);
 
  const st=shared?.querySelector('.usage-group-title');
  if(st)st.innerHTML=`产品共用<small>${esc(product)} 的白底原图，不随销售链接切换；图中颜色不等于销售规格</small>`;
  const lt=linked?.querySelector('.usage-group-title');
  if(lt)lt.innerHTML=linkName?`销售链接图片 · <span class="gw-link-name">${esc(linkName)}</span><small>以下栏目只属于这条链接；切换链接请用顶部选择</small>`:'销售链接图片<small>还没有销售链接</small>';
 
  panel.querySelectorAll('[data-gallery-section]').forEach(row=>{
   const type=row.dataset.gallerySection,actions=row.querySelector('.block-actions');
   if(actions&&!actions.querySelector('[data-gw-place]')&&(type==='WHITE'||linkId)){
    const b=document.createElement('button');b.type='button';b.className='gw-place';b.dataset.gwPlace=type;b.hidden=true;
    b.innerHTML=`${type==='WHITE'?'归入白底图':'放入已选'} <b>0</b> 张`;
    b.setAttribute('aria-label',`把大图库已选原图${type==='WHITE'?'归入白底图栏':'放入'+(ROLE[type]||type)}`);
    b.onclick=()=>void place(type,selectedKeys());actions.prepend(b);
   }
   actions?.querySelectorAll('.gallery-uploader:not(.library-source)').forEach(u=>u.classList.add('gw-import'));
   if(actions&&linkId&&type!=='WHITE'){
    const company=document.createElement('button');company.type='button';company.textContent='从公司图库选图';
    company.setAttribute('aria-label',`${ROLE[type]} · 从公司图库选图`);
    company.onclick=()=>ws.openCompanyLibrary(type,linkId);actions.append(company);
   }
   if(type==='WHITE'){
    const small=row.querySelector('.block-title small'),caps=[...row.querySelectorAll('.gallery-thumb-cap b')].map(b=>b.textContent.trim()).filter(t=>t&&t!=='白底图');
    if(small)small.textContent=`${row.querySelectorAll('.gallery-thumb').length} 张 · ${new Set(caps).size} 种图中颜色 · 原图仍在大图库`;
   }else bindRowFileDrop(row);
   row.querySelectorAll('.gallery-usage-remove').forEach(b=>{const t=b.textContent.trim();b.setAttribute('aria-label',t);b.title=`${t}（原图保留，可撤销）`;});
  });
 }
 
 /* ---------- 大图库增强（组件每次渲染后调用） ---------- */
 function enhanceLibrary(root,images,product){
  ensureShadowStyle();watchSelection();
  const h=host(),lib=root.querySelector('.asset-library');if(!lib)return;
  const tools=root.querySelector('.gallery-source-tools');
  if(tools){
   const strong=tools.querySelector('.source-intake strong');if(strong)strong.textContent='大图库';
   const p=tools.querySelector('.source-intake p'),white=images.filter(i=>i.metadata?.assetCategory==='白底图').length,scope=(root.querySelector('[data-scope-current]')?.textContent||'').trim();
   if(p)p.textContent=`${scope||product} · ${images.length} 张原图 · 白底 ${white} 张`;
   const up=tools.querySelector('[data-source-upload]');if(up)up.textContent='＋ 上传原图';
   const hist=tools.querySelector('[data-source-history]'),intake=tools.querySelector('.source-intake');
   if(hist){hist.textContent='操作记录';hist.title='查看并撤销图片操作';}
   if(intake&&up&&hist&&!intake.querySelector('.gw-intake-actions')){const box=document.createElement('div');box.className='gw-intake-actions';intake.append(box);box.append(hist,up);}
  }
  const relabel=(sel,txt)=>{const n=root.querySelector(sel);if(n?.firstChild?.nodeType===3)n.firstChild.textContent=txt;};
  relabel('[data-asset-filter="pending"]','未进链接 ');relabel('[data-asset-filter="used"]','已进链接 ');
  const clear=root.querySelector('[data-clear-selection]');if(clear){clear.textContent='取消选择';clear.title='也可按 Esc';}
 
  h?.toggleAttribute('gw-single-product',new Set(images.map(i=>i.productScope)).size<=1);
  refreshUsageLines();
  requestAnimationFrame(()=>{updateLayout();syncPlace();});
 }
 
 /* 用途一行：以当前编排链接为准（面板重建后会再刷新一次） */
 function refreshUsageLines(){
  const sr=host()?.shadowRoot;if(!sr)return;
  const product=bridge.context().product;
  const ctx=bridge.context(),link=currentLink()||ctx.listingId,names=Object.fromEntries((ctx.listings||[]).map(l=>[l.id,l.name]));
  sr.querySelectorAll('[data-asset-card]').forEach(card=>{
   const key=card.dataset.assetId,state=card.querySelector('.asset-state');
   if(state?.classList.contains('pending'))state.textContent='未进链接';else if(state?.classList.contains('used'))state.textContent='已进链接';
   card.querySelectorAll('[data-edit-asset-meta]').forEach(b=>{b.textContent='分类';b.title='整理素材类别、图中颜色、拍摄角度';b.setAttribute('aria-label','整理分类');});
   card.querySelectorAll('[data-place-asset]').forEach(b=>{b.textContent='放入…';b.title='选择链接与位置放入（原图保留）';b.setAttribute('aria-label','加入链接');});
   if(card.dataset.productScope&&card.dataset.productScope!==product)return;// 其他货号的原图：保留组件原用途标签
   const copy=card.querySelector('.asset-card-copy');if(!copy)return;
   const meta=bridge.metadata(key)||{},rows=bridge.rows([key]).filter(i=>i.listingId&&!i.manualWithdrawn&&!i.manualRejected);
   const mine=rows.filter(i=>i.listingId===link&&i.batch===ctx.batch).sort((a,b)=>(ORDER.indexOf(a.type)-ORDER.indexOf(b.type))||Number(a.seq||0)-Number(b.seq||0));
   const history=new Set(rows.filter(i=>i.listingId===link&&i.batch!==ctx.batch).map(i=>i.batch||'未分批'));
   const others=new Set(rows.filter(i=>i.listingId!==link).map(i=>i.listingId));
   const parts=[];
   if(mine.length)parts.push('本链接 '+mine.map(i=>(SHORT[i.type]||i.type)+Number(i.seq||0)).join(' '));
   if(history.size)parts.push(`历史批次 ${[...history].join('、')}`);
   if(others.size)parts.push(`另 ${others.size} 条链接`);
   if(!parts.length&&meta.assetCategory==='白底图')parts.push('仅白底图栏');
   let line=copy.querySelector('.gw-usage');if(!line){line=document.createElement('div');line.className='gw-usage';const usage=copy.querySelector('.asset-usage');if(usage)usage.after(line);else copy.append(line);}
   line.textContent=parts.length?parts.join(' · '):'未放入任何位置';line.classList.toggle('is-current',mine.length>0);
   line.title=rows.map(i=>`${names[i.listingId]||'旧链接'} · ${i.batch||'未分批'} · ${ROLE[i.type]||i.type} ${i.seq}`).join('\n')||'尚未用于销售链接';
   card.classList.add('gw-usage-ready');card.classList.toggle('gw-is-white',meta.assetCategory==='白底图');
  });
 }
 
 /* ---------- 选择同步：大图库选中 → 栏目「放入」按钮 ---------- */
 let selObs=null,syncFrame=0;
 function watchSelection(){
  const sr=host()?.shadowRoot;if(!sr||selObs)return;
  selObs=new MutationObserver(scheduleSync);selObs.observe(sr,{subtree:true,attributes:true,attributeFilter:['aria-selected']});
 }
 function scheduleSync(){cancelAnimationFrame(syncFrame);syncFrame=requestAnimationFrame(syncPlace);}
 function syncPlace(){
  const p=pane();if(!p)return;const n=selectedKeys().length;
  p.toggleAttribute('data-gw-selection',n>0);
  p.querySelectorAll('[data-gw-place]').forEach(b=>{b.hidden=!n;const c=b.querySelector('b');if(c)c.textContent=String(n);});
  const hint=p.querySelector('[data-gw-hint]');
  if(hint)hint.textContent=n?`已选 ${n} 张原图 → 点栏目里的「放入」，或拖到上方栏目标签`:'在大图库选图后点「放入」，或直接拖到栏目 / 上方标签。移除只去掉这一处使用，原图保留，可撤销。';
 }
 
 /* ---------- 安装：包裹现有 decorate / decorateBoard ---------- */
 const origDecorate=ws.decorate,origBoard=ws.decorateBoard;
 ws.decorate=function(root,images,product){const r=origDecorate.apply(this,arguments);try{enhanceLibrary(root,images||[],product);}catch(e){console.error('[gallery-layout] 大图库增强失败',e);}return r;};
 ws.decorateBoard=function(panel){const r=origBoard.apply(this,arguments);try{enhanceBoard(panel);scheduleSync();requestAnimationFrame(()=>{updateLayout();refreshUsageLines();});}catch(e){console.error('[gallery-layout] 编排区增强失败',e);}return r;};
 
 if(CONFIG.routeTopbarUpload)document.getElementById('uploadToggle')?.addEventListener('click',e=>{if(!isImages())return;e.preventDefault();e.stopImmediatePropagation();ws.openImport();},true);
 
 function start(){
  const sc=scroller(),h=host(),p=pane();
  if(sc)new ResizeObserver(()=>requestAnimationFrame(updateLayout)).observe(sc);
  if(h)new MutationObserver(()=>requestAnimationFrame(updateLayout)).observe(h,{attributes:true,attributeFilter:['workspace-view']});
  if(p)new MutationObserver(()=>requestAnimationFrame(updateLayout)).observe(p,{attributes:true,attributeFilter:['hidden']});
  updateLayout();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
 else{start();if(bridge.context()?.product)bridge.refresh();}
})();
 
