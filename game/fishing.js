// Fishing (owner: game agent): stand by a ROUND pond (rivers never bite), tap the rod button / F,
// wait for the float to dip, then hit the timing bar that hangs under the float line - the cursor
// sweeps left to right once, press inside the green zone (gold centre = perfect) to land a paper
// fish. Contract: src/game/index.js feature shape. All art is runtime CanvasTexture (no files).
//
// States: IDLE (spot search + button) -> CAST (rod + float arc) -> WAIT (bob + fake nudges)
//   -> BITE (dip + ripple + timing bar; the full-screen layer eats taps so walking is suppressed)
//   -> CATCH (fish arcs into the hands + collect) / miss reels back in. Moving too far reels in.

import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { bus } from '../core/events.js';
import { state } from '../core/state.js';
import { t as tr } from './i18n.js';

const C = CONFIG.game.fishing;
const DEG = Math.PI / 180;

// ---- runtime art: float + three paper fish (pond koi / desert perch / snow icefish) ------------
function floatTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f3e9d6'; g.beginPath(); g.ellipse(32, 36, 15, 22, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d4553a'; g.beginPath(); g.ellipse(32, 22, 14, 14, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.ellipse(32, 32, 15, 22, 0, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
function fishTexture(body, belly, fin) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 72;
  const g = c.getContext('2d');
  g.lineJoin = 'round'; g.strokeStyle = '#ffffff'; g.lineWidth = 5;
  // tail (triangle) then body (ellipse) then eye - one white outline around the paper cut
  g.fillStyle = fin;
  g.beginPath(); g.moveTo(96, 36); g.lineTo(122, 18); g.lineTo(122, 54); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = body;
  g.beginPath(); g.ellipse(58, 36, 42, 24, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = belly;
  g.beginPath(); g.ellipse(52, 44, 30, 11, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a2018';
  g.beginPath(); g.arc(30, 30, 4.5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const FISH = {
  heartland: { nameKey: 'fish.koi',     tex: () => fishTexture('#e8893c', '#f7d9a8', '#d4692a') },
  blossom:   { nameKey: 'fish.koi',     tex: () => fishTexture('#e8893c', '#f7d9a8', '#d4692a') },
  pinewood:  { nameKey: 'fish.carp',    tex: () => fishTexture('#4e8a6a', '#cfe6d4', '#3a6e50') },
  desert:    { nameKey: 'fish.perch',   tex: () => fishTexture('#d9b23c', '#f2e3b0', '#b8922a') },
  snow:      { nameKey: 'fish.icefish', tex: () => fishTexture('#7aa8d9', '#dcebf7', '#5a88b8') },
};
const fishOf = (biome) => FISH[biome] || FISH.heartland;

export function createFishing(ctx) {
  const { scene, world, traveller, follow, progress, game } = ctx;
  const camera = follow.camera;
  const ST = { IDLE: 0, CAST: 1, WAIT: 2, BITE: 3, CATCH: 4 };
  let st = ST.IDLE;
  let t = 0;                 // state time
  let spot = null;           // { x, z, y } pond water point
  let spotKind = null;       // fish record of the spot biome
  let waitT = 0;             // seconds until the bite
  let nudges = [];           // fake nudge times while waiting
  let zoneC = 0.5;           // timing-bar zone centre (share of bar)
  let cursor = 0;            // timing-bar cursor (0..1)
  let castFrom = null;       // traveller position at cast time (walk-away check)
  let toastAt = -99;         // last hint toast (game seconds)
  let spotSeen = false;      // spot presence edge for the hint toast

  // ---- meshes (built once, shown per state) -----------------------------------------------------
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const quad = (w, h, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.geometry.translate(0.5, 0, 0); // pivot at the left end: stretch from A to B
    return m;
  };
  const rodMat = new THREE.MeshBasicMaterial({ color: 0x6b4a2f, side: THREE.DoubleSide });
  const rod1 = quad(1, 0.05, rodMat); const rod2 = quad(1, 0.038, rodMat);
  group.add(rod1, rod2);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf5efe2, transparent: true, opacity: 0.75 }));
  group.add(line);
  const float = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({ map: floatTexture(), transparent: true, side: THREE.DoubleSide }));
  float.rotation.x = -Math.PI / 2; group.add(float);
  const fish = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.3),
    new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  fish.visible = false; group.add(fish);
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.72, 28),
    new THREE.MeshBasicMaterial({ color: 0xf5efe2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  ripple.rotation.x = -Math.PI / 2; ripple.visible = false; group.add(ripple);

  // stretch a pivot-left quad so it spans A -> B with width w (paper rod segments)
  const _a = new THREE.Vector3(); const _d = new THREE.Vector3(); const _x = new THREE.Vector3(1, 0, 0);
  function stretch(m, ax, ay, az, bx, by, bz, w) {
    _a.set(ax, ay, az); _d.set(bx - ax, by - ay, bz - az);
    const len = _d.length();
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    m.scale.set(len, w, 1);
    m.quaternion.setFromUnitVectors(_x, _d.normalize());
  }

  // ---- timing bar DOM (full-screen layer eats taps while biting; touch-ui sits above it) --------
  const style = document.createElement('style');
  style.textContent = `
  #fish-layer { position: fixed; inset: 0; z-index: 25; display: none; }
  #fish-bar { position: fixed; height: 16px; border-radius: 8px; transform: translate(-50%, -50%);
    background: rgba(30, 22, 12, 0.55); border: 1.5px solid rgba(255, 240, 214, 0.65);
    box-shadow: 0 2px 10px rgba(20, 10, 0, 0.4); }
  #fish-bar .fz, #fish-bar .fp, #fish-bar .fc { position: absolute; top: 0; }
  #fish-bar .fz { height: 100%; border-radius: 6px; background: rgba(110, 190, 110, 0.8); }
  #fish-bar .fp { height: 100%; border-radius: 6px; background: rgba(255, 215, 106, 0.95); }
  #fish-bar .fc { left: 0; width: 5px; height: 100%; border-radius: 3px; background: #fff; box-shadow: 0 0 6px rgba(255,255,255,0.9); }
  #fish-toast { position: fixed; left: 50%; top: 15%; transform: translateX(-50%); z-index: 26;
    padding: 8px 18px; border-radius: 10px; background: rgba(255, 240, 214, 0.92); color: #3a2c18;
    font: 600 14px/1.3 Georgia, 'Times New Roman', serif; letter-spacing: 0.06em;
    box-shadow: 0 3px 14px rgba(20, 10, 0, 0.35); opacity: 0; transition: opacity 0.3s ease; pointer-events: none; }
  `;
  document.head.appendChild(style);
  const layer = document.createElement('div'); layer.id = 'fish-layer'; document.body.appendChild(layer);
  const bar = document.createElement('div'); bar.id = 'fish-bar';
  bar.innerHTML = '<div class="fz"></div><div class="fp"></div><div class="fc"></div>';
  layer.appendChild(bar);
  const toast = document.createElement('div'); toast.id = 'fish-toast'; document.body.appendChild(toast);
  const fz = bar.querySelector('.fz'); const fp = bar.querySelector('.fp'); const fc = bar.querySelector('.fc');

  layer.addEventListener('pointerdown', (e) => { e.preventDefault(); judge(); });

  function showToast(text, ms = 1800) {
    toast.textContent = text; toast.style.opacity = '1';
    clearTimeout(showToast._h);
    showToast._h = setTimeout(() => { toast.style.opacity = '0'; }, ms);
  }

  // ---- spot search: nearest ROUND pond water within reach of the traveller ----------------------
  const DIRS = 12;
  function findSpot() {
    const px = traveller.position.x; const pz = traveller.position.z;
    let best = null; let bestD = Infinity;
    for (let i = 0; i < DIRS; i++) {
      const a = (i / DIRS) * Math.PI * 2;
      const cx = Math.cos(a); const cz = Math.sin(a);
      for (let d = C.spotMin; d <= C.spotDist; d += 0.1) {
        const x = px + cx * d; const z = pz + cz * d;
        if (world.waterKindAt(x, z) !== 'pond') continue;
        if (d < bestD) { bestD = d; best = { x, z, dirX: cx, dirZ: cz }; }
        break; // first water along this ray is the shore; step to the next ray
      }
    }
    if (!best) return null;
    // push the float a little further out from the shore so it sits on open water
    const fx = best.x + best.dirX * 0.3; const fz2 = best.z + best.dirZ * 0.3;
    const p = world.waterKindAt(fx, fz2) === 'pond' ? { x: fx, z: fz2 } : { x: best.x, z: best.z };
    return { x: p.x, z: p.z, y: world.heightAt(p.x, p.z), dirX: best.dirX, dirZ: best.dirZ };
  }

  // ---- world -> screen helpers -------------------------------------------------------------------
  const _v = new THREE.Vector3();
  function project(x, y, z) {
    _v.set(x, y, z).project(camera);
    return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight, behind: _v.z > 1 };
  }
  function barPixels() { // bar width = the world length barLen projected at the float
    const l = project(spot.x - C.barLen / 2, spot.y, spot.z);
    const r = project(spot.x + C.barLen / 2, spot.y, spot.z);
    return Math.max(90, Math.abs(r.x - l.x));
  }

  // ---- state transitions --------------------------------------------------------------------------
  function cast() {
    st = ST.CAST; t = 0; group.visible = true; fish.visible = false;
    state.inputLock = true; // he holds the rod: no walking until the fish lands or gets away
    bus.emit('fishing:active', true); // touch-ui dims every button except MUSIC
    castFrom = { x: traveller.position.x, z: traveller.position.z };
    spotKind = fishOf(world.biomeAt(spot.x, spot.z));
    fish.material.map = spotKind.tex(); fish.material.needsUpdate = true;
    bus.emit('fishing:spot', { visible: false });
  }
  function beginWait() {
    st = ST.WAIT; t = 0;
    waitT = C.waitMin + Math.random() * (C.waitMax - C.waitMin);
    nudges = []; const n = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) nudges.push(0.8 + Math.random() * (waitT - 1.6));
  }
  function bite() {
    st = ST.BITE; t = 0;
    zoneC = C.zoneMin + Math.random() * (C.zoneMax - C.zoneMin);
    cursor = 0;
    ripple.visible = true; t = 0;
    layer.style.display = 'block';
    fz.style.left = `${(zoneC - C.zoneW / 2) * 100}%`; fz.style.width = `${C.zoneW * 100}%`;
    fp.style.left = `${(zoneC - C.perfectW / 2) * 100}%`; fp.style.width = `${C.perfectW * 100}%`;
  }
  function judge() {
    if (st !== ST.BITE) return;
    const off = Math.abs(cursor - zoneC);
    if (off <= C.perfectW / 2) land(tr('toast.fishPerfect'));
    else if (off <= C.zoneW / 2) land('');
    else miss();
  }
  function land(tag) {
    st = ST.CATCH; t = 0; fish.visible = true;
    layer.style.display = 'none';
    progress.collect(`fish_${Date.now().toString(36)}`, 'fish', spot.x, spot.z);
    showToast(tr('toast.fishCaught', { name: tr(spotKind.nameKey), tag: tag ? ' · ' + tag : '' }));
  }
  function miss() { reelIn(); }
  function reelIn() {
    st = ST.IDLE; t = 0; group.visible = false; fish.visible = false; ripple.visible = false;
    state.inputLock = false; // rod down: walking is allowed again
    bus.emit('fishing:active', false);
    layer.style.display = 'none';
    bus.emit('fishing:spot', { visible: false });
    spotSeen = false;
  }

  // ---- keyboard: F / Space cast or judge -----------------------------------------------------------
  const onKey = (e) => {
    if (e.code !== 'KeyF' && e.code !== 'Space') return;
    if (game.modal && game.modal()) return;
    if (e.code === 'Space') e.preventDefault();
    if (st === ST.IDLE && spot) cast();
    else if (st === ST.BITE) judge();
  };
  window.addEventListener('keydown', onKey);

  // ---- per-frame ------------------------------------------------------------------------------------
  let spotClock = 0;
  function update(dt) {
    t += dt;
    if (game.modal && game.modal() && st !== ST.IDLE) { reelIn(); return; }

    if (st === ST.IDLE) {
      spotClock -= dt;
      if (spotClock <= 0) { spotClock = 0.12; spot = findSpot(); }
      const has = !!spot;
      if (has !== spotSeen) {
        spotSeen = has;
        if (has && loopTime() - toastAt > 12) { toastAt = loopTime(); showToast(tr('toast.fishSpot'), 2200); }
      }
      if (has) {
        const head = project(traveller.position.x, traveller.position.y + 1.35, traveller.position.z);
        const wtr = project(spot.x, spot.y, spot.z);
        let dx = wtr.x - head.x; let dy = wtr.y - head.y;
        const l = Math.hypot(dx, dy) || 1; dx = (dx / l) * 54; dy = (dy / l) * 54;
        bus.emit('fishing:spot', { visible: true, x: head.x + dx, y: head.y + dy });
      } else bus.emit('fishing:spot', { visible: false });
      return;
    }

    // walking away from the cast point reels in (BITE keeps the taps, but WASD still moves him)
    if (Math.hypot(traveller.position.x - castFrom.x, traveller.position.z - castFrom.z) > 0.5) { reelIn(); return; }

    const dirX = spot.dirX; const dirZ = spot.dirZ;
    const px = traveller.position.x; const pz = traveller.position.z; const py = traveller.position.y;
    // rod: root at the hands, tip up and out, then a curved tip section dipping toward the float.
    // v8.2: the rod must never tower over him - tip stays under TRAVELLER_HEIGHT (0.6), total rod
    // length ~0.59 ≈ one body height (user: "鱼竿不超过玩家身高")
    const rx = px + dirX * 0.18; const rz = pz + dirZ * 0.18; const ry = py + 0.32;
    const bend = st === ST.BITE ? 0.1 : 0.02; // the rod dips when the fish pulls
    const t1x = rx + dirX * 0.3; const t1z = rz + dirZ * 0.3; const t1y = ry + 0.22;
    const t2x = t1x + dirX * 0.22; const t2z = t1z + dirZ * 0.22; const t2y = t1y + 0.04 - bend;
    stretch(rod1, rx, ry, rz, t1x, t1y, t1z, 0.05);
    stretch(rod2, t1x, t1y, t1z, t2x, t2y, t2z, 0.038);

    // float position per state
    let fx = spot.x; let fz2 = spot.z; let fy = spot.y + 0.02;
    if (st === ST.CAST) {
      const u = Math.min(1, t / C.castTime); const e = u * u * (3 - 2 * u);
      fx = px + dirX * (0.3 + (Math.hypot(spot.x - px, spot.z - pz) - 0.3) * e);
      fz2 = pz + dirZ * (0.3 + (Math.hypot(spot.x - px, spot.z - pz) - 0.3) * e);
      fy = spot.y + 0.02 + Math.sin(u * Math.PI) * 0.5;
      float.position.set(fx, fy, fz2);
      if (u >= 1) beginWait();
    } else if (st === ST.WAIT) {
      fy += Math.sin(t * 2.1) * 0.012;
      for (const n of nudges) if (t >= n && t < n + 0.22) fy -= 0.025 * Math.sin(((t - n) / 0.22) * Math.PI);
      float.position.set(fx, fy, fz2);
      if (t >= waitT) bite();
    } else if (st === ST.BITE) {
      fy -= 0.07 * Math.min(1, t * 6);
      float.position.set(fx, fy, fz2);
      cursor = Math.min(1, t / C.sweep);
      const w = barPixels();
      const p = project(spot.x, spot.y, spot.z);
      bar.style.left = `${p.x}px`; bar.style.top = `${p.y + 30}px`; bar.style.width = `${w}px`;
      fc.style.left = `${cursor * w - 2}px`;
      if (t >= C.sweep) miss();
    } else if (st === ST.CATCH) {
      const u = Math.min(1, t / C.flightTime);
      const hx = px + dirX * 0.3; const hz = pz + dirZ * 0.3; const hy = py + 0.9;
      fish.position.set(spot.x + (hx - spot.x) * u, spot.y + 0.15 + Math.sin(u * Math.PI) * 0.9 + (hy - spot.y) * u, spot.z + (hz - spot.z) * u);
      fish.rotation.z = u * Math.PI * 4;
      if (u >= 1) reelIn();
    }

    // line: rod tip -> float
    const lp = lineGeo.attributes.position.array;
    lp[0] = t2x; lp[1] = t2y; lp[2] = t2z;
    lp[3] = float.position.x; lp[4] = float.position.y + 0.02; lp[5] = float.position.z;
    lineGeo.attributes.position.needsUpdate = true;

    // ripple on the bite
    if (ripple.visible) {
      const u = t / C.rippleLife;
      if (u >= 1) ripple.visible = false;
      else { const s = 0.3 + u * 1.4; ripple.scale.set(s, s, 1); ripple.position.set(spot.x, spot.y + 0.03, spot.z); ripple.material.opacity = 0.7 * (1 - u); }
    }
  }

  // loop time for the toast throttle (state.time is the shared clock)
  function loopTime() { return performance.now() / 1000; }

  return {
    update,
    settle() {},
    dispose() {
      scene.remove(group);
      state.inputLock = false;
      window.removeEventListener('keydown', onKey);
      layer.remove(); bar.remove(); toast.remove(); style.remove();
    },
    debug() { return { st, spot: spot && { x: +spot.x.toFixed(2), z: +spot.z.toFixed(2) }, cursor: +cursor.toFixed(2), zoneC: +zoneC.toFixed(2) }; },
    /** Test hook: force a bite now (skips the wait) and report the bar layout. */
    debugBite() { if (st === ST.WAIT) bite(); return st === ST.BITE; },
    debugJudge() { judge(); return st; },
    debugCast() { if (st === ST.IDLE && spot) cast(); return st; },
  };
}
