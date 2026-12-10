// Gzowo Land: your own images (upload, local library, framed prints, posters, canvases, standing frames)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ITEMS, registerImageBuilder } from './catalog.js';
import { surfaceMaterial } from './materials.js';
import * as store from '../store.js';

const MAX = 768;
const texCache = new Map();
export const STYLES = [['frame', 'Black frame'], ['oak', 'Oak frame'], ['poster', 'Poster'], ['canvas', 'Canvas']];

ITEMS.img_wall = { id: 'img_wall', name: 'Picture', cat: null, hidden: true, img: 'wall', mount: 'wall', size: [0.6, 0.6, 0.03] };
ITEMS.img_stand = { id: 'img_stand', name: 'Photo frame', cat: null, hidden: true, img: 'stand', mount: 'floor', size: [0.2, 0.25, 0.12] };

export async function importImage(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  let url = c.toDataURL('image/webp', 0.84);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.86);
  const id = 'img' + Math.random().toString(36).slice(2, 10);
  await store.putImage(id, { url, a: +(w / h).toFixed(4), t: Date.now() });
  return { id, url, a: w / h };
}

export async function listImages() {
  const keys = await store.listImageKeys();
  const out = [];
  for (const k of keys) {
    if (String(k).startsWith('cover:')) continue;
    const v = await store.getImage(k);
    if (v && v.url) out.push({ id: k, url: v.url, a: v.a, t: v.t || 0 });
  }
  return out.sort((a, b) => b.t - a.t);
}

export function imageDims(it) {
  const a = it.opt && it.opt.a ? it.opt.a : 1;
  const style = (it.opt && it.opt.style) || 'frame';
  if (it.t === 'img_stand') {
    const w = a >= 1 ? 0.24 : 0.24 * a, h = a >= 1 ? 0.24 / a : 0.24;
    return { w, h, b: 0.018, d: 0.02, style };
  }
  const w = a >= 1 ? 0.6 : 0.6 * a, h = a >= 1 ? 0.6 / a : 0.6;
  const b = style === 'frame' || style === 'oak' ? 0.032 : 0;
  const d = style === 'canvas' ? 0.035 : style === 'poster' ? 0.004 : 0.03;
  return { w, h, b, d, style };
}

export function imageSize(it) {
  const m = imageDims(it);
  const mat = m.b ? 0.05 : 0;
  if (it.t === 'img_stand') return [m.w + 2 * m.b, m.h + 2 * m.b, 0.12];
  return [m.w + 2 * (m.b + mat), m.h + 2 * (m.b + mat), m.d];
}

function placeholder() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e2d6';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b8ab98';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(40, 190); g.lineTo(105, 120); g.lineTo(150, 165); g.lineTo(180, 140); g.lineTo(216, 190); g.closePath(); g.stroke();
  g.beginPath(); g.arc(178, 84, 18, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const remote = new Map();
export function provideImage(id, rec) { if (rec && rec.url) { remote.set(id, rec); texCache.delete(id); } }
export async function imageRecord(id) { return remote.get(id) || (id ? await store.getImage(id) : null); }

async function imageTexture(id) {
  if (texCache.has(id)) return texCache.get(id);
  const p = (async () => {
    const v = await imageRecord(id);
    if (!v || !v.url) return placeholder();
    const t = await new THREE.TextureLoader().loadAsync(v.url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  texCache.set(id, p);
  return p;
}

function named(m, name, c) {
  m.name = name;
  m.userData = { defaults: { c } };
  return m;
}

function frameRing(w, h, b, d, mat) {
  const g = new THREE.Group();
  const bars = [[w + 2 * b, b, 0, h / 2 + b / 2], [w + 2 * b, b, 0, -h / 2 - b / 2], [b, h, -w / 2 - b / 2, 0], [b, h, w / 2 + b / 2, 0]];
  for (const [bw, bh, x, y] of bars) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, d, 2, Math.min(0.006, b / 3)), mat);
    m.position.set(x, y, 0);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

registerImageBuilder('wall', async it => {
  const tex = await imageTexture(it.img);
  const { w, h, b, d, style } = imageDims(it);
  const g = new THREE.Group();
  const art = named(new THREE.MeshStandardMaterial({ map: tex, roughness: style === 'poster' ? 0.75 : 0.55 }), 'Picture', '#ffffff');
  art.userData.noPart = true;
  if (style === 'poster') {
    const paper = named(new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.8 }), 'Paper', '#f4f0e8');
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [paper, paper, paper, paper, art, paper]);
    p.position.set(0, h / 2, 0);
    p.castShadow = true;
    g.add(p);
    return g;
  }
  if (style === 'canvas') {
    const side = named(new THREE.MeshStandardMaterial({ color: '#eee8de', roughness: 0.9 }), 'Edge', '#eee8de');
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, side, side, art, side]);
    p.position.set(0, h / 2, 0);
    p.castShadow = true;
    g.add(p);
    return g;
  }
  const mat = 0.05;
  const W = w + 2 * mat, H = h + 2 * mat;
  const frame = style === 'oak' ? part('Frame', 'oak', '#c8a27a') : named(new THREE.MeshStandardMaterial({ color: '#1d1b19', roughness: 0.45 }), 'Frame', '#1d1b19');
  const ring = frameRing(W, H, b, d, frame);
  ring.position.y = H / 2 + b;
  g.add(ring);
  const pp = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.006), named(new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.9 }), 'Mount', '#f6f3ee'));
  pp.position.set(0, H / 2 + b, -d / 2 + 0.006);
  g.add(pp);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), art);
  pic.position.set(0, H / 2 + b, -d / 2 + 0.0095);
  g.add(pic);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.08, depthWrite: false }));
  glass.position.set(0, H / 2 + b, d / 2 - 0.004);
  glass.castShadow = false;
  glass.material.userData = { glass: true, noPart: true };
  g.add(glass);
  return g;
});

function part(name, m, c) {
  const base = surfaceMaterial({ m, c });
  const x = base.clone();
  x.name = name;
  x.userData = { defaults: { c, m } };
  return x;
}

registerImageBuilder('stand', async it => {
  const tex = await imageTexture(it.img);
  const { w, h, b, d } = imageDims(it);
  const g = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.18;
  tilt.position.z = 0.02;
  const frame = named(new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.5 }), 'Frame', '#2a2622');
  const ring = frameRing(w, h, b, d, frame);
  ring.position.y = h / 2 + b;
  tilt.add(ring);
  const art = named(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }), 'Picture', '#ffffff');
  art.userData.noPart = true;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), art);
  pic.position.set(0, h / 2 + b, 0.002);
  tilt.add(pic);
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * b, h + 2 * b, 0.006), frame);
  back.position.set(0, h / 2 + b, -d / 2);
  back.castShadow = true;
  tilt.add(back);
  g.add(tilt);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, (h + 2 * b) * 0.7, 0.006), frame);
  leg.position.set(0, (h + 2 * b) * 0.33, -0.05);
  leg.rotation.x = 0.42;
  leg.castShadow = true;
  g.add(leg);
  return g;
});
