// Storage adapter: the single doorway to persistent key-value storage.
//
// Every read/write of the save game goes through here, so the WeChat minigame
// port (wx.getStorageSync / cloud KV - no localStorage there) swaps this one
// module without touching any caller. Values are raw strings; JSON serialisation
// stays with the callers. All failures (quota, private mode, missing backend)
// degrade to no-ops: the game runs, saves just don't persist.

function ls() {
  // indirect access keeps the reference swappable and survives odd embedders
  // where a direct `localStorage` global throws on touch
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
}

export function getItem(k) {
  const s = ls();
  if (!s) return null;
  try { return s.getItem(k); } catch { return null; }
}

export function setItem(k, v) {
  const s = ls();
  if (!s) return;
  try { s.setItem(k, v); } catch { /* quota / private mode */ }
}

export function removeItem(k) {
  const s = ls();
  if (!s) return;
  try { s.removeItem(k); } catch { /* ignore */ }
}
