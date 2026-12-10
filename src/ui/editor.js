// Gzowo Land: build mode (dock catalog, placing and snapping structures, items, selection, undo)
import * as THREE from 'three';
import { icon, h } from './icons.js';
import { CATEGORIES, itemsIn, itemDef, buildItem } from '../world/catalog.js';
import { importImage, listImages, imageSize, STYLES } from '../world/images.js';
import { TEMPLATES } from '../world/templates.js';
import { G, FLOOR_Y, T, wallSegments } from '../world/structure.js';
import { SURFACES, PALETTE } from '../world/materials.js';
import { uid } from '../world/space.js';
import { FX, outlineRects, outlineBox } from './fx.js';
import { Gizmo } from './gizmo.js';
import { openAtmos, openShare, PhotoMode } from './studio.js';
import { Walk } from './walk.js';
import { stationName, nextStation } from '../engine/sound.js';
import * as store from '../store.js';

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const clone = o => JSON.parse(JSON.stringify(o));
const snap = (v, s = G) => Math.round(v / s) * s;
const LIFT = 0.55;
const STEP = Math.PI / 12;
const V3 = THREE.Vector3;
const worldYaw = o => new THREE.Euler().setFromQuaternion(o.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
const r4 = v => +v.toFixed(4);

function overlaps(a, b) {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.01;
}

export class Editor {
  constructor(app) {
    this.app = app;
    this.e = app.engine;
    this.orbit = app.orbit;
    this.fx = new FX(this.e);
    this.sel = null;
    this.mode = null;
    this.drag = null;
    this.down = null;
    this.hist = [];
    this.hi = -1;
    this.cat = 'build';
    this._down = this.onDown.bind(this);
    this._move = this.onMove.bind(this);
    this._up = this.onUp.bind(this);
    this._key = this.onKey.bind(this);
    this._keyUp = e => this.orbit.keys.delete(e.key.toLowerCase());
  }

  // lifecycle -----------------------------------------------------------
  open(space) {
    this.space = space;
    this.hist = [space.snapshot()];
    this.hi = 0;
    this.buildUI();
    this.e.canvas.addEventListener('pointerdown', this._down);
    addEventListener('pointermove', this._move);
    addEventListener('pointerup', this._up);
    addEventListener('keydown', this._key);
    addEventListener('keyup', this._keyUp);
    this._dragOver = e => { if ([...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) e.preventDefault(); };
    this._drop = e => { const f = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); this.addImage(f); } };
    addEventListener('dragover', this._dragOver);
    addEventListener('drop', this._drop);
    this._tick = this.e.addTicker(dt => this.tick(dt));
    this.gizmo = new Gizmo(this.e);
    this.photo = new PhotoMode(this);
    this.walk = new Walk(this);
    space.onItemReady = id => this.onItemReady(id);
    this.orbit.frame(space.bounds(), { pad: 1.1, yaw: 0.78, pitch: 0.62 });
    this.setCat(space.data.rooms.length ? 'seating' : 'build');
    this.updateUndo();
    this.hint(space.data.rooms.length ? '' : 'Start with a structure, or drop anything straight into the void');
  }

  close() {
    this.walk && this.walk.close();
    this.photo && this.photo.close();
    this.cancelMode();
    this.select(null);
    this.e.canvas.removeEventListener('pointerdown', this._down);
    removeEventListener('pointermove', this._move);
    removeEventListener('pointerup', this._up);
    removeEventListener('keydown', this._key);
    removeEventListener('keyup', this._keyUp);
    removeEventListener('dragover', this._dragOver);
    removeEventListener('drop', this._drop);
    this._tick && this._tick();
    this.gizmo && this.gizmo.dispose();
    this.gizmo = null;
    this.e.canvas.style.cursor = '';
    this.root && this.root.remove();
    this.orbit.keys.clear();
  }

  // UI ------------------------------------------------------------------
  buildUI() {
    const ui = this.app.ui;
    this.root = h(`<div class="editor"></div>`);
    ui.append(this.root);
    const top = h(`<div class="card topl pop">
      <button class="ibtn" data-a="back">${icon('back')}<span class="tip below">Menu</span></button>
      <div class="name" contenteditable="true" spellcheck="false"></div>
      <span class="state">Saved</span>
    </div>`);
    this.nameEl = top.querySelector('.name');
    this.nameEl.textContent = this.space.data.name;
    this.nameEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.nameEl.blur(); } e.stopPropagation(); });
    this.nameEl.addEventListener('blur', () => {
      const n = this.nameEl.textContent.trim().slice(0, 40) || 'My Space';
      this.nameEl.textContent = n;
      if (n !== this.space.data.name) { this.space.data.name = n; this.commit(); }
    });
    this.stateEl = top.querySelector('.state');
    top.querySelector('[data-a=back]').onclick = () => this.app.toMenu();
    this.root.append(top);

    const tr = h(`<div class="card topr pop">
      <button class="ibtn" data-a="undo">${icon('undo')}<span class="tip below">Undo  ⌘Z</span></button>
      <button class="ibtn" data-a="redo">${icon('redo')}<span class="tip below">Redo  ⇧⌘Z</span></button>
      <div class="sep"></div>
      <button class="ibtn" data-a="atmos">${icon('sun')}<span class="tip below">Light & weather</span></button>
      <button class="ibtn" data-a="photo">${icon('camera')}<span class="tip below">Photo mode</span></button>
      <button class="ibtn" data-a="walk">${icon('walk')}<span class="tip below">Walk around</span></button>
      <button class="ibtn" data-a="walls">${icon('walls')}<span class="tip below">Walls</span></button>
      <div class="sep"></div>
      <button class="ibtn" data-a="share">${icon('share')}<span class="tip below">Share</span></button>
    </div>`);
    tr.querySelector('[data-a=undo]').onclick = () => this.undo();
    tr.querySelector('[data-a=redo]').onclick = () => this.redo();
    tr.querySelector('[data-a=walls]').onclick = () => this.cycleWalls();
    tr.querySelector('[data-a=atmos]').onclick = () => (this.panel && this.panel.classList.contains('atmos') ? this.closePanel() : openAtmos(this));
    tr.querySelector('[data-a=share]').onclick = () => (this.panel && this.panel.classList.contains('share') ? this.closePanel() : openShare(this));
    tr.querySelector('[data-a=walk]').onclick = () => (this.walk.on ? this.walk.close() : this.walk.open());
    tr.querySelector('[data-a=photo]').onclick = () => (this.photo.on ? this.photo.close() : this.photo.open());
    this.topr = tr;
    this.root.append(tr);
    this.updateWallsBtn();

    const dock = h(`<div class="card dock pop"><div class="tabs"></div><div class="tray"></div></div>`);
    this.dock = dock;
    const tabs = dock.querySelector('.tabs');
    for (const c of CATEGORIES) {
      const b = h(`<button class="tab" data-c="${c.id}">${icon(c.icon)}<span>${c.name}</span></button>`);
      b.onclick = () => this.setCat(c.id);
      tabs.append(b);
    }
    this.tray = dock.querySelector('.tray');
    this.tray.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { this.tray.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    this.root.append(dock);

    this.tool = h(`<div class="card ftool hide"></div>`);
    this.root.append(this.tool);
    this.hintEl = h(`<div class="card hint hide"></div>`);
    this.root.append(this.hintEl);
  }

  setCat(id) {
    this.cat = id;
    for (const b of this.dock.querySelectorAll('.tab')) b.classList.toggle('on', b.dataset.c === id);
    const tray = this.tray;
    tray.innerHTML = '';
    tray.scrollLeft = 0;
    if (id === 'build') {
      for (const [k, t] of Object.entries(TEMPLATES)) {
        const b = h(`<button class="tile"><div class="th">${icon(t.icon)}</div><div class="lb">${t.name}</div></button>`);
        b.onclick = () => this.startStruct(k);
        tray.append(b);
      }
      return;
    }
    if (id === 'images') { this.imageTray(); return; }
    const list = itemsIn(id);
    if (!list.length) {
      tray.append(h(`<div style="padding:30px 18px;color:var(--ink-3);font-weight:700">Coming soon</div>`));
      return;
    }
    for (const d of list) {
      const th = d.thumb ? `<img src="${d.thumb}" alt="" loading="lazy">` : icon(d.icon || (d.cut ? (d.cut.sill > 0 ? 'window' : 'door') : 'sparkle'));
      const b = h(`<button class="tile" title="${d.name}"><div class="th">${th}</div><div class="lb">${d.name}</div></button>`);
      b.onclick = () => this.startItem(d.id);
      tray.append(b);
    }
  }

  async imageTray() {
    const tray = this.tray;
    this.imgMode ||= 'img_wall';
    const seg = h(`<div class="tseg"><button data-m="img_wall">${icon('frame')}<span>Wall</span></button><button data-m="img_stand">${icon('image')}<span>Desk</span></button></div>`);
    for (const b of seg.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.m === this.imgMode);
      b.onclick = () => { this.imgMode = b.dataset.m; this.setCat('images'); };
    }
    tray.append(seg);
    const up = h(`<button class="tile up"><div class="th">${icon('upload')}</div><div class="lb">Add image</div></button>`);
    up.onclick = () => this.pickImage();
    tray.append(up);
    const list = await listImages();
    if (this.cat !== 'images') return;
    if (!list.length) tray.append(h(`<div class="tray-note">Drop a photo anywhere, or add one here. It stays on this device.</div>`));
    for (const im of list) {
      const b = h(`<button class="tile img"><div class="th"><img src="${im.url}" alt=""></div><div class="lb">${im.a >= 1.2 ? 'Landscape' : im.a <= 0.83 ? 'Portrait' : 'Square'}</div></button>`);
      b.onclick = () => this.placeImage(im);
      tray.append(b);
    }
  }

  pickImage() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = () => { if (inp.files[0]) this.addImage(inp.files[0]); };
    inp.click();
  }

  async addImage(file) {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const im = await importImage(file);
      if (this.cat === 'images') this.setCat('images'); else this.setCat('images');
      this.placeImage(im);
    } catch (err) {
      console.warn(err);
      this.toast('That image could not be opened');
    }
  }

  placeImage(im) {
    this.startItem(this.imgMode || 'img_wall', { img: im.id, opt: { a: +(+im.a).toFixed(4), style: 'frame' } });
  }

  hint(text) {
    this.hintEl.innerHTML = text;
    this.hintEl.classList.toggle('hide', !text);
  }

  toast(text) {
    const t = h(`<div class="card toast">${text}</div>`);
    this.root.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  // history -------------------------------------------------------------
  commit() {
    const snapData = this.space.snapshot();
    snapData.items = snapData.items.filter(i => i.id !== 'ghost');
    this.hist = this.hist.slice(0, this.hi + 1);
    this.hist.push(snapData);
    if (this.hist.length > 80) this.hist.shift();
    this.hi = this.hist.length - 1;
    this.updateUndo();
    this.save();
  }

  undo() { if (this.hi > 0) { this.hi--; this.restore(); } }
  redo() { if (this.hi < this.hist.length - 1) { this.hi++; this.restore(); } }

  restore() {
    this.cancelMode();
    this.select(null);
    const d = clone(this.hist[this.hi]);
    this.space.data = d;
    this.space.rebuild();
    this.space.syncItems();
    this.nameEl.textContent = d.name;
    this.updateUndo();
    this.save();
  }

  updateUndo() {
    this.topr.querySelector('[data-a=undo]').disabled = this.hi <= 0;
    this.topr.querySelector('[data-a=redo]').disabled = this.hi >= this.hist.length - 1;
  }

  save() {
    this.stateEl.textContent = 'Saving…';
    clearTimeout(this._saveT);
    this._saveT = setTimeout(async () => {
      const d = this.space.snapshot();
      d.items = d.items.filter(i => i.id !== 'ghost');
      d.updated = Date.now();
      await store.saveSpace(d);
      this.stateEl.textContent = 'Saved';
      clearTimeout(this._thumbT);
      this._thumbT = setTimeout(() => this.saveThumb(), 1500);
    }, 600);
  }

  saveThumb() {
    if (this.mode || this.drag) return;
    const hidden = [this.sel?.outline, this.gizmo?.root].filter(Boolean);
    const vis = hidden.map(o => o.visible);
    for (const o of hidden) o.visible = false;
    this.app.saveCutout(this.space);
    hidden.forEach((o, i) => { o.visible = vis[i]; });
    this.e.requestRender();
  }

  async freshCover() {
    this.cancelMode();
    const hidden = [this.sel?.outline, this.gizmo?.root].filter(Boolean);
    const vis = hidden.map(o => o.visible);
    for (const o of hidden) o.visible = false;
    const url = await this.app.saveCutout(this.space);
    hidden.forEach((o, i) => { o.visible = vis[i]; });
    this.e.requestRender();
    return url;
  }

  // walls ---------------------------------------------------------------
  cycleWalls() {
    const order = ['cut', 'up', 'down'];
    const m = order[(order.indexOf(this.space.wallMode) + 1) % 3];
    this.space.setWallMode(m);
    this.updateWallsBtn();
    this.toast({ cut: 'Walls: cutaway', up: 'Walls: up', down: 'Walls: down' }[m]);
    this.save();
  }

  updateWallsBtn() {
    const b = this.topr.querySelector('[data-a=walls]');
    b.innerHTML = icon(this.space.wallMode === 'down' ? 'wallsdown' : 'walls') + `<span class="tip below">Walls: ${this.space.wallMode === 'cut' ? 'cutaway' : this.space.wallMode}</span>`;
  }

  // picking -------------------------------------------------------------
  setRay(e) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, this.e.camera);
  }

  pick(e, opts = {}) {
    this.setRay(e);
    const sp = this.space;
    const targets = [];
    if (!opts.noItems) targets.push(sp.itemsG);
    if (!opts.noWalls && sp.walls) targets.push(sp.walls);
    if (sp.floors) targets.push(sp.floors);
    const hits = ray.intersectObjects(targets, true);
    for (const hit of hits) {
      let o = hit.object, ok = !o.userData.ghost;
      for (let p = o; p; p = p.parent) if (!p.visible) { ok = false; break; }
      if (!ok) continue;
      if (opts.skip && opts.skip(hit)) continue;
      for (let p = o; p; p = p.parent) {
        if (p.userData.kind === 'item') {
          let top = p;
          for (let q = p.parent; q; q = q.parent) if (q.userData.kind === 'item' && itemDef(sp.item(q.userData.id)?.t)?.group) top = q;
          return { kind: 'item', id: top.userData.id, hit, obj: top };
        }
        if (p.userData.kind === 'floor') return { kind: 'floor', room: p.userData.room, hit };
        if (p.userData.kind === 'wall') return { kind: 'wall', run: p.userData.run, hit };
      }
    }
    return null;
  }

  groundPoint(e, y = 0) { return this.orbit.pointOnPlane(e.clientX, e.clientY, y); }

  // input ---------------------------------------------------------------
  onDown(e) {
    this.orbit.lastMoved = 0;
    if (e.button === 2 || e.button === 1) { this.orbit.begin(e, 'pan'); return; }
    if (this.walk && this.walk.on) return;
    if (e.button !== 0) return;
    if (this.photo && this.photo.on) { this.orbit.begin(e, 'orbit'); return; }
    if (this.mode) { this.placeCommit(e); return; }
    if (this.gizmo && this.gizmo.visible) {
      this.setRay(e);
      const hnd = this.gizmo.hit(ray);
      if (hnd) { this.beginGizmo(hnd, e); return; }
    }
    const p = this.pick(e);
    this.down = { x: e.clientX, y: e.clientY, pick: p, t: performance.now(), shift: e.shiftKey };
    if (p && p.kind === 'item') {
      const it = this.space.item(p.id);
      if (this.sel && this.sel.type === 'multi' && this.sel.ids.includes(p.id) && !e.shiftKey) { this.down.dragMulti = true; return; }
      if (it && !it.lock && !e.shiftKey) { this.down.dragItem = p.id; return; }
      if (e.shiftKey) return;
    }
    if (p && p.kind === 'floor' && this.sel && this.sel.type === 'struct' && this.sel.sid === p.room.sid) {
      this.down.dragStruct = p.room.sid;
      return;
    }
    this.orbit.begin(e, 'orbit');
  }

  onMove(e) {
    this.lastPointer = e;
    if (this.mode) { this.placeMove(e); return; }
    if (this.drag && this.drag.kind === 'gizmo') { this.gizmoMove(e); return; }
    const d = this.down;
    if (d && !this.drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      if (d.dragMulti) this.beginMultiDrag(e);
      else if (d.dragItem) { this.select({ type: 'item', id: d.dragItem }); this.beginItemDrag(d.dragItem, e); }
      else if (d.dragStruct) this.beginStructDrag(d.dragStruct, e);
    }
    if (this.drag) { this.dragMove(e); return; }
    if (!d && this.gizmo && this.gizmo.visible && e.target === this.e.canvas) {
      this.setRay(e);
      const hnd = this.gizmo.hit(ray);
      this.gizmo.setHover(hnd);
      this.e.canvas.style.cursor = hnd ? 'grab' : '';
    }
  }

  onUp(e) {
    const d = this.down;
    this.down = null;
    if (this.drag && this.drag.kind === 'gizmo') { this.gizmoEnd(); return; }
    if (this.drag) { this.dragEnd(e); return; }
    if (!d || this.orbit.lastMoved > 6) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    const p = d.pick;
    if (!p) { if (!d.shift) this.select(null); return; }
    if (p.kind === 'item' && d.shift) this.toggleMulti(p.id);
    else if (p.kind === 'item') this.select({ type: 'item', id: p.id });
    else if (p.kind === 'floor') this.select({ type: 'struct', sid: p.room.sid, room: p.room });
    else if (p.kind === 'wall') this.selectWall(p);
  }

  onKey(e) {
    const tag = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.isContentEditable);
    if (tag) return;
    const k = e.key.toLowerCase();
    const mod = e.metaKey || e.ctrlKey;
    if (this.photo && this.photo.on) {
      if (k === 'escape') this.photo.close();
      else if ('wasdqe'.includes(k) && k.length === 1 && !mod) this.orbit.keys.add(k);
      return;
    }
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && k === 'd') { e.preventDefault(); this.duplicate(); return; }
    if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? this.ungroup() : this.groupSel(); return; }
    if (k === 'escape') { if (this.mode) this.cancelMode(); else this.select(null); return; }
    if (k === 'delete' || k === 'backspace') { this.remove(); return; }
    if (k === 'r') { this.rotate(e.shiftKey ? -1 : 1); return; }
    if ('wasdqe'.includes(k) && k.length === 1 && !mod) this.orbit.keys.add(k);
  }

  // selection -----------------------------------------------------------
  select(sel) {
    if (this.sel && this.sel.outline) { this.sel.outline.removeFromParent(); }
    this.sel = sel;
    this.closePanel();
    if (!sel) { this.tool.classList.add('hide'); this.gizmo && this.gizmo.hide(); this.e.canvas.style.cursor = ''; return; }
    this.refreshOutline();
    this.buildToolbar();
  }

  refreshOutline() {
    const sel = this.sel;
    if (!sel) return;
    if (sel.outline) sel.outline.removeFromParent();
    if (sel.type === 'struct') {
      sel.outline = outlineRects(this.space.structRooms(sel.sid), FLOOR_Y + 0.015);
      this.e.overlay.add(sel.outline);
    } else if (sel.type === 'item') {
      const b = this.itemBox(sel.id);
      if (b) { sel.outline = outlineBox(b); this.e.overlay.add(sel.outline); }
    } else if (sel.type === 'multi') {
      sel.outline = new THREE.Group();
      sel.outline.userData.noPick = true;
      for (const id of sel.ids) { const b = this.itemBox(id); if (b) sel.outline.add(outlineBox(b)); }
      this.e.overlay.add(sel.outline);
    } else if (sel.type === 'wall') {
      const r = sel.run, lc = r.line * G;
      const b = r.axis === 'x' ? new THREE.Box3(new THREE.Vector3(r.start, 0, lc - 0.07), new THREE.Vector3(r.end, FLOOR_Y + r.h, lc + 0.07))
        : new THREE.Box3(new THREE.Vector3(lc - 0.07, 0, r.start), new THREE.Vector3(lc + 0.07, FLOOR_Y + r.h, r.end));
      sel.outline = outlineBox(b);
      this.e.overlay.add(sel.outline);
    }
    this.updateGizmo();
    this.e.requestRender();
  }

  itemBox(id) {
    const o = this.space.objs.get(id);
    const it = this.space.item(id);
    if (!o || !it) return null;
    const b = new THREE.Box3().setFromObject(itemDef(it.t)?.group ? o : o.getObjectByName('body'));
    return b.isEmpty() ? null : b;
  }

  updateGizmo() {
    const g = this.gizmo;
    if (!g) return;
    const s = this.sel;
    const it = s && s.type === 'item' ? this.space.item(s.id) : null;
    const def = it && itemDef(it.t);
    const o = it && this.space.objs.get(it.id);
    if (!it || !def || !o || it.lock || def.cut || this.mode || (this.drag && this.drag.kind !== 'gizmo')) { g.hide(); return; }
    const box = this.itemBox(it.id);
    if (!box) { g.hide(); return; }
    const wp = o.getWorldPosition(new V3());
    const size = this.sizeOf(it, def), sc = def.group ? [1, 1, 1] : (it.s || [1, 1, 1]);
    const radius = def.group ? Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2 + 0.12 : Math.hypot(size[0] * sc[0], size[2] * sc[2]) / 2 + 0.12;
    const cands = [];
    if (def.group) for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]]) cands.push(new V3(x, box.max.y, z));
    else {
      const body = o.getObjectByName('body');
      body.updateWorldMatrix(true, false);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cands.push(new V3(x * size[0] / 2, size[1], z * size[2] / 2).applyMatrix4(body.matrixWorld));
    }
    let corner = null, best = -Infinity;
    for (const v of cands) {
      const q = v.clone().project(this.e.camera);
      const score = q.x - (Math.abs(q.x) > 0.9 || Math.abs(q.y) > 0.82 ? 10 : 0);
      if (score > best) { best = score; corner = v; }
    }
    const wall = def.mount === 'wall';
    const R = this.drag && this.drag.kind === 'gizmo' && this.drag.R ? this.drag.R : radius;
    const right = new V3().setFromMatrixColumn(this.e.camera.matrixWorld, 0).setY(0).normalize();
    const side = wall ? new V3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2) : new V3(wp.x - right.x * (R + 0.06), box.min.y, wp.z - right.z * (R + 0.06));
    g.place({
      center: new V3(wp.x, box.min.y, wp.z),
      radius: R,
      top: side,
      corner, yaw: worldYaw(o),
      ring: !wall, lift: def.mount === 'floor', scale: !def.group,
    });
  }

  sizeOf(it, def) {
    if (def.group) {
      const b = this.itemBox(it.id);
      if (b) { const s = b.getSize(new V3()); return [s.x, s.y, s.z]; }
      return [1, 1, 1];
    }
    if (def.img) return imageSize(it);
    if (def.run) return [(it.opt && it.opt.w) || def.size[0], def.size[1], def.size[2]];
    return def.size || [0.5, 0.5, 0.5];
  }

  // gizmo drags -----------------------------------------------------------
  beginGizmo(handle, e) {
    const it = this.space.item(this.sel.id);
    const def = itemDef(it.t);
    const cam = this.e.camera, g = this.gizmo;
    const d = { kind: 'gizmo', handle, id: it.id, start: clone(it), def, x: e.clientX, y: e.clientY, R: g.radius };
    if (handle === 'ring') {
      d.c = g.center.clone();
      const p = this.orbit.pointOnPlane(e.clientX, e.clientY, d.c.y);
      d.a0 = p ? Math.atan2(p.x - d.c.x, p.z - d.c.z) : 0;
      d.prevA = d.a0;
      d.acc = 0;
    } else if (handle === 'lift') {
      const a = g.lift.position.clone().project(cam), b = g.lift.position.clone().add(new V3(0, 1, 0)).project(cam);
      d.v = [(b.x - a.x) * innerWidth / 2, -(b.y - a.y) * innerHeight / 2];
    } else {
      const c = (this.itemBox(it.id) || new THREE.Box3()).getCenter(new V3()).project(cam);
      d.cs = [(c.x * 0.5 + 0.5) * innerWidth, (-c.y * 0.5 + 0.5) * innerHeight];
      d.d0 = Math.max(12, Math.hypot(e.clientX - d.cs[0], e.clientY - d.cs[1]));
      d.kids = this.space.data.items.filter(i => i.par === it.id).map(i => ({ id: i.id, p: i.p.slice() }));
    }
    this.drag = d;
    g.setActive(handle);
    this.e.canvas.style.cursor = 'grabbing';
    this.tool.classList.add('hide');
    this.closePanel();
  }

  gizmoMove(e) {
    const d = this.drag;
    const it = this.space.item(d.id);
    if (!it) return;
    if (d.handle === 'ring') {
      const p = this.orbit.pointOnPlane(e.clientX, e.clientY, d.c.y);
      if (!p) return;
      const a = Math.atan2(p.x - d.c.x, p.z - d.c.z);
      let da = a - d.prevA;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      d.acc += da;
      d.prevA = a;
      let r = (d.start.r || 0) + d.acc;
      if (!e.shiftKey) r = Math.round(r / STEP) * STEP;
      it.r = +r.toFixed(5);
      const deg = ((Math.round(r * 180 / Math.PI) % 360) + 360) % 360;
      this.hint(`${deg}° · <span class="kbd">⇧</span> free`);
    } else if (d.handle === 'lift') {
      const L = d.v[0] * d.v[0] + d.v[1] * d.v[1] || 1;
      const m = ((e.clientX - d.x) * d.v[0] + (e.clientY - d.y) * d.v[1]) / L;
      let lift = Math.min(4, Math.max(0, (d.start.lift || 0) + m));
      if (!e.shiftKey) lift = Math.round(lift / 0.02) * 0.02;
      if (lift > 0.001) it.lift = +lift.toFixed(3); else delete it.lift;
      it.p[1] = r4(d.start.p[1] - (d.start.lift || 0) + lift);
      this.hint(`Lifted ${Math.round(lift * 100)} cm · <span class="kbd">⇧</span> fine`);
    } else {
      const dist = Math.hypot(e.clientX - d.cs[0], e.clientY - d.cs[1]);
      const s0 = d.start.s || [1, 1, 1];
      const base = Math.max(...s0);
      let target = Math.min(5, Math.max(0.2, base * dist / d.d0));
      if (!e.shiftKey) target = Math.round(target / 0.05) * 0.05;
      const f = target / base;
      it.s = s0.map(v => +(v * f).toFixed(3));
      if (it.s.every(v => Math.abs(v - 1) < 1e-3)) delete it.s;
      for (const k of d.kids) {
        const kid = this.space.item(k.id);
        if (kid) { kid.p = k.p.map(v => r4(v * f)); this.space.syncItem(kid); }
      }
      this.hint(`${Math.round(target * 100)}% · <span class="kbd">⇧</span> free`);
    }
    this.space.syncItem(it);
    this.refreshOutline();
  }

  gizmoEnd() {
    const d = this.drag;
    this.drag = null;
    this.gizmo.setActive(null);
    this.e.canvas.style.cursor = '';
    this.hint('');
    this.refreshOutline();
    this.buildToolbar();
    if (JSON.stringify(this.space.item(d.id)) !== JSON.stringify(d.start)) {
      if (d.def.light) this.space._lampsDirty = true;
      this.commit();
      this.app.sound && this.app.sound.play('tick');
    }
  }

  // multi-select and groups ------------------------------------------------
  toggleMulti(id) {
    let ids = this.sel && this.sel.type === 'multi' ? this.sel.ids.slice() : this.sel && this.sel.type === 'item' ? [this.sel.id] : [];
    ids = ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id);
    if (!ids.length) this.select(null);
    else if (ids.length === 1) this.select({ type: 'item', id: ids[0] });
    else this.select({ type: 'multi', ids });
  }

  topLevel(ids) {
    const set = new Set(ids);
    return ids.filter(id => {
      for (let it = this.space.item(id); it && it.par; it = this.space.item(it.par)) if (set.has(it.par)) return false;
      return true;
    });
  }

  beginMultiDrag(e) {
    const d = this.down;
    const ids = this.topLevel(this.sel.ids).filter(id => { const it = this.space.item(id); return it && !it.lock && !itemDef(it.t)?.cut; });
    if (!ids.length) return;
    const y = d.pick && d.pick.hit ? d.pick.hit.point.y : FLOOR_Y;
    const p0 = this.orbit.pointOnPlane(d.x, d.y, y);
    if (!p0) return;
    this.itemsWorld();
    const members = ids.map(id => ({ id, start: clone(this.space.item(id)), w: this.space.objs.get(id).getWorldPosition(new V3()) }));
    this.drag = { kind: 'multi', y, p0, members };
    this.tool.classList.add('hide');
  }

  itemsWorld() { this.space.itemsG.updateMatrixWorld(true); }

  multiMove(e) {
    const d = this.drag;
    const p = this.orbit.pointOnPlane(e.clientX, e.clientY, d.y);
    if (!p) return;
    let dx = p.x - d.p0.x, dz = p.z - d.p0.z;
    if (!e.shiftKey) { dx = Math.round(dx / 0.02) * 0.02; dz = Math.round(dz / 0.02) * 0.02; }
    this.itemsWorld();
    for (const m of d.members) {
      const it = this.space.item(m.id);
      const w = m.w.clone().add(new V3(dx, 0, dz));
      if (it.par && this.space.objs.get(it.par)) {
        const kids = this.space.objs.get(it.par).getObjectByName('kids');
        const lp = kids.worldToLocal(w);
        it.p = [r4(lp.x), m.start.p[1], r4(lp.z)];
      } else it.p = [r4(w.x), m.start.p[1], r4(w.z)];
      this.space.syncItem(it);
    }
    this.refreshOutline();
  }

  groupSel() {
    const s = this.sel;
    if (!s || s.type !== 'multi') { if (s && s.type === 'item') this.toast('Shift-click more things to group them'); return; }
    const items = this.topLevel(s.ids).map(id => this.space.item(id)).filter(it => it && !itemDef(it.t)?.cut);
    if (items.length < 2) return;
    this.itemsWorld();
    const pars = new Set(items.map(i => i.par || null));
    const commonPar = pars.size === 1 ? [...pars][0] : null;
    const box = new THREE.Box3();
    const worlds = items.map(it => {
      const o = this.space.objs.get(it.id);
      box.expandByObject(o);
      return { it, w: o.getWorldPosition(new V3()), yaw: worldYaw(o) };
    });
    const gw = new V3((box.min.x + box.max.x) / 2, Math.min(...worlds.map(x => x.w.y)), (box.min.z + box.max.z) / 2);
    const g = { id: uid('g'), t: 'group', p: [r4(gw.x), r4(gw.y), r4(gw.z)], r: 0, sid: items[0].sid ?? null };
    if (commonPar && this.space.objs.get(commonPar)) {
      const kids = this.space.objs.get(commonPar).getObjectByName('kids');
      const lp = kids.worldToLocal(gw.clone());
      g.p = [r4(lp.x), r4(lp.y), r4(lp.z)];
      g.par = commonPar;
    }
    const at = Math.min(...items.map(it => this.space.data.items.indexOf(it)));
    this.space.data.items.splice(at, 0, g);
    this.space.syncItem(g);
    this.itemsWorld();
    const gk = this.space.objs.get(g.id).getObjectByName('kids');
    const gy = worldYaw(gk);
    for (const { it, w, yaw } of worlds) {
      const lp = gk.worldToLocal(w.clone());
      it.par = g.id;
      it.p = [r4(lp.x), r4(lp.y), r4(lp.z)];
      it.r = +(yaw - gy).toFixed(5);
    }
    this.space.syncItems();
    this.select({ type: 'item', id: g.id });
    this.commit();
    this.toast(`Grouped ${items.length} things`);
  }

  ungroup() {
    const s = this.sel;
    const g = s && s.type === 'item' ? this.space.item(s.id) : null;
    if (!g || !itemDef(g.t)?.group) return;
    this.itemsWorld();
    const pk = g.par && this.space.objs.get(g.par) ? this.space.objs.get(g.par).getObjectByName('kids') : null;
    const py = pk ? worldYaw(pk) : 0;
    const members = this.space.data.items.filter(i => i.par === g.id);
    for (const m of members) {
      const o = this.space.objs.get(m.id);
      const w = o.getWorldPosition(new V3()), yaw = worldYaw(o);
      if (pk) { const lp = pk.worldToLocal(w); m.par = g.par; m.p = [r4(lp.x), r4(lp.y), r4(lp.z)]; m.r = +(yaw - py).toFixed(5); }
      else { m.par = null; m.p = [r4(w.x), r4(w.y), r4(w.z)]; m.r = +yaw.toFixed(5); }
      if (g.lift) m.lift = +((m.lift || 0) + g.lift).toFixed(3);
    }
    this.space.data.items = this.space.data.items.filter(i => i.id !== g.id);
    this.space.syncItems();
    this.select(members.length > 1 ? { type: 'multi', ids: members.map(m => m.id) } : null);
    this.commit();
  }

  // colours panel -----------------------------------------------------------
  openPartsPanel() {
    this.closePanel();
    const it = this.space.item(this.sel.id);
    const o = this.space.objs.get(it.id);
    if (!o || !o.userData.ready) return;
    const names = [];
    o.getObjectByName('body').traverse(m => { if (m.isMesh) for (const x of [].concat(m.material)) if (x && x.userData.part && !names.includes(x.userData.part)) names.push(x.userData.part); });
    if (!names.length) { this.toast('Nothing to recolour here'); return; }
    let cur = names.includes(this.lastPart) ? this.lastPart : names[0];
    const p = h(`<div class="card panel pop"><h3><span>Colours</span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3>
      <div class="chips"></div><div class="mats matgrid"></div><h3><span>Colour</span></h3><div class="swatches"></div></div>`);
    p.querySelector('h3 button').onclick = () => this.closePanel();
    const FIN = { matte: '#d9d2c7', satin: '#e4ddd2', gloss: '#efe9df', metal: '#b9b9b6', brushed: '#a8a6a2', ceramic: '#f3f1ec', glass: '#dfeef0', emissive: '#ffe1b0' };
    const set = ov => {
      const mats = { ...(it.mats || {}) };
      if (ov) mats[cur] = ov; else delete mats[cur];
      if (Object.keys(mats).length) it.mats = mats; else delete it.mats;
      this.space.syncItem(it);
      this.commit();
      render();
    };
    const render = () => {
      const chips = p.querySelector('.chips');
      chips.innerHTML = '';
      chips.style.display = names.length > 1 ? '' : 'none';
      for (const n of names) {
        const b = h(`<button class="chip ${n === cur ? 'on' : ''}">${n}</button>`);
        b.onclick = () => { cur = n; this.lastPart = n; render(); };
        chips.append(b);
      }
      const ov = (it.mats || {})[cur] || {};
      const grid = p.querySelector('.mats');
      grid.innerHTML = '';
      for (const [id, d] of Object.entries(SURFACES)) {
        if (!['fabric', 'wood', 'finish'].includes(d.kind)) continue;
        const bg = d.tex ? `background-image:url(assets/tex/${d.tex}/diff.webp)` : `background:${FIN[id] || '#ddd'}`;
        const b = h(`<button class="mat ${ov.m === id ? 'on' : ''}" style="${bg}"><span>${d.name}</span></button>`);
        b.onclick = () => set({ m: id, ...(ov.c ? { c: ov.c } : {}) });
        grid.append(b);
      }
      const sw = p.querySelector('.swatches');
      sw.innerHTML = '';
      for (const c of PALETTE) {
        const b = h(`<button class="sw ${ov.c === c ? 'on' : ''}" style="background:${c}"></button>`);
        b.onclick = () => set({ ...(ov.m ? { m: ov.m } : {}), c });
        sw.append(b);
      }
      const clear = h(`<button class="sw orig ${!ov.m && !ov.c ? 'on' : ''}" title="Original">${icon('undo')}</button>`);
      clear.onclick = () => set(null);
      sw.append(clear);
    };
    render();
    this.panel = p;
    this.root.append(p);
  }

  toggleLight() {
    const it = this.space.item(this.sel.id);
    const opt = { ...(it.opt || {}) };
    if (opt.off) delete opt.off; else opt.off = true;
    if (Object.keys(opt).length) it.opt = opt; else delete it.opt;
    this.space.syncItem(it);
    this.buildToolbar();
    this.commit();
    this.app.sound && this.app.sound.play('switch', { on: !opt.off });
  }

  itemUsed() {
    this.commit();
    if (this.sel) this.buildToolbar();
  }

  cycleRadio() {
    const it = this.space.item(this.sel.id);
    const opt = { ...(it.opt || {}) };
    const st = nextStation(opt.st);
    if (st) opt.st = st; else delete opt.st;
    if (Object.keys(opt).length) it.opt = opt; else delete it.opt;
    this.buildToolbar();
    this.commit();
    this.app.sound && (st ? this.app.sound.play('tune') : this.app.sound.play('switch', { on: false }));
    this.toast(st ? 'Radio: ' + stationName(st) : 'Radio off');
  }

  cycleImageStyle() {
    const it = this.space.item(this.sel.id);
    const i = STYLES.findIndex(x => x[0] === (it.opt?.style || 'frame'));
    it.opt = { ...(it.opt || {}), style: STYLES[(i + 1) % STYLES.length][0] };
    this.space.syncItem(it);
    this.buildToolbar();
    this.commit();
  }

  // size panel -------------------------------------------------------------
  openSizePanel() {
    this.closePanel();
    const it = this.space.item(this.sel.id);
    const def = itemDef(it.t);
    const axes = def.cut ? [[0, 'Width'], [1, 'Height']] : [[0, 'Width'], [1, 'Height'], [2, 'Depth']];
    const p = h(`<div class="card panel pop"><h3><span>Size</span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3><div class="sizes"></div>
      <div class="row2"><label class="chk"><input type="checkbox"> Keep proportions</label><button class="btn sm">Reset</button></div></div>`);
    p.querySelector('h3 button').onclick = () => this.closePanel();
    const lock = p.querySelector('input[type=checkbox]');
    lock.checked = !def.cut;
    const base = def.cut ? [def.cut.w, def.cut.h, 0.2] : this.sizeOf(it, def);
    const rows = [];
    const box = p.querySelector('.sizes');
    const start = clone(it);
    const kids0 = this.space.data.items.filter(i => i.par === it.id).map(i => ({ id: i.id, p: i.p.slice() }));
    const apply = () => {
      const s = it.s || [1, 1, 1];
      const s0 = start.s || [1, 1, 1];
      for (const k of kids0) {
        const kid = this.space.item(k.id);
        if (kid) { kid.p = k.p.map((v, i) => r4(v * s[i] / s0[i])); this.space.syncItem(kid); }
      }
      this.space.syncItem(it);
      if (def.cut) { cancelAnimationFrame(this._sizeRaf); this._sizeRaf = requestAnimationFrame(() => this.space.flushWalls()); }
      this.refreshOutline();
      this.placeToolbar();
      for (const r of rows) r.sync();
    };
    if (def.run) {
      const row = h(`<div class="srow"><span class="sl">Length</span><input type="range" min="${Math.round(def.run.min * 100)}" max="600" step="5"><span class="sv"></span></div>`);
      const inp = row.querySelector('input'), val = row.querySelector('.sv');
      const r = { sync: () => { const w = (it.opt && it.opt.w) || def.size[0]; inp.value = Math.round(w * 100); val.textContent = Math.round(w * 100) + ' cm'; } };
      inp.oninput = () => { it.opt = { ...(it.opt || {}), w: +inp.value / 100 }; apply(); };
      inp.onchange = () => this.commit();
      rows.push(r);
      box.append(row);
    }
    for (const [i, label] of axes) {
      if (def.run && i === 0) continue;
      const row = h(`<div class="srow"><span class="sl">${label}</span><input type="range" min="20" max="400" step="1"><span class="sv"></span></div>`);
      const inp = row.querySelector('input'), val = row.querySelector('.sv');
      const r = { sync: () => { const s = it.s || [1, 1, 1]; inp.value = Math.round(s[i] * 100); val.textContent = Math.round(base[i] * s[i] * 100) + ' cm'; } };
      inp.oninput = () => {
        const s = (it.s || [1, 1, 1]).slice();
        const v = +inp.value / 100;
        if (lock.checked) { const f = v / s[i]; for (let k = 0; k < 3; k++) s[k] = +(s[k] * f).toFixed(3); } else s[i] = v;
        if (s.some(x => x < 0.2 || x > 5)) { r.sync(); return; }
        it.s = s;
        apply();
      };
      inp.onchange = () => this.commit();
      rows.push(r);
      box.append(row);
    }
    p.querySelector('.btn').onclick = () => { delete it.s; apply(); this.commit(); };
    for (const r of rows) r.sync();
    this.panel = p;
    this.root.append(p);
  }

  selectWall(p) {
    const run = p.run;
    const n = p.hit.face ? p.hit.face.normal.clone().transformDirection(p.hit.object.matrixWorld) : new THREE.Vector3();
    const side = run.axis === 'x' ? Math.sign(n.z) : Math.sign(n.x);
    const room = side > 0 ? run.plus : run.minus;
    const other = side > 0 ? run.minus : run.plus;
    this.select({ type: 'wall', run, side, room, other });
  }

  toolButtons() {
    const s = this.sel;
    if (s.type === 'struct') return [
      ['move', 'Drag to move', null],
      ['rotate', 'Rotate  R', () => this.rotate(1)],
      ['copy', 'Duplicate  ⌘D', () => this.duplicate()],
      ['paint', 'Floor & walls', () => this.openSurfacePanel('floor')],
      ['walls', 'Restore walls', () => this.restoreWalls(), !this.structHasRemovedWalls(s.sid)],
      ['trash', 'Delete', () => this.remove(), false, 'danger'],
    ];
    if (s.type === 'wall') return [
      ['paint', s.room ? 'Paint this side' : 'Paint outside', () => this.openSurfacePanel('wall')],
      ['trash', 'Remove wall', () => this.removeWall(), false, 'danger'],
    ];
    if (s.type === 'item') {
      const it = this.space.item(s.id);
      const def = itemDef(it?.t) || {};
      if (def.group) return [
        ['ungroup', 'Ungroup  ⇧⌘G', () => this.ungroup(), it?.lock],
        ['copy', 'Duplicate  ⌘D', () => this.duplicate()],
        [it?.lock ? 'lock' : 'unlock', it?.lock ? 'Unlock' : 'Lock', () => this.toggleLock()],
        ['trash', 'Delete', () => this.remove(), it?.lock, 'danger'],
      ];
      const extra = [];
      if (def.light) extra.push([it.opt && it.opt.off ? 'moon' : 'sun', it.opt && it.opt.off ? 'Turn on' : 'Turn off', () => this.toggleLight()]);
      if (def.radio) extra.push([it.opt && it.opt.st ? 'music' : 'mute', 'Radio: ' + stationName(it.opt && it.opt.st), () => this.cycleRadio()]);
      if (it.t === 'img_wall') extra.push(['frame', 'Style: ' + (STYLES.find(x => x[0] === (it.opt?.style || 'frame')) || STYLES[0])[1], () => this.cycleImageStyle(), it?.lock]);
      return [
        ...(def.mount === 'wall' ? [] : [['rotate', 'Rotate  R', () => this.rotate(1), it?.lock]]),
        ['scale', 'Size', () => this.openSizePanel(), it?.lock],
        ['palette', 'Colours', () => this.openPartsPanel(), it?.lock],
        ...extra,
        ['copy', 'Duplicate  ⌘D', () => this.duplicate()],
        [it?.lock ? 'lock' : 'unlock', it?.lock ? 'Unlock' : 'Lock', () => this.toggleLock()],
        ['trash', 'Delete', () => this.remove(), it?.lock, 'danger'],
      ];
    }
    if (s.type === 'multi') return [
      ['group', 'Group  ⌘G', () => this.groupSel()],
      ['copy', 'Duplicate  ⌘D', () => this.duplicate()],
      ['trash', 'Delete', () => this.remove(), false, 'danger'],
    ];
    return [];
  }

  buildToolbar() {
    const t = this.tool;
    t.innerHTML = '';
    for (const [ic, tip, fn, dis, cls] of this.toolButtons()) {
      const b = h(`<button class="ibtn ${cls || ''}">${icon(ic)}<span class="tip">${tip}</span></button>`);
      if (fn) b.onclick = e => { e.stopPropagation(); fn(); }; else b.style.cursor = 'default';
      if (dis) b.disabled = true;
      t.append(b);
    }
    t.classList.remove('hide');
    this.placeToolbar();
  }

  placeToolbar() {
    const s = this.sel;
    if (!s || !s.outline || this.drag) { this.tool.classList.add('hide'); return; }
    const b = new THREE.Box3().setFromObject(s.outline);
    const top = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
    if (s.type === 'struct') top.y = FLOOR_Y + 2.9;
    top.project(this.e.camera);
    const x = (top.x * 0.5 + 0.5) * innerWidth, y = (-top.y * 0.5 + 0.5) * innerHeight;
    this.tool.style.left = Math.max(120, Math.min(innerWidth - 120, x)) + 'px';
    this.tool.style.top = Math.max(110, Math.min(innerHeight - 220, y - 14)) + 'px';
    this.tool.classList.remove('hide');
  }

  tick() {
    if (this.sel) this.placeToolbar();
    if (this._lastCam !== this.camKey()) { this._lastCam = this.camKey(); this.space.updateCutaway(); if (this.sel && this.sel.type === 'item' && !this.drag) this.updateGizmo(); }
    return false;
  }

  camKey() { const p = this.e.camera.position; return (p.x * 20 | 0) + ',' + (p.z * 20 | 0) + ',' + (p.y * 5 | 0); }

  // panels --------------------------------------------------------------
  closePanel() { if (this.panel) { this.panel.remove(); this.panel = null; } }

  openSurfacePanel(which) {
    this.closePanel();
    const s = this.sel;
    let target, kinds, title;
    if (s.type === 'struct') { target = s.room; }
    else if (s.type === 'wall') { target = s.room || s.other; }
    if (!target) return;
    const p = h(`<div class="card panel pop"><h3><span></span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3>
      <div class="seg"></div><div class="mats matgrid"></div><h3 style="margin-top:4px"><span>Colour</span></h3><div class="swatches"></div></div>`);
    p.querySelector('h3 button').onclick = () => this.closePanel();
    const seg = p.querySelector('.seg');
    const tabs = s.type === 'wall' ? [[s.room ? 'wall' : 'out', s.room ? 'This side' : 'Outside']] : [['floor', 'Floor'], ['wall', 'Walls'], ['out', 'Outside']];
    let cur = s.type === 'wall' ? tabs[0][0] : which;
    const render = () => {
      seg.innerHTML = '';
      for (const [k, lb] of tabs) {
        const b = h(`<button class="${k === cur ? 'on' : ''}">${lb}</button>`);
        b.onclick = () => { cur = k; render(); };
        seg.append(b);
      }
      if (tabs.length < 2) seg.style.display = 'none';
      p.querySelector('h3 span').textContent = target.open ? 'Ground' : (cur === 'floor' ? 'Floor' : cur === 'wall' ? 'Wall' : 'Outside wall');
      kinds = cur === 'floor' ? ['floor', 'ground'] : ['wall'];
      const spec = target[cur] || { m: 'paint' };
      const grid = p.querySelector('.mats');
      grid.innerHTML = '';
      for (const [id, sdef] of Object.entries(SURFACES)) {
        if (!kinds.includes(sdef.kind)) continue;
        const bg = sdef.tex ? `background-image:url(assets/tex/${sdef.tex}/diff.webp)` : `background:${spec.c || '#efe8dd'}`;
        const b = h(`<button class="mat ${spec.m === id ? 'on' : ''}" style="${bg}"><span>${sdef.name}</span></button>`);
        b.onclick = () => { this.setSurface(target, cur, { m: id, c: sdef.tex ? null : (spec.c || '#efe8dd') }); render(); };
        grid.append(b);
      }
      const sw = p.querySelector('.swatches');
      sw.innerHTML = '';
      for (const c of PALETTE) {
        const b = h(`<button class="sw ${spec.c === c ? 'on' : ''}" style="background:${c}"></button>`);
        b.onclick = () => { this.setSurface(target, cur, { m: spec.m || 'paint', c }); render(); };
        sw.append(b);
      }
      const clear = h(`<button class="sw orig" title="Original">${icon('undo')}</button>`);
      clear.onclick = () => { this.setSurface(target, cur, { m: spec.m || 'paint', c: null }); render(); };
      sw.append(clear);
    };
    render();
    this.panel = p;
    this.root.append(p);
  }

  setSurface(room, key, spec) {
    const r = this.space.room(room.id);
    if (!r) return;
    r[key] = spec;
    this.space.rebuild();
    if (this.sel && this.sel.type === 'wall') {
      const old = this.sel;
      const run = this.space.runs.find(q => q.id === old.run.id) || old.run;
      this.sel.run = run;
    }
    this.refreshOutline();
    this.commit();
  }

  // structures ----------------------------------------------------------
  structHasRemovedWalls(sid) {
    const rooms = this.space.structRooms(sid);
    if (!this.space.data.wallOff.length) return false;
    const keys = new Set(this.space.data.wallOff);
    return [...wallSegments(rooms).keys()].some(k => keys.has(k)) || this.space.data.wallOff.length > 0;
  }

  restoreWalls() {
    const rooms = this.space.structRooms(this.sel.sid);
    const keys = new Set(wallSegments(rooms).keys());
    this.space.data.wallOff = this.space.data.wallOff.filter(k => !keys.has(k));
    this.space.rebuild();
    this.commit();
    this.buildToolbar();
  }

  removeWall() {
    const run = this.sel.run;
    this.space.data.wallOff.push(...run.keys);
    this.select(null);
    this.space.rebuild();
    this.fx.dust(this.runPoints(run), 0.8);
    this.commit();
  }

  runPoints(run) {
    const pts = [];
    for (let u = run.start; u <= run.end; u += 0.6) pts.push(run.axis === 'x' ? new THREE.Vector3(u, FLOOR_Y, run.line * G) : new THREE.Vector3(run.line * G, FLOOR_Y, u));
    return pts;
  }

  startStruct(key) {
    this.cancelMode();
    this.select(null);
    const t = TEMPLATES[key];
    const sid = uid('S');
    const rooms = clone(t.rooms).map(r => ({ ...r, id: uid('r'), sid }));
    const items = clone(t.items).map(i => ({ ...i, id: uid('i'), sid }));
    this.beginFloat({ sid, rooms, items, isNew: true });
    this.hint(`Click to place · <span class="kbd">R</span> rotate · <span class="kbd">Esc</span> cancel`);
  }

  beginStructDrag(sid) {
    const before = this.connections(sid);
    const rooms = clone(this.space.structRooms(sid));
    const items = clone(this.space.structItems(sid));
    this.space.excludeSid = sid;
    this.space.data.rooms = this.space.data.rooms.filter(r => r.sid !== sid);
    this.space.rebuild();
    this.drag = { kind: 'struct', sid };
    this.beginFloat({ sid, rooms, items, isNew: false, fromDrag: true, before });
    this.tool.classList.add('hide');
  }

  beginFloat(f) {
    const b = this.rectBounds(f.rooms);
    f.cx = snap((b.x0 + b.x1) / 2); f.cz = snap((b.z0 + b.z1) / 2);
    f.off = new THREE.Vector3();
    f.lift = LIFT;
    f.valid = true;
    if (!f.isNew) {
      f.itemObjs = f.items.map(i => this.space.objs.get(i.id)).filter(Boolean);
      f.itemBase = f.itemObjs.map(o => o.position.clone());
    } else {
      f.itemObjs = [];
    }
    this.mode = { kind: 'float', f };
    this.rebuildFloat();
    if (this.lastPointer) this.placeMove(this.lastPointer);
  }

  rebuildFloat() {
    const f = this.mode.f;
    if (f.preview) { f.preview.removeFromParent(); f.preview.traverse(o => o.geometry && o.geometry.dispose()); }
    f.preview = this.space.buildPreview(f.rooms, f.items);
    this.space.root.add(f.preview);
    this.space.previewRuns = f.preview.userData.runs;
    if (f.isNew) {
      if (f.newObjs) for (const o of f.newObjs) o.removeFromParent();
      f.newObjs = [];
      for (const it of f.items) {
        const g = new THREE.Group();
        buildItem(it, this.space).then(m => { g.add(m); this.e.requestRender(); });
        g.position.fromArray(it.p);
        g.rotation.y = it.r || 0;
        f.preview.add(g);
        g.userData.base = g.position.clone();
        f.newObjs.push(g);
      }
    }
    this.space.updateCutaway(true);
    this.applyFloat();
  }

  rectBounds(rooms) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of rooms) { x0 = Math.min(x0, r.x); z0 = Math.min(z0, r.z); x1 = Math.max(x1, r.x + r.w); z1 = Math.max(z1, r.z + r.d); }
    return { x0, z0, x1, z1 };
  }

  snapStruct(f, dx, dz) {
    let sx = snap(dx), sz = snap(dz);
    const others = this.space.data.rooms.filter(r => r.sid !== f.sid);
    let bx = null, bz = null;
    for (const r of f.rooms) for (const q of others) {
      const zo = Math.min(r.z + dz + r.d, q.z + q.d) - Math.max(r.z + dz, q.z);
      const xo = Math.min(r.x + dx + r.w, q.x + q.w) - Math.max(r.x + dx, q.x);
      if (zo > -0.6) for (const a of [r.x + dx, r.x + dx + r.w]) for (const b of [q.x, q.x + q.w]) { const d = b - a; if (Math.abs(d) < 0.9 && (bx === null || Math.abs(d) < Math.abs(bx))) bx = d; }
      if (xo > -0.6) for (const a of [r.z + dz, r.z + dz + r.d]) for (const b of [q.z, q.z + q.d]) { const d = b - a; if (Math.abs(d) < 0.9 && (bz === null || Math.abs(d) < Math.abs(bz))) bz = d; }
    }
    if (bx !== null) sx = snap(dx + bx);
    if (bz !== null) sz = snap(dz + bz);
    const valid = !f.rooms.some(r => others.some(q => overlaps({ ...r, x: r.x + sx, z: r.z + sz }, q)));
    return { sx, sz, valid };
  }

  applyFloat() {
    const f = this.mode.f;
    f.preview.position.set(f.off.x, f.lift, f.off.z);
    for (let i = 0; i < f.itemObjs.length; i++) f.itemObjs[i].position.copy(f.itemBase[i]).add(new THREE.Vector3(f.off.x, f.lift, f.off.z));
    f.preview.traverse(o => { if (o.isMesh && o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; } });
    this.e.requestRender();
  }

  placeMove(e) {
    if (!this.mode) return;
    if (this.mode.kind === 'float') {
      const f = this.mode.f;
      const p = this.groundPoint(e, FLOOR_Y);
      if (!p) return;
      if (!f.grab) f.grab = f.fromDrag ? p.clone().sub(f.off) : new THREE.Vector3(f.cx, 0, f.cz);
      const { sx, sz, valid } = this.snapStruct(f, p.x - f.grab.x, p.z - f.grab.z);
      if (sx !== f.off.x || sz !== f.off.z || valid !== f.valid) {
        f.off.set(sx, 0, sz);
        f.valid = valid;
        this.setPreviewTint(f, valid);
        this.applyFloat();
      }
    } else if (this.mode.kind === 'item') this.itemPlaceMove(e);
    else if (this.mode.kind === 'run') this.runMove(e);
  }

  setPreviewTint(f, valid) {
    f.preview.traverse(o => {
      if (!o.isMesh) return;
      if (valid) { if (o.userData.realMat) { o.material = o.userData.realMat; delete o.userData.realMat; } }
      else if (!o.userData.realMat) { o.userData.realMat = o.material; o.material = Array.isArray(o.material) ? o.material.map(() => BAD) : BAD; }
    });
  }

  placeCommit(e) {
    if (this.mode.kind === 'float') this.landFloat();
    else if (this.mode.kind === 'item') this.itemPlaceCommit(e);
    else if (this.mode.kind === 'run') this.runCommit(e);
  }

  landFloat() {
    const f = this.mode.f;
    if (!f.valid) {
      if (f.fromDrag) { f.off.set(0, 0, 0); f.valid = true; this.setPreviewTint(f, true); }
      else { this.toast('That spot is taken'); return; }
    }
    this.mode.landing = true;
    const start = performance.now();
    const fall = () => {
      const k = Math.min(1, (performance.now() - start) / 210);
      f.lift = LIFT * (1 - k * k);
      this.applyFloat();
      if (k < 1) requestAnimationFrame(fall); else this.finishLand();
    };
    fall();
  }

  finishLand() {
    const f = this.mode.f;
    const sp = this.space;
    const before = f.before || new Set();
    for (const r of f.rooms) { r.x += f.off.x; r.z += f.off.z; }
    const ids = new Set(f.items.map(i => i.id));
    if (f.isNew) {
      for (const it of f.items) { it.p[0] += f.off.x; it.p[2] += f.off.z; }
      sp.data.items.push(...f.items);
    } else {
      for (const it of sp.data.items) if (ids.has(it.id)) { it.p[0] += f.off.x; it.p[2] += f.off.z; }
    }
    sp.data.rooms.push(...f.rooms);
    f.preview.removeFromParent();
    sp.previewRuns = null;
    sp.excludeSid = null;
    sp.rebuild();
    sp.syncItems();
    const corners = [];
    for (const r of f.rooms) corners.push(new THREE.Vector3(r.x, FLOOR_Y, r.z), new THREE.Vector3(r.x + r.w, FLOOR_Y, r.z), new THREE.Vector3(r.x, FLOOR_Y, r.z + r.d), new THREE.Vector3(r.x + r.w, FLOOR_Y, r.z + r.d));
    this.fx.dust(corners, 1.1);
    const sid = f.sid;
    this.mode = null;
    this.hint('');
    const added = this.autoDoorways(sid, before);
    this.commit();
    this.select({ type: 'struct', sid, room: f.rooms[0] });
    if (added) this.toast('Connected');
    this.app.sound && this.app.sound.play('land');
    if (f.isNew && !this.firstStructHint) { this.firstStructHint = true; this.setCat('seating'); }
    this.drag = null;
  }

  connections(sid) {
    const rooms = this.space.data.rooms;
    const set = new Set();
    for (const s of wallSegments(rooms).values()) {
      if (!s.minus || !s.plus || s.minus.sid === s.plus.sid) continue;
      if (s.minus.sid === sid) set.add(s.plus.sid);
      if (s.plus.sid === sid) set.add(s.minus.sid);
    }
    return set;
  }

  autoDoorways(sid, before) {
    const sp = this.space;
    const segs = [...wallSegments(sp.data.rooms, new Set(sp.data.wallOff)).values()].filter(s => s.minus && s.plus && s.minus.sid !== s.plus.sid && (s.minus.sid === sid || s.plus.sid === sid));
    const byOther = new Map();
    for (const s of segs) {
      const other = s.minus.sid === sid ? s.plus.sid : s.minus.sid;
      if (before.has(other)) continue;
      if (!byOther.has(other)) byOther.set(other, []);
      byOther.get(other).push(s);
    }
    let added = 0;
    for (const list of byOther.values()) {
      const lines = new Map();
      for (const s of list) { const k = s.axis + s.line; if (!lines.has(k)) lines.set(k, []); lines.get(k).push(s); }
      let best = null;
      for (const arr of lines.values()) {
        arr.sort((a, b) => a.s - b.s);
        let run = [arr[0]];
        const flush = () => { if (!best || run.length > best.length) best = run.slice(); };
        for (let i = 1; i < arr.length; i++) { if (arr[i].s === arr[i - 1].s + 1) run.push(arr[i]); else { flush(); run = [arr[i]]; } }
        flush();
      }
      if (!best || best.length < 3) continue;
      const s0 = best[0], mid = (best[0].s + best[best.length - 1].s + 1) / 2 * G;
      const axis = s0.axis, line = s0.line;
      const hasOpening = sp.data.items.some(it => { const o = sp.openingInfo(it); return o && o.axis === axis && o.line === line && Math.abs(o.u - mid) < best.length * G / 2; });
      if (hasOpening) continue;
      const it = { id: uid('i'), t: 'arch', p: axis === 'x' ? [snap(mid, 0.25), FLOOR_Y, line * G] : [line * G, FLOOR_Y, snap(mid, 0.25)], r: axis === 'z' ? Math.PI / 2 : 0, sid };
      sp.data.items.push(it);
      added++;
      this.pendingPop = it.id;
    }
    if (added) { sp.rebuild(); sp.syncItems(); }
    return added;
  }

  // items -----------------------------------------------------------------
  startItem(t, extra = {}) {
    this.cancelMode();
    this.select(null);
    const def = itemDef(t);
    if (def.run && !extra.opt) { this.startRun(t); return; }
    const it = { id: 'ghost', t, p: [0, FLOOR_Y, 0], r: 0, ...clone(extra) };
    this.mode = { kind: 'item', it, def, valid: false };
    this.space.data.items.push(it);
    this.space.syncItem(it);
    const o = this.space.objs.get('ghost');
    o.visible = false;
    this.hint((def.cut || def.mount === 'wall' ? 'Point at a wall · click to place' : def.mount === 'ceiling' ? 'Click to hang from the ceiling' : 'Click to place · <span class="kbd">R</span> rotate') + ` · <span class="kbd">⇧</span> keep placing · <span class="kbd">Esc</span> cancel`);
    if (this.lastPointer) this.itemPlaceMove(this.lastPointer);
  }

  wallSnap(e, it, def) {
    const p = this.pick(e, { noItems: true, skip: h2 => false });
    if (!p || p.kind !== 'wall') return null;
    const run = p.run;
    const hit = p.hit.point;
    const w = def.cut.w * (it.s ? it.s[0] : 1);
    let u = run.axis === 'x' ? hit.x : hit.z;
    u = snap(u, 0.25);
    const lo = run.start + w / 2 + 0.05, hi = run.end - w / 2 - 0.05;
    if (hi < lo) return { run, u: (run.start + run.end) / 2, bad: true };
    u = Math.min(hi, Math.max(lo, u));
    return { run, u };
  }

  itemPlaceMove(e) {
    const m = this.mode;
    const it = m.it, def = m.def;
    const o = this.space.objs.get('ghost');
    if (def.cut) {
      const ws = this.wallSnap(e, it, def);
      if (!ws) { if (o.visible) { o.visible = false; it.p = [1e4, FLOOR_Y, 1e4]; this.space.syncItem(it); this.space.flushWalls(); } m.valid = false; return; }
      const lc = ws.run.line * G;
      const np = ws.run.axis === 'x' ? [ws.u, FLOOR_Y, lc] : [lc, FLOOR_Y, ws.u];
      const nr = ws.run.axis === 'z' ? Math.PI / 2 : 0;
      m.valid = !ws.bad && !this.openingClash(it, np, nr);
      if (np.join() !== it.p.join() || nr !== it.r || !o.visible) {
        it.p = np; it.r = nr;
        it.sid = (ws.run.minus || ws.run.plus)?.sid || null;
        this.space.syncItem(it);
        o.visible = true;
        this.space.flushWalls();
      }
      return;
    }
    const res = this.placeFree(it, def, e, new Set(['ghost']));
    m.res = res;
    m.valid = res.valid;
    o.visible = res.valid;
    if (res.valid) this.space.syncItem(it);
    this.e.requestRender();
  }

  roomAt(x, z) {
    return this.space.data.rooms.find(r => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d && (!this.space.excludeSid || r.sid !== this.space.excludeSid)) || null;
  }

  underSkipped(o, skip) {
    for (let p = o; p; p = p.parent) if (p.userData.kind === 'item' && skip.has(p.userData.id)) return true;
    return false;
  }

  surfaceHit(e, def, skip) {
    this.setRay(e);
    const sp = this.space;
    const targets = [sp.itemsG, sp.floors, this.e.ground];
    if (sp.walls) targets.push(sp.walls);
    const hits = ray.intersectObjects(targets, true);
    for (const hit of hits) {
      const o = hit.object;
      if (o.userData.ghost) continue;
      let vis = true, itemId = null, kind = null, room = null;
      for (let p = o; p; p = p.parent) {
        if (!p.visible) { vis = false; break; }
        if (!kind && p.userData.kind === 'item') { kind = 'item'; itemId = p.userData.id; }
        if (!kind && p.userData.kind === 'floor') { kind = 'floor'; room = p.userData.room; }
        if (!kind && p.userData.kind === 'wall') kind = 'wall';
      }
      if (!vis || this.underSkipped(o, skip)) continue;
      if (o === this.e.ground) kind = 'ground';
      const n = kind === 'ground' || !hit.face ? new THREE.Vector3(0, 1, 0) : hit.face.normal.clone().transformDirection(o.matrixWorld);
      const hdef = kind === 'item' ? itemDef(sp.item(itemId)?.t) : null;
      const opening = hdef?.cut;
      if (hdef?.flat) {
        if (def.flat || def.mount !== 'floor' || n.y <= 0.6) continue;
        const pt = hit.point.clone();
        const rm = this.roomAt(pt.x, pt.z);
        pt.y = rm ? FLOOR_Y : 0;
        return { hit: { point: pt }, n: new THREE.Vector3(0, 1, 0), kind: rm ? 'floor' : 'ground', itemId: null, room: rm };
      }
      if (def.flat && kind === 'item' && !opening) continue;
      if (kind === 'item' && hdef && !opening && n.y > 0.6) {
        const hb = this.itemBox(itemId);
        if (hb) {
          const hs = hb.getSize(new V3());
          if (Math.max(hs.x, hs.z) < 0.45 && hit.point.y < hb.max.y - Math.max(0.03, hs.y * 0.15)) continue;
        }
      }
      if (def.mount === 'wall') {
        if (opening) {
          const oi = sp.openingInfo(sp.item(itemId)), dir = ray.ray.direction;
          const wn = oi.axis === 'x' ? new THREE.Vector3(0, 0, -Math.sign(dir.z) || 1) : new THREE.Vector3(-Math.sign(dir.x) || 1, 0, 0);
          const pt = hit.point.clone();
          if (oi.axis === 'x') pt.z = oi.line * G + wn.z * T / 2; else pt.x = oi.line * G + wn.x * T / 2;
          return { hit: { point: pt }, n: wn, kind: 'wall', itemId: null, room: null };
        }
        if (Math.abs(n.y) < 0.35 && kind !== 'floor') return { hit, n, kind, itemId, room };
        continue;
      }
      if (kind === 'wall' || (opening && n.y <= 0.6)) {
        const dir = ray.ray.direction, h2 = Math.hypot(dir.x, dir.z) || 1;
        const pt = hit.point.clone();
        pt.x -= dir.x / h2 * 0.08; pt.z -= dir.z / h2 * 0.08;
        const rm = this.roomAt(pt.x, pt.z);
        pt.y = rm ? FLOOR_Y : 0;
        return { hit: { point: pt }, n: new THREE.Vector3(0, 1, 0), kind: rm ? 'floor' : 'ground', itemId: null, room: rm };
      }
      if (n.y > 0.6) return { hit, n, kind, itemId, room };
    }
    return null;
  }

  placeFree(it, def, e, skip, off) {
    const s = this.surfaceHit(e, def, skip);
    if (!s) return { valid: false };
    const size = this.sizeOf(it, def), sc = def.group ? [1, 1, 1] : (it.s || [1, 1, 1]);
    const pt = s.hit.point.clone();
    if (off && def.mount !== 'wall') { pt.x += off.x; pt.z += off.z; }
    let p, r = it.r || 0, parent = null, sid = null;
    if (def.mount === 'wall') {
      r = Math.atan2(s.n.x, s.n.z);
      const d = size[2] * sc[2];
      p = [pt.x + s.n.x * (d / 2 + 0.004), Math.max(FLOOR_Y, snap(pt.y - size[1] * sc[1] / 2, 0.02)), pt.z + s.n.z * (d / 2 + 0.004)];
      if (s.kind === 'item') { parent = s.itemId; sid = this.space.item(s.itemId)?.sid ?? null; }
      else {
        if (s.kind === 'wall') this.clearOpenings(p, pt, s.n, size[0] * sc[0], size[1] * sc[1]);
        sid = this.roomAt(pt.x + s.n.x * 0.3, pt.z + s.n.z * 0.3)?.sid ?? null;
      }
    } else if (def.mount === 'ceiling') {
      const room = this.roomAt(pt.x, pt.z);
      const top = room ? FLOOR_Y + room.h : FLOOR_Y + 2.6;
      p = [snap(pt.x, 0.02), top - size[1] * sc[1], snap(pt.z, 0.02)];
      this.clearWalls(p, size, sc, r);
      sid = room?.sid ?? null;
    } else {
      p = [snap(pt.x, 0.02), pt.y + (it.lift || 0), snap(pt.z, 0.02)];
      if (s.kind === 'item') { parent = s.itemId; sid = this.space.item(s.itemId)?.sid ?? null; }
      else { this.clearWalls(p, size, sc, def.group ? 0 : r); sid = (s.room || this.roomAt(p[0], p[2]))?.sid ?? null; }
    }
    it.par = null;
    it.p = p.map(v => +v.toFixed(4));
    it.r = r;
    return { valid: true, parent, sid };
  }

  clearWalls(p, size, sc, r) {
    const c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r));
    const w = size[0] * sc[0], d = size[2] * sc[2];
    const hx = (c * w + n * d) / 2, hz = (n * w + c * d) / 2, ht = T / 2 + 0.003;
    const runs = this.space.runs || [];
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const run of runs) {
        const lc = run.line * G;
        const [a, b, ha, hb] = run.axis === 'x' ? [0, 2, hx, hz] : [2, 0, hz, hx];
        if (p[a] + ha <= run.start || p[a] - ha >= run.end) continue;
        if (p[b] + hb <= lc - ht || p[b] - hb >= lc + ht) continue;
        p[b] = p[b] >= lc ? lc + ht + hb : lc - ht - hb;
        moved = true;
      }
      if (!moved) break;
    }
  }

  clearOpenings(p, pt, n, w, hgt) {
    const axis = Math.abs(n.z) > Math.abs(n.x) ? 'x' : 'z';
    const line = Math.round((axis === 'x' ? pt.z : pt.x) / G);
    const a = axis === 'x' ? 0 : 2, gap = 0.07;
    const ops = this.space.data.items.map(i => i.id === 'ghost' ? null : this.space.openingInfo(i)).filter(o => o && o.axis === axis && o.line === line);
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const o of ops) {
        const y0 = FLOOR_Y + o.sill - gap, y1 = FLOOR_Y + o.sill + o.h + gap;
        if (p[1] + hgt <= y0 || p[1] >= y1) continue;
        const reach = o.w / 2 + w / 2 + gap;
        if (Math.abs(p[a] - o.u) >= reach) continue;
        p[a] = p[a] >= o.u ? o.u + reach : o.u - reach;
        moved = true;
      }
      if (!moved) break;
    }
  }

  finalizeFree(it, res) {
    it.sid = res.sid ?? null;
    if (res.parent && this.space.objs.get(res.parent)) {
      const kids = this.space.objs.get(res.parent).getObjectByName('kids');
      kids.updateWorldMatrix(true, false);
      const lp = kids.worldToLocal(new THREE.Vector3(...it.p));
      const q = kids.getWorldQuaternion(new THREE.Quaternion());
      const py = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
      it.par = res.parent;
      it.p = [lp.x, lp.y, lp.z].map(v => +v.toFixed(4));
      it.r = (it.r || 0) - py;
    } else it.par = null;
  }

  descendants(id) {
    const out = new Set([id]);
    let grew = true;
    while (grew) { grew = false; for (const i of this.space.data.items) if (i.par && out.has(i.par) && !out.has(i.id)) { out.add(i.id); grew = true; } }
    return out;
  }

  openingClash(it, p, r) {
    const me = this.space.openingInfo({ ...it, p, r });
    return this.space.data.items.some(q => {
      if (q === it || q.id === it.id) return false;
      const o = this.space.openingInfo(q);
      return o && o.axis === me.axis && o.line === me.line && Math.abs(o.u - me.u) < (o.w + me.w) / 2 + 0.05;
    });
  }

  itemPlaceCommit(e) {
    const m = this.mode;
    if (!m.valid) { this.toast(m.def.cut ? 'Point at a free spot on a wall' : m.def.mount === 'wall' ? 'Point at a wall' : 'Can’t place here'); return; }
    const it = { ...clone(m.it), id: uid('i') };
    if (!m.def.cut) this.finalizeFree(it, m.res);
    this.space.data.items.push(it);
    this.space.syncItem(it);
    this.pendingPop = it.id;
    if (m.def.cut) this.space.rebuild();
    this.commit();
    this.app.sound && this.app.sound.play('place');
    if (!e.shiftKey) { this.cancelMode(); this.select({ type: 'item', id: it.id }); }
  }

  // cabinet runs drawn along a wall ---------------------------------------
  startRun(t) {
    this.cancelMode();
    this.select(null);
    const def = itemDef(t);
    const it = { id: 'ghost', t, p: [1e4, FLOOR_Y, 1e4], r: 0, opt: { w: 0.6 } };
    this.mode = { kind: 'run', it, def, a: null, valid: false };
    this.space.data.items.push(it);
    this.space.syncItem(it);
    this.space.objs.get('ghost').visible = false;
    this.runHint();
    if (this.lastPointer) this.runMove(this.lastPointer);
  }

  runHint(len) {
    const m = this.mode;
    const lead = !m.a ? (m.def.mount === 'wall' ? 'Point at a wall · click where it starts' : 'Click where it starts · works best along a wall') : `<b>${Math.round(len * 100)} cm</b> · click where it ends`;
    this.hint(lead + ` · <span class="kbd">⇧</span> keep drawing · <span class="kbd">Esc</span> cancel`);
  }

  runFrame(e, def) {
    const sp = this.space, D = def.size[2], H = def.size[1], wall = def.mount === 'wall';
    let run = null, side = 0, along = 0, hitY = null;
    const p = this.pick(e, { noItems: true });
    if (p && p.kind === 'wall') {
      run = p.run;
      const cam = this.e.camera.position, lc = run.line * G;
      side = Math.sign((run.axis === 'x' ? cam.z : cam.x) - lc) || 1;
      along = run.axis === 'x' ? p.hit.point.x : p.hit.point.z;
      hitY = p.hit.point.y;
    } else {
      const fp = this.groundPoint(e, FLOOR_Y);
      if (!fp) return null;
      let best = wall ? 1.2 : 0.9;
      for (const r of sp.runs || []) {
        const lc = r.line * G, a = r.axis === 'x' ? fp.x : fp.z, d = (r.axis === 'x' ? fp.z : fp.x) - lc;
        if (a < r.start || a > r.end || Math.abs(d) >= best) continue;
        best = Math.abs(d); run = r; side = Math.sign(d) || 1; along = a;
      }
      if (!run) {
        if (wall) return null;
        const right = new V3().setFromMatrixColumn(this.e.camera.matrixWorld, 0);
        const axis = Math.abs(right.x) >= Math.abs(right.z) ? 'x' : 'z';
        const cam = this.e.camera.position;
        const s2 = Math.sign(axis === 'x' ? cam.z - fp.z : cam.x - fp.x) || 1;
        const rm = this.roomAt(fp.x, fp.z);
        return { axis, side: s2, c: snap(axis === 'x' ? fp.z : fp.x, 0.05), lo: -1e3, hi: 1e3, along: axis === 'x' ? fp.x : fp.z, y: rm ? FLOOR_Y : 0, H, D, run: null, sid: rm?.sid ?? null };
      }
    }
    const lc = run.line * G;
    const c = lc + side * (T / 2 + D / 2 + 0.003);
    const lo = run.a * G + (run.adjA ? T / 2 : 0), hi = run.b * G - (run.adjB ? T / 2 : 0);
    const cx = run.axis === 'x' ? along : c, cz = run.axis === 'x' ? c : along;
    const rm = this.roomAt(cx, cz);
    const top = (rm ? FLOOR_Y + rm.h : FLOOR_Y + (run.h || 2.6)) - 0.02;
    let y = rm ? FLOOR_Y : 0;
    if (wall) {
      y = def.run.y != null ? FLOOR_Y + def.run.y : (hitY != null ? snap(hitY - H / 2, 0.05) : FLOOR_Y + 1.5);
      y = Math.max(FLOOR_Y + 0.3, Math.min(top - H, y));
    }
    return { axis: run.axis, side, c, lo, hi, along, y, H, D, run, sid: rm?.sid ?? null };
  }

  runObstacles(f) {
    const sp = this.space, out = [];
    const n0 = f.c - f.D / 2 + 0.01, n1 = f.c + f.D / 2 - 0.01, y0 = f.y + 0.01, y1 = f.y + f.H - 0.01;
    for (const it of sp.data.items) {
      if (it.id === 'ghost' || it.par) continue;
      const def = itemDef(it.t);
      if (!def || def.flat) continue;
      if (def.cut) {
        const o = sp.openingInfo(it);
        if (!o || !f.run || o.axis !== f.axis || o.line !== f.run.line) continue;
        if (FLOOR_Y + o.sill >= y1 || FLOOR_Y + o.sill + o.h <= y0) continue;
        out.push([o.u - o.w / 2 - 0.02, o.u + o.w / 2 + 0.02]);
        continue;
      }
      const b = this.itemBox(it.id);
      if (!b || b.isEmpty()) continue;
      const [na, nb] = f.axis === 'x' ? [b.min.z, b.max.z] : [b.min.x, b.max.x];
      if (nb <= n0 || na >= n1 || b.max.y <= y0 || b.min.y >= y1) continue;
      out.push(f.axis === 'x' ? [b.min.x, b.max.x] : [b.min.z, b.max.z]);
    }
    return out;
  }

  runBounds(f, t0, obs) {
    for (const [a, b] of obs) if (t0 > a && t0 < b) t0 = t0 - a < b - t0 ? a : b;
    let lo = f.lo, hi = f.hi;
    for (const [a, b] of obs) { if (b <= t0 + 1e-3) lo = Math.max(lo, b); if (a >= t0 - 1e-3) hi = Math.min(hi, a); }
    return { t0, lo, hi };
  }

  runApply(f, t0, t1) {
    const it = this.mode.it;
    const mid = (t0 + t1) / 2, len = Math.abs(t1 - t0);
    const n = f.axis === 'x' ? [0, f.side] : [f.side, 0];
    it.p = (f.axis === 'x' ? [mid, f.y, f.c] : [f.c, f.y, mid]).map(r4);
    it.r = Math.atan2(n[0], n[1]);
    it.opt = { w: r4(len) };
    it.sid = f.sid;
    this.space.syncItem(it);
    this.space.objs.get('ghost').visible = true;
    this.e.requestRender();
    return len;
  }

  runMove(e) {
    const m = this.mode, def = m.def, min = def.run.min || 0.3;
    const o = this.space.objs.get('ghost');
    const hide = () => { if (o.visible) { o.visible = false; this.e.requestRender(); } m.valid = false; };
    if (!m.a) {
      const f = this.runFrame(e, def);
      if (!f) return hide();
      const w = 0.6, obs = this.runObstacles(f);
      const { lo, hi } = this.runBounds(f, f.along, obs);
      if (hi - lo < min - 1e-3) return hide();
      const ww = Math.min(w, hi - lo);
      let c = Math.max(lo + ww / 2, Math.min(hi - ww / 2, snap(f.along, 0.05)));
      let t0 = c - ww / 2, edge = null;
      if (t0 - lo < 0.25) { t0 = lo; edge = 'lo'; } else if (hi - (c + ww / 2) < 0.25) { t0 = hi - ww; edge = 'hi'; }
      m.f = f; m.obs = obs; m.preview = { t0, ww, edge, lo, hi };
      this.runApply(f, t0, t0 + ww);
      m.valid = true;
      return;
    }
    const f = m.a.f;
    const plane = def.mount === 'wall'
      ? new THREE.Plane(f.axis === 'x' ? new V3(0, 0, 1) : new V3(1, 0, 0), -f.c)
      : new THREE.Plane(new V3(0, 1, 0), -f.y);
    this.setRay(e);
    const hit = ray.ray.intersectPlane(plane, new V3());
    if (!hit) return;
    const { t0, lo, hi } = m.a;
    let t1 = snap(f.axis === 'x' ? hit.x : hit.z, 0.05);
    if (Math.abs(t1 - hi) < 0.12) t1 = hi;
    if (Math.abs(t1 - lo) < 0.12) t1 = lo;
    t1 = Math.max(lo, Math.min(hi, t1));
    const dir = t1 >= t0 ? 1 : -1;
    if (Math.abs(t1 - t0) < min) t1 = t0 + dir * min;
    m.valid = t1 >= lo - 1e-3 && t1 <= hi + 1e-3;
    const len = this.runApply(f, Math.min(t0, t1), Math.max(t0, t1));
    this.runHint(len);
  }

  runCommit(e) {
    const m = this.mode;
    if (!m.valid) { this.toast(m.def.mount === 'wall' ? 'Point at a free stretch of wall' : 'Not enough room here'); return; }
    if (!m.a) {
      const pv = m.preview, f = m.f;
      const t0 = pv.edge === 'hi' ? pv.hi : pv.edge === 'lo' ? pv.lo : pv.t0;
      const b = this.runBounds(f, t0, m.obs);
      m.a = { f, ...b };
      this.runMove(e);
      return;
    }
    const it = { ...clone(m.it), id: uid('i') };
    this.space.data.items.push(it);
    this.space.syncItem(it);
    this.pendingPop = it.id;
    this.commit();
    this.app.sound && this.app.sound.play('place');
    if (e.shiftKey) { m.a = null; this.runHint(); this.runMove(e); return; }
    this.cancelMode();
    this.select({ type: 'item', id: it.id });
  }

  onItemReady(id) {
    if (this.pendingPop === id) {
      this.pendingPop = null;
      const o = this.space.objs.get(id);
      if (o) this.fx.pop(o.getObjectByName('body'), 0.5);
    }
    if (this.sel && this.sel.id === id) this.refreshOutline();
  }

  beginItemDrag(id, e) {
    const it = this.space.item(id);
    const def = itemDef(it.t);
    const start = clone(it);
    const skip = this.descendants(id);
    let off = null;
    if (!def.cut) {
      const o = this.space.objs.get(id);
      const wp = o.getWorldPosition(new THREE.Vector3());
      const q = o.getWorldQuaternion(new THREE.Quaternion());
      it.par = null;
      it.p = [wp.x, wp.y, wp.z];
      it.r = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
      this.space.syncItem(it);
      const s0 = this.surfaceHit(this.down ? { clientX: this.down.x, clientY: this.down.y } : e, def, skip);
      if (s0) off = { x: wp.x - s0.hit.point.x, z: wp.z - s0.hit.point.z };
    }
    this.drag = { kind: 'item', id, start, def, skip, off, res: null };
    this.tool.classList.add('hide');
    this.gizmo && this.gizmo.hide();
    this.closePanel();
  }

  dragMove(e) {
    const d = this.drag;
    if (d.kind === 'item') {
      const it = this.space.item(d.id);
      if (d.def.cut) {
        const ws = this.wallSnap(e, it, d.def);
        if (!ws || ws.bad) return;
        const lc = ws.run.line * G;
        const np = ws.run.axis === 'x' ? [ws.u, FLOOR_Y, lc] : [lc, FLOOR_Y, ws.u];
        const nr = ws.run.axis === 'z' ? Math.PI / 2 : 0;
        if (this.openingClash(it, np, nr)) return;
        if (np.join() !== it.p.join() || nr !== it.r) {
          it.p = np; it.r = nr;
          it.sid = (ws.run.minus || ws.run.plus)?.sid || null;
          this.space.syncItem(it);
          this.space.flushWalls();
          this.refreshOutline();
        }
        return;
      }
      const prev = { p: it.p.slice(), r: it.r };
      const res = this.placeFree(it, d.def, e, d.skip, d.off);
      if (!res.valid) { it.p = prev.p; it.r = prev.r; return; }
      d.res = res;
      this.space.syncItem(it);
      this.refreshOutline();
    } else if (d.kind === 'struct') {
      this.placeMove(e);
    } else if (d.kind === 'multi') {
      this.multiMove(e);
    }
  }

  dragEnd(e) {
    const d = this.drag;
    if (d.kind === 'struct') { this.landFloat(); return; }
    this.drag = null;
    if (d.kind === 'multi') {
      this.refreshOutline();
      this.buildToolbar();
      if (d.members.some(m => JSON.stringify(this.space.item(m.id)) !== JSON.stringify(m.start))) { this.commit(); this.app.sound && this.app.sound.play('place'); }
      return;
    }
    if (d.kind === 'item') {
      const it = this.space.item(d.id);
      if (!d.def.cut) {
        if (d.res) this.finalizeFree(it, d.res);
        else Object.assign(it, clone(d.start));
        this.space.syncItem(it);
        this.space.syncItems();
        this.app.sound && this.app.sound.play('place');
      }
      this.refreshOutline();
      this.buildToolbar();
      if (JSON.stringify(this.space.item(d.id)) !== JSON.stringify(d.start)) this.commit();
    }
  }

  cancelMode() {
    const m = this.mode;
    if (!m) return;
    if (m.kind === 'float') {
      const f = m.f;
      if (m.landing) return;
      f.preview.removeFromParent();
      this.space.previewRuns = null;
      if (f.fromDrag) {
        this.space.data.rooms.push(...f.rooms);
        for (let i = 0; i < f.itemObjs.length; i++) f.itemObjs[i].position.copy(f.itemBase[i]);
        this.space.excludeSid = null;
        this.drag = null;
      }
      this.space.rebuild();
    } else if (m.kind === 'item' || m.kind === 'run') {
      this.space.data.items = this.space.data.items.filter(i => i.id !== 'ghost');
      this.space.syncItems();
      this.space.rebuild();
    }
    this.mode = null;
    this.hint('');
    this.e.requestRender();
  }

  // actions -------------------------------------------------------------
  rotate(dir = 1) {
    if (this.mode && this.mode.kind === 'run') return;
    if (this.mode && this.mode.kind === 'float') {
      const f = this.mode.f;
      this.rotateRooms(f.rooms, f.items, f.cx, f.cz, dir);
      this.rebuildFloat();
      if (this.lastPointer) { f.grab = null; this.placeMove(this.lastPointer); }
      return;
    }
    if (this.mode && this.mode.kind === 'item') {
      const it = this.mode.it;
      if (!this.mode.def.cut) { it.r = (it.r || 0) + dir * Math.PI / 4; this.space.syncItem(it); }
      return;
    }
    const s = this.sel;
    if (!s) return;
    if (s.type === 'struct') {
      const rooms = this.space.structRooms(s.sid);
      const items = this.space.data.items.filter(i => i.sid === s.sid && !i.par);
      const b = this.rectBounds(rooms);
      const cx = snap((b.x0 + b.x1) / 2), cz = snap((b.z0 + b.z1) / 2);
      const backup = clone(this.space.data);
      this.rotateRooms(rooms, items, cx, cz, dir);
      const others = this.space.data.rooms.filter(r => r.sid !== s.sid);
      if (rooms.some(r => others.some(q => overlaps(r, q)))) { this.space.data = backup; this.toast('No room to rotate here'); return; }
      this.space.rebuild();
      this.space.syncItems();
      this.refreshOutline();
      this.commit();
    } else if (s.type === 'item') {
      const it = this.space.item(s.id);
      const def = itemDef(it.t);
      if (def.mount === 'wall' || it.lock) return;
      if (def.cut) {
        const info = this.space.openingInfo(it);
        it.r = (it.r || 0) + Math.PI;
      } else it.r = (it.r || 0) + dir * Math.PI / 4;
      this.space.syncItem(it);
      this.space.flushWalls();
      this.refreshOutline();
      this.commit();
    }
  }

  rotateRooms(rooms, items, cx, cz, dir) {
    for (const r of rooms) {
      const { x, z, w, d } = r;
      if (dir > 0) { r.x = cx + (z - cz); r.z = cz - (x + w - cx); }
      else { r.x = cx - (z + d - cz); r.z = cz + (x - cx); }
      r.w = d; r.d = w;
    }
    for (const it of items) {
      const px = it.p[0], pz = it.p[2];
      if (dir > 0) { it.p[0] = cx + (pz - cz); it.p[2] = cz - (px - cx); }
      else { it.p[0] = cx - (pz - cz); it.p[2] = cz + (px - cx); }
      it.r = (it.r || 0) + dir * Math.PI / 2;
    }
  }

  duplicate() {
    const s = this.sel;
    if (!s) return;
    if (s.type === 'struct') {
      const sid = uid('S');
      const map = new Map();
      const rooms = clone(this.space.structRooms(s.sid)).map(r => ({ ...r, id: uid('r'), sid }));
      const items = clone(this.space.data.items.filter(i => i.sid === s.sid)).map(i => { const n = uid('i'); map.set(i.id, n); return { ...i, id: n, sid }; });
      for (const i of items) if (i.par) i.par = map.get(i.par) || null;
      this.select(null);
      this.beginFloat({ sid, rooms, items, isNew: true });
      this.hint(`Click to place the copy · <span class="kbd">R</span> rotate · <span class="kbd">Esc</span> cancel`);
    } else if (s.type === 'item' || s.type === 'multi') {
      const roots = s.type === 'multi' ? this.topLevel(s.ids) : [s.id];
      const out = [];
      for (const id of roots) {
        const it = this.space.item(id);
        if (!it || itemDef(it.t)?.cut) continue;
        out.push(this.copyTree(id));
      }
      if (!out.length) return;
      this.space.syncItems();
      this.pendingPop = out.length === 1 ? out[0] : null;
      this.select(out.length > 1 ? { type: 'multi', ids: out } : { type: 'item', id: out[0] });
      this.commit();
    }
  }

  copyTree(id) {
    const ids = this.descendants(id);
    const map = new Map();
    for (const i of ids) map.set(i, uid(this.space.item(i).t === 'group' ? 'g' : 'i'));
    const copies = this.space.data.items.filter(i => ids.has(i.id)).map(src => {
      const n = { ...clone(src), id: map.get(src.id) };
      if (src.par && map.has(src.par)) n.par = map.get(src.par);
      if (src.id === id) { n.p[0] = r4(n.p[0] + 0.4); n.p[2] = r4(n.p[2] + 0.4); }
      return n;
    });
    this.space.data.items.push(...copies);
    return map.get(id);
  }

  toggleLock() {
    const it = this.space.item(this.sel.id);
    it.lock = !it.lock;
    this.space.syncItem(it);
    this.buildToolbar();
    this.commit();
  }

  remove() {
    const s = this.sel;
    if (!s) return;
    if (s.type === 'struct') {
      const rooms = this.space.structRooms(s.sid);
      const pts = rooms.map(r => new THREE.Vector3(r.x + r.w / 2, FLOOR_Y, r.z + r.d / 2));
      this.space.data.rooms = this.space.data.rooms.filter(r => r.sid !== s.sid);
      this.space.data.items = this.space.data.items.filter(i => i.sid !== s.sid);
      this.select(null);
      this.space.rebuild();
      this.space.syncItems();
      this.fx.dust(pts, 1.6);
      this.commit();
    } else if (s.type === 'item' || s.type === 'multi') {
      const roots = (s.type === 'multi' ? s.ids : [s.id]).filter(id => { const it = this.space.item(id); return it && !it.lock; });
      if (!roots.length) return;
      const kill = new Set();
      for (const id of roots) for (const x of this.descendants(id)) kill.add(x);
      const wasCut = roots.some(id => itemDef(this.space.item(id).t)?.cut);
      this.space.data.items = this.space.data.items.filter(i => !kill.has(i.id));
      this.select(null);
      this.space.syncItems();
      if (wasCut) this.space.rebuild();
      this.commit();
    } else if (s.type === 'wall') this.removeWall();
  }
}

const BAD = new THREE.MeshStandardMaterial({ color: 0xd98270, roughness: 0.8, transparent: true, opacity: 0.75 });
