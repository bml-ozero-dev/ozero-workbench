/* Report-specific readings checked against the archived originals on 2026-10-28.
   Imported records remain unchanged; review() returns a traced presentation copy. */
(function(root){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clone=v=>JSON.parse(JSON.stringify(v));
 const base='/data/offline-assets/report-reading/9002/20261028/';
 const row=(name,what,result,comparison,meaning,standard,page,extra={})=>({name,what,result,comparison,meaning,standard,page,...extra});
 const azo=(page,parts='所测部位')=>row('禁用偶氮染料','染料是否会释放受限芳香胺','均低于 5 毫克/千克','要求低于 30 毫克/千克；低于该要求值的六分之一',`${parts}的该项化学要求通过；不表示所有物质含量为零。`,'ISO 14362-1:2017（偶氮染料检测）',page);
 const ph=(values,page,standard='ISO 3071:2020（酸碱值检测）')=>row('酸碱值','材料水萃取液偏酸还是偏碱',values,'报告要求大于 3.5、小于 9.5；各实测值都在范围内','该项要求通过；不等同于皮肤过敏测试，也不是数值越低越好。',standard,page);
 const tin=page=>row('锡元素筛查','筛查所测材料中的锡元素','低于 150 百万分之一','报告要求低于 150 百万分之一；判定通过','这是元素筛查结果，不能等同全部有机锡项目检测，也不能计算更安全多少。','ASTM F2617-15（荧光光谱元素筛查）',page);
 const reviewed={
  GZHT91256459:{title:'灰色复合面料 · 耐水压报告',date:'2024-04-30',institution:'天祥广州实验室',file:'water.pdf',scope:'灰色复合针织布样品，编号 MJR9002（面料编号）',purpose:'看面料承受多大水压后出现渗水。',verdict:'5 个试样全部通过委托要求',boundary:'这是面料试验；没有检测整只手套的接缝、腕口和实际浸水表现。',rows:[
   row('耐水压','从面料下方加水压，记录第三滴水出现时的压力','>20,000 毫米水柱','委托最低要求 15,000 毫米水柱；5 个试样及平均值均比要求高出超过 5,000 毫米水柱','说明所测面料有较高的抗水渗透能力；实际最终极限未测出，不能写成整只手套完全防水。','ISO 811:2018（纺织品静水压试验）',2,{kind:'value',value:20000,unit:'毫米水柱'})
  ]},
  D210304049_2:{title:'黑灰色手套 · 机械性能与化学报告',date:'2021-04-19',institution:'法国皮革与鞋类技术中心',file:'mechanical-2021.pdf',scope:'9002 黑灰色手套；整只手套、掌面与报告指定材料部位',purpose:'看戴手套操作是否灵活，以及掌面抵抗磨、割、撕、刺的程度。',verdict:'灵巧度 4 级；机械性能分项为 1、1、2、1 级',boundary:'等级只是对应试验的分档，不能换算成性能百分比；此报告未提供新型直刀切割试验等级。',rows:[
   row('手部灵巧度','戴手套抓取规定直径的小圆柱针','4 级 / 最高 5 级','4 次结果为 6.5、5.0、6.5、6.5 毫米；综合按 6.5 毫米对应 4 级','在该分级中接近最高档，能操作较小物体；等级不能换算成灵活性提升百分比。','EN ISO 21420:2020（手套通用要求）',3,{kind:'grade',value:4,max:5}),
   row('耐磨','用磨料反复摩擦掌面，观察磨穿次数','最低 400 次 · 1 级','4 次结果 450、450、400、400；2 级从 500 次起，最高 4 级','本次处在较低等级，适合如实说明结果，不能宣传高等级耐磨或推算使用寿命。','EN 388:2016+A1:2018（机械防护试验）',3,{kind:'grade',value:1,max:4}),
   row('耐切割','圆刀往复划过材料，计算切割指数','指数 2.1 · 1 级','报告采用值 2.1；2 级从 2.5 起，最高 5 级','本次处在较低等级；不应把它介绍成高防割手套。','EN 388:2016+A1:2018（机械防护试验）','3—5',{kind:'grade',value:1,max:5}),
   row('抗撕裂','材料已有裂口时，继续撕开的难度','最低 31 牛顿 · 2 级','实测 46、31、52、51 牛顿；2 级从 25 起，3 级从 50 起','本次处在四个等级中的第 2 档；判级采用最低结果，不能拿 52 牛顿宣传第 3 档。','EN 388:2016+A1:2018（机械防护试验）',5,{kind:'grade',value:2,max:4}),
   row('抗穿刺','规定探针顶穿材料所需的力','最低 33 牛顿 · 1 级','实测 33、36、42、42 牛顿；2 级从 60 起，最高 4 级','本次处在较低等级；该探针试验不能直接代表细针防刺能力。','EN 388:2016+A1:2018（机械防护试验）',5,{kind:'grade',value:1,max:4}),
   ph('6.3、6.2',5),azo('5—6','手背指定材料'),
   row('镉元素筛查','筛查掌部灰色硅胶点中的镉元素','低于 100 百万分之一','报告要求低于 100 百万分之一；判定通过','只支持该材料的镉筛查结论；未检出界限不等于绝对零含量。','ASTM F2617-15（荧光光谱元素筛查）',6)
  ]},
  D231022903_1:{title:'纯黑款 · 化学项目报告',date:'2023-10-12',institution:'法国皮革与鞋类技术中心',file:'chemical-black-2023.pdf',scope:'9002B 纯黑触屏运动手套；手背、腕口、触屏指尖与带灰色硅胶点的掌面',purpose:'看指定材料的酸碱值、受限芳香胺和锡元素筛查是否满足报告要求。',verdict:'酸碱值、偶氮、锡筛查三类项目均通过',boundary:'结果对应送检的纯黑款材料，不能自动代替其他颜色或现批产品的检测。',rows:[ph('6.2、6.3、7.8',3),azo(3,'手背、腕口和触屏指尖'),tin(3)]},
  D180610431_1:{title:'2018 年材料样品 · 化学项目报告',date:'2018-06-15',institution:'法国皮革与鞋类技术中心',file:'chemical-2018.pdf',scope:'9002 的腕口、触屏超纤、手背／掌面等报告所列原材料样品',purpose:'看早期材料样品的酸碱值、受限芳香胺和锡元素筛查。',verdict:'所列化学项目通过，作为历史材料检测记录',boundary:'这是一份历史原材料报告，不能单独证明现批整只手套的状态。',rows:[ph('6.3、6.8、6.5',3,'EN ISO 3071:2006（酸碱值检测）'),azo(3,'腕口、拇指超纤和手背／掌面材料'),tin(3)]}
 };
 const certificates=[
  {title:'9002 原版 · 欧盟型式检验证书',no:'0075/3191/162/09/21/1658',file:'certificate-original.pdf',scope:'9002 聚酯触屏运动手套；小号至双加大号',date:'2021-10-01',expiry:'2026-10-01',text:'列明该型号依据手套通用要求及机械防护标准完成型式检验，机械性能依次为耐磨 1 级、抗割 1 级、抗撕裂 2 级、抗穿刺 1 级；最后一项直刀切割标记 X（未测试或不适用）。',note:'文件标注的到期日已过；续证及当前状态需另核对。'},
  {title:'纯黑款 · 延展证书',no:'0075/3191/162/09/21/1658 EXT 01/02/24（延展编号）',file:'certificate-black-extension.pdf',scope:'9002 纯黑触屏运动手套；加小号至双加大号',date:'2024-02-28',expiry:'2029-02-28',text:'针对文件所列纯黑款及尺码范围，延展型式检验信息；机械性能同为耐磨 1 级、抗割 1 级、抗撕裂 2 级、抗穿刺 1 级；最后一项直刀切割标记 X（未测试或不适用）。',note:'仅展示文件所列日期和范围，未查询签发机构实时状态；不自动替代所有款式的原证书。'}
 ];
 function review(report){
  report=root.OzeroGradeCorrections?.review(report)||report;
  const def=reviewed[report?.reportNo];if(!def)return report;
  const out={...report,originalExtraction:clone(report.originalExtraction||report),reading:clone(def),date:def.date,institution:def.institution,reviewRequired:false,reviewReasons:[]};
  out.items=def.rows.map((r,i)=>({id:`verified:${report.reportNo}:${i}`,name:r.name,shortName:r.name,sample:def.scope,standard:r.standard,whatItTests:r.what,userMeaning:r.meaning,sourcePages:[String(r.page)],reviewRequired:false,reviewReasons:[],variants:[],display:{kind:r.kind||'status',value:r.value,max:r.max,unit:r.unit||'',status:r.kind==='grade'?'已分级':'通过',valueText:r.result,standardText:r.standard,positionText:r.comparison},editorialMetric:{kind:'none',metricValue:r.result,metricLabel:r.kind==='grade'?'报告等级与实测':'报告结果',actualText:r.result,question:r.what,methodSummary:r.meaning,standardText:r.standard,coverageText:def.scope,comparisonText:r.comparison,meterHelp:r.kind==='grade'?'等级为分档，不按百分比解释性能。':'按该报告的要求和样品范围理解结果。',plainMeaning:r.meaning},verifiedAt:'2026-10-28',sourceUrl:base+def.file}));
  return out;
 }
 const sourceLink=(file,page,label='查看原件')=>`<a href="${base}${esc(file)}${page?'#page='+encodeURIComponent(String(page).split('—')[0]):''}" target="_blank" rel="noopener">${esc(label)}</a>`;
 function grade(r){return r.kind==='grade'?`<div class="rr-grade" role="img" aria-label="第 ${r.value} 级，共 ${r.max} 级">${Array.from({length:r.max},(_,i)=>`<span class="${i+1===r.value?'is-current':''}">${i+1}级</span>`).join('')}</div>`:'';}
 const sellingReadings=[
  {
    "key": "water",
    "report": "GZHT91256459",
    "standard": "ISO 811（面料耐水压）",
    "title": "挡水能力，超出要求一大截",
    "metric": ">33.3%",
    "unit": "送检面料耐水压高于15,000毫米委托要求",
    "copy": "复合面料耐水压超过两万毫米，比委托要求高出三分之一以上。",
    "comparison": "高于委托要求 15,000 毫米水柱；每个试样均通过。",
    "scope": "灰色复合面料样品；不代表整只手套完全防水。",
    "file": "water.pdf",
    "page": 2,
    "detail": "2024年天祥报告GZHT91256459；灰色复合针织布9002样品；5个试样及均值均>2,000厘米水柱（>20,000毫米），以第三滴水出现为判据，最终极限未测出；15,000毫米为委托要求，非行业统一标准；仅测面料，不含整只手套接缝与腕口。"
  },
  {
    "key": "general",
    "report": "D210304049_2",
    "standard": "ISO 21420（手套通用要求）",
    "title": "戴着手套，小物照样拿捏",
    "metric": "4级",
    "unit": "手部灵巧度综合等级 · 最高5级",
    "copy": "戴着手套就能捏起直径6.5毫米的圆柱针，抓取小物依然灵活。",
    "comparison": "综合按直径 6.5 毫米的小圆柱针判级，距最高档仅差 1 级。",
    "scope": "2021 年送检手套；该试验不衡量触屏效果。",
    "file": "mechanical-2021.pdf",
    "page": 3,
    "grade": {
      "kind": "grade",
      "value": 4,
      "max": 5
    },
    "detail": "2021年报告D210304049_2；4次圆柱针直径结果6.5、5.0、6.5、6.5毫米，综合按6.5毫米判4级（最高5级）；等级不是线性性能比例；不是触屏测试。"
  },
  {
    "key": "mechanical",
    "report": "D210304049_2",
    "standard": "EN 388（机械防护）",
    "title": "磨、撕、刺、割，逐项过检",
    "metric": "+300%",
    "unit": "耐磨最低400次 · 高于1级100次门槛",
    "copy": "4个试样耐磨最低达到400次，撕裂、穿刺、切割也一并完成测试。",
    "comparison": "耐磨 1 级 · 耐切割 1 级 · 抗撕裂 2 级 · 抗穿刺 1 级。",
    "scope": "2021 年送检样品；属于基础等级，不代表高等级防割或防刺。",
    "file": "mechanical-2021.pdf",
    "page": 3,
    "detail": "2021年报告D210304049_2；耐磨450、450、400、400次，最低400次判1/4级（2级门槛500次）；圆刀切割指数2.1，1/5级；撕裂46、31、52、51牛顿，最低31牛顿判2/4级；穿刺33、36、42、42牛顿，最低33牛顿判1/4级；非高等级防割防刺，不能据此推算使用寿命。"
  },
  {
    "key": "ph",
    "report": "D231022903_1",
    "standard": "ISO 3071（酸碱值）",
    "title": "送检部位，酸碱全部合格",
    "metric": "100%",
    "unit": "纯黑款送检3部位酸碱值符合率",
    "copy": "三处实测酸碱值在6.2到7.8之间，全都落在要求区间之内。",
    "comparison": "要求大于 3.5、小于 9.5；所测部位全部符合。",
    "scope": "2023 年纯黑款材料；酸碱值合格不等同无过敏。",
    "file": "chemical-black-2023.pdf",
    "page": 3,
    "detail": "2023年纯黑款报告D231022903_1；手背6.2、腕口6.3、触屏指尖7.8；报告要求3.5<值<9.5；仅代表送检3个部位，不能推导不过敏。"
  },
  {
    "key": "azo",
    "report": "D231022903_1",
    "standard": "ISO 14362（偶氮染料）",
    "title": "偶氮项目，远在限值之下",
    "metric": ">83.3%",
    "unit": "送检3部位芳香胺低于30毫克/千克限值",
    "copy": "手背、腕口、触屏指尖所测受限芳香胺都低于5毫克/千克，不到限值六分之一。",
    "comparison": "要求低于 30 毫克/千克；结果低于该要求值的六分之一。",
    "scope": "2023 年纯黑款材料；该数值不表示绝对零含量。",
    "file": "chemical-black-2023.pdf",
    "page": 3,
    "detail": "2023年纯黑款报告D231022903_1；手背、腕口、触屏指尖所测受限芳香胺均<5毫克/千克；报告要求<30毫克/千克；<5为报告结果，不等于零含量，也不代表安全性提升。"
  },
  {
    "key": "elements",
    "report": "D231022903_1",
    "standard": "ASTM F2617（元素筛查）",
    "title": "掌心防滑点，同样经过筛查",
    "metric": "<150",
    "unit": "纯黑款送检掌面锡筛查 · 百万分之一",
    "copy": "掌面灰色防滑硅胶点同样送检，锡元素筛查结果在要求之内。",
    "comparison": "锡元素筛查通过；黑灰款另有镉元素低于 100 百万分之一的记录。",
    "scope": "对应报告所列材料；元素筛查不等同全部有机锡检测。",
    "file": "chemical-black-2023.pdf",
    "page": 3,
    "detail": "2023年纯黑款：带灰色硅胶点的掌面材料锡元素筛查<150百万分之一，符合<150要求；另：2021年黑灰款掌部灰色硅胶点镉<100百万分之一，符合要求，与前者为不同样品；元素筛查不等于全部有机锡检测，不能代表整只手套无害。"
  }
];
 const mechanicalLevels=[
  {name:'耐磨',actual:400,unit:'次',thresholds:[100,500,2000,8000],value:1},
  {name:'耐切割',actual:2.1,unit:'指数',thresholds:[1.2,2.5,5,10,20],value:1},
  {name:'抗撕裂',actual:31,unit:'牛顿',thresholds:[10,25,50,75],value:2},
  {name:'抗穿刺',actual:33,unit:'牛顿',thresholds:[20,60,100,150],value:1}
 ];
 function levelScale(value,max){return `<div class="rr-level-scale" role="img" aria-label="共 ${max} 级，当前第 ${value} 级">${Array.from({length:max},(_,i)=>`<span class="${i+1===value?'is-current':''}">${i+1}级${i+1===value?'<b>当前</b>':''}</span>`).join('')}</div>`;}
 function renderPerformance(s){
  if(s.key==='general')return `<div class="rr-performance"><div class="rr-level-heading"><b>手部灵巧度</b><span>共5级 · 当前4级</span></div>${levelScale(4,5)}<p>综合抓取直径6.5毫米圆柱针；5级对应5毫米。</p></div>`;
  if(s.key==='mechanical')return `<div class="rr-performance rr-mechanical-levels">${mechanicalLevels.map(r=>{const delta=Math.round((r.actual/r.thresholds[0]-1)*100);return `<div class="rr-mechanical-item"><div class="rr-level-heading"><b>${esc(r.name)} · ${r.actual}${r.unit}</b><strong>高于1级门槛 ${delta}%</strong></div>${levelScale(r.value,r.thresholds.length)}<p>1级门槛 ${r.thresholds[0]}${r.unit}；下一等级门槛 ${r.thresholds[r.value]}${r.unit}。</p></div>`;}).join('')}</div>`;
  const comparisons={water:['高出委托要求 >33.3%','实测 >20,000 毫米水柱；委托要求 15,000 毫米水柱。'],ph:['送检3个部位全部符合','实测 6.2—7.8；报告要求大于3.5、小于9.5。'],azo:['比报告限值低 >83.3%','所测受限芳香胺 <5 毫克/千克；报告限值 30 毫克/千克。'],elements:['锡元素筛查符合报告要求','实测 <150 百万分之一；报告要求 <150，无性能等级。']};
  const c=comparisons[s.key];return c?`<div class="rr-performance"><strong class="rr-comparison-result">${esc(c[0])}</strong><p>${esc(c[1])}</p></div>`:'';
 }
 function exactUnique(rows){return [...new Map(rows.map(row=>[JSON.stringify(row),row])).values()];}
 function evidenceFamily(row){
  if(/811/.test(row.standard))return 'water';
  if(/21420/.test(row.standard))return 'general';
  if(/388/.test(row.standard))return 'mechanical';
  if(/3071/.test(row.standard))return 'ph';
  if(/14362/.test(row.standard))return 'azo';
  return 'elements';
 }
 function correspondingEvidence(key,reports){
  return reports.map(report=>{
   const d=report.reading,rows=d.rows.map((row,index)=>({row,index})).filter(x=>evidenceFamily(x.row)===key);
   if(!rows.length)return '';
   return `<section class="rr-evidence-report"><h4>${esc(d.title)} · ${esc(report.reportNo)}</h4><p>${esc(d.date)} · ${esc(d.scope)}</p><div class="rr-table"><div class="rr-table-head"><span>检测项目</span><span>实测结果</span><span>与标准比较</span><span>实际使用意义</span></div>${rows.map(({row:r,index})=>`<div class="rr-row" data-reading-evidence="${esc(report.reportNo+':'+index)}"><div><b>${esc(r.name)}</b><p>${esc(r.what)}</p><small>${esc(r.standard)}</small></div><div class="rr-result"><strong>${esc(r.result)}</strong></div><div><p>${esc(r.comparison)}</p></div><div><p>${esc(r.meaning)}</p>${sourceLink(d.file,r.page,'查看原报告对应页')}</div></div>`).join('')}</div><p class="rr-boundary">${esc(d.boundary)}</p></section>`;
  }).join('');
 }
 function renderSelling(spu,reports){
  if(String(spu)!=='9002')return '';
  const ids=new Set(reports.map(r=>r.reportNo));
  const cards=sellingReadings.map(s=>{
   if(ids.has(s.report))return s;
   const report=reports.find(r=>r.reading.rows.some(row=>evidenceFamily(row)===s.key));
   if(!report)return null;
   const row=report.reading.rows.find(row=>evidenceFamily(row)===s.key);
   return {...s,standard:row.standard,title:row.name,metric:row.result,unit:report.reading.date+' · '+report.reading.scope,copy:row.meaning,alternate:true};
  }).filter(Boolean);
  return `<div class="rr-selling-grid rr-selling-compact">${cards.map(s=>`<article class="rr-selling-card" data-selling-standard="${esc(s.key)}"><div class="rr-selling-score"><span class="rr-standard-label">${esc(s.standard)}</span><strong>${esc(s.metric)}</strong><span class="rr-selling-unit">${esc(s.unit)}</span></div><div class="rr-selling-copy"><h3>${esc(s.title)}</h3><p>${esc(s.copy)}</p>${s.alternate?'':renderPerformance(s)}<details class="rr-selling-details"><summary>检测依据 · 样品、实测数据与原件</summary><div>${correspondingEvidence(s.key,reports)}</div></details></div></article>`).join('')}</div>`;
 }
 const copyKinds={
  "abrasion": {
    "name": "耐磨性能",
    "title": "耐磨实测，看它磨多久",
    "what": "用标准砂纸反复摩擦样品，记录磨穿前承受的循环次数",
    "benefit": "帮助判断掌面在搬运、抓握等日常摩擦中的耐用程度",
    "caution": "循环数取决于标准和送检部位，不同报告不宜直接比高低"
  },
  "cut": {
    "name": "防切割性能",
    "title": "防割实测，刀型标准分明",
    "what": "用圆刀、直刀（ISO 13997）或美标ANSI方法测切割阻力",
    "benefit": "为接触锋利边缘的作业挑选合适防割等级提供依据",
    "caution": "圆刀、直刀和美标是三套刻度，等级不能互相换算"
  },
  "tear": {
    "name": "抗撕裂性能",
    "title": "抗撕裂实测，切口受力看表现",
    "what": "在预先切开的样品上施力撕开，记录所需的最大力值",
    "benefit": "反映手套被勾出小口后，继续撕开的难易程度",
    "caution": "测的是已有切口的扩展阻力，不代表不会被勾破"
  },
  "puncture": {
    "name": "抗穿刺性能",
    "title": "抗穿刺实测，标准探针检验",
    "what": "用标准探针垂直压入样品，记录刺穿时所需的力值",
    "benefit": "可作为应对尖角、碎屑扎刺风险时的防护参考",
    "caution": "标准探针不同于针头；EN388与ANSI穿刺等级不可混用"
  },
  "dexterity": {
    "name": "手指灵巧度",
    "title": "灵巧实测，细小物件拿得稳",
    "what": "戴手套拾取不同直径的金属圆柱，以能拿起的最小直径定级",
    "benefit": "反映佩戴后完成精细抓取操作的灵活程度",
    "caution": "只反映圆柱拾取能力，不等同于触屏或所有操作体验"
  },
  "water": {
    "name": "耐水性能",
    "title": "耐水实测，潮湿环境有参考",
    "what": "按标准方法检测送检部位在水压或浸水条件下是否渗水",
    "benefit": "为雨雪、潮湿环境下的使用提供参考",
    "caution": "结果只对送检部位有效，接缝、袖口等未测部位需另行判断"
  },
  "ph": {
    "name": "酸碱值",
    "title": "酸碱度实测，贴肤更有数",
    "what": "检测材料水萃取液的酸碱度是否落在标准范围内",
    "benefit": "帮助判断接触皮肤的材料是否满足报告中的酸碱要求",
    "caution": "只测酸碱度，不是过敏或皮肤刺激测试"
  },
  "azo": {
    "name": "偶氮染料",
    "title": "偶氮染料限量检测",
    "what": "检测材料中能分解出特定芳香胺的偶氮染料含量",
    "benefit": "帮助确认染色材料是否符合目标市场的限量要求",
    "caution": "未检出是指低于检出限，不代表零含量或不含其他物质"
  },
  "chromium": {
    "name": "六价铬",
    "title": "六价铬筛查，皮革材料有依据",
    "what": "检测皮革等材料中六价铬含量是否低于规定限值",
    "benefit": "为贴肤佩戴的皮革类产品提供化学安全参考",
    "caution": "仅覆盖报告列明的送检材料与六价铬项目"
  },
  "metals": {
    "name": "元素筛查",
    "title": "重金属限量检测",
    "what": "检测报告列明元素的含量或释放量",
    "benefit": "帮助确认材料在目标市场的金属限量合规情况",
    "caution": "只覆盖报告列明的元素，未列项目不能视为已检测"
  },
  "chemical": {
    "name": "其他化学物质",
    "title": "特定化学物质检测",
    "what": "检测报告列明的邻苯二甲酸酯、多环芳烃等特定物质",
    "benefit": "帮助评估材料是否满足目标市场的化学法规要求",
    "caution": "结论只限列明项目和限值，不等于不含任何有害物"
  },
  "contactHeat": {
    "name": "接触热防护",
    "title": "接触热防护，热表面有参考",
    "what": "让样品接触设定温度的热源，测内侧升温到阈值所需时间",
    "benefit": "为接触热表面类作业选择合适防护等级提供依据",
    "caution": "等级温度不等于可以直接握持该温度物体多少秒"
  },
  "burning": {
    "name": "燃烧性能",
    "title": "阻燃实测，离火表现看得见",
    "what": "将样品置于火焰中，测离火后的续燃和阴燃时间",
    "benefit": "反映材料遇到明火时延缓燃烧的能力",
    "caution": "阻燃不等于防火，不代表可以长时间接触明火"
  },
  "convectiveHeat": {
    "name": "对流热防护",
    "title": "对流热防护，热气流有屏障",
    "what": "让样品暴露于火焰对流热，测内侧温升达阈值的时间",
    "benefit": "可作为靠近火焰、热气流作业时的隔热参考",
    "caution": "阈值时间是实验室条件下的结果，不等于安全作业时长"
  },
  "radiantHeat": {
    "name": "辐射热防护",
    "title": "辐射热防护，炉前作业有参考",
    "what": "用设定强度的辐射热照射样品，测热量传到阈值的时间",
    "benefit": "可作为面对炉口、热辐射源时的隔热表现参考",
    "caution": "只对应报告中的辐射强度，不能推及更高强度热源"
  },
  "moltenMetal": {
    "name": "熔融金属飞溅",
    "title": "熔融金属飞溅防护",
    "what": "按报告列明的小滴飞溅或大量熔融金属试验评估防护表现",
    "benefit": "为焊接、铸造等飞溅场景选择防护提供参考",
    "caution": "小飞溅和大量熔融金属是两项，等级要分开看"
  },
  "contactCold": {
    "name": "接触冷防护",
    "title": "接触冷防护，握冷物更从容",
    "what": "测样品接触低温表面时的热阻，评估隔冷能力",
    "benefit": "可作为搬运冷冻品、握冰冷金属时的隔冷表现参考",
    "caution": "等级不对应可接触某温度的时长或最低使用温度"
  },
  "convectiveCold": {
    "name": "对流冷防护",
    "title": "抗寒保暖，冷风环境实测",
    "what": "测样品在低温对流条件下的隔热值",
    "benefit": "反映在户外寒风、冷库环境中的保暖能力",
    "caution": "实验室隔热值不等于可耐受的户外最低温度"
  },
  "insulation": {
    "name": "保温热阻",
    "title": "保暖实测，隔冷有依据",
    "what": "测量材料阻隔热量传递的能力",
    "benefit": "为寒冷环境下选用保暖材料提供参考",
    "caution": "热阻不等于电绝缘，也不能直接换算最低使用温度"
  },
  "flexibility": {
    "name": "柔韧性能",
    "title": "柔韧实测，弯指握拳更自在",
    "what": "通过弯折、低温弯曲等方法评估材料的柔软和抗开裂表现",
    "benefit": "反映佩戴时弯指、握拳的舒适度和耐弯折程度",
    "caution": "测试温度以报告为准，常温项和低温项不能混看"
  },
  "seam": {
    "name": "接缝强度",
    "title": "接缝牢度实测",
    "what": "测缝合处在拉伸下的断裂或滑移强力",
    "benefit": "反映手套接缝在拉扯受力时的牢固程度",
    "caution": "只代表送检的接缝位置，不同部位的缝制可能不同"
  },
  "colorfastness": {
    "name": "色牢度",
    "title": "色牢度实测，少褪色少沾色",
    "what": "评估样品在水洗、摩擦、汗渍等条件下的褪色和沾色程度",
    "benefit": "反映使用和清洗中颜色的保持程度，以及是否容易染手",
    "caution": "只对送检色款有效，不同颜色、批次需分别核对"
  },
  "composition": {
    "name": "成分分析",
    "title": "材质成分，一目了然",
    "what": "对纤维或材料成分及比例做定性、定量分析",
    "benefit": "帮助核对标签成分与实际材料是否一致",
    "caution": "结果对应送检部位和样品，不是全部部件的成分"
  },
  "dimensions": {
    "name": "尺寸",
    "title": "尺码实测，选码有依据",
    "what": "按标准测量手掌宽、全长等尺寸并对应尺码",
    "benefit": "帮助买家对照手围、手长选择合适尺码",
    "caution": "尺寸只对应送检尺码，其他尺码不可套用"
  },
  "thickness": {
    "name": "厚度",
    "title": "厚度实测，薄厚心中有数",
    "what": "测量材料或指定部位的厚度数值",
    "benefit": "帮助权衡贴手手感和防护的厚实程度",
    "caution": "厚度不直接等于防护等级，需结合其他项目判断"
  },
  "mass": {
    "name": "克重/重量",
    "title": "克重实测，轻盈有据",
    "what": "测量面料单位面积克重或成品重量",
    "benefit": "反映佩戴的轻盈度和材料用料的厚实程度",
    "caution": "要区分g/m²和单只重量，单位不可混用"
  },
  "force": {
    "name": "断裂强力",
    "title": "拉伸强力，牢固程度有依据",
    "what": "拉伸样品，记录断裂时承受的力",
    "benefit": "比较报告所列材料在拉扯下的承受能力",
    "caution": "断裂力不等同防滑表现；老化前后应分别判断"
  },
  "powder": {
    "name": "粉末残留",
    "title": "粉末残留量检测",
    "what": "测一次性手套等产品表面残留的粉末含量",
    "benefit": "可作为对洁净度、少掉粉有要求的场景的参考",
    "caution": "粉末残留低不等于无菌或可作医用"
  },
  "battery": {
    "name": "电池安全",
    "title": "电气检测，加热配件有据可查",
    "what": "按报告项目核对电气参数与电池试验",
    "benefit": "帮助了解送检配件的电气参数与已完成的测试",
    "caution": "只针对送检电池型号，不代表整只手套的加热性能"
  },
  "transport": {
    "name": "运输鉴定",
    "title": "运输鉴定，出货有依据",
    "what": "UN38.3、MSDS或运输条件鉴定等运输类文件",
    "benefit": "支持含电池或特殊材料的产品办理空运、海运出货",
    "caution": "属于运输合规文件，不是产品性能或安全认证"
  },
  "certificate": {
    "name": "认证证书",
    "title": "认证证书一览",
    "what": "型式检验证书、合格证明等文件及其覆盖范围",
    "benefit": "展示产品取得的认证类型和适用标准",
    "caution": "需核对持证人、型号和有效期，过期证书不可沿用"
  },
  "other": {
    "name": "其他检测",
    "title": "更多检测项目",
    "what": "未归入以上类别的检测项目，按原报告名称展示",
    "benefit": "补充展示产品在特定方面的检测信息",
    "caution": "未分类项目需人工确认含义后，才能用于营销表述"
  }
}
;
 Object.assign(copyKinds,{
  impact:{name:'冲击防护',title:'冲击测试，受力表现有依据',what:'检测报告所列防护部位承受冲击后的传递力',benefit:'为需要冲击防护的场景提供选择依据',caution:'只覆盖送检部位，不能代表整只手套的抗冲击能力'},
  durability:{name:'耐久与机械性能',title:'机械耐久，逐项看表现',what:'按报告项目检验材料或成品的机械耐久表现',benefit:'帮助了解材料在指定试验下的承受能力',caution:'需查看具体试验方法，不能直接推算使用寿命'},
  support:{name:'支持文件',title:'支持报告，依据有迹可查',what:'记录证书或结论引用的其他试验文件',benefit:'帮助追溯结论的报告依据',caution:'支持文件不等于新增检测结论'}
 });
 copyKinds.cut.what='用圆刀或直刀试验测量切割阻力，不同方法分别判级';
 copyKinds.mass.caution='面料每平方米克重与单只手套重量是不同指标';
 copyKinds.transport.what='记录锂电池运输试验概要、化学品安全技术说明书或运输条件鉴定等文件';
 // All-product presentation. Existing raw records remain available in the source fold.
 const classify=name=>{
  const rules=[[/耐磨/,'abrasion'],[/切割/,'cut'],[/撕裂/,'tear'],[/穿刺/,'puncture'],[/灵活|灵巧/,'dexterity'],[/水/,'water'],[/酸碱|pH/i,'ph'],[/偶氮/,'azo'],[/六价铬/,'chromium'],[/镉|铅|锡|镍/,'metals'],[/甲醛|富马|邻苯/,'chemical'],[/接触热/,'contactHeat'],[/燃烧/,'burning'],[/对流热/,'convectiveHeat'],[/辐射热/,'radiantHeat'],[/熔融/,'moltenMetal'],[/接触冷/,'contactCold'],[/对流冷/,'convectiveCold'],[/保温|热阻/,'insulation'],[/曲折/,'flexibility'],[/接缝/,'seam'],[/色牢度/,'colorfastness'],[/成分/,'composition'],[/尺寸|总长/,'dimensions'],[/厚度/,'thickness'],[/重量|克重/,'mass'],[/断裂力/,'force'],[/粉末/,'powder'],[/电气|电池|输入|输出/,'battery'],[/运输|UN38/i,'transport'],[/证书/,'certificate']];
  if(/冲击/.test(name))return 'impact';
  if(/耐久\/机械/.test(name))return 'durability';
  if(/支持报告/.test(name))return 'support';
  return rules.find(([re])=>re.test(name||''))?.[1]||'other';
 };
 const units=s=>String(s??'').replace(/mg\/kg/gi,'毫克/千克').replace(/mg\/L/gi,'毫克/升').replace(/ppm/gi,'百万分之一').replace(/mm/gi,'毫米').replace(/cm/gi,'厘米').replace(/\bN\b/g,'牛顿').replace(/\bcycles?\b/gi,'次').replace(/\bPASS\b/gi,'通过').replace(/\bFAIL\b/gi,'未通过');
 const num=v=>typeof v==='number'&&Number.isFinite(v);
 const fmt=v=>String(Math.round(v*10)/10);
 const categoryStandard={
  abrasion:/EN\s*388|ANSI|ASTM\s*D3884/i,cut:/EN\s*388|13997|ANSI|ASTM\s*F2992/i,tear:/EN\s*388|ANSI/i,puncture:/EN\s*388|ANSI|ASTM\s*F1342/i,
  dexterity:/21420|EN\s*420/i,water:/ISO\s*811|EN\s*511|AATCC|GB.*4744/i,ph:/3071|4045|21420|EN\s*420/i,azo:/14362|17234/i,chromium:/17075|21420|EN\s*420/i,
  metals:/F2617|1811|12472|EN\s*420|21420/i,contactHeat:/407|12127/i,burning:/407|15025/i,convectiveHeat:/407|9151/i,radiantHeat:/407|6942/i,moltenMetal:/407|9185|9150/i,
  contactCold:/511/i,convectiveCold:/511/i,flexibility:/511/i
 };
 function standardFor(item,key){
  const raw=String(item.standard||'').trim(),parts=raw.split(/[；;]/).map(s=>s.trim()).filter(Boolean);
  const matched=item.sourceVerified?parts:(categoryStandard[key]?parts.filter(s=>categoryStandard[key].test(s)):parts);
  if(!matched.length)return {text:'所属测试标准待核对',raw,known:false};
  const joined=[...new Set(matched)].join('；');
  return {text:joined+'（'+copyKinds[key].name+'）',raw:joined,known:true};
 }
 function scaleFor(key,standard){
  if(/ANSI/i.test(standard))return null; // Edition and method must be resolved before using an ANSI scale.
  if(key==='cut'&&/13997/.test(standard))return ['A','B','C','D','E','F'];
  if(/EN\s*388/i.test(standard)&&['abrasion','cut','tear','puncture'].includes(key))return Array.from({length:key==='cut'?5:4},(_,i)=>String(i+1));
  if(/21420|EN\s*420/i.test(standard)&&key==='dexterity')return ['1','2','3','4','5'];
  if(/EN\s*511/i.test(standard)&&['contactCold','convectiveCold'].includes(key))return ['1','2','3','4'];
  if(/EN\s*407/i.test(standard)&&['contactHeat','burning','convectiveHeat','radiantHeat','moltenMetal'].includes(key))return ['1','2','3','4'];
  return null;
 }
 function assessment(item){
  const key=classify(item.name||item.shortName),copy=item.sourceVerified?{...copyKinds[key],title:item.name,what:item.whatItTests||copyKinds[key].what,benefit:item.userMeaning||copyKinds[key].benefit,caution:'仅代表本报告的送检样品与测试条件'}:copyKinds[key],standard=standardFor(item,key),d=item.display||{};
  const variants=Array.isArray(item.variants)&&item.variants.length?item.variants:[{sample:item.sample,standard:item.standard,display:d}];
  const reasons=[...(item.reviewReasons||[])];
  const uncertain=item.reviewRequired||d.kind==='review'||variants.some(v=>v.reviewRequired||(v.reviewReasons||[]).length);
  if(uncertain)reasons.push('原始提取标记待核对');
  if(!standard.known)reasons.push('测试标准尚未明确');
  if(['azo','chromium','metals','chemical'].includes(key)&&[d,...variants.map(v=>v.display||{})].some(x=>x.unit&&!/^(mg\/kg|mg\/l|ppm|%|μg\/cm[²2]\/week|毫克\/千克|百万分之一)$/i.test(x.unit.trim())))reasons.push('结果单位与化学项目不匹配');
  let metric='已记录',unit='报告已有该项记录',comparison='报告未提供可计算的比较门槛',scale=null,current=null,percent=null;
  if(item.sourceVerified&&d.kind!=='grade'&&item.verifiedInterpretation){
   const v=item.verifiedInterpretation;metric=String(v.metric||d.valueText||d.status||'已记录');unit=v.unit??'';comparison=v.comparison||d.valueText||comparison;
  }else if(d.kind==='grade'){
   current=String(d.value??'').trim().toUpperCase();scale=item.sourceVerified&&item.verifiedScale?.length?item.verifiedScale.map(String):scaleFor(key,standard.raw);
   if(current==='X'){metric='未测试';unit='报告标记：未测试或不适用';comparison='未给出该项等级';scale=null;}
   else if(current==='0'){metric='0级';unit='未达到第1级门槛';comparison='不能将0级视为第1级';}
   else if(scale?.includes(current)){metric=current+'级';unit='共'+scale.length+'级 · 当前'+current+'级';comparison='等级为分档，不能按等级比例计算提升百分比';}
   else {metric= current?current+'级':'待核对';unit='报告登记等级 · 等级体系待核对';comparison='确认标准版本与试验方法后再比较';scale=null;reasons.push('等级体系尚未明确');}
   const gradeValues=variants.map(v=>String(v.display?.value??'').toUpperCase());
   if(gradeValues.some(v=>v!==current)){reasons.push('不同样品等级不同，需分别核对');scale=null;}
  }else if((d.kind==='upper-limit'||d.kind==='limit')&&num(d.value)&&num(d.max)&&d.max>0){
   const valid=variants.every(v=>{const x=v.display||{};return num(x.value)&&x.max===d.max&&x.unit===d.unit&&x.value<=x.max&&x.status==='通过'&&/^</.test(String(x.valueText||'').trim());});
   if(valid&&!reasons.length){
    const worst=Math.max(...variants.map(v=>v.display.value));
    percent=(1-worst/d.max)*100;metric=percent>0?'>'+String(Math.floor((percent+1e-9)*10)/10)+'%':'<'+fmt(worst);
    unit=percent>0?'低于报告限值 · '+copy.name:units(d.unit||'');
    comparison='实测 <'+fmt(worst)+' '+units(d.unit)+'；报告限值 '+fmt(d.max)+' '+units(d.unit);
   }else{metric=units(d.valueText||d.status||'已记录');unit='报告登记结果';comparison=units(d.standardText||comparison);if(!valid)reasons.push('限值关系需核对原文');}
  }else if(d.kind==='range'&&key==='ph'){
   const values=variants.flatMap(v=>Array.isArray(v.display?.value)?v.display.value:[v.display?.value]);
   if(values.length&&values.every(num)&&num(d.min)&&num(d.max)&&d.max>d.min&&variants.every(v=>v.display?.min===d.min&&v.display?.max===d.max)){
    const pass=values.filter(v=>v>d.min&&v<d.max).length;metric=fmt(pass/values.length*100)+'%';unit='送检'+values.length+'个结果位于要求区间';comparison='实测 '+fmt(Math.min(...values))+'—'+fmt(Math.max(...values))+'；报告范围 '+d.min+'—'+d.max;
   }else{metric=units(d.valueText||'已记录');unit='酸碱值登记结果';reasons.push('范围或送检结果不完整');}
  }else if(d.kind==='status'){
   metric=d.status==='通过'?'通过':d.status==='不通过'||d.status==='未通过'?'未通过':'已记录';unit='报告登记结论';comparison='该项为符合性判定，不换算性能百分比';
  }else if(d.kind==='value'){
   const vals=(Array.isArray(d.value)?d.value:[d.value]).filter(num);
   metric=vals.length?(vals.length>1?fmt(Math.min(...vals))+'—'+fmt(Math.max(...vals)):fmt(vals[0])):units(d.valueText||'已记录');unit=units(d.unit||'报告实测结果');
  }else{metric='已记录';unit='具体结果见检测依据';}
  if(item.sourceVerified&&item.verifiedInterpretation&&!reasons.length){const v=item.verifiedInterpretation;metric=String(v.metric||metric);unit=v.unit??unit;comparison=v.comparison||comparison;}
  if(reasons.length){metric='待核对';unit='原始结果保留在检测依据中';scale=null;percent=null;comparison=[...new Set(reasons)].join('；');}
  return {key,copy,standard,metric,unit,comparison,scale,current,percent,variants,explicitScale:!!item.sourceVerified,pending:!!reasons.length};
 }
 function genericScale(a){
  if(!a.scale)return '';
  const mechanical={abrasion:mechanicalLevels[0],cut:mechanicalLevels[1],tear:mechanicalLevels[2],puncture:mechanicalLevels[3]};
  const thresholds=!a.explicitScale&&/EN\s*388/i.test(a.standard.raw)&&!(/13997|ANSI/i.test(a.standard.raw))?mechanical[a.key]:null;
  const levels=a.current==='0'?['0',...a.scale]:a.scale;
  return '<div class="rr-level-scale" role="img" aria-label="'+esc('共'+a.scale.length+'级，当前'+a.current+'级')+'">'+levels.map(v=>'<span class="'+(v===a.current?'is-current':'')+'">'+esc(v)+'级'+(thresholds&&Number(v)>0?'<b>≥'+thresholds.thresholds[Number(v)-1]+thresholds.unit+'</b>':'')+(v===a.current?'<b>当前</b>':'')+'</span>').join('')+'</div>';
 }
 function genericCard(report,item,index){
  const a=assessment(item),raw=item.display||{},name=item.name||item.shortName||a.copy.name;
  const rawCoverage=item.editorialMetric?.coverageText||'';
  const coverage=item.sourceVerified?item.sample||'报告所列送检样品':/[\u4e00-\u9fff]/.test(rawCoverage)&&!/[a-z]{3}/i.test(rawCoverage)?rawCoverage:'报告所列送检样品';
  return '<article class="rr-selling-card rr-universal-card'+(a.pending?' rr-pending':'')+'" data-reading-item="'+esc(item.id||index)+'" data-reading-kind="'+a.key+'">'+
   '<div class="rr-selling-score"><span class="rr-standard-label">'+esc(a.standard.text)+'</span><strong class="'+(a.metric.length>9?'rr-long-metric':'')+'">'+esc(a.metric)+'</strong><span class="rr-selling-unit">'+esc(a.unit)+'</span></div>'+
   '<div class="rr-selling-copy"><h3>'+esc(a.copy.title)+'</h3><p>'+esc(name+'：'+a.copy.what+'。')+'</p>'+
   '<div class="rr-performance"><div class="rr-level-heading"><b>'+esc(name)+'</b><span>'+esc(coverage)+'</span></div>'+genericScale(a)+'</div>'+
   '<details class="rr-selling-details"><summary>检测依据 · '+esc(report.reportNo||report.title||'报告')+'</summary><div><p>'+esc(a.comparison)+'</p><p>'+esc(a.copy.benefit)+'。</p><p>'+esc(a.copy.caution)+'。</p>'+
   '<p>所属报告：'+esc(report.title||report.reportNo)+'；'+esc(report.reportNo||'编号待核对')+'；'+esc(report.date||'日期待核对')+'</p>'+
   (report.previousReportNo?'<p>上一份报告编号：'+esc(report.previousReportNo)+'（历史引用，不是本报告编号）</p>':'')+
   '<p>样品原文：'+esc(item.sample||(report.sampleObjects||[]).join('；')||'见原件')+'</p><p>原始登记：'+esc(units(raw.valueText||raw.status||'尚未提取'))+'；'+esc(units(raw.standardText||item.standard||'标准待核对'))+'</p>'+
   a.variants.map(v=>'<p>送检样品：'+esc(v.sample||'见原件')+'；结果 '+esc(units(v.display?.valueText||v.display?.status||'待提取'))+'；'+esc(v.standard||item.standard||'标准待核对')+'；第 '+esc((v.sourcePages||item.sourcePages||[]).join('、')||'待核对')+' 页</p>').join('')+'</div></details></div></article>';
 }
 function renderGeneric(spu,reports){
  if(!reports?.length)return '';
  const unique=exactUnique(reports);
  return '<section class="verified-report-reading rr-universal" data-report-reading="'+esc(spu)+'">'+unique.map(report=>{
   const rows=exactUnique(report.items||[]);
   return '<section class="rr-report-group" data-reading-report="'+esc(report.id||report.reportNo||report.title)+'"><header class="rr-report-group-head"><h3>'+esc(report.title||report.reportNo||'检测资料')+'</h3><span>'+esc(report.reportNo||'编号待提取')+' · '+rows.length+' 项</span></header>'+
    (rows.length?'<div class="rr-selling-grid rr-selling-compact">'+rows.map((item,i)=>genericCard(report,item,i)).join('')+'</div>':'<div class="rr-unparsed"><strong>原件已关联 · 具体项目待解读</strong><p>该文件尚未提取可核对的项目与结论。</p><details><summary>文件登记</summary><p>'+esc(report.sourcePath||report.title||'来源待核对')+'</p><p>'+esc((report.sampleObjects||[]).join('；'))+'</p></details></div>')+'</section>';
  }).join('')+'<details class="rr-source-details"><summary>查看报告原件与登记 <span>'+unique.length+' 份文件</span></summary><p>以上按现有报告登记整理；待核对标记保留，详细数据位于各项检测依据中。</p><a href="/api/product-reports?spu='+encodeURIComponent(spu)+'" download>下载本产品全部报告</a></details></section>';
 }

 function render(spu,reports){
  if(String(spu)!=='9002')return renderGeneric(spu,reports);
  const order=Object.keys(reviewed);const selected=exactUnique(reports||[]).filter(r=>r.reading).sort((a,b)=>order.indexOf(a.reportNo)-order.indexOf(b.reportNo));if(!selected.length)return'';
  const certs=String(spu)==='9002'?certificates:[];
  return `<section class="verified-report-reading" data-report-reading="${esc(spu)}">${renderSelling(spu,selected)}<details class="rr-source-details"><summary>报告原件与证书 <span>${selected.length} 份报告 · ${certs.length} 份证书</span></summary>
  ${certs.length?`<div class="rr-certificates">${certs.map(c=>`<article class="rr-certificate" data-reading-certificate="${esc(c.file)}"><span class="rr-kind">认证文件 · 法国皮革与鞋类技术中心签发</span><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p><dl><dt>覆盖范围</dt><dd>${esc(c.scope)}</dd><dt>签发日期</dt><dd>${esc(c.date)}</dd><dt>文件标注到期</dt><dd>${esc(c.expiry)}</dd></dl><p class="rr-boundary">${esc(c.note)}</p><footer><span>${esc(c.no)}</span>${sourceLink(c.file,1)}</footer></article>`).join('')}</div>`:''}
  <div class="rr-source-register">${selected.map(report=>{const d=report.reading;return `<p data-reading-report="${esc(report.reportNo)}"><b>${esc(report.reportNo)}</b> · ${esc(d.title)} · ${esc(d.date)} ${sourceLink(d.file,1,'查看完整原报告')}</p>`}).join('')}</div><p class="rr-audit">以上结果于 2026-10-28 对照原件复核；原始提取记录仍保留。等级、委托要求与实际使用效果分别说明。</p></details></section>`;
 }
  root.OzeroReportReading={review,render,assessment,classify};
})(typeof window==='undefined'?globalThis:window);
