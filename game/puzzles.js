// Puzzle layer for "Endless Book" — PROLOGUE (chapter 0): invisible bounds + crystal keys.
//
// Design (user-directed):
//   - NO V-walls, NO paper cards, NO visible barriers — the original landscape, buildings
//     and critters are completely untouched.
//   - The spawn area is enclosed by an INVISIBLE circular air wall (radius 10 world units,
//     pure logic blocking via world clearance) — "序章范围：初始点方圆 10 个单位，不可见空气墙".
//   - Five floating golden crystal keys are scattered INSIDE the prologue bounds;
//     collecting all five dissolves the air wall and the next chapter opens.
//   - Every bump into the air wall shows a hint toast ("收集5枚水晶可解锁下一章"),
//     re-arming once the traveller retreats, so repeated attempts each get reminded.
//
// State lives in progress (puzzles.prologue) and survives despawn/rebuild cycles and reloads.
import * as THREE from 'three';
import { makeGlowPillar } from '../render/glow-pillar.js';
import { bus } from '../core/events.js';
import { t as tr } from './i18n.js';

const BLUEPRINT = {
  id: 'prologue',
  boundsRadius: 10,  // invisible air wall radius (world units) — prologue play area
  keys: [            // crystal keys, all INSIDE the bounds (world-unit offsets from spawn)
    { at: [0, -2.5] },   // near spawn: first-step pickup teaches the mechanic (r=2.5)
    { at: [5.2, -3.8] }, // south-east wing (r≈6.4) — kept under r 6.5 so the pickup ring
    { at: [-5.2, -3.8] },// south-west wing    can never reach the wall-hint band (r 8.4)
    { at: [5.4, 3.2] },  // north-east (r≈6.3)
    { at: [-5.4, 3.2] }, // north-west (r≈6.3)
  ],
  needKeys: 5,
};

const STYLE = `
  #puzzle-toast { position: fixed; left: 50%; top: 15%; transform: translateX(-50%); z-index: 40;
    font: 600 15px/1.3 Georgia, 'STSong', serif; letter-spacing: 0.1em;
    color: #fff3d8; background: rgba(58, 42, 24, 0.82); padding: 10px 22px; border-radius: 4px;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); opacity: 0; transition: opacity 0.5s ease;
    pointer-events: none; user-select: none; }
`;

  function makeCrystal(materials) {
    // floating golden crystal: octahedron with a warm self-glow, spun slowly in update()
    // NOTE: paper() only applies emissive when BOTH emissive + emissiveIntensity are given —
    // passing the intensity alone was a no-op (the crystal never actually glowed).
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36),
      materials.paper({ color: '#ffd24a', side: THREE.DoubleSide, emissive: '#d4a017', emissiveIntensity: 0.5, vary: false })
    );
    return m;
  }
  // makeGlowPillar moved to src/render/glow-pillar.js (shared with the quest house marker)

export function createPuzzles({ seed, progress, scene, materials } = {}) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);
  const toastEl = document.createElement('div');
  toastEl.id = 'puzzle-toast';
  document.body.appendChild(toastEl);
  function showToast(text, ms = 2400) {
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    clearTimeout(showToast._h);
    showToast._h = setTimeout(() => { toastEl.style.opacity = '0'; }, ms);
  }
  let musicRef = null;
  let worldRef = null;

  /** Nudge (x,z) to the nearest walkable spot (world late-bound via setup). */
  function findOpen(x, z) {
    if (!worldRef) return [x, z];
    try {
      if (worldRef.isWalkable(x, z)) return [x, z];
      for (let r = 0.5; r <= 3; r += 0.5) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
          if (worldRef.isWalkable(nx, nz)) return [nx, nz];
        }
      }
    } catch { /* world not ready */ }
    return [x, z];
  }

  // persisted prologue state (progress.puzzles.prologue); tolerant of old saves
  const saved = progress.getPuzzle(BLUEPRINT.id) || {};
  let keysTaken = Array.isArray(saved.keys) ? saved.keys.slice() : [];
  let lifted = !!saved.lifted;  // air wall dissolved?
  let solved = !!saved.solved;  // prologue complete?
  let wallHintPrevIn = false;   // was the traveller inside the wall band last frame (rising-edge detect)
  let wallHintAt = -1e9;        // last hint time (s) — 1.5 s debounce against jitter at the band edge

  const group = new THREE.Group();
  group.name = 'puzzle-prologue';
  scene.add(group);

  const keyMeshes = [];   // floating crystals (visible while uncollected)
  const pillars = [];     // their light shafts
  // Parallel arrays stay index-aligned with BLUEPRINT.keys so a pickup removes the right
  // crystal AND records the right persistent id. (Splice-by-index on keyMeshes alone used to
  // shift later indices and store the wrong "prologuekeyN" id.)
  const keyIds = [];      // persistent id for each placed crystal, aligned with keyMeshes/pillars
  let spawn = { x: 0, z: 0 };
  let placed = false;

  function persist() {
    progress.setPuzzle(BLUEPRINT.id, { keys: keysTaken, lifted, solved });
    progress.save(); // 直写：防"NEW 重置后立即 boot 读回旧档"的竞态（touch 防抖有 1.5s 延迟）
  }

  function outOfBounds(x, z) {
    const r = Math.hypot(x - spawn.x, z - spawn.z);
    const blocked = !lifted && placed && r > BLUEPRINT.boundsRadius;
    return blocked;
  }

  // debug hook (automation + "why is nothing happening" sessions)
  window.__ptPuzzle = {
    keyCount: () => keysTaken.length,
    crystalCount: () => keyMeshes.length,
    crystalPositions: () => keyMeshes.map((m) => [m.position.x, m.position.z]),
    lifted: () => lifted,
    solved: () => solved,
    resetChapter: () => resetChapter(),
    outOfBounds: (x, z) => outOfBounds(x, z),
  };
  /** NEW · 回到起点：重置序章（水晶重放、空气墙恢复）。
   *  探索/材料的整份存档另由 boot 的 resetAll 清空；此函数只负责谜题层。
   *  独立函数：debug 钩子与 api 双引用（钩子早于 api 对象创建，标识符必须可解析）。 */
  function resetChapter() {
    keysTaken = [];
    lifted = false;
    solved = false;
    wallHintPrevIn = false; // NEW 重置后第一次撞墙也要有提示
    wallHintAt = -1e9;
    for (const m of keyMeshes.slice()) { if (m.parent) m.parent.remove(m); }
    keyMeshes.length = 0;
    for (const s of pillars.slice()) { if (s.parent) s.parent.remove(s); }
    pillars.length = 0;
    keyIds.length = 0;
    if (placed) placeKeys(spawn.x, spawn.z);
    persist();
  }

  /** Place the un-collected crystals (+ light shafts) at their blueprint spots around (sx, sz). */
  function placeKeys(sx, sz) {
    for (let i = 0; i < BLUEPRINT.keys.length; i++) {
      const id = BLUEPRINT.id + 'key' + i;
      if (keysTaken.includes(id)) continue;
      const [ox, oz] = BLUEPRINT.keys[i].at;
      const [px, pz0] = findOpen(sx + ox, sz + oz);
      const crystal = makeCrystal(materials);
      crystal.position.set(px, 0.55, pz0);
      group.add(crystal);
      keyMeshes.push(crystal);
      keyIds.push(id); // remember the blueprint id for this crystal
      const shaft = makeGlowPillar();
      shaft.position.set(px, 0, pz0);
      group.add(shaft);
      pillars.push(shaft);
    }
  }

  return {
    id: BLUEPRINT.id,
    attachMusic(m) { musicRef = m; },
    resetChapter,
    /** Called once the spawn point is known (after teleport): place crystals, bind world. */
    setup(sx, sz, world) {
      if (placed) return;
      placed = true;
      spawn = { x: sx, z: sz };
      worldRef = world;
      placeKeys(sx, sz);
    },
    update(dt, p) {
      const t = performance.now() / 1000;
      // crystals bob & spin
      for (let i = 0; i < keyMeshes.length; i++) {
        keyMeshes[i].position.y = 0.55 + Math.sin(t * 1.8 + i * 1.9) * 0.09;
        keyMeshes[i].rotation.y += dt * 1.1;
      }
      // crystal pickup: within 1.5 units
      for (let i = keyMeshes.length - 1; i >= 0; i--) {
        const m = keyMeshes[i];
        if (Math.hypot(m.position.x - p.x, m.position.z - p.z) < 1.5) {
          // Crystals + shafts are children of `group`, NOT of `scene`: removing from scene
          // was a silent no-op, so picked-up crystals kept floating on the map (bug 2026-12-19).
          if (m.parent) m.parent.remove(m); else scene.remove(m);
          keyMeshes.splice(i, 1);
          const shaft = pillars[i];
          if (shaft) { if (shaft.parent) shaft.parent.remove(shaft); else scene.remove(shaft); pillars.splice(i, 1); }
          const id = keyIds[i] || (BLUEPRINT.id + 'key' + i);
          keyIds.splice(i, 1);
          keysTaken.push(id);
          persist();
          if (musicRef && musicRef.chime) musicRef.chime('scrap');
          showToast(tr('toast.keyPickup', { n: keysTaken.length, need: BLUEPRINT.needKeys }));
          bus.emit('puzzle:key', { id: BLUEPRINT.id, count: keysTaken.length });
          break;
        }
      }
      // all five -> the air wall dissolves
      if (!lifted && keysTaken.length >= BLUEPRINT.needKeys) {
        lifted = true;
        solved = true; // 序章完成 = 空气墙消散
        persist();
        if (musicRef && musicRef.chime) musicRef.chime('lantern');
        showToast(tr('toast.prologueDone'));
        bus.emit('puzzle:effect', { id: BLUEPRINT.id, what: 'bounds' });
      }
      // wall-bump hint: remind on EVERY fresh entry into the wall band (rising edge), with a
      // short debounce. The old armed model required retreating below r-3 to re-arm, so a
      // player prowling ALONG the wall (r stuck between the trigger and re-arm lines) went
      // permanently silent after the first bumps — the reported "no hint after 2-3 bumps".
      if (!lifted) {
        const d = Math.hypot(p.x - spawn.x, p.z - spawn.z);
        const inBand = d > BLUEPRINT.boundsRadius - 1.6;
        if (inBand && !wallHintPrevIn && t - wallHintAt > 1.5) {
          wallHintAt = t;
          showToast(tr('toast.collectKeys')); // 无尽谜题：弱化章节概念（用户 2026-12-18）
        }
        wallHintPrevIn = inBand;
      }
    },
    // ---- world.js hooks (queried every frame) ----
    /** Prologue air wall: outside the radius the feet cannot stand (invisible). */
    outOfBounds(x, z) { return outOfBounds(x, z); },
    dispose() {
      scene.remove(group);
      toastEl.remove();
      style.remove();
    },
  };
}
