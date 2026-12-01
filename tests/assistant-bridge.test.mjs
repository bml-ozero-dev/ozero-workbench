import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function queueSave(){'),html.indexOf("window.addEventListener('beforeunload'",html.indexOf('function queueSave(){')));

function harness(intervene=false){
 const state={note:'original'},node={tagName:'MAIN',inert:false,matches:()=>false};let applied=0;
 const env={window:{},document:{body:{children:[node]},getElementById:()=>null},structuredClone,clearTimeout,setTimeout:()=>0,storeImageFile:()=>{},persistTimer:null,persistReady:true,persistDirty:false,persistFailed:false,persistInFlight:null,persistRevision:'v1',persistRecoverySnapshot:null,cur:{spu:'9002'},databaseSnapshot:()=>state,saveDatabase:async()=>true,setSaveNotice:()=>{},refreshCurrentProductView:()=>{},applyDatabaseSnapshot:()=>{applied++;}};
 env.fetch=async url=>{if(url.includes('/jobs/')){if(intervene){state.note='late upload finished';vm.runInContext('queueSave()',context);}return {ok:true,json:async()=>({job:{id:'one',status:'applied'}})};}return {ok:true,json:async()=>({state:{note:'server update'},updatedAt:'v2'})};};
 const context=vm.createContext(env);vm.runInContext(source,context);
 return {env,node,state,get applied(){return applied;}};
}
test('assistant commit protects an ordinary upload that finishes during server commit',async()=>{
 const h=harness(true);await assert.rejects(h.env.window.OzeroAssistantBridge.commit('one','apply'),/已保留待保存副本/);
 assert.equal(h.applied,0);assert.equal(h.state.note,'late upload finished');assert.equal(h.env.persistRecoverySnapshot.note,'late upload finished');assert.equal(h.env.persistReady,false);assert.equal(h.node.inert,false);assert.equal(h.env.window.OzeroAssistantBridge.committing,false);
});
test('normal assistant commit refreshes the page and releases the interaction lock',async()=>{
 const h=harness();const job=await h.env.window.OzeroAssistantBridge.commit('one','apply');assert.equal(job.status,'applied');assert.equal(h.applied,1);assert.equal(h.env.persistRevision,'v2');assert.equal(h.node.inert,false);
});
