// Match complete product codes, never substrings of another code.
export function createProductMatcher(products) {
  const entries = products.map(({ code }) => ({
    code,
    pattern: new RegExp(`(^|[^A-Z0-9])${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Z0-9])`, 'i'),
  }));
  return relativePath => entries.filter(row => row.pattern.test(relativePath)).map(row => row.code);
}

export function matchSource(database, sourceId, products, sourceName = '') {
  database.exec(`CREATE TABLE IF NOT EXISTS library_auto_matches (
    asset_id TEXT PRIMARY KEY REFERENCES library_assets(id) ON DELETE CASCADE,
    product TEXT NOT NULL, matched_at TEXT NOT NULL
  )`);
  const match = createProductMatcher(products);
  const assets = database.prepare(`SELECT id,relative_path FROM library_assets
    WHERE source_id=? AND missing=0`).all(sourceId);
  const classified = database.prepare('SELECT 1 FROM library_assignments WHERE asset_id=? LIMIT 1');
  const handled = database.prepare('SELECT 1 FROM library_auto_matches WHERE asset_id=?');
  const insert = database.prepare(`INSERT INTO library_assignments(asset_id,product,stage,role,platform)
    VALUES(?,?,'待确认','待确认','')`);
  const record = database.prepare('INSERT INTO library_auto_matches VALUES(?,?,?)');
  const summary = { total: assets.length, matched: 0, preserved: 0, ambiguous: 0, unmatched: 0 };
  for (let offset = 0; offset < assets.length; offset += 100) {
    database.exec('BEGIN IMMEDIATE');
    try {
      for (const asset of assets.slice(offset, offset + 100)) {
        if (classified.get(asset.id) || handled.get(asset.id)) summary.preserved++;
        else {
          const codes = match(`${sourceName}/${asset.relative_path}`);
          if (codes.length === 1) {
            insert.run(asset.id, codes[0]);
            record.run(asset.id, codes[0], new Date().toISOString());
            summary.matched++;
          } else if (codes.length > 1) summary.ambiguous++;
          else summary.unmatched++;
        }
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  return summary;
}
