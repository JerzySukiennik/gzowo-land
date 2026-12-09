// Gzowo Land: surface library (floors, walls, fabrics, woods) and cached PBR materials
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const texCache = new Map();
const matCache = new Map();
let onTexLoad = () => {};
export function setTexLoadHook(fn) { onTexLoad = fn; }
export let maxAniso = 8;
export function setAniso(n) { maxAniso = n; }

export const SURFACES = {
  paint: { name: 'Paint', kind: 'wall', rough: 0.9 },
  plaster: { name: 'Plaster', kind: 'wall', tex: 'white_plaster_02', size: 2.4 },
  stucco: { name: 'Stucco', kind: 'wall', tex: 'white_stucco', size: 2.2 },
  clay: { name: 'Clay', kind: 'wall', tex: 'clay_plaster', size: 2.5 },
  limewash: { name: 'Limewash', kind: 'wall', tex: 'painted_plaster_wall', size: 2.6 },
  beige: { name: 'Beige', kind: 'wall', tex: 'beige_wall_001', size: 2.4 },
  brick: { name: 'Brick', kind: 'wall', tex: 'red_brick_03', size: 1.6 },
  wbrick: { name: 'White brick', kind: 'wall', tex: 'painted_brick', size: 1.6 },
  oldbrick: { name: 'Old brick', kind: 'wall', tex: 'brick_wall_001', size: 2.2 },
  panels: { name: 'Panels', kind: 'wall', tex: 'wooden_panels', size: 2.0 },
  darkpanel: { name: 'Dark panel', kind: 'wall', tex: 'dark_paneled_wood', size: 2.0 },
  planks: { name: 'Blue planks', kind: 'wall', tex: 'blue_painted_planks', size: 2.0 },
  bamboo: { name: 'Bamboo', kind: 'wall', tex: 'bamboo_wall', size: 2.0 },
  wtile: { name: 'Wall tile', kind: 'wall', tex: 'square_tiled_wall', size: 1.2 },
  subway: { name: 'Subway', kind: 'wall', tex: 'long_white_tiles', size: 1.2 },
  rtile: { name: 'Round tile', kind: 'wall', tex: 'rounded_square_tiled_wall', size: 1.2 },

  herring: { name: 'Herringbone', kind: 'floor', tex: 'herringbone_parquet', size: 2.2 },
  laminate: { name: 'Oak boards', kind: 'floor', tex: 'laminate_floor_02', size: 2.6 },
  diagonal: { name: 'Diagonal', kind: 'floor', tex: 'diagonal_parquet', size: 2.0 },
  parquet: { name: 'Parquet', kind: 'floor', tex: 'rectangular_parquet', size: 2.0 },
  darkwood: { name: 'Dark planks', kind: 'floor', tex: 'dark_wooden_planks', size: 2.6 },
  oldwood: { name: 'Old wood', kind: 'floor', tex: 'old_wood_floor', size: 2.6 },
  planksf: { name: 'Pine planks', kind: 'floor', tex: 'plank_flooring_02', size: 2.6 },
  deck: { name: 'Deck', kind: 'floor', tex: 'wood_floor_deck', size: 2.4 },
  tiles: { name: 'Tiles', kind: 'floor', tex: 'floor_tiles_06', size: 1.6 },
  sqtile: { name: 'Square tile', kind: 'floor', tex: 'square_tiles_02', size: 1.4 },
  terrazzo: { name: 'Terrazzo', kind: 'floor', tex: 'terrazzo_tiles', size: 1.6 },
  marble: { name: 'Marble', kind: 'floor', tex: 'marble_tiles', size: 1.8 },
  terracotta: { name: 'Terracotta', kind: 'floor', tex: 'terracotta_floor_tiles', size: 1.6 },
  greytile: { name: 'Grey tile', kind: 'floor', tex: 'large_grey_tiles', size: 2.0 },
  bluetile: { name: 'Blue tile', kind: 'floor', tex: 'blue_floor_tiles_01', size: 1.4 },
  checker: { name: 'Checker', kind: 'floor', tex: 'checkered_pavement_tiles', size: 1.6 },
  concrete: { name: 'Concrete', kind: 'floor', tex: 'concrete_floor_02', size: 3.0 },
  polished: { name: 'Polished', kind: 'floor', tex: 'brushed_concrete', size: 3.0 },
  worn: { name: 'Worn tile', kind: 'floor', tex: 'worn_tile_floor', size: 1.6 },
  carpet: { name: 'Carpet', kind: 'floor', tex: 'curly_teddy_natural', size: 1.0, rough: 1 },
  grass: { name: 'Grass', kind: 'ground', tex: 'grass_ground', size: 3.0 },
  lawn: { name: 'Lawn', kind: 'ground', tex: 'leafy_grass', size: 3.0 },
  gravel: { name: 'Gravel', kind: 'ground', tex: 'gravel_floor', size: 2.4 },
  patio: { name: 'Patio', kind: 'ground', tex: 'patio_tiles', size: 2.4 },
  pavers: { name: 'Pavers', kind: 'ground', tex: 'herringbone_pavement', size: 2.0 },
  cobble: { name: 'Cobble', kind: 'ground', tex: 'cobblestone_floor_01', size: 2.4 },

  boucle: { name: 'Bouclé', kind: 'fabric', tex: 'curly_teddy_natural', size: 0.45, tint: '#ebe3d5', sheen: 0.55, sheenRough: 0.85 },
  velvet: { name: 'Velvet', kind: 'fabric', tex: 'velour_velvet', size: 0.6, tint: '#9e4a3c', sheen: 1, sheenRough: 0.35 },
  linen: { name: 'Linen', kind: 'fabric', tex: 'rough_linen', size: 0.5, tint: '#d8cebf' },
  jersey: { name: 'Jersey', kind: 'fabric', tex: 'cotton_jersey', size: 0.4, tint: '#c9c2b8' },
  fleece: { name: 'Knit', kind: 'fabric', tex: 'knitted_fleece', size: 0.4, tint: '#d9d2c6' },
  waffle: { name: 'Waffle', kind: 'fabric', tex: 'waffle_pique_cotton', size: 0.4, tint: '#efeae2' },
  terry: { name: 'Terry', kind: 'fabric', tex: 'terry_cloth', size: 0.4, tint: '#f1ece4' },
  cord: { name: 'Corduroy', kind: 'fabric', tex: 'ribbed_corduroy', size: 0.4, tint: '#a8794e' },
  plaid: { name: 'Plaid', kind: 'fabric', tex: 'wool_boucle', size: 0.5 },
  denim: { name: 'Denim', kind: 'fabric', tex: 'denim_fabric', size: 0.5 },
  floral: { name: 'Floral', kind: 'fabric', tex: 'floral_jacquard', size: 0.6 },
  gingham: { name: 'Gingham', kind: 'fabric', tex: 'gingham_check', size: 0.4 },
  tweed: { name: 'Tweed', kind: 'fabric', tex: 'poly_wool_herringbone', size: 0.5 },
  leather: { name: 'Leather', kind: 'fabric', tex: 'brown_leather', size: 0.8, sheen: 0.1, coat: 0.25 },
  wleather: { name: 'White leather', kind: 'fabric', tex: 'leather_white', size: 0.8, sheen: 0.1, coat: 0.25 },

  oak: { name: 'Oak', kind: 'wood', tex: 'oak_veneer_01', size: 1.2 },
  walnut: { name: 'Walnut', kind: 'wood', tex: 'black_walnut_veneer_01', size: 1.2 },
  ash: { name: 'Ash', kind: 'wood', tex: 'ash_veneer', size: 1.2 },
  cherry: { name: 'Cherry', kind: 'wood', tex: 'cherry_veneer', size: 1.2 },
  bamboov: { name: 'Bamboo', kind: 'wood', tex: 'bamboo_veneer', size: 1.2 },
  kitchenwood: { name: 'Butcher block', kind: 'wood', tex: 'kitchen_wood', size: 1.6 },

  matte: { name: 'Matte', kind: 'finish', rough: 0.85 },
  satin: { name: 'Satin', kind: 'finish', rough: 0.45 },
  gloss: { name: 'Gloss', kind: 'finish', rough: 0.12, clear: true },
  metal: { name: 'Metal', kind: 'finish', rough: 0.3, metal: 1 },
  brushed: { name: 'Brushed', kind: 'finish', rough: 0.45, metal: 1 },
  ceramic: { name: 'Ceramic', kind: 'finish', rough: 0.08, clear: true },
  glass: { name: 'Glass', kind: 'finish', rough: 0.02, glass: true },
  emissive: { name: 'Glow', kind: 'finish', rough: 0.5, glow: true },
};

export const PALETTE = [
  '#f7f3ec', '#efe6d6', '#e7d5b9', '#d8bf9a', '#c49a6c', '#9c6b43', '#6e4a31', '#3d2c22',
  '#f4dcd2', '#e9b8a6', '#d98b73', '#c2613f', '#a3452c', '#e8cfd9', '#cf9fb3', '#a8687f',
  '#f3e6b3', '#ecd27a', '#e2b84a', '#c99a2e', '#dfe6c9', '#b9c99a', '#8ea46c', '#5b7a52',
  '#3f5a3c', '#cfe0df', '#9cc2c0', '#5e9893', '#2f6a68', '#d4dceb', '#9fb2d3', '#5c76a8',
  '#33476e', '#e4e4e4', '#bdbdbd', '#8b8b8b', '#5b5b5b', '#353535', '#1e1e1e', '#ffffff',
];

const waiting = new Map();
export const WHITE = new THREE.Color(1, 1, 1);

export function cloneTex(src) {
  const t = src.clone();
  const list = waiting.get(src.source);
  if (list) { t.version = 0; list.push(t); }
  return t;
}

function tex(id, map, srgb, repeat) {
  const key = id + '/' + map;
  let base = texCache.get(key);
  if (!base) {
    base = loader.load(`assets/tex/${id}/${map}.webp`, b => {
      for (const c of waiting.get(b.source) || []) c.needsUpdate = true;
      waiting.delete(b.source);
      onTexLoad();
    });
    waiting.set(base.source, []);
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    base.anisotropy = maxAniso;
    texCache.set(key, base);
  }
  const t = cloneTex(base);
  t.repeat.set(1 / repeat, 1 / repeat);
  return t;
}

export function surfaceMaterial(spec, opts = {}) {
  const s = typeof spec === 'string' ? { m: spec } : (spec || { m: 'paint' });
  const key = JSON.stringify([s.m, s.c || '', opts.side || 0, opts.tag || '']);
  let m = matCache.get(key);
  if (m) return m;
  const def = SURFACES[s.m] || SURFACES.paint;
  const color = new THREE.Color(s.c || def.tint || '#ffffff');
  if (def.glass) {
    m = new THREE.MeshPhysicalMaterial({ color, roughness: def.rough, metalness: 0, transparent: true, opacity: 0.18, envMapIntensity: 1.2, depthWrite: false });
  } else {
    const rough = def.rough ?? (def.kind === 'floor' ? 0.74 : 1);
    if (def.kind === 'fabric') {
      m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0, sheen: def.sheen ?? 0.45, sheenRoughness: def.sheenRough ?? 0.7, clearcoat: def.coat || 0, clearcoatRoughness: 0.55 });
      m.sheenColor.copy(color).lerp(WHITE, 0.35);
    } else m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: def.metal || 0 });
    if (!def.tex && def.kind === 'wall') {
      m.normalMap = tex('white_plaster_02', 'nor', false, 2.4);
      m.normalScale.set(0.45, 0.45);
    }
    if (def.tex) {
      m.map = tex(def.tex, def.tint ? 'neut' : 'diff', true, def.size);
      m.normalMap = tex(def.tex, 'nor', false, def.size);
      m.roughnessMap = tex(def.tex, 'arm', false, def.size);
      m.aoMap = m.roughnessMap;
      m.aoMapIntensity = 0.6;
      m.normalScale.set(0.8, 0.8);
    }
    if (def.glow) { m.emissive = color.clone(); m.emissiveIntensity = 1.4; }
  }
  if (opts.side) m.side = opts.side;
  m.userData.surface = s;
  matCache.set(key, m);
  return m;
}

export const CAP = new THREE.MeshStandardMaterial({ color: 0xf2ede5, roughness: 0.95 });
export const BASE = new THREE.MeshStandardMaterial({ color: 0xe9e1d5, roughness: 0.95 });
export const EARTH = new THREE.MeshStandardMaterial({ color: 0x7a6450, roughness: 1 });
