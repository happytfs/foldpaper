// Homeward (user-directed round 2): "回到出生点" on PC (H key / on-screen button) and touch
// (touch-ui HOME button replaying H). The traveller is carried up by a vertical paper
// whirl, the page fades to black, he is set down at the spawn point, the fade returns —
// and the landing position is saved at once (so a refresh never rolls him back).
//
// The traveller's group Y is re-pinned to the ground every traveller.update pass, so the
// lift works by OVERWRITING position.y after that pass (update order in main.js guarantees
// homeward.update runs after traveller.update and before the camera / render).
import * as THREE from 'three';
import { state } from '../core/state.js';

const LIFT_T = 1.15;   // s rising in the whirl
const FADE_T = 0.4;    // s to black
const UNFADE_T = 0.55; // s back from black
const TOP = 2.3;       // lift height above ground

export function createHomeward({ scene, traveller, follow, lights, spawn, getSpawn, skipSave, progress, modalGate } = {}) {
  const ST = { IDLE: 0, LIFT: 1, FADE: 2, UNFADE: 3 };
  let st = ST.IDLE;
  let t = 0;
  let sx = spawn.x, sz = spawn.z;
  let baseY = 0;
  // HOME lands at the spawn of the CURRENT realm: the book's origin on the surface, the lagoon
  // landing spot under water. It never crosses realms (that is what the shell gate is for).
  const homeTarget = () => (getSpawn ? getSpawn() : { x: sx, z: sz });

  // ---- paper whirl: four flat rings stacked into a funnel, each spinning at its own rate -------
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const rings = [];
  for (let i = 0; i < 4; i++) {
    const geo = new THREE.TorusGeometry(0.3 + i * 0.17, 0.045, 6, 26);
    geo.rotateX(Math.PI / 2); // lay the torus flat (XZ plane); mesh.rotation.y then spins it in place
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: 0xf3ead6, transparent: true, opacity: 0.55 - i * 0.08, depthWrite: false,
    }));
    m.position.y = 0.25 + i * 0.5;
    group.add(m);
    rings.push(m);
  }

  // ---- fade veil --------------------------------------------------------------------------------
  const style = document.createElement('style');
  style.textContent = `
  #homeward-fade { position: fixed; inset: 0; background: #0c0805; z-index: 45;
    opacity: 0; pointer-events: none; transition: opacity ${FADE_T}s ease; }
  #homeward-btn { position: fixed; right: 16px; bottom: 16px; z-index: 31;
    width: 46px; height: 46px; border-radius: 50%; display: flex; flex-direction: column;
    align-items: center; justify-content: center; cursor: pointer;
    background: rgba(255, 240, 214, 0.15); border: 1.5px solid rgba(255, 240, 214, 0.45);
    box-shadow: 0 2px 10px rgba(20, 10, 0, 0.35); color: rgba(255, 240, 214, 0.92);
    font: 600 8px/1 Georgia, 'Times New Roman', serif; letter-spacing: 0.08em; text-align: center;
    -webkit-tap-highlight-color: transparent; user-select: none; }
  #homeward-btn .glyph { font-size: 17px; line-height: 1.1; }
  #homeward-btn.hidden { display: none; }
  `;
  document.head.appendChild(style);
  const fade = document.createElement('div');
  fade.id = 'homeward-fade';
  document.body.appendChild(fade);

  // PC on-screen button (touch devices get the touch-ui HOME button instead — both replay H).
  const coarse = matchMedia('(pointer: coarse)').matches;
  const params = new URLSearchParams(location.search);
  let btn = null;
  if (!coarse && params.get('touch') !== '1') {
    btn = document.createElement('div');
    btn.id = 'homeward-btn';
    btn.innerHTML = '<div class="glyph">⌂</div><div>HOME</div>';
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); trigger(); });
    document.body.appendChild(btn);
  }

  function trigger() {
    if (st !== ST.IDLE) return;
    if (modalGate && modalGate()) return;
    if (state.inputLock) return; // fishing holds the rod — no whirl while he cannot walk
    const target = homeTarget();
    // already at this realm's spawn: nothing to do (and no whirl to watch)
    if (Math.hypot(traveller.position.x - target.x, traveller.position.z - target.z) < 0.5) return;
    st = ST.LIFT;
    t = 0;
    baseY = traveller.position.y;
    state.inputLock = true; // no walking (nor re-triggering) while the whirl carries him
    group.visible = true;
    group.position.set(traveller.position.x, baseY, traveller.position.z);
  }

  function land() {
    const dx = traveller.moveDir.x, dz = traveller.moveDir.z;
    const target = homeTarget();
    traveller.teleport(target.x, target.z, dx, dz);
    follow.snap(traveller);
    if (lights) lights.update(0, traveller, follow.camera); // signature: (dt, traveller, camera) — main.js L201
    // Only the surface book has a progress save; the lagoon keeps its own explored/pearl data.
    if (progress && !(skipSave && skipSave())) { progress.setPlayer(target.x, target.z, dx, dz); progress.save(); }
    group.visible = false;
  }

  const onKeyDown = (e) => {
    if (e.code !== 'KeyH' || e.repeat) return;
    trigger();
  };
  window.addEventListener('keydown', onKeyDown);

  function update(dt) {
    if (st === ST.IDLE) return;
    t += dt;

    if (st === ST.LIFT) {
      const u = Math.min(1, t / LIFT_T);
      const e = u * u * (3 - 2 * u); // smooth ease
      // the whirl tracks the traveller; the traveller rises and spins inside it
      group.position.set(traveller.position.x, baseY, traveller.position.z);
      traveller.position.y = baseY + TOP * e;
      for (let i = 0; i < rings.length; i++) rings[i].rotation.y += dt * (4 + i * 2.2) * (0.35 + u);
      if (u >= 1) {
        st = ST.FADE;
        t = 0;
        fade.style.opacity = '1'; // CSS transition carries the veil to black in FADE_T
      }
    } else if (st === ST.FADE) {
      traveller.position.y = baseY + TOP; // hover while the veil closes
      for (let i = 0; i < rings.length; i++) rings[i].rotation.y += dt * 6;
      if (t >= FADE_T + 0.05) { // fully black: swap the world under the veil
        land();
        st = ST.UNFADE;
        t = 0;
        fade.style.opacity = '0';
      }
    } else if (st === ST.UNFADE) {
      if (t >= UNFADE_T) {
        st = ST.IDLE;
        state.inputLock = false;
      }
    }
  }

  return {
    update,
    trigger,
    group, // main.js keeps this out of the hidden surface layer so the whirl shows in the lagoon
    debugTarget() { const t = homeTarget(); return { x: t.x, z: t.z }; },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      scene.remove(group);
      fade.remove(); style.remove();
      if (btn) btn.remove();
    },
    debugState() { return { st, t: +t.toFixed(2) }; },
  };
}
