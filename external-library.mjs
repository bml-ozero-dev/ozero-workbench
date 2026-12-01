import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { opendir, realpath, stat, access, readFile } from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';

const formats = { '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.gif':'image/gif', '.bmp':'image/bmp', '.avif':'image/avif' };
const stages = ['待确认','临时拍摄','拍摄原片','已制作成图'];
const roles = ['待确认','主图','副图','场景图','规格图','详情图','其他'];
const fail = (message, status=400) => { throw Object.assign(new Error(message), { status }); };
const within = (root, file) => { const relative=path.relative(root,file); return relative !== '..' && !relative.startsWith('..'+path.sep) && !path.isAbsolute(relative); };
const json = (res, status, value) => { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(value)); };
async function body(req) { let size=0, chunks=[]; for await (const chunk of req) { size+=chunk.length; if(size>512*1024) fail('提交内容过大',413); chunks.push(chunk); } try{return JSON.parse(Buffer.concat(chunks).toString());}catch{fail('提交内容格式错误');} }

export class ExternalLibrary {
  constructor(store) {
    this.store=store; this.db=store.database; this.jobs=new Map(); this.closed=false;
    this.db.exec(`CREATE TABLE IF NOT EXISTS library_sources(id TEXT PRIMARY KEY,name TEXT NOT NULL,root TEXT NOT NULL UNIQUE,scanned_at TEXT);
      CREATE TABLE IF NOT EXISTS library_assets(id TEXT PRIMARY KEY,source_id TEXT NOT NULL REFERENCES library_sources(id) ON DELETE CASCADE,relative_path TEXT NOT NULL,bytes INTEGER NOT NULL,modified REAL NOT NULL,seen TEXT NOT NULL,missing INTEGER NOT NULL DEFAULT 0,UNIQUE(source_id,relative_path));
      CREATE TABLE IF NOT EXISTS library_assignments(asset_id TEXT NOT NULL REFERENCES library_assets(id) ON DELETE CASCADE,product TEXT NOT NULL,stage TEXT NOT NULL,role TEXT NOT NULL,platform TEXT NOT NULL,PRIMARY KEY(asset_id,product,stage,role,platform));
      CREATE INDEX IF NOT EXISTS library_source_index ON library_assets(source_id,missing);
      CREATE INDEX IF NOT EXISTS library_product_index ON library_assignments(product,asset_id);`);
  }
  products() {
    const saved=this.store.loadState().state||{};
    const catalogue=new Map(this.db.prepare('SELECT code,name FROM products').all().map(p=>[p.code,p.name]));
    const codes=new Set([...Object.keys(saved.NAMES||{}),...Object.keys(saved.PRODUCT_TASKS||{}),...Object.keys(saved.PRODUCT_VARIANTS||{}),...Object.keys(saved.PRODUCT_BATCHES||{}),...(saved.ITEMS||[]).map(item=>item.spu).filter(Boolean)]);
    const names=new Map([...codes].map(code=>[code,saved.PRODUCT_TASKS?.[code]?.manualCatalog?.name||catalogue.get(code)||code]));
    if(!names.size)for(const [code,name] of catalogue)names.set(code,name);
    for(const [code,name] of Object.entries(saved.NAMES||{})) names.set(code,String(name));
    return [...names].map(([code,name])=>({code,name})).sort((a,b)=>a.code.localeCompare(b.code));
  }
  async checkRoot(value) {
    if(typeof value!=='string'||!path.isAbsolute(value.trim())) fail('请填写完整的本地目录或服务器共享目录');
    let root;
    try { root=await realpath(value.trim()); if(!(await stat(root)).isDirectory()) fail('该位置不是文件夹'); await access(root,constants.R_OK); const dir=await opendir(root); await dir.close(); }
    catch(error) { if(error.status)throw error; fail('目录不可访问，请检查地址、网络连接和运行工作台的账号权限'); }
    return root;
  }
  sources() {
    return this.db.prepare(`SELECT s.*,COUNT(a.id) AS total,COALESCE(SUM(a.missing),0) AS missing FROM library_sources s LEFT JOIN library_assets a ON a.source_id=s.id GROUP BY s.id ORDER BY s.name`).all().map(s=>({...s,job:this.jobs.has(s.id)?{...this.jobs.get(s.id),promise:undefined}:null}));
  }
  async connect(input) {
    const root=await this.checkRoot(input.root),name=String(input.name||path.basename(root)||root).trim().slice(0,100);
    const old=this.db.prepare('SELECT * FROM library_sources WHERE root=?').get(root);
    if(old)return old;
    const id=randomUUID(); this.db.prepare('INSERT INTO library_sources(id,name,root) VALUES(?,?,?)').run(id,name,root);
    return {id,name,root};
  }
  async scan(id) {
    const source=this.db.prepare('SELECT * FROM library_sources WHERE id=?').get(id); if(!source)fail('图库连接不存在',404);
    if(this.jobs.get(id)?.status==='running')fail('这个目录正在扫描',409);
    const root=await this.checkRoot(source.root);
    if(this.jobs.get(id)?.status==='running')fail('这个目录正在扫描',409);
    if(root!==source.root)fail('目录实际位置已变化，请重新连接');
    const job={status:'running',found:0,skipped:0,error:'',startedAt:new Date().toISOString()}; this.jobs.set(id,job);
    const token=randomUUID();
    const upsert=this.db.prepare(`INSERT INTO library_assets(id,source_id,relative_path,bytes,modified,seen,missing) VALUES(?,?,?,?,?,?,0) ON CONFLICT(source_id,relative_path) DO UPDATE SET bytes=excluded.bytes,modified=excluded.modified,seen=excluded.seen,missing=0`);
    const walk=async(folder)=>{
      const dir=await opendir(folder);
      for await(const entry of dir) {
        if(this.closed||job.cancelled) return;
        const file=path.join(folder,entry.name);
        if(entry.isSymbolicLink()){job.skipped++;continue;}
        if(entry.isDirectory()){await walk(file);continue;}
        if(!entry.isFile()||!formats[path.extname(entry.name).toLowerCase()]){job.skipped++;continue;}
        const info=await stat(file); if(this.closed||job.cancelled)return;
        upsert.run(randomUUID(),id,path.relative(root,file),info.size,info.mtimeMs,token);job.found++;
      }
    };
    job.promise=walk(root).then(()=>{
      if(this.closed)return;
      if(job.cancelled){job.status='cancelled';return;}
      this.db.prepare('UPDATE library_assets SET missing=1 WHERE source_id=? AND seen<>?').run(id,token);
      this.db.prepare('UPDATE library_sources SET scanned_at=? WHERE id=?').run(new Date().toISOString(),id);
      job.status='complete';
    }).catch(()=>{job.status='error';job.error='扫描未完成，请检查网络或子目录权限；已保存的分类仍然保留。';});
    return {...job,promise:undefined};
  }
  list(params) {
    const where=[],values=[];
    if(params.get('source')){where.push('a.source_id=?');values.push(params.get('source'));}
    if(params.get('q')){where.push('instr(lower(a.relative_path),lower(?))>0');values.push(params.get('q'));}
    if(params.get('product')){where.push('EXISTS(SELECT 1 FROM library_assignments x WHERE x.asset_id=a.id AND x.product=?)');values.push(params.get('product'));}
    if(params.get('pending')==='1')where.push("NOT EXISTS(SELECT 1 FROM library_assignments x WHERE x.asset_id=a.id AND x.product<>'')");
    const clause=where.length?' WHERE '+where.join(' AND '):'';
    const total=this.db.prepare('SELECT COUNT(*) AS n FROM library_assets a'+clause).get(...values).n;
    const page=Math.max(1,Math.min(Math.ceil(total/48)||1,parseInt(params.get('page'))||1));
    const items=this.db.prepare('SELECT a.*,s.name AS source_name FROM library_assets a JOIN library_sources s ON a.source_id=s.id'+clause+' ORDER BY a.relative_path,a.id LIMIT 48 OFFSET ?').all(...values,(page-1)*48);
    const assignments=this.db.prepare('SELECT product,stage,role,platform FROM library_assignments WHERE asset_id=?');
    return {total,page,pages:Math.ceil(total/48)||1,items:items.map(a=>({...a,assignments:assignments.all(a.id),url:'/api/library/assets/'+a.id+'/image'}))};
  }
  classify(input) {
    const ids=[...new Set(input.ids||[])]; if(!ids.length||ids.length>500)fail('请选择一到五百张图片');
    const product=String(input.product||'').trim(),stage=String(input.stage||'待确认'),role=String(input.role||'待确认'),platform=String(input.platform||'').trim().slice(0,80);
    if(product&&!this.products().some(p=>p.code===product))fail('货号不存在，请先在产品手册新建产品');
    if(!stages.includes(stage)||!roles.includes(role))fail('请选择有效的素材阶段和用途');
    if(input.action!=='clear'&&!product&&stage==='待确认'&&role==='待确认'&&!platform)fail('请至少选择一个归类信息');
    const find=this.db.prepare('SELECT id FROM library_assets WHERE id=?');
    for(const id of ids)if(!find.get(id))fail('部分图片已不在图库，请刷新',404);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const write=input.action==='clear'?this.db.prepare('DELETE FROM library_assignments WHERE asset_id=?'):this.db.prepare('INSERT OR IGNORE INTO library_assignments(asset_id,product,stage,role,platform) VALUES(?,?,?,?,?)');
      for(const id of ids)input.action==='clear'?write.run(id):write.run(id,product,stage,role,platform);
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
    return {saved:ids.length};
  }
  async route(req,res,url) {
    if(url.pathname==='/company-library'&&req.method==='GET') {
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(await readFile(new URL('./external-library.html',import.meta.url)));return true;
    }
    if(!url.pathname.startsWith('/api/library/'))return false;
    try {
      if(!['GET','HEAD'].includes(req.method)) {
        if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('请从工作台页面操作',403);
        if(!String(req.headers['content-type']||'').startsWith('application/json'))fail('请通过工作台提交操作',415);
      }
      const tail=url.pathname.slice('/api/library/'.length), method=req.method;
      if(tail==='sources'&&method==='GET')json(res,200,{sources:this.sources(),products:this.products()});
      else if(tail==='connect'&&method==='POST')json(res,200,await this.connect(await body(req)));
      else if(tail==='check'&&method==='POST')json(res,200,{ok:true,root:await this.checkRoot((await body(req)).root)});
      else if(tail==='scan'&&method==='POST')json(res,202,await this.scan((await body(req)).id));
      else if(tail==='cancel'&&method==='POST'){const job=this.jobs.get((await body(req)).id);if(job)job.cancelled=true;json(res,200,{ok:true});}
      else if(tail==='disconnect'&&method==='POST'){
        const {id}=await body(req);if(this.jobs.get(id)?.status==='running')fail('请先停止扫描',409);
        this.db.prepare('DELETE FROM library_sources WHERE id=?').run(id);this.jobs.delete(id);json(res,200,{ok:true});
      }
      else if(tail==='assets'&&method==='GET')json(res,200,this.list(url.searchParams));
      else if(tail==='classify'&&method==='POST')json(res,200,this.classify(await body(req)));
      else if(/^assets\/[^/]+\/image$/.test(tail)&&method==='GET') {
        const id=tail.split('/')[1],asset=this.db.prepare('SELECT a.*,s.root FROM library_assets a JOIN library_sources s ON a.source_id=s.id WHERE a.id=?').get(id);
        if(!asset)fail('图片不存在',404);
        let file;try {file=await realpath(path.join(asset.root,asset.relative_path));}catch{fail('原图暂时不可访问，请检查服务器连接',404);}
        if(!within(asset.root,file))fail('图片已移动到图库目录之外',403);
        const info=await stat(file);if(!info.isFile())fail('图片不可访问',404);
        res.writeHead(200,{'content-type':formats[path.extname(file).toLowerCase()]||'application/octet-stream','content-length':info.size,'cache-control':'private, max-age=60','x-content-type-options':'nosniff'});
        const stream=createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
      } else json(res,404,{error:'图库接口不存在'});
    }catch(error){if(!res.headersSent)json(res,error.status||500,{error:error.status?error.message:'图库操作失败，请检查服务日志和目录连接'});else res.destroy();}
    return true;
  }
  close(){this.closed=true;}
}
