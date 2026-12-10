// Gzowo Land: rain and snow around the space, kept outside the rooms, animated only while active
import * as THREE from 'three';

const N_RAIN = 2600, N_SNOW = 1700, TOP = 11;

function flake() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Weather {
  constructor(engine) {
    this.e = engine;
    this.kind = 'clear';
    this.area = { x0: -14, x1: 14, z0: -14, z1: 14 };
    this.rooms = [];
    this.t = 0;
    this.group = new THREE.Group();
    this.group.userData.noPick = true;
    engine.scene.add(this.group);

    this.rd = new Float32Array(N_RAIN * 4);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_RAIN * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xc3ccd6, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
    this.rain.frustumCulled = false;

    this.sd = new Float32Array(N_SNOW * 4);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N_SNOW * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.07, map: flake(), transparent: true, opacity: 0.92, depthWrite: false, color: 0xffffff, fog: false }));
    this.snow.frustumCulled = false;

    this.rain.visible = this.snow.visible = false;
    this.group.add(this.rain, this.snow);
    engine.addTicker(dt => this.tick(dt));
  }

  inside(x, z) {
    for (const r of this.rooms) if (x > r.x - 0.2 && x < r.x + r.w + 0.2 && z > r.z - 0.2 && z < r.z + r.d + 0.2) return true;
    return false;
  }

  spot() {
    const a = this.area;
    for (let k = 0; k < 10; k++) {
      const x = a.x0 + Math.random() * (a.x1 - a.x0), z = a.z0 + Math.random() * (a.z1 - a.z0);
      if (!this.inside(x, z)) return [x, z];
    }
    return [a.x0 - 1, a.z0 - 1];
  }

  seed() {
    for (let i = 0; i < N_RAIN; i++) {
      const [x, z] = this.spot();
      this.rd.set([x, Math.random() * TOP, z, 8.5 + Math.random() * 3], i * 4);
    }
    for (let i = 0; i < N_SNOW; i++) {
      const [x, z] = this.spot();
      this.sd.set([x, Math.random() * TOP, z, Math.random() * 6.28], i * 4);
    }
  }

  setArea(box, rooms) {
    this.area = { x0: box.min.x - 10, x1: box.max.x + 10, z0: box.min.z - 10, z1: box.max.z + 10 };
    this.rooms = rooms.map(r => ({ x: r.x, z: r.z, w: r.w, d: r.d }));
    if (this.active) this.seed();
  }

  setKind(kind) {
    if (kind === this.kind) return;
    this.kind = kind;
    this.active = kind === 'rain' || kind === 'snow';
    this.rain.visible = kind === 'rain';
    this.snow.visible = kind === 'snow';
    if (this.active) this.seed();
    this.e.requestRender();
  }

  tick(dt) {
    if (!this.active || !this.group.visible) return false;
    this.t += dt;
    if (this.kind === 'rain') {
      const d = this.rd, p = this.rain.geometry.attributes.position.array, wx = 0.9, wz = 0.35;
      for (let i = 0; i < N_RAIN; i++) {
        const o = i * 4;
        d[o + 1] -= d[o + 3] * dt;
        d[o] += wx * dt;
        d[o + 2] += wz * dt;
        if (d[o + 1] < 0) { const [x, z] = this.spot(); d[o] = x; d[o + 1] = TOP + Math.random() * 2; d[o + 2] = z; }
        const q = i * 6, k = 0.034;
        p[q] = d[o]; p[q + 1] = d[o + 1]; p[q + 2] = d[o + 2];
        p[q + 3] = d[o] - wx * k; p[q + 4] = d[o + 1] + d[o + 3] * k; p[q + 5] = d[o + 2] - wz * k;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    } else {
      const d = this.sd, p = this.snow.geometry.attributes.position.array, t = this.t;
      for (let i = 0; i < N_SNOW; i++) {
        const o = i * 4, ph = d[o + 3];
        d[o + 1] -= (0.55 + (ph % 1) * 0.35) * dt;
        d[o] += (Math.sin(t * 0.9 + ph) * 0.28 + 0.12) * dt;
        d[o + 2] += Math.cos(t * 0.7 + ph * 1.3) * 0.2 * dt;
        if (d[o + 1] < 0) { const [x, z] = this.spot(); d[o] = x; d[o + 1] = TOP; d[o + 2] = z; }
        p[i * 3] = d[o]; p[i * 3 + 1] = d[o + 1]; p[i * 3 + 2] = d[o + 2];
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    return true;
  }
}
