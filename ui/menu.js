// In-game settings menu (user 2026-12-21).
// A paper-style overlay opened from the top-right MENU button (desktop) or the touch MENU
// button (mobile). Left column = four items; right column = the active item's control:
//   language  -> <select> English / Chinese
//   quality   -> three rectangular radio buttons (low / med / high), like the landing page
//   music     -> two rectangular radio buttons (on / off)
//   back      -> a single centered button that saves and returns to the title
//
// The menu owns only its DOM + layout. Actual effects are delegated to callbacks passed to
// createMenu({ onLocale, onQuality, onMusic, onExit }); sync() refreshes the controls to
// reflect current state (called on open and whenever the language changes).
import { bus } from '../core/events.js';
import { t } from '../game/i18n.js';

const STYLE = `
  #pt-menu { position: fixed; inset: 0; z-index: 60; display: none; cursor: auto;
    background: rgba(28, 19, 13, 0.55); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
    align-items: center; justify-content: center; user-select: none; -webkit-user-select: none; }
  #pt-menu.open { display: flex; }
  #pt-menu .wrap {
    width: min(720px, 92vw); max-height: 90vh; box-sizing: border-box; overflow: hidden;
    display: flex; flex-direction: column;
    background: linear-gradient(180deg, #f6ecd2 0%, #efe0bd 100%);
    border: 1px solid rgba(140, 105, 55, 0.6); border-radius: 10px;
    box-shadow: 0 30px 70px rgba(20, 10, 0, 0.45);
    animation: ptMenuIn 0.28s ease both;
  }
  @keyframes ptMenuIn { from { opacity: 0; transform: translateY(18px) scale(0.98); } }
  #pt-menu .head { display: flex; align-items: center; justify-content: space-between;
    padding: 16px 20px 12px; border-bottom: 1px dashed rgba(140, 105, 55, 0.45); }
  #pt-menu .head h2 { margin: 0; font: 700 17px/1 Georgia, 'STSong', serif; letter-spacing: 0.16em; color: #5a4328; }
  #pt-menu .head .x { font: 600 12px/1 Georgia, serif; letter-spacing: 0.08em;
    padding: 7px 11px; border: 1px solid rgba(140, 105, 55, 0.5); border-radius: 3px;
    background: rgba(122, 92, 52, 0.08); color: #5a4328; cursor: pointer; }
  #pt-menu .head .x:hover { background: rgba(122, 92, 52, 0.18); }
  #pt-menu .body { display: flex; min-height: 300px; overflow: hidden; }
  #pt-menu .nav { flex: 0 0 38%; max-width: 240px; padding: 12px 10px;
    border-right: 1px solid rgba(140, 105, 55, 0.3); background: rgba(122, 92, 52, 0.05); }
  #pt-menu .nav button { display: block; width: 100%; text-align: left; margin-bottom: 6px;
    font: 600 13px/1.3 Georgia, 'STSong', serif; letter-spacing: 0.06em;
    padding: 12px 13px; border-radius: 4px; cursor: pointer; color: #5a4328;
    border: 1px solid transparent; background: transparent; transition: background 0.15s ease, border-color 0.15s ease; }
  #pt-menu .nav button:hover { background: rgba(122, 92, 52, 0.12); }
  #pt-menu .nav button.on { background: #6d5227; color: #fbf5e6; border-color: #6d5227;
    box-shadow: 0 4px 10px rgba(90, 62, 24, 0.28); }
  #pt-menu .pane { flex: 1 1 auto; padding: 18px 20px; display: none; flex-direction: column; }
  #pt-menu .pane.on { display: flex; }
  #pt-menu .pane h3 { margin: 0 0 4px; font: 700 15px/1.3 Georgia, 'STSong', serif; color: #5a4328; letter-spacing: 0.08em; }
  #pt-menu .pane .sub { margin: 0 0 18px; font: italic 400 12px/1.5 Georgia, serif; color: rgba(90, 67, 40, 0.72); }
  #pt-menu select { width: 100%; font: 600 14px/1 Georgia, 'STSong', serif; letter-spacing: 0.06em;
    padding: 11px 12px; border-radius: 4px; color: #5a4328;
    border: 1px solid rgba(140, 105, 55, 0.55); background: #fbf5e6; cursor: pointer; }
  #pt-menu .opts { display: flex; gap: 10px; flex-wrap: wrap; }
  #pt-menu .opt {
    font: 600 13px/1 Georgia, 'STSong', serif; letter-spacing: 0.06em;
    padding: 13px 10px; min-width: 92px; text-align: center; border-radius: 4px; cursor: pointer;
    background: rgba(122, 92, 52, 0.08); color: #5a4328; border: 1px solid rgba(140, 105, 55, 0.55);
    transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
  }
  #pt-menu .opt:hover { background: rgba(122, 92, 52, 0.16); }
  #pt-menu .opt.on { background: #6d5227; color: #fbf5e6; transform: translateY(-3px);
    box-shadow: 0 7px 14px rgba(90, 62, 24, 0.3); border-color: #6d5227; }
  #pt-menu .exit-wrap { flex: 1; display: flex; align-items: center; justify-content: center; }
  #pt-menu .exit-btn {
    display: block; width: min(360px, 100%); padding: 15px 10px; cursor: pointer; border: none; border-radius: 4px;
    font: 700 15px/1 Georgia, 'STSong', serif; letter-spacing: 0.12em; color: #fbf5e6; background: #6d5227;
    box-shadow: 0 6px 16px rgba(90, 62, 24, 0.4); transition: transform 0.16s ease, box-shadow 0.16s ease;
  }
  #pt-menu .exit-btn:hover { transform: translateY(-2px); box-shadow: 0 12px 26px rgba(90, 62, 24, 0.45); }
  @media (max-width: 560px) {
    #pt-menu .body { flex-direction: column; }
    #pt-menu .nav { flex: 0 0 auto; max-width: none; display: flex; gap: 6px; overflow-x: auto;
      border-right: none; border-bottom: 1px solid rgba(140, 105, 55, 0.3); }
    #pt-menu .nav button { width: auto; flex: 0 0 auto; margin-bottom: 0; white-space: nowrap; }
    #pt-menu .pane { min-height: 240px; }
  }
`;

const ITEMS = [
  { id: 'language', key: 'menu.language' },
  { id: 'quality', key: 'menu.quality' },
  { id: 'music', key: 'menu.music' },
  { id: 'exit', key: 'menu.exit' },
];

export function createMenu({ onLocale, onQuality, onMusic, onExit, getState }) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'pt-menu';
  root.innerHTML = `
    <div class="wrap">
      <div class="head"><h2 class="m-title"></h2><button class="x m-close"></button></div>
      <div class="body">
        <div class="nav"></div>
        <div class="panes">
          <div class="pane" data-pane="language">
            <h3 class="lbl-language"></h3><p class="sub m-hint"></p>
            <select class="lang-sel">
              <option value="zh-CN">中文 / Chinese</option>
              <option value="en-US">English / 英文</option>
            </select>
          </div>
          <div class="pane" data-pane="quality">
            <h3 class="lbl-quality"></h3><p class="sub m-hint"></p>
            <div class="opts q-opts">
              <div class="opt" data-q="low"></div>
              <div class="opt" data-q="med"></div>
              <div class="opt" data-q="high"></div>
            </div>
          </div>
          <div class="pane" data-pane="music">
            <h3 class="lbl-music"></h3><p class="sub m-hint"></p>
            <div class="opts mu-opts">
              <div class="opt" data-mu="on"></div>
              <div class="opt" data-mu="off"></div>
            </div>
          </div>
          <div class="pane" data-pane="exit">
            <div class="exit-wrap"><button class="exit-btn m-exit"></button></div>
          </div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const nav = root.querySelector('.nav');
  const panes = Array.from(root.querySelectorAll('.pane'));
  const langSel = root.querySelector('.lang-sel');
  const qOpts = Array.from(root.querySelectorAll('.q-opt, .q-opts .opt'));
  const muOpts = Array.from(root.querySelectorAll('.mu-opts .opt'));
  let active = 'language';

  // build nav buttons
  for (const it of ITEMS) {
    const b = document.createElement('button');
    b.dataset.pane = it.id;
    b.textContent = t(it.key); // updated in refreshText
    b.addEventListener('click', () => select(it.id));
    nav.appendChild(b);
  }
  const navBtns = Array.from(nav.querySelectorAll('button'));

  function select(id) {
    active = id;
    navBtns.forEach((b) => b.classList.toggle('on', b.dataset.pane === id));
    panes.forEach((p) => p.classList.toggle('on', p.dataset.pane === id));
  }

  // ---- control events ----
  langSel.addEventListener('change', () => { if (onLocale) onLocale(langSel.value); });
  for (const o of qOpts) o.addEventListener('click', () => { if (onQuality) onQuality(o.dataset.q); sync(); });
  for (const o of muOpts) o.addEventListener('click', () => { if (onMusic) onMusic(o.dataset.mu === 'on'); sync(); });
  root.querySelector('.exit-btn').addEventListener('click', () => { if (onExit) onExit(); });
  root.querySelector('.m-close').addEventListener('click', close);
  root.addEventListener('pointerdown', (e) => { if (e.target === root) close(); });

  // window capture: Esc / MENU key closes
  function onKey(e) {
    if (!isOpen()) return;
    if (e.code === 'Escape' || e.key === 'Escape') { close(); }
  }
  window.addEventListener('keydown', onKey, true);

  // refresh all static text after a language change
  function refreshText() {
    root.querySelector('.m-title').textContent = t('menu.title');
    root.querySelector('.m-close').textContent = t('menu.close');
    root.querySelectorAll('.m-hint').forEach((el) => { el.textContent = t('menu.hint'); });
    root.querySelector('.lbl-language').textContent = t('menu.language');
    root.querySelector('.lbl-quality').textContent = t('menu.quality');
    root.querySelector('.lbl-music').textContent = t('menu.music');
    root.querySelector('.m-exit').textContent = t('menu.exitBtn');
    const map = { language: 'menu.language', quality: 'menu.quality', music: 'menu.music', exit: 'menu.exit' };
    navBtns.forEach((b) => { b.textContent = t(map[b.dataset.pane]); });
    const qk = { low: 'menu.q.low', med: 'menu.q.med', high: 'menu.q.high' };
    qOpts.forEach((o) => { o.textContent = t(qk[o.dataset.q]); });
    muOpts.forEach((o) => { o.textContent = t(o.dataset.mu === 'on' ? 'menu.music.on' : 'menu.music.off'); });
  }

  // reflect current state into the controls
  function sync() {
    const s = getState ? getState() : {};
    if (s.locale) langSel.value = s.locale;
    if (s.quality) qOpts.forEach((o) => o.classList.toggle('on', o.dataset.q === s.quality));
    if (typeof s.music === 'boolean') muOpts.forEach((o) => o.classList.toggle('on', (o.dataset.mu === 'on') === s.music));
  }

  function open() { refreshText(); sync(); select(active); root.classList.add('open'); bus.emit('menu:visibility', { open: true }); }
  function close() { root.classList.remove('open'); bus.emit('menu:visibility', { open: false }); }
  function isOpen() { return root.classList.contains('open'); }
  function toggle() { isOpen() ? close() : open(); }
  function dispose() { root.remove(); style.remove(); window.removeEventListener('keydown', onKey, true); }

  // menu text follows a language switch even while open
  bus.on('i18n:changed', () => { if (isOpen()) { refreshText(); sync(); } });

  refreshText(); select(active);
  return { open, close, toggle, isOpen, sync, dispose, root };
}
