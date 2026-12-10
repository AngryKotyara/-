import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDossier, dossierSearchText } from './evidence.mjs';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const seedPath = resolve(root, 'backend/data/catalog.json');
export const categories = [
  { id: 'foundation', name: 'Фундамент' },
  { id: 'frame', name: 'Каркас и перекрытия' },
  { id: 'walls', name: 'Стены и фасады' },
  { id: 'roof', name: 'Кровля' },
  { id: 'windows', name: 'Окна и остекление' },
  { id: 'systems', name: 'Инженерные системы' },
];
const categoryIds = new Set(categories.map(x => x.id));
export const normalize = value => String(value).toLowerCase().replaceAll('ё', 'е');
const plainNumber = value => normalize(value).replace(/[^a-z0-9]/g, '');
const searchText = doc => normalize([
  doc.id, doc.title, doc.summary, doc.purpose, doc.how, doc.parts,
  doc.use, doc.ipc, doc.country, doc.owner, dossierSearchText(doc),
].flat().join(' '));
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function https(value) {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}
export function validateCatalog(catalog) {
  if (!catalog || !validDate(catalog.updated) || !Array.isArray(catalog.documents) || !catalog.documents.length) {
    throw new Error('Ожидается каталог с датой updated и непустым массивом documents');
  }
  const ids = new Set();
  const families = new Set();
  for (const doc of catalog.documents) {
    if (!doc || !/^[A-Z]{2}[A-Z0-9]+$/.test(doc.id) || ids.has(doc.id)) throw new Error('Некорректный или повторный номер публикации');
    ids.add(doc.id);
    for (const key of ['title', 'country', 'type', 'owner', 'summary', 'purpose', 'how', 'parts', 'status', 'ipc', 'sourceName']) {
      if (typeof doc[key] !== 'string' || !doc[key].trim()) throw new Error(`${doc.id}: отсутствует ${key}`);
    }
    if (!categoryIds.has(doc.category) || !validDate(doc.date) || !https(doc.source)) throw new Error(`${doc.id}: неверные категория, дата или источник`);
    if (doc.reviewed && !validDate(doc.reviewed)) throw new Error(`${doc.id}: неверная дата сверки`);
    if (!(typeof doc.use === 'string' && doc.use.trim()) && !(Array.isArray(doc.use) && doc.use.length && doc.use.every(x => typeof x === 'string' && x.trim()))) {
      throw new Error(`${doc.id}: не заполнено применение`);
    }
    if (doc.pdf && !https(doc.pdf)) throw new Error(`${doc.id}: неверная ссылка PDF`);
    if (doc.image && !/^assets\/[a-zA-Z0-9_-]+\.(png|webp|jpe?g)$/.test(doc.image)) throw new Error(`${doc.id}: неверный путь чертежа`);
    if (doc.family) {
      if (typeof doc.family !== 'string' || !/^\d+$/.test(doc.family) || families.has(doc.family)) throw new Error(`${doc.id}: неверное или повторное семейство`);
      families.add(doc.family);
    }
    validateDossier(doc, Boolean(catalog.evidenceRequired));
  }
  return catalog;
}
export const readCatalog = path => validateCatalog(JSON.parse(readFileSync(path, 'utf8')));

export function openCatalog(path = process.env.DATABASE_PATH || resolve(root, 'backend/var/radar.sqlite'), seed = seedPath) {
  if (path !== ':memory:') path = resolve(root, path);
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(readFileSync(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8'));
  const initialized = db.prepare("SELECT value FROM metadata WHERE key = 'updated'").get();
  if (!initialized && seed) {
    try { importCatalog(db, readCatalog(seed)); } catch (error) { db.close(); throw error; }
  }
  return db;
}

// An import merges records. It never deletes publications omitted from the input.
export function importCatalog(db, catalog) {
  validateCatalog(catalog);
  const requireEvidence = Boolean(catalog.evidenceRequired)
    || db.prepare("SELECT value FROM metadata WHERE key = 'evidence_required'").get()?.value === '1';
  for (const doc of catalog.documents) validateDossier(doc, requireEvidence);
  const insert = db.prepare(`INSERT INTO patents (id, category, country, type, date, family, search_text, document)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET category=excluded.category, country=excluded.country,
      type=excluded.type, date=excluded.date, family=excluded.family,
      search_text=excluded.search_text, document=excluded.document`);
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const doc of catalog.documents) {
      insert.run(doc.id, doc.category, doc.country, doc.type, doc.date, doc.family || null, searchText(doc), JSON.stringify(doc));
    }
    db.prepare(`INSERT INTO metadata (key, value) VALUES ('updated', ?)
      ON CONFLICT(key) DO UPDATE SET value = max(value, excluded.value)`).run(catalog.updated);
    if (requireEvidence) db.prepare("INSERT INTO metadata (key,value) VALUES ('evidence_required','1') ON CONFLICT(key) DO UPDATE SET value='1'").run();
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return catalog.documents.length;
}
export function getCatalog(db) {
  return {
    evidenceRequired: db.prepare("SELECT value FROM metadata WHERE key = 'evidence_required'").get()?.value === '1',
    updated: db.prepare("SELECT value FROM metadata WHERE key = 'updated'").get()?.value || '',
    documents: db.prepare('SELECT document FROM patents ORDER BY date DESC, id').all().map(x => JSON.parse(x.document)),
  };
}
export function getPatent(db, id) {
  const row = db.prepare('SELECT document FROM patents WHERE id = ?').get(id);
  return row ? JSON.parse(row.document) : null;
}
export function listPatents(db, params) {
  const conditions = [];
  const values = [];
  const term = normalize(params.q || '').trim();
  for (const key of ['category', 'country', 'type']) {
    if (params[key]) { conditions.push(`${key} = ?`); values.push(params[key]); }
  }
  if (term) {
    const words = term.split(/\s+/);
    const code = plainNumber(term);
    const expression = words.map(() => 'instr(search_text, ?) > 0').join(' AND ');
    if (/\d/.test(code)) {
      conditions.push(`(instr(lower(id), ?) > 0 OR (${expression}))`);
      values.push(code, ...words);
    } else {
      conditions.push(`(${expression})`);
      values.push(...words);
    }
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = db.prepare(`SELECT count(*) AS total FROM patents ${where}`).get(...values).total;
  const items = db.prepare(`SELECT document FROM patents ${where} ORDER BY date DESC, id LIMIT ? OFFSET ?`)
    .all(...values, params.limit, params.offset).map(x => JSON.parse(x.document));
  return { items, total, limit: params.limit, offset: params.offset };
}
