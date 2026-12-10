// Gzowo Land: damped orbit camera (orbit, pan, zoom to cursor, framing, idle drift)
import * as THREE from 'three';

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export class Orbit {
  constructor(engine) {
    this.e = engine;
    this.cam = engine.camera;
    this.goal = { target: new THREE.Vector3(0, 0.8, 0), yaw: 0.78, pitch: 0.62, dist: 22 };
    this.cur = { target: this.goal.target.clone(), yaw: 0.78, pitch: 0.62, dist: 22 };
    this.min = 2.2; this.max = 90;
    this.minPitch = 0.08; this.maxPitch = 1.48;
    this.auto = 0;
    this.enabled = true;
    this.drag = null;
    this.keys = new Set();
    this.parallax = new THREE.Vector2();
    this.parallaxGoal = new THREE.Vector2();
    this.parallaxAmt = 0;
    this.sway = 0;
    this.swayT = 0;
    engine.canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    engine.canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointermove', e => this._move(e));
    addEventListener('pointerup', e => this._up(e));
    engine.addTicker(dt => this.update(dt));
    this._apply();
  }

  begin(e, mode) {
    if (!this.enabled || this.paused) return;
    this.drag = { mode, x: e.clientX, y: e.clientY, id: e.pointerId, moved: 0 };
    this.lastMoved = 0;
    this.e.canvas.style.cursor = mode === 'pan' ? 'grabbing' : 'grab';
  }

  _move(e) {
    if (this.auto || this.parallaxAmt) this.parallaxGoal.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5);
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (d.mode === 'orbit') {
      this.goal.yaw -= dx * 0.0055;
      this.goal.pitch = THREE.MathUtils.clamp(this.goal.pitch + dy * 0.0042, this.minPitch, this.maxPitch);
    } else {
      const s = this.cur.dist * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 2 / innerHeight;
      const right = new THREE.Vector3().setFromMatrixColumn(this.cam.matrix, 0);
      const fwd = new THREE.Vector3(-Math.sin(this.cur.yaw), 0, -Math.cos(this.cur.yaw));
      this.goal.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s / Math.max(0.35, Math.sin(this.cur.pitch)));
    }
    this.e.requestRender(false);
  }

  _up() {
    if (!this.drag) return;
    this.lastMoved = this.drag.moved;
    this.drag = null;
    this.e.canvas.style.cursor = '';
  }

  wheel(e) {
    e.preventDefault();
    if (!this.enabled || this.paused) return;
    const k = Math.exp(THREE.MathUtils.clamp(e.deltaY, -60, 60) * 0.0028);
    const nd = THREE.MathUtils.clamp(this.goal.dist * k, this.min, this.max);
    const f = 1 - nd / this.goal.dist;
    const p = this.pointOnPlane(e.clientX, e.clientY, this.goal.target.y);
    if (p && f > 0) this.goal.target.lerp(p, f * 0.9);
    this.goal.dist = nd;
    this.e.requestRender(false);
  }

  pointOnPlane(x, y, h = 0) {
    ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), this.cam);
    plane.constant = -h;
    return ray.ray.intersectPlane(plane, new THREE.Vector3());
  }

  frame(box, opts = {}) {
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const r = Math.max(2.5, Math.hypot(s.x, s.z) * 0.5, s.y * 0.6);
    this.goal.target.set(c.x, Math.min(1.2, c.y), c.z);
    this.goal.dist = THREE.MathUtils.clamp(r / Math.sin(THREE.MathUtils.degToRad(this.cam.fov / 2)) * (opts.pad || 0.95), this.min, this.max);
    if (opts.yaw != null) this.goal.yaw = opts.yaw;
    if (opts.pitch != null) this.goal.pitch = opts.pitch;
    if (opts.instant) { this.cur.target.copy(this.goal.target); Object.assign(this.cur, { yaw: this.goal.yaw, pitch: this.goal.pitch, dist: this.goal.dist }); }
    this.e.requestRender(false);
  }

  update(dt) {
    if (this.paused) return false;
    if (this.enabled && this.keys.size) {
      const sp = this.cur.dist * 0.9 * dt;
      const fwd = new THREE.Vector3(-Math.sin(this.cur.yaw), 0, -Math.cos(this.cur.yaw));
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      if (this.keys.has('w')) this.goal.target.addScaledVector(fwd, sp);
      if (this.keys.has('s')) this.goal.target.addScaledVector(fwd, -sp);
      if (this.keys.has('a')) this.goal.target.addScaledVector(right, -sp);
      if (this.keys.has('d')) this.goal.target.addScaledVector(right, sp);
      if (this.keys.has('q')) this.goal.yaw += dt * 1.6;
      if (this.keys.has('e')) this.goal.yaw -= dt * 1.6;
    }
    if (this.auto) this.goal.yaw += this.auto * dt;
    if (this.sway) this.swayT += dt;
    const k = 1 - Math.exp(-dt * 10);
    const c = this.cur, g = this.goal;
    c.target.lerp(g.target, k);
    c.yaw += (g.yaw - c.yaw) * k;
    c.pitch += (g.pitch - c.pitch) * k;
    c.dist += (g.dist - c.dist) * k;
    this.parallax.lerp(this.parallaxGoal, 1 - Math.exp(-dt * 3));
    this._apply();
    const moving = c.target.distanceToSquared(g.target) > 1e-7 || Math.abs(g.yaw - c.yaw) > 1e-5 || Math.abs(g.pitch - c.pitch) > 1e-5 || Math.abs(g.dist - c.dist) > 1e-4;
    return moving || this.auto !== 0 || this.sway !== 0 || this.keys.size > 0 || this.parallax.distanceToSquared(this.parallaxGoal) > 1e-6;
  }

  _apply() {
    const c = this.cur;
    const par = this.parallaxAmt || (this.auto ? 1 : 0), t = this.swayT;
    const yaw = c.yaw - this.parallax.x * 0.12 * par + Math.sin(t * 0.19) * this.sway;
    const pitch = c.pitch + this.parallax.y * 0.06 * par + Math.sin(t * 0.13 + 1) * this.sway * 0.35;
    const cp = Math.cos(pitch);
    this.cam.position.set(c.target.x + c.dist * cp * Math.sin(yaw), c.target.y + c.dist * Math.sin(pitch), c.target.z + c.dist * cp * Math.cos(yaw));
    this.cam.lookAt(c.target);
    this.cam.updateMatrixWorld();
  }

  get moving() { return !!this.drag; }
}
