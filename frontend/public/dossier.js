export const reviewLabels = {
  'full-text-reviewed': 'Описание и формула сверены',
  'partial-text-reviewed': 'Частичная сверка текста',
  'unavailable': 'Текст не получен',
  'identity-conflict': 'Расхождение источников',
};
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const href = value => { try { const u = new URL(value); return u.protocol === 'https:' ? escape(u.href) : ''; } catch { return ''; } };
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('.') : '';
const link = (url, label, cls = 'button secondary') => href(url) ? `<a class="${cls}" href="${href(url)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : '';
export function dossierSearchText(patent) {
  const d = patent.dossier;
  return d ? [d.originalTitle, d.applicationNumber, ...(d.inventors || []), ...d.sections.flatMap(s => s.paragraphs.map(p => p.text))].filter(Boolean).join(' ') : '';
}
function evidence(d, p) {
  const s = d.sources.find(x => x.id === p.sourceId);
  return link(p.href || s?.url, p.locator, 'evidence-ref');
}
export function renderDossier(patent) {
  const d = patent.dossier;
  if (!d) return '';
  const facts = [['Название в изученном источнике', d.originalTitle], ['Номер заявки', d.applicationNumber], ['Дата приоритета по источнику', date(d.priorityDate)], ['Дата подачи по источнику', date(d.bibliography?.filingDate)], ['Изобретатели по источнику', d.inventors?.join('; ')], ['Классификации в источнике', d.bibliography?.classificationCodes?.join('; ')]].filter(([,v]) => v);
  return `<div class="dossier-status"><strong>${escape(reviewLabels[d.reviewStatus] || 'Сверка не завершена')}</strong><span>Сверка ${date(d.reviewed)}</span>
    <p>Русское изложение только по указанным фрагментам публикации. Объём доступного текста приведён ниже; изложение не является полным или заверенным переводом.</p></div>
    <div class="detail-links">${link(d.fullText?.url || patent.source, 'Открыть доступный источник')}${link(d.fullText?.verifiedRussianUrl, 'Русский текст · машинный перевод')}</div>
    ${d.fullText?.note ? `<p class="caption">${escape(d.fullText.note)}</p>` : ''}
    ${d.sections.length ? `<nav class="dossier-nav" aria-label="Разделы досье">${d.sections.map(s => `<button type="button" data-dossier-jump="dossier-${escape(s.key)}">${escape(s.title)}</button>`).join('')}<button type="button" data-dossier-jump="dossier-sources">Источники и сверка</button></nav>` : ''}
    ${d.sections.map(s => `<section class="dossier-section" id="dossier-${escape(s.key)}" aria-labelledby="dossier-${escape(s.key)}-title"><h3 id="dossier-${escape(s.key)}-title">${escape(s.title)}</h3>${s.paragraphs.map(p => `<div class="evidence-paragraph"><p>${escape(p.text)}</p>${evidence(d,p)}</div>`).join('')}</section>`).join('')}
    ${d.missing.length ? `<section class="knowledge-gaps"><h3>Границы сведений и проверки</h3><dl>${d.missing.map(g => `<div><dt>${escape(g.topic)}</dt><dd>${escape(g.reason)}</dd></div>`).join('')}</dl></section>` : ''}
    <section class="dossier-section" id="dossier-sources"><h3>Источники и сверка</h3>
      ${facts.length ? `<dl class="facts">${facts.map(([k,v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join('')}</dl>` : ''}
      <ul class="dossier-source-list">${d.sources.map(s => `<li>${link(s.url,s.title,'source-title')}<p class="caption">Язык: ${escape(s.language || 'не определён')} · получен ${date(s.retrieved || d.reviewed)}</p></li>`).join('')}</ul>
      ${patent.corrections?.length ? `<details class="corrections"><summary>Исправления прежней карточки (${patent.corrections.length})</summary>${patent.corrections.map(c => `<div class="correction-item"><p><strong>Было:</strong> ${escape(typeof c.previous === 'string' ? c.previous : JSON.stringify(c.previous))}</p><p><strong>Уточнено:</strong> ${escape(typeof c.corrected === 'string' ? c.corrected : JSON.stringify(c.corrected))}</p><p>${escape(c.reason)}</p>${evidence(d,c)}</div>`).join('')}</details>` : ''}
    </section>`;
}
