// Gzowo Land: procedural models (doors, windows, openings) with named, recolorable parts
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { T } from './structure.js';

const partMat = (name, spec) => {
  const m = new THREE.MeshStandardMaterial({ color: spec.c || '#ffffff', roughness: spec.rough ?? 0.6, metalness: spec.metal || 0 });
  m.name = name;
  m.userData.defaults = { c: spec.c || '#ffffff', m: spec.m || null };
  return m;
};
const glassMat = () => {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xdfeef0, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.5, depthWrite: false });
  m.name = 'Glass';
  m.userData.defaults = { c: '#dfeef0' };
  m.userData.glass = true;
  return m;
};

function box(w, h, d, mat, x, y, z, r = 0.006) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = !mat.userData.glass;
  m.receiveShadow = true;
  return m;
}

function frameAround(g, w, h, y0, depth, fw, mat, withBottom = true) {
  g.add(box(fw, h, depth, mat, -w / 2 + fw / 2, y0 + h / 2, 0));
  g.add(box(fw, h, depth, mat, w / 2 - fw / 2, y0 + h / 2, 0));
  g.add(box(w, fw, depth, mat, 0, y0 + h - fw / 2, 0));
  if (withBottom) g.add(box(w, fw, depth, mat, 0, y0 + fw / 2, 0));
}

function windowModel(o) {
  const g = new THREE.Group();
  const frame = partMat('Frame', { c: o.frame || '#f4f1ea', rough: 0.45 });
  const glass = glassMat();
  const sillM = partMat('Sill', { c: '#efe9df', rough: 0.4 });
  const depth = T + 0.04, fw = 0.06;
  frameAround(g, o.w, o.h, o.sill, depth, fw, frame);
  const iw = o.w - fw * 2, ih = o.h - fw * 2;
  const panes = o.panes || 2;
  for (let i = 1; i < panes; i++) g.add(box(0.045, ih, 0.05, frame, -iw / 2 + iw * i / panes, o.sill + o.h / 2, 0));
  if (o.trans) g.add(box(iw, 0.045, 0.05, frame, 0, o.sill + o.h * o.trans, 0));
  g.add(box(iw, ih, 0.012, glass, 0, o.sill + o.h / 2, 0, 0));
  if (o.sill > 0.2) {
    g.add(box(o.w + 0.08, 0.035, depth / 2 + 0.07, sillM, 0, o.sill + 0.0175, (depth / 2 + 0.07) / 2 - 0.01));
    g.add(box(o.w + 0.06, 0.03, 0.08, sillM, 0, o.sill - 0.01, -depth / 2 - 0.02));
  }
  return g;
}

function doorModel(o) {
  const g = new THREE.Group();
  const frame = partMat('Frame', { c: o.frame || '#f2eee6', rough: 0.45 });
  const leafM = partMat('Door', { c: o.leaf || '#e9e2d6', rough: 0.5 });
  const handle = partMat('Handle', { c: '#b8975e', rough: 0.25, metal: 1 });
  const depth = T + 0.05, fw = 0.07;
  frameAround(g, o.w, o.h, 0, depth, fw, frame, false);
  const lw = (o.w - fw * 2) / (o.leaves || 1), lh = o.h - fw - 0.01;
  for (let i = 0; i < (o.leaves || 1); i++) {
    const x = -o.w / 2 + fw + lw * (i + 0.5);
    const leaf = new THREE.Group();
    leaf.position.set(x, 0, 0.0);
    leaf.add(box(lw - 0.006, lh, 0.045, leafM, 0, lh / 2, 0, 0.004));
    if (o.glass) {
      const gl = glassMat();
      leaf.add(box(lw - 0.2, lh * 0.62, 0.05, gl, 0, lh * 0.6, 0, 0));
    } else {
      for (const [py, ph] of [[lh * 0.27, lh * 0.36], [lh * 0.7, lh * 0.36]]) {
        leaf.add(box(lw - 0.2, ph, 0.052, leafM, 0, py, 0, 0.01));
      }
    }
    const hx = (o.leaves === 2 ? (i === 0 ? 1 : -1) : 1) * (lw / 2 - 0.08);
    leaf.add(box(0.12, 0.022, 0.022, handle, hx - 0.03, 1.0, 0.05, 0.008));
    leaf.add(box(0.12, 0.022, 0.022, handle, hx - 0.03, 1.0, -0.05, 0.008));
    g.add(leaf);
  }
  return g;
}

function archModel(o) {
  const g = new THREE.Group();
  const frame = partMat('Trim', { c: o.frame || '#f2eee6', rough: 0.5 });
  frameAround(g, o.w, o.h, 0, T + 0.03, 0.05, frame, false);
  return g;
}

export const OPENINGS = {
  win_std: { name: 'Window', cut: { w: 1.2, h: 1.35, sill: 0.9 }, build: () => windowModel({ w: 1.2, h: 1.35, sill: 0.9, panes: 2, trans: 0.72 }) },
  win_small: { name: 'Small window', cut: { w: 0.7, h: 0.8, sill: 1.3 }, build: () => windowModel({ w: 0.7, h: 0.8, sill: 1.3, panes: 1 }) },
  win_wide: { name: 'Wide window', cut: { w: 2.3, h: 1.45, sill: 0.75 }, build: () => windowModel({ w: 2.3, h: 1.45, sill: 0.75, panes: 3 }) },
  win_tall: { name: 'Tall window', cut: { w: 1.0, h: 2.15, sill: 0.15 }, build: () => windowModel({ w: 1.0, h: 2.15, sill: 0.15, panes: 2, trans: 0.78 }) },
  win_square: { name: 'Square window', cut: { w: 1.0, h: 1.0, sill: 1.1 }, build: () => windowModel({ w: 1.0, h: 1.0, sill: 1.1, panes: 1, trans: 0.5 }) },
  win_big: { name: 'Picture window', cut: { w: 2.4, h: 1.9, sill: 0.55 }, build: () => windowModel({ w: 2.4, h: 1.9, sill: 0.55, panes: 3, trans: 0.72, frame: '#2b2a28' }) },
  win_dark: { name: 'Black steel window', cut: { w: 1.6, h: 1.6, sill: 0.7 }, build: () => windowModel({ w: 1.6, h: 1.6, sill: 0.7, panes: 4, trans: 0.5, frame: '#2a2a2a' }) },
  door_std: { name: 'Door', cut: { w: 0.9, h: 2.1, sill: 0 }, build: () => doorModel({ w: 0.9, h: 2.1 }) },
  door_wood: { name: 'Wood door', cut: { w: 0.9, h: 2.1, sill: 0 }, build: () => doorModel({ w: 0.9, h: 2.1, leaf: '#9a6a43' }) },
  door_glass: { name: 'Glass door', cut: { w: 0.9, h: 2.1, sill: 0 }, build: () => doorModel({ w: 0.9, h: 2.1, glass: true }) },
  door_double: { name: 'French doors', cut: { w: 1.6, h: 2.2, sill: 0 }, build: () => doorModel({ w: 1.6, h: 2.2, leaves: 2, glass: true }) },
  arch: { name: 'Doorway', cut: { w: 1.0, h: 2.2, sill: 0 }, build: () => archModel({ w: 1.0, h: 2.2 }) },
  opening_wide: { name: 'Wide opening', cut: { w: 2.0, h: 2.3, sill: 0 }, build: () => archModel({ w: 2.0, h: 2.3 }) },
};
