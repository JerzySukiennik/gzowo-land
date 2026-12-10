// Gzowo Land: renderer, lighting, sky, post-processing and on-demand frame loop
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { N8AOPass } from 'n8ao';
import { Weather } from './weather.js';

const BUDGET = { high: 2.3e6, balanced: 1.25e6 };
const LAMP_LIGHTS = 6;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, curve: { value: 0.3 }, sat: { value: 1.06 }, warm: { value: 0.004 }, vig: { value: 0.2 }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float curve, sat, warm, vig, aspect; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, sat);
      col = mix(col, col * col * (3.0 - 2.0 * col), curve);
      col += vec3(warm, warm * 0.4, -warm * 0.7) * smoothstep(0.15, 0.9, l);
      vec2 d = (vUv - 0.5) * vec2(aspect, 1.0);
      col *= 1.0 - vig * smoothstep(0.32, 1.0, length(d));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpC = (a, b, t) => a.clone().lerp(b, t);

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this._loop = this._loop.bind(this);
    this.raf = 0;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 600);
    this.camera.position.set(12, 10, 12);

    const pmrem = new THREE.PMREMGenerator(r);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.6;

    this.sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow;
    sc.mapSize.set(4096, 4096);
    sc.bias = -0.00025;
    sc.normalBias = 0.025;
    sc.radius = 3;
    sc.camera.near = 0.5;
    sc.camera.far = 120;
    this.scene.add(this.sun, this.sun.target);

    this.fill = new THREE.HemisphereLight(0xf4f1ea, 0xa89d90, 0.35);
    this.scene.add(this.fill);

    this.lampLights = [];
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const l = new THREE.PointLight(0xffd6a8, 0, 6, 2);
      l.castShadow = false;
      this.scene.add(l);
      this.lampLights.push(l);
    }

    this.sky = this._makeSky();
    this.scene.add(this.sky);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ color: 0x5a4430, opacity: 0.2, transparent: true, depthWrite: true }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.userData.ground = true;
    this.scene.add(this.ground);

    this.canopy = this._makeCanopy();
    this.scene.add(this.canopy);
    this.wind = 0;
    this.windT = 0;

    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.overlay = new THREE.Group();
    this.scene.add(this.overlay);

    this.composer = new EffectComposer(r);
    this.ao = new N8AOPass(this.scene, this.camera, 8, 8);
    Object.assign(this.ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.6, intensity: 3.8, halfRes: true, gammaCorrection: false, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10, color: new THREE.Color(0x1a120c) });
    this.composer.addPass(this.ao);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);

    this.tickers = new Set();
    this.tickers.add(dt => this._sway(dt));
    this.weather = new Weather(this);
    this.dirty = true;
    this.last = performance.now();
    this.lastDraw = 0;
    this.env = { time: 17.2, north: 35, weather: 'clear' };
    this.bounds = new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 3, 6));
    this.night = 0;

    this.resize();
    addEventListener('resize', () => { this.resize(); this.requestRender(); });
    this.setEnv(this.env);
    this.fitShadow(this.bounds);
    this.requestRender();
    setInterval(() => { if (performance.now() - this.lastDraw > 2500 && !document.hidden) this.requestRender(); }, 2500);
  }

  _makeSky() {
    const g = new THREE.SphereGeometry(300, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, gain: { value: 1 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform float gain; varying vec3 vP;
        void main(){ float h = vP.y; vec3 c = h > 0. ? mix(mid, top, smoothstep(0., .6, h)) : mix(mid, bot, smoothstep(0., .35, -h)); gl_FragColor = vec4(c * gain, 1.); }`,
    });
    const s = new THREE.Mesh(g, m);
    s.frustumCulled = false;
    s.renderOrder = -10;
    s.userData.noPick = true;
    return s;
  }

  _makeCanopy() {
    const S = 1024, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const wrap = (fn, x, y, r) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) fn(x + ox, y + oy); };
    g.fillStyle = '#000';
    g.strokeStyle = '#000';
    g.lineCap = 'round';
    for (let b = 0; b < 7; b++) {
      const x0 = rnd() * S, y0 = rnd() * S, a = rnd() * Math.PI * 2, len = 260 + rnd() * 380;
      const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
      wrap((x, y) => { g.lineWidth = 7 + rnd() * 8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (x1 - x0) / 2 + (rnd() - 0.5) * 120, y + (y1 - y0) / 2 + (rnd() - 0.5) * 120, x + x1 - x0, y + y1 - y0); g.stroke(); }, x0, y0, len);
    }
    for (let k = 0; k < 52; k++) {
      const cx = rnd() * S, cy = rnd() * S, R = 30 + rnd() * 62, n = 22 + rnd() * 34;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R;
        const lx = cx + Math.cos(a) * d, ly = cy + Math.sin(a) * d, rot = rnd() * Math.PI, rx = 8 + rnd() * 11, ry = 3.5 + rnd() * 4.5;
        wrap((x, y) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); }, lx, ly, 24);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.2, 2.2);
    const m = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), m);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.userData.noPick = true;
    mesh.renderOrder = -5;
    return mesh;
  }

  setCanopy(on, wind = 0) {
    this.canopy.visible = !!on;
    this.wind = on ? wind : 0;
    this._placeSun();
    this.requestRender();
  }

  _sway(dt) {
    if (!this.wind || !this.canopy.visible) return false;
    this.windT += dt;
    const t = this.windT, w = this.wind;
    this.canopy.position.copy(this._canopyBase);
    this.canopy.translateX(Math.sin(t * 0.7) * 0.05 * w + Math.sin(t * 1.9) * 0.012 * w);
    this.canopy.translateY(Math.sin(t * 0.53 + 1.3) * 0.035 * w);
    this.canopy.material.map.offset.set(Math.sin(t * 0.21) * 0.004 * w, Math.cos(t * 0.17) * 0.003 * w);
    return true;
  }

  setEnv(env) {
    Object.assign(this.env, env);
    const t = this.env.time;
    const dayT = (t - 6) / 14;
    const el = Math.sin(Math.PI * Math.min(1, Math.max(0, dayT))) * 58 * Math.PI / 180;
    const elev = dayT < 0 || dayT > 1 ? -0.2 : Math.max(0.07, el);
    const az = (-80 + 160 * Math.min(1, Math.max(0, dayT)) + this.env.north) * Math.PI / 180;
    this.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev)).normalize();
    const day = smooth(0.0, 0.18, elev) * (dayT > 0 && dayT < 1 ? 1 : 0);
    const golden = 1 - smooth(0.12, 0.95, elev);
    const night = this.night = 1 - smooth(-0.02, 0.12, el) * (dayT > -0.05 && dayT < 1.05 ? 1 : 0);
    const cloudy = this.env.weather === 'cloudy' ? 1 : this.env.weather === 'rain' ? 1.25 : this.env.weather === 'snow' ? 1.1 : 0;

    const sunCol = lerpC(new THREE.Color(0xfff1dd), new THREE.Color(0xffa257), golden);
    this.sun.color.copy(sunCol);
    this.sun.intensity = (4.6 * day) * (1 - 0.72 * Math.min(1, cloudy)) + night * 0.35;
    if (night > 0.5) this.sun.color.set(0x9db4ff);
    this.scene.environmentIntensity = this.probeRT ? 1.0 : 0.42 * (1 - night * 0.8) * (1 - 0.15 * Math.min(1, cloudy)) + cloudy * 0.12;
    this.fill.intensity = (this.probeRT ? this.probeFill ?? 0.3 : 0.22) * (1 - night * 0.7) + cloudy * (this.probeRT ? 0.1 : 0.3);
    this.scheduleProbe();
    this.fill.color.copy(lerpC(new THREE.Color(0xf4f1ea), new THREE.Color(0x8fa6d8), night));

    const skyDay = { top: new THREE.Color(0xe9dfd0), mid: new THREE.Color(0xf3ebdf), bot: new THREE.Color(0xe4d8c6) };
    const skyGold = { top: new THREE.Color(0xe9cfb4), mid: new THREE.Color(0xf6e1c8), bot: new THREE.Color(0xe2cdb4) };
    const skyNight = { top: new THREE.Color(0x1b2234), mid: new THREE.Color(0x2b3349), bot: new THREE.Color(0x1d2232) };
    const skyCloud = { top: new THREE.Color(0xd6d6d4), mid: new THREE.Color(0xe3e1dc), bot: new THREE.Color(0xd2cec6) };
    for (const k of ['top', 'mid', 'bot']) {
      let c = lerpC(skyDay[k], skyGold[k], golden * 0.85);
      c = lerpC(c, skyCloud[k], Math.min(1, cloudy) * 0.8);
      c = lerpC(c, skyNight[k], night);
      this.sky.material.uniforms[k].value.copy(c);
    }
    this.ground.material.opacity = 0.2 * (1 - night * 0.6) * (1 - 0.6 * Math.min(1, cloudy));
    this.weather && this.weather.setKind(this.env.weather || 'clear');
    this.renderer.toneMappingExposure = (1.0 + night * 0.25) * (this.exposure || 1);
    this.ao.configuration.color.set(night > 0.5 ? 0x05070d : 0x1a120c);
    this.sky.material.uniforms.gain.value = 1 / Math.max(1, this.exposure || 1);
    this._placeSun();
    this.onEnv && this.onEnv(this.env);
    this.requestRender();
  }

  fitShadow(box) {
    this.bounds.copy(box);
    this._placeSun();
  }

  _placeSun() {
    const b = this.bounds;
    const c = b.getCenter(new THREE.Vector3());
    const rad = Math.max(4, b.getSize(new THREE.Vector3()).length() * 0.55 + 1);
    const d = this.sunDir || new THREE.Vector3(0.5, 0.7, 0.4);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(d, rad * 3);
    if (this.canopy) {
      this.canopy.position.copy(c).addScaledVector(d, Math.min(rad * 1.4, 9));
      this.canopy.lookAt(c);
      this._canopyBase = this.canopy.position.clone();
    }
    const cam = this.sun.shadow.camera;
    cam.left = -rad; cam.right = rad; cam.top = rad; cam.bottom = -rad;
    cam.near = 0.5; cam.far = rad * 6;
    cam.updateProjectionMatrix();
    this.sun.shadow.needsUpdate = true;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt((BUDGET[this.quality] || BUDGET.high) / (w * h)));
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    if (this.grade) this.grade.uniforms.aspect.value = w / h;
    if (this.shift) this.camera.setViewOffset(w, h, -this.shift * w, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  setQuality(q) {
    this.quality = q === 'balanced' ? 'balanced' : 'high';
    const hi = this.quality === 'high', size = hi ? 4096 : 2048;
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size);
      if (sh.map) { sh.map.dispose(); sh.map = null; }
      sh.radius = hi ? 3 : 2;
    }
    Object.assign(this.ao.configuration, { aoSamples: hi ? 12 : 8, denoiseSamples: hi ? 6 : 4 });
    this.resize();
    this.shadowDirty = true;
    this.requestRender();
  }

  setShift(fx) { this.shift = fx; this.resize(); this.requestRender(); }

  addTicker(fn) { this.tickers.add(fn); this.requestRender(); return () => this.tickers.delete(fn); }

  setPaused(on) {
    this.paused = on;
    if (!on) this.requestRender();
  }

  setProbe(center) {
    this.probeCenter = center ? center.clone() : null;
    if (!center && this.probeRT) {
      this.probeRT.dispose();
      this.probeRT = null;
      this.scene.environment = this.envTex;
      this.setEnv(this.env);
    } else this.scheduleProbe(60);
  }

  scheduleProbe(delay = 350) {
    if (!this.probeCenter) return;
    clearTimeout(this._probeT);
    this._probeT = setTimeout(() => this.bakeProbe(), delay);
  }

  bakeProbe() {
    if (!this.probeCenter) return;
    const r = this.renderer;
    if (!this.cubeRT) {
      this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
      this.cubeCam = new THREE.CubeCamera(0.05, 500, this.cubeRT);
      this.pmremGen = new THREE.PMREMGenerator(r);
    }
    const ov = this.overlay.visible, wv = this.weather.group.visible;
    this.overlay.visible = false;
    this.weather.group.visible = false;
    r.render(this.scene, this.camera);
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    this.cubeCam.position.copy(this.probeCenter);
    const gain = this.sky.material.uniforms.gain.value;
    this.sky.material.uniforms.gain.value = this.skyLight || 1.6;
    this.probeOwner?.probeWalls(true);
    const first = !this.probeRT;
    for (let pass = 0; pass < (first ? 4 : 3); pass++) {
      this.cubeCam.update(r, this.scene);
      const rt = this.pmremGen.fromCubemap(this.cubeRT.texture);
      if (this.probeRT) this.probeRT.dispose();
      this.probeRT = rt;
      this.scene.environment = rt.texture;
      if (first && pass === 0) {
        this.scene.environmentIntensity = 1.0;
        this.fill.intensity = (this.probeFill ?? 0.3) * (1 - this.night * 0.7);
      }
    }
    this.probeOwner?.probeWalls(false);
    r.shadowMap.autoUpdate = auto;
    this.sky.material.uniforms.gain.value = gain;
    this.overlay.visible = ov;
    this.weather.group.visible = wv;
    const night = this.night;
    this.scene.environmentIntensity = 1.0;
    this.fill.intensity = (this.probeFill ?? 0.3) * (1 - night * 0.7);
    this.requestRender();
  }

  setExposure(k) {
    this.exposure = k;
    this.setEnv(this.env);
  }

  setFov(f) {
    this.camera.fov = f;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender(shadows = true) {
    this.dirty = true;
    if (shadows) this.shadowDirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(this._loop);
  }

  setShadowRate(hz) {
    this.shadowStep = hz ? 1000 / hz : 0;
    this.renderer.shadowMap.autoUpdate = true;
  }

  _loop(now) {
    this.raf = 0;
    if (this.paused) { this.last = now; return; }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    let anim = false;
    for (const t of this.tickers) if (t(dt, now) === true) anim = true;
    if (this.dirty || anim) {
      this.dirty = false;
      if (this.shadowStep) {
        const upd = this.shadowDirty || now - (this.lastShadow || 0) >= this.shadowStep;
        this.renderer.shadowMap.autoUpdate = upd;
        if (upd) { this.lastShadow = now; this.shadowDirty = false; }
      } else {
        this.renderer.shadowMap.autoUpdate = this.shadowDirty !== false;
        this.shadowDirty = false;
      }
      this.render();
    }
    if (anim || this.dirty) this.raf = requestAnimationFrame(this._loop);
  }

  render() {
    this.lastDraw = performance.now();
    this.composer.render();
  }

  cutout(w = 960, h = 720) {
    const sky = this.sky.visible, canopy = this.canopy.visible, bg = this.scene.background, wv = this.weather.group.visible;
    this.grade.enabled = false;
    this.sky.visible = false;
    this.canopy.visible = false;
    this.weather.group.visible = false;
    const src = this.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const grab = v => {
      this.scene.background = new THREE.Color(v, v, v);
      this.renderer.shadowMap.needsUpdate = true;
      this.render();
      const ar = w / h, sar = src.width / src.height;
      let sw = src.width, sh = src.height, sx = 0, sy = 0;
      if (sar > ar) { sw = sh * ar; sx = (src.width - sw) / 2; } else { sh = sw / ar; sy = (src.height - sh) / 2; }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h);
    };
    const white = grab(1), black = grab(0);
    this.sky.visible = sky;
    this.canopy.visible = canopy;
    this.weather.group.visible = wv;
    this.scene.background = bg;
    this.grade.enabled = true;
    const W = white.data, B = black.data;
    const wb = [W[0], W[1], W[2]], bb = [B[0], B[1], B[2]];
    for (let i = 0; i < W.length; i += 4) {
      let t = 0;
      for (let k = 0; k < 3; k++) t += (W[i + k] - B[i + k]) / Math.max(1, wb[k] - bb[k]);
      const a = Math.min(1, Math.max(0, 1 - t / 3));
      if (a < 0.01) { W[i] = W[i + 1] = W[i + 2] = W[i + 3] = 0; continue; }
      for (let k = 0; k < 3; k++) W[i + k] = Math.max(0, Math.min(255, (B[i + k] - (1 - a) * bb[k]) / a));
      W[i + 3] = Math.round(a * 255);
    }
    ctx.putImageData(white, 0, 0);
    let out = c.toDataURL('image/webp', 0.9);
    if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
    return out;
  }

  capture(scale, fn) {
    const w = innerWidth, h = innerHeight, d = Math.min(3, this.dpr * Math.max(1, scale));
    this.renderer.setPixelRatio(d);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(d);
    this.composer.setSize(w, h);
    this.renderer.shadowMap.needsUpdate = true;
    this.render();
    const out = fn(this.renderer.domElement);
    this.resize();
    this.requestRender();
    return out;
  }

  snapshot(w = 640, h = 480, type = 'image/jpeg', q = 0.85) {
    this.renderer.shadowMap.needsUpdate = true;
    this.render();
    const src = this.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const ar = w / h, sar = src.width / src.height;
    let sw = src.width, sh = src.height, sx = 0, sy = 0;
    if (sar > ar) { sw = sh * ar; sx = (src.width - sw) / 2; } else { sh = sw / ar; sy = (src.height - sh) / 2; }
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    return c.toDataURL(type, q);
  }
}
