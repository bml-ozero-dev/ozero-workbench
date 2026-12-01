import test from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryApi } from '../library-api.mjs';

test('retry a disconnected read with a fresh connection', async () => {
  let calls = 0;
  const api = createLibraryApi('http://localhost', async (_url, options) => {
    assert.equal(options.headers.connection, 'close');
    if (++calls === 1) throw new TypeError('fetch failed');
    return Response.json({ sources: [] });
  });
  assert.deepEqual(await api('sources'), { sources: [] });
  assert.equal(calls, 2);
});

test('never replay a scan after an uncertain transport failure or a rejected request', async () => {
  let calls = 0;
  const api = createLibraryApi('http://localhost', async () => {
    calls++;
    throw new TypeError('fetch failed');
  });
  await assert.rejects(api('scan', { id: 'source' }), /fetch failed/);
  assert.equal(calls, 1);
  const denied = createLibraryApi('http://localhost', async () => {
    calls++;
    return Response.json({ error: 'denied' }, { status: 403 });
  });
  await assert.rejects(denied('sources'), /denied/);
  assert.equal(calls, 2);
});
