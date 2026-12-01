(() => {
  'use strict';
  window.mountOzeroBusinessSectionBehavior = function(document, window, location) {

const costBox=document.querySelector('[data-cost-box]');
const addPanel=document.querySelector('[data-add-panel]');
const addButton=document.querySelector('[data-add-listing]');
const undoBar=document.querySelector('[data-undo-bar]');
const assetLightbox=document.querySelector('[data-asset-lightbox]');
const relationshipManager=document.querySelector('[data-product-relationship-manager]');
const initialEntryKeys=new Set([...document.querySelectorAll('[data-entry]')].map(entry=>entry.dataset.entry));
let productionCost=0;
let entrySequence=0;
let undoAction=null;
let undoTimer=null;
let undoRemaining=5000;
let undoLastTick=0;
let undoPaused=false;
let relationshipTrigger=null;
let pendingRelationshipAction=null;
let relationshipDraft={step:1,kind:'',seriesScope:'',parentCode:'',color:null};

const allEntries=()=>[...document.querySelectorAll('[data-entry]')];
const listingEntries=()=>[...document.querySelectorAll('[data-demo-listing]')];

function clearError(entry){
  const error=entry.querySelector('[data-error]');
  if(error){error.hidden=true;error.textContent='';}
  entry.querySelectorAll('input').forEach(input=>input.removeAttribute('aria-invalid'));
}

function closeAll(except=null){
  allEntries().forEach(entry=>{
    if(entry===except)return;
    entry.classList.remove('is-open');
    entry.querySelector('.entry-summary').setAttribute('aria-expanded','false');
    clearError(entry);
  });
  if(costBox!==except){
    costBox.classList.remove('is-open');
    document.querySelector('[data-cost-trigger]').setAttribute('aria-expanded','false');
  }
}

function openEntry(entry,focusName='title'){
  const opening=!entry.classList.contains('is-open');
  closeAll(opening?entry:null);
  entry.classList.toggle('is-open',opening);
  entry.querySelector('.entry-summary').setAttribute('aria-expanded',String(opening));
  if(opening)setTimeout(()=>entry.querySelector(`[name="${focusName}"]`)?.focus(),180);
}

function validLink(value){
  try{const parsed=new URL(value);return parsed.protocol==='http:'||parsed.protocol==='https:';}catch{return false;}
}

function platformFromLink(url){
  try{
    const host=new URL(url).hostname.toLowerCase();
    if(host.includes('amazon.'))return 'amazon';
    if(host.includes('tmall.com')||host.includes('taobao.com'))return 'tmall';
  }catch{}
  return 'other';
}

function platformDetails(platform){
  if(platform==='amazon')return {heading:'亚马逊',title:'亚马逊链接',currency:'$',letterClass:'amazon'};
  if(platform==='tmall')return {heading:'淘宝／天猫',title:'天猫链接',currency:'¥',letterClass:''};
  return {heading:'其他平台',title:'其他平台链接',currency:'¥',letterClass:''};
}

function updateOpenLink(entry){
  const link=entry.querySelector('[data-open-link]');
  const url=entry.dataset.savedUrl||entry.querySelector('[name="url"]')?.value.trim()||'';
  if(validLink(url)){
    link.href=url;
    link.setAttribute('aria-disabled','false');
    link.title='在新窗口打开商品页';
  }else{
    link.removeAttribute('href');
    link.setAttribute('aria-disabled','true');
    link.title='先填写商品链接';
  }
}

function createEntryControls(entry){
  const summary=entry.querySelector('.entry-summary');
  if(!entry.querySelector('.entry-row')){
    const row=document.createElement('div');
    row.className='entry-row';
    summary.before(row);
    row.append(summary);
    const openLink=document.createElement('a');
    openLink.className='open-link';
    openLink.dataset.openLink='';
    openLink.target='_blank';
    openLink.rel='noopener noreferrer';
    openLink.textContent='打开链接 ↗';
    openLink.setAttribute('aria-disabled','true');
    row.append(openLink);
  }

  const editor=entry.querySelector('.editor-card');
  if(!editor.querySelector('[name="title"]')){
    const titleField=document.createElement('label');
    titleField.className='field';
    titleField.innerHTML='<span>链接名称</span><input name="title" autocomplete="off">';
    const title=entry.querySelector('.entry-title').textContent.trim();
    titleField.querySelector('input').value=title;
    entry.dataset.initialTitle=title;
    editor.insertBefore(titleField,editor.querySelector('.field'));
  }

  const actions=entry.querySelector('.editor-actions');
  if(!actions.querySelector('[data-delete]')){
    const remove=document.createElement('button');
    remove.className='action danger';
    remove.type='button';
    remove.dataset.delete='';
    remove.textContent='删除';
    actions.append(remove);
  }
}

function updateMarket(){
  const prices=[...document.querySelectorAll('[data-demo-competitor]')].map(row=>Number(row.dataset.savedPrice||0)).filter(Boolean);
  const average=prices.length?prices.reduce((sum,value)=>sum+value,0)/prices.length:0;
  document.querySelector('[data-average]').textContent=average?`¥ ${average.toFixed(2)}`:'待补';
  if(average&&productionCost){
    const difference=(1-productionCost/average)*100;
    document.querySelector('[data-comparison]').textContent=difference>=0?`低 ${Math.abs(difference).toFixed(0)}%`:`高 ${Math.abs(difference).toFixed(0)}%`;
  }else document.querySelector('[data-comparison]').textContent='待补';
}

const demoGalleryImageFiles=[
  '2751d76a18a00cafa73dfe830793421044d076fb2c376c6f03a958b92c5513d7.jpg',
  '35c6609e264941920a53b7e7d394af9c6fbb80443d67ce10c948bf84938cfec4.jpg',
  '48c60060561445e3757ceb2ebf580dc23f1d8acc4ca6b00a61ea4112e1314e3f.jpg',
  'bf9a1057406646a5bb1633767108f9542b95cf24da2ceb0abd486c91c0d0adce.jpg',
  'af4a2a55dfe7fefb580feb4ef8b89c36d2e1744c4307d1e0d5bec204bf51d7f9.jpg',
  '24bcb7934a9867e9c54ce01ba19e64781460b3ae6c71003b38e179dd017eb5f2.jpg',
  '53fc8b31047580dce1de91ca4747188757f05a92cf4015d9c51d509da7ffbde9.jpg',
  'ef91f322c16e3da03733f87d70a42598719931a09d1ff7398c2f9bfa3c6f624b.jpg',
  '36f3374dbd480285a152eb79f39232fb751c83388abed29c0ab4f2981492f9c4.jpg',
  'a4f5c59892ce6bf6e5f58b7526bda4fb11893c48b7e9c3faf11654446d97ee55.jpg',
  '25a8fc91a2cc63b6189ac73c8789cc6fe8219d43f97a55c55f6fbe8a531e52ac.jpg',
  '9938c6376d203bd2b7bbfc8afc346132fa8c6b8d3a19e4f6d5b35a9802269ff2.jpg',
  'f880c924c3580c586fbf6fc86ddf4aeaa6bbfbab709fb7331f395cc782b2c017.jpg',
  '558cda7c6b2089d24661db637e3e046461ee08efd6742322baf04fedb181a9c0.jpg',
  'b8e6046ddff0eae225f5be35363b48e731bc2b81773bb04c5c6d908cc6cc3d61.jpg',
  '87c726e1d76f185da41f0b576b7d517f16bdd91a47a56b08c14d40d85f80b0e9.jpg',
  '7755df35dd5edcdb639b17b79a8cd328d4166139824ed2a9560084b3c3329f74.jpg',
  '09f251c909e8eeb4e0b71f2ae7652b68e71fb9156f800b1aa5a99a19f30338be.jpg',
  '50d486ddc54dc25ee60c20eb3e482c670b32b3e0b2930a03f7d82ff89849bb14.jpg',
  'fd4484c0f4e4aa9603c3f078a24563eb702ec7e3acae2f34200a825ca41fbe0e.jpg',
  '1c7d32fdea04a29801f2962648a6d71badad0dfdd872cc48a4af47f98971df4d.jpg',
  '711a0036feec50396f2869a14fab5ac8ea8669c43a1a77f026badb1e38367c29.jpg',
  '11c10ac84d31252c4a76e3eea9693df043a2cef789a6cdc09eac6b5f4c7faa56.jpg',
  'b9f77ce84de045a9fddf086699a86f3e7a87ce16357569d5bde106669336c746.jpg',
  'e4aab739d739c3a90c19e0bee508f23638981f325648d90ff3c59e48805bb7d9.jpg',
  '158edee612931bf9f67bd9f76859e1e401601eb1fc2d0996b23047fd7d4c927d.jpg',
  '9c74908e3a72d0f2cf34354c7173e720393b8ea252749d7697a0f24e53b76589.jpg',
  'c9a47d3f46bffd726a4d4ea71352ef533b504494ce1570a1f663b0b13bfec99e.jpg',
  '08845df764e692d398b094315c84f3a74f888682a7fb36fb56ff50352944468e.jpg',
  'd62572e967ff45205f7283b2e743fc9596b447e7341d214283ac7cb7cc43001e.jpg',
  'a944314024f81c377c6d66d3519c281cf1c9e070cdd5b2b8bd05a9ae39942c68.jpg',
  '9129bf542f54999ea3c0a333b8f15bc795ce0ab763a2d96cdf0777c6c739653c.jpg',
  'dda0e8e5bd2d6a687a9bf0b2fae52e31be9d84249f5881cae28657fc0b89c885.jpg',
  'd69794543f62dd2ad7e6fece56f2b7e048761e4e222a382a38fb599b3529365d.jpg',
  '54f6b02d3d10e90b372e76afc109c083e5443421a31ba851e782e6c7bf2d440c.jpg',
  'e56c2c66da2cba6889108f8ac832f721022c254daa5a0c3aa78f5b51076cd696.jpg',
  'bdc49e8f5594ece2d79134a946f0a380803a0a77537cbad66d13c4584c726df2.jpg',
  '7fd7d3430f81a988341e713912f4ee463b3e00d078161601fb4da385c3e115f8.jpg',
  'e889cd238150e8f9a68f590829096e5a5bfb804e61672d937f4eac5d09307c5d.jpg',
  '48c60060561445e3757ceb2ebf580dc23f1d8acc4ca6b00a61ea4112e1314e3f.jpg'
];
const demoImportedAt=new Date().toISOString();
const demoSimilaritySizes=[2,5,1,4,6,3,7,2,5,1,4];
function similarityKeyForIndex(index){
  let boundary=0;
  for(let groupIndex=0;groupIndex<demoSimilaritySizes.length;groupIndex+=1){
    boundary+=demoSimilaritySizes[groupIndex];
    if(index<boundary)return `similar-${groupIndex}`;
  }
  return `similar-${demoSimilaritySizes.length}`;
}
const demoGalleryImages=demoGalleryImageFiles.map((filename,index)=>{
  const originalSrc=`/data/images/${encodeURIComponent(filename)}`;
  return {
    id:`asset-${index}`,
    src:originalSrc,
    thumbnailSrc:originalSrc,
    previewSrc:originalSrc,
    title:`主图 ${String(index+3).padStart(2,'0')}`,
    note:index===39?'小林':'2606 批次素材',
    similarityKey:similarityKeyForIndex(index),
    capturedAt:index%9===0?`2026-06-${String(8+(index%12)).padStart(2,'0')}T10:30:00+08:00`:'',
    importedAt:demoImportedAt,
    ctr:Number((2.18+(index%7)*.31).toFixed(2)),
    impressions:1200+index*83,
    hasLong:true,
    productScope:'current'
  };
});
const initialProductScopes=Object.fromEntries(demoGalleryImages.map(image=>[image.id,image.productScope]));

const initialGalleryAssignments={
  'tmall-main':demoGalleryImages.slice(0,8).map(image=>image.id),
  'taobao-distribution':demoGalleryImages.slice(8,13).map(image=>image.id),
  'amazon-us':demoGalleryImages.slice(13,17).map(image=>image.id)
};
let galleryAssignments=Object.fromEntries(Object.entries(initialGalleryAssignments).map(([key,value])=>[key,[...value]]));
let withdrawnAssetIds=new Set(['asset-17','asset-18']);
let rejectedAssetIds=new Set();
let selectedAssetIds=new Set();
let currentAssetFilter='all';
let currentLibraryScope='current';
const productScopeDetails={
  current:{label:'TD006 · 高尔夫羊皮手套',meta:'当前图库',path:'羊皮系列 / TD006',code:'TD006',tone:'td006'},
  all:{label:'全部高尔夫手套',meta:'整个类目',path:'全部产品'},
  leather:{label:'羊皮系列',meta:'系列图库',path:'羊皮系列'},
  '5043':{label:'5043 · 粉色全指手套',meta:'独立产品图库',path:'羊皮系列 / 5043',code:'5043',tone:'5043'},
  '5042':{label:'5042 · 粉色半指手套',meta:'独立产品图库',path:'羊皮系列 / 5042',code:'5042',tone:'5042'},
  microfiber:{label:'超纤系列',meta:'系列图库',path:'超纤系列'},
  td005:{label:'TD005 · 超纤手套',meta:'基础货号合并图库',path:'超纤系列 / TD005',code:'TD005',tone:'td005'},
  'td005-b':{label:'TD005-B · 黑色超纤手套',meta:'颜色子款 · 独立图库',path:'超纤系列 / TD005 / 黑色',code:'TD005-B',tone:'td005-b'},
  'td005-w':{label:'TD005-W · 白色超纤手套',meta:'颜色子款 · 独立图库',path:'超纤系列 / TD005 / 白色',code:'TD005-W',tone:'td005-w'}
};
const productScopeChildren={
  all:['leather','microfiber'],
  leather:['current','5043','5042'],
  microfiber:['td005'],
  td005:['td005-b','td005-w']
};
const productRelationshipTree=[
  {
    key:'leather',
    label:'羊皮系列',
    countLabel:'3 个货号',
    products:[
      {scope:'current',code:'TD006',name:'高尔夫羊皮手套'},
      {scope:'5043',code:'5043',name:'粉色全指手套'},
      {scope:'5042',code:'5042',name:'粉色半指手套'}
    ]
  },
  {
    key:'microfiber',
    label:'超纤系列',
    countLabel:'1 个货号 · 2 个颜色款',
    products:[
      {
        scope:'td005',
        code:'TD005',
        name:'超纤手套',
        sharedLabel:'共用知识 · 2 个颜色款',
        variants:[
          {scope:'td005-b',code:'TD005-B',name:'黑色超纤手套'},
          {scope:'td005-w',code:'TD005-W',name:'白色超纤手套'}
        ]
      }
    ]
  }
];
const relationshipColors=[
  {label:'黑色',suffix:'B',value:'#20201e'},
  {label:'白色',suffix:'W',value:'#f7f5ef'},
  {label:'粉色',suffix:'P',value:'#e7b9b8'},
  {label:'灰色',suffix:'GY',value:'#aaa69d'},
  {label:'红色',suffix:'R',value:'#9b3f35'},
  {label:'蓝色',suffix:'BU',value:'#4d6d85'},
  {label:'棕色',suffix:'BR',value:'#7e5b42'},
  {label:'米色',suffix:'BE',value:'#d8c4a1'}
];
let dragContext=null;
let lastSelectedAssetId=null;
let assetDragGhost=null;
let lightboxAssetIds=[];
let lightboxAssetIndex=0;
let lightboxZoom=1;
let lightboxMaxZoom=8;
let lightboxPanX=0;
let lightboxPanY=0;
let lightboxPanPointer=null;
let lightboxPanStartX=0;
let lightboxPanStartY=0;
let lightboxPanOriginX=0;
let lightboxPanOriginY=0;
let lightboxPanMoved=false;
let lightboxPreviousFocus=null;
let lightboxTransitionTimer=null;
let lightboxOpeningTimer=null;

function imageById(id){return demoGalleryImages.find(image=>image.id===id);}

function scopesWithin(scope){
  const scopes=[];
  const remaining=[scope];
  while(remaining.length){
    const next=remaining.shift();
    if(scopes.includes(next))continue;
    scopes.push(next);
    remaining.push(...(productScopeChildren[next]||[]));
  }
  return scopes;
}

function imagesForScope(scope){
  const acceptedScopes=new Set(scopesWithin(scope));
  return demoGalleryImages.filter(image=>acceptedScopes.has(image.productScope));
}

function updateScopeSummary(scope){
  const detail=productScopeDetails[scope];
  const count=imagesForScope(scope).length;
  document.querySelector('[data-scope-current]').textContent=detail.label;
  document.querySelector('[data-scope-meta]').textContent=`${count} 张图片 · ${detail.meta}`;
  document.querySelector('[data-scope-path]').textContent=detail.path;
}

function renderProductScopeBoard(){
  const branches=document.querySelector('[data-scope-branches]');
  branches.innerHTML=productRelationshipTree.map(family=>`
    <section class="scope-family-rail" data-scope-family-rail="${family.key}" data-product-family="${family.key}">
      <button class="scope-family-heading" type="button" data-product-scope="${family.key}" data-library-scope="${family.key}" data-scope-label="${family.label}">
        <strong>${family.label}</strong><span>${family.countLabel}</span>
      </button>
      <div class="scope-product-track" data-scope-track aria-label="${family.label}产品">
        ${family.products.map(product=>{
          const variants=product.variants||[];
          const panelId=`scope-variants-${product.scope}`;
          return `
            <article class="scope-product-unit${variants.length?' scope-related-group':''}" data-product-family="${product.scope}">
              <div class="scope-product-head">
                <button class="scope-node scope-base-node${product.scope==='current'?' active':''}" type="button" data-product-scope="${product.scope}" data-library-scope="${product.scope}" data-scope-label="${product.code} · ${product.name}">
                  <strong>${product.code}</strong><span>${product.name}</span>${product.sharedLabel?`<em>${product.sharedLabel}</em>`:''}
                </button>
              </div>
              ${variants.length?`
                <div class="scope-variant-row" id="${panelId}" data-variant-children aria-label="${product.code} 颜色子款">
                  <div class="scope-variant-list">
                    ${variants.map(variant=>`
                      <button class="scope-node scope-color-node" type="button" data-product-scope="${variant.scope}" data-library-scope="${variant.scope}" data-scope-label="${variant.code} · ${variant.name}" data-variant-code="${variant.code}">
                        <strong>${variant.code}</strong><span>${variant.name}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>
              `:''}
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `).join('');
}

function relationshipExistingCodes(){
  return new Set(Object.values(productScopeDetails).map(detail=>String(detail?.code||'').toUpperCase()).filter(Boolean));
}

function relationshipSeries(){
  return productRelationshipTree.map(series=>({scope:series.key,label:series.label,products:series.products||[]}));
}

function relationshipParents(){
  return relationshipSeries().flatMap(series=>(series.products||[]).map(product=>({...product,seriesScope:series.scope,seriesLabel:series.label})));
}

function relationshipTemporaryCode(){
  const used=relationshipExistingCodes();let index=1,code='';
  do{code=`待编号-${String(index++).padStart(3,'0')}`;}while(used.has(code));
  return code;
}

function relationshipVariantPreview(){
  const color=relationshipDraft.color;
  if(!relationshipDraft.parentCode||!color)return null;
  const parent=relationshipParents().find(item=>item.code===relationshipDraft.parentCode);
  return{kind:'variant',parentCode:relationshipDraft.parentCode,seriesScope:relationshipDraft.seriesScope,code:`${relationshipDraft.parentCode}-${color.suffix}`,name:`${color.label}${parent?.name||'产品'}`,attribute:color.label};
}

function updateRelationshipSteps(){
  relationshipManager.querySelectorAll('[data-relationship-step-indicator]').forEach(indicator=>indicator.classList.toggle('active',Number(indicator.dataset.relationshipStepIndicator)<=relationshipDraft.step));
  const back=relationshipManager.querySelector('[data-relationship-back]');if(back)back.hidden=relationshipDraft.step===1;
}

function appendRelationshipLocally(action){
  if(action.kind==='variant'){
    const parent=relationshipParents().find(item=>item.code===action.parentCode);if(!parent)return;
    parent.variants=parent.variants||[];if(parent.variants.some(item=>item.code===action.code))return;
    parent.variants.push({scope:action.code,code:action.code,name:action.name});
    productScopeDetails[action.code]={label:`${action.code} · ${action.name}`,meta:'颜色子款 · 独立图库',path:`${parent.seriesLabel||''} / ${parent.code} / ${action.attribute}`,code:action.code,tone:action.code.toLowerCase()};
    productScopeChildren[parent.scope]=[...(productScopeChildren[parent.scope]||[]),action.code];
    const series=productRelationshipTree.find(item=>item.key===parent.seriesScope);if(series){const count=series.products.reduce((sum,item)=>sum+(item.variants||[]).length,0);series.countLabel=`${series.products.length} 个货号${count?` · ${count} 个颜色款`:''}`;}
  }else if(action.kind==='base'){
    const series=productRelationshipTree.find(item=>item.key===action.seriesScope);if(!series||series.products.some(item=>item.code===action.code))return;
    series.products.push({scope:action.code,code:action.code,name:action.name,variants:[]});
    series.countLabel=`${series.products.length} 个货号`;
    productScopeDetails[action.code]={label:`${action.code} · ${action.name}`,meta:'独立产品图库',path:`${series.label} / ${action.code}`,code:action.code,tone:action.code.toLowerCase()};
    productScopeChildren[action.seriesScope]=[...(productScopeChildren[action.seriesScope]||[]),action.code];productScopeChildren[action.code]=[];
  }
  renderProductScopeBoard();document.querySelector('[data-product-drop-palette]')?.remove();renderProductDropPalette();bindProductScopeDropTargets();
  document.querySelectorAll('[data-product-scope]').forEach(button=>button.addEventListener('click',()=>{selectedAssetIds.clear();lastSelectedAssetId=null;activateProductScope(button.dataset.productScope);renderAssetLibrary();}));
}

function commitRelationshipAction(action){
  pendingRelationshipAction=action;appendRelationshipLocally(action);ozeroWorkbenchNotify();pendingRelationshipAction=null;
  relationshipDraft={step:1,kind:'',seriesScope:'',parentCode:'',color:null};
  const flow=relationshipManager.querySelector('[data-relationship-flow]');if(flow)flow.innerHTML=`<div class="relationship-preview"><span>已经建立</span><strong>${action.code}</strong><small>${action.name} · 已加入${action.kind==='variant'?'基础货号下':'所选系列'}，当前图库保持不变</small></div><button class="relationship-confirm" type="button" data-relationship-add-another>继续新增</button>`;
  relationshipManager.querySelectorAll('[data-relationship-step-indicator]').forEach(indicator=>indicator.classList.add('active'));
  relationshipManager.querySelector('[data-relationship-back]').hidden=true;
  flow?.querySelector('[data-relationship-add-another]')?.addEventListener('click',renderRelationshipFlow);
}

function renderRelationshipFlow(){
  const flow=relationshipManager.querySelector('[data-relationship-flow]');if(!flow)return;updateRelationshipSteps();
  if(relationshipDraft.step===1){
    flow.innerHTML=`<div class="relationship-flow-title"><strong>要增加什么？</strong><span>先选择关系类型，后面只显示当前需要的按钮。</span></div><div class="relationship-choice-grid"><button class="relationship-choice" type="button" data-relationship-kind="base"><span><strong>新增基础货号</strong><span>作为一个独立产品加入羊皮、超纤等系列</span></span><b>＋</b></button><button class="relationship-choice" type="button" data-relationship-kind="variant"><span><strong>增加产品颜色</strong><span>附属于已有货号，自动生成颜色后缀</span></span><b>＋</b></button></div>`;
    flow.querySelectorAll('[data-relationship-kind]').forEach(button=>button.addEventListener('click',()=>{relationshipDraft.kind=button.dataset.relationshipKind;relationshipDraft.step=2;renderRelationshipFlow();}));return;
  }
  if(relationshipDraft.step===2&&relationshipDraft.kind==='base'){
    const series=relationshipSeries();flow.innerHTML=`<div class="relationship-flow-title"><strong>附属于哪个系列？</strong><span>建立后会横向出现在这个系列中。</span></div><div class="relationship-choice-grid">${series.map(item=>`<button class="relationship-choice compact" type="button" data-relationship-series="${item.scope}"><strong>${item.label}</strong><span>${item.products.length} 个货号</span></button>`).join('')}</div>`;
    flow.querySelectorAll('[data-relationship-series]').forEach(button=>button.addEventListener('click',()=>{relationshipDraft.seriesScope=button.dataset.relationshipSeries;relationshipDraft.step=3;renderRelationshipFlow();}));return;
  }
  if(relationshipDraft.step===2&&relationshipDraft.kind==='variant'){
    const parents=relationshipParents();flow.innerHTML=`<div class="relationship-flow-title"><strong>附属于哪个货号？</strong><span>颜色款共用这个货号的产品知识，但保留独立图库和链接。</span></div><div class="relationship-choice-grid">${parents.map(item=>`<button class="relationship-choice compact" type="button" data-relationship-parent="${item.code}" data-relationship-series="${item.seriesScope}"><strong>${item.code}</strong><span>${item.name} · ${item.seriesLabel}</span></button>`).join('')}</div>`;
    flow.querySelectorAll('[data-relationship-parent]').forEach(button=>button.addEventListener('click',()=>{relationshipDraft.parentCode=button.dataset.relationshipParent;relationshipDraft.seriesScope=button.dataset.relationshipSeries;relationshipDraft.step=3;renderRelationshipFlow();}));return;
  }
  if(relationshipDraft.step===3&&relationshipDraft.kind==='base'){
    const series=relationshipSeries().find(item=>item.scope===relationshipDraft.seriesScope),code=relationshipTemporaryCode(),name=`${String(series?.label||'').replace(/系列$/,'')}新产品`;
    flow.innerHTML=`<div class="relationship-flow-title"><strong>怎样建立货号？</strong><span>没有正式货号时可以先建待编号记录；已有货号时只需输入编号和名称。</span></div><div class="relationship-choice-grid"><button class="relationship-choice" type="button" data-create-temporary-product><span><strong>先建待编号产品</strong><span>${code} · 后续点击名称再补正式资料</span></span><b>＋</b></button><button class="relationship-choice" type="button" data-create-formal-product><span><strong>使用正式货号</strong><span>点击后只询问货号和中文名称</span></span><b>›</b></button></div>`;
    flow.querySelector('[data-create-temporary-product]').addEventListener('click',()=>commitRelationshipAction({kind:'base',seriesScope:relationshipDraft.seriesScope,code,name,temporary:true}));
    flow.querySelector('[data-create-formal-product]').addEventListener('click',()=>{const enteredCode=String(window.prompt('请输入正式货号，例如 TD007')||'').trim().toUpperCase();if(!enteredCode)return;if(relationshipExistingCodes().has(enteredCode)){window.alert('这个货号已经存在');return;}const enteredName=String(window.prompt('请输入产品中文名称')||'').trim();if(!enteredName)return;commitRelationshipAction({kind:'base',seriesScope:relationshipDraft.seriesScope,code:enteredCode,name:enteredName,temporary:false});});return;
  }
  const preview=relationshipVariantPreview(),exists=preview&&relationshipExistingCodes().has(preview.code);
  flow.innerHTML=`<div class="relationship-flow-title"><strong>选择产品颜色</strong><span>颜色后缀自动生成，不需要手动输入。</span></div><div class="relationship-color-grid">${relationshipColors.map(color=>`<button class="relationship-color${relationshipDraft.color?.suffix===color.suffix?' selected':''}" style="--color-chip:${color.value}" type="button" data-relationship-color="${color.label}" data-relationship-suffix="${color.suffix}">${color.label}</button>`).join('')}</div>${preview?`<div class="relationship-preview" data-relationship-preview><span>${exists?'这个颜色款已经存在':'即将建立'}</span><strong>${preview.code}</strong><small>${preview.name} · 附属于 ${preview.parentCode}</small></div><button class="relationship-confirm" type="button" data-confirm-product-relation ${exists?'disabled':''}>${exists?'无需重复建立':`建立 ${preview.code}`}</button>`:''}`;
  flow.querySelectorAll('[data-relationship-color]').forEach(button=>button.addEventListener('click',()=>{relationshipDraft.color=relationshipColors.find(color=>color.suffix===button.dataset.relationshipSuffix)||null;renderRelationshipFlow();}));
  flow.querySelector('[data-confirm-product-relation]')?.addEventListener('click',()=>{const action=relationshipVariantPreview();if(action&&!relationshipExistingCodes().has(action.code))commitRelationshipAction(action);});
}

function openRelationshipManager(trigger,mode='add'){
  relationshipTrigger=trigger;relationshipDraft={step:1,kind:'',seriesScope:'',parentCode:'',color:null};
  relationshipManager.querySelector('[data-relationship-manager-title]').textContent=mode==='manage'?'管理产品关系':'新增产品关系';
  relationshipManager.querySelector('[data-relationship-manager-subtitle]').textContent='按按钮选择类型和归属，不需要填写表格';
  relationshipManager.querySelector('[data-relationship-manager-current]').textContent=document.querySelector('.scope-category strong')?.textContent||document.querySelector('[data-scope-current]').textContent;
  relationshipManager.hidden=false;renderRelationshipFlow();relationshipManager.querySelector('.relationship-manager-close').focus();
}

function renderProductDropPalette(){
  const palette=document.createElement('aside');
  palette.className='asset-drop-palette';
  palette.dataset.productDropPalette='';
  palette.hidden=true;
  palette.setAttribute('aria-label','快速归类图片');
  palette.innerHTML=`
    <header class="asset-drop-palette-head">
      <div><span>正在移动</span><strong>快速归类</strong></div>
      <b class="asset-drop-palette-count" data-drop-palette-count>0 张图片</b>
    </header>
    <div class="asset-drop-palette-body">
      <div data-listing-type-targets></div>
      ${productRelationshipTree.map(family=>{
        const targets=family.products.flatMap(product=>[
          {scope:product.scope,code:product.code,name:product.name},
          ...(product.variants||[])
        ]);
        return `
          <section class="asset-drop-family" data-drop-family="${family.key}">
            <div class="asset-drop-family-head"><strong data-drop-family-label>${family.label}</strong><span>${targets.length} 个位置</span></div>
            <div class="asset-drop-targets">
              ${targets.map(target=>`
                <button class="asset-drop-target" type="button" data-palette-product-scope="${target.scope}" aria-disabled="false">
                  <strong>${target.code}</strong><span>${target.name}</span><small data-drop-target-state></small>
                </button>
              `).join('')}
            </div>
          </section>
        `;
      }).join('')}
    </div>
    <p class="asset-drop-palette-foot">拖到具体产品上松开；总类目和材质系列不会接收图片。</p>
  `;
  const groups=palette.querySelector('[data-listing-type-targets]');
  listingEntries().forEach(entry=>{
    const group=document.createElement('section');group.className='asset-drop-family';group.dataset.classifyListing=entry.dataset.demoListing;
    const head=document.createElement('div');head.className='asset-drop-family-head';
    const title=document.createElement('strong');title.textContent=entry.querySelector('.entry-title').textContent;head.append(title);
    const targets=document.createElement('div');targets.className='asset-drop-targets';
    [['MAIN','主图'],['SUB','副图'],['SCN','场景图'],['SKU','规格图'],['DTL','详情图']].forEach(([type,label])=>{
      const button=document.createElement('button');button.type='button';button.className='asset-drop-target';button.dataset.paletteImageType=type;button.dataset.paletteListingId=entry.dataset.demoListing;
      const name=document.createElement('strong');name.textContent=label;button.append(name);targets.append(button);
    });group.append(head,targets);groups.append(group);
  });
  document.body.append(palette);
}

function usageEntries(id){
  const secondary=new Set(imageById(id)?.usageListingIds||[]);
  return listingEntries().filter(entry=>(galleryAssignments[entry.dataset.demoListing]||[]).includes(id)||secondary.has(entry.dataset.demoListing));
}

function statusForAsset(id){
  if(rejectedAssetIds.has(id))return 'rejected';
  if(usageEntries(id).length)return 'used';
  if(withdrawnAssetIds.has(id))return 'history';
  return 'pending';
}

function snapshotGalleryState(){
  return {
    assignments:Object.fromEntries(Object.entries(galleryAssignments).map(([key,value])=>[key,[...value]])),
    withdrawn:new Set(withdrawnAssetIds),
    rejected:new Set(rejectedAssetIds)
  };
}

function restoreGalleryState(state){
  galleryAssignments=Object.fromEntries(Object.entries(state.assignments).map(([key,value])=>[key,[...value]]));
  withdrawnAssetIds=new Set(state.withdrawn);
  rejectedAssetIds=new Set(state.rejected);
  selectedAssetIds.clear();
  syncGalleryTracks();
}

function updateSelectionSummary(){
  const summary=document.querySelector('[data-selection-summary]');
  const clear=document.querySelector('[data-clear-selection]');
  const count=selectedAssetIds.size;
  summary.textContent=count?`已选 ${count} 张 · 拖任意一张即可整组放入`:'未选择图片';
  summary.classList.toggle('has-selection',count>0);
  clear.disabled=count===0;
  document.querySelector('.asset-library')?.classList.toggle('is-selection-mode',count>0);
}

function syncAssetSelectionVisuals(){
  document.querySelectorAll('[data-asset-card]').forEach(card=>{
    const selected=selectedAssetIds.has(card.dataset.assetId);
    card.setAttribute('aria-selected',String(selected));
    const marker=card.querySelector('.asset-select-marker');
    if(marker){
      marker.textContent=selected?'✓':'';
      marker.setAttribute('aria-pressed',String(selected));
      marker.setAttribute('aria-label',`${selected?'取消选择':'选择'}${imageById(card.dataset.assetId)?.title||'图片'}`);
    }
  });
  updateSelectionSummary();
}

function clearAssetSelection(){
  selectedAssetIds.clear();
  lastSelectedAssetId=null;
  syncAssetSelectionVisuals();
}

function toggleAssetSelection(id,force){
  const next=typeof force==='boolean'?force:!selectedAssetIds.has(id);
  if(next){
    selectedAssetIds.add(id);
    lastSelectedAssetId=id;
  }else selectedAssetIds.delete(id);
  if(!selectedAssetIds.size)lastSelectedAssetId=null;
  syncAssetSelectionVisuals();
}

function selectAssetWithGesture(id,event={}){
  const visibleIds=[...document.querySelectorAll('[data-asset-card]')].map(card=>card.dataset.assetId);
  if(event.shiftKey&&lastSelectedAssetId){
    const start=visibleIds.indexOf(lastSelectedAssetId);
    const end=visibleIds.indexOf(id);
    if(start>=0&&end>=0){
      const from=Math.min(start,end);
      const to=Math.max(start,end);
      visibleIds.slice(from,to+1).forEach(assetId=>selectedAssetIds.add(assetId));
    }else selectedAssetIds.add(id);
  }else{
    if(selectedAssetIds.has(id))selectedAssetIds.delete(id);else selectedAssetIds.add(id);
    lastSelectedAssetId=selectedAssetIds.has(id)?id:lastSelectedAssetId;
  }
  if(!selectedAssetIds.size)lastSelectedAssetId=null;
  syncAssetSelectionVisuals();
}

function clearProductDropState(){
  document.querySelectorAll('.is-asset-drop-target').forEach(node=>node.classList.remove('is-asset-drop-target'));
  document.querySelector('[data-scope-board]')?.classList.remove('is-reclassifying');
  const palette=document.querySelector('[data-product-drop-palette]');
  if(palette)palette.hidden=true;
  assetDragGhost?.remove();
  assetDragGhost=null;
}

function showProductDropPalette(ids){
  const palette=document.querySelector('[data-product-drop-palette]');
  if(!palette)return;
  palette.querySelector('[data-drop-palette-count]').textContent=`${ids.length} 张图片`;
  palette.querySelectorAll('[data-palette-product-scope]').forEach(button=>{
    const scope=button.dataset.paletteProductScope;
    const alreadyThere=ids.every(id=>imageById(id)?.productScope===scope);
    button.setAttribute('aria-disabled',String(alreadyThere));
    button.classList.toggle('is-current',alreadyThere);
    button.querySelector('[data-drop-target-state]').textContent=alreadyThere?'当前位置':'';
  });
  palette.hidden=false;
}

function createAssetDragGhost(count,event){
  assetDragGhost?.remove();
  const ghost=document.createElement('div');
  ghost.className='asset-drag-ghost';
  ghost.dataset.assetDragCount='';
  ghost.textContent=`移动 ${count} 张图片`;
  document.body.append(ghost);
  event.dataTransfer?.setDragImage?.(ghost,24,20);
  assetDragGhost=ghost;
}

function activateProductScope(scope){
  const button=document.querySelector(`[data-product-scope="${scope}"]`);
  if(!button)return;
  currentLibraryScope=scope;
  updateScopeSummary(scope);
  document.querySelectorAll('[data-product-scope]').forEach(item=>{
    const active=item===button;
    item.classList.toggle('active',active);
    item.setAttribute('aria-pressed',String(active));
  });
  document.querySelectorAll('[data-product-family]').forEach(family=>family.classList.toggle('contains-active',family.contains(button)));
}

function moveAssetsToProductScope(scope,transfer){
  const transferred=(transfer?.getData('text/plain')||'').split(',').filter(Boolean);
  const ids=(dragContext?.assetIds?.length?dragContext.assetIds:transferred).filter(id=>imageById(id));
  if(!ids.length)return;
  const previous={
    scopes:Object.fromEntries(ids.map(id=>[id,imageById(id).productScope])),
    selected:[...selectedAssetIds]
  };
  ids.forEach(id=>{imageById(id).productScope=scope;});
  selectedAssetIds.clear();
  lastSelectedAssetId=null;
  clearProductDropState();
  dragContext=null;
  renderAssetLibrary();
  showUndo(`已将 ${ids.length} 张图片移动到“${productScopeDetails[scope].label}”`,()=>{
    Object.entries(previous.scopes).forEach(([id,productScope])=>{imageById(id).productScope=productScope;});
    selectedAssetIds=new Set(previous.selected);
    lastSelectedAssetId=previous.selected.at(-1)||null;
    renderAssetLibrary();
  });
}

function bindProductScopeDropTargets(){
  document.querySelectorAll('[data-palette-image-type]').forEach(button=>{
    button.addEventListener('dragover',event=>{
      if(!dragContext?.assetIds?.length||dragContext.sourceListing!==null)return;
      event.preventDefault();event.dataTransfer.dropEffect='copy';button.classList.add('is-asset-drop-target');
    });
    button.addEventListener('dragleave',event=>{if(!button.contains(event.relatedTarget))button.classList.remove('is-asset-drop-target');});
    button.addEventListener('drop',event=>{
      if(!dragContext?.assetIds?.length||dragContext.sourceListing!==null)return;
      event.preventDefault();event.stopPropagation();
      const detail={spu:ozeroWorkbenchSpu,assetIds:[...dragContext.assetIds],type:button.dataset.paletteImageType,listingId:button.dataset.paletteListingId};
      clearProductDropState();dragContext=null;
      document.documentElement.dispatchEvent(new CustomEvent('ozero-classify',{detail,bubbles:true,composed:true}));
    });
  });
  document.querySelectorAll('.scope-base-node,.scope-color-node,[data-palette-product-scope]').forEach(button=>{
    button.addEventListener('dragover',event=>{
      if(!dragContext?.assetIds?.length||dragContext.sourceListing!==null||button.getAttribute('aria-disabled')==='true')return;
      event.preventDefault();
      if(event.dataTransfer)event.dataTransfer.dropEffect='move';
      document.querySelectorAll('.is-asset-drop-target').forEach(node=>node.classList.remove('is-asset-drop-target'));
      button.classList.add('is-asset-drop-target');
    });
    button.addEventListener('dragleave',event=>{
      if(!button.contains(event.relatedTarget))button.classList.remove('is-asset-drop-target');
    });
    button.addEventListener('drop',event=>{
      if(!dragContext?.assetIds?.length||dragContext.sourceListing!==null||button.getAttribute('aria-disabled')==='true')return;
      event.preventDefault();
      event.stopPropagation();
      moveAssetsToProductScope(button.dataset.paletteProductScope||button.dataset.productScope,event.dataTransfer);
    });
  });
}

function formatAssetTime(value){
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return '时间待核对';
  const parts=new Intl.DateTimeFormat('zh-CN',{
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false
  }).formatToParts(date).reduce((result,part)=>(result[part.type]=part.value,result),{});
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function assetTimeMeta(image){
  if(image.capturedAt)return {kind:'captured',label:`拍摄 ${formatAssetTime(image.capturedAt)}`};
  return {kind:'imported',label:`系统导入 ${formatAssetTime(image.importedAt)}`};
}

function assetStateName(id){
  return {pending:'待选',used:'使用中',history:'已撤下',rejected:'不采用'}[statusForAsset(id)];
}

function setLightboxPan(x,y){
  const stage=assetLightbox.querySelector('[data-lightbox-stage]');
  const picture=assetLightbox.querySelector('[data-lightbox-image]');
  const maxX=Math.max(0,(picture.clientWidth*lightboxZoom-stage.clientWidth)/2);
  const maxY=Math.max(0,(picture.clientHeight*lightboxZoom-stage.clientHeight)/2);
  lightboxPanX=Math.max(-maxX,Math.min(maxX,x));
  lightboxPanY=Math.max(-maxY,Math.min(maxY,y));
  stage.dataset.panX=String(Math.round(lightboxPanX));
  stage.dataset.panY=String(Math.round(lightboxPanY));
  picture.style.setProperty('--viewer-pan-x',`${lightboxPanX}px`);
  picture.style.setProperty('--viewer-pan-y',`${lightboxPanY}px`);
}

function setLightboxZoom(value,mode='custom'){
  lightboxZoom=Math.max(1,Math.min(lightboxMaxZoom,value));
  const stage=assetLightbox.querySelector('[data-lightbox-stage]');
  const picture=assetLightbox.querySelector('[data-lightbox-image]');
  stage.dataset.zoom=String(lightboxZoom);
  stage.dataset.zoomMode=mode;
  stage.dataset.zoomed=String(lightboxZoom>1);
  picture.style.setProperty('--viewer-zoom',String(lightboxZoom));
  if(lightboxZoom===1)setLightboxPan(0,0);else setLightboxPan(lightboxPanX,lightboxPanY);
}

function fitLightboxImage(){
  const stage=assetLightbox.querySelector('[data-lightbox-stage]');
  const picture=assetLightbox.querySelector('[data-lightbox-image]');
  if(!picture.naturalWidth||!picture.naturalHeight)return false;
  const style=getComputedStyle(stage);
  const availableWidth=Math.max(1,stage.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
  const availableHeight=Math.max(1,stage.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom));
  const fitScale=Math.min(availableWidth/picture.naturalWidth,availableHeight/picture.naturalHeight);
  picture.style.width=`${picture.naturalWidth*fitScale}px`;
  picture.style.height=`${picture.naturalHeight*fitScale}px`;
  return true;
}

function showCompleteLightboxImage(){
  fitLightboxImage();
  setLightboxZoom(1,'fit');
}

function buildLightboxFilmstrip(){
  const strip=assetLightbox.querySelector('[data-lightbox-thumbs]');
  if(strip.children.length===demoGalleryImages.length)return;
  strip.replaceChildren();
  assetLightbox.querySelector('[data-lightbox-library-count]').textContent=String(demoGalleryImages.length);
  demoGalleryImages.forEach((image,index)=>{
    const button=document.createElement('button');
    button.className='asset-lightbox-thumb';
    button.type='button';
    button.dataset.lightboxThumb=image.id;
    button.title=`查看${image.title}`;
    button.setAttribute('aria-label',`查看${image.title}，第 ${index+1} 张`);
    const picture=document.createElement('img');
    picture.src=image.thumbnailSrc||image.previewSrc||image.src;
    picture.alt='';
    picture.loading='lazy';
    picture.decoding='async';
    picture.dataset.imageVariant='thumbnail';
    const number=document.createElement('span');
    number.textContent=String(index+1);
    button.append(picture,number);
    button.addEventListener('click',()=>goToLightboxIndex(index));
    strip.append(button);
  });
  bindVerticalGrab(strip);
}

function updateLightboxFilmstrip(id){
  assetLightbox.querySelectorAll('[data-lightbox-thumb]').forEach(button=>{
    button.setAttribute('aria-current',String(button.dataset.lightboxThumb===id));
  });
  const active=assetLightbox.querySelector(`[data-lightbox-thumb="${id}"]`);
  if(active)active.scrollIntoView({block:'center',inline:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}

function renderAssetLightbox(){
  const id=lightboxAssetIds[lightboxAssetIndex];
  const image=imageById(id);
  if(!image)return;
  assetLightbox.dataset.currentAsset=id;
  const picture=assetLightbox.querySelector('[data-lightbox-image]');
  picture.src=image.src;
  picture.alt=image.title;
  picture.decoding='async';
  picture.dataset.imageVariant='original';
  picture.onload=showCompleteLightboxImage;
  assetLightbox.querySelector('[data-lightbox-title]').textContent=image.title;
  assetLightbox.querySelector('[data-lightbox-count]').textContent=`${lightboxAssetIndex+1} / ${lightboxAssetIds.length}`;
  const links=usageEntries(id).map(entry=>entry.querySelector('.entry-title').textContent.trim());
  assetLightbox.querySelector('[data-lightbox-ctr]').textContent=`${image.ctr.toFixed(2)}%`;
  assetLightbox.querySelector('[data-lightbox-impressions]').textContent=new Intl.NumberFormat('zh-CN').format(image.impressions);
  assetLightbox.querySelector('[data-lightbox-time]').textContent=assetTimeMeta(image).label;
  assetLightbox.querySelector('[data-lightbox-product]').textContent=productScopeDetails[image.productScope]?.label||'尚未归类';
  assetLightbox.querySelector('[data-lightbox-note]').textContent=image.note||'暂无备注';
  let downloads=assetLightbox.querySelector('[data-asset-downloads]');
  if(!downloads){downloads=document.createElement('div');downloads.dataset.assetDownloads='';downloads.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:12px 0';assetLightbox.querySelector('[data-lightbox-note]').after(downloads);}
  downloads.replaceChildren();
  for(const [label,url] of [['下载成图',image.src],['下载源文件',image.sourceUrl],['下载本批压缩包',image.archiveUrl]]){
    if(typeof url!=='string'||!/^\/data\/(images|offline-assets)\//.test(url))continue;
    const link=document.createElement('a');link.textContent=label;link.href=url;link.download='';link.style.cssText='color:inherit;text-decoration:underline;font-size:13px';link.addEventListener('click',event=>event.stopPropagation());downloads.append(link);
  }
  const usage=assetLightbox.querySelector('[data-lightbox-usage]');
  usage.replaceChildren();
  if(links.length){
    links.forEach(link=>{
      const tag=document.createElement('span');
      tag.className='asset-lightbox-usage-tag';
      tag.textContent=link;
      usage.append(tag);
    });
  }else{
    usage.textContent='尚未分配';
  }
  const select=assetLightbox.querySelector('[data-lightbox-select]');
  const selected=selectedAssetIds.has(id);
  select.textContent=selected?'取消选择':'选择这张';
  select.setAttribute('aria-pressed',String(selected));
  updateLightboxFilmstrip(id);
  assetLightbox.querySelector('[data-lightbox-prev]').disabled=lightboxAssetIndex===0;
  assetLightbox.querySelector('[data-lightbox-next]').disabled=lightboxAssetIndex===lightboxAssetIds.length-1;
  lightboxMaxZoom=8;
  showCompleteLightboxImage();
  [lightboxAssetIds[lightboxAssetIndex-1],lightboxAssetIds[lightboxAssetIndex+1],lightboxAssetIds[lightboxAssetIndex+2]].filter(Boolean).forEach(neighborId=>{
    const neighbor=imageById(neighborId);
    if(neighbor){const preload=new Image();preload.src=neighbor.previewSrc||neighbor.src;}
  });
}

function openAssetLightbox(id){
  const image=imageById(id);
  if(!image)return;
  lightboxAssetIds=demoGalleryImages.map(item=>item.id);
  lightboxAssetIndex=Math.max(0,lightboxAssetIds.indexOf(id));
  lightboxPreviousFocus=document.activeElement;
  assetLightbox.dataset.filmstripCollapsed='false';
  assetLightbox.querySelector('[data-lightbox-filmstrip-toggle]').textContent='收起缩略图';
  buildLightboxFilmstrip();
  assetLightbox.hidden=false;
  if(!assetLightbox.open)assetLightbox.showModal();
  assetLightbox.classList.add('is-opening');
  clearTimeout(lightboxOpeningTimer);
  lightboxOpeningTimer=setTimeout(()=>assetLightbox.classList.remove('is-opening'),210);
  document.body.classList.add('asset-lightbox-open');
  renderAssetLightbox();
  assetLightbox.querySelector('[data-lightbox-close]').focus();
}

function closeAssetLightbox(){
  if(assetLightbox.open)assetLightbox.close();
  assetLightbox.hidden=true;
  assetLightbox.classList.remove('is-opening');
  assetLightbox.querySelector('[data-lightbox-stage]').classList.remove('is-switching-next','is-switching-prev');
  clearTimeout(lightboxOpeningTimer);
  clearTimeout(lightboxTransitionTimer);
  delete assetLightbox.dataset.currentAsset;
  document.body.classList.remove('asset-lightbox-open');
  if(lightboxPreviousFocus?.focus)lightboxPreviousFocus.focus();
}

function goToLightboxIndex(next){
  if(next<0||next>=lightboxAssetIds.length)return;
  if(next===lightboxAssetIndex)return;
  const direction=next>lightboxAssetIndex?1:-1;
  const stage=assetLightbox.querySelector('[data-lightbox-stage]');
  stage.classList.remove('is-switching-next','is-switching-prev');
  void stage.offsetWidth;
  stage.classList.add(direction>0?'is-switching-next':'is-switching-prev');
  clearTimeout(lightboxTransitionTimer);
  lightboxTransitionTimer=setTimeout(()=>stage.classList.remove('is-switching-next','is-switching-prev'),210);
  lightboxAssetIndex=next;
  renderAssetLightbox();
}

function moveAssetLightbox(direction){
  goToLightboxIndex(lightboxAssetIndex+direction);
}

function createAssetCard(image){
  const status=statusForAsset(image.id);
  const stateNames={pending:'未使用',used:'使用中',history:'已撤下',rejected:'不采用'};
  const productIdentity=productScopeDetails[image.productScope]||{code:'待归类',tone:'unassigned'};
  const card=document.createElement('article');
  card.className='asset-card';
  card.dataset.assetCard=image.id;
  card.dataset.assetId=image.id;
  card.dataset.productScope=image.productScope;
  card.dataset.productTone=productIdentity.tone;
  card.draggable=true;
  card.tabIndex=0;
  card.setAttribute('aria-selected',String(selectedAssetIds.has(image.id)));
  const visual=document.createElement('div');
  visual.className='asset-card-visual';
  visual.title='点击查看大图';
  const picture=document.createElement('img');
  picture.src=image.thumbnailSrc||image.src;
  picture.alt=image.title;
  picture.loading='lazy';
  picture.decoding='async';
  picture.width=480;
  picture.height=480;
  picture.dataset.imageVariant='thumbnail';
  const marker=document.createElement('button');
  marker.className='asset-select-marker';
  marker.type='button';
  marker.setAttribute('aria-label',`选择${image.title}`);
  marker.setAttribute('aria-pressed',String(selectedAssetIds.has(image.id)));
  marker.textContent=selectedAssetIds.has(image.id)?'✓':'';
  marker.addEventListener('click',event=>{event.stopPropagation();selectAssetWithGesture(image.id,event);});
  const state=document.createElement('span');
  state.className=`asset-state ${status}`;
  state.textContent=stateNames[status];
  visual.append(picture,marker,state);
  const copy=document.createElement('div');
  copy.className='asset-card-copy';
  copy.title='点击选择或取消选择';
  const title=document.createElement('b');
  title.textContent=image.title;
  const productCode=document.createElement('span');
  productCode.className='asset-product-code';
  productCode.dataset.assetProductCode='';
  productCode.textContent=productIdentity.code;
  const heading=document.createElement('div');
  heading.className='asset-card-heading';
  heading.append(title,productCode);
  const usage=document.createElement('div');
  usage.className='asset-usage';
  const entries=usageEntries(image.id);
  if(image.usageLabels?.length)image.usageLabels.forEach(entry=>{const badge=document.createElement('i');badge.textContent=entry.label;usage.append(badge);});
  else if(entries.length)entries.slice(0,2).forEach(entry=>{
    const badge=document.createElement('i');
    badge.textContent=entry.querySelector('.entry-title').textContent.trim();
    usage.append(badge);
  });
  else{
    const badge=document.createElement('i');
    badge.textContent=status==='history'?'保留历史记录':'尚未分配';
    usage.append(badge);
  }
  const metric=document.createElement('div');
  metric.className='asset-metric';
  metric.innerHTML=`<span>${status==='history'?'历史最佳':'参考点击率'}</span><strong>${image.ctr.toFixed(2)}%</strong>`;
  const metadata=document.createElement('div');metadata.className='asset-metadata';metadata.textContent=[image.metadata?.assetCategory||'待分类',image.metadata?.color||'未标颜色',image.metadata?.viewAngle||''].filter(Boolean).join(' · ');
  copy.append(heading,metadata,usage);if(image.ctr>0||image.impressions>0)copy.append(metric);
  card.append(visual,copy);
  card.addEventListener('click',event=>{
    if(event.target.closest('.asset-select-marker'))return;
    if(selectedAssetIds.size||event.shiftKey||event.ctrlKey||event.metaKey){
      event.preventDefault();
      selectAssetWithGesture(image.id,event);
      return;
    }
    openAssetLightbox(image.id);
  });
  card.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();
      if(selectedAssetIds.size)selectAssetWithGesture(image.id,event);else openAssetLightbox(image.id);
    }
    if(event.key===' '){event.preventDefault();selectAssetWithGesture(image.id,event);}
  });
  card.addEventListener('dragstart',event=>{
    if(!selectedAssetIds.has(image.id)){
      selectedAssetIds.clear();
      selectedAssetIds.add(image.id);
      lastSelectedAssetId=image.id;
      syncAssetSelectionVisuals();
    }
    const ids=[...selectedAssetIds];
    dragContext={assetIds:ids,sourceListing:null,sourceProductScope:image.productScope};
    event.dataTransfer?.setData('text/plain',ids.join(','));
    event.dataTransfer?.setData('application/x-ozero-library',JSON.stringify({spu:ozeroWorkbenchSpu,assetIds:ids}));
    if(event.dataTransfer)event.dataTransfer.effectAllowed='copyMove';
    card.classList.add('is-dragging');
    document.querySelector('[data-scope-board]')?.classList.add('is-reclassifying');
    showProductDropPalette(ids);
    createAssetDragGhost(ids.length,event);
  });
  card.addEventListener('dragend',()=>{card.classList.remove('is-dragging');dragContext=null;clearProductDropState();});
  return card;
}

function renderAssetLibrary(){
  const scopedImages=imagesForScope(currentLibraryScope);
  const statusCounts={all:scopedImages.length,pending:0,used:0,history:0,rejected:0};
  scopedImages.forEach(image=>{statusCounts[statusForAsset(image.id)]+=1;});
  Object.entries(statusCounts).forEach(([key,value])=>{
    const counter=document.querySelector(`[data-asset-count="${key}"]`);
    if(counter)counter.textContent=String(value);
  });
  const grid=document.querySelector('[data-asset-grid]');
  grid.replaceChildren();
  const filtered=scopedImages.filter(image=>currentAssetFilter==='all'||statusForAsset(image.id)===currentAssetFilter);
  const visible=filtered;
  if(!visible.length){
    const empty=document.createElement('div');
    empty.className='asset-empty';
    if(!scopedImages.length){
      empty.textContent=['all','leather','microfiber'].includes(currentLibraryScope)
        ?'该范围还没有图片，可以从“导入图片”添加。'
        :'该产品还没有图片，可以从“导入图片”添加。';
    }else{
      empty.textContent=currentAssetFilter==='rejected'?'还没有标记为“不采用”的图片。':'这里暂时没有图片。';
    }
    grid.append(empty);
  }else{
    const groups=new Map();
    visible.forEach(image=>{
      if(!groups.has(image.similarityKey))groups.set(image.similarityKey,[]);
      groups.get(image.similarityKey).push(image);
    });
    [...groups.entries()].forEach(([key,images])=>{
      images.forEach((image,imageIndex)=>{
        const card=createAssetCard(image);
        card.dataset.similarityGroup=key;
        card.dataset.similarityStart=String(imageIndex===0);
        grid.append(card);
      });
    });
  }
  updateSelectionSummary();
  if(window.OzeroGalleryWorkspace)window.OzeroGalleryWorkspace.decorate(document,scopedImages,ozeroWorkbenchSpu);
}

function createGalleryImageCard(image,index,listingKey){
  const card=document.createElement('article');
  card.className='gallery-thumb';
  card.dataset.assetId=image.id;
  card.draggable=true;
  card.title='可在本行拖动换位，也可拖到其他链接复用';
  const visual=document.createElement('div');
  visual.className='gallery-thumb-visual';
  const picture=document.createElement('img');
  picture.src=image.thumbnailSrc||image.src;
  picture.alt=image.title;
  picture.loading='lazy';
  picture.decoding='async';
  picture.width=480;
  picture.height=480;
  picture.dataset.imageVariant='thumbnail';
  visual.append(picture);
  const withdraw=document.createElement('button');
  withdraw.className='main-withdraw';
  withdraw.type='button';
  withdraw.dataset.withdraw='';
  withdraw.textContent='撤下';
  withdraw.addEventListener('click',event=>{event.stopPropagation();withdrawFromListing(listingKey,image.id);});
  visual.append(withdraw);
  if(image.hasLong){
    const longButton=document.createElement('button');
    longButton.className='main-long-companion';
    longButton.type='button';
    longButton.textContent='配套长图';
    longButton.addEventListener('click',event=>event.stopPropagation());
    visual.append(longButton);
  }
  visual.addEventListener('click',()=>openAssetLightbox(image.id));
  const caption=document.createElement('div');
  caption.className='gallery-thumb-cap';
  const title=document.createElement('b');
  title.textContent=image.title;
  const note=document.createElement('span');
  note.textContent=`顺序 ${String(index+1).padStart(2,'0')} · ${image.note}`;
  caption.append(title,note);
  const controls=document.createElement('div');
  controls.className='main-test-controls';
  const tested=document.createElement('button');
  tested.className='main-tested-toggle';
  tested.type='button';
  tested.setAttribute('aria-pressed','false');
  tested.textContent='未测图';
  tested.addEventListener('click',event=>{
    event.stopPropagation();
    const next=tested.getAttribute('aria-pressed')!=='true';
    tested.setAttribute('aria-pressed',String(next));
    tested.classList.toggle('tested',next);
    tested.textContent=next?'已测图':'未测图';
  });
  const ctr=document.createElement('label');
  ctr.className='main-ctr-field';
  ctr.innerHTML=`<span>点击率</span><input type="number" min="0" max="100" step="0.01" inputmode="decimal" aria-label="${image.title}点击率" value="${image.ctr.toFixed(2)}"><b>%</b>`;
  controls.append(tested,ctr);
  card.append(visual,caption,controls);
  card.addEventListener('dragstart',event=>{
    dragContext={assetIds:[image.id],sourceListing:listingKey};
    event.dataTransfer?.setData('text/plain',image.id);
    if(event.dataTransfer)event.dataTransfer.effectAllowed='copyMove';
    card.classList.add('is-dragging');
  });
  card.addEventListener('dragend',()=>{card.classList.remove('is-dragging');dragContext=null;});
  card.addEventListener('dragover',event=>{event.preventDefault();event.stopPropagation();});
  card.addEventListener('drop',event=>{
    event.preventDefault();event.stopPropagation();
    handleTrackDrop(listingKey,image.id,event.dataTransfer);
  });
  return card;
}

function bindHorizontalGrab(element){
  if(element.dataset.grabScrollBound==='true')return;
  element.dataset.grabScrollBound='true';
  let activePointer=null;
  let startX=0;
  let startScrollLeft=0;
  const finish=event=>{
    if(activePointer===null||event.pointerId!==activePointer)return;
    try{element.releasePointerCapture(activePointer);}catch{}
    activePointer=null;
    element.classList.remove('is-panning');
  };
  element.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='mouse'||event.button!==0||event.target!==element)return;
    activePointer=event.pointerId;
    startX=event.clientX;
    startScrollLeft=element.scrollLeft;
    try{element.setPointerCapture(activePointer);}catch{}
    element.classList.add('is-panning');
  });
  element.addEventListener('pointermove',event=>{
    if(activePointer===null||event.pointerId!==activePointer)return;
    element.scrollLeft=startScrollLeft-(event.clientX-startX);
  });
  element.addEventListener('pointerup',finish);
  element.addEventListener('pointercancel',finish);
}

function bindVerticalGrab(element){
  if(element.dataset.grabVerticalBound==='true')return;
  element.dataset.grabVerticalBound='true';
  let activePointer=null;
  let startY=0;
  let startScrollTop=0;
  const finish=event=>{
    if(activePointer===null||event.pointerId!==activePointer)return;
    try{element.releasePointerCapture(activePointer);}catch{}
    activePointer=null;
    element.classList.remove('is-panning');
  };
  element.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='mouse'||event.button!==0||event.target!==element)return;
    activePointer=event.pointerId;
    startY=event.clientY;
    startScrollTop=element.scrollTop;
    try{element.setPointerCapture(activePointer);}catch{}
    element.classList.add('is-panning');
  });
  element.addEventListener('pointermove',event=>{
    if(activePointer===null||event.pointerId!==activePointer)return;
    element.scrollTop=startScrollTop-(event.clientY-startY);
  });
  element.addEventListener('pointerup',finish);
  element.addEventListener('pointercancel',finish);
}

function handleTrackDrop(listingKey,beforeId,transfer){
  const transferred=(transfer?.getData('text/plain')||'').split(',').filter(Boolean);
  const ids=(dragContext?.assetIds?.length?dragContext.assetIds:transferred).filter(id=>imageById(id));
  if(!ids.length)return;
  const previous=snapshotGalleryState();
  const target=[...(galleryAssignments[listingKey]||[])].filter(id=>!ids.includes(id));
  const insertAt=beforeId?Math.max(0,target.indexOf(beforeId)):target.length;
  target.splice(insertAt<0?target.length:insertAt,0,...ids.filter(id=>!target.includes(id)));
  galleryAssignments[listingKey]=target;
  ids.forEach(id=>{withdrawnAssetIds.delete(id);rejectedAssetIds.delete(id);});
  selectedAssetIds.clear();
  syncGalleryTracks();
  showUndo(`已将 ${ids.length} 张图片放入该商品链接`,()=>restoreGalleryState(previous));
}

function withdrawFromListing(listingKey,id){
  const previous=snapshotGalleryState();
  galleryAssignments[listingKey]=(galleryAssignments[listingKey]||[]).filter(assetId=>assetId!==id);
  if(!usageEntries(id).length)withdrawnAssetIds.add(id);
  selectedAssetIds.delete(id);
  syncGalleryTracks();
  showUndo(`已撤下“${imageById(id)?.title||'图片'}”，历史点击率仍保留`,()=>restoreGalleryState(previous));
}

function syncGalleryTracks(){
  const container=document.querySelector('[data-gallery-tracks]');
  container.replaceChildren();
  listingEntries().forEach((entry,index)=>{
    const key=entry.dataset.demoListing;
    if(!galleryAssignments[key])galleryAssignments[key]=[];
    const title=entry.querySelector('.entry-title').textContent.trim();
    const price=entry.dataset.savedPrice||entry.querySelector('[name="price"]')?.value.trim()||'待补';
    const currency=entry.dataset.currency==='$'?'美元':'人民币';
    const track=document.createElement('div');
    track.className='gallery-track-row';
    track.dataset.galleryTrack=key;
    const label=document.createElement('div');
    label.className='gallery-row-label';
    const strong=document.createElement('strong');
    const letter=document.createElement('span');
    letter.className='gallery-row-letter';
    letter.textContent=String.fromCharCode(65+(index%26));
    strong.append(letter,document.createTextNode(title));
    const small=document.createElement('small');
    small.textContent=`${currency} ${price} · ${galleryAssignments[key].length} 张主图`;
    label.append(strong,small);
    const strip=document.createElement('div');
    strip.className='gallery-strip';
    strip.dataset.galleryDropzone=key;
    strip.addEventListener('dragover',event=>{event.preventDefault();strip.classList.add('is-drag-over');});
    strip.addEventListener('dragleave',event=>{if(!strip.contains(event.relatedTarget))strip.classList.remove('is-drag-over');});
    strip.addEventListener('drop',event=>{
      event.preventDefault();
      strip.classList.remove('is-drag-over');
      handleTrackDrop(key,null,event.dataTransfer);
    });
    bindHorizontalGrab(strip);
    galleryAssignments[key].forEach((id,imageIndex)=>{
      const image=imageById(id);
      if(image)strip.append(createGalleryImageCard(image,imageIndex,key));
    });
    if(!galleryAssignments[key].length){
      const empty=document.createElement('div');
      empty.className='gallery-empty';
      empty.dataset.trackEmpty='';
      empty.innerHTML='<b>＋</b><strong>拖到这里成为主图</strong><span>可以一次放入一组</span>';
      strip.append(empty);
    }
    track.append(label,strip);
    container.append(track);
  });
  const count=listingEntries().length;
  const actualCount=listingEntries().filter(entry=>entry.dataset.preset!=='true').length;
  const counter=document.querySelector('[data-gallery-count]');counter.textContent=String(actualCount);
  counter.parentElement.replaceChildren(document.createTextNode('主图按商品链接分别维护 · 已建立 '),counter,document.createTextNode(` 条链接${count>actualCount?` · ${count-actualCount} 个待设置位置`:''}`));
  renderAssetLibrary();
}

function refreshCounts(){
  document.querySelectorAll('[data-filter]').forEach(button=>{
    const count=button.dataset.filter==='all'?listingEntries().length:document.querySelectorAll(`[data-platform-group="${button.dataset.filter}"] [data-demo-listing]`).length;
    button.querySelector('b').textContent=String(count);
  });
  document.querySelectorAll('[data-platform-group]').forEach(group=>{
    const count=group.querySelectorAll('[data-demo-listing]').length;
    group.querySelector('.platform-heading span').textContent=`${count} 个位置`;
    group.hidden=count===0;
  });
}

function hideUndo(){
  clearInterval(undoTimer);
  undoTimer=null;
  undoAction=null;
  undoBar.hidden=true;
}

function showUndo(message,action){
  clearInterval(undoTimer);
  undoAction=action;
  undoRemaining=5000;
  undoLastTick=Date.now();
  undoPaused=false;
  undoBar.querySelector('[data-undo-message]').textContent=message;
  undoBar.querySelector('[data-undo-countdown]').textContent='5';
  undoBar.hidden=false;
  undoTimer=setInterval(()=>{
    const now=Date.now();
    if(!undoPaused)undoRemaining-=now-undoLastTick;
    undoLastTick=now;
    undoBar.querySelector('[data-undo-countdown]').textContent=String(Math.max(1,Math.ceil(undoRemaining/1000)));
    if(undoRemaining<=0)hideUndo();
  },100);
}

function removeEntry(entry,offerUndo=true){
  const parent=entry.parentNode;
  const next=entry.nextSibling;
  const title=entry.querySelector('.entry-title').textContent.trim();
  const isListing=entry.hasAttribute('data-demo-listing');
  entry.remove();
  syncGalleryTracks();
  refreshCounts();
  updateMarket();
  if(offerUndo)showUndo(`已删除“${title}”${isListing?'及对应主图轨道':''}`,()=>{
    parent.insertBefore(entry,next);
    syncGalleryTracks();refreshCounts();updateMarket();
  });
}

function saveEntry(entry){
  clearError(entry);
  const titleInput=entry.querySelector('[name="title"]');
  const priceInput=entry.querySelector('[name="price"]');
  const urlInput=entry.querySelector('[name="url"]');
  const price=Number(priceInput.value);
  const url=urlInput.value.trim();
  const title=titleInput.value.trim();
  const error=entry.querySelector('[data-error]');
  if(!title||!Number.isFinite(price)||price<=0||!validLink(url)){
    if(!title)titleInput.setAttribute('aria-invalid','true');
    if(!Number.isFinite(price)||price<=0)priceInput.setAttribute('aria-invalid','true');
    if(!validLink(url))urlInput.setAttribute('aria-invalid','true');
    error.textContent='请保留链接名称，并填写有效价格和商品链接。';
    error.hidden=false;
    return;
  }
  entry.dataset.savedPrice=String(price);
  entry.dataset.savedUrl=url;
  entry.querySelector('.entry-title').textContent=title;
  entry.classList.add('is-complete');
  entry.querySelector('[data-status]').textContent='已填写';
  const priceView=entry.querySelector('[data-price-view]');
  priceView.textContent=`${entry.dataset.currency} ${price.toFixed(2)}`;
  priceView.classList.remove('pending');
  updateOpenLink(entry);
  closeAll();
  updateMarket();
  syncGalleryTracks();
}

function wireEntry(entry){
  if(entry.dataset.wired==='true')return;
  entry.dataset.wired='true';
  createEntryControls(entry);
  entry.querySelector('.entry-summary').addEventListener('click',()=>openEntry(entry));
  entry.querySelector('[data-open-link]').addEventListener('click',event=>{
    if(entry.querySelector('[data-open-link]').getAttribute('aria-disabled')!=='true')return;
    event.preventDefault();
    if(!entry.classList.contains('is-open'))openEntry(entry,'url');
    else entry.querySelector('[name="url"]')?.focus();
  });
  entry.querySelector('[data-cancel]').addEventListener('click',()=>closeAll());
  entry.querySelector('[data-save]').addEventListener('click',()=>saveEntry(entry));
  entry.querySelector('[data-delete]').addEventListener('click',()=>removeEntry(entry));
  entry.querySelector('.editor-card').addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();saveEntry(entry);}
    if(event.key==='Escape'){event.preventDefault();closeAll();}
  });
  updateOpenLink(entry);
}

function ensurePlatformGroup(platform){
  let group=document.querySelector(`[data-platform-group="${platform}"]`);
  if(group)return group;
  const details=platformDetails(platform);
  group=document.createElement('div');
  group.className='platform-group';
  group.dataset.platformGroup=platform;
  group.innerHTML=`<div class="platform-heading"><b>${details.heading}</b><span>0 个位置</span></div>`;
  document.querySelector('.link-groups').append(group);
  const filter=document.createElement('button');
  filter.className='filter-button';
  filter.type='button';
  filter.dataset.filter=platform;
  filter.innerHTML=`${details.heading} <b>0</b>`;
  document.querySelector('.filter-row').append(filter);
  wireFilter(filter);
  return group;
}

function nextListingTitle(platform,group){
  const details=platformDetails(platform);
  const number=group.querySelectorAll('[data-demo-listing]').length+1;
  return `${details.title} ${String(number).padStart(2,'0')}`;
}

function createListing(url){
  const platform=platformFromLink(url);
  const details=platformDetails(platform);
  const group=ensurePlatformGroup(platform);
  const key=`added-listing-${Date.now()}-${++entrySequence}`;
  const title=nextListingTitle(platform,group);
  const entry=document.createElement('article');
  entry.className='entry';
  entry.dataset.entry=key;
  entry.dataset.demoListing=key;
  entry.dataset.currency=details.currency;
  entry.dataset.savedUrl=url;
  entry.innerHTML=`
    <button class="entry-summary" type="button" aria-expanded="false">
      <span class="letter ${details.letterClass}">${String.fromCharCode(65+(group.querySelectorAll('[data-demo-listing]').length%26))}</span>
      <span class="entry-main"><span class="entry-title"></span><span class="entry-meta"><i class="status-dot"></i><span data-status>还差价格</span></span></span>
      <span class="entry-price pending" data-price-view>价格待补</span><i class="chevron"></i>
    </button>
    <div class="entry-editor" data-entry-editor><div class="entry-editor-inner"><div class="editor-card">
      <label class="field"><span>销售价格</span><input name="price" inputmode="decimal" placeholder="输入销售价格"></label>
      <label class="field"><span>商品链接</span><input name="url" inputmode="url"></label>
      <div class="editor-actions"><button class="action primary" type="button" data-save>完成</button><button class="action" type="button" data-cancel>取消</button></div>
      <p class="editor-error" data-error hidden></p>
    </div></div></div>`;
  entry.querySelector('.entry-title').textContent=title;
  entry.querySelector('[name="url"]').value=url;
  group.append(entry);
  wireEntry(entry);
  syncGalleryTracks();
  refreshCounts();
  openEntry(entry,'price');
  return entry;
}

function extractLinks(text){
  return [...new Set(String(text||'').split(/\s+/).map(value=>value.trim()).filter(validLink))];
}

function addLinks(urls){
  const created=urls.map(createListing);
  showUndo(`已新增 ${created.length} 条商品链接，并建立 ${created.length} 条主图轨道`,()=>{
    created.forEach(entry=>entry.remove());
    syncGalleryTracks();refreshCounts();
  });
}

function showAddPanel(note='没有读取到链接，请直接粘贴。'){
  addPanel.hidden=false;
  addPanel.querySelector('[data-add-note]').textContent=note;
  setTimeout(()=>addPanel.querySelector('[name="new-url"]').focus(),40);
}

async function startAddingListing(){
  addButton.disabled=true;
  try{
    const text=await navigator.clipboard?.readText();
    const links=extractLinks(text);
    if(links.length){addLinks(links);addPanel.hidden=true;return;}
  }catch{}
  finally{addButton.disabled=false;}
  showAddPanel();
}

function wireFilter(button){
  button.addEventListener('click',()=>{
    document.querySelectorAll('[data-filter]').forEach(item=>item.classList.toggle('active',item===button));
    document.querySelectorAll('[data-platform-group]').forEach(group=>{group.hidden=button.dataset.filter!=='all'&&button.dataset.filter!==group.dataset.platformGroup;});
    closeAll();
  });
}

renderProductScopeBoard();
renderProductDropPalette();
bindProductScopeDropTargets();
const initialScopeButton=document.querySelector('[data-product-scope="current"]');
document.querySelectorAll('[data-product-family]').forEach(family=>family.classList.toggle('contains-active',family.contains(initialScopeButton)));

document.querySelector('[data-add-product-relation]').addEventListener('click',event=>openRelationshipManager(event.currentTarget,'add'));
document.querySelector('[data-manage-product-relations]').addEventListener('click',event=>openRelationshipManager(event.currentTarget,'manage'));
relationshipManager.querySelector('[data-relationship-back]').addEventListener('click',()=>{
  if(relationshipDraft.step<=1)return;
  relationshipDraft.step-=1;
  if(relationshipDraft.step===1)relationshipDraft={step:1,kind:'',seriesScope:'',parentCode:'',color:null};
  else if(relationshipDraft.step===2)relationshipDraft.color=null;
  renderRelationshipFlow();
});
document.querySelectorAll('[data-close-product-relationship-manager]').forEach(button=>button.addEventListener('click',()=>{
  relationshipManager.hidden=true;
  relationshipTrigger?.focus();
}));
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!relationshipManager.hidden){
    relationshipManager.hidden=true;
    relationshipTrigger?.focus();
  }
  if(event.key==='Escape'&&assetLightbox.hidden&&selectedAssetIds.size){
    event.preventDefault();
    clearAssetSelection();
  }
});

document.querySelectorAll('[data-asset-filter]').forEach(button=>{
  button.addEventListener('click',()=>{
    currentAssetFilter=button.dataset.assetFilter;
    selectedAssetIds.clear();
    document.querySelectorAll('[data-asset-filter]').forEach(item=>item.classList.toggle('active',item===button));
    renderAssetLibrary();
  });
});

document.querySelectorAll('[data-product-scope]').forEach(button=>{
  button.addEventListener('click',()=>{
    selectedAssetIds.clear();
    lastSelectedAssetId=null;
    activateProductScope(button.dataset.productScope);
    renderAssetLibrary();
  });
});

document.querySelector('[data-select-visible]').addEventListener('click',()=>{
  document.querySelectorAll('[data-asset-card]:not([hidden])').forEach(card=>selectedAssetIds.add(card.dataset.assetId));
  renderAssetLibrary();
});
document.querySelector('[data-clear-selection]').addEventListener('click',()=>{
  clearAssetSelection();
});
document.querySelector('[data-toggle-library]').addEventListener('click',event=>{
  const body=document.querySelector('[data-asset-library-body]');
  body.hidden=!body.hidden;
  event.currentTarget.textContent=body.hidden?'展开图库':'收起图库';
});
document.querySelector('[data-import-assets]').addEventListener('click',event=>{
  const button=event.currentTarget;
  const original='＋ 导入图片';
  button.textContent='导入时记录系统时间，不修改原照片';
  setTimeout(()=>{button.textContent=original;},1800);
});

assetLightbox.querySelector('[data-lightbox-close]').addEventListener('click',closeAssetLightbox);
assetLightbox.querySelector('[data-lightbox-prev]').addEventListener('click',()=>moveAssetLightbox(-1));
assetLightbox.querySelector('[data-lightbox-next]').addEventListener('click',()=>moveAssetLightbox(1));
assetLightbox.querySelector('[data-lightbox-filmstrip-toggle]').addEventListener('click',event=>{
  const collapsed=assetLightbox.dataset.filmstripCollapsed!=='true';
  assetLightbox.dataset.filmstripCollapsed=String(collapsed);
  event.currentTarget.textContent=collapsed?'展开缩略图':'收起缩略图';
  requestAnimationFrame(showCompleteLightboxImage);
});
assetLightbox.querySelector('[data-lightbox-zoom-out]').addEventListener('click',()=>setLightboxZoom(lightboxZoom-.5));
assetLightbox.querySelector('[data-lightbox-zoom-reset]').addEventListener('click',showCompleteLightboxImage);
assetLightbox.querySelector('[data-lightbox-complete]').addEventListener('click',showCompleteLightboxImage);
assetLightbox.querySelector('[data-lightbox-zoom-in]').addEventListener('click',()=>setLightboxZoom(lightboxZoom+.5));
assetLightbox.querySelector('[data-lightbox-select]').addEventListener('click',()=>{
  const id=lightboxAssetIds[lightboxAssetIndex];
  toggleAssetSelection(id);
  renderAssetLightbox();
});
const lightboxPicture=assetLightbox.querySelector('[data-lightbox-image]');
lightboxPicture.addEventListener('pointerdown',event=>{
  if(event.button!==0||lightboxZoom<=1)return;
  event.preventDefault();
  lightboxPanPointer=event.pointerId;
  lightboxPanStartX=event.clientX;
  lightboxPanStartY=event.clientY;
  lightboxPanOriginX=lightboxPanX;
  lightboxPanOriginY=lightboxPanY;
  lightboxPanMoved=false;
  assetLightbox.querySelector('[data-lightbox-stage]').classList.add('is-panning');
  try{lightboxPicture.setPointerCapture(event.pointerId);}catch{}
});
lightboxPicture.addEventListener('pointermove',event=>{
  if(lightboxPanPointer!==event.pointerId)return;
  const deltaX=event.clientX-lightboxPanStartX;
  const deltaY=event.clientY-lightboxPanStartY;
  if(Math.abs(deltaX)+Math.abs(deltaY)>3)lightboxPanMoved=true;
  setLightboxPan(lightboxPanOriginX+deltaX,lightboxPanOriginY+deltaY);
});
function finishLightboxPan(event){
  if(lightboxPanPointer!==event.pointerId)return;
  lightboxPanPointer=null;
  assetLightbox.querySelector('[data-lightbox-stage]').classList.remove('is-panning');
}
lightboxPicture.addEventListener('pointerup',finishLightboxPan);
lightboxPicture.addEventListener('pointercancel',finishLightboxPan);
lightboxPicture.addEventListener('click',()=>{
  if(lightboxPanMoved){lightboxPanMoved=false;return;}
  if(lightboxZoom===1)setLightboxZoom(2);else showCompleteLightboxImage();
});
assetLightbox.addEventListener('click',event=>{if(event.target===assetLightbox)closeAssetLightbox();});
assetLightbox.addEventListener('cancel',event=>{event.preventDefault();closeAssetLightbox();});
document.addEventListener('keydown',event=>{
  if(assetLightbox.hidden)return;
  if(event.key==='Escape'){event.preventDefault();closeAssetLightbox();}
  if(event.key==='ArrowLeft'){event.preventDefault();moveAssetLightbox(-1);}
  if(event.key==='ArrowRight'){event.preventDefault();moveAssetLightbox(1);}
  if(event.key==='+'||event.key==='='){event.preventDefault();setLightboxZoom(lightboxZoom+.5);}
  if(event.key==='-'){event.preventDefault();setLightboxZoom(lightboxZoom-.5);}
});

allEntries().forEach(wireEntry);
document.querySelectorAll('[data-filter]').forEach(wireFilter);
syncGalleryTracks();
refreshCounts();

addButton.addEventListener('click',startAddingListing);
document.querySelector('[data-cancel-add]').addEventListener('click',()=>{addPanel.hidden=true;addButton.disabled=false;});
document.querySelector('[data-confirm-add]').addEventListener('click',()=>{
  const input=addPanel.querySelector('[name="new-url"]');
  const links=extractLinks(input.value);
  if(!links.length){input.setAttribute('aria-invalid','true');addPanel.querySelector('[data-add-note]').textContent='请粘贴以 http:// 或 https:// 开头的商品链接。';return;}
  input.removeAttribute('aria-invalid');
  addLinks(links);
  input.value='';
  addPanel.hidden=true;
  addButton.disabled=false;
});

document.querySelector('[data-undo]').addEventListener('click',()=>{
  if(!undoAction)return;
  const action=undoAction;
  hideUndo();
  action();
});
undoBar.addEventListener('pointerenter',()=>{undoPaused=true;});
undoBar.addEventListener('pointerleave',()=>{undoPaused=false;undoLastTick=Date.now();});
undoBar.addEventListener('focusin',()=>{undoPaused=true;});
undoBar.addEventListener('focusout',()=>{undoPaused=false;undoLastTick=Date.now();});

document.querySelector('[data-cost-trigger]').addEventListener('click',()=>{
  const opening=!costBox.classList.contains('is-open');
  closeAll(opening?costBox:null);
  costBox.classList.toggle('is-open',opening);
  document.querySelector('[data-cost-trigger]').setAttribute('aria-expanded',String(opening));
  if(opening)setTimeout(()=>document.querySelector('[data-cost-input]').focus(),180);
});
document.querySelector('[data-cost-cancel]').addEventListener('click',()=>closeAll());
document.querySelector('[data-cost-save]').addEventListener('click',()=>{
  const input=document.querySelector('[data-cost-input]');
  const error=document.querySelector('[data-cost-error]');
  productionCost=Number(input.value);
  if(!Number.isFinite(productionCost)||productionCost<=0){
    input.setAttribute('aria-invalid','true');error.textContent='请输入大于 0 的成本。';error.hidden=false;productionCost=0;return;
  }
  input.removeAttribute('aria-invalid');error.hidden=true;
  document.querySelector('[data-cost-view]').textContent=`¥ ${productionCost.toFixed(2)}`;
  closeAll();updateMarket();
});

document.querySelector('[data-reset]').addEventListener('click',()=>{
  allEntries().filter(entry=>!initialEntryKeys.has(entry.dataset.entry)).forEach(entry=>entry.remove());
  allEntries().forEach(entry=>{
    entry.querySelector('[name="title"]').value=entry.dataset.initialTitle;
    entry.querySelector('.entry-title').textContent=entry.dataset.initialTitle;
    entry.querySelector('[name="price"]').value='';
    entry.querySelector('[name="url"]').value='';
    delete entry.dataset.savedPrice;delete entry.dataset.savedUrl;
    entry.classList.remove('is-complete','is-open');
    entry.querySelector('[data-status]').textContent='等待填写';
    const priceView=entry.querySelector('[data-price-view]');priceView.textContent='价格待补';priceView.classList.add('pending');
    entry.querySelector('.entry-summary').setAttribute('aria-expanded','false');clearError(entry);updateOpenLink(entry);
  });
  productionCost=0;document.querySelector('[data-cost-input]').value='';document.querySelector('[data-cost-view]').textContent='待补';
  galleryAssignments=Object.fromEntries(Object.entries(initialGalleryAssignments).map(([key,value])=>[key,[...value]]));
  withdrawnAssetIds=new Set(['asset-17','asset-18']);
  rejectedAssetIds=new Set();
  selectedAssetIds=new Set();
  lastSelectedAssetId=null;
  demoGalleryImages.forEach(image=>{image.productScope=initialProductScopes[image.id];});
  currentAssetFilter='all';
  currentLibraryScope='current';
  document.querySelectorAll('[data-asset-filter]').forEach(button=>button.classList.toggle('active',button.dataset.assetFilter==='all'));
  document.querySelectorAll('[data-product-scope]').forEach(button=>{
    const active=button.dataset.productScope==='current';
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });
  updateScopeSummary('current');
  const resetScopeButton=document.querySelector('[data-product-scope="current"]');
  document.querySelectorAll('[data-product-family]').forEach(family=>family.classList.toggle('contains-active',family.contains(resetScopeButton)));
  document.querySelector('[data-asset-library-body]').hidden=false;
  document.querySelector('[data-toggle-library]').textContent='收起图库';
  document.querySelectorAll('[data-filter]').forEach(button=>button.classList.toggle('active',button.dataset.filter==='all'));
  document.querySelectorAll('[data-platform-group]').forEach(group=>group.hidden=false);
  addPanel.hidden=true;addButton.disabled=false;hideUndo();syncGalleryTracks();refreshCounts();
  const first=allEntries()[0];first.classList.add('is-open');first.querySelector('.entry-summary').setAttribute('aria-expanded','true');updateMarket();
});

let ozeroWorkbenchApplying=false;
let ozeroWorkbenchSpu='';
function ozeroWorkbenchPostHeight(){
  if(window.parent===window)return;
  window.parent.postMessage({type:'ozero-business-section-height',height:document.documentElement.scrollHeight},'*');
}
function ozeroWorkbenchNotify(){
  if(ozeroWorkbenchApplying)return;
  const state={spu:ozeroWorkbenchSpu,productionCost,listings:listingEntries().map(entry=>({id:entry.dataset.demoListing,preset:entry.dataset.preset==='true',name:entry.querySelector('.entry-title')?.textContent.trim()||'',channel:entry.dataset.currency==='$'?'AMZ':'TB',currency:entry.dataset.currency==='$'?'USD':'CNY',price:entry.dataset.savedPrice||entry.querySelector('[name="price"]')?.value.trim()||'',url:entry.dataset.savedUrl||entry.querySelector('[name="url"]')?.value.trim()||''})),competitors:[...document.querySelectorAll('[data-demo-competitor]')].map(entry=>({id:entry.dataset.demoCompetitor,preset:entry.dataset.preset==='true',name:entry.querySelector('.entry-title')?.textContent.trim()||'',product:entry.dataset.productName||'',price:entry.dataset.savedPrice||entry.querySelector('[name="price"]')?.value.trim()||'',url:entry.dataset.savedUrl||entry.querySelector('[name="url"]')?.value.trim()||''})),productScopes:Object.fromEntries(demoGalleryImages.map(image=>[image.id,image.productScope])),assignments:Object.fromEntries(Object.entries(galleryAssignments).map(([key,value])=>[key,[...value]])),assets:demoGalleryImages.map(image=>({id:image.id,ctr:image.ctr,impressions:image.impressions})),withdrawnAssetIds:[...withdrawnAssetIds],rejectedAssetIds:[...rejectedAssetIds],relationshipAction:pendingRelationshipAction};
  window.__ozeroBusinessSectionEmit?.(state);
  requestAnimationFrame(ozeroWorkbenchPostHeight);
}
function ozeroWorkbenchCompetitorEntry(row,index){
  const entry=document.createElement('article');
  entry.className='competitor entry';entry.dataset.entry=row.id;entry.dataset.demoCompetitor=row.id;entry.dataset.preset=String(!!row.preset);entry.dataset.currency='¥';entry.dataset.productName=row.product||'';
  entry.innerHTML=`<button class="entry-summary" type="button" aria-expanded="false"><span class="entry-main"><span class="entry-title"></span><span class="entry-meta"><i class="status-dot"></i><span data-status>等待填写</span></span></span><span class="entry-price pending" data-price-view>价格待补</span><i class="chevron"></i></button><div class="entry-editor" data-entry-editor><div class="entry-editor-inner"><div class="editor-card"><label class="field"><span>同行售价</span><input name="price" inputmode="decimal" placeholder="输入看到的售价"></label><label class="field"><span>商品链接</span><input name="url" inputmode="url" placeholder="粘贴同行商品页面地址"></label><div class="editor-actions"><button class="action primary" type="button" data-save>完成</button><button class="action" type="button" data-cancel>取消</button></div><p class="editor-error" data-error hidden></p></div></div></div>`;
  entry.querySelector('.entry-title').textContent=row.name||`同行产品 ${index+1}`;wireEntry(entry);entry.dataset.initialTitle=row.name||`同行产品 ${index+1}`;const titleInput=entry.querySelector('[name="title"]');if(titleInput)titleInput.value=entry.dataset.initialTitle;entry.querySelector('[name="price"]').value=row.price||'';entry.querySelector('[name="url"]').value=row.url||'';
  if(Number(row.price)>0)entry.dataset.savedPrice=String(row.price);if(validLink(row.url||''))entry.dataset.savedUrl=row.url;if(Number(row.price)>0&&validLink(row.url||'')){entry.classList.add('is-complete');entry.querySelector('[data-status]').textContent='已填写';const view=entry.querySelector('[data-price-view]');view.textContent=`¥ ${Number(row.price).toFixed(2)}`;view.classList.remove('pending');}updateOpenLink(entry);return entry;
}
function ozeroWorkbenchListingEntry(row,index){
  const fake=row.channel==='AMZ'?`https://www.amazon.com/ozero-${index}`:`https://detail.tmall.com/item-${index}`;
  const entry=createListing(validLink(row.url||'')?row.url:fake);entry.dataset.entry=row.id;entry.dataset.demoListing=row.id;entry.dataset.preset=String(!!row.preset);entry.dataset.currency=row.channel==='AMZ'?'$':'¥';entry.dataset.initialTitle=row.name||`商品链接 ${index+1}`;entry.querySelector('.entry-title').textContent=entry.dataset.initialTitle;entry.querySelector('[name="title"]').value=entry.dataset.initialTitle;entry.querySelector('[name="price"]').value=row.price||'';entry.querySelector('[name="url"]').value=row.url||'';
  delete entry.dataset.savedPrice;delete entry.dataset.savedUrl;if(Number(row.price)>0)entry.dataset.savedPrice=String(row.price);if(validLink(row.url||''))entry.dataset.savedUrl=row.url;if(Number(row.price)>0&&validLink(row.url||'')){entry.classList.add('is-complete');entry.querySelector('[data-status]').textContent='已填写';const view=entry.querySelector('[data-price-view]');view.textContent=`${entry.dataset.currency} ${Number(row.price).toFixed(2)}`;view.classList.remove('pending');}else{entry.classList.remove('is-complete');entry.querySelector('[data-status]').textContent=row.price?'还差链接':'等待填写';const view=entry.querySelector('[data-price-view]');view.textContent=row.price?`${entry.dataset.currency} ${Number(row.price).toFixed(2)}`:'价格待补';view.classList.toggle('pending',!row.price);}updateOpenLink(entry);return entry;
}
window.ozeroApplyWorkbenchData=function(data){
  if(!data)return;ozeroWorkbenchApplying=true;ozeroWorkbenchSpu=data.spu||'';
  try{
    document.querySelector('.demo-product b').textContent=data.spu||'';document.querySelector('.demo-product span').textContent=data.productName||'';document.querySelector('.asset-kicker').textContent=`${data.spu||''} · 产品素材库`;
    const pendingLabel=document.querySelector('[data-asset-filter="pending"]');if(pendingLabel?.firstChild?.nodeType===3)pendingLabel.firstChild.textContent='未使用 ';
    const guide=document.querySelector('.asset-guide');if(guide)guide.textContent='上传原图 → 按类别和颜色整理 → 拖到下方链接用途区。原图始终保留在产品图库；每个使用位置都可以单独移除和撤销。';
    document.querySelector('.link-groups').replaceChildren();document.querySelector('.filter-row').innerHTML='<button class="filter-button active" type="button" data-filter="all">全部 <b>0</b></button>';
    galleryAssignments=Object.fromEntries(Object.entries(data.assignments||{}).map(([key,value])=>[key,[...value]]));
    (data.listings||[]).forEach((row,index)=>ozeroWorkbenchListingEntry(row,index));closeAll();document.querySelectorAll('[data-filter]').forEach(wireFilter);
    const competitorList=document.querySelector('.competitor-list');competitorList.replaceChildren();(data.competitors||[]).forEach((row,index)=>competitorList.append(ozeroWorkbenchCompetitorEntry(row,index)));
    productionCost=Number(data.productionCost)||0;document.querySelector('[data-cost-input]').value=productionCost||'';document.querySelector('[data-cost-view]').textContent=productionCost?`¥ ${productionCost.toFixed(2)}`:'待补';
    demoGalleryImages.splice(0,demoGalleryImages.length,...(data.assets||[]).map(image=>({...image,thumbnailSrc:image.thumbnailSrc||image.src,previewSrc:image.previewSrc||image.src,ctr:Number(image.ctr)||0,impressions:Number(image.impressions)||0,productScope:image.productScope||data.currentScope,similarityKey:image.similarityKey||image.id})));
    Object.keys(productScopeDetails).forEach(key=>delete productScopeDetails[key]);Object.assign(productScopeDetails,data.scopeDetails||{});Object.keys(productScopeChildren).forEach(key=>delete productScopeChildren[key]);Object.assign(productScopeChildren,data.scopeChildren||{});productRelationshipTree.splice(0,productRelationshipTree.length,...(data.relationshipTree||[]));
    withdrawnAssetIds=new Set(data.withdrawnAssetIds||[]);rejectedAssetIds=new Set(data.rejectedAssetIds||[]);selectedAssetIds.clear();lastSelectedAssetId=null;currentAssetFilter='all';currentLibraryScope=data.currentScope||data.rootScope;
    const root=document.querySelector('.scope-category');root.dataset.productScope=data.rootScope;root.dataset.libraryScope=data.rootScope;root.dataset.scopeLabel=productScopeDetails[data.rootScope]?.label||data.productName||'全部产品';root.querySelector('strong').textContent=productScopeDetails[data.rootScope]?.label||data.productName||'全部产品';
    document.querySelector('.scope-path > span').textContent=productScopeDetails[data.rootScope]?.label||data.productName||'产品图库';
    renderProductScopeBoard();document.querySelector('[data-product-drop-palette]')?.remove();renderProductDropPalette();bindProductScopeDropTargets();
    document.querySelectorAll('[data-product-scope]').forEach(button=>button.addEventListener('click',()=>{selectedAssetIds.clear();lastSelectedAssetId=null;activateProductScope(button.dataset.productScope);renderAssetLibrary();}));
    activateProductScope(currentLibraryScope);syncGalleryTracks();refreshCounts();updateMarket();
  }finally{ozeroWorkbenchApplying=false;requestAnimationFrame(ozeroWorkbenchPostHeight);}
};
const ozeroOriginalShowUndo=showUndo;showUndo=function(message,action){ozeroOriginalShowUndo(message,()=>{action();ozeroWorkbenchNotify();});};
const ozeroOriginalCreateListing=createListing;createListing=function(url){const entry=ozeroOriginalCreateListing(url);if(!ozeroWorkbenchApplying)setTimeout(ozeroWorkbenchNotify,0);return entry;};
const ozeroOriginalRemoveEntry=removeEntry;removeEntry=function(entry,offerUndo=true){ozeroOriginalRemoveEntry(entry,offerUndo);ozeroWorkbenchNotify();};
const ozeroOriginalSaveEntry=saveEntry;saveEntry=function(entry){ozeroOriginalSaveEntry(entry);if(entry.classList.contains('is-complete'))ozeroWorkbenchNotify();};
const ozeroOriginalHandleTrackDrop=handleTrackDrop;handleTrackDrop=function(listingKey,beforeId,transfer){ozeroOriginalHandleTrackDrop(listingKey,beforeId,transfer);ozeroWorkbenchNotify();};
const ozeroOriginalWithdrawFromListing=withdrawFromListing;withdrawFromListing=function(listingKey,id){ozeroOriginalWithdrawFromListing(listingKey,id);ozeroWorkbenchNotify();};
const ozeroOriginalMoveAssetsToProductScope=moveAssetsToProductScope;moveAssetsToProductScope=function(scope,transfer){ozeroOriginalMoveAssetsToProductScope(scope,transfer);ozeroWorkbenchNotify();};

document.querySelector('[data-import-assets]')?.addEventListener('click',()=>window.__ozeroBusinessSectionImport?.());
document.addEventListener('change',event=>{if(event.target.closest('[data-gallery-tracks]'))setTimeout(ozeroWorkbenchNotify,0);});
  };
})();
