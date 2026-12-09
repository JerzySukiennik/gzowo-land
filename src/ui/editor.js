// Gzowo Land: build mode (dock catalog, placing and snapping structures, items, selection, undo)
import * as THREE from 'three';
import { icon, h } from './icons.js';
import { CATEGORIES, itemsIn, itemDef, buildItem } from '../world/catalog.js';
import { TEMPLATES } from '../world/templates.js';
import { G, FLOOR_Y, T, wallSegments } from '../world/structure.js';
import { SURFACES, PALETTE } from '../world/materials.js';
import { uid } from '../world/space.js';
import { FX, outlineRects, outlineBox } from './fx.js';
import * as store from '../store.js';

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const clone = o => JSON.parse(JSON.stringify(o));
const snap = (v, s = G) => Math.round(v / s) * s;
const LIFT = 0.55;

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
    this._tick = this.e.addTicker(dt => this.tick(dt));
    space.onItemReady = id => this.onItemReady(id);
    this.orbit.frame(space.bounds(), { pad: 1.1, yaw: 0.78, pitch: 0.62 });
    this.setCat(space.data.rooms.length ? 'seating' : 'build');
    this.updateUndo();
    this.hint(space.data.rooms.length ? '' : 'Start with a structure, or drop anything straight into the void');
  }

  close() {
    this.cancelMode();
    this.select(null);
    this.e.canvas.removeEventListener('pointerdown', this._down);
    removeEventListener('pointermove', this._move);
    removeEventListener('pointerup', this._up);
    removeEventListener('keydown', this._key);
    removeEventListener('keyup', this._keyUp);
    this._tick && this._tick();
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
      <button class="ibtn" data-a="walls">${icon('walls')}<span class="tip below">Walls</span></button>
    </div>`);
    tr.querySelector('[data-a=undo]').onclick = () => this.undo();
    tr.querySelector('[data-a=redo]').onclick = () => this.redo();
    tr.querySelector('[data-a=walls]').onclick = () => this.cycleWalls();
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
        if (p.userData.kind === 'item') return { kind: 'item', id: p.userData.id, hit, obj: p };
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
    if (e.button !== 0) return;
    if (this.mode) { this.placeCommit(e); return; }
    const p = this.pick(e);
    this.down = { x: e.clientX, y: e.clientY, pick: p, t: performance.now() };
    if (p && p.kind === 'item') {
      const it = this.space.item(p.id);
      if (it && !it.lock) { this.down.dragItem = p.id; return; }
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
    const d = this.down;
    if (d && !this.drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      if (d.dragItem) { this.select({ type: 'item', id: d.dragItem }); this.beginItemDrag(d.dragItem, e); }
      else if (d.dragStruct) this.beginStructDrag(d.dragStruct, e);
    }
    if (this.drag) this.dragMove(e);
  }

  onUp(e) {
    const d = this.down;
    this.down = null;
    if (this.drag) { this.dragEnd(e); return; }
    if (!d || this.orbit.lastMoved > 6) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    const p = d.pick;
    if (!p) { this.select(null); return; }
    if (p.kind === 'item') this.select({ type: 'item', id: p.id });
    else if (p.kind === 'floor') this.select({ type: 'struct', sid: p.room.sid, room: p.room });
    else if (p.kind === 'wall') this.selectWall(p);
  }

  onKey(e) {
    const tag = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.isContentEditable);
    if (tag) return;
    const k = e.key.toLowerCase();
    const mod = e.metaKey || e.ctrlKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && k === 'd') { e.preventDefault(); this.duplicate(); return; }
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
    if (!sel) { this.tool.classList.add('hide'); return; }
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
      const o = this.space.objs.get(sel.id);
      if (o) {
        const b = new THREE.Box3().setFromObject(o.getObjectByName('body'));
        if (!b.isEmpty()) { sel.outline = outlineBox(b); this.e.overlay.add(sel.outline); }
      }
    } else if (sel.type === 'wall') {
      const r = sel.run, lc = r.line * G;
      const b = r.axis === 'x' ? new THREE.Box3(new THREE.Vector3(r.start, 0, lc - 0.07), new THREE.Vector3(r.end, FLOOR_Y + r.h, lc + 0.07))
        : new THREE.Box3(new THREE.Vector3(lc - 0.07, 0, r.start), new THREE.Vector3(lc + 0.07, FLOOR_Y + r.h, r.end));
      sel.outline = outlineBox(b);
      this.e.overlay.add(sel.outline);
    }
    this.e.requestRender();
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
      return [
        ['rotate', 'Rotate  R', () => this.rotate(1), it?.lock],
        ['copy', 'Duplicate  ⌘D', () => this.duplicate()],
        [it?.lock ? 'lock' : 'unlock', it?.lock ? 'Unlock' : 'Lock', () => this.toggleLock()],
        ['trash', 'Delete', () => this.remove(), it?.lock, 'danger'],
      ];
    }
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
    if (this.orbit.update && this._lastCam !== this.camKey()) { this._lastCam = this.camKey(); this.space.updateCutaway(); }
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
      const clear = h(`<button class="sw" title="Original" style="background:linear-gradient(135deg,#fff 45%,#c2413a 47%,#c2413a 53%,#fff 55%)"></button>`);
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
  startItem(t) {
    this.cancelMode();
    this.select(null);
    const def = itemDef(t);
    const it = { id: 'ghost', t, p: [0, FLOOR_Y, 0], r: 0 };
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
    const size = def.size || [0.5, 0.5, 0.5], sc = it.s || [1, 1, 1];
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
      p = [snap(pt.x, 0.02), pt.y, snap(pt.z, 0.02)];
      if (s.kind === 'item') { parent = s.itemId; sid = this.space.item(s.itemId)?.sid ?? null; }
      else { this.clearWalls(p, size, sc, r); sid = (s.room || this.roomAt(p[0], p[2]))?.sid ?? null; }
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
    }
  }

  dragEnd(e) {
    const d = this.drag;
    if (d.kind === 'struct') { this.landFloat(); return; }
    this.drag = null;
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
    } else if (m.kind === 'item') {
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
    } else if (s.type === 'item') {
      const it = this.space.item(s.id);
      if (itemDef(it.t).cut) return;
      const n = { ...clone(it), id: uid('i') };
      n.p[0] += 0.4; n.p[2] += 0.4;
      this.space.data.items.push(n);
      this.space.syncItem(n);
      this.pendingPop = n.id;
      this.select({ type: 'item', id: n.id });
      this.commit();
    }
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
    } else if (s.type === 'item') {
      const it = this.space.item(s.id);
      if (!it || it.lock) return;
      const kill = new Set([s.id]);
      let grew = true;
      while (grew) { grew = false; for (const i of this.space.data.items) if (i.par && kill.has(i.par) && !kill.has(i.id)) { kill.add(i.id); grew = true; } }
      const wasCut = !!itemDef(it.t).cut;
      this.space.data.items = this.space.data.items.filter(i => !kill.has(i.id));
      this.select(null);
      this.space.syncItems();
      if (wasCut) this.space.rebuild();
      this.commit();
    } else if (s.type === 'wall') this.removeWall();
  }
}

const BAD = new THREE.MeshStandardMaterial({ color: 0xd98270, roughness: 0.8, transparent: true, opacity: 0.75 });
