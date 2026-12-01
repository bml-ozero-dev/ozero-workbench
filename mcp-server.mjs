import { createRequire } from 'node:module';
const require=createRequire(new URL('../../controller/package.json',import.meta.url));
const {McpServer}=require('@modelcontextprotocol/server');
const {StdioServerTransport}=require('@modelcontextprotocol/server/stdio');
const z=require('zod/v4');
const base='http://127.0.0.1:5090';
const server=new McpServer({name:'ozero-collections',version:'1.0.0'});
async function request(route,body){try{const r=await fetch(base+route,{signal:AbortSignal.timeout(15000),...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw new Error(data.error||'工作台读取失败');if(data.url)data.url=base+data.url;return {content:[{type:'text',text:JSON.stringify(data)}]};}catch(e){return {isError:true,content:[{type:'text',text:'资料集合操作失败：'+e.message+'。请确认产品资料工作台已启动。'}]};}}
const read={readOnlyHint:true,openWorldHint:false};
server.registerTool('search_products',{title:'查找产品货号',description:'按货号或产品名搜索已有产品。先搜索再加入资料集合，不猜测货号或合并近似款。',inputSchema:{query:z.string().max(100)},annotations:read},({query})=>request('/api/collections/products?q='+encodeURIComponent(query)));
server.registerTool('list_collections',{title:'查看已有资料集合',description:'查找之前整理的集合，优先更新同一集合，避免重复创建。集合持久保存在本机，不自动过期。',annotations:read},()=>request('/api/collections'));
server.registerTool('get_collection',{title:'读取集合与当前产品资料',description:'读取集合当前版本、手册材料与尺寸、图片、卖点及检测分类。待确认和缺失不能当作已确认。返回页面地址可供用户打开。',inputSchema:{id:z.string().max(100)},annotations:read},({id})=>request('/api/collections/'+encodeURIComponent(id)));
server.registerTool('save_collection',{title:'创建或更新资料集合页面',description:'按用户要求将产品集中展示。只改集合，不改原产品。无id时创建；更新必须先读取版本，传id及expectedRevision，并提交完整项目列表，省略项会从集合移除。重复货号可用于区分成人、童装等待确认要求，关系只写备注，不确认为产品事实。未知货号使用无code的label待确认项。持久保存在本机，不自动过期。成功后向用户展示返回的页面链接。',inputSchema:{id:z.string().max(100).optional(),expectedRevision:z.number().int().positive().optional(),title:z.string().min(1).max(100),note:z.string().max(2000).optional(),entries:z.array(z.object({code:z.string().max(100).optional(),label:z.string().max(160).optional(),note:z.string().max(1000).optional(),group:z.string().max(60).optional()})).max(100)},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}},input=>request('/api/collections',input));
await server.connect(new StdioServerTransport());
