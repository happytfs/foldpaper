// Underwater realm (2026-12-20, third pass): a self-contained, ENDLESS walkable paper diorama
// built from the already-generated underwater sprite sheets plus the four new papercraft landmark
// standees. It is a SECOND map alongside the main endless book: separate explored cells / collected
// pearls, its own miniview for the atlas page, and a portal at the origin that returns to the surface.
//
// Contract: createUnderwater(ctx) -> { root, group, world, update(dt,p), portal, ... }
//  - world implements isWalkable / heightAt / clearance / surfaceAt / tileAt / activeTiles so the
//    SAME traveller + follow camera can walk it unchanged (main.js swaps the realmWorld target).
//  - Movement now matches the surface book: 2 world units per cell, the same 4 / 6 / 12 unit
//    rise / fold / despawn radii, forward-biased streaming with a smoothed heading, a short
//    ripple delay before a card stands, and a STATIC printed page (the floor only re-snaps to
//    its own print period, so the sand does not slide with the hero). Only upright cards block.
import * as THREE from 'three';
import { UNDERSEA, SEAQUEST, PALACE_RATIO, MERMAID_RATIO } from './undersea-parts.js';
import { mulberry32 } from '../core/rng.js';
import { getItem, setItem } from '../core/storage.js';
import { state } from '../core/state.js';

const TAU = Math.PI * 2;
const TILE = 2.0;                  // SAME cell size as the surface book (core/config/shared.js)
const CHUNK = 8;                   // one landmark per 8x8 cells (16 world units)
// Surface book: REVEAL_RADIUS 2 tiles, FOLD_BACK_RADIUS 3 tiles, DESPAWN_RADIUS 6 tiles.
const R_INK = 4.2;                 // reveal: cards inside this ring spring upright
const R_NEAR = 4.4;                // near-traveller grace ring (nothing next to him stays flat)
const R_DROP = 6.4;                // fold back outside this ring
const R_FAR = 12.0;                // despawn outside this ring
const FORWARD_BIAS = 2.7;          // 1.35 tiles ahead, same forward-biased reveal as world.js
const BACK_FOLD = 5.2;             // 2.6 tiles behind the heading: the page closes behind you
const BACK_RISE = 4.2;             // hysteresis: it only re-opens inside this distance
const FOLD_HYST = 0.7;             // fold-back hysteresis beyond the reveal ring (world.js foldHysteresis 0.35 tiles)
const RIPPLE_DELAY = 0.028;        // s per world unit of distance (world.js 0.055 s/tile with TILE=2)
const RIPPLE_JITTER = 0.035;       // +- s, same as world.js rippleJitter
const MAX_RISE_PER_FRAME = 6;      // same as world.js maxRisePerFrame
const PRINT_PERIOD = 4;            // the procedural sand print repeats every 4 world units
const AMBIENT_ANCHOR = 24;         // bubbles / fish / shafts are world-locked between anchor jumps
const FLOOR_Y = 0;
const FLOOR_SIZE = 96;

const TALL_PROPS = ['coral_branch_0', 'coral_branch_1', 'seaweed_0', 'seaweed_1', 'shipwreck_0', 'anchor_0'];
const LOW_PROPS = ['coral_brain_0', 'shell_0', 'starfish_0', 'fish_0', 'jellyfish_0', 'jellyfish_1'];
const PROP_NAMES = TALL_PROPS.concat(LOW_PROPS);
const LANDMARK_NAMES = ['coral_cathedral', 'giant_clam', 'kelp_grove', 'stone_arch'];
const LANDMARK_LABELS = {
  coral_cathedral: '珊瑚拱门', giant_clam: '巨贝', kelp_grove: '海草林', stone_arch: '石拱遗迹',
};

function rectUV(json, name) {
  const e = json.sprites && json.sprites[name];
  if (!e) return null;
  const [x, y, w, h] = e.rect;
  const [W, H] = json.size;
  // three UV origin bottom-left; sprite rects are top-down
  return { u0: x / W, v0: 1 - (y + h) / H, du: w / W, dv: h / H, aspect: w / h };
}

function loadTex(url, onLoad) {
  const t = new THREE.TextureLoader().load(url, onLoad);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A single upright die-cut card standing on a printed floor, textured from one sprite cell. */
function card(material, uv, worldH, { x = 0, z = 0, yaw = 0, lean = 0.06 } = {}) {
  const w = worldH * uv.aspect;
  const geo = new THREE.PlaneGeometry(w, worldH);
  geo.translate(0, worldH / 2, 0); // hinge at the foot, so rotation.x folds it flat onto the page
  const g = geo.attributes.uv;
  for (let i = 0; i < g.count; i++) {
    g.setXY(i, uv.u0 + g.getX(i) * uv.du, uv.v0 + g.getY(i) * uv.dv);
  }
  g.needsUpdate = true;
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, FLOOR_Y + 0.02, z);
  // Fold about the card's OWN horizontal axis, not the world X axis. With the default 'XYZ'
  // order R = Rx·Ry, so a yaw-turned card folding by rotation.x ends up edge-on (half a shape)
  // whenever the camera yaw nears ±90°. 'YXZ' gives R = Ry·Rx: the card always lies flat with
  // its face up — a complete die-cut print — exactly like the surface book's printed twin.
  m.rotation.order = 'YXZ';
  m.rotation.y = yaw;
  m.rotation.z = lean;
  m.castShadow = false;
  return m;
}

/** A seamless printed sand page: solid paper colour plus faint wave lines and pebbles. */
function makeSandTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const r = mulberry32(0x5eed);
  g.fillStyle = '#e9d4a6';
  g.fillRect(0, 0, S, S);
  // Draw every stamp nine times (3x3 wrapped) so the tile has no visible seam.
  const stamp = (fn) => {
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      g.save(); g.translate(ox * S, oy * S); fn(); g.restore();
    }
  };
  // Faint layered ripples, like the printed sand sprite but without its die-cut border.
  for (let i = 0; i < 14; i++) {
    const y = r() * S; const amp = 10 + r() * 22; const ph = r() * TAU;
    const lw = 1.5 + r() * 2.5;
    const stroke = i % 3 === 0 ? 'rgba(183,147,96,0.20)' : 'rgba(250,235,199,0.42)';
    stamp(() => {
      g.beginPath();
      g.moveTo(-20, y);
      for (let x = -20; x <= S + 20; x += 32) g.lineTo(x, y + Math.sin(x / 78 + ph) * amp);
      g.strokeStyle = stroke;
      g.lineWidth = lw;
      g.stroke();
    });
  }
  // Small inked pebbles and shells, sparse enough to read as a continuous printed page.
  for (let i = 0; i < 260; i++) {
    const x = r() * S; const y = r() * S; const rad = 1.2 + r() * 3.4;
    const squash = 0.6 + r() * 0.4; const rot = r() * TAU;
    const tone = r() < 0.55 ? 'rgba(151,113,70,0.35)' : 'rgba(255,244,214,0.55)';
    stamp(() => {
      g.beginPath(); g.ellipse(x, y, rad, rad * squash, rot, 0, TAU);
      g.fillStyle = tone; g.fill();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(FLOOR_SIZE / PRINT_PERIOD, FLOOR_SIZE / PRINT_PERIOD);
  tex.anisotropy = 4;
  return tex;
}

export function createUnderwater({ scene, materials, seed = 0 } = {}) {
  const group = new THREE.Group();
  group.name = 'underwater-realm';
  group.visible = false;
  if (scene) scene.add(group);

  const rng = mulberry32((seed | 0) ^ 0x5ea51);
  // stateless hash: the same (cell, salt) always gives the same paper, in any visiting order
  function rnd(cx, cz, salt) {
    let h = (Math.imul(cx | 0, 0x9e3779b1) ^ Math.imul(cz | 0, 0x85ebca6b) ^
      Math.imul(seed | 0, 0xc2b2ae35) ^ Math.imul(salt | 0, 0x27d4eb2f)) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ---- textures ----------------------------------------------------------------------------------
  const sandTex = makeSandTexture();
  const tex = {
    atlas: loadTex(UNDERSEA.atlasUrl),
    env: loadTex(UNDERSEA.envUrl),
    animals: loadTex(UNDERSEA.animalsUrl),
    landmarks: {},
  };
  for (const name of LANDMARK_NAMES) tex.landmarks[name] = loadTex(UNDERSEA.landmarks[name]);
  // Dragon Palace + mermaid turnaround (2026-12-21), cut from papercraft sheets.
  tex.palace = loadTex(SEAQUEST.palace);
  tex.mermaid = {
    front: loadTex(SEAQUEST.mermaid.front),
    side: loadTex(SEAQUEST.mermaid.side),
    back: loadTex(SEAQUEST.mermaid.back),
  };

  // Fully painted paper stickers: unlit, no shadow, crisp alpha cut. alphaTest (not plain
  // transparency) keeps the die-cut edge solid and stops the wash / bubbles painting through it.
  const cutMat = (map) => new THREE.MeshBasicMaterial({
    color: '#ffffff', map, transparent: false, alphaTest: 0.42, side: THREE.DoubleSide,
  });
  const mat = {
    atlas: cutMat(tex.atlas),
    env: cutMat(tex.env),
    animals: cutMat(tex.animals),
    landmarks: Object.fromEntries(LANDMARK_NAMES.map((n) => [n, cutMat(tex.landmarks[n])])),
    palace: cutMat(tex.palace),
    mermaid: {
      front: cutMat(tex.mermaid.front),
      side: cutMat(tex.mermaid.side),
      back: cutMat(tex.mermaid.back),
    },
    shaft: new THREE.MeshBasicMaterial({
      color: '#ffffff', map: tex.env, transparent: true, opacity: 0.22, alphaTest: 0.05,
      depthWrite: false, side: THREE.DoubleSide,
    }),
    bubble: new THREE.MeshBasicMaterial({
      color: '#ffffff', map: tex.env, transparent: true, opacity: 0.62, alphaTest: 0.08,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  };

  // ---- printed ground + water wash ---------------------------------------------------------------
  // The plane is large enough to cover the camera window. It only re-snaps to PRINT_PERIOD, so
  // its printed pattern stays pinned to the world instead of sliding along with the traveller.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: sandTex, color: '#ffffff' }),
  );
  floor.name = 'sand-floor-endless';
  floor.position.y = FLOOR_Y;
  group.add(floor);
  const wash = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x6fb7c4, transparent: true, opacity: 0.10, depthWrite: false }),
  );
  wash.name = 'water-wash';
  wash.position.y = FLOOR_Y + 0.05;
  wash.renderOrder = 3;
  group.add(wash);

  // ---- deterministic cell content ----------------------------------------------------------------
  const specCache = new Map();
  function chunkLandmark(chx, chz) {
    // Hand-laid opening landmark: cell (2,1) = world (4,2), inside the near-rise ring at the
    // landing spot. It belongs to chunk (0,0) in CELL coordinates (the old version returned world
    // units, which put it in chunk (0,-1) and it never matched any generated cell).
    if (chx === 0 && chz === 0) return { x: 2, z: 1, name: 'coral_cathedral' };
    const lx = chx * CHUNK + 2 + ((rnd(chx, chz, 7) * 4) | 0);
    const lz = chz * CHUNK + 2 + ((rnd(chx, chz, 8) * 4) | 0);
    const name = LANDMARK_NAMES[(rnd(chx, chz, 9) * LANDMARK_NAMES.length) | 0];
    return { x: lx, z: lz, name };
  }
  function propSpec(cx, cz) {
    const k = cx + ',' + cz;
    if (specCache.has(k)) return specCache.get(k);
    let spec = null;
    // Landmarks are hand-placed / one per chunk: they must never be lost to the density hash.
    const lm = chunkLandmark(Math.floor(cx / CHUNK), Math.floor(cz / CHUNK));
    const isLandmark = cx === lm.x && cz === lm.z;
    // Patchy density like the surface book's WFC weights: a low-frequency 4x4-cell field decides
    // whether a neighbourhood is a thicket (dense blockers) or a clearing (sparse / low props).
    // Within a patch, each cell still rolls its own hash, so spacing is irregular rather than a
    // grid — but walkable lanes and clumps emerge instead of a uniform sprinkle.
    const px = Math.floor(cx / 4), pz = Math.floor(cz / 4);
    const patch = rnd(px, pz, 77);          // 0..1 density of this 4x4 patch
    const threshold = 0.62 - patch * 0.40;  // dense patch 0.22 (many props), sparse patch 0.62 (few)
    // a clear lagoon round the return portal and the landing spot (world radius ~2 units)
    if (isLandmark || (!(Math.abs(cx) <= 1 && Math.abs(cz) <= 1) && rnd(cx, cz, 1) >= threshold)) {
      let name, h, uv;
      if (isLandmark) {
        name = lm.name;
        h = 1.7 + rnd(cx, cz, 10) * 0.9;
        uv = { u0: 0, v0: 0, du: 1, dv: 1, aspect: UNDERSEA.landmarkRatios[name] };
      } else {
        // Dense patches favour TALL blockers (they clump into reefs); sparse patches favour LOW
        // die-cut shells/starfish that read as open sand. Both still get a few of the other kind.
        const pool = rnd(cx, cz, 21) < patch ? TALL_PROPS : LOW_PROPS;
        name = pool[(rnd(cx, cz, 2) * pool.length) | 0];
        uv = rectUV(UNDERSEA.atlasJson, name);
        const tall = /seaweed|coral_branch|shipwreck|anchor/.test(name);
        h = tall ? 0.95 + rnd(cx, cz, 11) * 0.75 : 0.5 + rnd(cx, cz, 11) * 0.35;
      }
      if (uv) {
        // cell -> world position, matching the surface book's TILE_SIZE conversion
        const x = cx * TILE + (rnd(cx, cz, 3) - 0.5) * 0.68;
        const z = cz * TILE + (rnd(cx, cz, 4) - 0.5) * 0.68;
        if (Math.hypot(x, z) >= 3.4) {
          const tall = isLandmark || /seaweed|coral_branch|shipwreck|anchor|coral_brain/.test(name);
          spec = {
            name, x, z, h, uv, landmark: isLandmark,
            // The surface book's gold pass re-poses every card to face the lens each frame; a
            // stored random yaw would leave landmarks edge-on. Keep only a small jitter.
            yawJ: isLandmark ? 0 : (rnd(cx, cz, 5) - 0.5) * 0.42,
            lean: (rnd(cx, cz, 6) - 0.5) * 0.08,
            blocker: tall ? { x, z, r: isLandmark ? 0.62 : 0.3 + h * 0.12 } : null,
          };
        }
      }
    }
    if (specCache.size > 8192) specCache.clear();
    specCache.set(k, spec);
    return spec;
  }

  // ---- heading + fold state: the same directional rules as world.js stream() ---------------------
  const dir = { x: 0, z: -1 };
  let prevHero = null;
  function updateHeading(p, dt) {
    if (!prevHero) { prevHero = { x: p.x, z: p.z }; return; }
    const dx = p.x - prevHero.x; const dz = p.z - prevHero.z;
    prevHero.x = p.x; prevHero.z = p.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return;
    const k = dt > 0 ? 1 - Math.exp(-dt / 0.55) : 1;
    dir.x += (dx / l - dir.x) * k; dir.z += (dz / l - dir.z) * k;
    const n = Math.hypot(dir.x, dir.z) || 1;
    dir.x /= n; dir.z /= n;
  }
  function foldState(spec, p) {
    const dx = spec.x - p.x; const dz = spec.z - p.z;
    const dT = Math.hypot(dx, dz);
    const dF = Math.hypot(dx - dir.x * FORWARD_BIAS, dz - dir.z * FORWARD_BIAS);
    const back = -(dx * dir.x + dz * dir.z);
    // Match world.js exactly: the want test uses BACK_FOLD (2.6 tiles), NOT the tighter
    // BACK_RISE. Using the tighter value here made cards fold while still in view ahead of
    // the hero. No minimum-distance guard: the surface book has none, and a tall prop the
    // hero has walked right up to (dT ~ 0.5) must still stand. A card under his feet is
    // harmless — props are die-cut stickers on a flat page, not a tile that would lift him.
    const want = (dF < R_INK || dT < R_NEAR) && back < BACK_FOLD;
    // fold-back mirrors world.js line 1112: behind the heading, OR beyond the fold radius with
    // the forward reveal already out of reach (hysteresis stops edge flicker).
    const foldBack = back >= BACK_FOLD || (dT > R_DROP && dF >= R_INK + FOLD_HYST);
    return { want, foldBack, back, dT, dF };
  }
  /** Ripple delay: near cards rise at once, distant ones stagger outward (world.js line 1075). */
  function rippleFor(cx, cz, dT, instant) {
    if (instant || dT < R_INK - 1.5) return 0; // 1.5 world units = 0.75 tiles, same as world.js
    return dT * RIPPLE_DELAY + (rnd(cx, cz, 911) - 0.5) * 2 * RIPPLE_JITTER;
  }

  // ---- lazy paper cards: flat when far, spring upright when near ----------------------------------
  const cells = new Map(); // cellKey -> { mesh, spec, rise, vel, up, timer }
  function ensureCell(cx, cz, hero) {
    const k = cx + ',' + cz;
    if (cells.has(k)) return cells.get(k);
    const spec = propSpec(cx, cz);
    if (!spec) return null;
    const material = spec.landmark ? mat.landmarks[spec.name] : mat.atlas;
    const m = card(material, spec.uv, spec.h, { x: spec.x, z: spec.z, lean: spec.lean });
    m.name = 'uw-cell:' + cx + ',' + cz;
    const st = foldState(spec, hero);
    const entry = {
      mesh: m, spec, cx, cz, rise: st.want ? 1 : 0, vel: 0, up: !!st.want,
      // null means "not pending yet": the ripple timer is computed when the card first enters
      // the want ring, using the distance AT THAT MOMENT. world.js does the same in its pending
      // branch (line 1075). Computing it at spawn time (with a far distance) made near cards
      // wait far too long before standing — the "wrong rise timing" the screenshots showed.
      timer: null,
    };
    m.rotation.x = -(1 - entry.rise) * (Math.PI / 2);
    group.add(m);
    cells.set(k, entry);
    return entry;
  }
  function dropCell(k, entry) {
    group.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    cells.delete(k);
  }
  function streamCells(p) {
    const hx = Math.round(p.x / TILE); const hz = Math.round(p.z / TILE);
    const reach = Math.ceil(R_FAR / TILE);
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dz * dz > reach * reach) continue;
        ensureCell(hx + dx, hz + dz, p);
      }
    }
    for (const [k, e] of [...cells]) {
      if (Math.hypot(e.spec.x - p.x, e.spec.z - p.z) > R_FAR + 1) dropCell(k, e);
    }
  }

  // Same camera-facing pass as the surface book's gold pass: a paper standee must never be seen
  // edge-on. state.listener.rightX/rightZ is the camera's ground-plane right vector, published by
  // main.js after follow.update(). PlaneGeometry's normal is +Z, so atan2(-rz, rx) faces the lens.
  function syncCardView() {
    const L = state.listener;
    if (!L || !(Math.abs(L.rightX) + Math.abs(L.rightZ) > 0.5)) return;
    const yaw = Math.atan2(-L.rightZ, L.rightX);
    for (const e of cells.values()) e.mesh.rotation.y = yaw + e.spec.yawJ;
  }

  // ---- swimming animals / bubbles / light shafts --------------------------------------------------
  // They live at fixed world offsets from a coarse anchor, so they do not travel with the hero.
  const animalDefs = [
    ['clownfish', 'swim_a', 0.34], ['turtle', 'swim_a', 0.5],
    ['crab', 'stand', 0.3], ['jellyfish', 'float_a', 0.6],
  ];
  const swimmers = [];
  for (let i = 0; i < 8; i++) {
    const [id, pose, h] = animalDefs[i % animalDefs.length];
    const a = UNDERSEA.animalsJson.animals[id];
    const p0 = a && a.poses[pose];
    if (!p0) continue;
    const [x, y, w, ph] = p0.rect || [p0.x, p0.y, p0.w, p0.h];
    const [W, H] = UNDERSEA.animalsJson.size;
    const uv = { u0: x / W, v0: 1 - (y + ph) / H, du: w / W, dv: ph / H, aspect: w / ph };
    const m = card(mat.animals, uv, h, { lean: 0 });
    m.userData.swim = {
      ox: (rng() - 0.5) * 15, oz: (rng() - 0.5) * 15,
      rx: 0.8 + rng() * 2.2, rz: 0.8 + rng() * 2.2,
      sp: 0.18 + rng() * 0.28, ph: rng() * TAU,
      base: 0.35 + rng() * 0.5, floaty: /jellyfish|clownfish|turtle/.test(id),
    };
    group.add(m);
    swimmers.push(m);
  }

  // ---- Dragon Palace + mermaid NPC (2026-12-21) ------------------------------------------------
  // A landmark palace near the lagoon spawn and a mermaid quest-giver that GLIDES on her raised
  // tail (no walking gait): she slides left/right within ~2 body-widths of the palace, with only
  // a faint vertical drift and a gentle tail sway. Reserved for future undersea quests.
  const PALACE_POS = { x: 2.6, z: -2.0 };   // just ahead of the landing, inside the spawn camera view
  const mermaidCards = {};
  function buildPalaceScene() {
    // Palace: one upright die-cut card on the sand, its base at the floor (card() hinges at foot).
    const palaceH = 1.8;   // 60% of the original 3.0 (user 2026-12-21: too large)
    const palace = card(mat.palace, { u0: 0, v0: 0, du: 1, dv: 1, aspect: PALACE_RATIO }, palaceH, {
      x: PALACE_POS.x, z: PALACE_POS.z, yaw: 0, lean: 0,
    });
    palace.name = 'dragon-palace';
    group.add(palace);

    // Mermaid: three whole-body view cards; only one faces the traveller at a time. She never
    // walks — the tail fin stays raised and she translates horizontally through the water.
    const mermaidH = 0.9; // 60% of the original 1.5 (user 2026-12-21: too large)
    // Right in FRONT of the palace door (user 2026-12-21): she only shuttles back and forth
    // on the doorstep so the hero can easily reach her to accept / hand in the pearl quest.
    const cx = PALACE_POS.x, cz = PALACE_POS.z + 0.9;
    const m = card(mat.mermaid.front, { u0: 0, v0: 0, du: 1, dv: 1, aspect: MERMAID_RATIO }, mermaidH, {
      x: cx, z: cz, yaw: 0, lean: 0,
    });
    m.name = 'mermaid-npc';
    m.userData.mermaid = {
      cx, cz,
      range: 0.7,          // small shuttle in front of the palace door, < 2 body-widths
      sp: 0.21, ph: rng() * TAU,   // 50% slower than 0.42 (user 2026-12-21: easier to catch)
      view: 'front',
    };
    group.add(m);
    mermaidCards.mesh = m;
    return m;
  }
  const mermaid = buildPalaceScene();

  const ambience = [];
  const bubbleNames = ['bubble_0', 'bubble_1', 'bubble_2', 'bubble_3'];
  for (let i = 0; i < 12; i++) {
    const uv = rectUV(UNDERSEA.envJson, bubbleNames[i % bubbleNames.length]);
    if (!uv) continue;
    const m = card(mat.bubble, uv, 0.16 + rng() * 0.18, { lean: 0 });
    m.userData.bubble = {
      ox: (rng() - 0.5) * 15, oz: (rng() - 0.5) * 15,
      y: rng() * 2.6, sp: 0.25 + rng() * 0.35, ph: rng() * TAU,
    };
    group.add(m);
    ambience.push(m);
  }
  const shafts = [];
  for (let i = 0; i < 4; i++) {
    const uv = rectUV(UNDERSEA.envJson, 'light_shaft_' + i);
    if (!uv) continue;
    const m = card(mat.shaft, uv, 2.6, { lean: 0 });
    m.position.y = 0.9;
    m.userData.offset = { x: (rng() - 0.5) * 13, z: (rng() - 0.5) * 13 };
    m.renderOrder = 2;
    group.add(m);
    shafts.push(m);
  }

  // ---- collected-pearl state (separate from the main world's scraps) ------------------------------
  const SAVE_KEY = 'popup-atlas:v1:undersea:' + (seed | 0);
  const pearls = [];
  const pearlNames = ['sea_pearl_0', 'sea_pearl_1', 'sea_pearl_2', 'sea_pearl_3'];
  for (let i = 0; i < 12; i++) {
    const uv = rectUV(UNDERSEA.envJson, pearlNames[i % pearlNames.length]);
    if (!uv) continue;
    const ang = (i / 12) * TAU + rng() * 0.3;
    const rad = 4.2 + rng() * 11;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    const m = card(mat.env, uv, 0.3, { x, z, lean: 0 });
    m.userData.bob = rng() * TAU;
    group.add(m);
    pearls.push({ mesh: m, x, z, key: 'uw:' + Math.round(x * 10) + ',' + Math.round(z * 10), gone: false, bob: m.userData.bob });
  }

  // ---- world interface for the traveller ----------------------------------------------------------
  const explored = new Map();
  const collected = new Set();
  function loadSave(data) {
    if (!data) return;
    if (Array.isArray(data.explored)) for (const k of data.explored) explored.set(k, 'underwater');
    if (Array.isArray(data.pearls)) for (const k of data.pearls) collected.add(k);
    for (const p of pearls) if (collected.has(p.key)) { p.gone = true; p.mesh.visible = false; }
  }
  function load() {
    try { const raw = getItem(SAVE_KEY); if (raw) loadSave(JSON.parse(raw)); } catch { /* fresh */ }
  }
  function save() {
    try { setItem(SAVE_KEY, JSON.stringify({ explored: [...explored.keys()], pearls: [...collected] })); } catch { /* storage blocked */ }
  }
  function reset() {
    explored.clear(); collected.clear();
    for (const p of pearls) { p.gone = false; p.mesh.visible = true; }
    save();
  }
  let saveTimer = 0;
  function touch() { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = 0; save(); }, 1200); }

  function clearance(x, z) {
    let c = 8; // there is no boundary any more: only nearby paper props can stop the hero
    const cx = Math.round(x / TILE); const cz = Math.round(z / TILE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ck = (cx + dx) + ',' + (cz + dz);
        const entry = cells.get(ck);
        const spec = propSpec(cx + dx, cz + dz);
        if (!spec || !spec.blocker) continue;
        // Only an UPRIGHT paper card is an obstacle. A far card is a flat print on the page,
        // so it must never become an invisible air wall in the open sea.
        if (!entry || entry.rise < 0.5) continue;
        const d = Math.hypot(spec.blocker.x - x, spec.blocker.z - z) - spec.blocker.r;
        if (d < c) c = d;
      }
    }
    return c;
  }
  const world = {
    isWalkable(x, z) { return clearance(x, z) > 0; },
    clearance,
    heightAt() { return FLOOR_Y; },
    surfaceAt() { return 'sand'; },
    tileAt(cx, cz) {
      return {
        cx, cz, model: 'sand_' + ((rnd(cx, cz, 31) * 4) | 0), biome: 'underwater', rot: 0,
        sockets: { n: 'grass', e: 'grass', s: 'grass', w: 'grass' },
      };
    },
    activeTiles() { return [...cells.keys()]; },
    biomeAt() { return 'underwater'; },
    get seed() { return seed; },
  };

  // ---- per-frame animation -----------------------------------------------------------------------
  let clock = 0;
  let lastHero = { x: 0, z: 2.4 };
  function update(dt, p) {
    clock += dt;
    if (p) {
      lastHero = { x: p.x, z: p.z };
      updateHeading(p, dt);
      // The printed page stays world-locked: snap to its repeat period, never follow x/z directly.
      floor.position.set(
        Math.round(p.x / PRINT_PERIOD) * PRINT_PERIOD, FLOOR_Y,
        Math.round(p.z / PRINT_PERIOD) * PRINT_PERIOD,
      );
      wash.position.set(
        Math.round(p.x / 8) * 8, FLOOR_Y + 0.05, Math.round(p.z / 8) * 8,
      );
      streamCells(p);
      syncCardView();
      // fold the paper: forward-biased rings + heading hysteresis + a small spring overshoot.
      // Three phases mirroring world.js stream(): (1) fold back outside the ring, (2) enter the
      // want ring -> arm the ripple once at the CURRENT distance, (3) a capped number stand per
      // frame when their timer expires. Near cards have timer 0 so they pop up immediately.
      let rising = 0;
      for (const [k, e] of cells) {
        const st = foldState(e.spec, p);
        if (st.foldBack) {
          e.up = false;
          e.timer = null; // disarm: re-entering the ring must re-arm with a fresh ripple
        } else if (st.want) {
          if (e.timer === null) e.timer = rippleFor(e.cx, e.cz, st.dT, false);
          if (dt > 0 && e.timer > 0) e.timer -= dt;
          // Only cards that are STILL FLAT consume the per-frame rise budget. world.js guards this
          // with `if (rec.pending)` and clears pending inside rise(); here the equivalent is `e.up`.
          // Without the !e.up guard, already-upright cards in the want ring keep spending rising++
          // every frame, so once >=MAX_RISE_PER_FRAME of them surround the hero a nearby card that
          // is still flat can never get a slot and stays face-down next to him (the screenshot bug).
          if (!e.up && e.timer <= 0 && rising < MAX_RISE_PER_FRAME) { e.up = true; rising++; }
        } else {
          e.timer = null; // outside the ring entirely: disarm so the next approach re-ripples
        }
        const target = e.up ? 1 : 0;
        if (dt > 0) {
          e.vel += ((target - e.rise) * 130 - e.vel * 17) * dt;
          e.rise += e.vel * dt;
          if (e.rise < -0.06) { e.rise = -0.06; e.vel = 0; }
          if (e.rise > 1.13) { e.rise = 1.13; e.vel = 0; }
        }
        e.mesh.rotation.x = -(1 - e.rise) * (Math.PI / 2);
      }
      // explored cells: a 3x3 brush, so the atlas page grows as the hero walks
      const hx = Math.round(p.x / TILE); const hz = Math.round(p.z / TILE);
      let changed = false;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = (hx + dx) + ',' + (hz + dz);
          if (!explored.has(k)) { explored.set(k, 'underwater'); changed = true; }
        }
      }
      if (changed) touch();
    }
    const ax = Math.round((p ? p.x : lastHero.x) / AMBIENT_ANCHOR) * AMBIENT_ANCHOR;
    const az = Math.round((p ? p.z : lastHero.z) / AMBIENT_ANCHOR) * AMBIENT_ANCHOR;
    for (const m of swimmers) {
      const s = m.userData.swim;
      const a = clock * s.sp + s.ph;
      m.position.set(ax + s.ox + Math.cos(a) * s.rx, FLOOR_Y + s.base + (s.floaty ? Math.sin(a * 1.7) * 0.14 : 0.05 * Math.sin(a)), az + s.oz + Math.sin(a * 0.8) * s.rz);
      m.rotation.y = -a - Math.PI / 2;
      m.rotation.z = Math.sin(a * 2) * 0.08;
    }
    // Mermaid: a raised-tail horizontal glide beside the palace — she translates, never steps.
    // The three view cards swap by travel direction so she always presents front/side/back
    // correctly; motion is a slow sinusoid with a faint vertical drift, no walk bob.
    if (mermaid) {
      const s = mermaid.userData.mermaid;
      const a = clock * s.sp + s.ph;
      const x = s.cx + Math.sin(a) * s.range;
      const dir = Math.cos(a); // travel direction along X; +1 right, -1 left
      mermaid.position.set(x, FLOOR_Y + 0.06 + Math.sin(a * 1.6) * 0.035, s.cz);
      // Gentle body sway only (a tail idiom), not a walking stride.
      mermaid.rotation.z = Math.sin(a * 1.6) * 0.035;
      // Choose the view by travel direction relative to the camera-facing plane.
      const want = dir > 0.25 ? 'side' : (dir < -0.25 ? 'back' : 'front');
      if (want !== s.view) {
        s.view = want;
        mermaid.material = mat.mermaid[want];
      }
    }
    for (const m of ambience) {
      const b = m.userData.bubble;
      b.y += dt * b.sp;
      if (b.y > 2.9) b.y = 0.1;
      m.position.set(ax + b.ox + Math.sin(clock * 1.3 + b.ph) * 0.15, FLOOR_Y + b.y, az + b.oz);
    }
    for (const m of shafts) {
      const o = m.userData.offset;
      m.position.set(ax + o.x, 0.9, az + o.z);
    }
    for (const pe of pearls) {
      if (pe.gone) continue;
      pe.mesh.position.y = FLOOR_Y + 0.32 + Math.sin(clock * 1.5 + pe.bob) * 0.05;
      pe.mesh.rotation.y = Math.sin(clock * 0.7 + pe.bob) * 0.25;
      if (p && Math.hypot(pe.x - p.x, pe.z - p.z) < 0.32) {
        pe.gone = true; pe.mesh.visible = false; collected.add(pe.key); touch();
      }
    }
  }

  function settle() { update(0, lastHero); }
  function stats() {
    let up = 0; let flat = 0;
    for (const e of cells.values()) { if (e.rise > 0.5) up++; else flat++; }
    return {
      explored: explored.size, pearls: collected.size, pearlTotal: pearls.length,
      cells: cells.size, up, flat, landmarks: landmarks().length, swimmers: swimmers.length,
    };
  }
  /** Explored cells for the atlas page: [[cx, cz], ...]. */
  function exploredCells() {
    const out = [];
    for (const k of explored.keys()) { const i = k.indexOf(','); out.push([+k.slice(0, i), +k.slice(i + 1)]); }
    return out;
  }
  /** Collectible positions for the atlas page. Only pearls in already-explored cells are shown —
   *  the map must not reveal collectibles hidden in unexplored paper (same rule as the surface
   *  book, where scrap pins only appear once their tile has been inked in). */
  function pearlMarks() {
    const out = [];
    for (const p of pearls) {
      const k = Math.round(p.x / TILE) + ',' + Math.round(p.z / TILE);
      if (!explored.has(k)) continue;
      out.push({ x: p.x, z: p.z, gone: p.gone, key: p.key });
    }
    return out;
  }
  /** One paper landmark per explored 8x8 chunk: map thumbnails + labels (WORLD coordinates).
   *  A landmark is only mapped once the hero has actually explored the CELL it stands on —
   *  otherwise touching one corner of a chunk revealed a standee far out in unexplored paper
   *  (the stray icons that leaked onto the map in the screenshot). */
  function landmarks() {
    const seen = new Set(); const out = [];
    for (const k of explored.keys()) {
      const i = k.indexOf(','); const cx = +k.slice(0, i); const cz = +k.slice(i + 1);
      const chx = Math.floor(cx / CHUNK); const chz = Math.floor(cz / CHUNK);
      const ck = chx + ',' + chz;
      if (seen.has(ck)) continue;
      const lm = chunkLandmark(chx, chz);
      // The landmark's own cell must be explored; mark the chunk seen only when it is, so a
      // later explored cell in the same chunk can still reveal it.
      if (!explored.has(lm.x + ',' + lm.z)) continue;
      seen.add(ck);
      if (Math.hypot(lm.x * TILE, lm.z * TILE) < 3.4) continue;
      out.push({ x: lm.x * TILE, z: lm.z * TILE, name: lm.name, label: LANDMARK_LABELS[lm.name] });
      if (out.length > 200) break;
    }
    return out;
  }
  /** A loaded <img> + source rect for the atlas page's thumbnail bake. */
  function iconImage(name) {
    if (UNDERSEA.landmarks[name]) {
      const img = tex.landmarks[name].image || null;
      return { img, rect: [0, 0, img ? img.width : 512, img ? img.height : 512] };
    }
    const sheets = [[tex.atlas, UNDERSEA.atlasJson], [tex.env, UNDERSEA.envJson], [tex.animals, UNDERSEA.animalsJson]];
    for (const [t, json] of sheets) {
      const e = json.sprites && (json.sprites[name] || (json.animals && json.animals[name]));
      if (!e) continue;
      const r = e.rect || [e.x, e.y, e.w, e.h];
      return { img: t.image || null, rect: r };
    }
    return null;
  }
  /** Sprite names used to print the underwater map's own tile thumbnails. */
  function thumbSources() {
    return [
      'sand_floor_0', 'sand_floor_1', 'sand_floor_2', 'sand_floor_3',
      'coral_brain_0', 'coral_branch_0', 'seaweed_0', 'shell_0', 'starfish_0', 'kelp_grove',
    ];
  }
  /** QA hook: prove the page is world-locked and cards fold with distance / heading. */
  function debugFold() {
    const cards = [...cells.values()].map((e) => ({
      x: +e.spec.x.toFixed(1), z: +e.spec.z.toFixed(1),
      rotX: +e.mesh.rotation.x.toFixed(2), rise: +e.rise.toFixed(2), up: e.up,
      order: e.mesh.rotation.order,
      landmark: e.spec.landmark, name: e.spec.name,
    }));
    return {
      floor: [Math.round(floor.position.x), Math.round(floor.position.z)],
      dir: [+dir.x.toFixed(2), +dir.z.toFixed(2)],
      swimmers: swimmers.slice(0, 2).map((m) => [+m.position.x.toFixed(2), +m.position.z.toFixed(2)]),
      cards,
    };
  }
  /** QA hook: the nearest card to (x,z) — used to prove a prop the hero walks up to still rises. */
  function debugCardAt(x, z) {
    let best = null, bd = Infinity;
    for (const e of cells.values()) {
      const d = Math.hypot(e.spec.x - x, e.spec.z - z);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return null;
    return {
      x: +best.spec.x.toFixed(2), z: +best.spec.z.toFixed(2), dist: +bd.toFixed(2),
      rotX: +best.mesh.rotation.x.toFixed(2), rise: +best.rise.toFixed(2), up: best.up,
      order: best.mesh.rotation.order, name: best.spec.name, landmark: best.spec.landmark,
    };
  }

  /** QA hook: palace + mermaid placement and the mermaid's glide range (user 2026-12-21). */
  function debugSeaquest() {
    const s = mermaid ? mermaid.userData.mermaid : null;
    return {
      palace: { x: PALACE_POS.x, z: PALACE_POS.z },
      mermaid: s ? {
        cx: s.cx, cz: s.cz, range: s.range,
        x: +mermaid.position.x.toFixed(3), y: +mermaid.position.y.toFixed(3), z: +mermaid.position.z.toFixed(3),
        view: s.view,
      } : null,
      hasPalaceCard: group.children.some((c) => c.name === 'dragon-palace'),
      hasMermaidCard: group.children.some((c) => c.name === 'mermaid-npc'),
    };
  }

  /** QA hook: all pearl positions (including unexplored), for driving the pearl quest in tests. */
  function debugPearls() { return pearls.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), gone: p.gone })); }

  return {
    root: group, group, world, update, settle, stats, load, save, reset, exploredCells, pearlMarks,
    landmarks, iconImage, thumbSources, debugFold, debugCardAt, debugSeaquest, debugPearls,
    spawn: { x: 0, z: 2.4 },       // land just in front of the return portal
    portal: { x: 0, z: 0 },        // return portal at the origin
    R: R_FAR, TILE, CHUNK,
    dispose() {
      if (scene) scene.remove(group);
      for (const [, e] of cells) e.mesh.geometry.dispose();
      cells.clear();
      tex.atlas.dispose(); tex.env.dispose(); tex.animals.dispose(); sandTex.dispose();
      for (const n of LANDMARK_NAMES) tex.landmarks[n].dispose();
      tex.palace.dispose();
      for (const k of Object.keys(tex.mermaid)) tex.mermaid[k].dispose();
    },
  };
}
