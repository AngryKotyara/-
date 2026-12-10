import { initAtlas } from "./house.js";
import { renderDossier, reviewLabels, dossierSearchText } from "./dossier.js";

const sections = [
  { id: "foundation", name: "Фундамент", pin: "Фундамент", icon: "foundation" },
  { id: "frame", name: "Каркас и перекрытия", pin: "Каркас", icon: "frame" },
  { id: "walls", name: "Стены и фасады", pin: "Фасад", icon: "wall" },
  { id: "roof", name: "Кровля", pin: "Кровля", icon: "roof" },
  { id: "windows", name: "Окна и остекление", pin: "Окна", icon: "window" },
  { id: "systems", name: "Инженерные системы", pin: "Инженерия", icon: "systems" },
];
const icons = {
  foundation: '<path d="M3 13h18v4H3zM6 17l-2 4m8-4v4m6-4 2 4M6 13V8l6-4 6 4v5"/>',
  frame: '<path d="M4 5h16v3H4zm2 3v12m12-12v12M4 20h16M6 13h12"/>',
  wall: '<path d="M3 5h18v14H3zM3 10h18M3 14h18M9 5v5m7 0v4m-7 0v5"/>',
  roof: '<path d="m2.5 12 9.5-8 9.5 8M5.5 10v9h13v-9M12 4v-1"/>',
  window: '<path d="M4 4h16v16H4zm8 0v16M4 12h16"/>',
  systems: '<path d="M3 6h9a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 0-2.5-2.5M3 18h9a2.5 2.5 0 1 1-2.5 2.5"/>',
  bookmark: '<path d="M6 4h12v16l-6-4-6 4z"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
const get = id => document.getElementById(id);
const catalog = get("catalog");
const query = get("query");
const countries = get("jurisdiction");
const documentTypes = get("document-type");
const savedButton = get("show-saved");
const cards = get("cards");
const modal = get("modal");
const detail = get("detail");
const storageKey = "radar-saved";
const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeZone: "UTC" });
const collator = new Intl.Collator("ru");
const plural = new Intl.PluralRules("ru");
const documentLabels = { one: "документ", few: "документа", many: "документов" };
const sourceDirectories = [
  ["Google Patents", "https://patents.google.com/"],
  ["Госреестр Казпатента", "https://gosreestr.kazpatent.kz/"],
  ["Европейское патентное ведомство", "https://data.epo.org/publication-server/"],
];
const additionalDirectories = [
  ["Espacenet", "https://worldwide.espacenet.com/"],
  ["WIPO PATENTSCOPE", "https://patentscope.wipo.int/"],
  ["USPTO", "https://www.uspto.gov/patents/search"],
  ["ФИПС", "https://www1.fips.ru/"],
  ["ЕАПВ", "https://www.eapo.org/"],
  ["CNIPA", "https://english.cnipa.gov.cn/"],
  ["J-PlatPat", "https://www.j-platpat.inpit.go.jp/"],
  ["KIPRIS", "https://www.kipris.or.kr/"],
  ["IP Australia", "https://ipsearch.ipaustralia.gov.au/patents"],
];

let documents = [];
let updatedDate = "";
let category = "";
let onlySaved = false;
let previousFocus;
let saved = new Set();

try {
  const stored = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
  if (Array.isArray(stored)) saved = new Set(stored);
} catch {
  // The catalogue also works with browser storage disabled.
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function sourceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? escapeHTML(url.href) : "";
  } catch {
    return "";
  }
}

function imageUrl(value) {
  return /^assets\/[a-zA-Z0-9_-]+\.(png|webp|jpe?g)$/.test(value) ? value : "";
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "" : dateFormat.format(date);
}

function documentCount(count) {
  return `${count} ${documentLabels[plural.select(count)]}`;
}

function normalize(value) {
  return String(value).toLowerCase().replaceAll("ё", "е");
}

function plainNumber(value) {
  return normalize(value).replace(/[^a-z0-9]/g, "");
}

function setOptions(element, values) {
  const previousValue = element.value;
  const options = [...new Set(values)].sort(collator.compare)
    .map(value => new Option(value, value));
  element.replaceChildren(element.options[0], ...options);
  if (values.includes(previousValue)) element.value = previousValue;
}

function renderSections() {
  const counts = new Map(sections.map(({id}) => [id, 0]));
  for (const document of documents) counts.set(document.category, (counts.get(document.category) || 0) + 1);
  get("categories").innerHTML = sections.map(section => `
    <button class="category" type="button" data-section="${section.id}" aria-pressed="${category === section.id}">
      ${icon(section.icon)}
      <strong>${section.name}</strong>
      <small>${documentCount(counts.get(section.id))}</small>
    </button>`).join("");
}

function matchesQuery(patent, term) {
  if (!term) return true;
  const code = plainNumber(term);
  if (code && /\d/.test(code) && plainNumber(patent.id).includes(code)) return true;
  const text = normalize([
    patent.id, patent.title, patent.summary, patent.purpose, patent.how, patent.parts,
    patent.ipc, patent.country, patent.owner, ...(Array.isArray(patent.use) ? patent.use : [patent.use]),
    dossierSearchText(patent),
  ].join(" "));
  return term.split(/\s+/).every(word => text.includes(word));
}

function patentCard(patent) {
  const section = sections.find(item => item.id === patent.category);
  const image = imageUrl(patent.image);
  const bookmarked = saved.has(patent.id);
  return `<article class="card">
    <div class="card-art${image ? "" : " empty-art"}">
      ${image
        ? `<img src="${image}" loading="lazy" alt="Чертёж ${escapeHTML(patent.id)}">`
        : `<span class="no-art">${icon(section?.icon || "frame")}Без иллюстрации</span>`}
      <button class="icon-button bookmark" type="button" data-save="${escapeHTML(patent.id)}"
        aria-label="${bookmarked ? "Убрать из избранного" : "В избранное"}: ${escapeHTML(patent.id)}"
        aria-pressed="${bookmarked}">${icon("bookmark")}</button>
    </div>
    <div class="card-body">
      <span class="tag">${escapeHTML(patent.country)} · ${escapeHTML(patent.type)}</span>
      ${patent.dossier ? `<span class="review-label">${escapeHTML(reviewLabels[patent.dossier.reviewStatus])}</span>` : ""}
      <h3><button class="card-open" type="button" data-open="${escapeHTML(patent.id)}">${escapeHTML(patent.title)}</button></h3>
      <p>${escapeHTML(patent.summary)}</p>
      <div class="card-meta">
        <span>${escapeHTML(patent.id)}</span>
        <time datetime="${escapeHTML(patent.date)}">${formatDate(patent.date)}</time>
      </div>
    </div>
  </article>`;
}

function renderCatalog() {
  const term = normalize(query.value.trim());
  const filtered = documents.filter(patent =>
    (!category || patent.category === category)
    && (!countries.value || patent.country === countries.value)
    && (!documentTypes.value || patent.type === documentTypes.value)
    && (!onlySaved || saved.has(patent.id))
    && matchesQuery(patent, term)
  );

  get("catalog-title").textContent = sections.find(section => section.id === category)?.name || "Каталог патентов";
  get("count").textContent = `Показано ${filtered.length} из ${documents.length}`;
  savedButton.setAttribute("aria-pressed", onlySaved);
  get("clear-filters").hidden = !category && !term && !countries.value && !documentTypes.value && !onlySaved;
  document.querySelectorAll("[data-section]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.section === category);
  });

  if (filtered.length > 0) {
    cards.innerHTML = filtered.map(patentCard).join("");
  } else {
    const heading = onlySaved && saved.size === 0 ? "В избранном пока пусто" : "Документы не найдены";
    const explanation = onlySaved && saved.size === 0
      ? "Нажмите значок закладки на интересующей карточке."
      : "Измените поисковый запрос или сбросьте фильтры.";
    cards.innerHTML = `<div class="empty-state"><h3>${heading}</h3><p>${explanation}</p></div>`;
  }
}

function applySection(id, changeAddress, scroll) {
  category = sections.some(section => section.id === id) ? id : "";
  if (changeAddress) {
    const hash = category ? `#${category}` : "#catalog";
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  if (documents.length) renderCatalog();
  if (scroll) catalog.scrollIntoView({ block: "start" });
}

function clearFilters() {
  query.value = "";
  countries.value = "";
  documentTypes.value = "";
  onlySaved = false;
}

function selectSection(id) {
  clearFilters();
  applySection(id, true, true);
}

function showDialog(content) {
  previousFocus = document.activeElement;
  detail.innerHTML = content;
  modal.showModal();
  modal.scrollTop = 0;
  get("close-modal").focus({ preventScroll: true });
}

function detailLink(url, label) {
  const safe = sourceUrl(url);
  return safe
    ? `<a class="button secondary" href="${safe}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)}</a>`
    : "";
}

function openPatent(id) {
  const patent = documents.find(item => item.id === id);
  if (!patent) return;

  const image = imageUrl(patent.image);
  const use = Array.isArray(patent.use)
    ? `<ol>${patent.use.map(step => `<li>${escapeHTML(step)}</li>`).join("")}</ol>`
    : `<p>${escapeHTML(patent.use)}</p>`;
  showDialog(`
    <div class="tag">${escapeHTML(patent.country)} · ${escapeHTML(patent.type)}</div>
    <h2 id="dialog-title">${escapeHTML(patent.title)}</h2>
    <dl class="facts">
      <div><dt>Номер публикации</dt><dd>${escapeHTML(patent.id)}</dd></div>
      <div><dt>Дата публикации</dt><dd>${formatDate(patent.date)}</dd></div>
      <div><dt>Заявитель по документу</dt><dd>${escapeHTML(patent.owner)}</dd></div>
      <div><dt>Классификация и тема</dt><dd>${escapeHTML(patent.ipc)}</dd></div>
    </dl>
    <div class="detail-links">
      ${detailLink(patent.source, `Публикация · ${patent.sourceName}`)}
      ${detailLink(patent.pdf, "Оригинал PDF")}
    </div>
    ${image ? `<figure class="patent-art"><img src="${image}" alt="Оригинальный патентный чертёж ${escapeHTML(patent.id)}"></figure>
      <p class="caption">Чертёж из публикации · обозначения оригинала</p>` : ""}
    ${patent.dossier ? renderDossier(patent) : `<h3>Назначение</h3><p>${escapeHTML(patent.purpose)}</p>
    <h3>Принцип действия</h3><p>${escapeHTML(patent.how)}</p>
    <h3>Состав</h3><p>${escapeHTML(patent.parts)}</p>
    <h3>Применение по описанию</h3>${use}`}
    <h3>Сведения о статусе</h3><p>${escapeHTML(patent.status)}</p>
    <p class="caption">Русское изложение по патентной публикации. При проектировании сверяйте узлы с исходными чертежами и расчётом для объекта.</p>
  `);
  detail.querySelectorAll("[data-dossier-jump]").forEach(button => button.addEventListener("click", () => {
    const target = get(button.dataset.dossierJump);
    target?.scrollIntoView({ behavior: "auto", block: "start" });
    const heading = target?.querySelector("h3");
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }));
}

function openSources() {
  const list = sources => `<ul class="sources-list">${sources.map(([name, url]) =>
    `<li><a href="${sourceUrl(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(name)}</a></li>`
  ).join("")}</ul>`;
  const jurisdictions = new Set(documents.map(document => document.country)).size;
  showDialog(`
    <h2 id="dialog-title">Источники и охват</h2>
    <p>В подборке ${documentCount(documents.length)}. Представлено ведомств и процедур: ${jurisdictions}.
      Для каждой записи указан источник, который использован при подготовке карточки.</p>
    <h3>Источники подборки</h3>${list(sourceDirectories)}
    <h3>Справочники для расширения поиска</h3>${list(additionalDirectories)}
    <p class="caption">Охват расширяется по запросам в чате. PCT обозначает международную публикацию заявки.
      Для актуального правового статуса проверяйте национальный или региональный реестр.</p>
  `);
}

function openUpdate() {
  const sectionName = sections.find(section => section.id === category)?.name;
  const prompt = sectionName
    ? `Обнови «Строительный радар». Найди новые патентные публикации для раздела «${sectionName}».`
    : "Обнови «Строительный радар». Найди новые патентные публикации по строительным конструкциям и инженерным системам.";
  showDialog(`
    <h2 id="dialog-title">Обновление через чат</h2>
    <p>Отправьте запрос в чат этого проекта. По нему я найду документы, подготовлю русские карточки и обновлю сайт.</p>
    <textarea id="update-prompt" aria-label="Текст запроса на обновление">${escapeHTML(prompt)}
Проверь номера, даты, оригиналы и дубли патентных семейств. Добавь назначение, состав, принцип действия, применение по документу и чертёж при наличии.</textarea>
    <button class="button primary" id="copy-prompt" type="button">Скопировать запрос</button>
    <span id="copy-status" role="status"></span>
    ${updatedDate ? `<p class="caption">Подборка обновлена ${formatDate(updatedDate)}</p>` : ""}
  `);
  get("copy-prompt").addEventListener("click", async () => {
    const input = get("update-prompt");
    try {
      await navigator.clipboard.writeText(input.value);
      get("copy-status").textContent = "Скопировано";
    } catch {
      input.focus();
      input.select();
      get("copy-status").textContent = "Текст выделен. Скопируйте его.";
    }
  });
}

get("categories").addEventListener("click", event => {
  const button = event.target.closest("[data-section]");
  if (button) selectSection(button.dataset.section);
});
get("filters").addEventListener("submit", event => event.preventDefault());
query.addEventListener("input", renderCatalog);
countries.addEventListener("change", renderCatalog);
documentTypes.addEventListener("change", renderCatalog);
savedButton.addEventListener("click", () => {
  onlySaved = !onlySaved;
  renderCatalog();
});
get("clear-filters").addEventListener("click", () => {
  clearFilters();
  applySection("", true, false);
  query.focus({ preventScroll: true });
});

cards.addEventListener("click", event => {
  const open = event.target.closest("[data-open]");
  if (open) {
    openPatent(open.dataset.open);
    return;
  }
  const bookmark = event.target.closest("[data-save]");
  if (!bookmark) return;

  const id = bookmark.dataset.save;
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...saved]));
  } catch {
    // The selection continues to work until the page closes.
  }
  if (onlySaved) {
    renderCatalog();
    savedButton.focus({ preventScroll: true });
  } else {
    bookmark.setAttribute("aria-pressed", saved.has(id));
    bookmark.setAttribute("aria-label", `${saved.has(id) ? "Убрать из избранного" : "В избранное"}: ${id}`);
  }
});

get("close-modal").addEventListener("click", () => modal.close());
modal.addEventListener("close", () => previousFocus?.focus({ preventScroll: true }));
modal.addEventListener("click", event => {
  if (event.target !== modal) return;
  const rect = modal.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right
    || event.clientY < rect.top || event.clientY > rect.bottom) modal.close();
});
document.querySelectorAll("[data-update]").forEach(button => button.addEventListener("click", openUpdate));
document.querySelectorAll("[data-sources]").forEach(button => button.addEventListener("click", openSources));
document.querySelectorAll("[data-clear-section]").forEach(link => link.addEventListener("click", event => {
  event.preventDefault();
  selectSection("");
}));

function followHash() {
  const id = location.hash.slice(1);
  if (sections.some(section => section.id === id)) {
    clearFilters();
    applySection(id, false, true);
  } else if (id === "catalog" && category) {
    clearFilters();
    applySection("", false, true);
  }
}
window.addEventListener("hashchange", followHash);
initAtlas(sections, selectSection);

try {
  const configResponse = await fetch("./config.json", { cache: "no-cache" });
  if (!configResponse.ok) throw new Error("Configuration unavailable");
  const config = await configResponse.json();
  const catalogUrl = new URL(config.catalogUrl, location.href);
  if (!["https:", "http:"].includes(catalogUrl.protocol)) throw new Error("Invalid catalogue URL");
  const response = await fetch(catalogUrl, { cache: "no-cache" });
  if (!response.ok) throw new Error("Catalogue unavailable");
  const data = await response.json();
  documents = data.documents;
  updatedDate = data.updated;
  get("updated").textContent = `Обновлено ${formatDate(updatedDate)}`;
  const jurisdictions = new Set(documents.map(document => document.country)).size;
  get("catalog-stats").innerHTML = `
    <div><dt>${documents.length}</dt><dd>Публикации</dd></div>
    <div><dt>${sections.length}</dt><dd>Разделы</dd></div>
    <div><dt>${jurisdictions}</dt><dd>Юрисдикции</dd></div>`;
  setOptions(countries, documents.map(document => document.country));
  setOptions(documentTypes, documents.map(document => document.type));
  followHash();
  renderSections();
  renderCatalog();
} catch {
  get("count").textContent = "Каталог не загрузился. Обновите страницу.";
}
