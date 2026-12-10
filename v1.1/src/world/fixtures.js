// Gzowo Land: procedural fixtures (kitchen runs, sink, fridge, bathroom, beds) with named, recolorable parts
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded, meterUV, part, plain, rbox, merged } from './furniture.js';

const porcelain = name => part(name, { m: 'ceramic', c: '#f5f3ef' });
const chrome = name => plain(name, '#d9d9d6', 0.14, 1);
const brass = name => plain(name, '#b8975e', 0.3, 1);

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = !mat.transparent;
  m.receiveShadow = true;
  return m;
}

const cyl = (rt, rb, h, mat, x, y, z, seg = 24) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
const tube = (pts, r, mat, seg = 48) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 12), mat);

function lathe(profile, { stretch = 0, axis = 'x', seg = 64 } = {}) {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg, axis === 'x' ? Math.PI / 2 : 0);
  if (stretch) {
    const p = geo.attributes.position, n = profile.length, k = axis === 'x' ? 0 : 2;
    for (let v = 0; v < p.count; v++) {
      const i = Math.floor(v / n);
      const side = i <= seg / 4 || i >= seg * 3 / 4 ? 1 : -1;
      p.setComponent(v, k, p.getComponent(v, k) + side * stretch / 2);
    }
  }
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

function drape(o) {
  const { w, z0, z1, top, bottom, r = 0.06, wrinkle = 0.006, seed = 3, foot = true } = o;
  const hang = Math.max(0, top - bottom - r);
  const ex = Math.PI * r / 2 + hang;
  const W = w + 2 * ex, L = z1 - z0 + (foot ? ex : 0);
  const geo = new THREE.PlaneGeometry(W, L, Math.ceil(W / 0.028), Math.ceil(L / 0.028));
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const rnd = seeded(seed), ph = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), zl = z0 + (L / 2 - pos.getY(i));
    const exx = Math.max(Math.abs(u) - w / 2, 0), ezz = foot ? Math.max(zl - z1, 0) : 0;
    const e = Math.max(exx, ezz), el = Math.hypot(exx, ezz);
    const bx = Math.max(-w / 2, Math.min(w / 2, u)), bz = Math.min(zl, z1);
    let x = bx, y = top, z = bz;
    const soft = Math.sin(u * 7.1 + ph[0]) * Math.sin(zl * 5.3 + ph[1]);
    if (e > 1e-6) {
      const dx = Math.sign(u) * exx / el, dz = ezz / el;
      let out, down;
      if (e < Math.PI * r / 2) { const a = e / r; out = r * Math.sin(a); down = r * (1 - Math.cos(a)); }
      else { const t = e - Math.PI * r / 2; out = r + t * 0.07; down = r + t; }
      const fold = wrinkle * (Math.sin((dx ? zl : u) * 19 + ph[2]) + 0.55 * Math.sin((dx ? zl : u) * 41 + ph[3])) * Math.min(1, e / 0.12);
      x = bx + dx * (out + fold);
      z = bz + dz * (out + fold);
      y = top - down;
    } else y = top + wrinkle * 0.9 * soft + 0.004 * Math.sin(u * 3.1 + zl * 2.3 + ph[2]);
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, u, zl);
  }
  geo.computeVertexNormals();
  return geo;
}

function pillow(w, h, d, sq = 0.3) {
  const geo = new THREE.SphereGeometry(1, 40, 20);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  const sp = v => Math.sign(v) * Math.pow(Math.abs(v), sq);
  for (let i = 0; i < p.count; i++) {
    const x = sp(p.getX(i)) * w / 2, z = sp(p.getZ(i)) * d / 2;
    const e = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    const y = p.getY(i) * h / 2 * (1 - 0.82 * Math.pow(e, 5)) * (0.85 + 0.15 * Math.cos(x * 9));
    p.setXYZ(i, x, y, z);
    uv.setXY(i, x, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function shaker(g, w, h, x, y, z, mat, frame = 0.065) {
  g.add(rbox(w, h, 0.018, 0.004, mat, x, y, z));
  const fz = z + 0.012;
  g.add(rbox(w, frame, 0.008, 0.0035, mat, x, y + h / 2 - frame / 2, fz));
  g.add(rbox(w, frame, 0.008, 0.0035, mat, x, y - h / 2 + frame / 2, fz));
  g.add(rbox(frame, h - frame * 2 + 0.004, 0.008, 0.0035, mat, x - w / 2 + frame / 2, y, fz));
  g.add(rbox(frame, h - frame * 2 + 0.004, 0.008, 0.0035, mat, x + w / 2 - frame / 2, y, fz));
}

function paint(name, c) {
  const m = part(name, { m: 'satin', c });
  m.roughness = 0.64;
  return m;
}

function knob(g, mat, x, y, z) {
  const s = mesh(new THREE.SphereGeometry(0.014, 16, 10), mat, x, y, z + 0.03);
  s.scale.z = 0.8;
  g.add(s);
  const st = cyl(0.005, 0.006, 0.022, mat, x, y, z + 0.012, 10);
  st.rotation.x = Math.PI / 2;
  g.add(st);
}

function bar(g, mat, x, y, z, len, vertical = false) {
  const b = cyl(0.0055, 0.0055, len, mat, x, y, z + 0.032, 12);
  if (!vertical) b.rotation.z = Math.PI / 2;
  g.add(b);
  for (const s of [-1, 1]) {
    const st = cyl(0.004, 0.004, 0.03, mat, x + (vertical ? 0 : s * len * 0.4), y + (vertical ? s * len * 0.4 : 0), z + 0.016, 8);
    st.rotation.x = Math.PI / 2;
    g.add(st);
  }
}

const FRONT = '#8c9a7c';

function fronts(g, W, y0, h, z, fm, hm, { drawersFirst = true, knobsLow = false } = {}) {
  const n = Math.max(1, Math.round(W / 0.6)), mw = W / n;
  for (let i = 0; i < n; i++) {
    const cx = -W / 2 + mw * (i + 0.5);
    if (drawersFirst && n >= 2 && i === 0) {
      const hs = [0.24, 0.38, 0.38], gap = 0.004;
      let y = y0 + h;
      for (const k of hs) {
        const dh = h * k - gap;
        const cy = y - gap / 2 - dh / 2;
        shaker(g, mw - 0.004, dh, cx, cy, z, fm, 0.05);
        bar(g, hm, cx, cy + (k < 0.3 ? 0 : dh * 0.25), z + 0.012, Math.min(0.16, mw * 0.35));
        y -= h * k;
      }
      continue;
    }
    const two = mw > 0.72;
    const dw = two ? (mw - 0.007) / 2 : mw - 0.004;
    for (let j = 0; j < (two ? 2 : 1); j++) {
      const dx = two ? cx + (j ? 1 : -1) * (dw / 2 + 0.0015) : cx;
      shaker(g, dw, h - 0.004, dx, y0 + h / 2, z, fm);
      const side = two ? (j ? -1 : 1) : (i % 2 ? -1 : 1);
      knob(g, hm, dx + side * (dw / 2 - 0.05), knobsLow ? y0 + 0.06 : y0 + h - 0.07, z + 0.012);
    }
  }
}

function baseRun(o) {
  const W = o.w || 1.2;
  const g = new THREE.Group();
  const fm = paint('Fronts', FRONT);
  const top = part('Worktop', { m: 'kitchenwood', c: '#f3e7d6' });
  const pl = part('Plinth', { m: 'matte', c: '#3a3631' });
  const hm = brass('Handles');
  g.add(rbox(W - 0.004, 0.1, 0.5, 0.002, pl, 0, 0.05, -0.05));
  g.add(rbox(W - 0.004, 0.755, 0.56, 0.003, fm, 0, 0.1 + 0.3775, -0.03));
  g.add(rbox(W, 0.04, 0.62, 0.004, top, 0, 0.88, 0));
  fronts(g, W, 0.102, 0.754, 0.259, fm, hm);
  return merged(g);
}

function wallRun(o) {
  const W = o.w || 1.2, H = 0.7;
  const g = new THREE.Group();
  const fm = paint('Fronts', FRONT);
  const hm = brass('Handles');
  g.add(rbox(W - 0.004, H, 0.32, 0.003, fm, 0, H / 2, -0.01));
  fronts(g, W, 0.002, H - 0.004, 0.159, fm, hm, { drawersFirst: false, knobsLow: true });
  return merged(g);
}

function shelfRun(o) {
  const W = o.w || 1.2;
  const g = new THREE.Group();
  const wood = part('Shelf', { m: 'oak', c: '#e2c7a4' });
  const iron = plain('Brackets', '#2b2926', 0.45, 0.7);
  g.add(rbox(W, 0.032, 0.24, 0.004, wood, 0, 0.214, 0));
  const n = Math.max(2, Math.ceil(W / 0.9) + 1);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + 0.12 + (W - 0.24) * i / (n - 1);
    g.add(rbox(0.012, 0.2, 0.02, 0.002, iron, x, 0.1, -0.11));
    g.add(rbox(0.012, 0.012, 0.2, 0.002, iron, x, 0.192, -0.01));
    const brace = rbox(0.01, 0.24, 0.012, 0.002, iron, x, 0.11, -0.04);
    brace.rotation.x = 0.72;
    g.add(brace);
  }
  return merged(g);
}

function sinkUnit() {
  const W = 0.8;
  const g = new THREE.Group();
  const fm = paint('Fronts', FRONT);
  const top = part('Worktop', { m: 'kitchenwood', c: '#f3e7d6' });
  const pl = part('Plinth', { m: 'matte', c: '#3a3631' });
  const steel = plain('Basin', '#c9cac8', 0.32, 1);
  const tap = chrome('Tap');
  const hm = brass('Handles');
  g.add(rbox(W - 0.004, 0.1, 0.5, 0.002, pl, 0, 0.05, -0.05));
  g.add(rbox(W - 0.004, 0.755, 0.56, 0.003, fm, 0, 0.1 + 0.3775, -0.03));
  const hw = 0.25, hz0 = -0.17, hz1 = 0.2;
  g.add(rbox(W, 0.04, hz0 + 0.31, 0.004, top, 0, 0.88, (-0.31 + hz0) / 2));
  g.add(rbox(W, 0.04, 0.31 - hz1, 0.004, top, 0, 0.88, (0.31 + hz1) / 2));
  for (const s of [-1, 1]) g.add(rbox(W / 2 - hw, 0.04, hz1 - hz0, 0.004, top, s * (W / 2 + hw) / 2, 0.88, (hz0 + hz1) / 2));
  const bd = 0.19, cz = (hz0 + hz1) / 2, bl = hz1 - hz0;
  g.add(rbox(hw * 2, 0.008, bl, 0.002, steel, 0, 0.9 - bd, cz));
  for (const s of [-1, 1]) {
    g.add(rbox(0.008, bd, bl, 0.002, steel, s * (hw - 0.004), 0.9 - bd / 2, cz));
    g.add(rbox(hw * 2, bd, 0.008, 0.002, steel, 0, 0.9 - bd / 2, cz + s * (bl / 2 - 0.004)));
  }
  g.add(cyl(0.035, 0.035, 0.004, plain('Drain', '#8d8d8a', 0.3, 1), 0, 0.9 - bd + 0.006, cz, 20));
  g.add(cyl(0.024, 0.028, 0.03, tap, 0, 0.915, -0.245));
  g.add(tube([[0, 0.92, -0.245], [0, 1.18, -0.245], [0, 1.255, -0.185], [0, 1.225, -0.09], [0, 1.15, -0.075]], 0.011, tap));
  const lever = cyl(0.006, 0.006, 0.09, tap, 0.035, 1.0, -0.245, 10);
  lever.rotation.z = Math.PI / 2 - 0.3;
  g.add(lever);
  fronts(g, W, 0.102, 0.754, 0.259, fm, hm, { drawersFirst: false });
  return g;
}

function fridge() {
  const g = new THREE.Group();
  const body = part('Body', { m: 'gloss', c: '#ece4d3' });
  const trim = chrome('Handles');
  g.add(rbox(0.56, 0.1, 0.52, 0.01, plain('Base', '#2d2b28', 0.5, 0.3), 0, 0.05, -0.05));
  g.add(rbox(0.62, 1.52, 0.6, 0.07, body, 0, 0.86, -0.03));
  g.add(rbox(0.608, 0.45, 0.06, 0.045, body, 0, 1.38, 0.27));
  g.add(rbox(0.608, 1.03, 0.06, 0.045, body, 0, 0.635, 0.27));
  for (const [y0, y1] of [[1.2, 1.42], [0.86, 1.1]]) {
    g.add(rbox(0.028, y1 - y0, 0.026, 0.012, trim, 0.24, (y0 + y1) / 2, 0.345));
    for (const y of [y0 + 0.02, y1 - 0.02]) g.add(rbox(0.02, 0.02, 0.04, 0.006, trim, 0.24, y, 0.315));
  }
  g.add(rbox(0.12, 0.022, 0.006, 0.005, trim, -0.17, 1.56, 0.303));
  return g;
}

function bathtub() {
  const g = new THREE.Group();
  const tub = porcelain('Tub');
  const base = part('Base', { m: 'satin', c: '#e8e2d8' });
  const tap = chrome('Tap');
  const S = 0.8;
  g.add(mesh(lathe([[0, 0.06], [0.24, 0.06], [0.3, 0.08], [0.34, 0.14], [0.37, 0.3], [0.39, 0.48], [0.4, 0.56], [0.406, 0.585], [0.4, 0.6], [0.385, 0.606], [0.37, 0.6], [0.362, 0.585], [0.355, 0.5], [0.34, 0.3], [0.31, 0.16], [0.27, 0.12], [0.2, 0.105], [0, 0.105]], { stretch: S }), tub));
  g.add(mesh(lathe([[0, 0], [0.27, 0], [0.275, 0.006], [0.27, 0.065], [0, 0.065]], { stretch: S }), base));
  const tx = -(S / 2 + 0.406 + 0.11);
  g.add(cyl(0.035, 0.04, 0.02, tap, tx, 0.01, 0));
  g.add(tube([[tx, 0.01, 0], [tx, 0.78, 0], [tx + 0.02, 0.86, 0], [tx + 0.12, 0.88, 0], [tx + 0.22, 0.82, 0], [tx + 0.23, 0.74, 0]], 0.014, tap));
  const lev = cyl(0.007, 0.007, 0.08, tap, tx, 0.7, 0.04, 10);
  lev.rotation.x = Math.PI / 2;
  g.add(lev);
  return g;
}

function toilet() {
  const g = new THREE.Group();
  const cer = porcelain('Ceramic');
  const seat = part('Seat', { m: 'satin', c: '#f7f5f1' });
  const btn = chrome('Button');
  const bowl = mesh(lathe([[0, 0], [0.12, 0], [0.126, 0.02], [0.12, 0.12], [0.13, 0.22], [0.17, 0.3], [0.186, 0.36], [0.19, 0.395], [0.185, 0.405], [0.165, 0.405], [0.155, 0.39], [0.13, 0.33], [0.08, 0.27], [0.05, 0.24], [0, 0.235]], { stretch: 0.14, axis: 'z' }), cer);
  bowl.position.z = 0.06;
  g.add(bowl);
  const ring = mesh(lathe([[0.15, 0.407], [0.194, 0.407], [0.198, 0.416], [0.193, 0.425], [0.152, 0.425], [0.147, 0.416], [0.15, 0.407]], { stretch: 0.1, axis: 'z' }), seat);
  ring.position.z = 0.085;
  const lid = mesh(lathe([[0, 0.426], [0.192, 0.426], [0.197, 0.433], [0.19, 0.442], [0, 0.442]], { stretch: 0.1, axis: 'z' }), seat);
  lid.position.z = 0.085;
  g.add(ring, lid);
  g.add(rbox(0.4, 0.38, 0.18, 0.035, cer, 0, 0.6, -0.245));
  g.add(rbox(0.36, 0.13, 0.15, 0.03, cer, 0, 0.36, -0.25));
  g.add(cyl(0.024, 0.024, 0.01, btn, 0, 0.792, -0.245));
  return g;
}

function vanity() {
  const g = new THREE.Group();
  const wood = part('Cabinet', { m: 'oak', c: '#e6cfae' });
  const top = part('Top', { m: 'satin', c: '#ece8e1' });
  const bas = porcelain('Basin');
  const tap = brass('Tap');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(rbox(0.035, 0.14, 0.035, 0.006, wood, sx * 0.36, 0.07, sz * 0.19));
  g.add(rbox(0.8, 0.68, 0.46, 0.008, wood, 0, 0.14 + 0.34, -0.01));
  for (const [cy, h] of [[0.31, 0.33], [0.65, 0.33]]) {
    g.add(rbox(0.776, h - 0.006, 0.02, 0.004, wood, 0, cy, 0.225));
    bar(g, tap, 0, cy + h * 0.22, 0.235, 0.18);
  }
  g.add(rbox(0.82, 0.03, 0.48, 0.006, top, 0, 0.835, 0));
  const b = mesh(lathe([[0, 0.85], [0.1, 0.85], [0.165, 0.87], [0.195, 0.92], [0.2, 0.968], [0.195, 0.976], [0.186, 0.972], [0.18, 0.93], [0.155, 0.89], [0.09, 0.872], [0, 0.868]], { stretch: 0.12 }), bas);
  b.position.z = 0.03;
  g.add(b);
  g.add(cyl(0.022, 0.026, 0.03, tap, 0, 0.865, -0.18));
  g.add(tube([[0, 0.86, -0.18], [0, 1.1, -0.18], [0, 1.16, -0.12], [0, 1.13, -0.04], [0, 1.08, -0.03]], 0.01, tap));
  const lev = cyl(0.006, 0.006, 0.08, tap, 0.04, 1.0, -0.18, 10);
  lev.rotation.z = Math.PI / 2 - 0.2;
  g.add(lev);
  return g;
}

function shower() {
  const g = new THREE.Group();
  const tray = porcelain('Tray');
  const metal = plain('Frame', '#262523', 0.42, 0.8);
  const head = chrome('Shower head');
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xe4f0ef, roughness: 0.04, transparent: true, opacity: 0.14, depthWrite: false, envMapIntensity: 1.4 });
  glass.name = 'Glass';
  glass.userData = { glass: true, noPart: true };
  g.add(rbox(1.0, 0.045, 0.9, 0.012, tray, 0, 0.0225, 0));
  g.add(cyl(0.05, 0.05, 0.004, plain('Drain', '#9b9b97', 0.3, 1), 0.3, 0.046, -0.25, 24));
  const gx0 = -0.5, gx1 = 0.22, gz = 0.43, gy0 = 0.045, gh = 1.95;
  const pane = mesh(new THREE.BoxGeometry(gx1 - gx0, gh, 0.008), glass, (gx0 + gx1) / 2, gy0 + gh / 2, gz);
  pane.castShadow = false;
  g.add(pane);
  g.add(rbox(gx1 - gx0, 0.02, 0.022, 0.003, metal, (gx0 + gx1) / 2, gy0 + gh, gz));
  g.add(rbox(0.022, gh, 0.022, 0.003, metal, gx0 + 0.011, gy0 + gh / 2, gz));
  g.add(rbox(0.02, 0.02, 0.88, 0.003, metal, gx1 - 0.02, gy0 + gh, 0));
  g.add(tube([[0.2, 2.2, -0.45], [0.2, 2.2, -0.3], [0.2, 2.17, -0.22]], 0.012, head, 16));
  g.add(cyl(0.12, 0.12, 0.012, head, 0.2, 2.16, -0.2, 40));
  const mix = cyl(0.04, 0.04, 0.03, head, 0.2, 1.05, -0.435, 28);
  mix.rotation.x = Math.PI / 2;
  g.add(mix);
  const lev = cyl(0.007, 0.007, 0.07, head, 0.2, 1.05, -0.41, 10);
  lev.rotation.z = Math.PI / 2;
  g.add(lev);
  return g;
}

function mirror(o) {
  const g = new THREE.Group();
  const R = o.r || 0.3;
  const glass = new THREE.MeshStandardMaterial({ color: '#eef1f0', roughness: 0.03, metalness: 1 });
  glass.name = 'Mirror';
  glass.userData = { noPart: true };
  const disc = mesh(new THREE.CylinderGeometry(R, R, 0.01, 64), glass, 0, R + 0.014, 0);
  disc.rotation.x = Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(R + 0.004, 0.012, 12, 72), brass('Frame'), 0, R + 0.014, 0.002);
  g.add(disc, rim);
  return g;
}

function towelRail() {
  const g = new THREE.Group();
  const rail = chrome('Rail');
  const towel = part('Towel', { m: 'terry', c: '#e7dccb' });
  for (const s of [-1, 1]) {
    g.add(cyl(0.012, 0.012, 0.9, rail, s * 0.22, 0.45, 0.01, 14));
    for (const y of [0.2, 0.75]) {
      const st = cyl(0.007, 0.007, 0.05, rail, s * 0.22, y, -0.02, 8);
      st.rotation.x = Math.PI / 2;
      g.add(st);
    }
  }
  for (let i = 0; i < 6; i++) {
    const b = cyl(0.008, 0.008, 0.44, rail, 0, 0.12 + i * 0.15, 0.01, 10);
    b.rotation.z = Math.PI / 2;
    g.add(b);
  }
  const ty = 0.12 + 5 * 0.15;
  const cap = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 18, 1, false, 0, Math.PI), towel, 0.02, ty, 0.01);
  cap.rotation.set(0, 0, Math.PI / 2);
  cap.rotation.order = 'ZYX';
  g.add(cap);
  meterUV(cap.geometry);
  g.add(rbox(0.34, 0.46, 0.012, 0.005, towel, 0.02, ty - 0.23, 0.032));
  g.add(rbox(0.34, 0.36, 0.012, 0.005, towel, 0.02, ty - 0.18, -0.012));
  return g;
}

function bed(o) {
  const W = o.w || 1.6, L = 2.0;
  const g = new THREE.Group();
  const frame = part('Frame', { m: 'oak', c: '#d9bb94' });
  const sheet = part('Sheet', { m: 'linen', c: '#f1ede6' });
  const duvetM = part('Duvet', { m: 'linen', c: o.duvet || '#e9e3d8' });
  const pillowM = part('Pillows', { m: 'linen', c: '#f4f1eb' });
  const throwM = part('Throw', { m: 'fleece', c: o.throwC || '#b98a64' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.026, 0.02, 0.12, frame, sx * (W / 2 - 0.12), 0.06, sz * (L / 2 - 0.12), 14));
  g.add(rbox(W - 0.06, 0.16, L - 0.06, 0.02, frame, 0, 0.2, 0));
  g.add(rbox(W, 0.24, L, 0.07, sheet, 0, 0.4, 0));
  if (o.head === 'wood') {
    g.add(rbox(W + 0.06, 0.95, 0.05, 0.02, frame, 0, 0.475, -L / 2 - 0.025));
    g.add(rbox(W + 0.1, 0.05, 0.08, 0.02, frame, 0, 0.95, -L / 2 - 0.025));
  } else {
    const hb = part('Headboard', { m: o.headM || 'linen', c: o.headC || '#c9b9a3' });
    const HW = W + 0.12, nc = Math.max(3, Math.round(HW / 0.26)), cw = HW / nc;
    for (let i = 0; i < nc; i++) g.add(rbox(cw - 0.006, 1.08, 0.1, 0.045, hb, -HW / 2 + cw * (i + 0.5), 0.56, -L / 2 - 0.05));
    g.add(rbox(HW - 0.02, 1.0, 0.06, 0.02, hb, 0, 0.52, -L / 2 - 0.07));
  }
  const z0 = -L / 2 + 0.6, top = 0.535;
  const duvet = mesh(drape({ w: W, z0, z1: L / 2, top, bottom: 0.19, r: 0.06, seed: 7 }), duvetM);
  g.add(duvet);
  const fold = mesh(pillow(W + 0.12, 0.085, 0.26, 0.18), duvetM, 0, top + 0.012, z0 + 0.1);
  g.add(fold);
  const tz0 = L / 2 - 0.62;
  g.add(mesh(drape({ w: W, z0: tz0, z1: L / 2, top: top + 0.024, bottom: 0.28, r: 0.075, wrinkle: 0.004, seed: 13 }), throwM));
  const n = W > 1.2 ? 2 : 1, pw = n === 2 ? 0.66 : 0.7;
  for (let i = 0; i < n; i++) {
    const x = n === 2 ? (i ? 1 : -1) * (W / 4 + 0.005) : 0;
    const p = mesh(pillow(pw, 0.2, 0.44), pillowM, x, 0.62, -L / 2 + 0.29);
    p.rotation.set(-0.5, (i ? -1 : 1) * 0.04, 0);
    g.add(p);
  }
  if (o.cushion) {
    const c = mesh(pillow(0.44, 0.17, 0.42, 0.34), part('Cushion', { m: 'velvet', c: o.cushion }), 0.08, 0.66, -L / 2 + 0.5);
    c.rotation.set(-0.72, -0.08, 0.05);
    g.add(c);
  }
  return g;
}

export const FIXTURES = {
  kitchen_base: { name: 'Base cabinets', cat: 'kitchen', icon: 'kitchen', mount: 'floor', run: { min: 0.3 }, size: [1.2, 0.9, 0.62], build: o => baseRun({ w: o.w }) },
  kitchen_wall: { name: 'Wall cabinets', cat: 'kitchen', icon: 'storage', mount: 'wall', run: { min: 0.3, y: 1.45 }, size: [1.2, 0.7, 0.34], build: o => wallRun({ w: o.w }) },
  kitchen_sink: { name: 'Sink unit', cat: 'kitchen', icon: 'kitchen', mount: 'floor', size: [0.8, 1.26, 0.62], build: () => sinkUnit() },
  fridge_retro: { name: 'Retro fridge', cat: 'kitchen', icon: 'kitchen', mount: 'floor', size: [0.62, 1.62, 0.7], build: () => fridge() },
  shelf_run: { name: 'Wall shelf', cat: 'storage', icon: 'storage', mount: 'wall', run: { min: 0.4 }, size: [1.2, 0.23, 0.24], build: o => shelfRun({ w: o.w }) },
  bathtub: { name: 'Freestanding tub', cat: 'bath', icon: 'bath', mount: 'floor', size: [1.85, 0.89, 0.82], build: () => bathtub() },
  toilet: { name: 'Toilet', cat: 'bath', icon: 'bath', mount: 'floor', size: [0.4, 0.8, 0.67], build: () => toilet() },
  vanity: { name: 'Washstand', cat: 'bath', icon: 'bath', mount: 'floor', size: [0.82, 1.17, 0.48], build: () => vanity() },
  shower: { name: 'Walk-in shower', cat: 'bath', icon: 'bath', mount: 'floor', size: [1.0, 2.23, 0.9], build: () => shower() },
  mirror_round: { name: 'Round mirror', cat: 'bath', icon: 'decor', mount: 'wall', size: [0.63, 0.63, 0.03], build: () => mirror({ r: 0.3 }) },
  towel_rail: { name: 'Towel rail', cat: 'bath', icon: 'bath', mount: 'wall', size: [0.47, 0.9, 0.08], build: () => towelRail() },
  bed_double: { name: 'Linen bed', cat: 'beds', icon: 'bed', mount: 'floor', size: [1.74, 1.1, 2.17], build: () => bed({ w: 1.6, cushion: '#c8902c' }) },
  bed_velvet: { name: 'Velvet bed', cat: 'beds', icon: 'bed', mount: 'floor', size: [1.94, 1.1, 2.17], build: () => bed({ w: 1.8, headM: 'velvet', headC: '#5f7356', duvet: '#f0ebe2', throwC: '#d9c2a0', cushion: '#a3452c' }) },
  bed_single: { name: 'Single bed', cat: 'beds', icon: 'bed', mount: 'floor', size: [1.04, 0.98, 2.14], build: () => bed({ w: 0.9, head: 'wood', duvet: '#dfe6c9', throwC: '#c49a6c' }) },
};
