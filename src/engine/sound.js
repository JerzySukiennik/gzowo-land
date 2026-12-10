// Gzowo Land: sound (foley and UI, ambience by time and weather, radios as positional music, footsteps)
import * as THREE from 'three';
import * as store from '../store.js';
import { itemDef } from '../world/catalog.js';

const A = 'assets/audio/';
const SFX = {
  place: ['place-1', 'place-2', 'place-3', 'place-4'],
  land: ['land'],
  switch: ['switch-on', 'switch-off'],
  shutter: ['shutter'],
  tick: ['tick'],
  tune: ['tune'],
  wood: ['step-wood-1', 'step-wood-2', 'step-wood-3', 'step-wood-4', 'step-wood-5', 'step-wood-6'],
  grass: ['step-grass-1', 'step-grass-2', 'step-grass-3', 'step-grass-4', 'step-grass-5', 'step-grass-6'],
};
const SFX_GAIN = { place: 0.75, land: 0.9, switch: 0.6, shutter: 0.7, tick: 0.3, tune: 0.32, wood: 0.42, grass: 0.38 };
const BEDS = ['birds', 'crickets', 'rain', 'wind'];
const BED_GAIN = { birds: 1.0, crickets: 0.5, rain: 0.85, wind: 0.55 };
const PAD = 0.5;

export const STATIONS = [
  { id: 'piano', name: 'Nocturnes', tracks: ['piano-1', 'piano-2', 'piano-3'] },
  { id: 'lofi', name: 'Lo-fi', tracks: ['lofi-1'] },
  { id: 'lounge', name: 'Lounge', tracks: ['lounge-1', 'lounge-2', 'lounge-3'] },
];

const v3 = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3();

export class Sound {
  constructor(engine) {
    this.e = engine;
    this.vol = store.settings();
    this.ctx = null;
    this.buffers = new Map();
    this.beds = new Map();
    this.stations = new Map();
    this.radios = new Map();
    this.scene = 'menu';
    this.space = null;
    this.walk = null;
    this.last = {};
    this.lastTake = {};
    const unlock = () => this.unlock();
    addEventListener('pointerdown', unlock, true);
    addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', () => this.onVisibility());
    engine.onEnv = () => this.applyEnv();
    engine.addTicker(() => { this.tick(); return false; });
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C({ latencyHint: 'interactive' });
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.master);
    this.ambLP = c.createBiquadFilter();
    this.ambLP.type = 'lowpass';
    this.ambLP.frequency.value = 18000;
    this.ambBus = c.createGain();
    this.ambBus.connect(this.ambLP);
    this.ambLP.connect(this.master);
    this.bg = c.createGain();
    this.bg.gain.value = 0;
    this.bg.connect(this.musicBus);
    this.setVolumes(this.vol);
    for (const k of ['place', 'tick', 'switch']) this.load(SFX[k][0]);
    this.applyEnv();
    this.update(true);
    setInterval(() => { if (this.ctx.state === 'running') this.update(); }, 250);
  }

  onVisibility() {
    if (!this.ctx) return;
    if (document.hidden) {
      this.ctx.suspend();
      for (const s of this.stations.values()) if (!s.el.paused) { s.el.pause(); s.resume = true; }
    } else {
      this.ctx.resume();
      for (const s of this.stations.values()) if (s.resume) { s.resume = false; s.el.play().catch(() => {}); }
    }
  }

  setVolumes(v) {
    this.vol = { ...this.vol, ...v };
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = x => Math.pow(Math.max(0, Math.min(1, x)), 1.6);
    this.sfxBus.gain.setTargetAtTime(k(this.vol.sfx) * 1.1, t, 0.05);
    this.musicBus.gain.setTargetAtTime(k(this.vol.music) * 1.2, t, 0.05);
    this.ambBus.gain.setTargetAtTime(k(this.vol.ambient) * 1.1, t, 0.05);
    this.update(true);
  }

  load(name) {
    if (!this.buffers.has(name)) {
      this.buffers.set(name, fetch(A + name + '.mp3').then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).catch(() => null));
    }
    return this.buffers.get(name);
  }

  async play(name, opts = {}) {
    const c = this.ctx;
    if (!c || c.state !== 'running' || !SFX[name] || !this.vol.sfx) return;
    const now = performance.now();
    if (now - (this.last[name] || 0) < 45) return;
    this.last[name] = now;
    const list = SFX[name];
    let i;
    if (name === 'switch') i = opts.on === false ? 1 : 0;
    else {
      i = Math.floor(Math.random() * list.length);
      if (list.length > 1 && i === this.lastTake[name]) i = (i + 1) % list.length;
    }
    this.lastTake[name] = i;
    const buf = await this.load(list[i]);
    if (!buf) return;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate || 1) * (1 + (Math.random() - 0.5) * 0.07);
    const g = c.createGain();
    g.gain.value = (SFX_GAIN[name] || 0.6) * (opts.gain ?? 1);
    src.connect(g).connect(this.sfxBus);
    src.start();
  }

  steps(moving, run, where) {
    if (where === undefined) { this.walk = null; this.applyEnv(); this.update(); return; }
    const inside = where === 'in';
    if (!this.walk || this.walk.inside !== inside) { this.walk = { inside }; this.applyEnv(); this.update(); }
    if (!moving) { this.nextStep = 0; return; }
    const now = performance.now();
    if (!this.nextStep) { this.nextStep = now + 160; return; }
    if (now < this.nextStep) return;
    this.nextStep = now + (run ? 330 : 540) * (0.94 + Math.random() * 0.12);
    this.play(inside ? 'wood' : 'grass', { gain: run ? 1.1 : 0.85 });
  }

  setScene(scene, space) {
    this.scene = scene;
    this.space = space || null;
    this.walk = null;
    this.applyEnv();
    this.update(true);
  }

  setWeather() { this.applyEnv(); }

  applyEnv() {
    if (!this.ctx) return;
    const env = this.e.env || {}, night = this.e.night || 0, w = env.weather || 'clear';
    const want = {
      birds: (1 - night) * ({ clear: 1, cloudy: 0.6, rain: 0.1, snow: 0.2 }[w] ?? 1),
      crickets: night * ({ clear: 1, cloudy: 0.75, rain: 0.1, snow: 0 }[w] ?? 1),
      rain: w === 'rain' ? 1 : 0,
      wind: w === 'snow' ? 0.9 : w === 'cloudy' ? 0.3 : w === 'rain' ? 0.25 : 0,
    };
    const sc = this.scene === 'menu' ? 0.75 : 1;
    for (const k of BEDS) this.bed(k, want[k] * BED_GAIN[k] * sc);
    const inside = this.walk && this.walk.inside;
    const tgt = this.scene === 'menu' ? 2600 : inside ? 1100 : 18000;
    this.ambLP.frequency.setTargetAtTime(tgt, this.ctx.currentTime, 0.25);
  }

  async bed(name, level) {
    const c = this.ctx;
    let b = this.beds.get(name);
    if (level < 0.005) {
      if (b) b.gain.gain.setTargetAtTime(0, c.currentTime, 0.7);
      if (b && b.src) {
        clearTimeout(b.stop);
        b.stop = setTimeout(() => { if (b.level < 0.005 && b.src) { b.src.stop(); b.src.disconnect(); b.src = null; } }, 6000);
      }
      if (b) b.level = 0;
      return;
    }
    if (!b) {
      b = { gain: c.createGain(), level: 0, src: null };
      b.gain.gain.value = 0;
      b.gain.connect(this.ambBus);
      this.beds.set(name, b);
    }
    b.level = level;
    clearTimeout(b.stop);
    if (!b.src && !b.loading) {
      b.loading = true;
      const buf = await this.load('bed-' + name);
      b.loading = false;
      if (!buf || b.src || b.level < 0.005) return;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = PAD;
      src.loopEnd = buf.duration - PAD;
      src.connect(b.gain);
      src.start(0, PAD + Math.random() * (buf.duration - 2 * PAD - 1));
      b.src = src;
    }
    b.gain.gain.setTargetAtTime(b.level, c.currentTime, 0.9);
  }

  station(id) {
    let s = this.stations.get(id);
    if (s) return s;
    const st = STATIONS.find(x => x.id === id);
    if (!st) return null;
    const el = new Audio();
    el.preload = 'auto';
    s = { st, el, idx: Math.floor(Math.random() * st.tracks.length), first: true, users: 0, resume: false };
    el.src = A + st.tracks[s.idx] + '.mp3';
    el.addEventListener('loadedmetadata', () => {
      if (s.first && isFinite(el.duration)) { s.first = false; el.currentTime = Math.random() * el.duration * 0.7; }
    });
    el.addEventListener('ended', () => {
      s.idx = (s.idx + 1) % st.tracks.length;
      el.src = A + st.tracks[s.idx] + '.mp3';
      if (s.users) el.play().catch(() => {});
    });
    s.src = this.ctx.createMediaElementSource(el);
    s.out = this.ctx.createGain();
    s.src.connect(s.out);
    this.stations.set(id, s);
    return s;
  }

  radioList() {
    const sp = this.space;
    if (!sp || this.scene === 'menu') return [];
    const out = [];
    for (const it of sp.data.items) {
      const st = it.opt && it.opt.st;
      if (!st) continue;
      const def = itemDef(it.t);
      if (!def || !def.radio) continue;
      out.push({ it, def, st });
    }
    return out;
  }

  update(force) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const list = this.radioList();
    const sig = list.map(r => r.it.id + ':' + r.st).join(',') + '|' + this.scene + '|' + !!this.vol.music;
    if (force || sig !== this.sig) {
      this.sig = sig;
      const keep = new Set();
      for (const r of list) {
        keep.add(r.it.id);
        let n = this.radios.get(r.it.id);
        if (n && n.st !== r.st) { this.dropRadio(r.it.id); n = null; }
        if (!n) {
          const s = this.station(r.st);
          if (!s) continue;
          const p = c.createPanner();
          p.panningModel = 'equalpower';
          p.distanceModel = 'inverse';
          p.refDistance = 1.4;
          p.rolloffFactor = 1.15;
          p.maxDistance = 60;
          const small = Math.max(...(r.def.size || [1, 1, 1])) < 0.3;
          const f = c.createBiquadFilter();
          f.type = 'highpass';
          f.frequency.value = small ? 260 : 70;
          const g = c.createGain();
          g.gain.value = 0;
          s.out.connect(f).connect(p).connect(g).connect(this.musicBus);
          g.gain.setTargetAtTime(small ? 0.75 : 1, t, 0.4);
          n = { st: r.st, p, f, g, s };
          this.radios.set(r.it.id, n);
        }
      }
      for (const id of [...this.radios.keys()]) if (!keep.has(id)) this.dropRadio(id);
      const bgId = 'piano';
      const bgOn = this.vol.music > 0 && (this.scene === 'menu' || !this.radios.size);
      const bgLevel = this.scene === 'menu' ? 0.55 : 0.3;
      if (bgOn) {
        const s = this.station(bgId);
        if (!this.bgSrc) { s.out.connect(this.bg); this.bgSrc = s; }
      }
      this.bg.gain.setTargetAtTime(bgOn ? bgLevel : 0, t, bgOn ? 1.2 : 0.5);
      for (const s of this.stations.values()) {
        let users = 0;
        for (const n of this.radios.values()) if (n.s === s) users++;
        if (bgOn && s.st.id === bgId) users++;
        s.users = users;
        if (users && this.vol.music > 0) { if (s.el.paused) s.el.play().catch(() => {}); }
        else if (!s.el.paused) {
          const el = s.el;
          setTimeout(() => { if (!s.users || !this.vol.music) el.pause(); }, 1500);
        }
      }
    }
    this.place();
  }

  dropRadio(id) {
    const n = this.radios.get(id);
    if (!n) return;
    this.radios.delete(id);
    const t = this.ctx.currentTime;
    n.g.gain.setTargetAtTime(0, t, 0.15);
    setTimeout(() => { try { n.s.out.disconnect(n.f); } catch (e) {} n.g.disconnect(); }, 900);
  }

  place() {
    const c = this.ctx, L = c.listener, cam = this.e.camera;
    cam.getWorldDirection(fwd);
    up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    if (this.walk || !this.orbit) v3.copy(cam.position);
    else {
      const tg = this.orbit.cur.target;
      v3.copy(cam.position).sub(tg);
      const d = v3.length();
      v3.multiplyScalar(Math.min(d, 3.2) / Math.max(d, 1e-3)).add(tg);
    }
    if (L.positionX) {
      const t = c.currentTime;
      L.positionX.setValueAtTime(v3.x, t); L.positionY.setValueAtTime(v3.y, t); L.positionZ.setValueAtTime(v3.z, t);
      L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t);
      L.upX.setValueAtTime(up.x, t); L.upY.setValueAtTime(up.y, t); L.upZ.setValueAtTime(up.z, t);
    } else {
      L.setPosition(v3.x, v3.y, v3.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
    if (!this.space) return;
    for (const [id, n] of this.radios) {
      const o = this.space.objs.get(id);
      if (!o) continue;
      o.getWorldPosition(v3);
      v3.y += 0.2;
      if (n.p.positionX) {
        const t = c.currentTime;
        n.p.positionX.setValueAtTime(v3.x, t); n.p.positionY.setValueAtTime(v3.y, t); n.p.positionZ.setValueAtTime(v3.z, t);
      } else n.p.setPosition(v3.x, v3.y, v3.z);
    }
  }

  tick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.update();
  }
}

export function stationName(id) {
  const s = STATIONS.find(x => x.id === id);
  return s ? s.name : 'Off';
}

export function nextStation(id) {
  const i = STATIONS.findIndex(x => x.id === id);
  return i === STATIONS.length - 1 ? null : STATIONS[i + 1].id;
}
