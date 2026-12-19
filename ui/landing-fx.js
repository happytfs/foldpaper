// Landing FX (user 2026-12-19): the login page borrows the game's own cut-paper assets —
// fox / cats / dog ambling along the bottom strip (sprites from textures/art/animals.png),
// songbirds crossing the sky every few seconds, leaves drifting down both sides. Warm-paper
// palette to match the in-game look; all motion is gentle (中式美感: 留白、舒缓、点缀).
// Self-contained: it starts itself when #landing-fx exists and stops when the landing is removed.
const SPECIES = ['fox', 'cat_ginger', 'cat_calico', 'dog'];
const BIRD = 'songbird';
const SHEET = './textures/art/animals.png';
const ATLAS = './textures/art/animals.json';

function startLandingFx() {
  const canvas = document.getElementById('landing-fx');
  if (!canvas) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ctx = canvas.getContext('2d');
  let W = 0; let H = 0;
  function resize() {
    W = canvas.width = canvas.clientWidth * (devicePixelRatio || 1);
    H = canvas.height = canvas.clientHeight * (devicePixelRatio || 1);
  }
  resize();
  window.addEventListener('resize', resize);

  const img = new Image();
  let atlas = null;
  img.onload = () => { atlas = {}; };
  img.src = SHEET;
  fetch(ATLAS).then((r) => r.json()).then((j) => { atlas = j; }).catch(() => { /* fx stay quiet without the sheet */ });

  // ---- walkers: fox + cats + dog amble along the bottom strip ------------------------------------
  const walkers = SPECIES.map((id, i) => ({
    id, i,
    x: (0.12 + 0.2 * i) * innerWidth,            // css px along the bottom
    dir: i % 2 ? -1 : 1,
    speed: 14 + (i * 5),
    wait: 1.2 + i * 0.9,                          // pause seconds before the first stroll
    frame: 0, ft: 0,
    h: 40 + (i % 2) * 8,                          // draw height (css px)
  }));

  // ---- birds crossing the sky --------------------------------------------------------------------
  let birds = []; let birdClock = 2.5;
  function spawnBird() {
    const fromLeft = Math.random() < 0.5;
    birds.push({
      x: fromLeft ? -40 : innerWidth + 40,
      y: innerHeight * (0.08 + Math.random() * 0.18),
      vx: (fromLeft ? 1 : -1) * (55 + Math.random() * 40),
      ph: Math.random() * Math.PI * 2,
      h: 26 + Math.random() * 10,
    });
  }

  // ---- leaves drifting down both sides -----------------------------------------------------------
  let leaves = []; let leafClock = 1.2;
  const LEAF_COLORS = [['#a8c08a', '#6d8f5a'], ['#d8a24a', '#b87a2e'], ['#c96a3a', '#a34e28']];
  function spawnLeaf() {
    const side = Math.random() < 0.5 ? 0 : 1;
    const c = LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)];
    leaves.push({
      x: innerWidth * (side ? 0.62 + Math.random() * 0.32 : 0.06 + Math.random() * 0.32),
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

  function walkPose(species, frame) {
    const a = atlas && atlas.animals && atlas.animals[species];
    if (!a) return 'stand';
    if (frame) return a.poses.walk_b ? 'walk_b' : (a.poses.walk_a ? 'walk_a' : 'stand');
    return a.poses.walk_a ? 'walk_a' : 'stand';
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
        if (l.y > innerHeight * 0.9) leaves.splice(i, 1);
      }

      // birds: 1-2 crossing the sky every 5-9 s
      birdClock -= dt;
      if (birdClock <= 0) { spawnBird(); birdClock = 5 + Math.random() * 4; }
      for (let i = birds.length - 1; i >= 0; i--) {
        const b = birds[i];
        b.x += b.vx * dt;
        b.y += Math.sin(t * 2.2 + b.ph) * 12 * dt;
        drawFrame(BIRD, 'fly_a', b.x, b.y, b.h, b.vx < 0);
        if (b.x < -60 || b.x > innerWidth + 60) birds.splice(i, 1);
      }
    }

    // walkers: amble along the bottom strip (pause / stroll / turn around)
    for (const w of walkers) {
      if (w.wait > 0) {
        w.wait -= dt;
        drawFrame(w.id, 'stand', w.x, innerHeight * 0.86, w.h, w.dir < 0);
        continue;
      }
      w.x += w.dir * w.speed * dt;
      if (w.x < innerWidth * 0.06) { w.dir = 1; }
      if (w.x > innerWidth * 0.94) { w.dir = -1; }
      if (Math.random() < dt * 0.12) { w.wait = 1.5 + Math.random() * 2; w.dir = Math.random() < 0.5 ? -1 : w.dir; }
      w.ft += dt;
      if (w.ft > 0.22) { w.ft = 0; w.frame ^= 1; }
      drawFrame(w.id, walkPose(w.id, w.frame), w.x, innerHeight * 0.86, w.h, w.dir < 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startLandingFx);
else startLandingFx();
