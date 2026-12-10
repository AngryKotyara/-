import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { validateDossier } from '../src/evidence.mjs';
import { renderDossier } from '../../frontend/public/dossier.js';
const files = readdirSync(new URL('../data/enrichment/', import.meta.url)).filter(f => f.endsWith('.json'));
const examples = files.map(f => JSON.parse(readFileSync(new URL('../data/enrichment/' + f, import.meta.url), 'utf8')));
test('каждый абзац досье имеет источник и локатор', () => {
  for (const doc of examples) assert.doesNotThrow(() => validateDossier(doc, true));
});
test('сверка не может быть полной без описания и формулы', () => {
  const doc = structuredClone(examples.find(d => d.dossier.sections.length));
  assert.ok(doc);
  doc.dossier.reviewStatus = 'full-text-reviewed';
  doc.dossier.sources.forEach(s => { s.sections = ['abstract']; });
  assert.throws(() => validateDossier(doc, true), /описания и формулы/);
});
test('отсутствие источника или локатора блокирует технические дополнения', () => {
  const doc = structuredClone(examples.find(d => d.dossier.sections.length));
  doc.dossier.sections[0].paragraphs[0].locator = '';
  assert.throws(() => validateDossier(doc, true), /локатора/);
  const other = structuredClone(examples.find(d => d.dossier.sections.length));
  other.dossier.sections[0].paragraphs[0].sourceId = 'unverified-source';
  assert.throws(() => validateDossier(other, true), /источника/);
  const missing = structuredClone(examples[0]); delete missing.dossier;
  assert.throws(() => validateDossier(missing, true), /досье/);
});
test('рендеринг экранирует разметку и сохраняет границы проверки', () => {
  const doc = structuredClone(examples.find(d => d.dossier.sections.length));
  doc.dossier.sections[0].paragraphs[0].text = '<script>unsafe</script>';
  doc.dossier.sections[0].paragraphs[0].href = 'javascript:alert(1)';
  doc.dossier.reviewStatus = 'partial-text-reviewed';
  doc.dossier.missing = [{topic:'Проверка',reason:'Часть текста не получена'}];
  const html = renderDossier(doc);
  assert.ok(!html.includes('<script>')); assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Частичная сверка текста'));
  assert.ok(html.includes('Часть текста не получена'));
});
