// Portal gates (2026-12-20): one near the surface spawn (appears after all twelve quests) and
// one at the underwater origin (always on, returns to the surface). Each gate is a SINGLE die-cut
// front card that billboards toward the hero — no side-view card / no paper-thin edge. The hero
// must actually WALK INTO the gate (within TOUCH_R of its centre) — walking past does nothing.
// Crossing fades to paper-black, swaps the active world + hero position under the veil, then
// fades back, mirroring homeward.js's proven transition.
import * as THREE from 'three';
import { UNDERSEA, PORTAL_RATIO } from './undersea-parts.js';
import { state } from '../core/state.js';
import { t as tr } from './i18n.js';
import { bus } from '../core/events.js';

const H = 1.15;                 // gate height in world units (a bit taller than the hero)
const TOUCH_R = 0.55;           // hero must come this close to the gate centre to cross
const FADE_T = 0.42;
const UNFADE_T = 0.55;

function gateCard(url, h, ratio) {
  const w = h * ratio;
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // A die-cut paper standee, not a ghost: alphaTest gives it a solid cut edge and writes depth,
  // so the water wash / bubbles can never paint through the card.
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, alphaTest: 0.38, side: THREE.DoubleSide, depthWrite: true });
  const m = new THREE.Mesh(geo, mat);
  return m;
}

/** Build one gate: a single die-cut front card plus a soft water glow at its foot. */
function buildGate() {
  const root = new THREE.Group();
  root.name = 'portal-gate';
  const front = gateCard(UNDERSEA.portal.front, H, PORTAL_RATIO);
  front.name = 'portal_front';
  // Tip the card back toward the macro camera (42 deg down) instead of showing a vertical
  // foreshortened plane; root.rotation.y still turns it toward the hero from any approach.
  front.rotation.x = -0.42;
  root.add(front);

  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(H * 0.42, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7fd6d0, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  glow.position.y = 0.02;
  glow.renderOrder = -1;
  root.add(glow);

  function setView(dirX, dirZ) {
    // One front card only. Billboard it toward the hero so the same ink art reads from every
    // approach; never swap to a separate side card or show a paper-thin edge.
    root.rotation.y = Math.atan2(dirX, dirZ);
  }
  setView(0, 1);
  return { root, front, glow, setView };
}

export function createPortal({ scene, traveller, follow, progress, surfaceSpawn, underwater, modalGate, onRealmChange } = {}) {
  const ST = { IDLE: 0, FADE: 1, UNFADE: 2 };
  let st = ST.IDLE;
  let t = 0;
  let targetRealm = 'surface';
  let realm = 'surface';          // 'surface' | 'underwater'
  let enabled = false;            // surface gate hidden until all quests complete

  // ---- surface gate ------------------------------------------------------------------------------
  const surfaceGate = buildGate();
  surfaceGate.root.visible = false;
  if (scene) scene.add(surfaceGate.root);
  // place near the spawn, a little to the side; terrain height resolved at enable time
  const SX = surfaceSpawn ? surfaceSpawn.x + 2.6 : 2.6;
  const SZ = surfaceSpawn ? surfaceSpawn.z + 1.2 : 1.2;
  surfaceGate.root.position.set(SX, 0, SZ);

  // ---- underwater gate (always on) ----------------------------------------------------------------
  const seaGate = buildGate();
  if (underwater) {
    seaGate.root.position.set(underwater.portal.x, 0.02, underwater.portal.z);
    underwater.group.add(seaGate.root);
  }

  // ---- fade veil -----------------------------------------------------------------------------------
  const style = document.createElement('style');
  style.textContent = `
  #portal-fade { position: fixed; inset: 0; background: #0c0805; z-index: 46;
    opacity: 0; pointer-events: none; transition: opacity ${FADE_T}s ease; }
  #portal-hint { position: fixed; left: 50%; bottom: 12%; transform: translateX(-50%); z-index: 44;
    background: rgba(255,240,214,.9); border: 1.5px solid rgba(160,120,60,.4); border-radius: 20px;
    padding: 7px 16px; color: #4a3524; font: 500 13px/1.4 Georgia, serif; letter-spacing: .02em;
    pointer-events: none; opacity: 0; transition: opacity .3s ease; white-space: nowrap; }
  #portal-hint.on { opacity: 1; }`;
  document.head.appendChild(style);
  const fade = document.createElement('div');
  fade.id = 'portal-fade';
  document.body.appendChild(fade);
  const hint = document.createElement('div');
  hint.id = 'portal-hint';
  document.body.appendChild(hint);
  let hintText = '';
  function showHint(text) {
    if (text === hintText) return;
    hintText = text;
    if (text) { hint.textContent = text; hint.classList.add('on'); }
    else hint.classList.remove('on');
  }

  function gateRoot() { return realm === 'surface' ? surfaceGate.root : seaGate.root; }

  function canCross() {
    if (st !== ST.IDLE) return false;
    if (modalGate && modalGate()) return false;
    if (state.inputLock) return false;
    if (realm === 'surface' && !enabled) return false;
    return true;
  }

  function cross() {
    targetRealm = realm === 'surface' ? 'underwater' : 'surface';
    st = ST.FADE;
    t = 0;
    state.inputLock = true;
    showHint('');
    fade.style.opacity = '1';
  }

  function swap() {
    realm = targetRealm;
    const dx = traveller.moveDir.x, dz = traveller.moveDir.z;
    if (realm === 'underwater') {
      surfaceGate.root.visible = false;
      underwater.group.visible = true;
      const s = underwater.spawn;
      traveller.teleport(s.x, s.z, dx, dz);
    } else {
      underwater.group.visible = false;
      surfaceGate.root.visible = true;
      traveller.teleport(SX, SZ + 0.75, dx, dz);
    }
    // Swap the visual layers here too, not only in the frame loop: QA tools / throttled tabs
    // may drive the fade by hand and must see the same realm as the player.
    if (onRealmChange) onRealmChange(realm);
    if (follow) follow.snap(traveller);
    // The surface save keeps the book position; the lagoon has its own storage. Crossing into
    // the sea must not overwrite the book's resume point with lagoon coordinates.
    if (progress && realm === 'surface') { progress.setPlayer(traveller.position.x, traveller.position.z, dx, dz); progress.save(); }
    st = ST.UNFADE;
    t = 0;
    fade.style.opacity = '0';
  }

  function update(dt) {
    if (st === ST.FADE) {
      t += dt;
      fade.style.opacity = '1';
      if (t >= FADE_T + 0.05) swap();
      return;
    }
    if (st === ST.UNFADE) {
      t += dt;
      if (t >= UNFADE_T) { st = ST.IDLE; state.inputLock = false; }
      return;
    }

    const p = traveller.position;
    const g = gateRoot();
    // face the gate toward the hero and update the hint when he is close
    const dirX = p.x - g.position.x, dirZ = p.z - g.position.z;
    const d = Math.hypot(dirX, dirZ);
    if (realm === 'surface' && enabled) { surfaceGate.setView(dirX, dirZ); surfaceGate.root.position.y = 0; }
    if (realm === 'underwater') seaGate.setView(dirX, dirZ);
    if (d < 2.6 && canCross()) {
      showHint(realm === 'surface' ? tr('toast.portalToSea') : tr('toast.portalToSurface'));
      if (d < TOUCH_R) cross();
    } else showHint('');
  }

  // A language switch can happen while the gate hint is on screen (menu opened mid-approach).
  // Clear the text cache so the next frame re-resolves it in the new language.
  bus.on('i18n:changed', () => { hintText = ''; });

  return {
    update,
    get realm() { return realm; },
    get enabled() { return enabled; },
    get busy() { return st !== ST.IDLE; },
    get surfaceGate() { return { x: SX, z: SZ }; },
    /** The surface gate materialises once the twelve-task chain is complete. */
    enableSurface() { if (enabled) return; enabled = true; surfaceGate.root.visible = (realm === 'surface'); },
    /** HOME in the lagoon: return through the sea gate, never run the surface whirl. */
    returnToSurface() { if (realm !== 'underwater' || !canCross()) return false; cross(); return true; },
    /** QA: gate cards (must be one front card + glow, no side card). */
    debugGate() {
      return {
        surface: surfaceGate.root.children.map((c) => c.name || c.type),
        sea: seaGate.root.children.map((c) => c.name || c.type),
        surfaceRotationY: +surfaceGate.root.rotation.y.toFixed(3),
        frontMat: {
          transparent: seaGate.front.material.transparent,
          alphaTest: seaGate.front.material.alphaTest,
          depthWrite: seaGate.front.material.depthWrite,
          tiltX: +seaGate.front.rotation.x.toFixed(2),
        },
      };
    },
    /** Test hook: cross regardless of position (for scripted QA). */
    debugCross() { if (canCross()) cross(); return { enabled, inputLock: state.inputLock, st }; },
    /** Test hook: ignore all gates (used by headless QA while a dialog may be open). */
    forceCross() { if (st === ST.IDLE) cross(); return { st, realm }; },
    dispose() {
      if (scene) scene.remove(surfaceGate.root);
      fade.remove(); hint.remove(); style.remove();
    },
  };
}
