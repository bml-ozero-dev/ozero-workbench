import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDirectory=path.dirname(fileURLToPath(import.meta.url));
export const dataDirectory='D:/AI-Control-Center/data/ozero-workbench';
export function manualProductCode(code){return ({'TD-005':'TD005','TD-006':'TD006'})[code]||code;}
export function readManualSource(){
  const directory=path.join(dataDirectory,'manual-catalog');
  const pages=JSON.parse(fs.readFileSync(path.join(directory,'source-pages.json'),'utf8'));
  const supplements=JSON.parse(fs.readFileSync(path.join(directory,'scanned-dimensions.json'),'utf8')).pages;
  for(const page of pages)if(supplements[page.page])page.dimensionSupplement=supplements[page.page];
  return {catalog:JSON.parse(fs.readFileSync(path.join(directory,'catalog.json'),'utf8')),pages};
}
export function extractDimensionTables(page){
  const supplement=page.dimensionSupplement;
  if(supplement)return supplement.tables.map(t=>({...structuredClone(t),page:page.page}));
  return (page.tables||[]).filter(t=>/尺\s*码/.test(t.rows[0]?.join('')||'')).map(t=>({
    page:page.page,title:/女款/.test(t.rows[0].join(''))?'女款尺寸':/男款/.test(t.rows[0].join(''))?'男款尺寸':'尺寸参数',
    rows:t.rows.map(row=>{
      const cells=row.map(cell=>String(cell).trim());
      // One source table stores the complete weight row in a merged cell.
      const split=cells[0].split(/\s{2,}/);
      return cells.slice(1).every(cell=>!cell)&&split.length===cells.length?split:cells;
    })
  }));
}
export function mergeManualCatalog(previous,catalog,pages){
  const state=structuredClone(previous),pageMap=new Map(pages.map(p=>[p.page,p])),assets=new Set(),grouped=new Map();
  for(const key of ['NAMES','PRODUCT_TASKS','PRODUCT_BATCHES','PRODMAT'])state[key]||={};
  const assetUrl=file=>{assets.add(file);return '/data/offline-assets/manual-catalog/'+encodeURIComponent(file);};
  for(const record of catalog.records){
    const code=manualProductCode(record.code),sheets=(record.sourcePages||[record.page]).map(number=>{
      const raw=pageMap.get(number);if(!raw)throw new Error(`缺少手册第 ${number} 页`);
      return {page:number,texts:(raw.texts||[]).map(t=>t.text),tables:(raw.tables||[]).map(t=>({rows:t.rows})),images:(raw.pictures||[]).map(p=>({url:assetUrl(p.file),pageImage:p.file===record.sourceImage}))};
    });
    const sourcePages=(record.sourcePages||[record.page]).map(n=>pageMap.get(n));
    const dimensionTables=sourcePages.flatMap(extractDimensionTables);
    if(!dimensionTables.length)throw new Error(`第 ${record.page} 页尚未整理尺寸，停止导入`);
    const dimensionIssues=sourcePages.flatMap(p=>(p.dimensionSupplement?.sourceIssues||[]).map(text=>({page:p.page,text})));
    const dimensionStatus=sourcePages.map(p=>p.dimensionSupplement?.dimensionStatus).filter(Boolean).join('；');
    const manual={...structuredClone(record),photoUrl:assetUrl(record.photo),materialMass:structuredClone(record.mass||{name:'',value:'',unit:''}),source:catalog.source,sourceSheets:sheets,dimensionTables,dimensionIssues,dimensionStatus,diagrams:[],dimensions:[],originalDescription:''};
    const records=grouped.get(code)||[];records.push(manual);grouped.set(code,records);
  }
  let added=0,preserved=0;
  for(const [code,records] of grouped){
    const task=state.PRODUCT_TASKS[code]||{};
    const old=[task.manualCatalog,...(task.manualCatalogVariants||[])].filter(Boolean);
    const merged=records.map(record=>{
      const existing=old.find(item=>item.page===record.page);
      if(!existing){added++;return record;}
      preserved++;
      // Fill new source fields without replacing existing edits or values.
      return {...record,...existing,sourceSheets:existing.sourceSheets||record.sourceSheets,dimensionTables:existing.dimensionTables?.length?existing.dimensionTables:record.dimensionTables,dimensionIssues:existing.dimensionIssues||record.dimensionIssues,dimensionStatus:existing.dimensionStatus??record.dimensionStatus};
    });
    for(const record of old)if(!merged.some(item=>item.page===record.page))merged.push(record);
    state.PRODUCT_TASKS[code]={...task,manualCatalog:merged[0],...(merged.length>1?{manualCatalogVariants:merged.slice(1)}:{})};
    if(!state.NAMES[code]||state.NAMES[code]===code)state.NAMES[code]=records[0].title;
    if(!state.PRODMAT[code])state.PRODMAT[code]=records[0].materials.map(m=>m.name).join('、');
    state.PRODUCT_BATCHES[code]||=[];
  }
  return {state,assets:[...assets],summary:{records:catalog.records.length,products:grouped.size,added,preserved,variants:[...grouped].filter(([,r])=>r.length>1).map(([code])=>code)}};
}
export function sourceAssetPath(file){
  if(path.basename(file)!==file)throw new Error('资料图片路径无效');
  const candidates=[path.join(dataDirectory,'manual-catalog/assets',file),path.join(appDirectory,'catalogue-assets',file)];
  const found=candidates.find(p=>fs.existsSync(p));if(!found)throw new Error(`缺少资料图片：${file}`);return found;
}
async function applyImport(){
  const response=await fetch('http://127.0.0.1:5090/api/state');if(!response.ok)throw new Error('无法读取工作台资料');
  const previous=await response.json(),{catalog,pages}=readManualSource(),result=mergeManualCatalog(previous.state,catalog,pages);
  const files=result.assets.map(file=>({file,source:sourceAssetPath(file)}));
  const backup=path.join(dataDirectory,'backups','manual-all-'+new Date().toISOString().replaceAll(':','-'));
  fs.mkdirSync(backup,{recursive:true});fs.writeFileSync(path.join(backup,'state-before-import.json'),JSON.stringify(previous));
  const destination=path.join(dataDirectory,'offline-assets/manual-catalog');fs.mkdirSync(destination,{recursive:true});
  for(const {file,source} of files)fs.copyFileSync(source,path.join(destination,file));
  const saved=await fetch('http://127.0.0.1:5090/api/state',{method:'PUT',headers:{'Content-Type':'application/json','x-ozero-state-version':previous.updatedAt},body:JSON.stringify(result.state)});
  if(!saved.ok)throw new Error(`导入未保存：${saved.status} ${await saved.text()}`);
  await saved.json();console.log(JSON.stringify({...result.summary,assets:files.length,backup,saved:true}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)&&process.argv.includes('--apply'))await applyImport();
