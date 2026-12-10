// Gzowo Land: local persistence (IndexedDB for spaces and images, localStorage for the profile)
const DB = 'gzowoland';
let dbp;

function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('spaces')) d.createObjectStore('spaces', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
      if (!d.objectStoreNames.contains('thumbs')) d.createObjectStore('thumbs');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}

export const saveSpace = data => tx('spaces', 'readwrite', s => s.put(data));
export const loadSpace = id => tx('spaces', 'readonly', s => s.get(id));
export const deleteSpace = id => tx('spaces', 'readwrite', s => s.delete(id));
export const listSpaces = () => tx('spaces', 'readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => y.updated - x.updated));
export const putImage = (id, dataUrl) => tx('images', 'readwrite', s => s.put(dataUrl, id));
export const getImage = id => tx('images', 'readonly', s => s.get(id));
export const listImageKeys = () => tx('images', 'readonly', s => s.getAllKeys()).then(a => a || []);
export const deleteImage = id => tx('images', 'readwrite', s => s.delete(id));
export const putThumb = (id, dataUrl) => tx('thumbs', 'readwrite', s => s.put(dataUrl, id));
export const getThumb = id => tx('thumbs', 'readonly', s => s.get(id));

const PKEY = 'gzowoland.profile';
export function profile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PKEY)); } catch (e) { p = null; }
  if (!p || !p.uid) {
    const rnd = crypto.getRandomValues(new Uint8Array(18));
    p = { uid: 'u' + [...rnd].map(b => b.toString(16).padStart(2, '0')).join(''), nick: '', created: Date.now(), hearts: {} };
    localStorage.setItem(PKEY, JSON.stringify(p));
  }
  return p;
}
export function saveProfile(p) { localStorage.setItem(PKEY, JSON.stringify(p)); }

const SKEY = 'gzowoland.settings';
export function settings() {
  try { return { music: 0.5, sfx: 0.8, ambient: 0.6, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { music: 0.5, sfx: 0.8, ambient: 0.6 }; }
}
export function saveSettings(s) { localStorage.setItem(SKEY, JSON.stringify(s)); }
