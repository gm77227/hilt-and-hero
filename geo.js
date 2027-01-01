// Shared geometry helpers: lofts, noise, surface finishes, signed-distance meshing.
import * as THREE from 'three';
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (x, c, w) => { const t = Math.abs(x - c) / w; return t >= 1 ? 0 : Math.sqrt(1 - t * t); };

// Interpolate [[t,value],...]; smooth uses Catmull-Rom.
export function curve(pts, smooth) {
  return t => {
    let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
    const [a, p1] = pts[i], [b, p2] = pts[i + 1], u = clamp((t - a) / (b - a || 1));
    if (!smooth) return lerp(p1, p2, u);
    const p0 = (pts[i - 1] || pts[i])[1], p3 = (pts[i + 2] || pts[i + 1])[1];
    return .5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  };
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z), c = (i, j, k) => h3(X + i, Y + j, Z + k);
  return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function cells(x, y, z) { // [nearest, second nearest]
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const p = X + i, q = Y + j, r = Z + k, d = Math.hypot(p + h3(p, q, r) - x, q + h3(q, r, p) - y, r + h3(r, p, q) - z);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return [a, b];
}
// Surface finishes return a depth in mm to remove.
export const FINISHES = {
  none: ['Smooth', null],
  rough: ['Rough metal', (x, y, z) => .45 * noise(x * 1.1, y * 1.1, z * 1.1) ** 2],
  hammered: ['Hammered', (x, y, z) => .8 * (1 - clamp(cells(x * .22, y * .22, z * .22)[0] * 1.25)) ** 1.3],
  stone: ['Chipped stone', (x, y, z) => .9 * clamp(cells(x * .16, y * .16, z * .16)[0]) * noise(x * .5, y * .5, z * .5) + .12 * noise(x * 2, y * 2, z * 2)],
  wood: ['Wood grain', (x, y, z) => .55 * Math.abs(Math.sin(x * 2.4 + z * 1.7 + 2.5 * noise(x * .3, y * .05, z * .3)))],
  leather: ['Leather', (x, y, z) => { const c = cells(x * .6, y * .6, z * .6); return .5 * (1 - sstep(0, .28, c[1] - c[0])); }],
  ice: ['Cracked ice', (x, y, z) => { const c = cells(x * .14, y * .14, z * .14); return .8 * (1 - sstep(0, .07, c[1] - c[0])) + .25 * c[0]; }]
};
export const finish = (k, amt) => { const f = FINISHES[k]?.[1]; return f && amt ? (x, y, z) => f(x, y, z) * amt : null; };

export function fixWinding(pos, idx) {
  let v = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (v < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
}
// Closed loft: N points per ring, M+1 rings. f(i, j) -> [x,y,z]. caps: fan | strip | loop
export function loft(N, M, f, { caps = 'fan', flat = false } = {}) {
  const loop = caps === 'loop', R = loop ? M : M + 1, pos = [], idx = [];
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const p = f(i, j); pos.push(p[0], p[1], p[2]); }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const a = j * N + i, b = j * N + (i + 1) % N, c = (j + 1) % R * N + i, d = (j + 1) % R * N + (i + 1) % N;
    idx.push(a, b, c, b, d, c);
  }
  if (caps === 'fan') for (const [j, s] of [[0, 1], [M, 0]]) {
    let x = 0, y = 0, z = 0; for (let i = 0; i < N; i++) { const k = (j * N + i) * 3; x += pos[k]; y += pos[k + 1]; z += pos[k + 2]; }
    const c = pos.length / 3; pos.push(x / N, y / N, z / N);
    for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N; s ? idx.push(b, a, c) : idx.push(a, b, c); }
  }
  if (caps === 'strip') for (const [j, s] of [[0, 1], [M, 0]]) for (let i = 0; i < N / 2 - 1; i++) {
    const a = j * N + i, b = a + 1, c = j * N + N - 1 - i, d = c - 1, q = s ? [b, a, c, b, c, d] : [a, b, c, b, d, c]; idx.push(...q);
  }
  fixWinding(pos, idx);
  return geom(pos, idx, flat);
}
export function geom(pos, idx, flat) {
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos instanceof Float32Array ? pos : new Float32Array(pos), 3));
  if (idx) g.setIndex(idx);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals(); return g;
}
export function bare(g) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.clearGroups(); return g; }
export function merge(list) {
  let n = 0; list = list.filter(Boolean).map(g => g.index ? g.toNonIndexed() : g); for (const g of list) n += g.attributes.position.count;
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3); let o = 0;
  for (const g of list) { p.set(g.attributes.position.array, o); q.set(g.attributes.normal.array, o); o += g.attributes.position.count * 3; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); return g;
}
export function warp(g, f) {
  const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const p = f(a.getX(i), a.getY(i), a.getZ(i)); a.setXYZ(i, p[0], p[1], p[2]); }
  g.computeVertexNormals(); return g;
}
// Tube along P(t), cross-section sec(angle, t) -> radius, or [across, out] pair
export function tube(P, M, N, sec, { loop = false, up = null } = {}) {
  const V = THREE.Vector3, a = new V, b = new V, T = new V, U = new V, S = new V;
  const rows = []; for (let j = 0; j <= M; j++) {
    const t = j / M, e = 1e-3; a.set(...P(loop ? t - e : Math.max(0, t - e))); b.set(...P(loop ? t + e : Math.min(1, t + e))); T.subVectors(b, a).normalize();
    const c = P(t); U.set(...(up ? up(t, c) : [0, 1, 0])); S.crossVectors(T, U).normalize(); U.crossVectors(S, T).normalize();
    rows.push([c, S.toArray(), U.toArray()]);
  }
  return loft(N, M, (i, j) => { const [c, s, u] = rows[j], t = i / N * TAU, r = sec(t, j / M), x = (r[0] ?? r) * Math.cos(t), y = (r[1] ?? r) * Math.sin(t); return [0, 1, 2].map(k => c[k] + s[k] * x + u[k] * y); }, { caps: loop ? 'loop' : 'fan' });
}
export const superell = (t, n) => { const c = Math.cos(t), s = Math.sin(t); return 1 / Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, 1 / n); };
export const polyR = (t, n, rot = 0) => { const a = TAU / n, x = ((t + rot) % a + a) % a - a / 2; return Math.cos(a / 2) / Math.cos(x); };

/* ---------- signed distance fields ---------- */
export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const P = (f, lo, hi, k, op) => ({ f, lo, hi, k, op });
export const ball = (c, r, k = 0) => P((x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r, c.map(v => v - r), c.map(v => v + r), k);
export const ell = (c, r, k = 0) => { const m = Math.min(...r); return P((x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], q = Math.hypot(a, b, d), w = Math.hypot(a / r[0], b / r[1], d / r[2]); return w < 1e-6 ? -m : q * (q - 1) / w; }, c.map((v, i) => v - r[i]), c.map((v, i) => v + r[i]), k); };
export const cone = (a, b, ra, rb = ra, k = 0) => { const d = b.map((v, i) => v - a[i]), L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9, m = Math.max(ra, rb); return P((x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) / L); return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - ra - (rb - ra) * t; }, a.map((v, i) => Math.min(v, b[i]) - m), a.map((v, i) => Math.max(v, b[i]) + m), k); };
export const box = (c, h, r = 0, k = 0) => P((x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; }, c.map((v, i) => v - h[i]), c.map((v, i) => v + h[i]), k);
export const ringY = (c, R, r, k = 0, sz = 1) => P((x, y, z) => Math.hypot(Math.hypot(x - c[0], (z - c[2]) / sz) - R, y - c[1]) - r, [c[0] - R - r, c[1] - r, c[2] - (R + r) * sz], [c[0] + R + r, c[1] + r, c[2] + (R + r) * sz], k);
export const field = (f, lo, hi, k = 0) => P(f, lo, hi, k);
export const cut = (p, k = 0) => ({ ...p, k, op: 'cut' });
export const within = (p, k = 0) => ({ ...p, k, op: 'and' });
export const chain = (pts, rs, k) => pts.slice(1).map((p, i) => cone(pts[i], p, rs[i], rs[i + 1], k));

export function sdfMesh(prims, h, disp) {
  prims = prims.flat().filter(Boolean); if (!prims.length) return null;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) if (!p.op) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
  const F = (x, y, z) => { let d = 1e9; for (const p of prims) { const e = p.f(x, y, z); d = p.op === 'cut' ? -smin(-d, e, p.k) : p.op === 'and' ? -smin(-d, -e, p.k) : d > 1e8 ? e : smin(d, e, p.k); } return disp ? d + disp(x, y, z) : d; };
  const n = [0, 1, 2].map(i => { lo[i] -= h * 2.5; return Math.ceil((hi[i] + h * 2.5 - lo[i]) / h) + 1; }), [X, Y, Z] = n;
  const v = new Float32Array(X * Y * Z), B = 6, R = B * h * .87 * 1.35 + (disp ? .6 : 0);
  for (let k = 0; k < Z; k += B) for (let j = 0; j < Y; j += B) for (let i = 0; i < X; i += B) {
    const c = F(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h), far = Math.abs(c) > R;
    for (let c2 = k; c2 < Math.min(Z, k + B); c2++) for (let b = j; b < Math.min(Y, j + B); b++) for (let a = i; a < Math.min(X, i + B); a++) v[a + X * (b + Y * c2)] = far ? c : F(lo[0] + a * h, lo[1] + b * h, lo[2] + c2 * h);
  }
  const id = new Int32Array(v.length).fill(-1), pos = [], nor = [], idx = [], S = [1, X, X * Y], e = h * .3;
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const o = i + X * (j + Y * k); let m = 0; const c = []; for (let q = 0; q < 8; q++) { c[q] = v[o + (q & 1) + (q >> 1 & 1) * X + (q >> 2) * S[2]]; if (c[q] < 0) m |= 1 << q; }
    if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, w = 0; for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const t = c[a] / (c[a] - c[b]); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); w++; }
    x = lo[0] + (i + x / w) * h; y = lo[1] + (j + y / w) * h; z = lo[2] + (k + z / w) * h;
    let nx, ny, nz; const grad = () => { nx = F(x + e, y, z) - F(x - e, y, z); ny = F(x, y + e, z) - F(x, y - e, z); nz = F(x, y, z + e) - F(x, y, z - e); const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; return l; };
    const sl = grad() / (2 * e), d = clamp(F(x, y, z) / Math.max(sl, .5), -h * .5, h * .5); x -= nx * d; y -= ny * d; z -= nz * d; grad();
    id[o] = pos.length / 3; pos.push(x, y, z); nor.push(nx, ny, nz);
  }
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const o = i + X * (j + Y * k), s = v[o] < 0;
    for (let a = 0; a < 3; a++) if (s !== (v[o + S[a]] < 0)) { const U = S[(a + 1) % 3], V = S[(a + 2) % 3], q = [id[o], id[o - U], id[o - U - V], id[o - V]]; if (!s) q.reverse(); idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); return g;
}
