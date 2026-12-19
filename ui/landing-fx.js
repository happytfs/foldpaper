// Landing FX (user 2026-12-19): the login page borrows the game's own cut-paper assets —
// fox / cats / dog ambling along the bottom strip (sprites from textures/art/animals.png),
// pale doves crossing the sky in little flocks (the game's own creased-paper bird),
// leaves drifting down both sides. Warm-paper palette to match the in-game look; all motion
// is gentle (中式美感: 留白、舒缓、点缀).
// Self-contained: it starts itself when #landing-fx exists and stops when the landing is removed.
const SPECIES = ['fox', 'cat_ginger', 'cat_calico', 'dog'];
const SHEET = './textures/art/animals.png';
const ATLAS = './textures/art/animals.json';
// Sky birds: the game's own dove — a top-down cut-paper silhouette (life/life.js CELLS.bird)
// in pale cream/grey (#f6f1e6 / #e9e2d4), wings folded on a centre crease. Drawn procedurally,
// so no big atlas download (which failed to decode on some phones). Nose points toward -y.
const DOVE = [0, -0.78, 0.16, -0.42, 0.62, -0.5, 1.12, -0.08, 0.6, -0.08, 0.2, 0.12, 0.12, 0.5, 0.3, 0.86, 0, 0.72, -0.3, 0.86, -0.12, 0.5, -0.2, 0.12, -0.6, -0.08, -1.12, -0.08, -0.62, -0.5, -0.16, -0.42];
const TAU = Math.PI * 2;

function startLandingFx() {
  const canvas = document.getElementById('landing-fx');
  if (!canvas) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches; // phones / tablets

  const ctx = canvas.getContext('2d');
  let W = 0; let H = 0;
  // Draw in the canvas's own CSS-pixel space instead of innerWidth/innerHeight.
  // On mobile the two diverge (address bar / dynamic viewport), which used to
  // push the bottom animals up into the panel text and put the sky birds off-canvas.
  let cw = 0; let ch = 0;
  function resize() {
    cw = canvas.clientWidth || innerWidth;
    ch = canvas.clientHeight || innerHeight;
    W = canvas.width = cw * (devicePixelRatio || 1);
    H = canvas.height = ch * (devicePixelRatio || 1);
  }
  resize();
  window.addEventListener('resize', resize);

  // ---- ground animal sprites ----------------------------------------------------------------------
  const img = new Image();
  let atlas = null;
  // NOTE: never assign `atlas` from onload — the fetch below owns it. A previous
  // version reset it to {} here and, depending on load order, blanked every sprite.
  // drawFrame already gates on img.complete / naturalWidth.
  img.src = SHEET;
  fetch(ATLAS).then((r) => r.json()).then((j) => { atlas = j; }).catch(() => { /* fx stay quiet without the sheet */ });

  // ---- walkers: fox + cats + dog amble along the very bottom strip ---------------------------------
  // drawFrame anchors a sprite at its FEET (bottom edge), so grounding them a
  // couple of px above the canvas bottom keeps the whole body below the centre
  // panel's text/buttons in both portrait and landscape. Smaller sprites on touch
  // screens so they still fit under the panel on short landscape viewports.
  const groundY = () => ch - 2;
  const walkers = SPECIES.map((id, i) => ({
    id, i,
    x: (0.12 + 0.2 * i) * cw,                    // css px along the bottom
    dir: i % 2 ? -1 : 1,
    speed: 14 + (i * 5),
    wait: 1.2 + i * 0.9,                         // pause seconds before the first stroll
    frame: 0, ft: 0,
    h: (coarse ? 28 : 40) + (i % 2) * (coarse ? 5 : 8), // draw height (css px)
  }));

  // ---- bird flocks crossing the sky ---------------------------------------------------------------
  // Each spawn is a little V of 3-5 birds flapping in sync-ish, like the game's flocks.
  // Keep them ABOVE the centre panel: measure the panel's real top edge (portrait / landscape
  // differ) and clamp every bird below that ceiling, so the panel never hides part of a flock.
  function skyCeiling() {
    const panel = document.querySelector('#landing .panel');
    const top = panel ? panel.getBoundingClientRect().top : ch * 0.32;
    return Math.max(30, top - 16);
  }
  let flocks = []; let birdClock = 1.2;
  function spawnFlock() {
    const fromLeft = Math.random() < 0.5;
    const dir = fromLeft ? 1 : -1;
    const speed = 55 + Math.random() * 35;
    const count = 3 + Math.floor(Math.random() * 3); // 3-5 companions
    const ceiling = skyCeiling();
    // fly in the upper sky, never lower than the panel's top edge
    const baseY = Math.min(ch * (0.07 + Math.random() * 0.12), ceiling - 34);
    const flock = [];
    for (let i = 0; i < count; i++) {
      const h = (coarse ? 32 : 26) + Math.random() * 8; // bigger on phones for readability
      flock.push({
        x: fromLeft ? -60 - i * 42 : cw + 60 + i * 42, // staggered into a V / diagonal
        y: Math.min(baseY + (i % 2 ? 1 : -1) * (4 + Math.random() * 6) + i * 2, ceiling - h / 2 - 4),
        vx: dir * speed,
        ph: Math.random() * Math.PI * 2,
        h,
      });
    }
    flocks.push(flock);
  }

  // ---- leaves drifting down both sides -----------------------------------------------------------
  let leaves = []; let leafClock = 1.2;
  const LEAF_COLORS = [['#a8c08a', '#6d8f5a'], ['#d8a24a', '#b87a2e'], ['#c96a3a', '#a34e28']];
  function spawnLeaf() {
    const side = Math.random() < 0.5 ? 0 : 1;
    const c = LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)];
    leaves.push({
      x: cw * (side ? 0.62 + Math.random() * 0.32 : 0.06 + Math.random() * 0.32),
      y: -14,
      vy: 26 + Math.random() * 22,
      sw: 34 + Math.random() * 26,               // sway amplitude
      sp: 1 + Math.random() * 1.2,               // sway speed
      ph: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 1.6,
      len: 9 + Math.random() * 5,
      fill: c[0], vein: c[1],
    });
  }

  function drawLeaf(l, t) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.rot + Math.sin(t * l.sp + l.ph) * 0.6);
    ctx.fillStyle = l.fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, l.len, l.len * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = l.vein; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-l.len, 0); ctx.lineTo(l.len, 0); ctx.stroke();
    ctx.restore();
  }

  function poseOf(species, pose) {
    const a = atlas && atlas.animals && atlas.animals[species];
    if (!a) return null;
    return a.poses[pose] || a.poses.stand || a.poses.walk_a || null;
  }

  function drawFrame(species, pose, x, y, h, flip) {
    if (!atlas || !img.complete || !img.naturalWidth) return;
    const fr = poseOf(species, pose);
    if (!fr) return;
    const w = h * (fr.w / fr.h);
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h, -w / 2, -h, w, h);
    ctx.restore();
  }

  // Dove: the game's creased top-down bird. In the polygon the NOSE points -y (body
  // runs -0.78..0.86) and the WINGS span x (-1.12..1.12). Flapping = folding the
  // wings about the body crease, seen from above that SHORTENS the x (wingspan)
  // projection — so fold must squash x, not y. (Earlier we squashed y = body length,
  // so the bird only stretched and the flap was invisible on phones.)
  function drawDove(b, t) {
    // Always flap (phones with "reduce motion" still get a gentle, slower beat).
    const beat = Math.sin(t * (reduce ? 3.2 : 6.5) + b.ph); // -1..1 flap phase
    const fold = 0.30 + 0.70 * Math.abs(beat);          // wingspan projection 0.30..1
    const scale = b.h / 1.6;                            // DOVE spans ~1.6 units nose-to-tail
    ctx.save();
    ctx.translate(b.x, b.y);
    // point the nose along travel (flight is horizontal); -y nose -> travel direction
    ctx.rotate(b.vx < 0 ? -Math.PI / 2 : Math.PI / 2);
    ctx.scale(scale * fold, scale); // squash WINGSPAN (x), keep body length (y)
    ctx.beginPath();
    for (let i = 0; i < DOVE.length; i += 2) {
      if (i === 0) ctx.moveTo(DOVE[i], DOVE[i + 1]);
      else ctx.lineTo(DOVE[i], DOVE[i + 1]);
    }
    ctx.closePath();
    ctx.fillStyle = beat < 0 ? '#e9e2d4' : '#f6f1e6'; // grey down-stroke / cream up-stroke
    ctx.strokeStyle = 'rgba(120, 104, 78, 0.45)';
    ctx.lineWidth = 0.045;
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.stroke();
    // faint centre crease = body
    ctx.beginPath();
    ctx.moveTo(0, -0.6); ctx.lineTo(0, 0.6);
    ctx.strokeStyle = 'rgba(120, 104, 78, 0.28)';
    ctx.lineWidth = 0.03;
    ctx.stroke();
    ctx.restore();
  }

  // Walk-frame pairs mirror the game's own config (core/config/animals.js).
  // Fox has no walk_a/walk_b — its paper walk is stand↔walk, like sheep / camel.
  // Without this it drew 'stand' every frame and merely slid along the ground.
  const WALK_PAIRS = {
    fox: ['stand', 'walk'],
    dog: ['walk_a', 'walk_b'],
    cat_ginger: ['walk_a', 'walk_b'],
    cat_calico: ['walk_a', 'walk_b'],
  };
  function walkPose(species, frame) {
    const a = atlas && atlas.animals && atlas.animals[species];
    if (!a) return 'stand';
    const pair = WALK_PAIRS[species] || (a.poses.walk_a && a.poses.walk_b ? ['walk_a', 'walk_b'] : ['stand', a.poses.walk ? 'walk' : 'stand']);
    return a.poses[pair[frame & 1]] ? pair[frame & 1] : 'stand';
  }

  let last = performance.now();
  function tick(now) {
    if (!canvas.isConnected) return; // landing removed — the loop retires
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    ctx.clearRect(0, 0, W, H);
    const dpr = devicePixelRatio || 1;
    ctx.scale(dpr, dpr);

    if (!reduce) {
      // leaves: one every 2.5-5 s from either side, swaying down
      leafClock -= dt;
      if (leafClock <= 0) { spawnLeaf(); leafClock = 2.5 + Math.random() * 2.5; }
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i];
        l.y += l.vy * dt;
        l.x += Math.sin(t * l.sp + l.ph) * 22 * dt;
        l.rot += l.vr * dt;
        drawLeaf(l, t);
        if (l.y > ch * 0.9) leaves.splice(i, 1);
      }

    }

    // Bird flocks live OUTSIDE the reduce gate: on phones with "reduce motion" on,
    // the leaves stop but the birds still cross (they're gentle, and the user reported
    // them invisible on mobile). In reduce mode they glide without the flap/bob.
    birdClock -= dt;
    if (birdClock <= 0) { spawnFlock(); birdClock = 5 + Math.random() * 4; }
    const ceiling = skyCeiling();
    for (let fi = flocks.length - 1; fi >= 0; fi--) {
      const flock = flocks[fi];
      let allOut = true;
      for (const b of flock) {
        b.x += b.vx * (reduce ? 0.45 : 1) * dt;
        if (!reduce) {
          b.y += Math.sin(t * 2.2 + b.ph) * 10 * dt;
          // clamp against the panel top so the bob can't dip a bird behind it
          if (b.y > ceiling - b.h / 2 - 4) b.y = ceiling - b.h / 2 - 4;
        }
        drawDove(b, t);
        if (b.x > -80 && b.x < cw + 80) allOut = false;
      }
      if (allOut) flocks.splice(fi, 1);
    }

    // walkers: amble along the bottom strip (pause / stroll / turn around)
    for (const w of walkers) {
      if (w.wait > 0) {
        w.wait -= dt;
        drawFrame(w.id, 'stand', w.x, groundY(), w.h, w.dir < 0);
        continue;
      }
      w.x += w.dir * w.speed * dt;
      if (w.x < cw * 0.06) { w.dir = 1; }
      if (w.x > cw * 0.94) { w.dir = -1; }
      if (Math.random() < dt * 0.12) { w.wait = 1.5 + Math.random() * 2; w.dir = Math.random() < 0.5 ? -1 : w.dir; }
      w.ft += dt;
      if (w.ft > 0.22) { w.ft = 0; w.frame ^= 1; }
      drawFrame(w.id, walkPose(w.id, w.frame), w.x, groundY(), w.h, w.dir < 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startLandingFx);
else startLandingFx();
