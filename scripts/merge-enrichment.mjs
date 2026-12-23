import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDossier } from '../backend/src/evidence.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const path = resolve(root, 'backend/data/catalog.json');
const catalog = JSON.parse(readFileSync(path, 'utf8'));
const sourceEvidence = JSON.parse(readFileSync(resolve(root, 'backend/data/source-evidence.json'), 'utf8'));
const allowed = new Set(catalog.documents.map(d => d.id));
const changes = new Map();
for (const name of readdirSync(resolve(root, 'backend/data/enrichment'))) {
  if (!name.endsWith('.json')) continue;
  const item = JSON.parse(readFileSync(resolve(root, 'backend/data/enrichment', name), 'utf8'));
  if (!allowed.has(item.id) || changes.has(item.id) || name !== item.id + '.json') throw new Error(`Неизвестная или повторная публикация: ${item.id}`);
  validateDossier(item, true);
  changes.set(item.id, item);
}
if (changes.size !== catalog.documents.length) throw new Error(`Готово ${changes.size} из ${catalog.documents.length}; общий каталог ещё не изменён`);
for (const doc of catalog.documents) {
  const item = changes.get(doc.id);
  for (const c of item.corrections || []) {
    if (!(c.field in doc) || c.field === 'id' || c.field === 'dossier') throw new Error(`${doc.id}: неизвестное поле ${c.field}`);
    if (JSON.stringify(doc[c.field]) !== JSON.stringify(c.previous) && JSON.stringify(doc[c.field]) !== JSON.stringify(c.corrected)) throw new Error(`${doc.id}: прежнее значение ${c.field} не совпадает`);
    doc[c.field] = c.corrected;
  }
  doc.dossier = item.dossier;
  const sourceRecord = sourceEvidence.records.find(r => r.id === doc.id);
  if (sourceRecord) doc.dossier.bibliography = { ...sourceRecord.dates, classificationCodes: sourceRecord.classificationCodes, source: sourceRecord.source };
  if (!doc.pdf && sourceEvidence.verifiedAdditionalPdfs[doc.id]) doc.pdf = sourceEvidence.verifiedAdditionalPdfs[doc.id];
  if (item.corrections?.length) doc.corrections = item.corrections;
}
catalog.evidenceRequired = true;
if (!catalog.updated || catalog.updated < '2026-12-10') catalog.updated = '2026-12-10';
writeFileSync(path, JSON.stringify(catalog, null, 2) + '\n');
console.log(`Объединены ${changes.size} досье. Новых публикаций не добавлено.`);
