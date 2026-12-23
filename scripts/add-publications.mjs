// Добавляет новые сверенные публикации в каталог, реестр номеров и enrichment.
// Вход: каталог с файлами ID.json в компактном формате (см. docs/PATENT_EVIDENCE.md).
// Запуск: node scripts/add-publications.mjs <папка> [--since YYYY-MM-DD] [--reviewed YYYY-MM-DD]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const input = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!input) throw new Error('Укажите папку с ID.json');
const reviewed = option('--reviewed') || new Date().toISOString().slice(0, 10);
const since = option('--since');
const catalogPath = resolve(root, 'backend/data/catalog.json');
const registerPath = resolve(root, 'backend/data/publication-register.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const registerText = readFileSync(registerPath, 'utf8');
const register = JSON.parse(registerText);
const names = { foundation: 'Основания и фундаменты', frame: 'Каркас и перекрытия', walls: 'Стены и фасады', roof: 'Кровля', windows: 'Окна и остекление', systems: 'Инженерные системы' };
const status = 'Вид и дата документа сверены с публикацией. Актуальное действие и делопроизводство проверяются по реестру соответствующего ведомства.';

const languageNames = { de: 'немецком', fr: 'французском', zh: 'китайском', ko: 'корейском', ja: 'японском', pl: 'польском' };
function fullTextNote(lang, machine) {
  const base = lang.split(/[ /]/)[0];
  if (base === 'ru') return 'Полный русскоязычный оригинал публикации. Изложение в карточке — сокращённое.';
  if (base === 'en') return 'Полный англоязычный оригинал публикации. Русское изложение — не полный дословный перевод.';
  const translated = /\/\s*en/.test(lang)
    ? ` Английский текст Google Patents — ${machine ? 'машинный перевод' : 'перевод'} оригинала.` : '';
  return `Полный оригинал публикации на ${languageNames[base] || base} языке. Русское изложение — не полный дословный перевод.${translated}`;
}

function expand(raw) {
  const d = raw.d;
  const page = d.page || (d.lang === 'ru' ? 'ru' : 'en');
  const source = `https://patents.google.com/patent/${raw.id}/${page}`;
  const machine = /машинн/.test(d.lang || '');
  const sources = [{
    id: 'publication',
    title: `${raw.id} — ${d.originalTitle}${machine ? ' (Google Patents, машинный перевод)' : ''}`,
    url: source, language: d.lang || 'en',
    sections: d.covered || ['description', 'claims', 'abstract', 'drawing-captions'],
    retrieved: reviewed,
  }];
  const dossier = {
    reviewed, reviewStatus: d.status, originalTitle: d.originalTitle,
    ...(d.applicationNumber ? { applicationNumber: d.applicationNumber } : {}),
    ...(d.priorityDate ? { priorityDate: d.priorityDate } : {}),
    ...(d.inventors?.length ? { inventors: d.inventors } : {}),
    sources,
    sections: d.sections.map(([key, title, paragraphs]) => ({ key, title, paragraphs: paragraphs.map(([text, locator]) => ({ text, sourceId: 'publication', locator })) })),
    missing: (d.missing || []).map(([topic, reason]) => ({ topic, reason })),
    fullText: { url: source, language: d.lang || 'en', note: d.fullTextNote || fullTextNote(d.lang || 'en', machine) },
  };
  return {
    id: raw.id, title: raw.title, category: raw.category, country: raw.country, date: raw.date, type: raw.type, owner: raw.owner,
    summary: raw.summary || raw.purpose, purpose: raw.purpose, how: raw.how, parts: raw.parts, use: raw.use, status,
    ipc: raw.ipc || names[raw.category], sourceName: 'Google Patents', source, reviewed,
    ...(raw.pdf ? { pdf: raw.pdf } : {}), dossier,
  };
}

const existing = new Set(catalog.documents.map(d => d.id));
const added = [];
for (const name of readdirSync(resolve(input)).filter(n => n.endsWith('.json')).sort()) {
  const raw = JSON.parse(readFileSync(resolve(input, name), 'utf8'));
  if (name !== raw.id + '.json') throw new Error(`${name}: имя файла не совпадает с номером`);
  if (existing.has(raw.id)) throw new Error(`${raw.id}: уже есть в каталоге`);
  if (since && raw.date < since) throw new Error(`${raw.id}: дата ${raw.date} раньше ${since}`);
  existing.add(raw.id);
  added.push(expand(raw));
}
if (!added.length) throw new Error('Нет новых публикаций');
for (const doc of added) if (!register.publications.some(p => p.id === doc.id)) register.publications.push({ id: doc.id, source: doc.source });
register.publications.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(registerPath, JSON.stringify(register, null, 2) + '\n');
const next = { ...catalog, updated: reviewed > catalog.updated ? reviewed : catalog.updated, documents: [...catalog.documents, ...added] };
try {
  const { validateCatalog } = await import('../backend/src/catalog.mjs');
  validateCatalog(next);
} catch (error) {
  writeFileSync(registerPath, registerText);
  throw error;
}
for (const doc of added) writeFileSync(resolve(root, 'backend/data/enrichment', doc.id + '.json'), JSON.stringify({ id: doc.id, dossier: doc.dossier }, null, 2) + '\n');
writeFileSync(catalogPath, JSON.stringify(next, null, 2) + '\n');
const counts = Object.fromEntries(Object.keys(names).map(k => [k, next.documents.filter(d => d.category === k).length]));
console.log(`Добавлено ${added.length}. Всего ${next.documents.length}.`, JSON.stringify(counts));
