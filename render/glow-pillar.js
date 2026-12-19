// Shared soft light pillar (batch 3): a vertical canvas-gradient shaft marking something
// important from afar — prologue crystals AND the quest house villager both use it.
// The gradient (warm core, soft edges, fading to nothing at both ends) replaced the old
// flat rectangle that read as a hard white bar over the cream page.
import * as THREE from 'three';

function pillarTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(64, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 127;                                        // 0 = bottom, 1 = top
    const vert = Math.pow(Math.max(0, 1 - Math.abs(v - 0.32) / 0.72), 1.5); // peak under the middle
    for (let x = 0; x < 64; x++) {
      const u = (x / 63) * 2 - 1;
      const horiz = Math.max(0, 1 - u * u);                   // soft side falloff (no hard edge)
      const a = Math.max(0, Math.min(1, vert * horiz * 0.72));
      const i = (y * 64 + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 214; img.data[i + 2] = 138;  // warm gold
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedTex = null;

export function makeGlowPillar(w = 0.34, h = 2.3) {
  if (!sharedTex) sharedTex = pillarTexture();
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: sharedTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  m.position.y = h / 2;
  return m;
}
