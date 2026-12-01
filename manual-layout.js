/* Approved product-manual layout. Read-only presentation over the current product. */
(function(root){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const families=[
    ['mechanical',/\bEN\s*388\b/i,'EN 388','机械防护'],
    ['general',/\b(?:ISO\s*21420|EN\s*420)\b/i,'EN 420 / ISO 21420','手套通用要求'],
    ['water',/\bISO\s*811\b/i,'ISO 811','面料耐水压'],
    ['ph',/\bISO\s*3071\b/i,'ISO 3071','酸碱值'],
    ['azo',/\bISO\s*14362\b/i,'ISO 14362','偶氮染料'],
    ['elements',/\bASTM\s*F\s*2617\b/i,'ASTM F2617','元素筛查'],
    ['cold',/\bEN\s*511\b/i,'EN 511','防寒性能'],
    ['heat',/\bEN\s*407\b/i,'EN 407','防热性能'],
    ['leather-ph',/\bISO\s*4045\b/i,'ISO 4045','皮革酸碱值'],
    ['leather-azo',/\bISO\s*17234\b/i,'ISO 17234','皮革偶氮染料'],
    ['chromium',/\bISO\s*17075\b/i,'ISO 17075','皮革六价铬'],
    ['tdm-cut',/\bISO\s*13997\b/i,'ISO 13997','直刀切割阻力'],
    ['chemical-glove',/\bEN\s*16778\b/i,'EN 16778','手套化学项目'],
    ['ansi',/\bANSI\b/i,'ANSI（美国标准体系）','按报告方法分别判级']
  ];
  const list=value=>Array.isArray(value)?value:(value?[value]:[]);
  function standardParts(value){
    return list(value).flatMap(s=>String(s).split(/[；;\n]+/)).map(s=>s.trim()).filter(s=>s&&!/^(?:待|未|文件未|无|不适用)/.test(s));
  }
  function standardCode(standard){
    const text=String(standard).trim().toUpperCase();
    const match=text.match(/^(?:(?:BS|DIN)\s+)?(?:(EN)\s+)?(ISO|ASTM|EN|GB\/?T?|BS|DIN)?\s*([A-Z]?\s*\d+(?:-\d+)*)(?=\s|:|$)/);
    if(!match||!(match[1]||match[2]))return standard;
    return `${match[2]||match[1]} ${match[3].replace(/\s/g,'')}`;
  }
  function family(standard){const code=standardCode(standard);return families.find(f=>f[1].test(standard))||[code,null,code,'报告登记标准'];}
  function buildModel(input){
    const reports=[],seen=new Set(),groups=new Map();
    for(const report of list(input).filter(Boolean)){
      const id=String(report.id||report.reportNo||report.sourcePath||JSON.stringify(report));
      if(seen.has(id))continue; seen.add(id);reports.push(report);
      const entries=[...list(report.items).map(item=>({standards:standardParts(item.standard),name:item.shortName||item.name||''})),{standards:standardParts(report.standards),name:''}];
      for(const entry of entries){
        const keys=new Set(entry.standards.map(s=>family(s)[0]));
        for(const standard of entry.standards){
          const [key,,code,label]=family(standard);
          if(!groups.has(key))groups.set(key,{key,code,label,reports:[],standards:[],items:[]});
          const group=groups.get(key);
          if(!group.reports.includes(report))group.reports.push(report);
          if(!group.standards.includes(standard))group.standards.push(standard);
          // Multiple families in one imported cell establish report coverage only.
          if(keys.size===1&&entry.name&&!group.items.includes(entry.name))group.items.push(entry.name);
        }
      }
    }
    const general=groups.get('general');
    if(general)general.code=[...new Set(general.standards.map(standardCode))].sort().join(' / ');
    const order=key=>{const i=families.findIndex(f=>f[0]===key);return i<0||i>=6?6:i;};
    return{reports,groups:[...groups.values()].sort((a,b)=>order(a.key)-order(b.key))};
  }
  let home=null;
  function releaseSelling(){
    const selling=root.document?.getElementById('manualSelling');
    if(!selling)return;
    if(!home||!home.isConnected){home=root.document.createComment('manual selling home');selling.before(home);}
    if(home.parentNode)home.after(selling);
  }
  const arrow='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>';
  function mount({spu,reports=[]}){
    const doc=root.document,profile=doc?.getElementById('manualProfile'),selling=doc?.getElementById('manualSelling');
    if(!profile||!selling)return;
    const sellingDescription=selling.querySelector('.manual-section-head p');
    if(sellingDescription)sellingDescription.textContent='关键数字与使用结果；材料与检测依据保留在对应项目中';
    if(!home||!home.isConnected){home=doc.createComment('manual selling home');selling.before(home);}
    const article=profile.querySelector('.manual-profile-card');if(!article)return;
    let catalog=article.querySelector('.manual-catalog');
    if(!catalog){catalog=doc.createElement('section');catalog.className='manual-catalog';article.querySelector('.snapshot-head')?.after(catalog);}
    const materialHead=catalog.querySelector('.mc-material-head');
    if(materialHead)materialHead.before(selling);else catalog.prepend(selling);
    catalog.querySelector('[data-approved-reports]')?.remove();
    const model=buildModel(reports),section=doc.createElement('section');
    section.className='tests report-design';section.dataset.approvedReports=String(spu);
    section.innerHTML=`<div class="rd-heading"><div><h2>检测标准与报告</h2><span>${model.groups.length} 类标准<i></i>${model.reports.length} 份报告</span></div><button type="button" class="rd-all" data-report-all aria-controls="manualReportPanel" aria-expanded="false">全部报告 <span>${model.reports.length}</span>${arrow}</button></div>
      <div class="rd-grid">${model.groups.map((g,i)=>`<button type="button" class="rd-card" data-report-group="${i}" aria-controls="manualReportPanel" aria-expanded="false"><span class="rd-code">${esc(g.code)}</span><span class="rd-cn">${esc(g.label)}</span><span class="rd-items">${esc(g.items.join(' · ')||'报告标准登记 · 对应项目待核对')}</span><span class="rd-count">${g.reports.length} 份报告${arrow}</span></button>`).join('')}</div>
      ${!model.reports.length?'<p class="rd-note">尚未关联检测报告，可在产品研究中补充。</p>':'<p class="rd-note">同一报告可覆盖多类标准，报告总数按独立文件去重。检测范围以原报告样品与条件为准。</p>'}
      <div id="manualReportPanel" class="rd-inline-panel" data-open="false" inert><div class="rd-inline-inner"><div class="rd-inline-surface"><div class="rd-drawer-head"><div><span class="rd-eyebrow" data-mode>报告资料</span><h3 id="manualReportTitle" tabindex="-1"></h3></div><button type="button" class="rd-close" data-report-close>收起 ×</button></div><div id="manualReportBody"></div><div class="rd-foot"><p class="rd-ro">结论仅适用于报告所列样品，未核对内容保留原标记。</p><a href="/api/product-reports?spu=${encodeURIComponent(spu)}" download class="rd-textlink">下载本产品全部报告</a></div></div></div></div>`;
    selling.after(section);
    let more=catalog.querySelector(':scope > .demo-more');
    if(!more){more=doc.createElement('details');more.className='demo-more';more.innerHTML='<summary>更多资料 <span>尺寸参数 · 原始资料与示意图 · 试戴记录 · 检测依据</span><b>展开 / 收起</b></summary>';catalog.append(more);}
    catalog.querySelectorAll(':scope > .mc-sources').forEach(node=>more.append(node));
    article.querySelectorAll(':scope > .snapshot-report-structure').forEach(node=>more.append(node));
    const evidence=article.querySelector('.manual-evidence-summary');
    article.querySelectorAll('[data-report-reading]').forEach(node=>node.remove());
    let original=article.querySelector('.rr-original');
    const readingMarkup=root.OzeroReportReading?.render(spu,reports)||'';
    if(readingMarkup){
      const holder=doc.createElement('div');holder.innerHTML=readingMarkup;
      const reading=holder.firstElementChild;section.after(reading);
      // The current reading already owns every report item. Keep source files,
      // but do not mount the older interpretation as a second conclusion view.
      evidence?.remove();
      original?.remove();
    }else{
      if(evidence){evidence.dataset.reportExplanations=String(spu);section.after(evidence);}
      original?.remove();
    }
    const panel=section.querySelector('#manualReportPanel'),title=section.querySelector('#manualReportTitle'),body=section.querySelector('#manualReportBody');
    let selected='',trigger=null;
    function close(){panel.dataset.open='false';panel.inert=true;selected='';section.querySelectorAll('[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));selling.querySelectorAll('.rd-reflink').forEach(b=>b.classList.remove('is-active'));trigger?.focus();}
    function open(key,chosen,heading,button,standards=[]){
      if(selected===key&&panel.dataset.open==='true'){close();return;}
      selected=key;trigger=button;panel.inert=false;panel.dataset.open='true';
      title.textContent=heading;
      section.querySelectorAll('[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded',String(b===button)));
      selling.querySelectorAll('.rd-reflink').forEach(b=>b.classList.toggle('is-active',b===button));
      body.innerHTML=`${standards.length?`<p class="rd-count-note">登记版本：${standards.map(esc).join('；')}</p>`:''}<p class="rd-count-note">${chosen.length} 份独立报告</p><div class="rd-list" data-count="${chosen.length}">${chosen.map(r=>`<article class="rd-rep"><h4 class="rd-rep-no">${esc(r.reportNo||'报告编号待核对')}</h4><dl class="rd-rep-body"><dt>报告名称</dt><dd>${esc(r.title||'未登记')}</dd><dt>检测机构</dt><dd>${esc(r.institution||'未登记')}</dd><dt>报告日期</dt><dd>${esc(r.date||'未登记')}</dd><dt>测试项目</dt><dd class="rd-chips">${[...new Set(list(r.items).map(i=>i.shortName||i.name).filter(Boolean))].map(n=>`<span class="rd-chip">${esc(n)}</span>`).join('')||'未提取'}</dd></dl><details class="rd-src"><summary>查看样品与原始登记</summary><p>${list(r.sampleObjects).map(esc).join('；')||'样品范围尚未提取，请核对原报告。'}</p>${r.reviewRequired?'<p class="rd-unk">报告文字待人工核对</p>':''}${list(r.items).map(i=>`<p>${esc(i.shortName||i.name||'检测项目')}：${esc(i.standard||'标准待核对')}${i.reviewRequired?' · 文字待核对':''}</p>`).join('')}<p>来源：${esc(r.sourcePath||'未登记')}</p></details></article>`).join('')}</div>${chosen.length?'':'<p class="rd-count-note">当前产品暂无已关联报告。</p>'}`;
      title.focus({preventScroll:true});
    }
    section.querySelector('[data-report-all]').onclick=e=>open('all',model.reports,'全部检测报告',e.currentTarget);
    section.querySelectorAll('[data-report-group]').forEach(button=>button.onclick=()=>{const g=model.groups[Number(button.dataset.reportGroup)];open(g.key,g.reports,g.label+' · '+g.code,button,g.standards);});
    section.querySelector('[data-report-close]').onclick=close;
    panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
    selling.querySelectorAll('[data-report-refs]').forEach(node=>node.remove());
    selling.querySelectorAll('.manual-selling-tile').forEach(tile=>{
      const pointId=tile.querySelector('[data-manual-selling-id]')?.dataset.manualSellingId||'';
      if(readingMarkup&&/^REPORT-/.test(pointId)&&model.reports.some(r=>r.reportNo&&r.items?.length&&tile.textContent.includes(r.reportNo))){
        tile.dataset.reportConclusionArchived='';tile.hidden=true;
      }else if(tile.hasAttribute('data-report-conclusion-archived')){delete tile.dataset.reportConclusionArchived;tile.hidden=false;}
      const refs=model.reports.filter(r=>r.reportNo&&tile.textContent.includes(r.reportNo));if(!refs.length)return;
      const links=doc.createElement('div');links.dataset.reportRefs='';links.className='rd-selling-refs';
      refs.forEach(r=>{const button=doc.createElement('button');button.type='button';button.className='rd-reflink';button.textContent='查看报告 '+r.reportNo;button.onclick=()=>{open('report:'+(r.id||r.reportNo),[r],'卖点依据报告',button);section.scrollIntoView({behavior:root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});};links.append(button);});tile.append(links);
    });
  }
  const baseMount=mount;
  root.OzeroManualLayout={buildModel,releaseSelling,mount(options){
    baseMount(options);
    root.document?.querySelectorAll('#manualProfile .verified-report-reading .rr-table').forEach(table=>{
      const head=table.querySelector(':scope > .rr-table-head');if(!head)return;
      const labels=[...head.children].map(cell=>cell.textContent.trim());
      table.querySelectorAll(':scope > .rr-row').forEach(row=>[...row.children].forEach((cell,i)=>{if(labels[i])cell.dataset.rrCol=labels[i];}));
      table.dataset.rrLabeled='';
    });
    if(typeof sellingPointsOf==='function')root.OzeroSellingLanguage?.mount(root.document?.getElementById('manualSelling'),options.spu,sellingPointsOf(options.spu));
    const selling=root.document?.getElementById('manualSelling');
    selling?.querySelectorAll('[data-report-conclusion-archived]').forEach(tile=>{tile.hidden=true;});
    const archived=selling?.querySelectorAll('[data-report-conclusion-archived]').length||0;
    const legacyCount=selling?.querySelector('#sl-legacy-title>span');
    if(legacyCount)legacyCount.textContent=[...selling.querySelectorAll('[data-sl-legacy-target] .manual-selling-tile')].filter(tile=>!tile.hidden).length+' 条';
    if(archived){
      const status=selling.querySelector('[data-manual-selling-status]');
      const language=typeof sellingPointsOf==='function'?root.OzeroSellingLanguage?.buildModel(options.spu,sellingPointsOf(options.spu)):null;
      const count=[...selling.querySelectorAll('.manual-selling-tile')].filter(tile=>!tile.hidden).length;
      if(status)status.textContent=(language?.active?language.short.length+' 个卖点 · '+language.full.length+' 条完整文案 · '+Math.max(0,language.legacy.length-archived)+' 条原有资料':count+' 条展示')+' · '+archived+' 条检测结论见下方，原文保留在编辑中';
    }
  }};
})(typeof window==='undefined'?globalThis:window);

/* Chinese-first copy, with the complete English in its own accessible tab. */
(function(root){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const tabState=new Map();
 const plain=raw=>String(raw||'').trim().replace(/^(?:\d+\.\s*|[①-⑳]\s*)/,'').replace(/\*\*/g,'').replace(/（\d+）\s*$/,'').trim();
 function buildModel(spu,points=[]){
  const m={active:false,short:[],full:[],legacy:[],spu:String(spu)};
  points.forEach((p,index)=>{
   const source=String(p.evidence||''),short=source.match(/八条简版卖点，第(\d+)条/),full=source.match(/五条完整文案，第(\d+)条/),content=String(p.result||''),divider=' ｜ 英文原文：',pos=content.indexOf(divider);
   if(!short&&!full){m.legacy.push(p);return;}
   const raw=source.match(/英文原稿完整保留：([\s\S]*?)(?: ｜ 原标注|$)/)?.[1]||'',current=pos<0?'':content.slice(pos+divider.length).trim();
   const item={point:p,index,n:Number((short||full)[1]),zh:pos<0?content:content.slice(0,pos).trim(),en:current||plain(raw),raw:raw||current,archivedOnly:!current,changed:!!current&&!!raw&&current!==plain(raw),count:raw.match(/（(\d+)）\s*$/)?.[1]||''};
   m[short?'short':'full'].push(item);
  });
  m.active=!!(m.short.length||m.full.length);return m;
 }
 function edit(item){return '<button type="button" class="sl-edit" data-sl-edit="'+item.index+'" data-sl-id="'+esc(item.point.id)+'" aria-label="编辑'+esc(item.point.title)+'">编辑</button>';}
 function cnCard(item){const p=item.point,missing=String(p.metric||'').includes('文件未提供');return '<article class="sl-card"><div class="sl-card-top"><span class="sl-order">'+String(item.n).padStart(2,'0')+'</span>'+edit(item)+'</div><div class="sl-metric'+(missing?' sl-no-number':'')+'">'+esc(p.metric||'关键数字待补')+'</div><h3>'+esc(p.title)+'</h3><p class="sl-result">'+esc(item.zh)+'</p><details class="sl-fact sl-fact-fold"><summary>材料与依据</summary><p>'+esc(p.fact)+'</p></details></article>';}
 function cnFull(item){return '<article class="sl-full-row"><span class="sl-order">'+String(item.n).padStart(2,'0')+'</span><div><div class="sl-row-heading"><h4>'+esc(item.point.title)+'</h4>'+edit(item)+'</div><p class="sl-result">'+esc(item.zh)+'</p><details class="sl-fact-more"><summary>材料与依据</summary><p>'+esc(item.point.fact)+'</p></details></div></article>';}
 const enText=s=>esc(s).replace(/\[TBD\]/g,'<mark title="待补充">[TBD]</mark>');
 function enRow(item){const split=item.en.indexOf(' — ');return '<article class="sl-en-row"><div class="sl-en-number">'+String(item.n).padStart(2,'0')+'</div><div><div class="sl-en-meta"><span>'+esc(item.point.title)+(item.count?' · 原标注 '+esc(item.count):'')+'</span><div><button type="button" data-sl-copy="'+item.index+'">复制英文</button>'+edit(item)+'</div></div>'+(item.archivedOnly?'<p class="sl-archive-label">原始存档 · 当前正文未附英文</p>':'')+'<p class="sl-en-text" lang="en">'+(split<0?enText(item.en):'<strong>'+enText(item.en.slice(0,split))+'</strong> — '+enText(item.en.slice(split+3)))+'</p>'+(item.changed?'<details class="sl-fact-more"><summary>原始存档</summary><p lang="en">'+esc(item.raw)+'</p></details>':'')+'</div></article>';}
 function groupHead(title,count,copyKey){return '<header class="sl-group-heading"><h3>'+title+' <span>'+count+' 条</span></h3>'+(copyKey?'<button type="button" data-sl-copy="'+copyKey+'">复制全部英文</button>':'')+'</header>';}
 function render(m){if(!m.active)return '';return '<div class="sl-content"><div class="sl-tabbar" role="tablist" aria-label="卖点文案语言"><button type="button" id="sl-tab-zh" role="tab" aria-controls="sl-panel-zh" aria-selected="true" tabindex="0" data-sl-tab="zh">中文卖点</button><button type="button" id="sl-tab-en" role="tab" aria-controls="sl-panel-en" aria-selected="false" tabindex="-1" data-sl-tab="en">英文文案 <span>'+ (m.short.length+m.full.length)+'</span></button></div><section id="sl-panel-zh" role="tabpanel" aria-labelledby="sl-tab-zh" tabindex="0"><div class="sl-brief"><span>'+m.short.length+' 个核心卖点</span><small>关键数字 · 使用结果 · 材料依据</small></div><div class="sl-card-grid">'+m.short.map(cnCard).join('')+'</div>'+'<section class="sl-legacy" aria-labelledby="sl-legacy-title"><div class="sl-brief"><h3 id="sl-legacy-title">产品资料与检测依据 <span>'+m.legacy.length+' 条</span></h3><small>对应卖点的原有资料</small></div><div data-sl-legacy-target></div></section>'+(m.full.length?'<details class="sl-full sl-full-disclosure"><summary>完整中文文案 <span>'+m.full.length+' 条</span><small>展开查看</small></summary><div>'+m.full.map(cnFull).join('')+'</div></details>':'')+'</section><section id="sl-panel-en" role="tabpanel" aria-labelledby="sl-tab-en" tabindex="0" hidden inert><div class="sl-en-intro"><p>保留对应英文原文，按简版与完整文案分别查看。</p><button type="button" data-sl-download>下载英文原稿</button></div>'+(m.short.length?'<section>'+groupHead('简版卖点',m.short.length,'short')+m.short.map(enRow).join('')+'</section>':'')+(m.full.length?'<section class="sl-en-full">'+groupHead('完整文案',m.full.length,'full')+m.full.map(enRow).join('')+'</section>':'')+'</section><div class="sl-notice" role="status" aria-live="polite"></div></div>';}
 async function copy(text,doc){
  try{if(root.navigator?.clipboard?.writeText){await root.navigator.clipboard.writeText(text);return;}}catch{}
  const field=doc.createElement('textarea');field.value=text;field.readOnly=true;field.style.cssText='position:fixed;left:-9999px;top:0';doc.body.append(field);field.select();let ok=false;try{ok=doc.execCommand('copy');}finally{field.remove();}if(!ok)throw Error('复制失败，请选中原文手动复制');
 }
 function mount(box,spu,points){
  if(!box)return;const model=buildModel(spu,points);
  const doc=box.ownerDocument,section=box.querySelector('.manual-section'),grid=box.querySelector('.manual-selling-grid');if(!section||!grid)return;
  const previous=box.querySelector('.sl-host');if(previous){section.append(grid);previous.remove();}
  const host=doc.createElement('div');host.className='sl-host';host.dataset.product=String(spu);
  host.innerHTML=model.active?render(model):'<div class="sl-content sl-generic"><div class="sl-brief"><span>产品卖点</span><small>关键数字 · 使用结果</small></div><div data-sl-legacy-target></div><div class="sl-notice" role="status" aria-live="polite"></div></div>';
  grid.classList.toggle('sl-card-grid',!model.active);grid.before(host);
  const currentIds=new Set([...model.short,...model.full].map(i=>String(i.point.id)));
  grid.querySelectorAll('.manual-selling-tile').forEach(tile=>{const id=tile.querySelector('[data-manual-selling-id]')?.dataset.manualSellingId;tile.hidden=currentIds.has(String(id));});
  let legacyNumber=0;
  grid.querySelectorAll('.manual-selling-tile').forEach(tile=>{
   if(tile.hidden||tile.hasAttribute('data-report-conclusion-archived'))return;
   legacyNumber++;
   tile.classList.add('sl-card');
   const id=tile.querySelector('[data-manual-selling-id]')?.dataset.manualSellingId;
   const index=points.findIndex(p=>String(p.id)===String(id));
   if(!tile.querySelector('.sl-card-top')&&index>=0){
    const top=doc.createElement('div');top.className='sl-card-top';
    top.innerHTML='<span class="sl-order">'+String(legacyNumber).padStart(2,'0')+'</span>'+edit({point:points[index],index});
    tile.prepend(top);
   }
   const fact=tile.querySelector('[data-manual-selling-field="fact"]');
   if(fact&&!fact.closest('.sl-fact')){
    const footer=doc.createElement('details');footer.className='sl-fact sl-fact-fold';
    const label=doc.createElement('summary');label.textContent='材料与依据';
    fact.before(footer);footer.append(label,fact);
   }
  });
  host.querySelector('[data-sl-legacy-target]').append(grid);
  const status=section.querySelector('[data-manual-selling-status]');if(status&&!points.some(p=>p.examplePending))status.textContent=model.active?model.short.length+' 个卖点 · '+model.full.length+' 条完整文案 · '+model.legacy.length+' 条原有资料':model.legacy.length+' 条卖点';
  const description=section.querySelector('.manual-section-head p');if(description)description.textContent=model.active?'中文卖点清楚展示，英文原文独立保留':'关键数字与使用结果；材料与检测依据保留在对应项目中';
  const tabs=[...host.querySelectorAll('[data-sl-tab]')];
  function select(key,focus=false){if(!['zh','en'].includes(key))key='zh';tabState.set(String(spu),key);for(const tab of tabs){const on=tab.dataset.slTab===key;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;const panel=host.querySelector('#'+tab.getAttribute('aria-controls'));panel.hidden=!on;panel.inert=!on;if(on&&focus)tab.focus();}}
  tabs.forEach(tab=>{tab.addEventListener('click',()=>select(tab.dataset.slTab));tab.addEventListener('keydown',e=>{const i=tabs.indexOf(tab);let target;if(e.key==='ArrowRight')target=(i+1)%tabs.length;else if(e.key==='ArrowLeft')target=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')target=0;else if(e.key==='End')target=tabs.length-1;else return;e.preventDefault();select(tabs[target].dataset.slTab,true);});});
  select(tabState.get(String(spu))||'zh');
  const copies={short:model.short.map(i=>i.en).join('\n'),full:model.full.map(i=>i.en).join('\n\n')};for(const item of [...model.short,...model.full])copies[item.index]=item.en;
  host.addEventListener('click',async e=>{
   const b=e.target.closest('button');if(!b||!host.contains(b))return;
   if(b.hasAttribute('data-sl-edit')){const live=typeof sellingPointsOf==='function'?sellingPointsOf(spu):points,index=live.findIndex(p=>String(p.id)===b.dataset.slId);if(index<0){host.querySelector('.sl-notice').textContent='此条资料已变化，请刷新后再编辑';return;}box.querySelector('[data-intake-open]')?.click();const field=doc.querySelector('[data-intake-field="points.'+index+'.result"]');field?.scrollIntoView({block:'center'});field?.focus({preventScroll:true});}
   if(b.hasAttribute('data-sl-copy')){const text=copies[b.dataset.slCopy];if(typeof text!=='string')return;const label=b.textContent;try{await copy(text,doc);b.textContent='已复制';host.querySelector('.sl-notice').textContent='英文文案已复制';}catch(error){host.querySelector('.sl-notice').textContent=error.message;}setTimeout(()=>{if(b.isConnected)b.textContent=label;},1800);}
   if(b.hasAttribute('data-sl-download')){const text=model.short.map(i=>i.raw).join('\n')+'\n\n'+model.full.map(i=>i.raw).join('\n\n'),url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=doc.createElement('a');a.href=url;a.download=spu+'-英文原稿.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  });
 }
 root.OzeroSellingLanguage={buildModel,render,mount};
})(typeof window==='undefined'?globalThis:window);
