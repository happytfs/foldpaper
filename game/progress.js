// Save game: one store per world seed in localStorage.
//
// Events on the app bus (src/core/events.js), emitted only when something NEW happens:
//   'game:explore'  { cx, cz, biome, count }                  first visit of a cell
//   'game:collect'  { kind, key, x, z, count }                a scrap was picked up
//   'game:lantern'  { key, x, z, count }                      a lamp was lit
//   'game:reset'    {}
import { bus } from '../core/events.js';
import { getItem, setItem, removeItem } from '../core/storage.js';

// spentCounts[kind] = materials handed in at the quest house. The atlas legend and quest
// progress both use HELD = collected - spent, so picking up adds and delivering subtracts
// (bug 2026-12-19: delivering never reduced the map's material counts).
const blank = () => ({ cells: {}, scraps: {}, scrapCounts: {}, spentCounts: {}, lanterns: {}, player: null, puzzles: {} });

export function createProgress({ seed = 0, persist = true } = {}) {
  const KEY = 'popup-atlas:v1:' + seed;
  let data = blank();
  if (persist) {
    try {
      const raw = getItem(KEY);
      if (raw) {
        const old = JSON.parse(raw);
        // only the known sections are taken over: saves written before the landmark stamps were removed still
        // hold `landmarks`, which is dropped here (and leaves the file with the next write)
        if (old && typeof old === 'object') for (const k in data) if (old[k] && typeof old[k] === 'object') data[k] = old[k];
      }
      removeItem(KEY + ':stamps'); // side key of the removed stamp feature
    } catch { /* corrupt or blocked storage: start fresh */ }
  }
  let dirty = false;
  let timer = 0;
  function save() {
    timer = 0;
    if (!persist || !dirty) return;
    dirty = false;
    setItem(KEY, JSON.stringify(data));
  }
  function touch() { dirty = true; if (persist && !timer) timer = setTimeout(save, 1500); }
  if (persist && typeof window !== 'undefined') {
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  }
  const ck = (cx, cz) => cx + ',' + cz;

  const api = {
    persist,
    /** Mark a cell as walked. @returns true if new */
    explore(cx, cz, biome) {
      const k = ck(cx, cz);
      if (data.cells[k]) return false;
      data.cells[k] = biome || 1;
      touch();
      bus.emit('game:explore', { cx, cz, biome, count: Object.keys(data.cells).length });
      return true;
    },
    explored(cx, cz) { return !!data.cells[ck(cx, cz)]; },
    /** Biome id stored for an explored cell, or null. */
    cellBiome(cx, cz) { const v = data.cells[ck(cx, cz)]; return typeof v === 'string' ? v : null; },
    /** Iterate explored cells: fn(cx, cz, biome). */
    eachCell(fn) { for (const k in data.cells) { const i = k.indexOf(','); fn(+k.slice(0, i), +k.slice(i + 1), data.cells[k]); } },
    cellCount() { return Object.keys(data.cells).length; },

    /** Pick up a scrap. key = unique per placed scrap (e.g. "cx,cz,i"). @returns true if new */
    collect(key, kind, x, z) {
      if (data.scraps[key]) return false;
      data.scraps[key] = kind;
      data.scrapCounts[kind] = (data.scrapCounts[kind] || 0) + 1;
      touch();
      bus.emit('game:collect', { kind, key, x, z, count: data.scrapCounts[kind] });
      return true;
    },
    collected(key) { return !!data.scraps[key]; },
    /** Total ever collected of a kind (used by scraps.js flourish cadence). */
    scrapCount(kind) { return kind ? data.scrapCounts[kind] || 0 : Object.keys(data.scraps).length; },
    /** Materials currently held = collected - handed in. This is what the atlas legend shows. */
    heldCount(kind) { return (data.scrapCounts[kind] || 0) - (data.spentCounts[kind] || 0); },
    /** Hand in `n` held materials of a kind (quest delivery). Returns how many were actually spent. */
    spend(kind, n) {
      const held = api.heldCount(kind);
      const take = Math.max(0, Math.min(held, n | 0));
      if (!take) return 0;
      data.spentCounts[kind] = (data.spentCounts[kind] || 0) + take;
      touch();
      bus.emit('game:spend', { kind, n: take, held: held - take });
      return take;
    },

    /** Light a lamp for good. key = unique per lamp (e.g. "cx,cz" or "cx,cz,node"). @returns true if new */
    light(key, x, z) {
      if (data.lanterns[key]) return false;
      data.lanterns[key] = 1;
      touch();
      bus.emit('game:lantern', { key, x, z, count: Object.keys(data.lanterns).length });
      return true;
    },
    lit(key) { return !!data.lanterns[key]; },
    lanternCount() { return Object.keys(data.lanterns).length; },

    /** Remember where the traveller stands, for the landing page's CONTINUE. Cheap: once per cell crossed. */
    setPlayer(x, z, dx = 0, dz = -1) { data.player = { x, z, dx, dz }; touch(); },
    /** Last saved traveller position, or null (fresh save, or an old save without one). */
    getPlayer() {
      const p = data.player;
      return p && typeof p.x === 'number' && typeof p.z === 'number'
        ? { x: p.x, z: p.z, dx: typeof p.dx === 'number' ? p.dx : 0, dz: typeof p.dz === 'number' ? p.dz : -1 }
        : null;
    },

    /** Puzzle chapter state (Endless Book): one section per blueprint id. */
    setPuzzle(id, rec) {
      if (!data.puzzles || typeof data.puzzles !== 'object') data.puzzles = {};
      data.puzzles[id] = rec;
      touch();
    },
    getPuzzle(id) {
      const s = data.puzzles;
      return s && typeof s === 'object' && s[id] && typeof s[id] === 'object' ? s[id] : null;
    },

    /** Quest state (batch 3): one section per quest id — same direct-store pattern as puzzles. */
    setTask(id, rec) {
      if (!data.tasks || typeof data.tasks !== 'object') data.tasks = {};
      data.tasks[id] = rec;
      touch();
    },
    getTask(id) {
      const s = data.tasks;
      return s && typeof s === 'object' && s[id] && typeof s[id] === 'object' ? s[id] : null;
    },

    /** Plain summary for the atlas page / debugging. Scraps are HELD counts (collected - spent). */
    summary() {
      const scraps = {};
      for (const k in data.scrapCounts) scraps[k] = api.heldCount(k);
      return { cells: api.cellCount(), scraps, lanterns: api.lanternCount() };
    },
    save,
    reset() {
      data = blank();
      dirty = true; save();
      bus.emit('game:reset', {});
    },
  };
  return api;
}
