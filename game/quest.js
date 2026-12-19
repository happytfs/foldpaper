// Quest chain (batch 4, user 2026-12-19): twelve puzzles told by the villager at the quest
// house, one at a time — definitions live in src/game/quests-data.js (FROZEN order).
//
// Flow: prologue air wall dissolves → camera flies to the villager (cinematic) → the STAR
// tutorial is force-offered (accept only) → completed by collecting 5 night stars near her →
// delivered at the door → the next quest is offered when the player comes close again, with
// accept / decline buttons; declining plays 「那真是可惜啊」 and a 10 s cooldown before she
// offers again. Accepted quests show title + progress in the translucent quest bar, and are
// handed in at the door once complete.
//
// Progress sources (see quests-data.js): progress.scrapCounts / cellCount / lanternCount
// increments snapshotted at acceptance, night star pickups, following-pet delivery counts,
// camel touch detection. State persists via progress.setTask('quests_v2', ...).
import * as THREE from 'three';
import { bus } from '../core/events.js';
import { state } from '../core/state.js';
import { TILE_SIZE } from '../core/config.js';
import { makeGlowPillar } from '../render/glow-pillar.js';
import { QUESTS } from './quests-data.js';

const HOUSE_MODELS = new Set(['house', 'village', 'village_b']);
const SCAN_MAX = 25;      // tiles from spawn to search for the quest house
const NEAR_VILLAGER = 2.2;   // world units: close enough to talk / hand in
const STAR_NEED = 5;
const STAR_PICK_R = 1.5;
const DECLINE_COOLDOWN = 10000; // ms (user: 10 s)

const STYLE = `
  #quest-bar { position: fixed; left: 14px; top: 22%; width: 212px; z-index: 20;
    background: rgba(255, 240, 214, 0.85); border: 1.5px solid rgba(160, 120, 60, 0.4);
    border-radius: 10px; padding: 10px 14px; box-shadow: 0 3px 14px rgba(20, 10, 0, 0.3);
    color: #3a2c18; pointer-events: none; user-select: none; transition: opacity 0.4s ease; }
  #quest-bar.hidden { opacity: 0; }
  #quest-bar .q-cap { font: 600 9px/1 Georgia, 'Times New Roman', serif; letter-spacing: 0.16em;
    color: #8a6a3a; margin-bottom: 5px; }
  #quest-bar .q-title { font: 600 14px/1.35 Georgia, 'STSong', serif; }
  #quest-bar .q-progress { margin-top: 4px; font: 600 13px/1 Georgia, 'Times New Roman', serif; color: #c98a1e; }
  /* 引导提示语（水晶集齐→婆婆有话要说）：与谜题 toast 同款暖纸风格 */
  #quest-bar .q-cap { transition: opacity 0.35s ease; }
  #quest-cue { position: fixed; left: 50%; top: 15%; transform: translateX(-50%); z-index: 40;
    font: 600 15px/1.3 Georgia, 'STSong', serif; letter-spacing: 0.08em; text-align: center;
    color: #fff3d8; background: rgba(58, 42, 24, 0.82); padding: 11px 24px; border-radius: 5px;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); opacity: 0; transition: opacity 0.5s ease;
    pointer-events: none; user-select: none; max-width: 82vw; }
  @media (orientation: portrait), (max-width: 700px) {
    #quest-cue { font-size: 13px; top: 12%; padding: 9px 16px; }
  }
  /* 竖屏 / 窄视口：三档质量一行放得下（user 2026-12-19） */
  @media (orientation: portrait), (max-width: 700px) {
    #quest-bar { width: 106px; top: 13%; padding: 7px 10px; background: rgba(255, 240, 214, 0.6); }
    #quest-bar .q-cap { font-size: 8px; margin-bottom: 3px; letter-spacing: 0.12em; }
    #quest-bar .q-title { font-size: 12px; }
    #quest-bar .q-progress { font-size: 11px; margin-top: 2px; }
  }
  /* ---- 村民对话框（batch 4） ---- */
  #quest-dialog { position: fixed; left: 50%; bottom: 9%; transform: translateX(-50%);
    width: min(480px, 94vw); z-index: 40; box-sizing: border-box;
    background: rgba(253, 250, 240, 0.92); border: 1.5px solid rgba(140, 105, 55, 0.5);
    border-radius: 12px; padding: 12px 18px 12px; box-shadow: 0 10px 30px rgba(60, 40, 10, 0.35);
    color: #3a2c18; transition: opacity 0.3s ease, transform 0.3s ease; }
  #quest-dialog.hidden { opacity: 0; pointer-events: none; transform: translateX(-50%) translateY(14px); }
  #quest-dialog .qd-name { font: 600 9px/1 Georgia, serif; letter-spacing: 0.2em; color: #8a6a3a; margin-bottom: 5px; }
  #quest-dialog .qd-say { font: 500 14px/1.55 Georgia, 'STSong', serif; color: #3a2c18; }
  #quest-dialog .qd-btns { display: flex; gap: 10px; justify-content: center; margin-top: 10px; flex-wrap: wrap; }
  #quest-dialog .qd-btn { font: 600 13px/1 Georgia, 'STSong', serif; letter-spacing: 0.06em;
    padding: 9px 22px; border-radius: 4px; cursor: pointer; border: none;
    background: #6d5227; color: #fbf5e6; box-shadow: 0 3px 10px rgba(60, 40, 10, 0.3);
    transition: transform 0.15s ease; }
  #quest-dialog .qd-btn:hover { transform: translateY(-2px); }
  #quest-dialog .qd-btn.ghost { background: transparent; color: #6d5227;
    border: 1.5px solid rgba(122, 90, 48, 0.55); box-shadow: none; }
  #quest-dialog .qd-btn.gold { background: linear-gradient(90deg, #d4a83e, #c98a1e); }
  #quest-dialog .qd-title { font: 700 13px/1.4 Georgia, 'STSong', serif; color: #6d5227; margin-top: 6px; }
`;

/** Standing paper villager at the quest house door (user 2026-12-19, reference art): straw hat,
 *  brown cross-collar top, yellow apron, green lantern trousers, a hoe at her side and a
 *  vegetable basket on her arm — painted in the house style: cream cardstock, warm ink
 *  outlines, white die-cut edges, layered paper-cut depth and a faint fibre grain.
 *  (The art atlas has no human figure — checked atlas.json, 190 shapes.) */
function villagerTexture() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 168;
  const g = c.getContext('2d');
  const INK = '#5a3a22';
  const SKIN = '#f2d9b8';
  const CREAM = '#fdf8ec';
  g.lineJoin = 'round'; g.lineCap = 'round';

  /** paper cut piece: fill + thin white die-cut edge + warm ink outline */
  function piece(path, fill) {
    g.fillStyle = fill;
    path(g);
    g.fill();
    g.strokeStyle = CREAM; g.lineWidth = 2.4; g.stroke(); // white die-cut rim (thin: colour first)
    g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke();   // warm ink line
  }

  // ---- hoe (behind her, leaning against her side) ------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(26, 22); gg.lineTo(30, 22); gg.lineTo(16, 148); gg.lineTo(11, 147); gg.closePath();
  }, '#a5773c');
  piece((gg) => {
    gg.beginPath(); gg.moveTo(16, 140); gg.lineTo(28, 136); gg.lineTo(26, 158); gg.lineTo(8, 156); gg.closePath();
  }, '#6a6a62');

  // ---- green lantern trousers --------------------------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(32, 108); gg.quadraticCurveTo(26, 136, 30, 150); gg.lineTo(44, 150);
    gg.quadraticCurveTo(46, 132, 48, 112); gg.closePath();
  }, '#6e7f4e');
  piece((gg) => {
    gg.beginPath(); gg.moveTo(64, 108); gg.quadraticCurveTo(70, 136, 66, 150); gg.lineTo(52, 150);
    gg.quadraticCurveTo(50, 132, 48, 112); gg.closePath();
  }, '#667748');
  // bare feet
  piece((gg) => { gg.beginPath(); gg.ellipse(38, 156, 7, 4, 0, 0, Math.PI * 2); }, SKIN);
  piece((gg) => { gg.beginPath(); gg.ellipse(58, 156, 7, 4, 0, 0, Math.PI * 2); }, SKIN);

  // ---- brown cross-collar top --------------------------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(30, 66); gg.quadraticCurveTo(48, 58, 66, 66); gg.lineTo(70, 112);
    gg.quadraticCurveTo(48, 120, 26, 112); gg.closePath();
  }, '#7d4a28');
  // collar wrap (left over right) + sleeve fold
  piece((gg) => {
    gg.beginPath(); gg.moveTo(48, 62); gg.lineTo(62, 70); gg.lineTo(54, 96); gg.lineTo(44, 92); gg.closePath();
  }, '#5a3a22');
  // ---- yellow apron ------------------------------------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(34, 96); gg.lineTo(62, 96); gg.lineTo(64, 134); gg.lineTo(30, 132); gg.closePath();
  }, '#d4a83e');
  // apron ties
  piece((gg) => { gg.beginPath(); gg.moveTo(34, 98); gg.lineTo(26, 108); gg.lineTo(30, 110); gg.lineTo(37, 101); gg.closePath(); }, '#b8912e');
  piece((gg) => { gg.beginPath(); gg.moveTo(62, 98); gg.lineTo(70, 108); gg.lineTo(66, 110); gg.lineTo(59, 101); gg.closePath(); }, '#b8912e');

  // ---- vegetable basket on her arm ---------------------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(66, 100); gg.quadraticCurveTo(92, 104, 88, 126); gg.lineTo(64, 126);
    gg.quadraticCurveTo(62, 112, 66, 100); gg.closePath();
  }, '#a97c3a');
  // basket weave lines
  g.strokeStyle = '#8a6228'; g.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(66, 108 + i * 6); g.quadraticCurveTo(78, 112 + i * 6, 88, 108 + i * 6); g.stroke(); }
  // greens + radish peeking out
  piece((gg) => { gg.beginPath(); gg.moveTo(72, 92); gg.lineTo(78, 80); gg.lineTo(82, 94); gg.closePath(); }, '#6e7f4e');
  piece((gg) => { gg.beginPath(); gg.moveTo(80, 94); gg.lineTo(86, 82); gg.lineTo(88, 96); gg.closePath(); }, '#7d8f56');
  piece((gg) => { gg.beginPath(); gg.ellipse(84, 96, 4, 6, 0.3, 0, Math.PI * 2); }, '#c04c2e');

  // ---- head + hair bun ---------------------------------------------------------------------------
  piece((gg) => { gg.beginPath(); gg.arc(48, 54, 15, 0, Math.PI * 2); }, SKIN);
  piece((gg) => { gg.beginPath(); gg.arc(62, 60, 7, 0, Math.PI * 2); }, '#4a3520'); // bun behind
  // face: eyes + smile
  g.fillStyle = INK;
  g.beginPath(); g.arc(43, 54, 1.8, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(53, 54, 1.8, 0, Math.PI * 2); g.fill();
  g.strokeStyle = INK; g.lineWidth = 1.6;
  g.beginPath(); g.arc(48, 58, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();

  // ---- straw hat (wide cone, woven arcs) ---------------------------------------------------------
  piece((gg) => {
    gg.beginPath(); gg.moveTo(14, 40); gg.quadraticCurveTo(48, -6, 82, 40);
    gg.quadraticCurveTo(48, 52, 14, 40); gg.closePath();
  }, '#d4a83e');
  // woven arc texture on the brim
  g.strokeStyle = 'rgba(140, 108, 48, 0.8)'; g.lineWidth = 1.4;
  for (let i = 1; i <= 3; i++) {
    g.beginPath(); g.moveTo(14 + i * 4, 38 - i * 2); g.quadraticCurveTo(48, 44 - i * 10, 82 - i * 4, 38 - i * 2); g.stroke();
  }

  // ---- faint paper fibre grain over the whole figure ---------------------------------------------
  g.strokeStyle = 'rgba(140, 105, 55, 0.06)'; g.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    const fy = 60 + i * 11;
    g.beginPath(); g.moveTo(10, fy); g.quadraticCurveTo(48, fy - 3, 88, fy); g.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; // 项目惯例：sRGB 内容纹理必须标记，否则输出端 linear→sRGB 转换会漂白颜色
  t.anisotropy = 4;
  return t;
}

/** Night star cut-out (star quest): golden five-point paper star with a die-cut edge. */
function starTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.lineJoin = 'round';
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 11 : 26;
    pts.push([32 + Math.cos(a) * r, 32 + Math.sin(a) * r]);
  }
  g.fillStyle = '#ffd24a';
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.closePath(); g.fill();
  g.strokeStyle = '#fdf8ec'; g.lineWidth = 3.5; g.stroke();
  g.strokeStyle = '#8a6228'; g.lineWidth = 1.6; g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createQuest({ scene, world, progress, guide, materials, animals, daynight, follow, spawn } = {}) {
  // ---- quest bar DOM ----------------------------------------------------------------------------
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const bar = document.createElement('div');
  bar.id = 'quest-bar';
  bar.innerHTML = '<div class="q-cap">当前任务</div><div class="q-title"></div><div class="q-progress"></div>';
  document.body.appendChild(bar);
  const qTitle = bar.querySelector('.q-title');
  const qProg = bar.querySelector('.q-progress');
  bus.on('map:visibility', (e) => bar.classList.toggle('hidden', !!(e && e.open)));

  // 引导提示语元素（水晶集齐→婆婆似乎有话要说）
  const cueEl = document.createElement('div');
  cueEl.id = 'quest-cue';
  document.body.appendChild(cueEl);
  function showCue(text, ms = 2200) {
    cueEl.textContent = text;
    cueEl.style.opacity = '1';
    clearTimeout(showCue._h);
    showCue._h = setTimeout(() => { cueEl.style.opacity = '0'; }, ms);
  }
  function hideCue() { cueEl.style.opacity = '0'; clearTimeout(showCue._h); }

  // ---- villager dialog DOM (batch 4) -------------------------------------------------------------
  const dialog = document.createElement('div');
  dialog.id = 'quest-dialog';
  dialog.className = 'hidden';
  dialog.innerHTML = '<div class="qd-name">收集屋的婆婆</div><div class="qd-say"></div><div class="qd-title"></div><div class="qd-btns"></div>';
  document.body.appendChild(dialog);
  const dSay = dialog.querySelector('.qd-say');
  const dTitle = dialog.querySelector('.qd-title');
  const dBtns = dialog.querySelector('.qd-btns');
  function showDialog(mode, def) {
    dTitle.textContent = def ? def.title : '';
    dTitle.style.display = def ? '' : 'none';
    dBtns.innerHTML = '';
    dBtns.style.display = 'none';
    dialog.classList.remove('hidden');
    dialogMode = mode;
  }
  function hideDialog() { dialog.classList.add('hidden'); dialogMode = null; }
  function say(text) { dSay.textContent = text; }

  // ---- quest house selection --------------------------------------------------------------------
  let house = null;   // { x, z, cx, cz, model, door: {x, z}, solitary: bool }
  const isHouseTile = (cx, cz) => {
    let cell = null;
    try { cell = world.tileAt(cx, cz); } catch { return false; }
    return !!(cell && HOUSE_MODELS.has(cell.model));
  };
  /** Any house within Chebyshev 1 (the 8 neighbours): the user wants the quest house standing alone. */
  const hasNeighbourHouse = (cx, cz) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      if (isHouseTile(cx + dx, cz + dz)) return true;
    }
    return false;
  };
  function findHouse() {
    const cx0 = Math.round(spawn.x / TILE_SIZE), cz0 = Math.round(spawn.z / TILE_SIZE);
    let best = null; let bestSolo = null;
    for (let r = 2; r <= SCAN_MAX; r++) {
      for (let cz = cz0 - r; cz <= cz0 + r; cz++) {
        for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
          if (Math.max(Math.abs(cx - cx0), Math.abs(cz - cz0)) !== r) continue; // ring cells only
          if (!isHouseTile(cx, cz)) continue;
          const cand = { cx, cz, x: cx * TILE_SIZE, z: cz * TILE_SIZE, model: null };
          cand.model = (() => { try { return world.tileAt(cx, cz).model; } catch { return ''; } })();
          const d2 = (cx - cx0) * (cx - cx0) + (cz - cz0) * (cz - cz0);
          if (best === null || d2 < (best.cx - cx0) * (best.cx - cx0) + (best.cz - cz0) * (best.cz - cz0)) best = cand;
          // solitary house (no house in the 8 neighbours): preferred — the user wants it standing alone
          if (!hasNeighbourHouse(cx, cz) && (bestSolo === null || d2 < (bestSolo.cx - cx0) * (bestSolo.cx - cx0) + (bestSolo.cz - cz0) * (bestSolo.cz - cz0))) bestSolo = cand;
        }
      }
      if (bestSolo && bestSolo.cx !== undefined) {
        const d2s = (bestSolo.cx - cx0) * (bestSolo.cx - cx0) + (bestSolo.cz - cz0) * (bestSolo.cz - cz0);
        const dB = best === null ? Infinity : (best.cx - cx0) * (best.cx - cx0) + (best.cz - cz0) * (best.cz - cz0);
        if (d2s <= dB * 4 || dB === Infinity) break;
      }
    }
    const pick = bestSolo || best;
    if (!pick) return null;
    pick.solitary = !!bestSolo && pick === bestSolo;
    const dx = spawn.x - pick.x, dz = spawn.z - pick.z;
    const l = Math.hypot(dx, dz) || 1;
    let x = pick.x + (dx / l) * 1.3, z = pick.z + (dz / l) * 1.3;
    if (world.isWalkable && !world.isWalkable(x, z)) {
      outer:
      for (let r = 0.4; r <= 2.4; r += 0.4) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const nx = pick.x + Math.cos(a) * r, nz = pick.z + Math.sin(a) * r;
          if (world.isWalkable(nx, nz)) { x = nx; z = nz; break outer; }
        }
      }
    }
    pick.door = { x, z };
    return pick;
  }

  // ---- paper villager + light shaft (batch 3 kept, batch 4 unchanged) -----------------------------
  let villager = null;
  let baseFace = 0;
  let clock = 0;
  function buildMarkers(h) {
    const g = new THREE.Group();
    g.name = 'quest-house-markers';
    const gy = world.heightAt ? (world.heightAt(h.door.x, h.door.z) || 0) : 0;
    const face = Math.atan2(spawn.x - h.x, spawn.z - h.z); // toward the spawn side
    const geo = new THREE.PlaneGeometry(0.58, 0.95);
    geo.translate(0, 0.475, 0); // pivot at the feet: the sway tips the card about its base
    villager = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: villagerTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    villager.position.set(h.door.x, gy, h.door.z);
    baseFace = face;
    villager.rotation.y = face;
    g.add(villager);
    const shaft = makeGlowPillar(0.26, 2.0);
    shaft.position.set(h.door.x, gy, h.door.z);
    shaft.rotation.y = face;
    shaft.renderOrder = 1;
    g.add(shaft);
    villager.renderOrder = 2;
    scene.add(g);
    return g;
  }

  // ---- task state ---------------------------------------------------------------------------------
  // Three guided stages precede / open the twelve-task chain (user 2026-12-19):
  //   'keys'   — prologue: collect five crystal keys to break the fog (air wall, owned by puzzles.js)
  //   'granny' — find the material collector (villager); walking to her triggers the star quest
  //   'quest'  — the twelve-task chain; idx 0 (star) is auto-accepted, the rest are offered manually
  const saved = progress.getTask('quests_v2') || {};
  let idx = saved.idx ?? 0;                    // current quest index (0 = the star tutorial)
  let accepted = !!saved.accepted;             // current quest accepted (progress being tracked)
  let baseCounts = saved.baseCounts || {};     // snapshots taken at acceptance (explored / lantern / scrap baselines)
  let deliveries = saved.deliveries || {};     // per bring-quest id: animals already handed in
  let camelTouched = saved.camelTouched || []; // "x,z" keys of camels already touched
  let cooldownUntil = saved.cooldownUntil || 0;
  let stage = saved.stage;                     // 'keys' | 'granny' | 'quest'
  if (stage !== 'keys' && stage !== 'granny' && stage !== 'quest') {
    // legacy saves (no stage yet): infer from the puzzle + quest state
    const pro = progress.getPuzzle('prologue') || {};
    stage = (idx > 0 || accepted) ? 'quest' : ((pro.solved || pro.lifted) ? 'granny' : 'keys');
  }
  let tutorLaunched = false;                   // the cutscene runs once per boot
  let dialogMode = null;                       // 'offer' | 'declined' | 'ongoing' | 'deliver'
  const sum = () => progress.summary();
  const keyCount = () => {
    const pro = progress.getPuzzle('prologue') || {};
    return Array.isArray(pro.keys) ? pro.keys.length : 0;
  };

  function persist() {
    progress.setTask('quests_v2', {
      stage, idx, accepted, baseCounts, deliveries,
      camelTouched: camelTouched.slice(0, 40), cooldownUntil,
    });
    progress.save();
  }

  /** Live progress of the current quest → { cur, need, done }.
   *  Material-type quests read the player's HELD count (collected - handed in), which is the
   *  very same number the atlas legend prints — so the quest bar and the map stay in lockstep.
   *  Delivering a quest spends those materials (see deliverCurrent), so the map total drops. */
  function progressOf(def) {
    if (def.type === 'star') return { cur: Math.min(sum().scraps.star || 0, def.need), need: def.need };
    if (def.type === 'scrap') return { cur: Math.min(sum().scraps[def.kind] || 0, def.need), need: def.need };
    if (def.type === 'explored') return { cur: sum().cells - (baseCounts.cells || 0), need: def.need };
    if (def.type === 'fish') return { cur: Math.min(sum().scraps.fish || 0, def.need), need: def.need };
    if (def.type === 'lantern') return { cur: sum().lanterns - (baseCounts.lanterns || 0), need: def.need };
    if (def.type === 'bring') return { cur: deliveries[def.id] || 0, need: def.need };
    if (def.type === 'touch') return { cur: camelTouched.length, need: def.need };
    return { cur: 0, need: 1 };
  }

  /** Does the current quest sit at / beyond its goal? */
  function progressDone(def) {
    const p = progressOf(def);
    return p.cur >= p.need;
  }

  /** A FOLLOWING animal matching the bring-quest, close enough to the villager to hand in. */
  function bringAtDoor(def) {
    if (def.type !== 'bring' || !house) return false;
    const list = animals ? animals.list() : [];
    for (const a of list) {
      if (a.state !== 'follow' || a.id !== def.bring.species) continue;
      if (def.bring.art && a.art !== def.bring.art) continue;
      if (Math.hypot(a.x - house.door.x, a.z - house.door.z) < NEAR_VILLAGER) return true;
    }
    return false;
  }

  // ---- night stars (star quest collectables) -----------------------------------------------------
  let stars = []; // { mesh, x, z }
  let starClock = 0;
  function starCount() { return sum().scraps.star || 0; }
  function ensureStars(p) {
    if (!daynight || !daynight.night) { for (const s of stars) s.mesh.visible = false; return; }
    const want = Math.max(0, STAR_NEED - starCount());
    while (stars.filter((s) => s.alive).length < want) {
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 4;
      let sx = p.x + Math.cos(a) * r; let sz = p.z + Math.sin(a) * r;
      if (world.isWalkable && !world.isWalkable(sx, sz)) { sx = p.x; sz = p.z; } // fallback: at his feet
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })
      );
      m.position.set(sx, 1.1, sz);
      scene.add(m);
      stars.push({ mesh: m, x: sx, z: sz, alive: true });
    }
    for (const s of stars) if (s.alive) s.mesh.visible = true;
  }
  function pickupStars(p) {
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      if (!s.alive) continue;
      if (Math.hypot(s.x - p.x, s.z - p.z) < STAR_PICK_R) {
        scene.remove(s.mesh);
        progress.collect(`star_${Date.now().toString(36)}_${i}`, 'star', s.x, s.z);
        s.alive = false;
        persist();
        render(); // 拾取即刷新任务栏数量（bug fix：原先只在接取/交付时 render，途中数量不更新）
      }
    }
  }

  // ---- dialog flow --------------------------------------------------------------------------------
  function acceptCurrent() {
    const def = QUESTS[idx];
    accepted = true;
    baseCounts = { cells: sum().cells, lanterns: sum().lanterns };
    for (const k of ['leaf', 'petal', 'feather', 'snowflake', 'shell', 'fish', 'star']) baseCounts[k] = sum().scraps[k] || 0;
    persist();
    hideDialog();
    const cine = dialogCine || !!def.forced;
    dialogCine = false; // cutscene over — the near-villager rule resumes
    if (cine) { state.inputLock = false; if (followRef) followRef.clearCinematic(); }
    render();
  }
  /** 引导任务二完成：玩家走到婆婆身边 → 随即接到引导任务三（星星任务，强制接取）。 */
  function beginStarQuest() {
    stage = 'quest';
    idx = 0;
    accepted = false;
    baseCounts = {};
    acceptCurrent(); // 自动接取星星任务（forced），内部会 persist + render
    // 婆婆说出星星任务台词，只有一个「好的，我去找」按钮；之后的任务都要手动接取
    const def = QUESTS[0];
    say(def.villagerSay);
    dTitle.textContent = '';
    dTitle.style.display = 'none';
    dBtns.innerHTML = '';
    const acc = document.createElement('button');
    acc.className = 'qd-btn'; acc.textContent = '好的，我去找';
    acc.addEventListener('click', () => hideDialog());
    dBtns.appendChild(acc);
    dBtns.style.display = '';
    dialog.classList.remove('hidden');
    dialogMode = 'ongoing'; // ongoing 态：镜头/靠近逻辑不会立刻把它替换成别的对话框
  }
  function declineCurrent() {
    const def = QUESTS[idx];
    cooldownUntil = Date.now() + DECLINE_COOLDOWN;
    persist();
    say('那真是可惜啊……'); // user 2026-12-19
    dBtns.innerHTML = '';
    setTimeout(() => { if (dialogMode === 'declined') hideDialog(); }, 1600);
    dialogMode = 'declined';
    render(); // 拒绝后清空任务栏（user 2026-12-20）
  }
  function deliverCurrent() {
    const def = QUESTS[idx];
    if (def.type === 'bring') {
      const n = animals ? animals.sendFollowersHome((id, art) => id === def.bring.species && (!def.bring.art || art === def.bring.art)) : 0;
      deliveries[def.id] = (deliveries[def.id] || 0) + n;
      if (deliveries[def.id] < def.need) { // 两只狗分两次：还差一只
        persist();
        say(`收到了！不过还差 ${def.need - deliveries[def.id]} 只呢。`);
        dBtns.innerHTML = '';
        setTimeout(() => { if (dialogMode === 'deliver') hideDialog(); }, 1600);
        render();
        return;
      }
    } else if (def.type === 'scrap' || def.type === 'fish' || def.type === 'star') {
      // 交付材料：从持有库存扣除，地图图例（读 held 数量）随之减少。
      // 星星任务按 did 的 need 扣；树叶/花瓣/鱼等按各自 kind 扣。
      const kind = def.type === 'scrap' ? def.kind : def.type;
      progress.spend(kind, def.need);
    }
    idx += 1;
    accepted = false;
    baseCounts = {};
    persist();
    hideDialog();
    render();
  }
  let dialogCine = false;

  function openOffer(def) {
    say(def.villagerSay);
    dBtns.innerHTML = '';
    const acc = document.createElement('button');
    acc.className = 'qd-btn'; acc.textContent = '接受';
    acc.addEventListener('click', () => acceptCurrent());
    dBtns.appendChild(acc);
    if (!def.forced) {
      const dec = document.createElement('button');
      dec.className = 'qd-btn ghost'; dec.textContent = '拒绝';
      dec.addEventListener('click', () => declineCurrent());
      dBtns.appendChild(dec);
    }
    dBtns.style.display = '';
    dTitle.textContent = '';
    dTitle.style.display = 'none';
    dialog.classList.remove('hidden'); // 靠近弹的对话框也要真正显示（v10.4 修复：openX 曾漏显示调用）
    dialogMode = 'offer';
  }
  function openDeliver(def) {
    say(`${def.title}——让我看看……都齐了！太棒了，这本书又厚了一页。`);
    dBtns.innerHTML = '';
    const del = document.createElement('button');
    del.className = 'qd-btn gold'; del.textContent = '交付';
    del.addEventListener('click', () => deliverCurrent());
    dBtns.appendChild(del);
    dBtns.style.display = '';
    dialog.classList.remove('hidden');
    dialogMode = 'deliver';
  }
  function openOngoing(def) {
    say(`${def.hint}。我等着呢。`);
    dBtns.innerHTML = '';
    const ok = document.createElement('button');
    ok.className = 'qd-btn ghost'; ok.textContent = '知道了';
    ok.addEventListener('click', () => hideDialog());
    dBtns.appendChild(ok);
    dBtns.style.display = '';
    dialog.classList.remove('hidden');
    dialogMode = 'ongoing';
  }

  // ---- quest bar render --------------------------------------------------------------------------
  function render() {
    if (stage === 'keys') {
      // 引导任务一：找齐五枚水晶钥匙，破除序章迷雾（进度由 puzzles.js 的 'puzzle:key' 事件驱动刷新）
      qTitle.textContent = '找到五个水晶钥匙破除迷雾';
      qProg.textContent = `${Math.min(keyCount(), 5)} / 5`;
      return;
    }
    if (stage === 'granny') {
      // 引导任务二：镜头演出结束后，任务栏改为「寻找材料收集婆婆」
      qTitle.textContent = '寻找材料收集婆婆';
      qProg.textContent = '循着光柱去她身边';
      return;
    }
    if (idx >= QUESTS.length) {
      qTitle.textContent = '十二段故事都已收集';
      qProg.textContent = '这本书，如今是你的了 ✓';
      return;
    }
    const def = QUESTS[idx];
    if (!accepted) {
      // 拒绝任务 / 完成当前任务后：清空任务栏内容（user 2026-12-20）。
      // 下次靠近婆婆重新接取任务时，acceptCurrent() → render() 会重新填上任务内容。
      qTitle.textContent = '';
      qProg.textContent = '';
      return;
    }
    const p = progressOf(def);
    qTitle.textContent = def.title;
    qProg.textContent = def.type === 'bring' ? `${p.cur} / ${p.need}（带来后到村民处交付）` : `${Math.min(p.cur, p.need)} / ${p.need}`;
  }

  // ---- cinematic: five keys done → fly to the material collector → cut back ----------------------
  // 水晶集齐后：镜头飞向收集材料的婆婆，书页瓦片随焦点在她周围立起（state.worldFocus）；
  // 随后镜头切回主角、瓦片焦点复位，任务栏改为「寻找材料收集婆婆」。此时**不弹对话框**——
  // 玩家必须自己走到婆婆身边，才完成引导二并触发星星任务（引导三）。
  const followRef = follow || null;
  const CUE_DELAY = 2000;  // 集齐水晶后先等上一个提示（谜题 toast 2400ms + 淡出）消失，再弹新提示（user 2026-12-20）
  const CUE_MS = 2200;     // 提示语「材料收集婆婆似乎有话要对我说」完整停留时长
  const VIEW_MS = 800;     // 提示显示完整后再停留一会，确保玩家看清才开始转移镜头（user 2026-12-20）
  const FLY_MS = 2400;     // 镜头飞向婆婆 + 瓦片立起的时长
  const HOLD_MS = 3200;    // 演出结束、切回主角后停留（这段时间锁定输入，避免误操作）
  function launchTutorial() {
    if (tutorLaunched || !house) return;
    tutorLaunched = true;
    // 阶段仍是 keys：任务栏此刻显示「找到五个水晶钥匙破除迷雾」直到演出结束
    state.inputLock = true;
    dialogCine = true;
    // 先等上一个提示完全消失，再提示一句；提示停留并看清后，才转移视角到婆婆（user 2026-12-20）
    setTimeout(() => {
      showCue('材料收集婆婆似乎有话要对我说', CUE_MS);
      setTimeout(() => {
        hideCue();
        if (followRef) followRef.setCinematic(house.door.x, house.door.z);
        // 让书页的流式瓦片围绕婆婆立起（main.js 会把 worldFocus 传给 world.update）
        state.worldFocus = { x: house.door.x, z: house.door.z };
        setTimeout(() => {
          // 镜头切回主角所在位置，瓦片焦点跟随复位
          if (followRef) followRef.clearCinematic();
          state.worldFocus = null;
          dialogCine = false;
          stage = 'granny';
          persist();
          render();
          // 短暂锁输入，让镜头平滑归位后再交还控制
          setTimeout(() => { state.inputLock = false; }, HOLD_MS);
        }, FLY_MS);
      }, CUE_MS + VIEW_MS);
    }, CUE_DELAY);
  }

  // ---- boot --------------------------------------------------------------------------------------
  function setup() {
    house = findHouse();
    if (house) {
      buildMarkers(house);
      if (animals && animals.setAvoidPoint) animals.setAvoidPoint({ x: house.door.x, z: house.door.z, r: 1 });
      if (guide) guide.registerHint({ id: 'quest_house', x: house.door.x, z: house.door.z, r: 2, text: '是来给我送材料的吗？' });
    }
    render();
  }

  // ---- per-frame ---------------------------------------------------------------------------------
  let nearTimer = 0;
  function update(dt, p) {
    if (!villager) return;
    clock += dt;
    // villager sway
    villager.rotation.z = Math.sin(clock * 1.15) * 0.05;
    villager.rotation.y = baseFace + Math.sin(clock * 0.7) * 0.12;

    // 引导阶段一：找水晶钥匙（由 puzzles.js 管理拾取与事件）——不触发星星/村民对话
    if (stage === 'keys') {
      for (const s of stars) s.mesh.visible = false;
      return;
    }
    // 引导阶段二：镜头切回后，玩家必须亲自走到婆婆身边才算完成
    if (stage === 'granny') {
      for (const s of stars) s.mesh.visible = false;
      const nearG = house && Math.hypot(p.x - house.door.x, p.z - house.door.z) < NEAR_VILLAGER;
      if (nearG && dialogMode !== 'ongoing') beginStarQuest();
      return;
    }

    if (idx >= QUESTS.length) return; // all twelve told: she rests

    const def = QUESTS[idx];
    const now = Date.now();

    // night stars: only while the star quest is accepted
    if (def.type === 'star' && accepted) { ensureStars(p); pickupStars(p); }
    else for (const s of stars) s.mesh.visible = false;

    // camel touches (touch quest)
    if (def.type === 'touch' && accepted && animals) {
      for (const a of animals.list()) {
        if (a.id !== def.bring.species) continue;
        const key = `${Math.round(a.x)},${Math.round(a.z)}`;
        if (camelTouched.includes(key)) continue;
        if (Math.hypot(a.x - p.x, a.z - p.z) < 0.9) { camelTouched.push(key); persist(); render(); }
      }
    }

    // near-villager dialog flow
    const near = house && Math.hypot(p.x - house.door.x, p.z - house.door.z) < NEAR_VILLAGER;
    const cineHold = dialogCine && dialogMode === 'offer'; // tutorial cutscene: the dialog stays up
    if (!near && !cineHold) {
      if (dialogOpen()) hideDialog();
      return;
    }
    if (!near && cineHold) return; // cinematic carries the dialog while he is far away
    if (dialogMode === 'offer' || dialogMode === 'deliver') return; // already talking
    if (dialogMode === 'declined') return; // she says her line, then falls silent
    if (dialogMode === 'ongoing' && near) return; // stays up while he lingers

    if (accepted) {
      if (progressDone(def) || bringAtDoor(def)) { openDeliver(def); render(); }
      else if (nearTimer <= 0) { openOngoing(def); nearTimer = 4; } // re-show the hint every 4 s
    } else if (now >= cooldownUntil) {
      if (dialogMode !== 'offer') openOffer(def);
    }
    nearTimer -= dt;
    if (nearTimer < -4) nearTimer = 0;
  }
  function dialogOpen() { return !dialog.classList.contains('hidden'); }

  // ---- quest bar render on events ----------------------------------------------------------------
  bus.on('puzzle:effect', (e) => {
    if (e && e.id === 'prologue' && e.what === 'bounds' && stage === 'keys' && !tutorLaunched) {
      // 五枚水晶集齐 / 空气墙消散：镜头飞向婆婆 → 瓦片立起 → 切回 → 转入「寻找材料收集婆婆」
      setTimeout(() => launchTutorial(), 600);
    }
  });
  // 引导一：钥匙拾取进度实时刷新任务栏
  bus.on('puzzle:key', (e) => {
    if (stage === 'keys' && e && e.id === 'prologue') render();
  });
  // 引导三及后续：任务道具（树叶/花瓣/鱼/星星/羽毛/贝壳/雪花等）拾取后实时刷新任务栏数量。
  // 这些道具由 scraps.js / fishing.js / quest.js 经 progress.collect() 放下，统一发 'game:collect'。
  bus.on('game:collect', () => { if (stage === 'quest' && accepted) render(); });
  bus.on('game:lantern', () => { if (stage === 'quest' && accepted) render(); });
  bus.on('game:explore', () => { if (stage === 'quest' && accepted) render(); });

  // ---- api ---------------------------------------------------------------------------------------
  return {
    setup,
    update,
    /** Deliver point for the map marker — the golden ? on the material collector's house.
     *  Shown for the whole quest stage (not only once a hand-in is ready): the villager is the
     *  place to both ACCEPT and hand in tasks, so the marker must be visible while collecting
     *  too (bug 2026-12-19: the ? was missing except when a bring-quest / completed quest was up). */
    deliverPoint() {
      if (stage === 'keys' || !house) return null; // don't spoil the collector during the prologue
      if (stage === 'quest' && idx >= QUESTS.length) return null; // all told: she rests
      return { x: house.door.x, z: house.door.z };
    },
    activeQuest() {
      if (stage === 'keys') return { title: '找到五个水晶钥匙破除迷雾', progress: `${Math.min(keyCount(), 5)} / 5` };
      if (stage === 'granny') return { title: '寻找材料收集婆婆', progress: '循着光柱去她身边' };
      if (idx >= QUESTS.length) return { title: '十二段故事都已收集', progress: '这本书，如今是你的了 ✓' };
      const def = QUESTS[idx];
      if (!accepted) return { title: '完成序章后，新的委托将会到来', progress: '回到收集屋的婆婆身边' };
      const p = progressOf(def);
      return { title: def.title, progress: `${Math.min(p.cur, p.need)} / ${p.need}` };
    },
    dispose() { bar.remove(); style.remove(); dialog.remove(); },
    debugHouse() { return house ? { x: +house.x.toFixed(1), z: +house.z.toFixed(1), model: house.model, solitary: !!house.solitary, door: { x: +house.door.x.toFixed(1), z: +house.door.z.toFixed(1) } } : null; },
    /** Test hooks: inspect and drive the chain without clicking the DOM. */
    debugState() {
      const def = QUESTS[idx] || null;
      return {
        stage, keyCount: keyCount(), idx, accepted, dialogMode, dialogOpen: dialogOpen(),
        title: stage === 'keys' ? '找到五个水晶钥匙破除迷雾' : (stage === 'granny' ? '寻找材料收集婆婆' : (def ? def.title : null)),
        progress: stage === 'keys' ? { cur: Math.min(keyCount(), 5), need: 5 }
          : (stage === 'granny' ? null : (def ? progressOf(def) : null)),
        cooldownUntil, tutorLaunched, deliveries: { ...deliveries },
        night: daynight ? daynight.night : false,
        stars: stars.filter((s) => s.alive).map((s) => [+s.x.toFixed(1), +s.z.toFixed(1)]),
      };
    },
    /** Test hook: skip the current guided stage / quest (chain traversal without real progress). */
    debugSkip() {
      if (stage === 'keys') { stage = 'granny'; persist(); render(); return; }
      if (stage === 'granny') { beginStarQuest(); return; }
      idx += 1; accepted = false; baseCounts = {}; persist(); render();
    },
    /** Test hook: hand in the current bring-quest as if the animals were delivered. */
    debugFillDeliveries() {
      const def = QUESTS[idx];
      if (def && def.type === 'bring') { deliveries[def.id] = def.need; persist(); render(); }
    },
    debugAccept() { acceptCurrent(); },
    debugDecline() { declineCurrent(); },
    debugDeliver() { deliverCurrent(); },
    debugClearCooldown() { cooldownUntil = 0; persist(); },
    debugGiveScrap(kind, n) {
      const s = sum().scraps[kind] || 0;
      for (let i = 0; i < n; i++) progress.collect(`dbg_${kind}_${Date.now().toString(36)}_${i}`, kind, 0, 0);
      return (sum().scraps[kind] || 0) - s;
    },
  };
}
