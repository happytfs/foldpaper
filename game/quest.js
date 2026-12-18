// Quest layer (user-directed batch 3): lightweight quest manager + the on-screen quest bar
// + the quest house ("材料屋") selection and its paper markers.
//
// 任务1（自动激活）：收集 5 枚水晶——进度随 puzzle:key，完成 = puzzle:effect（空气墙消散）。
// 任务2（占位壳）：等待新的委托…——交付点 = 材料屋；第四批狩猎任务将在此发布。
//
// 选屋（boot 后一次）：spawn 螺旋扫瓦片 2~25 tiles，取最近的 house / village / village_b
//（这三类模型挂烟囱——config/life.js smoke.offsets，即"白天冒烟的房屋"）。
// 标识（用户拍板：旗+门框）：青绿三角旗（竹竿）+ 门口双立柱门框——自制小纸卡，
// 不动共享缓存材质；靠近门口经 guide.registerHint 弹「是来给我送材料的吗？」。
import * as THREE from 'three';
import { bus } from '../core/events.js';
import { TILE_SIZE } from '../core/config.js';

const HOUSE_MODELS = new Set(['house', 'village', 'village_b']);
const SCAN_MAX = 25;      // tiles from spawn to search for the quest house
const TEAL = '#57a894';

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
`;

function flagTexture() {
  // teal gradient pennant with a cream outline — reads as printed paper, not UI chrome
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, '#4e9a8a'); grad.addColorStop(1, '#7fc4b2');
  g.fillStyle = grad;
  g.beginPath(); g.moveTo(2, 4); g.lineTo(62, 24); g.lineTo(2, 44); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255, 246, 223, 0.9)'; g.lineWidth = 3; g.stroke();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

export function createQuest({ scene, world, progress, guide, materials, spawn } = {}) {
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

  // ---- state ------------------------------------------------------------------------------------
  const saved = progress.getTask('prologue') || {};
  let q1done = !!saved.done;
  const pz = progress.getPuzzle('prologue');
  let keys = saved.keys ?? (pz && Array.isArray(pz.keys) ? pz.keys.length : 0);

  function persist() { progress.setTask('prologue', { keys, done: q1done }); progress.save(); }

  // ---- quest house selection --------------------------------------------------------------------
  let house = null;   // { x, z, cx, cz, model, door: {x, z} }
  function findHouse() {
    const cx0 = Math.round(spawn.x / TILE_SIZE), cz0 = Math.round(spawn.z / TILE_SIZE);
    let best = null;
    for (let r = 2; r <= SCAN_MAX && !best; r++) {
      for (let cz = cz0 - r; cz <= cz0 + r && !best; cz++) {
        for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
          if (Math.max(Math.abs(cx - cx0), Math.abs(cz - cz0)) !== r) continue; // ring cells only
          let cell = null;
          try { cell = world.tileAt(cx, cz); } catch { continue; }
          if (!cell || !HOUSE_MODELS.has(cell.model)) continue;
          best = { cx, cz, x: cx * TILE_SIZE, z: cz * TILE_SIZE, model: cell.model };
        }
      }
    }
    if (!best) return null;
    // door anchor: on the spawn side of the tile, nudged to a walkable spot
    const dx = spawn.x - best.x, dz = spawn.z - best.z;
    const l = Math.hypot(dx, dz) || 1;
    let x = best.x + (dx / l) * 1.3, z = best.z + (dz / l) * 1.3;
    if (world.isWalkable && !world.isWalkable(x, z)) {
      outer:
      for (let r = 0.4; r <= 2.4; r += 0.4) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const nx = best.x + Math.cos(a) * r, nz = best.z + Math.sin(a) * r;
          if (world.isWalkable(nx, nz)) { x = nx; z = nz; break outer; }
        }
      }
    }
    best.door = { x, z };
    return best;
  }

  // ---- paper markers: pennant on a pole + teal doorposts ----------------------------------------
  function buildMarkers(h) {
    const g = new THREE.Group();
    g.name = 'quest-house-markers';
    const gy = world.heightAt ? (world.heightAt(h.x, h.z) || 0) : 0;
    const face = Math.atan2(spawn.x - h.x, spawn.z - h.z); // toward the spawn side

    // pennant pole: stands a little off the door, on the spawn side
    const px = h.door.x + Math.sin(face) * 0.45, pzz = h.door.z + Math.cos(face) * 0.45;
    const pole = new THREE.Mesh(
      new THREE.PlaneGeometry(0.07, 1.7),
      materials.paper({ color: '#6b4a2f', side: THREE.DoubleSide, vary: false })
    );
    pole.position.set(px, gy + 0.85, pzz);
    pole.rotation.y = face;
    g.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.42),
      new THREE.MeshBasicMaterial({ map: flagTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    flag.position.set(px, gy + 1.5, pzz);
    flag.rotation.y = face + 0.35; // a little askew: wind-caught look
    g.add(flag);

    // doorposts: two teal slabs flanking the door anchor
    const perpX = Math.cos(face), perpZ = -Math.sin(face);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.PlaneGeometry(0.12, 0.95),
        materials.paper({ color: TEAL, side: THREE.DoubleSide, vary: false })
      );
      post.position.set(h.door.x + perpX * 0.5 * s, gy + 0.48, h.door.z + perpZ * 0.5 * s);
      post.rotation.y = face;
      g.add(post);
    }
    scene.add(g);
    return g;
  }

  // ---- render + events --------------------------------------------------------------------------
  function render() {
    if (!q1done) {
      qTitle.textContent = '收集 5 枚水晶';
      qProg.textContent = keys + ' / 5';
    } else {
      qTitle.textContent = '等待新的委托…';
      qProg.textContent = '已完成 ✓';
    }
  }
  bus.on('puzzle:key', (e) => { if (e && e.id === 'prologue') { keys = e.count; persist(); render(); } });
  bus.on('puzzle:effect', (e) => { if (e && e.id === 'prologue' && e.what === 'bounds') { q1done = true; persist(); render(); } });

  // ---- boot (deferred: world tile data must be ready) --------------------------------------------
  function setup() {
    house = findHouse();
    if (house) {
      buildMarkers(house);
      if (guide) guide.registerHint({ id: 'quest_house', x: house.door.x, z: house.door.z, r: 2, text: '是来给我送材料的吗？' });
    }
    render();
  }

  render();

  return {
    setup,
    /** Deliver point for the map marker (null until the house is found). */
    deliverPoint() { return house ? { x: house.door.x, z: house.door.z } : null; },
    activeQuest() { return q1done ? { title: '等待新的委托…', progress: '已完成 ✓' } : { title: '收集 5 枚水晶', progress: keys + ' / 5' }; },
    dispose() { bar.remove(); style.remove(); },
    debugHouse() { return house ? { x: +house.x.toFixed(1), z: +house.z.toFixed(1), model: house.model, door: { x: +house.door.x.toFixed(1), z: +house.door.z.toFixed(1) } } : null; },
  };
}
