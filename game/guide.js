// Guide layer (user-directed round 2): prologue tutorial hints.
//
// G1 — pet-follow hint: walking near a cat or a dog raises a paper hint card above the
// traveller's head ("驻足可以令宠物跟随"), styled after the fishing-spot discovery card
// (fishing.js #fish-toast look), but PC + touch: it is projected from the traveller's
// head every frame, so it tracks him on both platforms.
//
// Rules (kept deliberately quiet so the tutorial never nags):
//   - one card per 8 s at most, even in a crowd of pets;
//   - once the companion system has adopted a cat (animals.stats().companion) the player
//     has demonstrably learned the mechanic — the hint retires for the session;
//   - folded-flat animals and the companion itself never trigger it.
import * as THREE from 'three';
import { bus } from '../core/events.js';
import { t } from './i18n.js';

// Resolved at show-time, not module-load time, so a language switch in the settings menu
// is reflected by the next hint card (the old const HINT locked in Chinese at boot).
const hintText = () => t('toast.petFollow');
const SCAN = 0.2;      // s between pet scans (animals.list() allocates — never per-frame)
const RANGE = 1.0;     // trigger distance — INSIDE dwellFollow.notice (1.1): when the card shows,
                       // standing still already meets the follow check, so the tip never lies
                       // (user 2026-12-18: visual overlap required, not a hint from far away)
const START_GRACE = 30; // s after boot before the pet hint may fire (user 2026-12-19: 30 s —
                        // a cat can spawn inside the 1.0 range, and a hint right after the
                        // fade-in reads as noise before the player has even seen the meadow)
const COOLDOWN = 8;    // s between cards
const SHOW = 3.2;      // s a card stays up

export function createGuide({ follow, traveller, animals } = {}) {
  const camera = follow.camera;

  const style = document.createElement('style');
  style.textContent = `
  #guide-tip { position: fixed; transform: translate(-50%, -100%); z-index: 24;
    padding: 7px 16px; border-radius: 10px; background: rgba(255, 240, 214, 0.92); color: #3a2c18;
    font: 600 13px/1.3 Georgia, 'STSong', serif; letter-spacing: 0.05em; white-space: nowrap;
    box-shadow: 0 3px 14px rgba(20, 10, 0, 0.35); opacity: 0; transition: opacity 0.35s ease;
    pointer-events: none; user-select: none; }
  #guide-tip::after { content: ''; position: absolute; left: 50%; bottom: -6px; transform: translateX(-50%);
    border: 6px solid transparent; border-top-color: rgba(255, 240, 214, 0.92); border-bottom: none; }
  `;
  document.head.appendChild(style);
  const tip = document.createElement('div');
  tip.id = 'guide-tip';
  tip.textContent = hintText();
  document.body.appendChild(tip);

  const _v = new THREE.Vector3();
  function project(x, y, z) {
    _v.set(x, y, z).project(camera);
    return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: (-_v.y * 0.5 + 0.5) * innerHeight, behind: _v.z > 1 };
  }
  function placeCard() {
    const p = project(traveller.position.x, traveller.position.y + 1.5, traveller.position.z);
    if (p.behind) { tip.style.opacity = '0'; return; }
    tip.style.left = `${Math.round(p.x)}px`;
    tip.style.top = `${Math.round(p.y)}px`;
  }

  let scanClock = 0;
  let cool = 0;         // seconds until the next card may fire
  let hideAt = 0;       // performance.now() when the current card fades
  let retired = false;  // true once the companion proves the mechanic was learned
  let mapOpen = false;  // atlas page open: cards never show over the map
  let startGrace = START_GRACE; // s left before the pet hint may fire after boot
  const customs = [];   // registered one-shot hints ({ id, x, z, r, text, told }) — e.g. the quest house
  bus.on('map:visibility', (e) => {
    mapOpen = !!(e && e.open);
    if (mapOpen) tip.style.opacity = '0'; // the map page covers the world — cards come down with it
  });

  /** One-shot world-anchored hint (batch 3: the quest house). Independent of the pet cooldown. */
  function registerHint(h) {
    if (h && Number.isFinite(h.x) && Number.isFinite(h.z) && h.text) customs.push({ r: 2, ...h, told: false });
  }

  function showCard(text, ms = 3200) {
    tip.textContent = text;
    hideAt = performance.now() + ms;
    tip.style.opacity = '1';
    placeCard();
  }

  function update(dt) {
    if (mapOpen) return;
    if (startGrace > 0) startGrace -= dt; // boot grace: see the meadow first, learn later
    cool -= dt;
    if (tip.style.opacity === '1') {
      placeCard();
      if (performance.now() > hideAt) tip.style.opacity = '0';
      return;
    }
    if (retired) return;

    scanClock -= dt;
    if (scanClock > 0) return;
    scanClock = SCAN;

    try {
      const px = traveller.position.x, pz = traveller.position.z;
      // registered one-shot hints first (the quest house etc.) — they are independent of the
      // pet lesson: a player who has already learned to follow pets must still get the door card
      for (const h of customs) {
        if (h.told) continue;
        if (Math.hypot(h.x - px, h.z - pz) < h.r) {
          h.told = true;
          // text may be a function so it is resolved at show-time (language may have changed
          // since boot) — quest.js passes () => t('quest.hint.house') for exactly this reason.
          showCard(typeof h.text === 'function' ? h.text() : h.text, 3600);
          return;
        }
      }
      if (retired) return; // retires only the PET lesson below, never the custom cards above
      // the lesson is learned once ANY pet has actually followed him (dwell follow) — or the
      // companion adopted a cat: the hint retires for the session (user 2026-12-18)
      const ast = animals.stats();
      if (ast.companion || ast.followers > 0) { retired = true; return; }
      if (cool > 0 || startGrace > 0) return;
      for (const a of animals.list()) {
        if ((a.id !== 'cat' && a.id !== 'dog') || !a.shown || a.comp) continue;
        if (Math.hypot(a.x - px, a.z - pz) < RANGE) {
          cool = COOLDOWN;
          showCard(hintText());
          break;
        }
      }
    } catch { /* animals not ready */ }
  }

  return {
    update,
    registerHint,
    dispose() { tip.remove(); style.remove(); },
    /** Test hook: force-retire the hint (simulate the companion having been adopted). */
    debugRetire() { retired = true; },
    debugState() { return { retired, cool: +cool.toFixed(1), grace: +startGrace.toFixed(1), customs: customs.length, told: customs.map((h) => h.told) }; },
    /** Test hook: simulate a fresh first-encounter (clears retire + cooldown + boot grace). */
    debugReset() { retired = false; cool = 0; startGrace = 0; },
  };
}
