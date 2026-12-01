import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../gallery-workspace.js',import.meta.url),'utf8');
test('拖动排序只提交当前用途的完整顺序并保留可撤销结果',async()=>{
 const rows=[{id:1,spu:'9002',seq:'01'},{id:2,spu:'9002',seq:'02'}],calls=[];
 const c=vm.createContext({bridge:{positionRows:()=>rows},runAction:async(...args)=>{calls.push(args);return{status:'applied',id:'job'}},notice:()=>{}});
 vm.runInContext(source.slice(source.indexOf(' async function reorder('),source.indexOf(' function openCompanyLibrary(')),c);
 await c.reorder(rows[1],1);assert.deepEqual(JSON.parse(JSON.stringify(calls[0][1].imageIds)),[2,1]);assert.equal(rows[0].seq,'01');assert.equal(calls[0][0].kind,'reorder');
});
test('拖到目标后方可以向后移动一格，拖到原位置不会重复提交',async()=>{
 const rows=[{id:1,spu:'9002'},{id:2,spu:'9002'},{id:3,spu:'9002'}],orders=[];
 const c=vm.createContext({bridge:{positionRows:()=>rows},runAction:async(action,options)=>{orders.push(Array.from(options.imageIds));return {status:'applied'};},notice:()=>{}});
 vm.runInContext(source.slice(source.indexOf(' async function reorder('),source.indexOf(' function openCompanyLibrary(')),c);
 await c.reorder(rows[0],2,true);
 await c.reorder(rows[1],1,true);
 assert.deepEqual(orders,[[2,1,3]]);
});
