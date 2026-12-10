// Gzowo Land: one Space (rooms + items) and its live three.js scene, incl. cutaway walls
import * as THREE from 'three';
import { buildFloors, buildWalls, buildCeilings, wallSegments, roomsBox, G, FLOOR_Y } from './structure.js';
import { buildItem, itemDef, applyMats } from './catalog.js';

const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9);
const clone = o => JSON.parse(JSON.stringify(o));

export function emptySpace(name = 'My Space') {
  return { v: 1, id: uid('s'), name, created: Date.now(), updated: Date.now(), rooms: [], items: [], wallOff: [], env: { time: 17.2, north: 35, weather: 'clear', walls: 'cut' } };
}

export class Space {
  constructor(engine, data) {
    this.e = engine;
    this.root = new THREE.Group();
    this.root.name = 'space';
    engine.world.add(this.root);
    this.floors = null;
    this.walls = null;
    this.itemsG = new THREE.Group();
    this.root.add(this.itemsG);
    this.objs = new Map();
    this.json = new Map();
    this.wallMode = 'cut';
    this.ceilingsOn = false;
    this.pending = 0;
    this._lampsDirty = true;
    this.load(data);
    this._tick = engine.addTicker(dt => this.tick(dt));
  }

  dispose() {
    this._tick();
    if (this.e.probeOwner === this) this.e.probeOwner = null;
    for (const l of this.e.lampLights) l.intensity = 0;
    this.e.world.remove(this.root);
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }

  load(data) {
    this.data = clone(data);
    this.data.rooms ||= []; this.data.items ||= []; this.data.wallOff ||= []; this.data.env ||= {};
    this.rebuild();
    this.syncItems();
    this.e.setEnv({ time: this.data.env.time ?? 17.2, north: this.data.env.north ?? 35, weather: this.data.env.weather || 'clear' });
    this.e.setCanopy(!!this.data.env.trees, 0);
    this.wallMode = this.data.env.walls || 'cut';
  }

  snapshot() { return clone(this.data); }

  room(id) { return this.data.rooms.find(r => r.id === id); }
  item(id) { return this.data.items.find(i => i.id === id); }
  structRooms(sid) { return this.data.rooms.filter(r => r.sid === sid); }
  structItems(sid) { return this.data.items.filter(i => i.sid === sid && !i.par); }

  rebuild() {
    for (const k of ['floors', 'walls', 'ceilings']) if (this[k]) { this.root.remove(this[k]); this[k].traverse(o => o.geometry && o.geometry.dispose()); this[k] = null; }
    const rooms = this.data.rooms.filter(r => !this.excludeSid || r.sid !== this.excludeSid);
    this.floors = buildFloors(rooms);
    this.walls = buildWalls(rooms, run => this.openingsOn(run), new Set(this.data.wallOff));
    this.root.add(this.floors, this.walls);
    if (this.ceilingsOn) { this.ceilings = buildCeilings(rooms); this.root.add(this.ceilings); }
    this.runs = this.walls.userData.runs;
    const b = rooms.length ? roomsBox(rooms, 1) : new THREE.Box3(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2, 4));
    for (const o of this.objs.values()) if (!o.parent || o.parent === this.itemsG) b.expandByObject(o);
    this.e.fitShadow(b);
    this.e.weather && this.e.weather.setArea(b, rooms);
    this.updateProbe();
    this.updateCutaway(true);
    this.e.requestRender();
  }

  openingInfo(it) {
    const def = itemDef(it.t);
    if (!def || !def.cut) return null;
    const axis = Math.abs(Math.sin(it.r || 0)) > 0.5 ? 'z' : 'x';
    const line = Math.round((axis === 'x' ? it.p[2] : it.p[0]) / G);
    const sx = it.s ? it.s[0] : 1, sy = it.s ? it.s[1] : 1;
    return { axis, line, u: axis === 'x' ? it.p[0] : it.p[2], w: def.cut.w * sx, h: def.cut.h * sy, sill: def.cut.sill * sy, id: it.id };
  }

  openingsOn(run) {
    const out = [];
    for (const it of this.data.items) {
      if (this.excludeSid && it.sid === this.excludeSid) continue;
      const o = this.openingInfo(it);
      if (o && o.axis === run.axis && o.line === run.line && o.u + o.w / 2 > run.start && o.u - o.w / 2 < run.end) out.push(o);
    }
    return out;
  }

  buildPreview(rooms, items) {
    const g = new THREE.Group();
    const ops = run => {
      const out = [];
      for (const it of items) {
        const o = this.openingInfo(it);
        if (o && o.axis === run.axis && o.line === run.line && o.u + o.w / 2 > run.start && o.u - o.w / 2 < run.end) out.push(o);
      }
      return out;
    };
    g.add(buildFloors(rooms));
    const w = buildWalls(rooms, ops, new Set());
    g.add(w);
    g.userData.runs = w.userData.runs;
    return g;
  }

  runAt(axis, line, u) {
    return this.runs.find(r => r.axis === axis && r.line === line && u >= r.start - 0.01 && u <= r.end + 0.01);
  }

  // items ---------------------------------------------------------------
  syncItems() {
    const seen = new Set();
    const byId = new Map(this.data.items.map(i => [i.id, i]));
    const order = [];
    const visit = (it, depth = 0) => { if (seen.has(it.id) || depth > 20) return; const p = it.par && byId.get(it.par); if (p) visit(p, depth + 1); seen.add(it.id); order.push(it); };
    for (const it of this.data.items) visit(it);
    const alive = new Set(order.map(i => i.id));
    for (const [id, o] of this.objs) if (!alive.has(id)) { o.removeFromParent(); this.objs.delete(id); this.json.delete(id); }
    for (const it of order) this.syncItem(it);
    this.e.requestRender();
  }

  syncItem(it) {
    const j = JSON.stringify(it);
    let o = this.objs.get(it.id);
    const prev = this.json.get(it.id);
    if (o && prev === j) return o;
    const prevRec = prev ? JSON.parse(prev) : null;
    const needsBuild = !o || !prevRec || prevRec.t !== it.t || prevRec.img !== it.img || JSON.stringify(prevRec.opt) !== JSON.stringify(it.opt);
    const matsChanged = !needsBuild && JSON.stringify(prevRec.mats) !== JSON.stringify(it.mats);
    if (needsBuild) {
      const old = o;
      o = new THREE.Group();
      o.userData = { kind: 'item', id: it.id };
      const body = new THREE.Group(); body.name = 'body';
      const kids = new THREE.Group(); kids.name = 'kids';
      o.add(body, kids);
      if (old) { for (const k of [...old.getObjectByName('kids').children]) kids.add(k); old.removeFromParent(); }
      this.objs.set(it.id, o);
      this.pending++;
      buildItem(it, this).then(model => {
        if (this.objs.get(it.id) !== o) return;
        body.add(model);
        o.userData.ready = true;
        const cur = this.item(it.id);
        if (cur && JSON.stringify(cur.mats) !== JSON.stringify(it.mats)) applyMats(model, cur.mats);
        this._lampsDirty = true;
        this.e.requestRender();
        this.onItemReady && this.onItemReady(it.id);
      }).catch(err => console.warn('item failed', it.t, err)).finally(() => { if (--this.pending === 0) this.e.scheduleProbe(150); });
    }
    const parentObj = it.par && this.objs.get(it.par);
    const host = parentObj ? parentObj.getObjectByName('kids') : this.itemsG;
    if (o.parent !== host) host.add(o);
    o.position.fromArray(it.p);
    o.rotation.set(it.rx || 0, it.r || 0, it.rz || 0);
    o.getObjectByName('body').scale.fromArray(it.s || [1, 1, 1]);
    o.userData.item = it;
    this.json.set(it.id, j);
    if (matsChanged && o.userData.ready) { applyMats(o.getObjectByName('body'), it.mats); this.e.requestRender(); }
    if (it.id !== 'ghost') this.e.scheduleProbe(900);
    if (itemDef(it.t)?.light) this._lampsDirty = true;
    const prevCut = prevRec && itemDef(prevRec.t)?.cut;
    if (itemDef(it.t)?.cut || prevCut) {
      if (!prevRec || prevRec.p.join() !== it.p.join() || prevRec.r !== it.r || JSON.stringify(prevRec.s) !== JSON.stringify(it.s)) this._wallsDirty = true;
    }
    return o;
  }

  probeWalls(up) {
    if (!this.runs) return;
    for (const run of this.allRuns()) {
      const g = run.obj.userData;
      if (up) { g.kSaved = g.k; g.k = 0; } else g.k = g.kSaved ?? g.k;
      this._applyRun(run);
    }
  }

  updateProbe() {
    this.e.probeOwner = this;
    const closed = this.data.rooms.filter(r => !r.open && (!this.excludeSid || r.sid !== this.excludeSid));
    const rooms = closed.length ? closed : this.data.rooms;
    if (!rooms.length) { this.e.setProbe(null); return; }
    const c = roomsBox(rooms).getCenter(new THREE.Vector3());
    c.y = FLOOR_Y + 1.25;
    this.e.setProbe(c);
  }

  setCeilings(on) { this.ceilingsOn = on; this.rebuild(); }

  whenReady(timeout = 8000) {
    const t0 = performance.now();
    return new Promise(res => {
      const check = () => (this.pending <= 0 || performance.now() - t0 > timeout ? res() : setTimeout(check, 80));
      check();
    });
  }

  updateLamps() {
    this._lampsDirty = false;
    this._night = this.e.night;
    const lights = this.e.lampLights, cam = this.e.camera.position;
    const list = [];
    for (const it of this.data.items) {
      const def = itemDef(it.t);
      if (!def || !def.light || (it.opt && it.opt.off)) continue;
      const o = this.objs.get(it.id);
      if (!o || !o.userData.ready || !o.parent) continue;
      const bulb = o.getObjectByName('Bulb');
      const pos = new THREE.Vector3();
      if (bulb) bulb.getWorldPosition(pos);
      else {
        const b = new THREE.Box3().setFromObject(o.getObjectByName('body'));
        b.getCenter(pos);
        if (def.mount === 'ceiling') pos.y = b.min.y + 0.08; else if (def.mount !== 'wall') pos.y = b.max.y - 0.12;
      }
      list.push({ pos, k: def.light, d: pos.distanceToSquared(cam) });
    }
    list.sort((a, b) => a.d - b.d);
    const night = this.e.night;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i], e = list[i];
      if (!e) { l.intensity = 0; continue; }
      l.position.copy(e.pos);
      l.intensity = e.k * (this.lampBoost ?? 1) * (2.2 + 10 * night);
      l.distance = 7;
    }
    this.e.requestRender();
  }

  flushWalls() {
    if (this._wallsDirty) { this._wallsDirty = false; this.rebuild(); }
  }

  // cutaway ---------------------------------------------------------------
  setWallMode(m) { this.wallMode = m; this.data.env.walls = m; this.updateCutaway(); }

  updateCutaway(instant = false) {
    if (!this.runs) return;
    const cam = this.e.camera.position;
    const rooms = this.data.rooms;
    const c = rooms.length ? roomsBox(rooms).getCenter(new THREE.Vector3()) : new THREE.Vector3();
    const toCam = new THREE.Vector2(cam.x - c.x, cam.z - c.z).normalize();
    for (const run of this.allRuns()) {
      const g = run.obj.userData;
      let goal = 0;
      if (this.wallMode === 'down') goal = 1;
      else if (this.wallMode === 'cut') {
        const mid = (run.start + run.end) / 2, lc = run.line * G;
        const mx = run.axis === 'x' ? mid : lc, mz = run.axis === 'x' ? lc : mid;
        const side = run.axis === 'x' ? Math.sign(cam.z - mz) : Math.sign(cam.x - mx);
        const camRoom = side > 0 ? run.plus : run.minus;
        const n = run.axis === 'x' ? new THREE.Vector2(0, side) : new THREE.Vector2(side, 0);
        const facing = n.dot(toCam);
        if (!camRoom && facing > 0.2) goal = 1;
        else if (camRoom && (side > 0 ? run.minus : run.plus) && facing > 0.2 && new THREE.Vector2(mx - c.x, mz - c.z).dot(toCam) > 0.3) goal = 1;
      }
      g.goal = goal;
      if (instant) { g.k = goal; this._applyRun(run); }
    }
    this._cutDirty = true;
    this.e.requestRender();
  }

  allRuns() { return this.previewRuns ? this.runs.concat(this.previewRuns) : this.runs; }

  _applyRun(run) {
    const g = run.obj.userData;
    const lowered = g.k > 0.985;
    g.full.scale.y = lowered ? 1 : 1 + (g.ratio - 1) * g.k;
    g.full.visible = true;
    if (!g.mats) g.mats = g.full.material;
    g.full.material = lowered ? SHADOW_ONLY : g.mats;
    g.full.userData.ghost = lowered;
    g.stub.visible = lowered;
    run.lowered = g.k > 0.5;
  }

  tick(dt) {
    if (this._lampsDirty || this._night !== this.e.night) this.updateLamps();
    if (!this.runs) return false;
    let anim = false;
    const k = 1 - Math.exp(-dt * 9);
    for (const run of this.allRuns()) {
      const g = run.obj.userData;
      if (Math.abs(g.goal - g.k) > 0.001) {
        g.k += (g.goal - g.k) * k;
        if (Math.abs(g.goal - g.k) < 0.002) g.k = g.goal;
        this._applyRun(run);
        anim = true;
      }
    }
    if (anim || this._cutDirty) { this._cutDirty = false; this._hideWallItems(); }
    return anim;
  }

  _hideWallItems() {
    for (const it of this.data.items) {
      const o = this.objs.get(it.id);
      if (!o || it.id === 'ghost') continue;
      const def = itemDef(it.t);
      if (!def) continue;
      let hide = false;
      if (this.excludeSid && it.sid === this.excludeSid) hide = false;
      else if (def.cut) {
        const info = this.openingInfo(it);
        const run = this.runAt(info.axis, info.line, info.u);
        hide = !run || run.lowered;
      } else if (def.mount === 'wall' && !it.par) {
        const nx = Math.sin(it.r || 0), nz = Math.cos(it.r || 0);
        const d = (def.size ? def.size[2] : 0.05) * (it.s ? it.s[2] : 1) / 2 + 0.1;
        const bx = it.p[0] - nx * d, bz = it.p[2] - nz * d;
        const axis = Math.abs(nz) > Math.abs(nx) ? 'x' : 'z';
        const run = axis === 'x' ? this.runAt('x', Math.round(bz / G), bx) : this.runAt('z', Math.round(bx / G), bz);
        hide = !!(run && run.lowered);
      }
      o.visible = !hide;
    }
  }

  bounds() {
    const b = this.data.rooms.length ? roomsBox(this.data.rooms) : new THREE.Box3();
    for (const o of this.objs.values()) if (o.parent === this.itemsG) b.expandByObject(o);
    if (b.isEmpty()) b.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2, 3));
    return b;
  }
}
