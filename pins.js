const KEY = "sr_pins";

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
function save(pins) { localStorage.setItem(KEY, JSON.stringify(pins)); }

export function toggle(item) {
  const pins = load();
  if (pins[item.guid]) { delete pins[item.guid]; save(pins); return false; }
  pins[item.guid] = item;
  save(pins);
  return true;
}
export function isPinned(guid) { return !!load()[guid]; }
export function list() { return Object.values(load()); }
export function clearAll() { localStorage.removeItem(KEY); }
