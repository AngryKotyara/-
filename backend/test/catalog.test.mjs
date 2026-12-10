import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getCatalog, getPatent, importCatalog, listPatents, openCatalog, readCatalog, seedPath } from '../src/catalog.mjs';

test('первичная загрузка, поиск, фильтры и страницы', t => {
  const db = openCatalog(':memory:');
  t.after(() => db.close());
  const seed = readCatalog(seedPath);
  assert.equal(getCatalog(db).documents.length, readCatalog(seedPath).documents.length);
  for (const category of ['foundation', 'frame', 'walls', 'roof', 'windows', 'systems']) {
    const page = listPatents(db, { category, limit: 5, offset: 0 });
    const expected = seed.documents.filter(x => x.category === category).length;
    assert.equal(page.total, expected); assert.equal(page.items.length, Math.min(expected, 5));
    assert.ok(page.items.every(x => x.category === category));
    const next = listPatents(db, { category, limit: 5, offset: 5 });
    assert.equal(new Set([...page.items, ...next.items].map(x => x.id)).size, Math.min(expected, 10));
  }
  const page = listPatents(db, { q: 'US 12698610 B2', limit: 24, offset: 0 });
  assert.equal(page.total, 1); assert.equal(page.items[0].id, 'US12698610B2');
  assert.equal(listPatents(db, { q: "' OR 1=1 --", limit: 24, offset: 0 }).total, 0);
  assert.equal(listPatents(db, { country: 'Польша', limit: 24, offset: 0 }).total, seed.documents.filter(x => x.country === 'Польша').length);
  assert.deepEqual(getPatent(db, seed.documents[0].id), seed.documents[0]);
  assert.equal(getPatent(db, 'UNKNOWN'), null);
});

test('импорт не удаляет остальные записи; база переживает перезапуск', t => {
  const dir = mkdtempSync(join(tmpdir(), 'radar-db-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'radar.sqlite');
  let db = openCatalog(file);
  try {
    const input = readCatalog(seedPath);
    const doc = { ...input.documents[0], title: 'Обновлённое описание' };
    importCatalog(db, { updated: input.updated, documents: [doc] });
    assert.equal(getCatalog(db).documents.length, readCatalog(seedPath).documents.length);
    db.close(); db = openCatalog(file);
    assert.equal(getPatent(db, doc.id).title, doc.title);
    assert.equal(getCatalog(db).documents.length, readCatalog(seedPath).documents.length);
  } finally { db.close(); }
});

test('ошибочный импорт откатывается целиком', t => {
  const db = openCatalog(':memory:'); t.after(() => db.close());
  const seed = readCatalog(seedPath);
  const [one, two] = seed.documents.filter(x => x.family).slice(0, 2);
  const original = seed.documents.find(x => x.id !== one.id && x.id !== two.id);
  const changed = { ...original, title: 'Не должно сохраниться' };
  const conflicting = { ...one, family: two.family };
  assert.throws(() => importCatalog(db, { updated: seed.updated, documents: [changed, conflicting] }));
  assert.equal(getPatent(db, original.id).title, original.title);
  assert.equal(getPatent(db, one.id).family, one.family);
  assert.throws(() => importCatalog(db, { updated: seed.updated, documents: [{ ...one, source: 'javascript:alert(1)' }] }));
  assert.equal(getCatalog(db).documents.length, readCatalog(seedPath).documents.length);
});
