// Gzowo Land: item catalog (procedural + Poly Haven GLB), model loading and per-part finishes
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OPENINGS } from './proc.js';
import { FURNITURE } from './furniture.js';
import { FIXTURES } from './fixtures.js';
import { SURFACES, surfaceMaterial, cloneTex, WHITE } from './materials.js';

export const CATEGORIES = [
  { id: 'build', name: 'Build', icon: 'structure' },
  { id: 'openings', name: 'Doors & Windows', icon: 'window' },
  { id: 'seating', name: 'Seating', icon: 'sofa' },
  { id: 'tables', name: 'Tables', icon: 'table' },
  { id: 'storage', name: 'Storage', icon: 'storage' },
  { id: 'beds', name: 'Beds', icon: 'bed' },
  { id: 'kitchen', name: 'Kitchen', icon: 'kitchen' },
  { id: 'bath', name: 'Bath', icon: 'bath' },
  { id: 'lighting', name: 'Lighting', icon: 'lamp' },
  { id: 'decor', name: 'Decor', icon: 'decor' },
  { id: 'plants', name: 'Plants', icon: 'plant' },
  { id: 'tech', name: 'Tech', icon: 'tv' },
  { id: 'images', name: 'Your Images', icon: 'image' },
  { id: 'outdoor', name: 'Outdoor', icon: 'outdoor' },
];

export const ITEMS = {};
for (const [id, d] of Object.entries(OPENINGS)) ITEMS[id] = { ...d, id, cat: 'openings', mount: 'wallcut', proc: true };
for (const [id, d] of Object.entries(FURNITURE)) ITEMS[id] = { ...d, id, proc: true };
for (const [id, d] of Object.entries(FIXTURES)) ITEMS[id] = { ...d, id, proc: true };
ITEMS.group = { id: 'group', name: 'Group', cat: null, hidden: true, proc: true, group: true, mount: 'floor', size: [1, 1, 1], build: () => new THREE.Group() };

export function registerItems(list) { for (const d of list) ITEMS[d.id] = { ...ITEMS[d.id], ...d }; }
export function itemDef(t) { return ITEMS[t]; }
export function itemsIn(cat) { return Object.values(ITEMS).filter(d => d.cat === cat && !d.hidden); }

const gltf = new GLTFLoader();
gltf.setMeshoptDecoder(MeshoptDecoder);
const glbCache = new Map();

function loadGLB(file) {
  if (!glbCache.has(file)) {
    glbCache.set(file, gltf.loadAsync(file).then(g => {
      const root = g.scene;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const c = box.getCenter(new THREE.Vector3());
      root.position.x -= c.x; root.position.z -= c.z; root.position.y -= box.min.y;
      const wrap = new THREE.Group();
      wrap.add(root);
      wrap.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      return wrap;
    }));
  }
  return glbCache.get(file);
}

export function prettyPart(name, i) {
  if (!name) return 'Part ' + (i + 1);
  const n = name.replace(/[_-]+/g, ' ').replace(/\b(mat|material|\d{2,})\b/gi, '').replace(/\s+/g, ' ').trim();
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Part ' + (i + 1);
}

// every material of a built model is a named "part"; overrides live in it.mats[partName]
export function partsOf(model) {
  const parts = new Map();
  model.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && m.userData.part && !parts.has(m.userData.part)) parts.set(m.userData.part, m);
  });
  return parts;
}

function prepareMaterials(model, it) {
  const seen = new Map();
  let i = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    const swap = m => {
      if (!m) return m;
      if (seen.has(m)) return seen.get(m);
      const c = m.clone();
      c.userData = { ...m.userData, original: m, part: m.userData.noPart ? null : m.userData.part || prettyPart(m.name, i++) };
      if (c.map) c.map.anisotropy = 8;
      seen.set(m, c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  const mats = it.mats || {};
  for (const m of seen.values()) {
    const ov = mats[m.userData.part];
    if (ov) applyFinish(m, ov);
  }
}

export function applyFinish(m, ov) {
  const orig = m.userData.original;
  const restore = () => {
    if (!orig) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) m[k] = orig[k];
    m.roughness = orig.roughness; m.metalness = orig.metalness;
    if (orig.color) m.color.copy(orig.color);
    m.transparent = orig.transparent; m.opacity = orig.opacity; m.depthWrite = orig.depthWrite;
    if (m.emissive && orig.emissive) { m.emissive.copy(orig.emissive); m.emissiveIntensity = orig.emissiveIntensity; m.emissiveMap = orig.emissiveMap; }
  };
  restore();
  const s = ov.m && SURFACES[ov.m];
  if (s) {
    if (s.tex) {
      const src = surfaceMaterial({ m: ov.m });
      const rep = orig?.userData.meterUV ? 1 / (s.size || 1) : s.kind === 'fabric' ? 3 : 2;
      for (const k of ['map', 'normalMap', 'roughnessMap']) {
        if (!src[k]) continue;
        const t = cloneTex(src[k]);
        t.repeat.set(rep, rep);
        m[k] = t;
      }
      m.aoMap = null;
      m.roughness = 1; m.metalness = 0;
      m.color.set(s.tint || '#ffffff');
    } else {
      m.map = null; m.roughnessMap = null; m.metalnessMap = null;
      m.roughness = s.rough ?? 0.6;
      m.metalness = s.metal || 0;
      if (s.glass) { m.transparent = true; m.opacity = 0.25; m.depthWrite = false; }
      if (s.glow && m.emissive) { m.emissive.set(ov.c || '#ffd9a0'); m.emissiveIntensity = 1.6; m.emissiveMap = null; }
      if (!ov.c && orig && orig.map) m.color.set('#d9d2c7');
    }
  }
  if (ov.c) m.color.set(ov.c);
  if (m.isMeshPhysicalMaterial && m.sheenColor) {
    const fab = s ? s.kind === 'fabric' : (orig?.sheen || 0) > 0;
    m.sheen = fab ? (s ? s.sheen ?? 0.45 : orig.sheen) : 0;
    if (s && fab) m.sheenRoughness = s.sheenRough ?? 0.7;
    m.sheenColor.copy(m.color).lerp(WHITE, 0.35);
  }
  m.needsUpdate = true;
}

const imageBuilders = {};
export function registerImageBuilder(t, fn) { imageBuilders[t] = fn; }

export async function buildItem(it, space) {
  const def = ITEMS[it.t];
  let model;
  if (!def) {
    model = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
    model.position.y = 0.2;
  } else if (def.img && imageBuilders[def.img]) {
    model = await imageBuilders[def.img](it, def, space);
  } else if (def.proc) {
    model = def.build(it.opt || {});
  } else {
    const src = await loadGLB(def.file);
    model = src.clone(true);
  }
  model.traverse(o => { if (o.isMesh) { o.castShadow = o.castShadow !== false && !(o.material && o.material.userData && o.material.userData.glass); o.receiveShadow = true; } });
  prepareMaterials(model, it);
  if (it.opt && it.opt.off) model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m && m.emissiveIntensity > 0 && m.emissive && m.emissive.getHex()) m.emissiveIntensity = 0; });
  return model;
}

export function applyMats(model, mats = {}) {
  model.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) if (m && m.userData.part) applyFinish(m, mats[m.userData.part] || {});
  });
}

export function preload(def) { if (def && def.file) loadGLB(def.file); }
