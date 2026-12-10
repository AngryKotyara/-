const states = new Set(['full-text-reviewed', 'partial-text-reviewed', 'unavailable', 'identity-conflict']);
import { readFileSync } from 'node:fs';
const publications = new Set(JSON.parse(readFileSync(new URL('../data/publication-register.json', import.meta.url), 'utf8')).publications.map(p => p.id));
const text = v => typeof v === 'string' && v.trim().length > 0;
const https = v => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };
export function validateDossier(doc, required = false) {
  const d = doc.dossier;
  const fail = msg => { throw new Error(`${doc.id}: ${msg}`); };
  if (!publications.has(doc.id)) fail('номер отсутствует в проверяемом реестре публикаций; требуется отдельная сверка первоисточника');
  if (!d) { if (required) fail('обязательно проверенное досье'); return; }
  if (!states.has(d.reviewStatus) || !/^\d{4}-\d{2}-\d{2}$/.test(d.reviewed || '')) fail('некорректный уровень или дата сверки');
  if (!Array.isArray(d.sources) || !Array.isArray(d.sections) || !Array.isArray(d.missing)) fail('нет структуры источников, разделов или границ проверки');
  const ids = new Set();
  for (const s of d.sources) {
    if (!text(s.id) || ids.has(s.id) || !text(s.title) || !https(s.url) || !Array.isArray(s.sections)) fail('некорректный источник');
    ids.add(s.id);
  }
  const keys = new Set();
  for (const s of d.sections) {
    if (!/^[a-z][a-z-]*$/.test(s.key) || keys.has(s.key) || !text(s.title) || !Array.isArray(s.paragraphs) || !s.paragraphs.length) fail('некорректный раздел досье');
    keys.add(s.key);
    for (const p of s.paragraphs) if (!text(p.text) || !text(p.locator) || !ids.has(p.sourceId) || (p.href && !https(p.href))) fail('утверждение без источника или локатора');
  }
  if (d.reviewStatus === 'full-text-reviewed') {
    const covered = new Set(d.sources.flatMap(s => s.sections));
    if (!covered.has('description') || !covered.has('claims') || !d.sections.length || !text(d.originalTitle)) fail('полная сверка требует описания и формулы');
  }
  if (d.reviewStatus !== 'full-text-reviewed' && !d.missing.length) fail('не объяснены границы сверки');
  for (const gap of d.missing) if (!text(gap.topic) || !text(gap.reason)) fail('незаполненное ограничение сведений');
  if (d.fullText && !https(d.fullText.url)) fail('неверный адрес оригинала');
  if (d.fullText?.verifiedRussianUrl && !https(d.fullText.verifiedRussianUrl)) fail('неверный адрес перевода');
  for (const c of doc.corrections || []) if (c.field === 'id' || !text(c.field) || !text(c.reason) || !text(c.locator) || !ids.has(c.sourceId)) fail('исправление без основания или подмена номера');
}
export function dossierSearchText(doc) {
  const d = doc.dossier;
  return d ? [d.originalTitle,d.applicationNumber,...(d.inventors || []),...d.sections.flatMap(s => s.paragraphs.map(p => p.text))].filter(Boolean).join(' ') : '';
}
