// Touch UI: on-screen buttons for coarse-pointer devices (phones / tablets).
//
// The game is keyboard-driven (Shift run, Tab map, N night, M music, V view);
// touch screens have no keyboard, so these buttons replay the same keys as synthetic
// KeyboardEvents dispatched on window - every feature already listens there (main.js,
// atlasmap.js window-capture), so no module wiring is needed, and any future key feature
// gets a button by adding one line to BUTTONS.
//
// Layout: utility buttons in one top-right row (MENU / MAP / NIGHT / FULL / VIEW / HOME),
// RUN alone at the bottom-left as a latching toggle (tap once to run, tap again to
// walk) - no hold-to-run, and nothing else near the screen edges, so edge taps that
// steer the traveller are never swallowed by a button. FULL toggles element fullscreen
// (Android / desktop hide the browser bars; skipped on iPhone Safari, which has none).
// MENU replaces the old VIEW slot at the far right and opens the settings overlay;
// VIEW moved into the old MUSIC slot. MUSIC was removed (user 2026-12-21): music is now
// controlled in the settings menu, and HOME took the freed MUSIC slot (right 284).
//
// While the atlas map page is open every button hides (atlasmap.js broadcasts
// 'map:visibility'); the layer comes back when the page closes.
//
// Show rules: coarse pointer detected, or ?touch=1 to force on (PC preview / debugging),
// ?touch=0 to force hide. A mouse-only desktop never sees them.

import { bus } from '../core/events.js';

const STYLE = `
  #touch-ui { position: fixed; inset: 0; pointer-events: none; z-index: 30; user-select: none; -webkit-user-select: none; }
  #touch-ui.hidden { display: none; }
  #touch-ui .tb {
    position: absolute; pointer-events: auto; touch-action: none;
    width: 46px; height: 46px; border-radius: 50%;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: rgba(255, 240, 214, 0.15);
    border: 1.5px solid rgba(255, 240, 214, 0.45);
    box-shadow: 0 2px 10px rgba(20, 10, 0, 0.35);
    color: rgba(255, 240, 214, 0.92);
    font: 600 8px/1 Georgia, 'Times New Roman', serif; letter-spacing: 0.08em;
    text-align: center;
    -webkit-tap-highlight-color: transparent;
    transition: background 0.15s ease;
  }
  #touch-ui .tb.on, #touch-ui .tb:active { background: rgba(255, 240, 214, 0.36); }
  #touch-ui .tb.locked { opacity: 0.32; pointer-events: none; }
  #touch-ui .tb .glyph { font-size: 17px; line-height: 1.1; font-family: Georgia, serif; }
  #touch-ui .tb .glyph svg { width: 18px; height: 18px; display: block; }
  #touch-ui .tb .label { margin-top: 1px; }
  /* iPhone Safari has no element-fullscreen API: the FULL button switches on this immersive
     class instead. 100dvh tracks the collapsing address bar so the canvas fills the viewport. */
  html.pt-immersive, html.pt-immersive body { height: 100dvh !important; }
`;

// Windows-style speaker: filled body + one arc wave (on) / filled body + cross (muted)
const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5.2 5.2 0 0 1 0 7"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4z" fill="currentColor" stroke="none"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/></svg>';
// bent rod: curved blank from the lower left up to the tip, line down, round hook
const ICON_ROD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 C 5 12, 9 5, 17 4"/><path d="M17 4 C 18.6 4.2, 19 5.4, 19 7 L 19 14"/><path d="M19 14 a 2 2 0 1 0 0.01 0"/></svg>';

// top-right row, right to left: MENU MAP NIGHT FULL VIEW HOME; RUN latches alone at bottom-left.
// (user 2026-12-21) MUSIC removed; HOME took the freed MUSIC slot (right 284) so the row stays
// contiguous. VIEW sits at right 230, MENU at right 14. Positions add env(safe-area-inset-*)
// so in fullscreen on notched phones the buttons keep clear of the cutout and gesture bar.
const EDGE = 'env(safe-area-inset-right, 0px)';
const BUTTONS = [
  { id: 'menu',   menu: true,     glyph: '☰',    label: 'MENU',  pos: { right: `calc(14px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  { id: 'map',    key: 'Tab',     code: 'Tab',      glyph: '⊞',  label: 'MAP',   pos: { right: `calc(68px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  { id: 'night',  key: 'n',       code: 'KeyN',     glyph: '☾',  label: 'NIGHT', pos: { right: `calc(122px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  // fullscreen toggle: tap = browser bars hide, tap again = bars return; the icon stays lit
  // while fullscreen (synced via fullscreenchange, so a system back-key exit also resets it).
  // Click (not pointerdown) + a short re-entry cooldown: after leaving fullscreen some mobile
  // browsers still deliver a stray tap, and a pointerdown toggle could read it as a new request.
  { id: 'full',   fullscreen: true, glyph: '⛶',    label: 'FULL',  pos: { right: `calc(176px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  // view cycle: moved into the old MUSIC slot per user request
  { id: 'view',   key: 'v',       code: 'KeyV',     glyph: '◎',  label: 'VIEW',  pos: { right: `calc(230px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  // home / return to spawn: replays the H key (homeward.js listens); whirl + fade teleport
  { id: 'home',   key: 'h',       code: 'KeyH',     glyph: '⌂',    label: 'HOME',  pos: { right: `calc(284px + ${EDGE})`, top: 'calc(14px + env(safe-area-inset-top, 0px))' } },
  // latch: tap = Shift down (run), tap again = Shift up (normal pace)
  { id: 'run',    key: 'Shift',   code: 'Shift',    glyph: '>>',  label: 'RUN',   latch: true, pos: { left: 'calc(18px + env(safe-area-inset-left, 0px))', bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' } },
];

export function createTouchUI() {
  const params = new URLSearchParams(location.search);
  if (params.get('touch') === '0') return null;
  const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (!coarse && params.get('touch') !== '1') return null;

  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);

  const layer = document.createElement('div');
  layer.id = 'touch-ui';
  document.body.appendChild(layer);

  const keyDown = (key, code) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
  const keyUp = (key, code) =>
    window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));

  // dynamic rod button (fishing): hidden until fishing.js reports a pond spot; it follows the
  // traveller's head on the pond side and replays the F key (cast, or judge while biting)
  const fishBtn = document.createElement('div');
  fishBtn.className = 'tb';
  fishBtn.id = 'fish-btn';
  fishBtn.style.display = 'none';
  fishBtn.innerHTML = `<div class="glyph">${ICON_ROD}</div><div class="label">钓</div>`;
  fishBtn.addEventListener('click', () => { keyDown('f', 'KeyF'); keyUp('f', 'KeyF'); });
  layer.appendChild(fishBtn);
  bus.on('fishing:spot', (e) => {
    if (!e || !e.visible) { fishBtn.style.display = 'none'; return; }
    fishBtn.style.display = 'flex';
    fishBtn.style.left = `${Math.round(e.x - 23)}px`;
    fishBtn.style.top = `${Math.round(e.y - 23)}px`;
    fishBtn.style.right = 'auto'; fishBtn.style.bottom = 'auto';
  });

  // RUN is a latch = a persistent player intent. It stays on across focus loss / cutscenes
  // (fishing, homeward, quest cinematics): do NOT reset it on blur/visibilitychange, or the
  // synthetic Shift keyup would drop the run state and desync the button from his speed.
  // Only an explicit second tap on RUN turns it off.
  const latches = [];

  for (const b of BUTTONS) {
    const el = document.createElement('div');
    el.className = 'tb';
    Object.assign(el.style, b.pos);
    el.innerHTML = `<div class="glyph">${b.glyph}</div><div class="label">${b.label}</div>`;
    if (b.fullscreen) {
      // Fullscreen with a graceful iPhone Safari fallback. Safari on iPhone has no element
      // Fullscreen API, so the button stays visible and toggles an immersive 100dvh mode
      // (address bar collapses, canvas fills the screen) instead of silently vanishing.
      const root = document.documentElement;
      const req = root.requestFullscreen || root.webkitRequestFullscreen || root.msRequestFullscreen;
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      const fullEl = () => document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement;
      let exitedAt = 0; // performance.now() of the last fullscreen exit
      const immersive = () => root.classList.contains('pt-immersive');
      const sync = () => {
        const on = !!fullEl() || immersive();
        el.classList.toggle('on', on);
        if (!on) exitedAt = performance.now();
      };
      el.addEventListener('click', (e) => {
        e.preventDefault();
        if (fullEl()) {
          if (exit) exit.call(document).catch(() => {});
        } else if (immersive()) {
          root.classList.remove('pt-immersive');
          sync();
        } else if (performance.now() - exitedAt > 600) {
          // ignore stragglers right after an exit: some mobile browsers deliver a stray
          // tap while the viewport is still settling, which must not re-enter fullscreen
          if (req) {
            const r = req.call(root);
            // Safari may expose webkitRequestFullscreen but reject it on iPhone → fall back
            if (r && typeof r.catch === 'function') r.catch(() => { root.classList.add('pt-immersive'); sync(); });
          } else {
            root.classList.add('pt-immersive'); // iPhone Safari: no API at all
            sync();
          }
        }
      });
      document.addEventListener('fullscreenchange', sync);
      document.addEventListener('webkitfullscreenchange', sync);
    } else if (b.music) {
      const glyphEl = el.querySelector('.glyph');
      glyphEl.innerHTML = ICON_ON; // music starts on
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        keyDown(b.key, b.code);
        keyUp(b.key, b.code);
        el.classList.add('on');
        setTimeout(() => el.classList.remove('on'), 220);
      });
      bus.on('music:state', (e) => { glyphEl.innerHTML = e && e.on ? ICON_ON : ICON_OFF; });
    } else if (b.menu) {
      // settings menu: let main.js open/close the shared overlay (same one the desktop MENU button uses)
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        bus.emit('menu:toggle');
        el.classList.add('on');
        setTimeout(() => el.classList.remove('on'), 220);
      });
    } else if (b.latch) {
      let on = false;
      const set = (v) => {
        on = v;
        el.classList.toggle('on', on);
        if (on) keyDown(b.key, b.code); else keyUp(b.key, b.code);
      };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); set(!on); });
      latches.push({ reset: () => { if (on) set(false); } });
    } else {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        keyDown(b.key, b.code);
        keyUp(b.key, b.code);
        el.classList.add('on');
        setTimeout(() => el.classList.remove('on'), 220);
      });
    }
    layer.appendChild(el);
  }

  // the atlas map page covers the whole screen: take the buttons off it entirely
  bus.on('map:visibility', (e) => { layer.classList.toggle('hidden', !!(e && e.open)); });
  // the settings overlay also covers the screen (and has its own close button)
  bus.on('menu:visibility', (e) => { layer.classList.toggle('hidden', !!(e && e.open)); });

  // fishing holds the rod: every button except MUSIC is dimmed and dead until the fish lands or
  // gets away (the rod button itself stays live - it is the judge tap while biting)
  let fishingHold = false;
  bus.on('fishing:active', (e) => {
    fishingHold = !!e; // emit passes a boolean
    for (const el of layer.querySelectorAll('.tb')) {
      if (el.id === 'fish-btn') continue;
      const isMusic = el.textContent.includes('MUSIC');
      el.classList.toggle('locked', fishingHold && !isMusic);
    }
  });
  // capture-phase kill switch ahead of the real handlers (pointerdown AND click: fullscreen uses click)
  layer.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.tb');
    if (fishingHold && el && el.id !== 'fish-btn' && !el.textContent.includes('MUSIC')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  layer.addEventListener('click', (e) => {
    const el = e.target.closest('.tb');
    if (fishingHold && el && el.id !== 'fish-btn' && !el.textContent.includes('MUSIC')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  return layer;
}
