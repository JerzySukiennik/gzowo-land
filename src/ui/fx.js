// Gzowo Land: small world effects (dust puff on landing, pop-in scale, selection outline)
import * as THREE from 'three';

const dustTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,240,0.9)');
  gr.addColorStop(0.5, 'rgba(240,228,210,0.35)');
  gr.addColorStop(1, 'rgba(240,228,210,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

export class FX {
  constructor(engine) {
    this.e = engine;
    this.list = [];
    engine.addTicker(dt => this.tick(dt));
  }

  dust(points, size = 0.6) {
    for (const p of points) {
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false, opacity: 0.8 }));
        m.position.set(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.05, p.z + (Math.random() - 0.5) * 0.3);
        const v = new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 1.2);
        m.scale.setScalar(size * 0.4);
        m.userData.noPick = true;
        this.e.overlay.add(m);
        this.list.push({ o: m, v, t: 0, life: 0.7 + Math.random() * 0.4, s: size });
      }
    }
    this.e.requestRender();
  }

  pop(obj, from = 0.6, dur = 0.45) {
    this.list.push({ pop: obj, t: 0, life: dur, from, base: obj.scale.clone() });
    obj.scale.copy(obj.userData.popBase || obj.scale).multiplyScalar(from);
    this.e.requestRender();
  }

  tick(dt) {
    if (!this.list.length) return false;
    for (const f of this.list) {
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      if (f.pop) {
        const s = 1 + (f.from - 1) * Math.exp(-7 * k) * Math.cos(k * 9);
        f.pop.scale.copy(f.base).multiplyScalar(k >= 1 ? 1 : s);
      } else {
        f.o.position.addScaledVector(f.v, dt);
        f.v.multiplyScalar(1 - dt * 3);
        f.o.scale.setScalar(f.s * (0.4 + k * 1.1));
        f.o.material.opacity = 0.8 * (1 - k);
      }
    }
    this.list = this.list.filter(f => {
      if (f.t < f.life) return true;
      if (f.o) { f.o.removeFromParent(); f.o.material.dispose(); }
      return false;
    });
    return true;
  }
}

export function outlineBox(box, color = 0xffffff) {
  const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x + 0.04, s.y + 0.04, s.z + 0.04));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
  l.position.copy(c);
  l.renderOrder = 10;
  l.userData.noPick = true;
  return l;
}

export function outlineRects(rects, y, color = 0xffffff) {
  const pts = [];
  for (const r of rects) {
    const a = [[r.x, r.z], [r.x + r.w, r.z], [r.x + r.w, r.z + r.d], [r.x, r.z + r.d]];
    for (let i = 0; i < 4; i++) { const p = a[i], q = a[(i + 1) % 4]; pts.push(p[0], y, p[1], q[0], y, q[1]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
  l.renderOrder = 10;
  l.userData.noPick = true;
  return l;
}
