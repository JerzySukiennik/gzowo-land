// Gzowo Land: selection gizmo (rotate ring, lift arrow, uniform scale handle), always drawn on top
import * as THREE from 'three';

const IDLE = new THREE.Color(0xffffff);
const HOT = new THREE.Color(0x5b7a52);

function solid() {
  return new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false, toneMapped: false });
}

function ghost() {
  return new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthTest: false, depthWrite: false });
}

function top(o) {
  o.renderOrder = 30;
  o.userData.noPick = true;
  return o;
}

export class Gizmo {
  constructor(engine) {
    this.e = engine;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.userData.noPick = true;
    engine.overlay.add(this.root);
    this.hover = null;
    this.active = null;

    this.ringMat = solid();
    this.ring = top(new THREE.Mesh(new THREE.BufferGeometry(), this.ringMat));
    this.ringHit = top(new THREE.Mesh(new THREE.BufferGeometry(), ghost()));
    this.knob = top(new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 12), this.ringMat));
    this.ringHit.userData.handle = this.knob.userData.handle = 'ring';

    this.liftMat = solid();
    this.lift = new THREE.Group();
    const shaft = top(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2, 12), this.liftMat));
    shaft.position.y = 1;
    const head = top(new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 20), this.liftMat));
    head.position.y = 2.45;
    const base = top(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), this.liftMat));
    const liftHit = top(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.2, 8), ghost()));
    liftHit.position.y = 1.5;
    liftHit.userData.handle = 'lift';
    this.lift.add(shaft, head, base, liftHit);
    this.liftHit = liftHit;

    this.scaleMat = solid();
    this.scaleH = new THREE.Group();
    const cube = top(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), this.scaleMat));
    const scaleHit = top(new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), ghost()));
    scaleHit.userData.handle = 'scale';
    this.scaleH.add(cube, scaleHit);
    this.scaleHit = scaleHit;

    this.root.add(this.ring, this.ringHit, this.knob, this.lift, this.scaleH);
    this.targets = [this.ringHit, this.knob, this.liftHit, this.scaleHit];
  }

  get visible() { return this.root.visible; }

  hide() {
    if (!this.root.visible) return;
    this.root.visible = false;
    this.setHover(null);
    this.e.requestRender();
  }

  place(o) {
    const k = this.e.camera.position.distanceTo(o.center) * 0.0105;
    this.k = k;
    this.center = o.center.clone();
    this.radius = o.radius;
    this.ring.geometry.dispose();
    this.ring.geometry = new THREE.TorusGeometry(o.radius, k * 0.16, 8, 120);
    this.ringHit.geometry.dispose();
    this.ringHit.geometry = new THREE.TorusGeometry(o.radius, k * 0.85, 6, 60);
    for (const m of [this.ring, this.ringHit]) {
      m.position.set(o.center.x, o.center.y + 0.015, o.center.z);
      m.rotation.set(-Math.PI / 2, 0, 0);
    }
    this.knob.scale.setScalar(k);
    this.knob.position.set(o.center.x + Math.sin(o.yaw) * o.radius, o.center.y + 0.015, o.center.z + Math.cos(o.yaw) * o.radius);
    this.lift.scale.setScalar(k * 1.45);
    this.lift.position.set(o.top.x, o.top.y + k * 0.3, o.top.z);
    this.scaleH.scale.setScalar(k * 1.35);
    this.scaleH.position.copy(o.corner);
    this.ring.visible = this.ringHit.visible = this.knob.visible = !!o.ring;
    this.lift.visible = !!o.lift;
    this.scaleH.visible = !!o.scale;
    this.root.visible = true;
    this.e.requestRender();
  }

  hit(ray) {
    if (!this.root.visible) return null;
    const list = this.targets.filter(t => {
      for (let p = t; p; p = p.parent) if (!p.visible) return false;
      return true;
    });
    const hits = ray.intersectObjects(list, false);
    return hits.length ? hits[0].object.userData.handle : null;
  }

  setHover(name) {
    const show = this.active || name;
    if (this._shown === show) return;
    this._shown = show;
    this.ringMat.color.copy(show === 'ring' ? HOT : IDLE);
    this.liftMat.color.copy(show === 'lift' ? HOT : IDLE);
    this.scaleMat.color.copy(show === 'scale' ? HOT : IDLE);
    this.e.requestRender();
  }

  setActive(name) {
    this.active = name;
    this._shown = undefined;
    this.setHover(name);
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
}
