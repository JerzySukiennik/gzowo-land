// Gzowo Land: first-person walking through a space (walls, doorways and furniture collide)
import * as THREE from 'three';
import { icon, h } from './icons.js';
import { itemDef } from '../world/catalog.js';
import { FLOOR_Y, T } from '../world/structure.js';
import { stationName, nextStation } from '../engine/sound.js';

const R = 0.22, EYE = 1.6, WALK = 1.5, RUN = 3.0;
const ray = new THREE.Raycaster();

export function useItem(host, origin, dir, reach = Infinity, walls = false) {
  const sp = host.space;
  ray.set(origin, dir);
  ray.far = reach;
  const targets = [sp.itemsG];
  if (walls && sp.walls) targets.push(sp.walls);
  for (const hit of ray.intersectObjects(targets, true)) {
    let ok = true;
    for (let p = hit.object; p; p = p.parent) if (!p.visible) { ok = false; break; }
    if (!ok) continue;
    let id = null;
    for (let p = hit.object; p; p = p.parent) if (p.userData.kind === 'item') id = p.userData.id;
    if (!id) return false;
    const it = sp.item(id), def = itemDef(it && it.t);
    if (!def || !(def.radio || def.light)) return false;
    const opt = { ...(it.opt || {}) };
    let msg;
    if (def.radio) {
      const st = nextStation(opt.st);
      if (st) opt.st = st; else delete opt.st;
      msg = st ? 'Radio: ' + stationName(st) : 'Radio off';
      host.app.sound && (st ? host.app.sound.play('tune') : host.app.sound.play('switch', { on: false }));
    } else {
      if (opt.off) delete opt.off; else opt.off = true;
      host.app.sound && host.app.sound.play('switch', { on: !opt.off });
    }
    if (Object.keys(opt).length) it.opt = opt; else delete it.opt;
    if (def.light) sp.syncItem(it);
    if (host.itemUsed) host.itemUsed(it);
    if (msg) host.toast(msg);
    host.e.requestRender();
    return true;
  }
  return false;
}

export class Walk {
  constructor(host) {
    this.host = host;
    this.on = false;
    this.e = host.e;
    this._key = e => this.onKey(e, true);
    this._keyUp = e => this.onKey(e, false);
    this._mouse = e => this.onMouse(e);
    this._down = e => this.onDown(e);
    this._up = () => { this.dragging = false; };
    this._lock = () => this.onLock();
  }

  open() {
    if (this.on) return;
    const host = this.host, sp = host.space, e = this.e;
    if (!sp.data.rooms.length) { host.toast('Build a room first, then walk around it'); return; }
    host.closePanel && host.closePanel();
    host.cancelMode && host.cancelMode();
    host.select && host.select(null);
    this.on = true;
    this.keys = new Set();
    this.saved = { walls: sp.wallMode, ceil: !!sp.ceilingsOn, fov: e.camera.fov, near: e.camera.near };
    host.orbit.paused = true;
    host.root.classList.add('walking');
    sp.wallMode = 'up';
    sp.setCeilings(true);
    sp.updateCutaway(true);
    e.camera.near = 0.05;
    e.setFov(68);
    this.build();
    const t = host.orbit.cur.target;
    let start = this.roomAt(t.x, t.z) ? new THREE.Vector2(t.x, t.z) : null;
    if (!start) { const r = sp.data.rooms.find(q => !q.open) || sp.data.rooms[0]; start = new THREE.Vector2(r.x + r.w / 2, r.z + r.d / 2); }
    this.pos = this.freeSpot(start);
    this.yaw = host.orbit.cur.yaw;
    this.pitch = -0.05;
    this.y = this.floorAt(this.pos.x, this.pos.y) + EYE;
    this.bob = 0;
    this.ui = h(`<div class="walkui"><div class="cross"></div><div class="card walkbar pop">
      <button class="ibtn" data-a="x">${icon('close')}<span class="tip">Leave  Esc</span></button>
      <span><b>WASD</b> walk · <b>drag</b> or <b>click</b> to look · <b>Shift</b> run · <b>click</b> lamps and radios</span></div></div>`);
    this.ui.querySelector('[data-a=x]').onclick = () => this.close();
    host.root.append(this.ui);
    addEventListener('keydown', this._key, true);
    addEventListener('keyup', this._keyUp, true);
    addEventListener('mousemove', this._mouse);
    addEventListener('mouseup', this._up);
    e.canvas.addEventListener('mousedown', this._down);
    document.addEventListener('pointerlockchange', this._lock);
    this._tick = e.addTicker(dt => this.tick(dt));
    this.apply();
    e.requestRender();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    const host = this.host, sp = host.space, e = this.e;
    if (document.pointerLockElement) document.exitPointerLock();
    removeEventListener('keydown', this._key, true);
    removeEventListener('keyup', this._keyUp, true);
    removeEventListener('mousemove', this._mouse);
    removeEventListener('mouseup', this._up);
    e.canvas.removeEventListener('mousedown', this._down);
    document.removeEventListener('pointerlockchange', this._lock);
    this._tick && this._tick();
    this.ui.remove();
    host.root.classList.remove('walking');
    sp.wallMode = this.saved.walls;
    sp.setCeilings(this.saved.ceil);
    sp.updateCutaway(true);
    e.camera.near = this.saved.near;
    e.setFov(this.saved.fov);
    host.orbit.paused = false;
    host.orbit._apply();
    host.app.sound && host.app.sound.steps && host.app.sound.steps(false);
    e.requestRender();
  }

  roomAt(x, z) {
    return this.host.space.data.rooms.find(r => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d) || null;
  }

  floorAt(x, z) { return this.roomAt(x, z) ? FLOOR_Y : 0; }

  build() {
    const sp = this.host.space, boxes = [];
    const doors = sp.data.items.map(it => sp.openingInfo(it)).filter(o => o && o.sill < 0.12);
    for (const run of sp.runs || []) {
      const lc = run.line * 0.5;
      let segs = [[run.start, run.end]];
      for (const d of doors) {
        if (d.axis !== run.axis || d.line !== run.line) continue;
        const a = d.u - d.w / 2 + 0.04, b = d.u + d.w / 2 - 0.04;
        segs = segs.flatMap(([s, t]) => (b <= s || a >= t) ? [[s, t]] : [[s, a], [b, t]].filter(([p, q]) => q - p > 0.01));
      }
      for (const [s, t] of segs) {
        if (run.axis === 'x') boxes.push({ x0: s, x1: t, z0: lc - T / 2, z1: lc + T / 2 });
        else boxes.push({ x0: lc - T / 2, x1: lc + T / 2, z0: s, z1: t });
      }
    }
    for (const it of sp.data.items) {
      if (it.par || it.id === 'ghost') continue;
      const def = itemDef(it.t);
      if (!def || def.flat || def.cut || def.mount === 'wall' || def.mount === 'ceiling') continue;
      const o = sp.objs.get(it.id);
      if (!o || !o.visible) continue;
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty() || b.max.y - b.min.y < 0.18 || b.min.y > FLOOR_Y + 1.0) continue;
      const sx = b.max.x - b.min.x, sz = b.max.z - b.min.z;
      if (sx > 8 || sz > 8) continue;
      boxes.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, item: true });
    }
    this.boxes = boxes;
    const bb = sp.bounds();
    this.lim = { x0: bb.min.x - 6, x1: bb.max.x + 6, z0: bb.min.z - 6, z1: bb.max.z + 6 };
  }

  resolve(p) {
    for (let k = 0; k < 4; k++) {
      let hit = false;
      for (const b of this.boxes) {
        const x0 = b.x0 - R, x1 = b.x1 + R, z0 = b.z0 - R, z1 = b.z1 + R;
        if (p.x <= x0 || p.x >= x1 || p.y <= z0 || p.y >= z1) continue;
        const dl = p.x - x0, dr = x1 - p.x, dt = p.y - z0, db = z1 - p.y;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) p.x = x0; else if (m === dr) p.x = x1; else if (m === dt) p.y = z0; else p.y = z1;
        hit = true;
      }
      if (!hit) break;
    }
    p.x = Math.max(this.lim.x0, Math.min(this.lim.x1, p.x));
    p.y = Math.max(this.lim.z0, Math.min(this.lim.z1, p.y));
    return p;
  }

  inside(p) {
    return this.boxes.some(b => p.x > b.x0 - R && p.x < b.x1 + R && p.y > b.z0 - R && p.y < b.z1 + R);
  }

  freeSpot(start) {
    if (!this.inside(start)) return start.clone();
    for (let r = 0.3; r < 6; r += 0.3) {
      for (let a = 0; a < 16; a++) {
        const p = new THREE.Vector2(start.x + Math.cos(a / 16 * Math.PI * 2) * r, start.y + Math.sin(a / 16 * Math.PI * 2) * r);
        if (!this.inside(p) && this.roomAt(p.x, p.y)) return p;
      }
    }
    return start.clone();
  }

  onKey(e, down) {
    const k = e.key.toLowerCase();
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) return;
    if (k === 'escape' && down) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!document.pointerLockElement) this.close();
      return;
    }
    const map = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r', shift: 'run' };
    if (map[k]) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (down) this.keys.add(map[k]); else this.keys.delete(map[k]);
      if (down) this.e.requestRender();
    } else if (down && !e.metaKey && !e.ctrlKey) e.stopImmediatePropagation();
  }

  onDown(e) {
    if (e.button !== 0) return;
    if (document.pointerLockElement === this.e.canvas) {
      const cam = this.e.camera;
      useItem(this.host, cam.position, cam.getWorldDirection(new THREE.Vector3()), 3.2, true);
      return;
    }
    this.dragging = true;
    this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
  }

  onMouse(e) {
    const locked = document.pointerLockElement === this.e.canvas;
    if (!locked && !this.dragging) return;
    const k = locked ? 0.0022 : 0.0042;
    this.yaw -= e.movementX * k;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * k));
    if (!locked && this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 6) this.downAt.moved = true;
    this.apply();
    this.e.requestRender(false);
  }

  onLock() {
    this.ui.classList.toggle('locked', document.pointerLockElement === this.e.canvas);
  }

  tick(dt) {
    if (!this.on) return false;
    if (this.downAt && !this.dragging) {
      if (!this.downAt.moved && performance.now() - this.downAt.t < 300 && this.e.canvas.requestPointerLock) this.e.canvas.requestPointerLock();
      this.downAt = null;
    }
    const f = (this.keys.has('f') ? 1 : 0) - (this.keys.has('b') ? 1 : 0);
    const s = (this.keys.has('r') ? 1 : 0) - (this.keys.has('l') ? 1 : 0);
    const moving = f || s;
    let moved = 0;
    if (moving) {
      const sp = (this.keys.has('run') ? RUN : WALK) * dt / Math.hypot(f, s);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const before = this.pos.clone();
      this.pos.x += (fx * f - fz * s) * sp;
      this.pos.y += (fz * f + fx * s) * sp;
      this.resolve(this.pos);
      moved = this.pos.distanceTo(before);
      this.bob += moved * 7.2;
      if (moved > 1e-4) this.host.space._lampsDirty = true;
    }
    this.host.app.sound && this.host.app.sound.steps && this.host.app.sound.steps(moved > dt * 0.4, this.keys.has('run'), this.roomAt(this.pos.x, this.pos.y) ? 'in' : 'out');
    const ty = this.floorAt(this.pos.x, this.pos.y) + EYE;
    this.y += (ty - this.y) * Math.min(1, dt * 10);
    this.apply();
    return true;
  }

  apply() {
    const cam = this.e.camera;
    const b = Math.sin(this.bob) * 0.012;
    cam.position.set(this.pos.x, this.y + b, this.pos.y);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
  }
}
