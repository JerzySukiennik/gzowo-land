// Gzowo Land: main menu over a live interior, My Spaces carousel of dioramas, settings
import { icon, h } from './icons.js';
import * as store from '../store.js';
import * as net from '../net.js';

const area = sp => Math.round((sp.rooms || []).filter(r => !r.open).reduce((a, r) => a + r.w * r.d, 0));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Menu {
  constructor(app) {
    this.app = app;
    this._key = e => this.onKey(e);
  }

  open() {
    this.root = h(`<div class="menuroot"></div>`);
    this.app.ui.append(this.root);
    addEventListener('keydown', this._key);
    this.render();
  }

  close() {
    removeEventListener('keydown', this._key);
    this.closePage(true);
    this.root && this.root.remove();
    this.root = null;
  }

  async render() {
    const p = store.profile();
    const list = await store.listSpaces();
    const lastId = localStorage.getItem('gzowoland.last');
    const last = list.find(x => x.id === lastId) || list[0];
    if (!this.root) return;
    this.root.querySelector('.mm')?.remove();
    this.root.querySelector('.who')?.remove();
    this.root.querySelector('.brand')?.remove();
    const m = h(`<div class="mm">
      <h1 class="ttl rise"><span>Gzowo</span><span>Land</span></h1>
      <div class="cont rise"><button class="pill" data-a="cont"><span></span>${icon('arrow')}</button><div class="csub"></div></div>
      <nav>
        <button class="rise" data-a="mine"><i></i><span>My Spaces</span></button>
        <button class="rise" data-a="explore"><i></i><span>Explore</span></button>
        <button class="rise" data-a="settings"><i></i><span>Settings</span></button>
        <button class="rise" data-a="quit"><i></i><span>Quit</span></button>
      </nav>
    </div>`);
    m.querySelector('.pill span').textContent = last ? 'Continue' : 'Create a space';
    m.querySelector('.csub').textContent = last ? last.name : 'Start in an empty void';
    m.querySelector('[data-a=cont]').onclick = () => (last ? this.app.openSpace(last) : this.withNick(() => this.newSpace()));
    m.querySelector('[data-a=mine]').onclick = () => this.mySpaces();
    m.querySelector('[data-a=explore]').onclick = () => this.explore();
    m.querySelector('[data-a=settings]').onclick = () => this.settings();
    m.querySelector('[data-a=quit]').onclick = () => { location.href = 'https://gzowo.fun'; };
    const who = h(`<button class="who rise">${icon('user')}<span></span></button>`);
    who.querySelector('span').textContent = p.nick || 'Pick a name';
    who.onclick = () => this.askNick();
    const brand = h(`<img class="brand rise" src="assets/ui/gzowo-labs-white.svg" alt="gzowo labs">`);
    this.root.prepend(m, who, brand);
    const els = [m.querySelector('.ttl'), m.querySelector('.cont'), ...m.querySelectorAll('nav button'), who, brand];
    els.forEach((el, i) => el.style.setProperty('--d', (this.shown ? 0 : 160 + i * 70) + 'ms'));
    this.shown = true;
    requestAnimationFrame(() => requestAnimationFrame(() => els.forEach(el => el.classList.add('in'))));
    if (!p.nick) setTimeout(() => this.askNick(), 1400);
  }

  withNick(fn) { if (store.profile().nick) fn(); else this.askNick(fn); }

  onKey(e) {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (this.page && this.page.key) this.page.key(e);
    else if (e.key === 'Escape') this.closeSheet();
  }

  toast(text) {
    const t = h(`<div class="card toast">${esc(text)}</div>`);
    this.root.append(t);
    setTimeout(() => t.remove(), 2700);
  }

  sheet(html) {
    this.closeSheet();
    const scrim = h(`<div class="scrim"></div>`);
    const s = h(`<div class="card sheet pop">${html}</div>`);
    scrim.onclick = () => this.closeSheet();
    this.root.append(scrim, s);
    this._sheet = [scrim, s];
    return s;
  }

  closeSheet() { if (this._sheet) { for (const e of this._sheet) e.remove(); this._sheet = null; } }

  askNick(then) {
    const p = store.profile();
    const s = this.sheet(`<h2>Hi! What’s your name?</h2><p>Shown on the spaces you share.</p>
      <div class="field"><input class="input" maxlength="20" placeholder="Nickname"></div>
      <div class="row"><button class="btn primary" data-a="ok">Continue</button></div>`);
    const inp = s.querySelector('input');
    inp.value = p.nick || '';
    setTimeout(() => inp.focus(), 50);
    const ok = () => {
      const v = inp.value.trim().replace(/\s+/g, ' ').slice(0, 20);
      if (!v) { inp.focus(); return; }
      p.nick = v;
      store.saveProfile(p);
      this.closeSheet();
      const w = this.root.querySelector('.who span');
      if (w) w.textContent = v;
      then && then();
    };
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); e.stopPropagation(); };
    s.querySelector('[data-a=ok]').onclick = ok;
  }

  newSpace() {
    const s = this.sheet(`<h2>New Space</h2><p>You start with an empty void. Add rooms, a whole house, or just stuff.</p>
      <div class="field"><label>Name</label><input class="input" maxlength="40" placeholder="Cosy corner"></div>
      <div class="row"><button class="btn ghost" data-a="x">Cancel</button><button class="btn primary" data-a="ok">${icon('sparkle')}Create</button></div>`);
    const inp = s.querySelector('input');
    setTimeout(() => inp.focus(), 50);
    const ok = () => { const n = inp.value.trim().slice(0, 40) || 'Cosy corner'; this.closeSheet(); this.closePage(true); this.app.createSpace(n); };
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); e.stopPropagation(); };
    s.querySelector('[data-a=ok]').onclick = ok;
    s.querySelector('[data-a=x]').onclick = () => this.closeSheet();
  }

  settings() {
    const st = store.settings();
    const p = store.profile();
    const s = this.sheet(`<h2>Settings</h2>
      <div class="field"><label>Your name</label><input class="input" maxlength="20" data-k="nick"></div>
      <div class="field"><label>Graphics</label><div class="seg" data-k="gfx"><button data-v="high">High</button><button data-v="balanced">Balanced</button></div></div>
      <div class="field"><label>Music</label><input type="range" min="0" max="1" step="0.05" data-k="music"></div>
      <div class="field"><label>Sounds</label><input type="range" min="0" max="1" step="0.05" data-k="sfx"></div>
      <div class="field"><label>Ambience</label><input type="range" min="0" max="1" step="0.05" data-k="ambient"></div>
      <div class="row"><button class="btn primary" data-a="ok">Done</button></div>`);
    const nick = s.querySelector('[data-k=nick]');
    nick.value = p.nick || '';
    nick.onkeydown = e => e.stopPropagation();
    const seg = s.querySelector('[data-k=gfx]');
    const paint = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === (st.gfx || 'high')));
    seg.querySelectorAll('button').forEach(b => { b.onclick = () => { st.gfx = b.dataset.v; paint(); store.saveSettings(st); this.app.engine.setQuality?.(st.gfx); }; });
    paint();
    for (const k of ['music', 'sfx', 'ambient']) {
      const r = s.querySelector(`[data-k=${k}]`);
      r.value = st[k];
      r.oninput = () => { st[k] = +r.value; store.saveSettings(st); this.app.sound?.setVolumes?.(st); };
    }
    s.querySelector('[data-a=ok]').onclick = () => {
      const v = nick.value.trim().replace(/\s+/g, ' ').slice(0, 20);
      if (v && v !== p.nick) { p.nick = v; store.saveProfile(p); const w = this.root.querySelector('.who span'); if (w) w.textContent = v; }
      this.closeSheet();
    };
  }

  // my spaces ------------------------------------------------------------
  closePage(instant) {
    const pg = this.page;
    if (!pg) return;
    this.page = null;
    this.app.engine.setPaused(false);
    if (instant) { pg.el.remove(); return; }
    pg.el.classList.add('out');
    setTimeout(() => pg.el.remove(), 420);
  }

  async mySpaces(focusId) {
    const list = await store.listSpaces();
    this.closeSheet();
    const el = h(`<div class="page light">
      <header>
        <button class="pg-link" data-a="back">${icon('arrowl')}<span>Back</span></button>
        <h1>My Spaces</h1>
        <button class="pg-link" data-a="new">${icon('plus')}<span>New Space</span></button>
      </header>
      <div class="car"><div class="track"></div>
        <button class="chev prev" aria-label="Previous">${icon('chevl')}</button>
        <button class="chev next" aria-label="Next">${icon('chevr')}</button>
      </div>
      <div class="info">
        <h2></h2>
        <div class="meta"></div>
        <div class="acts"><button class="dark" data-a="open"><span>Open Space</span>${icon('arrow')}</button><button class="more" data-a="more" aria-label="More">${icon('more')}</button></div>
        <div class="count"></div>
      </div>
    </div>`);
    this.root.append(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => { if (this.page && this.page.el === el) this.app.engine.setPaused(true); }, 450);
    const pg = this.page = { el, list, cur: 0, cards: [] };
    el.querySelector('[data-a=back]').onclick = () => this.closePage();
    el.querySelector('[data-a=new]').onclick = () => this.withNick(() => this.newSpace());
    const track = el.querySelector('.track');
    if (!list.length) {
      el.classList.add('empty');
      el.querySelector('.info h2').textContent = 'Nothing here yet';
      el.querySelector('.meta').textContent = 'Your first space starts as an empty void.';
      el.querySelector('[data-a=open] span').textContent = 'Create a space';
      el.querySelector('[data-a=open]').onclick = () => this.withNick(() => this.newSpace());
      return;
    }
    pg.cur = Math.max(0, list.findIndex(s => s.id === focusId));
    list.forEach((sp, i) => {
      const c = h(`<button class="dio"><img alt=""><div class="ph"></div></button>`);
      c.onclick = () => { if (i === pg.cur) this.openFromPage(sp); else this.go(i); };
      track.append(c);
      pg.cards.push(c);
    });
    el.querySelector('.prev').onclick = () => this.go(pg.cur - 1);
    el.querySelector('.next').onclick = () => this.go(pg.cur + 1);
    el.querySelector('[data-a=open]').onclick = () => this.openFromPage(pg.list[pg.cur]);
    el.querySelector('[data-a=more]').onclick = e => this.moreMenu(e.currentTarget);
    let wheelT = 0;
    el.querySelector('.car').addEventListener('wheel', e => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 8 || performance.now() - wheelT < 420) return;
      wheelT = performance.now();
      this.go(pg.cur + Math.sign(d));
    }, { passive: true });
    pg.key = e => {
      if (e.key === 'ArrowLeft') this.go(pg.cur - 1);
      else if (e.key === 'ArrowRight') this.go(pg.cur + 1);
      else if (e.key === 'Enter') this.openFromPage(pg.list[pg.cur]);
      else if (e.key === 'Escape') { if (this._sheet) this.closeSheet(); else this.closePage(); }
    };
    this.go(pg.cur, true);
    this.loadThumbs(pg);
  }

  async explore(focusId) {
    this.closeSheet();
    this.covers ||= new Map();
    const el = h(`<div class="page light explore">
      <header>
        <button class="pg-link" data-a="back">${icon('arrowl')}<span>Back</span></button>
        <h1>Explore</h1>
        <div class="seg"><button data-s="new" class="on">New</button><button data-s="loved">Loved</button></div>
      </header>
      <div class="car"><div class="track"></div>
        <button class="chev prev" aria-label="Previous">${icon('chevl')}</button>
        <button class="chev next" aria-label="Next">${icon('chevr')}</button>
      </div>
      <div class="info">
        <h2>Loading…</h2>
        <div class="meta">Fetching what people have built</div>
        <div class="acts"><button class="dark" data-a="open"><span>Visit</span>${icon('arrow')}</button><button class="more heartb" data-a="heart" aria-label="Heart">${icon('heart')}<b></b></button></div>
        <div class="count"></div>
      </div>
    </div>`);
    this.root.append(el);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => { if (this.page && this.page.el === el) this.app.engine.setPaused(true); }, 450);
    const pg = this.page = { el, list: [], all: [], cur: 0, cards: [], kind: 'pub', sort: 'new' };
    el.classList.add('empty');
    el.querySelector('[data-a=back]').onclick = () => this.closePage();
    el.querySelector('.prev').onclick = () => this.go(pg.cur - 1);
    el.querySelector('.next').onclick = () => this.go(pg.cur + 1);
    el.querySelector('[data-a=open]').onclick = () => pg.list.length ? this.visit(pg.list[pg.cur]) : this.closePage();
    el.querySelector('[data-a=heart]').onclick = () => this.heart(pg);
    for (const b of el.querySelectorAll('.seg button')) b.onclick = () => {
      if (pg.sort === b.dataset.s) return;
      pg.sort = b.dataset.s;
      for (const x of el.querySelectorAll('.seg button')) x.classList.toggle('on', x === b);
      const id = pg.list[pg.cur]?.id;
      this.fillPub(pg, b.dataset.s === 'loved' ? null : id);
    };
    this.bindCar(pg, () => pg.list.length && this.visit(pg.list[pg.cur]));
    try { pg.all = await net.listPublic(); } catch (e) {
      if (this.page !== pg) return;
      el.querySelector('.info h2').textContent = 'Can’t reach the gallery';
      el.querySelector('.meta').textContent = 'Check your connection and try again.';
      el.querySelector('[data-a=open] span').textContent = 'Back';
      return;
    }
    if (this.page !== pg) return;
    if (!pg.all.length) {
      el.querySelector('.info h2').textContent = 'Nothing shared yet';
      el.querySelector('.meta').textContent = 'Publish a space from the editor and it shows up here.';
      el.querySelector('[data-a=open] span').textContent = 'Back';
      return;
    }
    el.classList.remove('empty');
    this.fillPub(pg, focusId);
  }

  fillPub(pg, focusId) {
    const list = pg.all.slice();
    if (pg.sort === 'loved') list.sort((a, b) => b.hearts - a.hearts || b.u - a.u);
    pg.list = list;
    const track = pg.el.querySelector('.track');
    track.innerHTML = '';
    pg.cards = [];
    list.forEach((sp, i) => {
      const c = h(`<button class="dio"><img alt=""><div class="ph"></div></button>`);
      c.onclick = () => { if (i === pg.cur) this.visit(sp); else this.go(i); };
      track.append(c);
      pg.cards.push(c);
    });
    pg.cur = Math.max(0, list.findIndex(s => s.id === focusId));
    this.go(pg.cur, true);
    this.loadCovers(pg);
  }

  bindCar(pg, open) {
    let wheelT = 0;
    pg.el.querySelector('.car').addEventListener('wheel', e => {
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(d) < 8 || performance.now() - wheelT < 420) return;
      wheelT = performance.now();
      this.go(pg.cur + Math.sign(d));
    }, { passive: true });
    pg.key = e => {
      if (e.key === 'ArrowLeft') this.go(pg.cur - 1);
      else if (e.key === 'ArrowRight') this.go(pg.cur + 1);
      else if (e.key === 'Enter') open();
      else if (e.key === 'Escape') { if (this._sheet) this.closeSheet(); else this.closePage(); }
    };
  }

  async loadCovers(pg) {
    const order = pg.list.map((_, i) => i).sort((a, b) => Math.abs(a - pg.cur) - Math.abs(b - pg.cur));
    const run = async () => {
      while (order.length) {
        const i = order.shift();
        const sp = pg.list[i];
        if (this.page !== pg || pg.list[i] !== sp) return;
        let url = this.covers.get(sp.id + ':' + sp.u);
        if (!url) {
          pg.cards[i].classList.add('busy');
          try { url = await net.getCover(sp.id); } catch (e) { url = null; }
          if (url) this.covers.set(sp.id + ':' + sp.u, url);
        }
        if (this.page !== pg || pg.list[i] !== sp) return;
        if (url) this.setThumb(pg, i, url); else pg.cards[i].classList.remove('busy');
      }
    };
    await Promise.all([run(), run(), run()]);
  }

  async heart(pg) {
    const sp = pg.list[pg.cur];
    if (!sp) return;
    sp.hearted = !sp.hearted;
    sp.hearts += sp.hearted ? 1 : -1;
    this.go(pg.cur, true, true);
    const b = pg.el.querySelector('[data-a=heart]');
    if (sp.hearted) { b.classList.remove('beat'); void b.offsetWidth; b.classList.add('beat'); }
    try { await net.setHeart(sp.id, sp.hearted); } catch (e) { this.toast('Couldn’t reach the gallery'); }
  }

  async visit(sp) {
    const pg = this.page;
    const btn = pg && pg.el.querySelector('[data-a=open]');
    if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Opening…'; }
    try {
      const got = await net.getSpace(sp.id);
      if (!got) throw new Error('gone');
      this.closePage(true);
      await this.app.visitSpace(sp, got);
    } catch (e) {
      this.toast('That space isn’t available any more');
      if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'Visit'; }
    }
  }

  async loadThumbs(pg) {
    const missing = [];
    for (let i = 0; i < pg.list.length; i++) {
      const url = await store.getThumb('c2:' + pg.list[i].id);
      if (url) this.setThumb(pg, i, url); else missing.push(i);
    }
    missing.sort((a, b) => Math.abs(a - pg.cur) - Math.abs(b - pg.cur));
    for (const i of missing) {
      if (this.page !== pg) return;
      pg.cards[i].classList.add('busy');
      const url = await this.app.renderCutout(pg.list[i]);
      if (this.page !== pg) return;
      this.setThumb(pg, i, url);
    }
  }

  setThumb(pg, i, url) {
    const c = pg.cards[i];
    const img = c.querySelector('img');
    img.onload = () => c.classList.add('ready');
    img.src = url;
    c.classList.remove('busy');
  }

  go(i, instant, keepInfo) {
    const pg = this.page;
    if (!pg || !pg.list.length) return;
    pg.cur = Math.max(0, Math.min(pg.list.length - 1, i));
    pg.cards.forEach((c, k) => {
      const off = k - pg.cur, a = Math.abs(off);
      c.style.setProperty('--x', off === 0 ? '0vw' : Math.sign(off) * (33 + (a - 1) * 20) + 'vw');
      c.style.setProperty('--s', off === 0 ? '1' : '0.5');
      c.style.opacity = a > 1 ? '0' : '1';
      c.style.zIndex = 10 - a;
      c.classList.toggle('on', off === 0);
      c.tabIndex = a > 1 ? -1 : 0;
      c.style.transition = instant ? 'none' : '';
    });
    const sp = pg.list[pg.cur];
    const info = pg.el.querySelector('.info');
    if (!keepInfo) {
      info.classList.remove('swap');
      void info.offsetWidth;
      info.classList.add('swap');
    }
    if (pg.kind === 'pub') {
      info.querySelector('h2').textContent = sp.n;
      const bits = [`by ${esc(sp.by)}${sp.mine ? ' (you)' : ''}`, sp.area ? `${sp.area} m<sup>2</sup>` : `${sp.items} things`];
      if (sp.r) bits.push(`remix of ${esc(sp.rn)}`);
      info.querySelector('.meta').innerHTML = bits.join(' · ');
      const hb = pg.el.querySelector('[data-a=heart]');
      hb.classList.toggle('loved', !!sp.hearted);
      hb.querySelector('b').textContent = sp.hearts || '';
    } else {
      info.querySelector('h2').textContent = sp.name;
      const m2 = area(sp);
      const pub = net.publishedAt(sp.id);
      info.querySelector('.meta').innerHTML = `${pub ? 'Shared on Explore' : 'Private'} · ${m2 ? `${m2} m<sup>2</sup>` : `${(sp.items || []).length} things`}`;
    }
    info.querySelector('.count').textContent = String(pg.cur + 1).padStart(2, '0') + ' / ' + String(pg.list.length).padStart(2, '0');
    pg.el.querySelector('.prev').disabled = pg.cur === 0;
    pg.el.querySelector('.next').disabled = pg.cur === pg.list.length - 1;
  }

  openFromPage(sp) {
    this.closePage(true);
    this.app.openSpace(sp);
  }

  moreMenu(anchor) {
    this.page.el.querySelector('.pop-menu')?.remove();
    const sp = this.page.list[this.page.cur];
    const m = h(`<div class="pop-menu card">
      <button data-a="ren">${icon('note')}Rename</button>
      <button data-a="dup">${icon('copy')}Duplicate</button>
      <button data-a="del" class="danger">${icon('trash')}Delete</button>
    </div>`);
    const r = anchor.getBoundingClientRect();
    m.style.left = r.left + r.width / 2 + 'px';
    m.style.top = r.top - 8 + 'px';
    this.page.el.append(m);
    const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } };
    setTimeout(() => addEventListener('pointerdown', off, true));
    m.querySelector('[data-a=ren]').onclick = () => { m.remove(); this.renameSpace(sp); };
    m.querySelector('[data-a=dup]').onclick = async () => {
      m.remove();
      const d = JSON.parse(JSON.stringify(sp));
      d.id = 's' + Math.random().toString(36).slice(2, 9);
      d.name = (sp.name + ' copy').slice(0, 40);
      d.created = d.updated = Date.now();
      await store.saveSpace(d);
      const t = await store.getThumb('c2:' + sp.id);
      if (t) await store.putThumb('c2:' + d.id, t);
      this.closePage(true);
      this.mySpaces(d.id);
    };
    m.querySelector('[data-a=del]').onclick = () => { m.remove(); this.deleteSpace(sp); };
  }

  renameSpace(sp) {
    const s = this.sheet(`<h2>Rename</h2><div class="field"><input class="input" maxlength="40"></div>
      <div class="row"><button class="btn ghost" data-a="x">Cancel</button><button class="btn primary" data-a="ok">Save</button></div>`);
    const inp = s.querySelector('input');
    inp.value = sp.name;
    setTimeout(() => { inp.focus(); inp.select(); }, 50);
    const ok = async () => {
      const n = inp.value.trim().slice(0, 40);
      if (!n) return;
      sp.name = n;
      await store.saveSpace(sp);
      this.closeSheet();
      this.go(this.page.cur, true);
      this.render();
    };
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); e.stopPropagation(); };
    s.querySelector('[data-a=ok]').onclick = ok;
    s.querySelector('[data-a=x]').onclick = () => this.closeSheet();
  }

  deleteSpace(sp) {
    const s = this.sheet(`<h2>Delete “${esc(sp.name)}”?</h2><p>This removes the space from this computer. It can’t be undone.</p>
      <div class="row"><button class="btn ghost" data-a="x">Keep it</button><button class="btn danger" data-a="ok">${icon('trash')}Delete</button></div>`);
    s.querySelector('[data-a=x]').onclick = () => this.closeSheet();
    s.querySelector('[data-a=ok]').onclick = async () => {
      await store.deleteSpace(sp.id);
      this.closeSheet();
      const next = this.page.list[this.page.cur + 1] || this.page.list[this.page.cur - 1];
      this.closePage(true);
      this.render();
      this.mySpaces(next && next.id);
    };
  }
}
