import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { WorkbenchStore } from '../server.mjs';
import { createAssistantRoute } from '../assistant-service.mjs';

test('assistant request is idempotent, journal commit is atomic and survives restart',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'ozero-assistant-test-'));const store=new WorkbenchStore(dir);
 store.saveState({NAMES:{'9002':'原名称'},PRODUCT_TASKS:{'9002':{manualCatalog:{title:'原名称'}}},ITEMS:[],LISTINGS:[]});
 let calls=0;let route=createAssistantRoute(store,{planner:async()=>{calls++;return{reply:'改名',operations:[{kind:'product',field:'name',value:'新名称'}]};}});
 const server=createServer(async(req,res)=>route(req,res,new URL(req.url,'http://localhost')));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${server.address().port}/api/assistant`;
 const api=async(url,data)=>{const response=await fetch(base+url,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:undefined);return {status:response.status,...await response.json()};};
 try{
  const input={id:'test-request-0000001',revision:store.loadState().updatedAt,instruction:'改名称',context:{product:'9002',selectionVersion:1},uploads:[]};
  await api('/jobs',input);await api('/jobs',input);assert.equal(calls,1);
  const ready=await api('/jobs/'+input.id);assert.equal(ready.job.status,'ready');
  assert.equal((await api('/jobs/'+input.id+'/apply',{revision:'stale'})).status,409);
  const applied=await api('/jobs/'+input.id+'/apply',{revision:store.loadState().updatedAt});assert.equal(applied.job.status,'applied');assert.equal(store.loadState().state.NAMES['9002'],'新名称');
  const revision=store.loadState().updatedAt;await api('/jobs/'+input.id+'/apply',{revision});assert.equal(store.loadState().updatedAt,revision);
  route=createAssistantRoute(store);assert.equal((await api('/jobs/'+input.id)).job.status,'applied');
  const undone=await api('/jobs/'+input.id+'/undo',{revision});assert.equal(undone.job.status,'undone');assert.equal(store.loadState().state.NAMES['9002'],'原名称');
  const before=store.loadState();assert.throws(()=>store.saveState({...before.state,NAMES:{'9002':'未提交'}},before.updatedAt,()=>{throw Error('journal failure');}));assert.deepEqual(store.loadState(),before);
 }finally{await new Promise(r=>server.close(r));store.close();}
});
