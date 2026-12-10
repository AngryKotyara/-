import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { readCatalog, root, seedPath } from '../backend/src/catalog.mjs';

const catalog = readCatalog(seedPath);
for (const doc of catalog.documents) {
  if (doc.image && !existsSync(resolve(root, 'frontend/public', doc.image))) throw new Error(`Нет чертежа ${doc.id}`);
}
const views = JSON.parse(readFileSync(resolve(root, 'frontend/public/assets/atlas/views.json'), 'utf8'));
function checkReferences(value) {
  if (typeof value === 'string' && value.startsWith('assets/') && !existsSync(resolve(root, 'frontend/public', value))) throw new Error(`Нет файла ${value}`);
  if (Array.isArray(value)) value.forEach(checkReferences);
  else if (value && typeof value === 'object') Object.values(value).forEach(checkReferences);
}
checkReferences(views);
for (const name of ['app.js', 'house.js', 'viewer.js', 'dossier.js']) execFileSync(process.execPath, ['--check', resolve(root, 'frontend/public', name)]);
if (!existsSync(resolve(root, 'frontend/public/assets/atlas/house.glb'))) throw new Error('Нет 3D-модели');
console.log(`Проверено: ${catalog.documents.length} публикаций, чертежи, модель и JavaScript.`);
