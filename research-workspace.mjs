import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const stages = new Set(['用户需求', '参考方案', '9058 的机会', '待验证']);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const str = (value, max) => typeof value === 'string' && value.length <= max;

export class ResearchWorkspace {
  constructor(dataDirectory) {
    this.directory = path.join(dataDirectory, 'research');
    this.file = path.join(this.directory, '9058.json');
    this.materials = path.join(this.directory, '9058-materials.json');
  }
  read() {
    const document = JSON.parse(readFileSync(this.file, 'utf8'));
    return { ...document, url: '/research/9058' };
  }
  validate(state) {
    if (!state || !Array.isArray(state.items) || !Array.isArray(state.custom) || state.items.length > 300 || state.custom.length > 150) fail('收集记录格式错误');
    const materials = JSON.parse(readFileSync(this.materials, 'utf8'));
    const allowed = new Set(Object.keys(materials.sources).map(id => 'sources:' + id));
    for (const type of ['people', 'brands', 'techs', 'patents', 'notes']) for (const card of materials[type] || []) allowed.add(type + ':' + card.id);
    const customs = new Set();
    const custom = state.custom.map(card => {
      if (!card || !/^custom:[\w-]{1,100}$/.test(card.key) || customs.has(card.key) || !str(card.title, 120) || !card.title.trim() || !str(card.text, 2400) || !stages.has(card.stage) || !Array.isArray(card.links) || card.links.length > 300 || card.links.some(k => !str(k, 150))) fail('补充判断格式错误');
      customs.add(card.key); allowed.add(card.key);
      return { key: card.key, title: card.title, text: card.text, stage: card.stage, links: [...new Set(card.links)] };
    });
    for (const card of custom) if (card.links.some(k => !allowed.has(k))) fail('补充判断引用了不存在的资料');
    const seen = new Set();
    const items = state.items.map(item => {
      if (!item || !allowed.has(item.key) || seen.has(item.key) || !stages.has(item.stage) || !str(item.note, 1600)) fail('收集条目、顺序或备注格式错误');
      seen.add(item.key);
      return { key: item.key, stage: item.stage, note: item.note };
    });
    return { version: 1, items, custom };
  }
  save(input) {
    if (!input || !Number.isInteger(input.expectedRevision)) fail('保存前需要读取共享版本', 409);
    const current = this.read();
    if (input.expectedRevision !== current.revision) fail('共享记录已更新，本次修改未覆盖共享记录', 409);
    const state = this.validate(input.state);
    const now = new Date().toISOString();
    const document = { schema: 'ozero-research-workspace-v1', productId: '9058', revision: current.revision + 1, updatedAt: now, updatedBy: input.actor === 'assistant' ? 'assistant' : 'user', provenance: current.provenance, state: { ...state, savedAt: now } };
    mkdirSync(this.directory, { recursive: true });
    const temporary = this.file + '.tmp';
    writeFileSync(temporary, JSON.stringify(document, null, 2), { encoding: 'utf8', mode: 0o600 });
    if (existsSync(this.file)) writeFileSync(this.file + '.previous', readFileSync(this.file));
    renameSync(temporary, this.file);
    return { ...document, url: '/research/9058' };
  }
  context() {
    const document = this.read();
    const data = JSON.parse(readFileSync(this.materials, 'utf8'));
    const selections = document.state.items.map((item, index) => {
      const colon = item.key.indexOf(':');
      const type = item.key.slice(0, colon), id = item.key.slice(colon + 1);
      let card, refs = [];
      if (type === 'sources') { card = data.sources[id]; refs = [id]; }
      else if (type === 'custom') { card = document.state.custom.find(c => c.key === item.key); refs = (card?.links || []).filter(k => k.startsWith('sources:')).map(k => k.slice(8)); }
      else { card = (data[type] || []).find(c => c.id === id); refs = type === 'people' ? data.associations[id] || [] : type === 'techs' ? card?.refs || [] : [id]; }
      return { position: index + 1, ...item, card, sources: [...new Set(refs)].filter(id => data.sources[id]).map(id => ({ id, ...data.sources[id] })) };
    });
    return { productId: '9058', revision: document.revision, updatedAt: document.updatedAt, updatedBy: document.updatedBy, provenance: document.provenance, selections, url: document.url };
  }
}

export function createResearchRoute(dataDirectory) {
  const workspace = new ResearchWorkspace(dataDirectory);
  const json = (res, code, value) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(value)); };
  return async (req, res, url) => {
    const routes = ['/research/9058', '/api/research/9058', '/api/research/9058/context'];
    if (!routes.includes(url.pathname)) return false;
    try {
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) fail('仅限本机协同访问', 403);
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) fail('访问地址不受支持', 403);
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) fail('请从本机协同页面操作', 403);
      if (req.method === 'GET' && url.pathname === '/research/9058') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        res.end(readFileSync(path.join(appDir, 'research-9058.html')));
      } else if (req.method === 'GET') json(res, 200, url.pathname.endsWith('/context') ? workspace.context() : workspace.read());
      else if (req.method === 'PUT' && url.pathname === '/api/research/9058') {
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) fail('请提交结构化记录', 415);
        let length = 0; const chunks = [];
        for await (const chunk of req) { length += chunk.length; if (length > 512 * 1024) fail('收集记录过大', 413); chunks.push(chunk); }
        let input; try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail('记录格式错误'); }
        json(res, 200, workspace.save(input));
      } else json(res, 405, { error: '此接口不支持该操作' });
    } catch (error) {
      if (!error.status) console.error('[research-workspace] ' + error.message);
      json(res, error.status || 500, { error: error.status ? error.message : '共享资料读取或保存失败' });
    }
    return true;
  };
}
