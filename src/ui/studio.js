// Gzowo Land: light & weather panel, sharing to Explore and photo mode for the editor
import { icon, h } from './icons.js';
import * as store from '../store.js';
import * as net from '../net.js';

const WEATHER = [['clear', 'sun', 'Clear'], ['cloudy', 'cloud', 'Cloudy'], ['rain', 'rain', 'Rain'], ['snow', 'snow', 'Snow']];
const ASPECTS = [['Full', 0], ['3:2', 3 / 2], ['4:5', 4 / 5], ['1:1', 1]];

const clock = t => {
  const hh = Math.floor(t), mm = Math.round((t - hh) * 60);
  return `${String(hh % 24).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
const period = t => t < 6.5 ? 'Dawn' : t < 11 ? 'Morning' : t < 14 ? 'Midday' : t < 17 ? 'Afternoon' : t < 19.3 ? 'Golden hour' : t < 20.6 ? 'Dusk' : 'Night';

export function openAtmos(ed) {
  ed.closePanel();
  const sp = ed.space, env = sp.data.env, e = ed.e;
  const p = h(`<div class="card panel pop atmos"><h3><span>Light & weather</span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3>
    <div class="clock"><span class="ci"></span><b></b><span class="cl"></span></div>
    <input type="range" class="tm" min="5" max="23.75" step="0.25">
    <div class="srow"><span class="sl">Sun</span><input type="range" class="nr" min="0" max="355" step="5"><span class="sv"></span></div>
    <h3><span>Weather</span></h3>
    <div class="wx"></div>
    <label class="chk"><input type="checkbox" class="tr"> Trees outside</label>
  </div>`);
  p.querySelector('h3 button').onclick = () => ed.closePanel();
  const tm = p.querySelector('.tm'), nr = p.querySelector('.nr'), tr = p.querySelector('.tr');
  const show = () => {
    const t = env.time ?? 17.2;
    p.querySelector('.clock b').textContent = clock(t);
    p.querySelector('.clock .cl').textContent = period(t);
    p.querySelector('.clock .ci').innerHTML = icon(t >= 20.6 || t < 6 ? 'moon' : 'sun');
    p.querySelector('.srow .sv').textContent = `${Math.round(env.north ?? 35)}°`;
    for (const b of p.querySelectorAll('.wx button')) b.classList.toggle('on', b.dataset.k === (env.weather || 'clear'));
  };
  tm.value = env.time ?? 17.2;
  nr.value = env.north ?? 35;
  tr.checked = !!env.trees;
  tm.oninput = () => { env.time = +tm.value; e.setEnv({ time: env.time }); show(); };
  nr.oninput = () => { env.north = +nr.value; e.setEnv({ north: env.north }); show(); };
  tm.onchange = nr.onchange = () => ed.commit();
  tr.onchange = () => { env.trees = tr.checked; e.setCanopy(tr.checked, 0); ed.commit(); };
  const wx = p.querySelector('.wx');
  for (const [k, ic, name] of WEATHER) {
    const b = h(`<button class="wxb" data-k="${k}">${icon(ic)}<span>${name}</span></button>`);
    b.onclick = () => {
      env.weather = k;
      e.setEnv({ weather: k });
      ed.app.sound && ed.app.sound.setWeather && ed.app.sound.setWeather(k);
      show();
      ed.commit();
    };
    wx.append(b);
  }
  show();
  ed.panel = p;
  ed.root.append(p);
}

const ago = t => {
  const m = Math.max(0, (Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
};

export async function openShare(ed) {
  ed.closePanel();
  const id = ed.space.data.id;
  const p = h(`<div class="card panel pop share"><h3><span>Share</span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3>
    <div class="sh-pre"><img alt=""></div>
    <div class="sh-st"></div>
    <div class="row2"><button class="btn sm ghost" data-a="link">${icon('copy')}Copy link</button><button class="btn sm primary" data-a="pub"></button></div>
    <div class="sh-note"></div>
    <button class="sh-stop" data-a="stop">Stop sharing</button>
  </div>`);
  p.querySelector('h3 button').onclick = () => ed.closePanel();
  ed.panel = p;
  ed.root.append(p);
  const img = p.querySelector('.sh-pre img');
  store.getThumb('c2:' + id).then(u => { if (u) img.src = u; });
  const pubBtn = p.querySelector('[data-a=pub]'), st = p.querySelector('.sh-st'), stop = p.querySelector('[data-a=stop]'), link = p.querySelector('[data-a=link]');
  const nick = store.profile().nick || 'Someone';
  p.querySelector('.sh-note').textContent = `Shared as ${nick}. Anyone can look around, leave a heart, sign the guestbook and remix it.`;
  const show = async () => {
    const mine = net.isMine(id);
    let meta = null, hearts = [], gb = [];
    if (mine) {
      st.innerHTML = '<span class="dot"></span>Checking…';
      try { [meta, hearts, gb] = await Promise.all([net.getMeta(id), net.hearts(id).catch(() => []), net.guestbook(id).catch(() => [])]); } catch (e) { meta = null; }
    }
    if (ed.panel !== p) return;
    const live = !!meta;
    p.classList.toggle('live', live);
    pubBtn.innerHTML = live ? `${icon('upload')}Update` : `${icon('share')}Publish to Explore`;
    link.style.display = live ? '' : 'none';
    stop.style.display = live ? '' : 'none';
    st.innerHTML = live
      ? `<span class="dot on"></span>Live on Explore · updated ${ago(meta.u)}<br><span class="sub">${icon('heart')}${hearts.length} · ${icon('book')}${gb.length} in the guestbook</span>`
      : `<span class="dot"></span>Only on this computer`;
  };
  pubBtn.onclick = async () => {
    pubBtn.disabled = true;
    pubBtn.textContent = 'Publishing…';
    try {
      const cover = await ed.freshCover();
      img.src = cover;
      const d = ed.space.snapshot();
      await net.publish(d, cover);
      ed.toast('Live on Explore');
    } catch (e) {
      console.warn(e);
      ed.toast('Couldn’t publish, try again');
    }
    pubBtn.disabled = false;
    show();
  };
  link.onclick = async () => {
    const u = `${location.origin}${location.pathname}#visit/${id}`;
    try { await navigator.clipboard.writeText(u); ed.toast('Link copied'); } catch (e) { ed.toast(u); }
  };
  stop.onclick = async () => {
    stop.disabled = true;
    try { await net.unpublish(id); ed.toast('Removed from Explore'); } catch (e) { ed.toast('Couldn’t reach the gallery'); }
    stop.disabled = false;
    show();
  };
  show();
}

export class PhotoMode {
  constructor(ed) {
    this.ed = ed;
    this.on = false;
  }

  open() {
    const ed = this.ed;
    if (this.on) return;
    this.on = true;
    ed.cancelMode();
    ed.select(null);
    ed.closePanel();
    ed.root.classList.add('photo');
    this.fov0 = ed.e.camera.fov;
    this.aspect = 0;
    this.el = h(`<div class="card photobar pop">
      <button class="ibtn" data-a="x">${icon('close')}<span class="tip">Leave  Esc</span></button>
      <div class="sep"></div>
      <div class="chips asp"></div>
      <div class="sep"></div>
      <label class="lens"><span class="ln"></span><input type="range" min="18" max="85" step="1"></label>
      <button class="shutter" aria-label="Take photo"><span></span></button>
    </div>`);
    this.frame = h(`<div class="pframe hide"><i></i><i></i><i></i><i></i></div>`);
    this.flash = h(`<div class="pflash"></div>`);
    ed.root.append(this.frame, this.el, this.flash);
    this.el.querySelector('[data-a=x]').onclick = () => this.close();
    const asp = this.el.querySelector('.asp');
    ASPECTS.forEach(([name, a], i) => {
      const b = h(`<button class="chip ${i ? '' : 'on'}">${name}</button>`);
      b.onclick = () => { this.aspect = a; for (const c of asp.children) c.classList.toggle('on', c === b); this.layout(); };
      asp.append(b);
    });
    const lens = this.el.querySelector('.lens input'), ln = this.el.querySelector('.ln');
    const mm = Math.round(12 / Math.tan(this.fov0 * Math.PI / 360));
    lens.value = mm;
    const setLens = () => {
      const f = +lens.value;
      ln.textContent = f + ' mm';
      ed.e.setFov(2 * Math.atan(12 / f) * 180 / Math.PI);
    };
    lens.oninput = setLens;
    setLens();
    this.el.querySelector('.shutter').onclick = () => this.shoot();
    this._resize = () => this.layout();
    addEventListener('resize', this._resize);
    this.layout();
    ed.toast('Photo mode · drag to frame the shot');
  }

  rect() {
    const W = innerWidth, H = innerHeight;
    if (!this.aspect) return { x: 0, y: 0, w: W, h: H };
    const top = 70, bottom = 110, side = 40;
    const aw = W - side * 2, ah = H - top - bottom;
    let w = aw, hh = w / this.aspect;
    if (hh > ah) { hh = ah; w = hh * this.aspect; }
    return { x: (W - w) / 2, y: top + (ah - hh) / 2, w, h: hh };
  }

  layout() {
    const r = this.rect();
    this.frame.classList.toggle('hide', !this.aspect);
    Object.assign(this.frame.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  }

  shoot() {
    const ed = this.ed, e = ed.e;
    const r = this.rect();
    const c = document.createElement('canvas');
    e.capture(2600 / (Math.max(r.w, r.h) * e.dpr), src => {
      const k = src.width / innerWidth;
      c.width = Math.round(r.w * k);
      c.height = Math.round(r.h * k);
      c.getContext('2d').drawImage(src, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, c.width, c.height);
    });
    const url = c.toDataURL('image/jpeg', 0.93);
    this.flash.classList.remove('go');
    void this.flash.offsetWidth;
    this.flash.classList.add('go');
    ed.app.sound && ed.app.sound.play('shutter');
    const name = (ed.space.data.name || 'Gzowo Land').replace(/[\\/:*?"<>|]+/g, '').trim();
    const d = new Date();
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name} ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.${String(d.getSeconds()).padStart(2, '0')}.jpg`;
    document.body.append(a);
    a.click();
    a.remove();
    const s = Math.min(1, 1280 / Math.max(c.width, c.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(c.width * s);
    cv.height = Math.round(c.height * s);
    cv.getContext('2d').drawImage(c, 0, 0, cv.width, cv.height);
    store.putImage('cover:' + ed.space.data.id, { url: cv.toDataURL('image/jpeg', 0.86), t: Date.now(), cover: true });
    ed.toast('Photo saved to Downloads');
  }

  close() {
    if (!this.on) return;
    this.on = false;
    const ed = this.ed;
    ed.root.classList.remove('photo');
    removeEventListener('resize', this._resize);
    this.el.remove();
    this.frame.remove();
    this.flash.remove();
    ed.e.setFov(this.fov0);
  }
}
