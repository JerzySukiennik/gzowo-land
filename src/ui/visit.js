// Gzowo Land: visiting a published space (look around, heart, guestbook, remix, light, photo)
import { icon, h } from './icons.js';
import * as net from '../net.js';
import * as store from '../store.js';
import { openAtmos, PhotoMode } from './studio.js';
import * as THREE from 'three';
import { Walk, useItem } from './walk.js';
import { itemDef } from '../world/catalog.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ago = t => {
  const s = Math.max(1, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 30) return Math.round(s / 86400) + ' d ago';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export class Visit {
  constructor(app, pub, data, imgs) {
    this.app = app;
    this.pub = pub;
    this.data = data;
    this.imgs = imgs;
    this.e = app.engine;
    this.orbit = app.orbit;
    this.panel = null;
    this._key = e => this.onKey(e);
    this._keyUp = e => this.orbit.keys.delete(e.key.toLowerCase());
  }

  open(space) {
    this.space = space;
    const pub = this.pub;
    this.root = h(`<div class="editor visit"></div>`);
    this.app.ui.append(this.root);
    const tl = h(`<div class="card topl pop">
      <button class="ibtn" data-a="back">${icon('back')}<span class="tip below">Explore</span></button>
      <div class="vname"><b></b><span></span></div>
    </div>`);
    tl.querySelector('.vname b').textContent = pub.n || this.data.name || 'Untitled';
    tl.querySelector('.vname span').textContent = 'by ' + (pub.by || 'someone');
    tl.querySelector('[data-a=back]').onclick = () => this.app.toMenu('explore', pub.id);
    const tr = h(`<div class="card topr pop">
      <button class="ibtn heartb" data-a="heart">${icon('heart')}<b></b><span class="tip below">Leave a heart</span></button>
      <button class="ibtn" data-a="book">${icon('book')}<span class="tip below">Guestbook</span></button>
      <button class="ibtn" data-a="remix">${icon('remix')}<span class="tip below">Remix into My Spaces</span></button>
      <div class="sep"></div>
      <button class="ibtn" data-a="atmos">${icon('sun')}<span class="tip below">Light & weather</span></button>
      <button class="ibtn" data-a="photo">${icon('camera')}<span class="tip below">Photo mode</span></button>
      <button class="ibtn" data-a="walk">${icon('walk')}<span class="tip below">Walk around</span></button>
      <button class="ibtn" data-a="walls">${icon('walls')}<span class="tip below">Walls</span></button>
    </div>`);
    this.topr = tr;
    tr.querySelector('[data-a=heart]').onclick = () => this.toggleHeart();
    tr.querySelector('[data-a=book]').onclick = () => (this.panel && this.panel.classList.contains('gbook') ? this.closePanel() : this.openBook());
    tr.querySelector('[data-a=remix]').onclick = () => this.remix();
    tr.querySelector('[data-a=atmos]').onclick = () => (this.panel && this.panel.classList.contains('atmos') ? this.closePanel() : openAtmos(this));
    tr.querySelector('[data-a=walk]').onclick = () => (this.walk.on ? this.walk.close() : this.walk.open());
    tr.querySelector('[data-a=photo]').onclick = () => (this.photo.on ? this.photo.close() : this.photo.open());
    tr.querySelector('[data-a=walls]').onclick = () => {
      const order = ['cut', 'up', 'down'];
      this.space.setWallMode(order[(order.indexOf(this.space.wallMode) + 1) % 3]);
      this.toast({ cut: 'Walls: cutaway', up: 'Walls: up', down: 'Walls: down' }[this.space.wallMode]);
    };
    this.root.append(tl, tr);
    this.photo = new PhotoMode(this);
    this.walk = new Walk(this);
    this.e.canvas.addEventListener('pointerdown', this._down = e => {
      if (this.walk && this.walk.on) return;
      if (e.button === 2 || e.button === 1) this.orbit.begin(e, 'pan');
      else if (e.button === 0) { this.orbit.begin(e, 'orbit'); this.downAt = [e.clientX, e.clientY]; }
    });
    this.e.canvas.addEventListener('pointerup', this._upC = e => {
      if (e.button !== 0 || !this.downAt || (this.walk && this.walk.on) || this.photo.on) return;
      const moved = Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]);
      this.downAt = null;
      if (moved > 5) return;
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), this.e.camera);
      useItem(this, rc.ray.origin, rc.ray.direction);
    });
    this.e.canvas.addEventListener('pointermove', this._hover = e => {
      if (this.orbit.drag || (this.walk && this.walk.on)) return;
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), this.e.camera);
      let hand = false;
      for (const hit of rc.intersectObjects([this.space.itemsG], true)) {
        let ok = true, id = null;
        for (let p = hit.object; p; p = p.parent) { if (!p.visible) ok = false; if (p.userData.kind === 'item') id = p.userData.id; }
        if (!ok) continue;
        const def = id && itemDef(this.space.item(id)?.t);
        hand = !!(def && (def.radio || def.light));
        break;
      }
      this.e.canvas.style.cursor = hand ? 'pointer' : '';
    });
    addEventListener('keydown', this._key);
    addEventListener('keyup', this._keyUp);
    this.orbit.frame(space.bounds(), { pad: 1.1, yaw: 0.78, pitch: 0.62 });
    this._tick = this.e.addTicker(() => {
      const p = this.e.camera.position, key = (p.x * 20 | 0) + ',' + (p.z * 20 | 0) + ',' + (p.y * 5 | 0);
      if (key !== this._cam) { this._cam = key; this.space.updateCutaway(); }
      return false;
    });
    this.hearts = [];
    this.refreshHearts();
    if (net.isMine(pub.id)) tr.querySelector('[data-a=heart] .tip').textContent = 'Hearts';
  }

  close() {
    this.walk && this.walk.close();
    this.photo && this.photo.close();
    this.closePanel();
    this.e.canvas.removeEventListener('pointerdown', this._down);
    this.e.canvas.removeEventListener('pointerup', this._upC);
    this.e.canvas.removeEventListener('pointermove', this._hover);
    this.e.canvas.style.cursor = '';
    this._tick && this._tick();
    removeEventListener('keydown', this._key);
    removeEventListener('keyup', this._keyUp);
    this.orbit.keys.clear();
    this.root && this.root.remove();
  }

  onKey(e) {
    if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (this.photo.on) this.photo.close();
      else if (this.panel) this.closePanel();
      else this.app.toMenu('explore', this.pub.id);
      return;
    }
    if ('wasdqe'.includes(k) && k.length === 1 && !e.metaKey && !e.ctrlKey) this.orbit.keys.add(k);
  }

  commit() {}
  cancelMode() {}
  select() {}
  closePanel() { if (this.panel) { this.panel.remove(); this.panel = null; } }

  toast(text) {
    const t = h(`<div class="card toast">${esc(text)}</div>`);
    this.root.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  async refreshHearts() {
    try { this.hearts = await net.hearts(this.pub.id); } catch (e) { this.hearts = []; }
    this.showHeart();
  }

  showHeart() {
    const b = this.topr.querySelector('[data-a=heart]');
    const mine = this.hearts.includes(store.profile().uid);
    b.classList.toggle('loved', mine);
    b.querySelector('b').textContent = this.hearts.length || '';
  }

  async toggleHeart() {
    const uid = store.profile().uid;
    const on = !this.hearts.includes(uid);
    this.hearts = on ? [...this.hearts, uid] : this.hearts.filter(x => x !== uid);
    this.showHeart();
    if (on) {
      const b = this.topr.querySelector('[data-a=heart]');
      b.classList.remove('beat');
      void b.offsetWidth;
      b.classList.add('beat');
    }
    try { await net.setHeart(this.pub.id, on); } catch (e) { this.toast('Couldn’t reach the gallery'); this.refreshHearts(); }
  }

  async openBook() {
    this.closePanel();
    const mine = net.isMine(this.pub.id);
    const p = h(`<div class="card panel pop gbook"><h3><span>Guestbook</span><button class="ibtn" style="width:30px;height:30px">${icon('close')}</button></h3>
      <div class="gb-new"><textarea maxlength="280" rows="3" placeholder="Say something nice about this space"></textarea><div class="row2"><span class="gb-as"></span><button class="btn sm primary">Sign</button></div></div>
      <div class="gb-list"><div class="gb-empty">Loading…</div></div></div>`);
    p.querySelector('h3 button').onclick = () => this.closePanel();
    const ta = p.querySelector('textarea'), btn = p.querySelector('.gb-new .btn');
    p.querySelector('.gb-as').textContent = 'as ' + (store.profile().nick || 'Someone');
    ta.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) btn.click(); };
    const list = p.querySelector('.gb-list');
    const render = entries => {
      list.innerHTML = '';
      if (!entries.length) { list.append(h(`<div class="gb-empty">No entries yet. Be the first to sign.</div>`)); return; }
      for (const en of entries) {
        const row = h(`<div class="gb-e"><div class="gb-h"><b></b><span>${ago(en.t)}</span></div><p></p></div>`);
        row.querySelector('b').textContent = en.n;
        row.querySelector('p').textContent = en.m;
        if (mine) {
          const x = h(`<button class="gb-x" title="Remove">${icon('close')}</button>`);
          x.onclick = async () => { try { await net.removeEntry(this.pub.id, en.k); row.remove(); } catch (e) { this.toast('Couldn’t remove it'); } };
          row.querySelector('.gb-h').append(x);
        }
        list.append(row);
      }
    };
    btn.onclick = async () => {
      const m = ta.value.trim().replace(/\s+/g, ' ');
      if (!m) { ta.focus(); return; }
      btn.disabled = true;
      try {
        await net.sign(this.pub.id, m);
        ta.value = '';
        render(await net.guestbook(this.pub.id));
      } catch (e) { this.toast('Couldn’t sign, try again'); }
      btn.disabled = false;
    };
    this.panel = p;
    this.root.append(p);
    try { render(await net.guestbook(this.pub.id)); } catch (e) { list.innerHTML = '<div class="gb-empty">Couldn’t load the guestbook.</div>'; }
  }

  remix() {
    this.app.remix(this.pub, this.data, this.imgs);
  }
}
