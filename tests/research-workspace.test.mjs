import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ResearchWorkspace } from '../research-workspace.mjs';

test('shared research preserves ordered choices and rejects stale or invalid writes', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ozero-research-test-'));
  const dir = path.join(root, 'research'); mkdirSync(dir);
  const source = { title: '原始讨论', url: 'https://example.com/source', reader: { parts: [['用户', '具体经历', true]] } };
  writeFileSync(path.join(dir, '9058-materials.json'), JSON.stringify({ sources: { dog: source, bird: source }, people: [], brands: [], techs: [], patents: [], notes: [], associations: {} }));
  const state = { version: 1, items: [{ key: 'sources:dog', stage: '用户需求', note: '' }], custom: [] };
  writeFileSync(path.join(dir, '9058.json'), JSON.stringify({ productId: '9058', revision: 1, state }));
  try {
    const store = new ResearchWorkspace(root);
    const result = store.save({ expectedRevision: 1, actor: 'assistant', state: { ...state, items: [{ key: 'sources:bird', stage: '用户需求', note: '保留这个具体动作' }, ...state.items] } });
    assert.equal(result.revision, 2);
    assert.equal(result.updatedBy, 'assistant');
    const context = new ResearchWorkspace(root).context();
    assert.deepEqual(context.selections.map(c => c.key), ['sources:bird', 'sources:dog']);
    assert.equal(context.selections[0].sources[0].reader.parts[0][1], '具体经历');
    assert.equal(context.selections[0].note, '保留这个具体动作');
    assert.throws(() => store.save({ expectedRevision: 1, state }), e => e.status === 409);
    assert.throws(() => store.save({ expectedRevision: 2, state: { ...state, items: [...state.items, ...state.items] } }), e => e.status === 400);
    assert.throws(() => store.save({ expectedRevision: 2, state: { ...state, items: [{ key: 'sources:unknown', stage: '用户需求', note: '' }] } }), e => e.status === 400);
    assert.equal(store.read().revision, 2);
    const html = readFileSync(new URL('../research-9058.html', import.meta.url), 'utf8');
    for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(match[1]);
  } finally {
    for (const file of readdirSync(dir)) unlinkSync(path.join(dir, file));
    rmdirSync(dir); rmdirSync(root);
  }
});
