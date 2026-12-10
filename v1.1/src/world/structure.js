// Gzowo Land: rooms -> floors and merged walls (shared walls dissolve, openings cut, cutaway stubs)
import * as THREE from 'three';
import { surfaceMaterial, CAP, BASE, EARTH } from './materials.js';

export const G = 0.5;
export const FLOOR_Y = 0.12;
export const T = 0.14;
export const STUB = 0.14;
const gi = v => Math.round(v / G);

export const DEFAULT_WALL_OUT = { m: 'plaster', c: '#f6f1e9' };

function inside(rooms, x, z, skip) {
  for (const q of rooms) if (q !== skip && x > q.x && x < q.x + q.w && z > q.z && z < q.z + q.d) return q;
  return null;
}

export function wallSegments(rooms, wallOff) {
  const segs = new Map();
  for (const r of rooms) {
    if (r.open) continue;
    const x0 = gi(r.x), z0 = gi(r.z), nx = gi(r.w), nz = gi(r.d);
    const edges = [['x', z0, x0, nx, -1], ['x', z0 + nz, x0, nx, 1], ['z', x0, z0, nz, -1], ['z', x0 + nx, z0, nz, 1]];
    for (const [axis, line, s0, n, sg] of edges) {
      for (let i = 0; i < n; i++) {
        const s = s0 + i;
        const key = axis + line + ':' + s;
        if (wallOff && wallOff.has(key)) continue;
        const along = (s + 0.5) * G, lc = (line + sg * 0.5) * G;
        const q = axis === 'x' ? inside(rooms, along, lc, r) : inside(rooms, lc, along, r);
        let seg = segs.get(key);
        if (!seg) { seg = { axis, line, s, minus: null, plus: null, key }; segs.set(key, seg); }
        if (sg > 0) { seg.minus = r; if (q && !q.open) seg.plus = q; }
        else { seg.plus = r; if (q && !q.open) seg.minus = q; }
      }
    }
  }
  return segs;
}

export function wallRuns(segs) {
  const lines = new Map();
  for (const s of segs.values()) {
    const k = s.axis + s.line;
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k).push(s);
  }
  const runs = [];
  for (const arr of lines.values()) {
    arr.sort((a, b) => a.s - b.s);
    let cur = null;
    for (const s of arr) {
      if (cur && s.s === cur.b && s.minus === cur.minus && s.plus === cur.plus) { cur.b++; cur.keys.push(s.key); }
      else { cur = { axis: s.axis, line: s.line, a: s.s, b: s.s + 1, minus: s.minus, plus: s.plus, keys: [s.key] }; runs.push(cur); }
    }
  }
  const by = { x: new Map(), z: new Map() };
  for (const r of runs) { const m = by[r.axis]; if (!m.has(r.line)) m.set(r.line, []); m.get(r.line).push(r); }
  for (const r of runs) {
    const other = r.axis === 'x' ? 'z' : 'x';
    for (const end of ['a', 'b']) {
      const p = r[end];
      let touchEnd = false, through = false;
      for (const q of by[other].get(p) || []) {
        if (r.line > q.a && r.line < q.b) through = true;
        else if (r.line === q.a || r.line === q.b) touchEnd = true;
      }
      const colinear = (by[r.axis].get(r.line) || []).some(q => q !== r && (end === 'a' ? q.b === p : q.a === p));
      let adj = 0;
      if (r.axis === 'x') { if (through) adj = -1; else if (touchEnd && !colinear) adj = 1; }
      else if (through || touchEnd) adj = -1;
      r[end === 'a' ? 'adjA' : 'adjB'] = adj;
    }
    r.h = Math.max(r.minus ? r.minus.h : 0, r.plus ? r.plus.h : 0) || 2.6;
    r.start = r.a * G - r.adjA * T / 2;
    r.end = r.b * G + r.adjB * T / 2;
    r.id = r.axis + r.line + ':' + r.a;
  }
  return runs;
}

function pushQuad(pos, nor, uv, idx, p, n, uvs) {
  const o = pos.length / 3;
  for (let i = 0; i < 4; i++) { pos.push(...p[i]); nor.push(...n); uv.push(...uvs[i]); }
  idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
}

// box along a wall line with world-space uvs; groups: 0 plus side, 1 minus side, 2 caps
function wallBox(axis, line, u0, u1, y0, y1) {
  const c = line * G, t0 = c - T / 2, t1 = c + T / 2;
  const P = (u, y, t) => axis === 'x' ? [u, y, t] : [t, y, u];
  const N = (nu, ny, nt) => axis === 'x' ? [nu, ny, nt] : [nt, ny, nu];
  const groups = [[], [], []].map(() => ({ pos: [], nor: [], uv: [], idx: [] }));
  const q = (g, p, n, uvs) => { const G2 = groups[g]; pushQuad(G2.pos, G2.nor, G2.uv, G2.idx, p, n, uvs); };
  const flip = axis === 'x' ? 1 : -1;
  const side = (t, sg, g) => {
    const pts = [P(u0, y0, t), P(u1, y0, t), P(u1, y1, t), P(u0, y1, t)];
    const uvs = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]].map(([a, b]) => [a * sg * flip, b]);
    if (sg * flip < 0) { pts.reverse(); uvs.reverse(); }
    q(g, pts, N(0, 0, sg), uvs);
  };
  side(t1, 1, 0);
  side(t0, -1, 1);
  const top = [P(u0, y1, t1), P(u1, y1, t1), P(u1, y1, t0), P(u0, y1, t0)];
  if (flip < 0) top.reverse();
  q(2, top, [0, 1, 0], [[u0, t1], [u1, t1], [u1, t0], [u0, t0]]);
  const bot = [P(u0, y0, t0), P(u1, y0, t0), P(u1, y0, t1), P(u0, y0, t1)];
  if (flip < 0) bot.reverse();
  q(2, bot, [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const [u, sg] of [[u0, -1], [u1, 1]]) {
    const pts = [P(u, y0, t0), P(u, y0, t1), P(u, y1, t1), P(u, y1, t0)];
    if (sg * flip > 0) pts.reverse();
    q(2, pts, N(sg, 0, 0), [[t0, y0], [t1, y0], [t1, y1], [t0, y1]]);
  }
  return groups;
}

function mergeGroups(list) {
  const pos = [], nor = [], uv = [], idx = [], groups = [];
  for (let g = 0; g < 3; g++) {
    const start = idx.length;
    for (const gs of list) {
      const G2 = gs[g], o = pos.length / 3;
      pos.push(...G2.pos); nor.push(...G2.nor); uv.push(...G2.uv);
      for (const i of G2.idx) idx.push(i + o);
    }
    groups.push([start, idx.length - start, g]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  for (const [s, c, m] of groups) if (c) geo.addGroup(s, c, m);
  geo.computeBoundingSphere();
  return geo;
}

function runPieces(run, openings, top) {
  const cuts = [];
  for (const o of openings) {
    if (top < FLOOR_Y + o.sill + 0.05 && o.sill > 0.02) continue;
    const a = Math.max(run.start, o.u - o.w / 2), b = Math.min(run.end, o.u + o.w / 2);
    if (b - a > 0.02) cuts.push({ a, b, sill: o.sill, h: o.h });
  }
  cuts.sort((p, q) => p.a - q.a);
  const pieces = [];
  let u = run.start;
  for (const c of cuts) {
    if (c.a > u + 0.001) pieces.push([u, c.a, 0, top]);
    const y0 = FLOOR_Y + c.sill, y1 = FLOOR_Y + c.sill + c.h;
    pieces.push([c.a, c.b, 0, Math.min(top, y0)]);
    if (y1 < top - 0.01) pieces.push([c.a, c.b, y1, top]);
    u = Math.max(u, c.b);
  }
  if (run.end > u + 0.001) pieces.push([u, run.end, 0, top]);
  return pieces.filter(p => p[3] - p[2] > 0.005 && p[1] - p[0] > 0.001);
}

export function buildFloors(rooms) {
  const group = new THREE.Group();
  for (const r of rooms) {
    const geo = new THREE.BoxGeometry(r.w, FLOOR_Y, r.d);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) + r.x + r.w / 2, -(pos.getZ(i) + r.z + r.d / 2));
    const top = surfaceMaterial(r.floor);
    const side = r.open && (r.floor.m === 'grass' || r.floor.m === 'lawn' || r.floor.m === 'gravel') ? EARTH : BASE;
    const mesh = new THREE.Mesh(geo, [side, side, top, side, side, side]);
    mesh.position.set(r.x + r.w / 2, FLOOR_Y / 2, r.z + r.d / 2);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.userData = { kind: 'floor', room: r };
    group.add(mesh);
  }
  return group;
}

export function buildCeilings(rooms) {
  const group = new THREE.Group();
  const mat = surfaceMaterial({ m: 'paint', c: '#f1ede6' });
  for (const r of rooms) {
    if (r.open) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(r.w + T, 0.12, r.d + T), mat);
    mesh.position.set(r.x + r.w / 2, FLOOR_Y + (r.h || 2.6) + 0.06, r.z + r.d / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind: 'ceiling', room: r };
    group.add(mesh);
  }
  return group;
}

export function buildWalls(rooms, openingsFor, wallOff) {
  const runs = wallRuns(wallSegments(rooms, wallOff));
  const group = new THREE.Group();
  for (const run of runs) {
    const ops = openingsFor(run);
    const plusMat = run.plus ? surfaceMaterial(run.plus.wall) : surfaceMaterial(run.minus.out || DEFAULT_WALL_OUT);
    const minusMat = run.minus ? surfaceMaterial(run.minus.wall) : surfaceMaterial(run.plus.out || DEFAULT_WALL_OUT);
    const mats = [plusMat, minusMat, CAP];
    const full = FLOOR_Y + run.h;
    const fullGeo = mergeGroups(runPieces(run, ops, full).map(p => wallBox(run.axis, run.line, ...p)));
    const stubGeo = mergeGroups(runPieces(run, ops, FLOOR_Y + STUB).map(p => wallBox(run.axis, run.line, ...p)));
    const fullMesh = new THREE.Mesh(fullGeo, mats);
    const stubMesh = new THREE.Mesh(stubGeo, mats);
    for (const m of [fullMesh, stubMesh]) { m.castShadow = true; m.receiveShadow = true; m.userData = { kind: 'wall', run }; }
    stubMesh.visible = false;
    const g = new THREE.Group();
    g.add(fullMesh, stubMesh);
    g.userData = { run, full: fullMesh, stub: stubMesh, k: 0, goal: 0, ratio: (FLOOR_Y + STUB) / full };
    run.obj = g;
    group.add(g);
  }
  group.userData.runs = runs;
  return group;
}

export function roomsBox(rooms, pad = 0) {
  const b = new THREE.Box3();
  for (const r of rooms) {
    b.expandByPoint(new THREE.Vector3(r.x - pad, 0, r.z - pad));
    b.expandByPoint(new THREE.Vector3(r.x + r.w + pad, (r.open ? 0.2 : r.h) + FLOOR_Y, r.z + r.d + pad));
  }
  return b;
}
