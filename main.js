// Pop-up Atlas composition root.
// URL params: ?seed=N  ?quality=low|med|high  ?mute=1  ?hint=0  ?night=1  ?life=0  ?animals=0
import * as THREE from 'three';
import { CONFIG, QUALITY, TILE_SIZE } from './core/config.js';
import { bus } from './core/events.js';
import { state } from './core/state.js';
import * as i18n from './game/i18n.js';
import { createLoop } from './core/loop.js';
import { loadAssets } from './assets/loader.js';
import { createWFC } from './world/wfc.js';
import { createWorld } from './world/world.js';
import { createTraveller } from './player/traveller.js';
import { createControls } from './player/controls.js';
import { createFollowCamera } from './camera/follow.js';
import { createRenderer } from './render/renderer.js';
import { createLights } from './render/lights.js';
import { createPost } from './render/post.js';
import { createMaterials } from './render/materials.js';
import { createPaperAudio } from './audio/paper.js';
import { createMusic } from './audio/music.js';
import { createDayNight } from './render/daynight.js';
import { createLife } from './life/life.js';
import { createAnimals } from './life/animals.js';
import { createGame } from './game/index.js';
import { createProgress } from './game/progress.js';
import { createViews } from './camera/views.js';
import { createTouchUI } from './ui/touch-ui.js';
import { createMenu } from './ui/menu.js';
import { createPuzzles } from './game/puzzles.js';
import { createGuide } from './game/guide.js';
import { createHomeward } from './game/homeward.js';
import { createQuest } from './game/quest.js';
import { createUnderwater } from './game/underwater.js';
import { createPortal } from './game/portal.js';
import './ui/landing-fx.js'; // 素材动物散步 / 鸟飞 / 落叶（登录页氛围层，自启动自停止）
import { getItem } from './core/storage.js';
// Allocation-free two-dimensional length.
const hypot2 = (a, b) => Math.sqrt(a * a + b * b);

const params = new URLSearchParams(location.search);
const seedParam = parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : CONFIG.DEFAULT_SEED;
const muted = params.get('mute') === '1';
const showHint = params.get('hint') !== '0';

state.seed = seed;

// Audio is created at module scope (it only needs `bus` + CONFIG, no boot state) so that the
// FIRST real user gesture can unlock it synchronously — iOS Safari requires AudioContext
// creation/resume to happen inside a gesture's call stack. On iPhone the landing page's NEW /
// CONTINUE button is a DOM click and the on-screen touch buttons preventDefault their
// pointerdown, so controls.js `input:first` (canvas pointerdown / keydown only) may never fire
// and the background music stayed silent. This capture-phase one-shot covers every gesture.
const audio = createPaperAudio({ muted });
let audioUnlocked = false;
// Settings menu (created inside boot once renderer/post/music exist); PC + touch share it.
let settingsMenu = null;
// While the settings overlay is open the traveller freezes (like the atlas page).
let menuModal = false;
bus.on('menu:visibility', (e) => { menuModal = !!(e && e.open); });
function unlockAudioOnGesture() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  audio.unlock();
  // controls.js still emits 'input:first' for the hint; unlock is idempotent, so both paths coexist.
  window.removeEventListener('pointerdown', unlockAudioOnGesture, true);
  window.removeEventListener('keydown', unlockAudioOnGesture, true);
  window.removeEventListener('touchend', unlockAudioOnGesture, true);
}
window.addEventListener('pointerdown', unlockAudioOnGesture, true);
window.addEventListener('keydown', unlockAudioOnGesture, true);
window.addEventListener('touchend', unlockAudioOnGesture, true);
// iOS suspends the AudioContext when the app is backgrounded / screen locked; resume it as
// soon as the page becomes visible again, otherwise the background music never comes back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && audioUnlocked) audio.unlock();
});
if (typeof window !== 'undefined') window.__ptAudio = audio; // debug hook

async function boot(quality, { resume = false, onProgress, resetPuzzle = false, resetAll = false } = {}) {
  state.quality = quality;
  // One shared progress instance: the landing page (continue/restore) and the game systems
  // (explore/scraps/lanterns) must read and write the very same in-memory save.
  const progress = createProgress({ seed });
  // NEW · 真正的新故事：清空整份存档（探索足迹 / 已拾取材料 / 灯 / 委托 / 谜题 / 玩家位置）。
  // 必须在 createPuzzles / createQuest 读档之前执行，否则它们会把旧记录读回内存。
  if (resetAll) progress.reset();
  const canvas = document.getElementById('atlas');
  const hint = document.getElementById('hint');

  const scene = new THREE.Scene();
  const { renderer, setSize: setRendererSize, setQuality: setRendererQuality } = createRenderer({ canvas, quality });
  const materials = createMaterials({ quality });
  // audio is the module-scope instance created above (iOS gesture unlock); reused across boots.
  // Endless Book puzzle layer: fold-key cards + the sealed wall row (chapter 1 blueprint).
  const puzzles = createPuzzles({ seed, progress, scene, materials });
  state.puzzles = puzzles; // 共享给 launch（NEW 重置用）
  // NEW · 回到起点：本章谜题重置（谜题实例读档之后执行，确保钥匙重放、墙重新密封）
  if (resetPuzzle && puzzles.resetChapter) puzzles.resetChapter();
  const assets = await loadAssets({ materials, renderer, quality, onProgress: (f) => { if (onProgress) onProgress(f); } });
  materials.setTextures(assets.textures);
  const lights = createLights({ scene, quality });
  const wfc = createWFC({ seed });
  const world = createWorld({ scene, assets, wfc, materials, quality, puzzles });
  // ---- realm world proxy ---------------------------------------------------------------------------
  // The traveller / camera / follow systems hold one `world` reference. A thin proxy forwards the
  // four methods they use to whichever realm is active, so the SAME hero walks the surface book
  // and the underwater lagoon without touching those systems. Extra methods (tileAt, activeTiles,
  // heightAt used by game modules) are forwarded too; `realmWorld.set()` swaps the target.
  const realmWorld = {
    target: world,
    set(w) { this.target = w; },
    isWalkable(x, z) { return this.target.isWalkable(x, z); },
    clearance(x, z) { return this.target.clearance(x, z); },
    heightAt(x, z) { return this.target.heightAt(x, z); },
    surfaceAt(x, z) { return this.target.surfaceAt(x, z); },
    tileAt(cx, cz) { return this.target.tileAt(cx, cz); },
    activeTiles() { return this.target.activeTiles ? this.target.activeTiles() : []; },
    biomeAt(x, z) { return this.target.biomeAt(x, z); },
    get seed() { return this.target.seed; },
  };
  const traveller = createTraveller({ scene, assets, world: realmWorld, materials });
  if (typeof window !== 'undefined') window.__pt = traveller.position; // debug hook: live position ref
  if (typeof window !== 'undefined') window.__ptWorld = world; // debug hook: tileAt/waterKindAt for tests
  const follow = createFollowCamera({ aspect: window.innerWidth / Math.max(1, window.innerHeight) });
  const controls = createControls({ domElement: canvas, camera: follow.camera, traveller });
  if (typeof window !== 'undefined') window.__ptMark = controls.mark; // debug hook: click marker mesh
  if (typeof window !== 'undefined') window.__ptCam = follow.camera; // debug hook: main camera for projections
  if (typeof window !== 'undefined') window.__ptCtl = controls; // debug hook: click target (extended)
  const views = createViews({ follow }); // V cycles camera views
  // On-screen buttons on coarse-pointer devices; replays the keyboard shortcuts (Shift/Ctrl/Tab/N/M/V).
  const touchUI = createTouchUI();
  const post = createPost({ renderer, scene, camera: follow.camera, quality });
  const music = createMusic({ audio });
  puzzles.attachMusic(music); // 折页之钥的音效走 music.chime（late bind）
  const daynight = createDayNight({ scene, night: params.get('night') === '1' });
  // ambient life + weather (leaves, snow, rain, birds, chimney smoke, fireflies ...): 2 draw calls; ?life=0 disables it
  const life = params.get('life') === '0' || CONFIG.life.enabled === false ? null : createLife({ scene, assets, wfc, world, daynight, camera: follow.camera, quality, seed });
  // living animals (cats, sheep, hens, ducks ...): cut-paper cards on risen tiles, 2 draw calls; ?animals=0 disables them
  const animals = params.get('animals') === '0' || CONFIG.animals.enabled === false ? null : createAnimals({ scene, renderer, world, wfc, traveller, daynight, assets, seed, quality });
  if (typeof window !== 'undefined') window.__ptAn = animals; // debug hook: live pets() / stats() for tests
  // Guide layer (pet-follow hint ...): paper tutorial cards projected above the traveller.
  const guide = createGuide({ follow, traveller, animals });
  state.guide = guide;
  if (typeof window !== 'undefined') window.__ptGuide = guide; // debug hook: registerHint/customs state
  // Gameplay progress is saved independently for each world seed.
  const game = createGame({ scene, renderer, world, wfc, traveller, follow, controls, lights, post, daynight, music, audio, life, assets, materials, progress, seed, quality });
  if (typeof window !== 'undefined') window.__ptAtlasMap = game.atlasmap; // debug hook: atlas realm QA
  follow.setAssistGate(game.modal);
  // N: day / night, M: music on / off. The map page's speaker button asks via 'music:toggle'
  // (keyboard events are captured while the map is open); both paths answer 'music:state'.
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.inputLock && e.code !== 'KeyM') return; // fishing: only music answers the keyboard
    if (e.code === 'KeyN') daynight.toggle();
    else if (e.code === 'KeyV' && !game.modal()) views.next();
    else if (e.code === 'KeyM') { const on = music.toggle(); bus.emit('music:state', { on }); }
  });
  bus.on('music:toggle', () => { const on = music.toggle(); bus.emit('music:state', { on }); });

  // The tiles cast shadows through BatchedMeshes, everything else through plain meshes.
  // three uses ONE internal depth material for all shadow casters and re-derives its whole program-parameter
  // set whenever the object class flips (batched <-> plain) - twice per frame, ~6 kB of garbage each frame.
  // A second, identical depth material for the plain meshes removes the flip.
  const plainDepth = new THREE.MeshDepthMaterial();
  scene.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !o.isInstancedMesh && o.castShadow && !o.customDepthMaterial) o.customDepthMaterial = plainDepth; });

  // ---- one simulation tick (order is part of the contract) ------------------------------------
  const idle = { x: 0, z: 0 };
  const _right = new THREE.Vector3();

  function update(dt) {
    state.time = loop.time;
    state.frame = loop.frame;
    const inSea = !!(portal && portal.realm === 'underwater');
    // The original book lives under one layer: hide it wholesale in the lagoon so no surface
    // tiles, air wall, granny, animals, weather or quest props leak into the second map.
    if (surfaceLayer) surfaceLayer.visible = !inSea;
    if (underwater) underwater.group.visible = inSea;
    // Point the terrain proxy at the active realm BEFORE the traveller's physics pass, so a hero
    // who was just teleported into the lagoon is resolved against lagoon ground, not the book.
    if (portal) realmWorld.set(inSea ? underwater.world : world);
    const input = controls.getInput(dt) || idle;
    traveller.update(dt, (game.modal() || menuModal) ? idle : input); // No walking while the atlas page or settings menu is open.
    const p = traveller.position;
    const t = state.traveller;
    t.x = p.x; t.y = p.y; t.z = p.z;
    t.dirX = traveller.moveDir.x; t.dirZ = traveller.moveDir.z; t.speed = traveller.speed;
    _right.setFromMatrixColumn(follow.camera.matrixWorld, 0);
    const rl = hypot2(_right.x, _right.z) || 1;
    state.listener.x = p.x; state.listener.z = p.z;
    state.listener.rightX = _right.x / rl; state.listener.rightZ = _right.z / rl;

    // ---- realm switch: animate the underwater diorama while it is active --------------------------
    if (portal) {
      if (inSea) underwater.update(dt, p);
      game.atlasmap.setRealm(inSea ? 'underwater' : 'surface', underwater);
      // game.update() drives the atlas page on the surface; advance it here too, or Tab/MAP
      // toggles its target state but the paper page never slides in.
      if (inSea) game.atlasmap.update(dt);
    }

    if (!inSea) {
      // During a quest cutscene the camera flies away from the traveller; stream/rise tiles
      // around the cinematic focus instead so the destination's pop-up book stands up on screen.
      world.update(dt, state.worldFocus || p, traveller.moveDir);
      puzzles.update(dt, p);
      if (guide) guide.update(dt);
      if (questDone() && portal && !portal.enabled) portal.enableSurface();
      if (life) life.update(dt, p, follow.camera);
      if (animals) animals.update(dt);
      game.update(dt);
    }
    // Quest chain runs in BOTH realms: the 13th (pearl) task is handed out / delivered by the
    // mermaid in the sea, so dialog + pearl progress must update there too (user 2026-12-21).
    if (state.quest) state.quest.update(dt, p); // star pickup / camel touch / dialog / pearl progress
    // HOME whirl runs in BOTH realms: in the lagoon it carries the hero back to the lagoon
    // landing spot, not to the surface book (and not through the gate).
    if (state.homeward) state.homeward.update(dt); // AFTER traveller.update: owns position.y during the whirl
    if (portal) portal.update(dt);
    views.update(dt);
    follow.update(dt, traveller);
    daynight.update(dt);
    lights.update(dt, traveller, follow.camera);
    materials.update(dt);
  }

  function render(dt) {
    post.setFocus(follow.focusPoint);
    post.render(dt);
    game.atlasmap.render(); // Drawn over the finished frame; no-op while closed.
  }

  const loop = createLoop({ update, render });
  if (typeof window !== 'undefined') {
    window.__ptRender = () => render(0); // debug hook: force one frame in headless QA
    window.__ptStep = (dt = 0.016) => { update(dt); render(dt); }; // drive the whole frame under rAF throttling
  }

  // ---- resize -----------------------------------------------------------------------------------
  function resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    setRendererSize(w, h);
    follow.setAspect(w / h);
    post.setSize(w, h);
    bus.emit('resize', { width: w, height: h, dpr: renderer.getPixelRatio() });
  }
  window.addEventListener('resize', resize);

  // ---- hint (the only on-screen text) -----------------------------------------------------------
  // Hotkey hint is keyboard-only: touch devices have their own on-screen buttons, so showing
  // "WASD / Shift / Tab ..." there is noise. Hide it whenever the touch UI is active.
  if (showHint && !touchUI) {
    hint.classList.add('on');
    bus.once('input:first', () => hint.classList.remove('on'));
  } else hint.remove();

  // Desktop "back to spawn" button: replay the H key that homeward.js listens for (touch devices
  // get touch-ui's own HOME button). onclick assignment avoids stacking listeners across boots.
  const homeBtn = document.getElementById('home-btn');
  if (homeBtn) {
    homeBtn.onclick = () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true }));
      homeBtn.blur();
    };
    homeBtn.classList.add('on');
  }

  // Find a safe standable spot near (x, z) - spiral outward, without skipping the opening fold.
  function spiralFind(x, z) {
    if (world.isWalkable(x, z)) return [x, z];
    for (let r = 0.25; r <= TILE_SIZE * 3; r += 0.25) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (world.isWalkable(nx, nz)) return [nx, nz];
      }
    }
    return [x, z];
  }

  // ---- start ------------------------------------------------------------------------------------------
  if (animals) await animals.ready;
  resize();
  // Continue: restore the last saved spot (and heading); otherwise spawn at the origin.
  // WFC generates any chunk deterministically, so a far-away save point streams in just fine.
  const saved = resume ? progress.getPlayer() : null;
  const [sx, sz] = spiralFind(saved ? saved.x : 0, saved ? saved.z : 0);
  traveller.teleport(sx, sz, saved ? saved.dx : 0, saved ? saved.dz : -1);
  controls.clearTarget();
  puzzles.setup(0, 0, world); // 序章圆心/水晶恒定世界原点（CONTINUE 恢复点只影响 traveller 位置）
  // 谜题任务链（第四批）：12 任务状态机 + 村民对话框 + 交付 + 星星夜拾 + 镜头演出
  state.quest = createQuest({ scene, world, progress, guide, materials, animals, daynight, follow, spawn: { x: 0, z: 0 } });
  state.quest.setup();
  if (typeof window !== 'undefined') window.__ptQuest = state.quest;
  // i18n QA hook: console 里 __ptI18n.setLocale('en-US') / toggleLocale() 即时切换中英文（偏好持久化）
  if (typeof window !== 'undefined') {
    window.__ptI18n = {
      setLocale: i18n.setLocale, getLocale: i18n.getLocale,
      toggleLocale: i18n.toggleLocale, availableLocales: i18n.availableLocales, t: i18n.t,
    };
  }
  // 回到出生点（H / 屏幕按钮）：纸圈龙卷风 + 渐黑转场。落点是"当前世界的起点"，
  // 地表为书页原点，海底为海底落点；HOME 不跨世界，跨世界走贝壳门。
  state.homeward = createHomeward({
    scene, traveller, follow, lights, spawn: { x: 0, z: 0 }, progress, modalGate: game.modal,
    getSpawn: () => (state.portal && state.portal.realm === 'underwater' && state.underwater ? state.underwater.spawn : { x: 0, z: 0 }),
    skipSave: () => !!(state.portal && state.portal.realm === 'underwater'),
  });
  if (typeof window !== 'undefined') window.__ptHome = state.homeward; // debug hook: whirl state

  // ---- underwater realm + portal gates -----------------------------------------------------------
  const underwater = createUnderwater({ scene, materials, seed });
  if (resetAll) underwater.reset(); else underwater.load(); // NEW clears the lagoon save too
  state.underwater = underwater;
  // Assigned just below; the transition callback runs later, once the layer exists.
  let surfaceLayer = null;
  const applyRealmVisuals = (realm) => {
    const sea = realm === 'underwater';
    if (surfaceLayer) surfaceLayer.visible = !sea;
    if (underwater) underwater.group.visible = sea;
    // Never carry an open NPC dialog across the portal — the granny's line must not
    // linger in the sea and the mermaid's must not linger back on land.
    if (state.quest && typeof state.quest.closeDialog === 'function') state.quest.closeDialog();
  };
  const portal = createPortal({
    scene, traveller, follow, progress,
    surfaceSpawn: { x: 0, z: 0 }, underwater,
    modalGate: game.modal,
    onRealmChange: applyRealmVisuals,
  });
  state.portal = portal;
  if (typeof window !== 'undefined') { window.__ptPortal = portal; window.__ptUnderwater = underwater; }

  // ---- realm visual layers ---------------------------------------------------------------------
  // Every surface system adds its own group straight to the scene. Collect them all under one
  // hidden-in-the-lagoon layer so the original book, its air wall, the granny, animals, weather
  // and quest props cannot leak into the underwater view. The hero, lights and lagoon stay put.
  surfaceLayer = new THREE.Group();
  surfaceLayer.name = 'surface-layer';
  scene.add(surfaceLayer);
  const realmKeep = new Set([
    traveller.group, underwater.group,
    // HOME's paper whirl must stay visible in the lagoon too.
    ...(state.homeward && state.homeward.group ? [state.homeward.group] : []),
    lights.hemi, lights.key, lights.key.target, lights.fill, lights.fill.target, lights.lantern,
  ]);
  for (const child of [...scene.children]) {
    if (child === surfaceLayer || realmKeep.has(child)) continue;
    surfaceLayer.add(child);
  }
  if (typeof window !== 'undefined') window.__ptRealm = {
    get surfaceLayerVisible() { return surfaceLayer.visible; },
    get underwaterVisible() { return underwater.group.visible; },
  };
  // HOME is realm-local (homeward.js): in the lagoon it lands at the lagoon spawn; crossing
  // realms is only done by walking into one of the shell gates.
  const questDone = () => state.quest && typeof state.quest.allDone === 'function' && state.quest.allDone();
  // The surface gate only opens after the twelve surface quests are complete (allDone()).
  // QA note: this used to be an unconditional portal.enableSurface() to test the lagoon;
  // restore the real gating for release.
  if (questDone()) portal.enableSurface();
  console.log('[atlas] realm systems ready: underwater + portal');
  update(0);
  follow.snap(traveller);
  _right.setFromMatrixColumn(follow.camera.matrixWorld, 0);
  const rl = hypot2(_right.x, _right.z) || 1;
  state.listener.rightX = _right.x / rl; state.listener.rightZ = _right.z / rl;
  if (world.faceCamera) world.faceCamera();
  if (life) life.update(0, traveller.position, follow.camera);
  lights.update(0, traveller, follow.camera);
  render(0);
  // Landing-page "continue" support: remember where the traveller stands whenever the page hides.
  const saveSpot = () => {
    progress.setPlayer(traveller.position.x, traveller.position.z, traveller.moveDir.x, traveller.moveDir.z);
    progress.save();
  };
  window.addEventListener('pagehide', saveSpot);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveSpot(); });

  // ---- settings menu (PC top-right button + touch MENU button share this one overlay) -------
  // Quality: hot-switch the renderer (DPR + shadows) and the post pipeline (targets/materials).
  // Materials created at boot keep their tier, but renderer/post changes are the visible ones.
  const applyQuality = (level) => {
    if (!QUALITY[level]) return;
    state.quality = level;
    if (setRendererQuality) setRendererQuality(level);
    if (post && post.setQuality) post.setQuality(level);
    for (const b of qBtns) b.classList.toggle('on', b.dataset.q === level);
    setRendererSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)); // re-apply DPR
  };
  // Music: set an absolute on/off (M key toggles; the menu needs a definite state).
  const applyMusic = (on) => {
    if (music.on !== on) { const v = music.toggle(); bus.emit('music:state', { on: v }); }
  };
  // Back to title: persist player + realm progress, then reload into the landing page (which
  // offers CONTINUE from the just-saved spot). Save explicitly before reload; pagehide also fires.
  const backToTitle = () => {
    saveSpot();
    if (underwater && underwater.save) underwater.save();
    location.reload();
  };
  settingsMenu = createMenu({
    onLocale: (loc) => i18n.setLocale(loc),
    onQuality: applyQuality,
    onMusic: applyMusic,
    onExit: backToTitle,
    getState: () => ({ locale: i18n.getLocale(), quality: state.quality, music: music.on }),
  });
  if (typeof window !== 'undefined') {
    window.__ptMenu = settingsMenu;
    window.__ptSetQuality = applyQuality;
    window.__ptSetMusic = applyMusic;
    window.__ptGetQuality = () => state.quality;
    window.__ptGetMusic = () => music.on;
    window.__ptRendererDpr = () => renderer.getPixelRatio();
  }
  // reveal the PC MENU button now that the game is live (touch devices hide it via CSS)
  const menuBtn = document.getElementById('menu-btn');
  if (menuBtn) menuBtn.classList.add('on');
  if (menuBtn) menuBtn.addEventListener('click', () => settingsMenu && settingsMenu.toggle());
  bus.on('menu:toggle', () => { if (settingsMenu) settingsMenu.toggle(); });

  loop.start();
}

// ---- landing page / 登录页：pick a quality tier, then bind the book ----------------------
const landing = document.getElementById('landing');
const qBtns = Array.from(document.querySelectorAll('#landing .q-btn'));
const urlQuality = params.get('quality');
// 默认档位（user 2026-12-19）：仅低/中/高三档，默认「中」；集成显卡的主机默认「低」。
function integratedGPU() {
  try {
    const gl = document.createElement('canvas').getContext('webgl') || document.createElement('canvas').getContext('experimental-webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase() : '';
    return /intel|uhd|iris|hd graphics|apple gpu|adreno [1-5]|mali|videocore/.test(r);
  } catch { return true; }
}
const preset = urlQuality && QUALITY[urlQuality] ? urlQuality : (integratedGPU() ? 'low' : 'med');
for (const b of qBtns) b.classList.toggle('on', b.dataset.q === preset);
for (const b of qBtns) {
  b.addEventListener('click', () => {
    for (const o of qBtns) o.classList.toggle('on', o === b);
  });
}

// Has this seed seen a traveller before? Then the book offers to continue where it left off.
const savedSpot = (() => {
  try {
    const raw = getItem('popup-atlas:v1:' + seed);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const p = data && data.player;
    return p && typeof p.x === 'number' && typeof p.z === 'number'
      ? { x: p.x, z: p.z, dx: typeof p.dx === 'number' ? p.dx : 0, dz: typeof p.dz === 'number' ? p.dz : -1 }
      : null;
  } catch { return null; }
})();

// Two buttons (user 2026-12-19/20): NEW · 新故事 on top (always shown; starts a genuinely fresh
// game — clears the whole save: exploration, materials, lamps, quests, puzzle and position),
// CONTINUE · 继续游戏 below (only with a save — resumes from the last spot).
// The in-game HOME whirl returns to spawn, so no third entry is needed.
const newBtn = document.getElementById('new');
const playBtn = document.getElementById('play');
const startBtns = [
  { el: newBtn, resume: false },
  { el: playBtn, resume: !!savedSpot },
];
if (savedSpot) playBtn.querySelector('.txt').textContent = '\u25B6\u00A0\u00A0CONTINUE · 继续游戏';
else playBtn.classList.add('hidden');

// The progress bar is a performance, not a report: it drifts toward 92% so the player sees
// things happening while the assets load, and snaps to 100% the moment the book is bound.
function launch(btn, resume) {
  const fill = btn.querySelector('.fill');
  const txt = btn.querySelector('.txt');
  btn.classList.add('loading');
  btn.disabled = true;
  // 点击后立即隐藏另一个按钮：加载数秒期间不允许改选 NEW / CONTINUE（user 2026-12-20）
  for (const s of startBtns) if (s.el !== btn) s.el.classList.add('hidden');
  landing.classList.add('launching');

    // 每秒涨 10%（拍板）：真实加载进度优先——电脑快时进度条跟着真跑，慢加载按每秒 10%
    // 保底，9 秒到 90% 封顶等真实完成，完成瞬间跳 100%。
    let p = 0;
    let realFrac = 0;
    const t0 = performance.now();
    const timer = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      p = Math.min(90, Math.max(realFrac * 100, t * 10));
      fill.style.width = p + '%';
      txt.textContent = 'LOADING · ' + Math.round(p) + '%';
    }, 100);

    const qualitySel = qBtns.find((b) => b.classList.contains('on'));
    const chosen = qualitySel ? qualitySel.dataset.q : preset;

    boot(chosen, { resume, onProgress: (f) => { realFrac = f; }, resetPuzzle: !resume, resetAll: !resume })
    .then(() => {
      clearInterval(timer);
      fill.style.width = '100%';
      txt.textContent = 'LOADING · 100%';
      setTimeout(() => {
        landing.classList.add('gone');
        setTimeout(() => landing.remove(), 1400);
      }, 420); // let the player see the bar hit 100% before the page turns
    })
    .catch((err) => {
      console.error('[atlas] boot failed', err);
      clearInterval(timer);
      for (const s of startBtns) s.el.classList.remove('hidden');
      btn.classList.remove('loading');
      btn.disabled = false;
      fill.style.width = '0%';
      txt.textContent = resume ? '▶\u00A0\u00A0CONTINUE · 继续游戏' : '▶\u00A0\u00A0NEW · 新故事';
      landing.classList.remove('launching');
    });
}
for (const s of startBtns) s.el.addEventListener('click', () => launch(s.el, s.resume));
