// Gzowo Land: procedural furniture (modern sofa, block table, arc lamp, rugs, trees) with named, recolorable parts
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceMaterial } from './materials.js';

function seeded(s) {
  let a = s >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function meterUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i), p.getZ(i));
    else if (ax >= az) uv.setXY(i, p.getZ(i), p.getY(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  uv.needsUpdate = true;
  return geo;
}

function part(name, spec) {
  const base = surfaceMaterial(spec);
  const m = base.clone();
  m.name = name;
  m.userData = { defaults: { c: spec.c || '#ffffff', m: spec.m || null }, meterUV: true };
  return m;
}

function plain(name, c, rough = 0.6, metal = 0) {
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
  m.name = name;
  m.userData = { defaults: { c } };
  return m;
}

function rbox(w, h, d, r, mat, x, y, z, uvm = true) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  if (uvm) meterUV(g);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function sofaModern(o) {
  const g = new THREE.Group();
  const W = o.w || 2.2, D = 0.95;
  const fab = part('Fabric', { m: 'boucle', c: o.c || '#efe7da' });
  const wood = part('Legs', { m: 'walnut', c: '#8a5c3c' });
  const pil = part('Pillow', { m: 'velvet', c: '#c8902c' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.018, 0.09, 12), wood);
    leg.position.set(sx * (W / 2 - 0.12), 0.045, sz * (D / 2 - 0.12));
    leg.castShadow = true;
    g.add(leg);
  }
  g.add(rbox(W - 0.04, 0.2, D - 0.04, 0.05, fab, 0, 0.18, 0));
  for (const sx of [-1, 1]) g.add(rbox(0.22, 0.6, D, 0.09, fab, sx * (W / 2 - 0.11), 0.39, 0));
  const inner = W - 0.44, n = inner > 1.7 ? 3 : 2, cw = inner / n;
  g.add(rbox(inner, 0.46, 0.16, 0.06, fab, 0, 0.5, -D / 2 + 0.08));
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    g.add(rbox(cw - 0.012, 0.17, D - 0.2, 0.07, fab, x, 0.36, 0.08));
    const back = rbox(cw - 0.02, 0.42, 0.22, 0.1, fab, x, 0.62, -D / 2 + 0.26);
    back.rotation.x = -0.13;
    g.add(back);
  }
  const p = rbox(0.46, 0.44, 0.14, 0.07, pil, -inner / 2 + 0.3, 0.66, -D / 2 + 0.44);
  p.rotation.set(-0.32, 0.18, 0.12);
  g.add(p);
  return g;
}

function blockTable(o) {
  const g = new THREE.Group();
  const w = o.w || 1.15, d = o.d || 0.68, h = 0.4;
  const wood = part('Wood', { m: 'walnut', c: '#a8754f' });
  g.add(rbox(w, 0.075, d, 0.012, wood, 0, h - 0.0375, 0));
  for (const sx of [-1, 1]) g.add(rbox(0.13, h - 0.075, d - 0.14, 0.01, wood, sx * (w / 2 - 0.2), (h - 0.075) / 2, 0));
  g.add(rbox(w - 0.5, 0.05, d - 0.2, 0.008, wood, 0, 0.1, 0));
  return g;
}

function arcLamp() {
  const g = new THREE.Group();
  const metal = plain('Metal', '#c9c6c0', 0.28, 1);
  const shadeIn = plain('Shade inside', '#fff1d6', 0.6);
  shadeIn.emissive = new THREE.Color('#ffd9a0');
  shadeIn.emissiveIntensity = 1.6;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.035, 40), metal);
  base.position.y = 0.0175;
  const pts = [[0, 0.03, 0], [0, 0.9, 0], [0, 1.55, 0.02], [0, 1.82, 0.16], [0, 1.86, 0.36], [0, 1.78, 0.54]].map(v => new THREE.Vector3(...v));
  const pole = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.012, 10), metal);
  const shade = new THREE.Group();
  shade.position.set(0, 1.74, 0.6);
  shade.rotation.x = 0.18;
  const outer = new THREE.Mesh(new THREE.SphereGeometry(0.17, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), metal);
  outer.position.y = -0.1;
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.165, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), shadeIn);
  inner.material.side = THREE.BackSide;
  inner.position.y = -0.1;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 10), shadeIn);
  bulb.position.y = -0.06;
  bulb.name = 'Bulb';
  shade.add(outer, inner, bulb);
  for (const m of [base, pole, outer]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(base, pole, shade);
  const box = new THREE.Box3().setFromObject(g);
  const cz = (box.min.z + box.max.z) / 2;
  for (const c of g.children) c.position.z -= cz;
  return g;
}

const rugTex = new Map();
function rugCanvas(kind, wPx, hPx, draw) {
  if (rugTex.has(kind)) return rugTex.get(kind);
  const c = document.createElement('canvas');
  c.width = wPx; c.height = hPx;
  draw(c.getContext('2d'), wPx, hPx, seeded(kind.length * 7919 + wPx));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  rugTex.set(kind, t);
  return t;
}

function braid(g, x, y, len, ang, rnd, base) {
  const l = base + (rnd() - 0.5) * 26;
  g.strokeStyle = `rgb(${l + 34},${l + 14},${l - 22})`;
  g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  g.stroke();
}

const RUGS = {
  jute: (g, w, h, rnd) => {
    g.fillStyle = '#9c8058'; g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let y = 4, row = 0; y < h; y += 7, row++) for (let x = 0; x < w; x += 5) braid(g, x, y, 6, row % 2 ? 0.75 : -0.75, rnd, 160);
    g.strokeStyle = 'rgba(70,50,30,0.35)'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
  },
  round: (g, w, h, rnd) => {
    g.fillStyle = '#9c8058'; g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    const cx = w / 2, cy = h / 2;
    for (let r = 4, ring = 0; r < w / 2; r += 7, ring++) {
      const n = Math.floor(2 * Math.PI * r / 5);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; braid(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 6, a + (ring % 2 ? 0.8 : -0.8) + Math.PI / 2, rnd, 160); }
    }
  },
  wool: (g, w, h, rnd) => {
    g.fillStyle = '#e9e1d3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 205 + rnd() * 40; g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.5)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.strokeStyle = '#6f5a43'; g.lineWidth = 7; g.strokeRect(46, 46, w - 92, h - 92);
    g.lineWidth = 2.5; g.strokeRect(62, 62, w - 124, h - 124);
  },
  kilim: (g, w, h, rnd) => {
    const cols = ['#e7dccb', '#b2563a', '#2f3e5c', '#d8a648', '#e7dccb'];
    g.fillStyle = '#e7dccb'; g.fillRect(0, 0, w, h);
    let y = 0, i = 0;
    while (y < h) {
      const bh = 18 + Math.floor(rnd() * 3) * 16;
      g.fillStyle = cols[i % cols.length];
      if (i % 2) g.fillRect(0, y, w, bh);
      else for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, y + bh); g.lineTo(x + 16, y); g.lineTo(x + 32, y + bh); g.fillStyle = cols[(i + 1) % cols.length]; g.fill(); }
      y += bh; i++;
    }
    for (let k = 0; k < 12000; k++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.08})`; g.fillRect(rnd() * w, rnd() * h, 2, 1); }
  },
};

function rug(o) {
  const kind = o.kind || 'jute';
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  mat.name = 'Rug';
  mat.userData = { defaults: { c: '#ffffff' } };
  let mesh;
  if (kind === 'round') {
    mat.map = rugCanvas('round', 1024, 1024, RUGS.round);
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(o.w / 2, o.w / 2, 0.014, 72), mat);
  } else {
    const px = 1024, py = Math.round(1024 * o.d / o.w);
    mat.map = rugCanvas(kind + py, px, py, RUGS[kind]);
    mesh = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.014, o.d, 2, 0.006), mat);
  }
  mesh.position.y = 0.007;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

let leafTex = null;
function leaves() {
  if (leafTex) return leafTex;
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = seeded(4242);
  const greens = ['#4f6b33', '#5d7a3a', '#6d8a42', '#7f9a4c', '#46602e', '#8aa457'];
  g.lineCap = 'round';
  g.strokeStyle = '#4a3a2a';
  for (let b = 0; b < 5; b++) { g.lineWidth = 3 + rnd() * 3; g.beginPath(); g.moveTo(S / 2, S); g.quadraticCurveTo(S * rnd(), S * 0.6 * rnd() + S * 0.2, S * rnd(), S * 0.2 * rnd()); g.stroke(); }
  for (let k = 0; k < 2600; k++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.7) * S * 0.47;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * 0.92;
    g.fillStyle = greens[Math.floor(rnd() * greens.length)];
    g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 6 + rnd() * 6, 2.6 + rnd() * 2.6, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  leafTex = new THREE.CanvasTexture(c);
  leafTex.colorSpace = THREE.SRGBColorSpace;
  leafTex.anisotropy = 4;
  return leafTex;
}

function tree(o) {
  const g = new THREE.Group();
  const H = o.h || 5.2, rnd = seeded(o.seed || 11);
  const bark = plain('Bark', '#5b4838', 0.95);
  const leaf = new THREE.MeshStandardMaterial({ color: '#ffffff', map: leaves(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  leaf.name = 'Leaves';
  leaf.userData = { defaults: { c: '#ffffff' } };
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, H * 0.62, 10), bark);
  trunk.position.y = H * 0.31;
  trunk.castShadow = true;
  g.add(trunk);
  const crown = new THREE.Vector3(0, H * 0.66, 0);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + rnd(), len = 1.2 + rnd() * 0.8;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, len, 6), bark);
    br.position.set(Math.cos(a) * len * 0.3, H * 0.5 + rnd() * H * 0.15 + len * 0.35, Math.sin(a) * len * 0.3);
    br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
    br.castShadow = true;
    g.add(br);
  }
  const R = H * 0.3;
  for (let i = 0; i < 22; i++) {
    const s = 1.7 + rnd() * 1.3;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), leaf);
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rr = R * Math.cbrt(rnd()) * 0.85;
    p.position.set(crown.x + Math.sqrt(1 - u * u) * Math.cos(th) * rr, crown.y + u * rr * 0.75, crown.z + Math.sqrt(1 - u * u) * Math.sin(th) * rr);
    p.rotation.set((rnd() - 0.5) * 1.2, rnd() * Math.PI, (rnd() - 0.5) * 1.2);
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);
  }
  return merged(g);
}

function merged(group) {
  const byMat = new Map();
  group.updateMatrixWorld(true);
  group.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
    for (const g of geos) g.dispose();
  }
  return out;
}

function hedge(o) {
  const g = new THREE.Group();
  const W = o.w || 3, H = o.h || 1.7, D = o.d || 0.9, rnd = seeded(o.seed || 5);
  const t = leaves().clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const body = new THREE.MeshStandardMaterial({ color: '#c9d6b6', map: t, roughness: 0.9 });
  body.name = 'Leaves';
  body.userData = { defaults: { c: '#c9d6b6' } };
  const geo = meterUV(new RoundedBoxGeometry(W, H, D, 4, 0.22));
  geo.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 0.7; });
  const core = new THREE.Mesh(geo, body);
  core.position.y = H / 2;
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);
  const fuzz = new THREE.MeshStandardMaterial({ color: '#ffffff', map: leaves(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  fuzz.name = 'Leaves';
  for (let i = 0; i < Math.round(W * 7); i++) {
    const s = 0.7 + rnd() * 0.5, side = rnd() < 0.5 ? -1 : 1;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), fuzz);
    const top = rnd() < 0.35;
    p.position.set((rnd() - 0.5) * W * 0.95, top ? H - 0.05 + rnd() * 0.1 : 0.3 + rnd() * (H - 0.4), top ? (rnd() - 0.5) * D * 0.8 : side * (D / 2 + 0.02));
    p.rotation.set(top ? -Math.PI / 2 + (rnd() - 0.5) * 0.6 : (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8, rnd() * Math.PI);
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);
  }
  return merged(g);
}

export const FURNITURE = {
  hedge: { name: 'Hedge', cat: 'outdoor', icon: 'tree', mount: 'floor', size: [3, 1.8, 0.95], build: () => hedge({ w: 3, h: 1.7, d: 0.9 }) },
  tree_leafy: { name: 'Leafy tree', cat: 'outdoor', icon: 'tree', mount: 'floor', size: [3.4, 5.6, 3.4], build: () => tree({ h: 5.2, seed: 11 }) },
  tree_tall: { name: 'Tall tree', cat: 'outdoor', icon: 'tree', mount: 'floor', size: [3.8, 7.2, 3.8], build: () => tree({ h: 6.8, seed: 29 }) },
  sofa_modern: { name: 'Bouclé sofa', cat: 'seating', icon: 'sofa', mount: 'floor', size: [2.2, 0.83, 0.95], build: o => sofaModern(o) },
  loveseat_modern: { name: 'Bouclé loveseat', cat: 'seating', icon: 'sofa', mount: 'floor', size: [1.6, 0.83, 0.95], build: o => sofaModern({ ...o, w: 1.6 }) },
  block_table: { name: 'Walnut block table', cat: 'tables', icon: 'table', mount: 'floor', size: [1.15, 0.4, 0.68], build: o => blockTable(o) },
  arc_lamp: { name: 'Arc floor lamp', cat: 'lighting', icon: 'lamp', mount: 'floor', size: [0.36, 1.95, 0.83], light: 1.1, build: () => arcLamp() },
  rug_jute: { name: 'Jute rug', cat: 'decor', icon: 'floor', mount: 'floor', flat: true, size: [2.4, 0.014, 1.7], build: () => rug({ kind: 'jute', w: 2.4, d: 1.7 }) },
  rug_round: { name: 'Round jute rug', cat: 'decor', icon: 'floor', mount: 'floor', flat: true, size: [1.8, 0.014, 1.8], build: () => rug({ kind: 'round', w: 1.8, d: 1.8 }) },
  rug_wool: { name: 'Wool rug', cat: 'decor', icon: 'floor', mount: 'floor', flat: true, size: [2.0, 0.014, 2.8], build: () => rug({ kind: 'wool', w: 2.0, d: 2.8 }) },
  rug_kilim: { name: 'Kilim runner', cat: 'decor', icon: 'floor', mount: 'floor', flat: true, size: [0.8, 0.014, 2.4], build: () => rug({ kind: 'kilim', w: 0.8, d: 2.4 }) },
};

export { seeded, meterUV, part, plain, rbox, merged };
