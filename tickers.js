const KEY = "sr_tickers";

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

function save(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function getAll() {
  return load();
}

export function add(ticker, label = "") {
  const list = load();
  const sym = ticker.toUpperCase().trim();
  if (!sym || list.find(t => t.sym === sym)) return false;
  list.push({ sym, label: label.trim() || sym });
  save(list);
  return true;
}

export function remove(sym) {
  save(load().filter(t => t.sym !== sym.toUpperCase()));
}

export function setLabel(sym, label) {
  const list = load();
  const t = list.find(t => t.sym === sym.toUpperCase());
  if (t) { t.label = label; save(list); }
}

export function reorder(from, to) {
  const list = load();
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  save(list);
}
