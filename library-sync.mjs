import { DatabaseSync } from 'node:sqlite';
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { matchSource } from './library-match.mjs';
import { createLibraryApi } from './library-api.mjs';

const data = process.env.OZERO_WORKBENCH_DATA;
if (!data) throw new Error('OZERO_WORKBENCH_DATA is required');
const config = JSON.parse(await readFile(process.env.OZERO_LIBRARY_CONFIG || '/config/library-sync.json', 'utf8'));
const base = 'http://127.0.0.1:5090';
const api = createLibraryApi(base);
const report = { startedAt: new Date().toISOString(), sources: [], errors: [] };
for (const root of config.roots) {
  try {
    const source = await api('connect', { root, name: path.basename(root) });
    const current = (await api('sources')).sources.find(row => row.id === source.id);
    if (current.job?.status !== 'running') await api('scan', { id: source.id });
    const deadline = Date.now() + 50 * 60 * 1000;
    while (true) {
      const status = (await api('sources')).sources.find(row => row.id === source.id);
      if (!status) throw new Error('Source was disconnected');
      if (status.job?.status === 'complete') break;
      if (status.job?.status !== 'running') throw new Error(status.job?.error || 'Scan interrupted');
      if (Date.now() > deadline) {
        await api('cancel', { id: source.id });
        throw new Error('Scan exceeded 50 minutes');
      }
      await setTimeout(2000);
    }
    const { products } = await api('sources');
    const db = new DatabaseSync(path.join(data, 'workbench.sqlite'));
    try {
      db.exec('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON');
      const summary = matchSource(db, source.id, products, path.basename(root));
      report.sources.push({ root, ...summary });
      console.log(JSON.stringify({ root, ...summary }));
    } finally { db.close(); }
  } catch (error) {
    const detail = { root, error: error.message, cause: error.cause?.code };
    report.errors.push(detail);
    console.error(JSON.stringify(detail));
  }
}
report.finishedAt = new Date().toISOString();
const destination = path.join(data, 'library-sync-last.json');
await writeFile(destination + '.tmp', JSON.stringify(report, null, 2));
await rename(destination + '.tmp', destination);
if (report.errors.length) process.exitCode = 1;
