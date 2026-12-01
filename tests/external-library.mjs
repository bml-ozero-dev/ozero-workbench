import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createWorkbenchServer } from '../server.mjs';

const temporary=await mkdtemp(path.join(os.tmpdir(),'ozero-library-test-'));
let server,store,base;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
async function request(route,data,expected=200){const r=await fetch(base+'/api/library/'+route,data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,expected);return r.json();}
async function launch(){({server,store}=createWorkbenchServer({host:'127.0.0.1',port:0,dataDirectory:path.join(temporary,'data')}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;}
async function stop(){await new Promise(resolve=>server.close(resolve));server=null;}
async function scanned(id){await request('scan',{id},202);const deadline=Date.now()+4000;while(Date.now()<deadline){const s=(await request('sources')).sources.find(s=>s.id===id);if(s.job.status!=='running'){assert.equal(s.job.status,'complete',s.job.error);return;}await new Promise(r=>setTimeout(r,20));}assert.fail('扫描超时');}
try {
 await mkdir(path.join(temporary,'originals','子目录'),{recursive:true});
 for(let i=0;i<51;i++)await writeFile(path.join(temporary,'originals','子目录',`样本-${i}.png`),png);
 await writeFile(path.join(temporary,'originals','忽略.txt'),'not an image');
 await launch();store.database.prepare('INSERT INTO products(code,name) VALUES(?,?)').run('TEST','测试产品');
 store.database.prepare('INSERT INTO products(code,name) VALUES(?,?)').run('REPORT_ONLY','报告编号');
 store.saveState({NAMES:{TEST:'测试产品'},ITEMS:[{spu:'IMAGE_ONLY'}]});
 const choices=(await request('sources')).products;assert(choices.some(p=>p.code==='IMAGE_ONLY'));assert(!choices.some(p=>p.code==='REPORT_ONLY'));
 const page=await (await fetch(base+'/company-library')).text();new Function(page.match(/<script>([\s\S]*?)<\/script>/)[1]);assert.match(page,/连接并扫描/);
 await request('check',{root:path.join(temporary,'不存在')},400);
 const connected=await request('connect',{name:'测试图库',root:path.join(temporary,'originals')});
 assert.equal((await request('connect',{root:path.join(temporary,'originals')})).id,connected.id);
 await scanned(connected.id);
 let list=await request('assets');assert.equal(list.total,51);assert.equal(list.items.length,48);assert.equal((await request('assets?page=2')).items.length,3);
 const first=list.items[0];assert.deepEqual(Buffer.from(await(await fetch(base+first.url)).arrayBuffer()),png);
 await request('classify',{ids:[first.id],product:'UNKNOWN'},400);
 await request('classify',{ids:[first.id],product:'TEST',stage:'拍摄原片',role:'主图',platform:'天猫'});
 await request('classify',{ids:[first.id],product:'TEST',stage:'已制作成图',role:'主图',platform:'亚马逊'});
 await scanned(connected.id);list=await request('assets?product=TEST');assert.equal(list.total,1);assert.equal(list.items[0].id,first.id);assert.equal(list.items[0].assignments.length,2);
 assert.equal((await request('assets?pending=1')).total,50);
 await stop();await launch();assert.equal((await request('assets?product=TEST')).items[0].assignments.length,2);
 const outside=path.join(temporary,'outside.png');await writeFile(outside,png);
 store.database.prepare('UPDATE library_assets SET relative_path=? WHERE id=?').run('../outside.png',first.id);
 assert.equal((await fetch(base+first.url)).status,403);
 store.database.prepare('UPDATE library_assets SET relative_path=? WHERE id=?').run(first.relative_path,first.id);
 await rename(path.join(temporary,'originals'),path.join(temporary,'offline'));
 await request('scan',{id:connected.id},400);assert.equal((await request('assets?product=TEST')).total,1);
 await rename(path.join(temporary,'offline'),path.join(temporary,'originals'));
 await request('classify',{ids:[first.id],action:'clear'});assert.equal((await request('assets?product=TEST')).total,0);
 await request('disconnect',{id:connected.id});assert.equal((await request('assets')).total,0);
 assert.deepEqual(await readFile(path.join(temporary,'originals',first.relative_path)),png);
 console.log('通过：连接、扫描、分页、原图读取、多平台归类、重扫与重启保留、断线保留、路径限制、清除归类及断开不改原图。');
}finally{if(server)await stop();await rm(temporary,{recursive:true,force:true});}
