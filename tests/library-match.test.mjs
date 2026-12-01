import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createProductMatcher, matchSource } from '../library-match.mjs';

test('whole codes, Chinese neighbours, variants and ambiguous paths', () => {
  const match = createProductMatcher(['9002', '90020', 'TD006', 'A.1'].map(code => ({ code })));
  assert.deepEqual(match('90020/主图.jpg'), ['90020']);
  assert.deepEqual(match('手套9002黑色/01.jpg'), ['9002']);
  assert.deepEqual(match('td006/主图.jpg'), ['TD006']);
  assert.deepEqual(match('9002/对比TD006.jpg'), ['9002', 'TD006']);
  assert.deepEqual(match('A01.jpg'), []);
  assert.deepEqual(match('A.1.jpg'), ['A.1']);
  assert.deepEqual(match('9002B.jpg'), []);
});

test('preserve manual decisions, missing assets, ambiguity and cleared automatic matches', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE library_assets(id TEXT PRIMARY KEY, source_id TEXT, relative_path TEXT, missing INTEGER);
      CREATE TABLE library_assignments(asset_id TEXT,product TEXT,stage TEXT,role TEXT,platform TEXT,
        PRIMARY KEY(asset_id,product,stage,role,platform));
      INSERT INTO library_assets VALUES
        ('a','s','9002/main.jpg',0),('b','s','9002/manual.jpg',0),
        ('c','s','9002/TD006.jpg',0),('d','s','9002/missing.jpg',1),
        ('e','s','unknown.jpg',0),('f','other','9002/main.jpg',0);
      INSERT INTO library_assignments VALUES('b','TD006','已制作成图','主图','手工');`);
    const products = [{ code: '9002' }, { code: 'TD006' }];
    assert.deepEqual(matchSource(db, 's', products), { total: 4, matched: 1, preserved: 1, ambiguous: 1, unmatched: 1 });
    assert.equal(db.prepare('SELECT product FROM library_assignments WHERE asset_id=?').get('b').product, 'TD006');
    assert.equal(matchSource(db, 's', products).matched, 0);
    db.exec("DELETE FROM library_assignments WHERE asset_id='a'");
    assert.equal(matchSource(db, 's', products).matched, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM library_assignments WHERE asset_id IN ('a','c','d','e','f')").get().n, 0);
    db.exec("INSERT INTO library_assets VALUES('g','named-source','主图/01.jpg',0)");
    assert.equal(matchSource(db, 'named-source', products, '9002').matched, 1);
    assert.equal(db.prepare("SELECT product FROM library_assignments WHERE asset_id='g'").get().product, '9002');
  } finally { db.close(); }
});
