// Gzowo Land: public gallery over REST on the shared gzowos-games RTDB (publish, explore, hearts, guestbook)
import * as store from './store.js';

const DB = 'https://gzowos-games-default-rtdb.europe-west1.firebasedatabase.app';
const TEST = location.port === '8743' || new URLSearchParams(location.search).has('dbtest');
export const BLOCK = TEST ? 'gzowolandTest' : 'gzowoland';
const TS = { '.sv': 'timestamp' };
const KEYS = 'gzowoland.keys';

const url = (path, q = '') => `${DB}/${BLOCK}/${path}.json${q ? '?' + q : ''}`;
async function req(path, opt = {}, q = '') {
  const r = await fetch(url(path, q), { cache: 'no-store', ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`${r.status} ${await r.text().catch(() => '')}`.trim());
  return r.json();
}
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

function keys() { try { return JSON.parse(localStorage.getItem(KEYS) || '{}'); } catch (e) { return {}; } }
function setKey(id, k) { const all = keys(); if (k) all[id] = k; else delete all[id]; localStorage.setItem(KEYS, JSON.stringify(all)); }
export const isMine = id => !!keys()[id];

const area = d => Math.round((d.rooms || []).filter(r => !r.open).reduce((a, r) => a + r.w * r.d, 0));

export async function listPublic(limit = 80) {
  const [idx, hearts] = await Promise.all([req('index', {}, `orderBy=${encodeURIComponent('"u"')}&limitToLast=${limit}`), req('hearts').catch(() => null)]);
  const h = hearts || {};
  const me = store.profile().uid;
  return Object.entries(idx || {}).map(([id, m]) => ({ id, ...m, hearts: Object.keys(h[id] || {}).length, hearted: !!(h[id] && h[id][me]), mine: isMine(id) })).sort((a, b) => b.u - a.u);
}

export const getCover = id => req('covers/' + id);
export const getMeta = id => req('index/' + id);

export async function getSpace(id) {
  const [raw, imgs] = await Promise.all([req('data/' + id), req('imgs/' + id).catch(() => null)]);
  if (!raw) return null;
  return { data: JSON.parse(raw), imgs: imgs || {} };
}

export async function publish(data, cover) {
  const id = data.id;
  let secret = keys()[id];
  const first = !secret;
  if (first) secret = rnd(28);
  const clean = { ...data, items: (data.items || []).filter(i => i.id !== 'ghost') };
  const imgIds = [...new Set(clean.items.filter(i => i.img).map(i => i.img))].slice(0, 16);
  const imgs = {};
  for (const k of imgIds) {
    const v = await store.getImage(k);
    if (v && v.url && v.url.length <= 300000) imgs[k] = { url: v.url, a: v.a || 1 };
  }
  const p = store.profile();
  const meta = { n: (clean.name || 'Untitled').slice(0, 40), by: (p.nick || 'Someone').slice(0, 24), u: TS, c: clean.created || Date.now(), rooms: (clean.rooms || []).length, items: clean.items.length, area: area(clean) };
  if (clean.remix) { meta.r = clean.remix.id; meta.rn = (clean.remix.n || '').slice(0, 40) || 'Untitled'; meta.rb = (clean.remix.by || '').slice(0, 24) || 'Someone'; }
  const body = {
    [`auth/${id}`]: { s: secret, t: TS },
    [`index/${id}`]: meta,
    [`data/${id}`]: JSON.stringify(clean),
    [`covers/${id}`]: cover,
    [`imgs/${id}`]: Object.keys(imgs).length ? imgs : null,
  };
  if (first) body[`owners/${id}/${secret}`] = true;
  await fetch(`${DB}/${BLOCK}.json`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }).then(async r => { if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); });
  setKey(id, secret);
  const pubs = JSON.parse(localStorage.getItem('gzowoland.pub') || '{}');
  pubs[id] = Date.now();
  localStorage.setItem('gzowoland.pub', JSON.stringify(pubs));
}

export async function unpublish(id) {
  const secret = keys()[id];
  if (!secret) throw new Error('not yours');
  const body = { [`auth/${id}`]: { s: secret, t: TS }, [`index/${id}`]: null, [`data/${id}`]: null, [`covers/${id}`]: null, [`imgs/${id}`]: null };
  const r = await fetch(`${DB}/${BLOCK}.json`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`${r.status}`);
  const pubs = JSON.parse(localStorage.getItem('gzowoland.pub') || '{}');
  delete pubs[id];
  localStorage.setItem('gzowoland.pub', JSON.stringify(pubs));
}

export function publishedAt(id) { return JSON.parse(localStorage.getItem('gzowoland.pub') || '{}')[id] || 0; }

export async function hearts(id) { return Object.keys((await req('hearts/' + id)) || {}); }
export async function setHeart(id, on) {
  const uid = store.profile().uid;
  await req(`hearts/${id}/${uid}`, on ? { method: 'PUT', body: '1' } : { method: 'DELETE' });
}

export async function guestbook(id) {
  const d = await req('guestbook/' + id, {}, `orderBy=${encodeURIComponent('"t"')}&limitToLast=60`);
  return Object.entries(d || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.t - a.t);
}
export async function sign(id, msg) {
  const p = store.profile();
  const k = Date.now().toString(36) + rnd(6);
  await req(`guestbook/${id}/${k}`, { method: 'PUT', body: JSON.stringify({ n: (p.nick || 'Someone').slice(0, 24), m: msg.slice(0, 280), t: TS, by: p.uid }) });
  return k;
}
export async function removeEntry(id, k) {
  const secret = keys()[id];
  if (!secret) throw new Error('not yours');
  const r = await fetch(`${DB}/${BLOCK}.json`, { method: 'PATCH', body: JSON.stringify({ [`auth/${id}`]: { s: secret, t: TS }, [`guestbook/${id}/${k}`]: null }), headers: { 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`${r.status}`);
}
