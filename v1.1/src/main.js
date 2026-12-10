// Gzowo Land: boot and app state (menu <-> editor), menu scene, diorama thumbnails
import * as THREE from 'three';
import { Engine } from './engine/render.js';
import { Sound } from './engine/sound.js';
import { Orbit } from './engine/orbit.js';
import { Space, emptySpace, uid } from './world/space.js';
import { roomsBox } from './world/structure.js';
import { registerItems } from './world/catalog.js';
import { provideImage } from './world/images.js';
import { setTexLoadHook } from './world/materials.js';
import { Menu } from './ui/menu.js';
import { Editor } from './ui/editor.js';
import { Visit } from './ui/visit.js';
import * as net from './net.js';
import * as store from './store.js';

const bootBar = document.querySelector('#boot .boot-bar i');
const progress = v => { bootBar.style.width = Math.round(v * 100) + '%'; };
progress(0.15);

const engine = new Engine(document.getElementById('gl'));
setTexLoadHook(() => engine.requestRender());
const orbit = new Orbit(engine);

const app = {
  engine, orbit,
  ui: document.getElementById('ui'),
  space: null,
  menu: null,
  editor: null,
  visit: null,
};
engine.setQuality(store.settings().gfx || 'high');
app.sound = new Sound(engine);
app.sound.orbit = orbit;
window.gz = app;

const MENU_SHOT = { pos: [3.7, 1.3, 7.1], look: [1.6, 1.05, 1.4], fov: 47, shift: 0.075 };

function menuSpace() {
  const d = emptySpace('Menu');
  const sid = 'Smenu';
  const green = '#4b5639';
  d.env = { time: 17.6, north: 78, weather: 'clear', walls: 'up' };
  d.rooms = [
    { id: 'rL', sid, x: 0, z: 0, w: 6.5, d: 7.5, h: 2.8, floor: { m: 'herring' }, wall: { m: 'paint', c: green }, out: { m: 'plaster', c: '#f2ece2' } },
    { id: 'rG', sid, x: -2, z: -11, w: 12.5, d: 11, h: 2.6, open: true, floor: { m: 'lawn' }, wall: { m: 'paint', c: '#ffffff' }, out: { m: 'plaster', c: '#f2ece2' } },
  ];
  const I = (t, x, z, r = 0, extra = {}) => ({ id: uid('i'), t, p: [x, 0.12, z], r, sid, ...extra });
  const W = (t, x, y, z, r) => ({ id: uid('i'), t, p: [x, y, z], r, sid });
  const C = (t, par, x, y, z, r = 0) => ({ id: uid('i'), t, p: [x, y, z], r, sid, par: par.id });
  const sofa = I('sofa_modern', 0.58, 2.0, Math.PI / 2);
  const table = I('block_table', 1.78, 2.0, Math.PI / 2);
  const media = I('modern_wooden_cabinet', 3.4, 0.4, 0);
  const cab = I('painted_wooden_cabinet', 1.2, 0.44, 0);
  const drum = I('round_wooden_table_02', 4.55, 4.2, 0);
  d.items = [
    I('win_big', 3.4, 0, 0),
    I('win_tall', 6.5, 2.4, Math.PI / 2),
    I('door_wood', 6.5, 5.6, Math.PI / 2),
    I('rug_jute', 1.9, 2.0, Math.PI / 2),
    sofa, table, media, cab, drum,
    I('arc_lamp', 0.3, 3.5, Math.PI),
    W('fancy_picture_frame_01', 0.084, 1.25, 2.0, Math.PI / 2),
    W('wall_clock', 1.2, 1.75, 0.095, 0),
    C('book_encyclopedia_set_01', table, 0.05, 0.4, -0.15, 0.3),
    C('ceramic_vase_02', table, 0.02, 0.4, 0.28),
    C('boombox', media, -0.6, 0.68, 0),
    C('ceramic_vase_04', media, 0.5, 0.68, 0.02),
    C('vintage_electric_kettle', cab, -0.3, 1.18, 0.02, 0.4),
    C('jug_01', cab, 0.32, 1.18, 0.05),
    C('wooden_bowl_01', drum, 0, 0.75, 0),
    I('gallinera_chair', 4.05, 4.85, -2.3),
    I('potted_plant_02', 5.4, 0.6, 0.6),
    I('potted_plant_01', 0.45, 6.6, 0.3),
    I('tree_leafy', 1.7, -3.4, 0.4),
    I('tree_tall', 7.8, -6.2, 2.1),
    I('tree_leafy', 4.6, -9.6, 1.3),
    I('tree_tall', -1.2, -10.2, 0.9),
    I('hedge', 0.2, -7.4, 0), I('hedge', 3.2, -7.4, 0), I('hedge', 6.2, -7.4, 0), I('hedge', 9.2, -7.4, 0),
    I('shrub_03', 1.5, -1.6, 0),
    I('shrub_03', 4.8, -2.4, 1.2),
    I('outdoor_table_chair_set_01', 3.2, -4.2, 0.5),
  ];
  return d;
}

function setSpace(data) {
  if (app.space) app.space.dispose();
  app.space = new Space(engine, data);
  return app.space;
}

function menuCamera(instant) {
  const s = MENU_SHOT;
  const pos = new THREE.Vector3(...s.pos), look = new THREE.Vector3(...s.look), d = pos.clone().sub(look);
  const dist = d.length();
  orbit.goal.target.copy(look);
  Object.assign(orbit.goal, { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y / dist), dist });
  if (instant) { orbit.cur.target.copy(look); Object.assign(orbit.cur, { yaw: orbit.goal.yaw, pitch: orbit.goal.pitch, dist }); }
  engine.setFov(s.fov);
  engine.setShift(s.shift || 0);
}

app.toMenu = (page, focus) => {
  if (app.editor) { app.editor.saveThumb(); app.editor.close(); app.editor = null; }
  if (app.visit) { app.visit.close(); app.visit = null; }
  const sp = setSpace(menuSpace());
  sp.lampBoost = 1.4;
  sp.setCeilings(true);
  sp.setWallMode('up');
  engine.setCanopy(true, 1);
  engine.setShadowRate(20);
  engine.skyLight = 4;
  engine.probeFill = 0.42;
  engine.setExposure(1.85);
  menuCamera(true);
  app.booted = true;
  orbit.auto = 0;
  orbit.sway = 0.018;
  orbit.parallaxAmt = 0.32;
  orbit.enabled = false;
  app.menu = new Menu(app);
  app.menu.open();
  app.sound.setScene('menu', sp);
  if (page === 'explore') app.menu.explore(focus);
  if (location.hash) history.replaceState(null, '', location.pathname);
};

function enterWorld() {
  if (app.menu) { app.menu.close(); app.menu = null; }
  if (app.editor) { app.editor.saveThumb(); app.editor.close(); app.editor = null; }
  if (app.visit) { app.visit.close(); app.visit = null; }
  engine.setPaused(false);
  engine.setCanopy(false);
  engine.setShadowRate(0);
  engine.skyLight = 1.6;
  engine.probeFill = 0.3;
  engine.setExposure(1);
  engine.setFov(30);
  orbit.auto = 0;
  orbit.sway = 0;
  orbit.parallaxAmt = 0;
  orbit.enabled = true;
  engine.setShift(0);
  orbit.parallaxGoal.set(0, 0);
  orbit.parallax.set(0, 0);
}

app.openSpace = data => {
  enterWorld();
  const sp = setSpace(data);
  app.editor = new Editor(app);
  app.editor.open(sp);
  app.sound.setScene('edit', sp);
  history.replaceState(null, '', '#edit/' + data.id);
  localStorage.setItem('gzowoland.last', data.id);
};

app.visitSpace = async (pub, got) => {
  got ||= await net.getSpace(pub.id);
  if (!got) throw new Error('gone');
  if (!pub.n) pub = { id: pub.id, ...((await net.getMeta(pub.id)) || {}) };
  for (const [k, v] of Object.entries(got.imgs || {})) provideImage(k, v);
  enterWorld();
  const sp = setSpace(got.data);
  app.visit = new Visit(app, pub, got.data, got.imgs);
  app.visit.open(sp);
  app.sound.setScene('visit', sp);
  history.replaceState(null, '', '#visit/' + pub.id);
};

app.remix = async (pub, data, imgs) => {
  const d = JSON.parse(JSON.stringify(data));
  d.id = uid('s');
  d.name = ((pub.n || data.name || 'Space') + ' remix').slice(0, 40);
  d.created = d.updated = Date.now();
  d.remix = { id: pub.id, n: pub.n || data.name || '', by: pub.by || '' };
  for (const [k, v] of Object.entries(imgs || {})) if (!(await store.getImage(k))) await store.putImage(k, { url: v.url, a: v.a, t: Date.now() });
  await store.saveSpace(d);
  app.openSpace(d);
  app.editor.toast('Remixed into My Spaces');
};

app.createSpace = name => {
  const d = emptySpace(name);
  app.openSpace(d);
  app.editor.save();
};

function shootCutout(sp) {
  const cam = engine.camera;
  const saved = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, shift: engine.shift, mode: sp.wallMode };
  const rooms = sp.data.rooms;
  const box = rooms.length ? roomsBox(rooms, 0.2) : new THREE.Box3().setFromObject(sp.itemsG);
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2));
  box.max.y = Math.max(box.max.y, 2.9);
  const c = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2;
  const fov = 22, yaw = 0.78, pitch = 0.6;
  const dist = r / Math.sin(THREE.MathUtils.degToRad(fov / 2)) * 0.98;
  engine.shift = 0;
  cam.clearViewOffset();
  cam.fov = fov;
  cam.updateProjectionMatrix();
  cam.position.set(c.x + dist * Math.cos(pitch) * Math.sin(yaw), c.y + dist * Math.sin(pitch), c.z + dist * Math.cos(pitch) * Math.cos(yaw));
  cam.lookAt(c);
  cam.updateMatrixWorld();
  sp.wallMode = 'cut';
  sp.updateCutaway(true);
  const url = engine.cutout(960, 720);
  cam.position.copy(saved.pos);
  cam.quaternion.copy(saved.q);
  cam.fov = saved.fov;
  engine.shift = saved.shift;
  engine.resize();
  sp.wallMode = saved.mode;
  sp.updateCutaway(true);
  engine.render();
  return url;
}

app.saveCutout = async sp => {
  const url = shootCutout(sp);
  await store.putThumb('c2:' + sp.data.id, url);
  return url;
};

app.renderCutout = async data => {
  const host = app.space;
  const env = { ...engine.env };
  const look = { exposure: engine.exposure, skyLight: engine.skyLight, probeFill: engine.probeFill };
  engine.skyLight = 1.6;
  engine.probeFill = 0.3;
  engine.exposure = 1;
  const bounds = engine.bounds.clone();
  const canopy = engine.canopy.visible;
  if (host) host.root.visible = false;
  engine.canopy.visible = false;
  const sp = new Space(engine, data);
  await sp.whenReady(9000);
  await new Promise(r => setTimeout(r, 120));
  sp.updateLamps();
  engine.bakeProbe();
  const url = shootCutout(sp);
  sp.dispose();
  if (host) { host.root.visible = true; host._lampsDirty = true; host.updateProbe(); }
  engine.canopy.visible = canopy;
  Object.assign(engine, look);
  engine.setEnv(env);
  engine.fitShadow(bounds);
  await store.putThumb('c2:' + data.id, url);
  return url;
};

async function boot() {
  try {
    const r = await fetch('assets/catalog.json', { cache: 'no-cache' });
    if (r.ok) registerItems(await r.json());
  } catch (e) { /* catalog optional during development */ }
  progress(0.6);
  const m = location.hash.match(/^#edit\/(\w+)/), v = location.hash.match(/^#visit\/([a-z0-9]+)/);
  const saved = m && await store.loadSpace(m[1]);
  if (saved) app.openSpace(saved);
  else if (v) { try { await app.visitSpace({ id: v[1] }); } catch (e) { app.toMenu('explore'); } }
  else app.toMenu();
  progress(1);
  setTimeout(() => document.getElementById('boot').classList.add('gone'), 350);
}
boot();
