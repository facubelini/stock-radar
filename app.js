import { getAll, add, remove } from "./tickers.js";
import { toggle, isPinned, list as listPins, clearAll } from "./pins.js";

const PROXY = "https://api.rss2json.com/v1/api.json?rss_url=";
const CACHE_KEY = "sr_cache";
const LAST_UPDATE_KEY = "sr_last_update";
const MAX_ITEMS = 8;
const CACHE_TTL = 10 * 60 * 1000;

// Google News RSS for a given ticker / company name
function newsUrl(sym) {
  const q = encodeURIComponent(`${sym} stock`);
  return `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`;
}

let cachedItems = {}; // sym -> [{...}]
let newGuids = new Set();

// ─── Utils ───────────────────────────────────────────────────────────────────

function stripHtml(html = "") {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d.textContent || d.innerText || "";
}
function truncate(str, n) {
  const s = str.trim();
  return s.length <= n ? s : s.slice(0, n) + "…";
}
function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 2) return "ahora";
  if (m < 60) return `hace ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h}h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "ayer";
  return `hace ${d}d`;
}
function makeGuid(item) {
  return item.guid || item.link || item.title || Math.random().toString(36);
}

// ─── Fetch ────────────────────────────────────────────────────────────────────

async function fetchTicker(sym) {
  const url = PROXY + encodeURIComponent(newsUrl(sym));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.status !== "ok") throw new Error("feed error");
  return (data.items || []).slice(0, MAX_ITEMS).map(item => {
    const rawTitle = item.title || "(sin título)";
    // Google News title format: "Article - Publisher Name"
    const sep = rawTitle.lastIndexOf(" - ");
    const title  = sep !== -1 ? rawTitle.slice(0, sep).trim() : rawTitle;
    const source = sep !== -1 ? rawTitle.slice(sep + 3).trim() : "Google News";
    return { guid: makeGuid(item), title, link: item.link || "#", description: "", pubDate: item.pubDate || "", source, sym };
  });
}

async function fetchAll(syms) {
  const results = await Promise.allSettled(syms.map(s => fetchTicker(s)));
  const out = {};
  syms.forEach((sym, i) => {
    out[sym] = results[i].status === "fulfilled" ? results[i].value : null;
  });
  return out;
}

// ─── Cache ────────────────────────────────────────────────────────────────────

function saveCache(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    localStorage.setItem(LAST_UPDATE_KEY,
      new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }));
  } catch {}
}
function loadCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (!raw || Date.now() - raw.ts > CACHE_TTL) return null;
    return raw.data;
  } catch { return null; }
}

// ─── Render helpers ───────────────────────────────────────────────────────────

function makeNewsItem(item, inPinSection = false) {
  const pinned = isPinned(item.guid);
  const isNew = newGuids.has(item.guid);
  const li = document.createElement("li");
  li.className = "news-item" + (pinned ? " pinned" : "");
  li.dataset.guid = item.guid;
  li.innerHTML = `
    <div class="item-header">
      ${isNew ? '<span class="badge-new">NUEVO</span>' : ""}
      <a href="${item.link}" target="_blank" rel="noopener" class="item-title">${item.title}</a>
      <button class="btn-pin ${pinned ? "is-pinned" : ""}" title="${pinned ? "Despinear" : "Pinear"}">
        ${pinned ? "📌" : "📍"}
      </button>
    </div>
    ${item.description ? `<p class="item-desc">${item.description}</p>` : ""}
    <div class="item-footer">
      ${inPinSection ? `<span class="item-ticker-tag">${item.sym}</span>` : ""}
      <span class="item-source">${item.source}</span>
      ${item.pubDate ? `<span class="item-date">${relativeTime(item.pubDate)}</span>` : ""}
      <a href="${item.link}" target="_blank" rel="noopener" class="item-link">🔗 Ver original</a>
    </div>
    <div class="item-separator"></div>`;
  li.querySelector(".btn-pin").addEventListener("click", () => {
    const nowPinned = toggle(item);
    const btn = li.querySelector(".btn-pin");
    btn.textContent = nowPinned ? "📌" : "📍";
    btn.classList.toggle("is-pinned", nowPinned);
    li.classList.toggle("pinned", nowPinned);
    renderPinned();
    if (inPinSection) li.remove();
  });
  return li;
}

// ─── Pinned ───────────────────────────────────────────────────────────────────

function renderPinned() {
  const pins = listPins();
  const section = document.getElementById("pinned-section");
  const ul = section.querySelector(".news-list");
  const count = section.querySelector(".pin-count");
  const empty = section.querySelector(".pin-empty");
  count.textContent = pins.length ? `(${pins.length})` : "";
  ul.innerHTML = "";
  if (!pins.length) { empty.style.display = ""; return; }
  empty.style.display = "none";
  pins.forEach(item => ul.appendChild(makeNewsItem(item, true)));
}

// ─── Cards ─────────────────────────────────────────────────────────────────────

function makeCard(ticker, items) {
  const { sym, label } = ticker;
  const card = document.createElement("div");
  card.className = "ticker-card";
  card.id = `card-${sym}`;

  const failed = items === null;
  const empty = !failed && items.length === 0;

  card.innerHTML = `
    <div class="card-header">
      <div class="card-title-row">
        <span class="ticker-sym">${sym}</span>
        ${label !== sym ? `<span class="ticker-label">${label}</span>` : ""}
      </div>
      <div class="card-actions">
        <button class="btn-refresh-card icon-btn" data-sym="${sym}" title="Actualizar">↻</button>
        <button class="btn-remove-card icon-btn danger" data-sym="${sym}" title="Quitar ticker">✕</button>
      </div>
    </div>
    <ul class="news-list">
      ${failed ? '<li class="status-msg error">⚠ No se pudo cargar el feed.</li>' : ""}
      ${empty ? '<li class="status-msg">Sin noticias recientes.</li>' : ""}
    </ul>`;

  if (!failed && !empty) {
    const ul = card.querySelector(".news-list");
    items.forEach(item => ul.appendChild(makeNewsItem(item)));
  }

  card.querySelector(".btn-remove-card").addEventListener("click", () => {
    remove(sym);
    card.remove();
    if (!document.querySelector(".ticker-card")) showEmpty();
  });

  card.querySelector(".btn-refresh-card").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.classList.add("spinning");
    btn.disabled = true;
    try {
      const fresh = await fetchTicker(sym);
      cachedItems[sym] = fresh;
      const ul = card.querySelector(".news-list");
      ul.innerHTML = "";
      fresh.forEach(item => ul.appendChild(makeNewsItem(item)));
    } catch {
      card.querySelector(".news-list").innerHTML = '<li class="status-msg error">⚠ Error al actualizar.</li>';
    }
    btn.classList.remove("spinning");
    btn.disabled = false;
  });

  return card;
}

function showEmpty() {
  const grid = document.getElementById("cards-grid");
  if (!grid.querySelector(".no-tickers")) {
    grid.innerHTML = '<p class="no-tickers">Agregá un ticker arriba para empezar a ver noticias.</p>';
  }
}

// ─── Full render ──────────────────────────────────────────────────────────────

function renderCards(tickers, data) {
  const grid = document.getElementById("cards-grid");
  grid.innerHTML = "";
  if (!tickers.length) { showEmpty(); return; }
  tickers.forEach(t => grid.appendChild(makeCard(t, data[t.sym] ?? [])));
}

function renderLastUpdate() {
  const t = localStorage.getItem(LAST_UPDATE_KEY);
  const el = document.getElementById("last-update");
  if (el) el.textContent = t ? `Última actualización: ${t}` : "";
}

// ─── Add ticker UI ────────────────────────────────────────────────────────────

function initAddTicker() {
  const form = document.getElementById("form-add");
  const input = document.getElementById("input-ticker");
  const inputLabel = document.getElementById("input-label");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const sym = input.value.trim().toUpperCase();
    const label = inputLabel.value.trim();
    if (!sym) return;

    const ok = add(sym, label);
    if (!ok) { input.focus(); return; }

    input.value = "";
    inputLabel.value = "";

    // Remove "no tickers" placeholder
    const noT = document.querySelector(".no-tickers");
    if (noT) noT.remove();

    // Fetch and add card
    const grid = document.getElementById("cards-grid");
    const placeholder = document.createElement("div");
    placeholder.className = "ticker-card loading-card";
    placeholder.id = `card-${sym}`;
    placeholder.innerHTML = `
      <div class="card-header">
        <span class="ticker-sym">${sym}</span>
        <span class="loading-dot"></span>
      </div>`;
    grid.prepend(placeholder);

    try {
      const items = await fetchTicker(sym);
      cachedItems[sym] = items;
      const card = makeCard({ sym, label: label || sym }, items);
      placeholder.replaceWith(card);
    } catch {
      const card = makeCard({ sym, label: label || sym }, null);
      placeholder.replaceWith(card);
    }
    renderPinned();
  });
}

// ─── Theme ────────────────────────────────────────────────────────────────────

function initTheme() {
  const btn = document.getElementById("theme-toggle");
  const stored = localStorage.getItem("sr_theme") || "dark";
  document.documentElement.setAttribute("data-theme", stored);
  btn.textContent = stored === "dark" ? "☀️" : "🌙";
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("sr_theme", next);
    btn.textContent = next === "dark" ? "☀️" : "🌙";
  });
}

// ─── Pinned section ───────────────────────────────────────────────────────────

function initPinnedSection() {
  document.querySelector("#pinned-section .section-header").addEventListener("click", (e) => {
    if (e.target.closest(".btn-clear-pins")) return;
    document.getElementById("pinned-section").classList.toggle("collapsed");
  });
  document.getElementById("btn-clear-pins").addEventListener("click", (e) => {
    e.stopPropagation();
    clearAll();
    renderPinned();
  });
}

// ─── Global refresh ───────────────────────────────────────────────────────────

function setLoading(on) {
  const btn = document.getElementById("btn-refresh");
  const spinner = document.getElementById("spinner");
  btn.disabled = on;
  spinner.style.display = on ? "inline-block" : "none";
}

async function load(forceRefresh = false) {
  const tickers = getAll();
  if (!tickers.length) { showEmpty(); return; }

  setLoading(true);
  const prevGuids = new Set(Object.values(cachedItems).flat().map(i => i.guid));

  let data = forceRefresh ? null : loadCache();
  if (!data) {
    data = await fetchAll(tickers.map(t => t.sym));
    saveCache(data);
  }

  cachedItems = data;
  newGuids = new Set();
  if (prevGuids.size > 0) {
    Object.values(cachedItems).flat().filter(Boolean).forEach(item => {
      if (!prevGuids.has(item.guid)) newGuids.add(item.guid);
    });
  }

  renderCards(tickers, data);
  renderPinned();
  renderLastUpdate();
  setLoading(false);
}

// ─── Boot ─────────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  initPinnedSection();
  initAddTicker();
  document.getElementById("btn-refresh").addEventListener("click", () => load(true));
  load();
});
