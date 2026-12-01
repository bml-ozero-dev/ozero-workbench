import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../assistant-sidebar.js',import.meta.url),'utf8');
const recovery=source.slice(source.indexOf(' async function recoverPending(){'),source.indexOf(' async function open(){'));
function harness(files=[],filesProduct='9002'){
 const pending={id:'pending-test',instruction:'归类这些图片',context:{product:'9002'},uploads:[{id:'test-image',url:'/data/images/test.png',originalName:'原附件.png',width:100,height:200}]};
 const env={pendingRequest:null,context:{product:'9002'},files,filesProduct,input:{value:''},drafts:new Map(),stored:JSON.stringify(pending),message:'',renderFiles:()=>{},api:async()=>{throw Object.assign(Error('missing'),{status:404});},loadHistory:async()=>{},poll:()=>{throw Error('must not replay');}};
 env.sessionStorage={getItem:()=>env.stored,removeItem:()=>{env.stored=null;}};env.error=m=>{env.message=m;};const context=vm.createContext(env);vm.runInContext(recovery,context);return {env,run:()=>vm.runInContext('recoverPending()',context)};
}
test('missing request restores text and uploaded attachment without replay',async()=>{
 const h=harness();await h.run();assert.equal(h.env.input.value,'归类这些图片');assert.equal(h.env.files[0].stored.id,'test-image');assert.equal(h.env.files[0].preview,'/data/images/test.png');assert.equal(h.env.stored,null);assert.match(h.env.message,/已恢复/);
});
test('recovery never relabels another product attachment and retains pending content',async()=>{
 const h=harness([{file:{name:'乙产品.png'},stored:{id:'other'}}],'8008');await h.run();assert.equal(h.env.filesProduct,'8008');assert.equal(h.env.files.length,1);assert.equal(h.env.input.value,'');assert.notEqual(h.env.stored,null);assert.match(h.env.message,/8008/);
});
