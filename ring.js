// Parametric ring. Millimetres. The finger runs along z, the top of the ring is +y, angle t grows clockwise toward +x.
import * as THREE from 'three';
import { TAU, clamp, lerp, sstep, bump, curve, noise, cells, FINISHES, loft, tube, merge, warp, superell, polyR } from './geo.js';
import { ornament } from './ornaments.js';
import { GEMS, gemGeo, crystalGeo, textGeo, customGeo, CRYSTALS } from './dagger.js';

const PI = Math.PI, W2 = a => ((a + PI) % TAU + TAU) % TAU - PI;
export const BANDS = {
  classic: ['Classic band'], octagon: ['Faceted sides'], open: ['Open band'], taper: ['Tapered open'], flat: ['Cushion signet'], oval: ['Oval signet'], shield: ['Shield signet'],
  twisted: ['Twisted square'], rope: ['Rope'], braid: ['Braided'], wave: ['Wave'], chevron: ['Chevron'], split: ['Split shank'], bypass: ['Bypass'], filigree: ['Filigree'], geo: ['Geometric']
};
export const PROFILES = { flat: ['Flat', () => 0], round: ['Rounded', s => .5 * (1 - Math.sqrt(1 - .96 * s * s))], half: ['Half round', s => .88 * (1 - Math.sqrt(1 - .985 * s * s))], knife: ['Knife edge', s => .8 * Math.abs(s)], bevel: ['Bevelled', s => .62 * Math.max(0, (Math.abs(s) - .5) / .5)], concave: ['Concave', s => .5 * (1 - s * s)] };
export const INTERIORS = { comfort: ['Comfort fit'], flat: ['Flat inside'] };
export const FINGERS = { one: ['One finger'], two: ['Two fingers'] };
export const SETTINGS = { bezel: ['Bezel'], prong: ['Four prongs'], six: ['Six prongs'], claw: ['Claws'], halo: ['Halo'], basket: ['Basket'], wire: ['Wire wrapped'], flush: ['Flush'], none: ['No setting'] };
export const WIRES = { none: ['No wire'], twisted: ['Twisted wire'], fine: ['Fine cable'], double: ['Double cable'], braid: ['Three-strand braid'], paired: ['Paired ropes'], spiral: ['Wrapped around'], curl: ['Spiral curls'], scroll: ['Filigree scrolls'], custom: ['Draw your own'] };
export const BORDERS = { none: ['No border'], bead: ['Milgrain beads'], rope: ['Rope edge'], rail: ['Plain rails'], stud: ['Metal studs'] };
const SOLID = b => !/^(twisted|rope|braid|filigree)$/.test(b);
const tile = (x, n) => { const f = Math.floor(x); return [x - f, f]; };
// patterned finishes tile exactly around the band: U counts cells around it, V across it
const PATTERNS = {
  studs: ['Classic pyramids', 1.9, (u, v) => { const a = Math.abs(tile(u)[0] - .5), b = Math.abs(tile(v)[0] - .5); return Math.max(a, b) * 1.5; }],
  scales: ['Scales', 1.9, (u, v) => { const r = Math.floor(v * 1.5), x = tile(u + (r & 1) * .5)[0] - .5, y = v * 1.5 - r, d = Math.hypot(x * 1.15, y - 1); return d > .62 && y < .96 ? .75 : .45 * (1 - y); }],
  star: ['Sunburst', 3.2, (u, v) => { const x = Math.abs(tile(u)[0] - .5) * 2, y = Math.abs(tile(v + .5)[0] - .5) * 2, e = Math.abs(x + y - 1), a = Math.atan2(y, x); return (e < .09 ? .9 : 0) + (x + y < .9 && Math.sin(a * 12) > .35 ? .55 : 0); }],
  plates: ['Geometric plates', 2.3, (u, v) => { const r = Math.floor(v), x = tile(u + (r & 1) * .5)[0], y = tile(v)[0]; return 1 - sstep(.04, .2, Math.min(x, 1 - x, y, 1 - y, Math.abs(x - y) * .7)); }],
  ripple: ['Ripples', 2.6, (u, v) => .5 + .5 * Math.sin(u * TAU + Math.sin(v * 3.4) * 1.6)],
  weave: ['Basket weave', 2, (u, v) => { const [x, a] = tile(u * 2), [y, b] = tile(v * 2); return (a + b) & 1 ? (2 * x - 1) ** 2 * .9 : (2 * y - 1) ** 2 * .9; }]
};
export const RING_FINISH = { none: FINISHES.none, ...Object.fromEntries(Object.entries(PATTERNS).map(([k, v]) => [k, [v[0]]])), ...Object.fromEntries(Object.entries(FINISHES).filter(([k]) => k !== 'none')), plaster: ['Plaster'] };
export const WHERE = { all: 'All over', top: 'Top half', centre: 'Centre stripe', edges: 'Edges only' };
function finisher(k, amt, where, circ) {
  if (!k || k === 'none' || !amt) return null; const P = PATTERNS[k], a = amt / 100, n = P && Math.max(4, 2 * Math.round(circ / P[1] / 2));
  const mask = (t, s) => where === 'top' ? sstep(-.05, .25, Math.cos(t)) : where === 'centre' ? 1 - sstep(.45, .6, Math.abs(s)) : where === 'edges' ? sstep(.45, .6, Math.abs(s)) : 1;
  return (t, s, x, y, z) => { const m = mask(t, s); if (!m) return 0; return m * a * (P ? .75 * clamp(P[2](t / TAU * n, z / P[1]), 0, 1.1) : k === 'plaster' ? .8 * noise(x * 1.3, y * 1.3, z * 1.3) ** 1.5 : FINISHES[k][1](x * 2.3, y * 2.3, z * 2.3) * .8); };
}
export function ringModel(p, two) {
  const Ri = (two ? p.circ2 : p.circ) / TAU, sh = p.band, T = p.bandT, W = p.bandW, prof = PROFILES[p.profile][1], gapA = /^(open|taper)$/.test(sh) ? p.gap / Ri : 0, g0 = p.gapPos * PI / 180, sig = /^(flat|oval|shield)$/.test(sh);
  const range = sh === 'bypass' ? [-.42, TAU + .42] : gapA ? [g0 + gapA / 2, g0 + TAU - gapA / 2] : null, a = p.faceL / 2, fb = p.faceW / 2, H = Ri + T * p.topT / 100 + p.faceH, ta = Math.atan(a / H);
  const tau = t => (1 + Math.cos(t)) / 2, ends = t => { const u = (t - range[0]) / (range[1] - range[0]); return Math.min(u, 1 - u) * 2; };
  const base = t => { let w = W * lerp(1, p.topW / 100, tau(t) ** 1.5) * (1 + p.lean / 100 * Math.sin(t)), h = T * lerp(1, p.topT / 100, tau(t) ** 1.5); if (sh === 'taper') { const k = .3 + .7 * sstep(0, .75, ends(t)); w *= k; h *= lerp(.55, 1, k); } if (sh === 'bypass') w *= .62 * (.35 + .65 * sstep(0, .22, ends(t))); if (sh === 'split') w *= lerp(1, .42, sstep(.55, .72, tau(t))); return [Math.max(.6, w), Math.max(.5, h)]; };
  const face = x => { const u = Math.abs(x) / a; if (u >= 1) return 0; if (sh === 'oval') return fb * Math.sqrt(1 - u * u); if (sh === 'shield') return fb * (1 - .5 * u ** 2.2); return fb * Math.pow(1 - u ** 7, 1 / 3.2); };
  const zc = (t, side = 0) => sh === 'wave' ? p.amp * Math.sin(t * p.waves) : sh === 'chevron' ? p.amp * 1.7 * Math.max(0, 1 - Math.abs(W2(t)) / .62) ** 1.15 : sh === 'bypass' ? W * .52 * (2 * sstep(.12, .88, (t - range[0]) / (range[1] - range[0])) - 1) : sh === 'split' ? side * (W * .2 + p.amp * 1.3 * sstep(.58, 1, tau(t))) : 0;
  const sect = t => { const [w, h] = base(t); let wo = w / 2, top = Ri + h, flat = 0; if (sh === 'octagon' || sh === 'geo') top *= sh === 'octagon' ? polyR(t, p.sides, PI / p.sides) / Math.cos(PI / p.sides) : 1; if (sig) { const q = Math.abs(W2(t)); if (q < 1.4) { const x = H * Math.tan(q); wo = Math.max(wo, face(x)); } const k = 1 - sstep(ta * .96, ta + .75, q); top = Math.max(top, lerp(top, H / Math.cos(Math.min(q, ta)), k)); flat = 1 - sstep(ta, ta + .5, q); } return { w: wo, wi: lerp(w / 2, wo, .3), top, h, flat }; };
  const outer = (t, s, C = sect(t)) => { if (!SOLID(sh)) return C.top; let r = Ri + (C.top - Ri) * (1 - prof(clamp(s, -1, 1)) * (1 - C.flat)); const er = Math.max(.04, p.edge / 100 * .5 * Math.min(C.w, C.h)), d = (Math.abs(s) - 1) * C.w + er; if (d > 0) r -= er - Math.sqrt(Math.max(0, er * er - d * d)); return Math.max(r, Ri + .25); };
  const inner = (t, s, C) => Ri + (p.inside === 'comfort' ? .34 * C.h * Math.abs(s) ** 3.2 : .06 * Math.abs(s) ** 20);
  return { Ri, Ro: Ri + T, W, T, sh, range, sect, outer, inner, zc, sig, H, a, ta, sides: sh === 'split' ? [-1, 1] : [0] };
}
export function pairOffset(p) { const A = p.circ / TAU, B = p.circ2 / TAU; return [A + B + p.bandT * 2 + p.bridgeGap, A - B]; }
const off = (g, p, two) => two ? g.translate(...pairOffset(p), 0) : g;
const P3 = (r, t, z) => [r * Math.sin(t), r * Math.cos(t), z];

function bandGeos(p, M, q, cuts = []) {
  const sh = M.sh, circ = TAU * M.Ro;
  if (sh === 'twisted') return [tube(t => P3(M.Ri + M.T * .52, t * TAU, 0), q ? 360 : 140, q ? 24 : 16, (a, t) => { const r = superell(a + t * p.twists * PI / 2, 7); return [M.T * .5 * r, M.T * .5 * r]; }, { loop: true, up: () => [0, 0, 1] })];
  const str = (n, f, r) => Array.from({ length: n }, (_, i) => tube(t => f(t * TAU, i), q ? 420 : 170, q ? 14 : 8, () => r, { loop: true, up: t => P3(1, t * TAU, 0) }));
  if (sh === 'rope') { const r = M.T * .29; return str(3, (t, i) => { const a = t * p.twists + i * TAU / 3; return P3(M.Ri + M.T * .5 + r * .74 * Math.cos(a), t, r * .74 * Math.sin(a) * M.W / M.T * .8); }, r); }
  if (sh === 'braid') { const r = M.T * .27, n = Math.max(2, Math.round(p.twists / 2)); return str(3, (t, i) => { const a = t * n + i * TAU / 3; return P3(M.Ri + M.T * .5 + r * .8 * Math.cos(2 * a), t, (M.W / 2 - r) * Math.sin(a)); }, r); }
  if (sh === 'filigree') { const rr = M.T * .3, R = M.Ri + M.T * .5, z = M.W / 2 - rr, rails = [-1, 1].map(d => tube(t => P3(R, t * TAU, d * z), q ? 200 : 90, 12, () => [rr, M.T * .5], { loop: true, up: t => P3(1, t * TAU, 0) })); return [...rails, ...scrolls(Math.max(4, Math.round(circ / (M.W * 1.05) / 2) * 2), z * 1.02, (t, y) => P3(R, t, y), M.T * .2, q, R)]; }
  const fo = finisher(p.outFin, p.outAmt, p.outWhere, circ), fi = finisher(p.inFin, p.inAmt, 'all', circ), dt = fo || fi, NO = q ? (dt ? 34 : 24) : 14, NI = q ? (fi ? 30 : 12) : 8, Mn = q > 1 ? (dt ? 620 : 420) : q ? (dt ? 440 : 288) : 132;
  const fine = [.16, .062, .045][q], co = cuts.filter(c => !c.ins), ci = cuts.filter(c => c.ins), range = M.range || [-PI, PI], wrap = cuts.flatMap(c => [-TAU, 0, TAU].map(o => [c.span[0] + o, c.span[1] + o])).filter(v => v[1] > range[0] && v[0] < range[1]);
  const T = refine(Array.from({ length: Mn + 1 }, (_, j) => lerp(range[0], range[1], j / Mn)), wrap, fine / M.Ro), sl = (n, c, k) => { const B = Array.from({ length: n }, (_, i) => -Math.cos(i / (n - 1) * PI) * .35 + (i / (n - 1) * 2 - 1) * .65), W0 = c.length ? Math.max(...wrap.map(v => M.sect((v[0] + v[1]) / 2)[k])) : 1; return refine(B, c.map(v => [Math.max(-.97, v.z[0] / W0), Math.min(.97, v.z[1] / W0)]), fine / W0); }, SO = sl(NO, co, 'w'), SI = sl(NI, ci, 'wi').reverse(), nO = SO.length, n = T.length - 1;
  return M.sides.map(side => { const rows = T.map(t => { const u = (t - range[0]) / (range[1] - range[0]); return [t, M.sect(t), M.zc(t, side), M.range ? sstep(0, .012, Math.min(u, 1 - u)) : 1]; });
    return loft(nO + SI.length, n, (i, j) => { const [t, C, z0, e] = rows[j];
      if (i < nO) { const s = SO[i]; let r = M.outer(t, s, C), m = 0, d = 0; const Z = s * C.w, z = z0 + Z; for (const c of co) { const k = c.f(t, Z); if (k > m) { m = k; d = c.d; } } if (M.sh === 'geo') { const k = tile(t / TAU * p.sides * 2), v = Math.max(Math.abs(k[0] - .5) * 2, Math.abs(s)); r -= (C.top - M.Ri) * .42 * v * v; } if (fo) r = Math.max(M.Ri + .35, r - fo(t, s, ...P3(r, t, z)) * (1 - sstep(.9, 1, Math.abs(s)) * .5) * (1 - m)); r -= m * d; const mid = (r + M.Ri + C.h / 2) / 2; return P3(lerp(lerp(r, mid, .18), r, e), t, z); }
      const s = SI[i - nO], Z = s * C.wi, z = z0 + Z; let r = M.inner(t, s, C), m = 0, d = 0; for (const c of ci) { const k = c.f(t, Z); if (k > m) { m = k; d = c.d; } } if (fi) r += Math.min(fi(t, s, ...P3(r, t, z)) * .6, C.h * .4) * (1 - m); return P3(r + m * d, t, z); }, { caps: M.range ? 'fan' : 'loop' }); });
}
function scrolls(n, z, on, r, q, Ro) { // a wave that touches both rails, with a curl rooted on the rail in every hollow
  const out = [], w = TAU / n, T = (f, seg, loop, m = 1) => out.push(tube(f, seg, 8, () => r * m, { loop, up: t => { const P = f(t), l = Math.hypot(P[0], P[1]); return [P[0] / l, P[1] / l, 0]; } }));
  T(t => on(t * TAU, z * Math.cos(t * TAU * n / 2)), n * (q ? 26 : 12), true);
  for (let i = 0; i < n; i++) { const c = i * w, d = i & 1 ? 1 : -1, R = Math.min(z * .72, w * Ro * .4), y = d * (z - R), h = i & 2 ? 1 : -1, f = t => { const a = t * 1.6 * TAU, k = R * (1 - t * .84); return on(c + h * Math.sin(a) * k / Ro, y + d * Math.cos(a) * k); }; T(f, q ? 54 : 26, false, .88); out.push(ballGeo(f(1), r * 1.6)); }
  return out; }
const ballGeo = (c, r) => loft(9, 6, (i, j) => { const a = i / 9 * TAU, b = j / 6 * PI, s = Math.max(.02, Math.sin(b)); return [c[0] + r * s * Math.cos(a), c[1] + r * Math.cos(b), c[2] + r * s * Math.sin(a)]; });
// h above the outside surface at angle t, offset z from the band's centre line
const onBand = (M, side = 0) => (t, z, h) => { const C = M.sect(t), s = clamp(z / C.w, -1, 1); return P3(M.outer(t, s, C) + h, t, M.zc(t, side) + z); };
function wireGeos(p, M, q) {
  const k = p.wire, A = [], B = [], r = p.wireT / 2, on = onBand(M, M.sides[0]), R = M.range, full = !R, n = p.wireN, seg = q ? 420 : 170, c0 = p.wirePos / 100 * M.W / 2, ring = (f, rr = r, L = B, sg = seg) => L.push(tube(u => { const t = full ? u * TAU : lerp(R[0] + .03, R[1] - .03, u); return on(...f(t, u)); }, sg, q ? 10 : 7, () => rr, { loop: full, up: u => { const t = full ? u * TAU : lerp(R[0], R[1], u); return P3(1, t, 0); } }));
  const twist = (z, rr, tw, dir = 1, LA = A, LB = B) => [0, 1].forEach(i => ring((t) => { const a = dir * t * tw + i * PI; return [t, z + rr * .95 * Math.sin(a), rr * .55 + rr * .8 * Math.cos(a)]; }, rr, i ? LB : LA)), gap = p.wireGap * .5;
  if (k === 'twisted') twist(c0, r * .8, n); if (k === 'fine') twist(c0, r * .5, n * 2); if (k === 'double') { twist(c0 - gap - r, r * .5, n * 2); twist(c0 + gap + r, r * .5, n * 2); } if (k === 'paired') { twist(c0 - gap * .5 - r * 1.1, r * .7, n, 1); twist(c0 + gap * .5 + r * 1.1, r * .7, n, -1); }
  if (k === 'braid') [0, 1, 2].forEach(i => ring(t => { const a = t * Math.round(n / 2) + i * TAU / 3; return [t, c0 + (r * 2 + gap) * Math.sin(a), r * .7 + r * .8 * Math.cos(2 * a)]; }, r, i === 1 ? A : B));
  if (k === 'spiral') { const a0 = full ? 0 : R[0] + .05, a1 = full ? TAU : R[1] - .05, sp = clamp(p.wireGap / 3 + .25, .1, 1); [0, 1].forEach(j => { const f = u => { const t = lerp(a0, a1, (full ? u * 1 : u)) , ph = u * n * TAU + j * .35 * TAU * sp, C = M.sect(t), x = superell(ph, 5), s = Math.sin(ph) * x, c = Math.cos(ph) * x, z = s * (C.w + r * .7), top = M.outer(t, clamp(s, -1, 1), C) + r * .55, bot = M.Ri + r * .15; return P3(lerp(bot, top, (c + 1) / 2), t, M.zc(t, M.sides[0]) + z); }; (j ? A : B).push(tube(f, Math.round(n * (q ? 30 : 16)), 7, () => r, { loop: full, up: u => P3(1, lerp(a0, a1, u), 0) })); }); }
  if (k === 'curl') { const m = Math.max(2, n >> 1), pt = R ? [R[0] + .1, R[1] - .1] : [0, TAU]; for (let i = 0; i < m; i++) { const c = lerp(pt[0], pt[1], (i + .5) / m), w = (pt[1] - pt[0]) / m * M.Ro, rad = Math.min(M.W * .42, w * .46), f = u => { const a = u * TAU * 2.3, k2 = rad * (1 - u * .86); return on(c + Math.cos(a) * k2 / M.Ro, c0 + Math.sin(a) * k2, r * .5); }; (i & 1 ? A : B).push(tube(f, q ? 70 : 34, 8, () => r * .75, { up: u => { const P = f(u), l = Math.hypot(P[0], P[1]); return [P[0] / l, P[1] / l, 0]; } })); A.push(ballGeo(on(c, c0, r * .5), r * 1.1)); } ring(t => [t, c0 + (M.W * .5 - r) * .0 - M.W * .44, r * .4], r * .6, B); ring(t => [t, c0 + M.W * .44, r * .4], r * .6, B); }
  if (k === 'scroll') { const m = Math.max(4, Math.round(n / 2) * 2); B.push(...scrolls(m, M.W * .36, (t, z) => on(t, c0 + z, r * .45), r * .62, q, M.Ro)); ring(t => [t, c0 - M.W * .4, r * .4], r * .6, A); ring(t => [t, c0 + M.W * .4, r * .4], r * .6, A); }
  if (k === 'custom') { const P = p.wirePath, m = Math.max(1, p.wireRep), L = []; for (let i = 0; i < m; i++) for (const [u, v] of P) L.push([(i + u) / m * TAU, v * M.W * .46]); if (L.length > 2) { const N = L.length, cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3), at = (i, j) => { const w = Math.floor(i / N), e = L[i - w * N]; return j ? e[1] : e[0] + w * TAU; }; ring((t, u) => { const x = u * N, i = Math.floor(x), f = x - i, g = j => cr(at(i - 1, j), at(i, j), at(i + 1, j), at(i + 2, j), f); let a = g(0); if (!full) a = clamp(lerp(R[0], R[1], ((a % TAU) + TAU) % TAU / TAU), R[0] + .03, R[1] - .03); return [a, c0 + g(1), r * .5]; }, r, B, Math.min(1400, N * (q ? 9 : 4))); } }
  return [A, B];
}
function borderGeos(p, M, q) {
  const k = p.border; if (k === 'none') return []; const r = p.borderT / 2, out = [], R = M.range;
  for (const side of M.sides) { const on = onBand(M, side); for (const d of [-1, 1]) { const zAt = t => d * Math.max(.1, M.sect(t).w - r * (k === 'stud' ? 1.5 : 1.05)), t0 = R ? R[0] + r / M.Ro * 1.5 : 0, t1 = R ? R[1] - r / M.Ro * 1.5 : TAU;
    if (k === 'bead' || k === 'stud') { const n = Math.round((t1 - t0) * M.Ro / (r * (k === 'bead' ? 2.25 : 5))); for (let i = 0; i < n; i++) { const t = lerp(t0, t1, i / (R ? n - 1 : n)); out.push(ballGeo(on(t, zAt(t), 0), r * (k === 'stud' ? 1.25 : 1))); } }
    else out.push(...(k === 'rope' ? [0, 1] : [0]).map(i => tube(u => { const t = lerp(t0, t1, u), a = t * 46 + i * PI; return on(t, zAt(t) + (k === 'rope' ? r * .45 * Math.sin(a) : 0), k === 'rope' ? r * .45 * Math.cos(a) : 0); }, q ? (k === 'rope' ? 620 : 260) : (k === 'rope' ? 300 : 120), q ? 8 : 6, () => k === 'rope' ? r * .62 : r, { loop: !R, up: u => P3(1, lerp(t0, t1, u), 0) }))); } }
  return out;
}
function bridgeGeo(p, q) {
  const [X] = pairOffset(p), y0 = p.circ / TAU + p.bandT * .58, ext = p.bridgeExt, N = 28, J = q ? 60 : 28, hw = p.bridgeW / 2, hh = p.bridgeT / 2, M = bridgeTop(p);
  return loft(N, J, (i, j) => { const t = i / N * TAU, v = j / J, x = lerp(-ext, X + ext, v), e = Math.sqrt(Math.max(.02, 1 - Math.max(0, Math.abs(2 * v - 1) - .86) ** 2 / .0196)), r = superell(t, 5); return [x, M(x) - hh + hh * r * Math.sin(t) * (.5 + .5 * e), hw * r * Math.cos(t) * e]; });
}
const bridgeTop = p => { const [X] = pairOffset(p), y = p.circ / TAU + p.bandT * .45 + p.bridgeT; return x => y + p.bridgeArch * Math.sin(PI * clamp(x / X)); };

/* ---- placed items ---- */
export const ringPlaces = p => ['band', 'inside', ...(p.fingers === 'two' ? ['band2', 'bridge'] : [])];
function placer(p, it, M) { // on(x, y, z): x along the finger-wrap, y toward the far edge, z away from the surface
  if (it.part === 'bridge') { const [X] = pairOffset(p), f = bridgeTop(p); return (x, y, z) => { const q = it.a * X + x; return [q, f(q) + z, it.b * p.bridgeW / 2 - y]; }; }
  const two = it.part === 'band2', o = two ? pairOffset(p) : [0, 0], side = M.sides[0];
  if (it.part === 'inside') return (x, y, z) => { const t = it.a - x / M.Ri, C = M.sect(t), Z = it.b * C.wi - y; return P3(M.inner(t, clamp(Z / C.wi, -1, 1), C) - z, t, M.zc(t, side) + Z); };
  return (x, y, z) => { let t = it.a + x / M.Ro; const a0 = W2(it.a); if (M.sig && Math.abs(a0) < M.ta) { const X = M.H * Math.tan(a0) + x; if (Math.abs(X) < M.a * 1.05) { const Z = it.b * M.sect(it.a).w - y; return [X + o[0], M.H + z + o[1], Z]; } t = Math.atan2(X, M.H); } const s2 = M.sides.length > 1 ? 0 : 1, C = M.sect(t), Z = it.b * M.sect(it.a).w - y, P = P3((s2 ? M.outer(t, clamp(Z / C.w, -1, 1) * (it.type === 'orn' && it.kind !== 'custom' ? .72 : 1), C) : C.top) + z, t, M.zc(t, M.sides.length > 1 ? 0 : side) + Z); return [P[0] + o[0], P[1] + o[1], P[2]]; };
}
function setting(kind, o, R, H, it, gem) { // local metalwork around a stone whose girdle sits at z=0; returns [metal, accents]
  const m = [], g = [], pt = (a, k, z) => { let best = o[0], bd = 9; for (const q of o) { const d = Math.abs(W2(Math.atan2(q[1], q[0]) - a)); if (d < bd) { bd = d; best = q; } } return [best[0] * R * k, best[1] * R * k, z]; }, w = Math.max(.3, it.bezel), low = -it.lift - 1, poly = (k, z, r, e = 0) => tube(t => { const x = ((t % 1) + 1) % 1 * o.length, i = Math.floor(x) % o.length, f = x - Math.floor(x), a = o[i], b = o[(i + 1) % o.length], l = Math.hypot(a[0], a[1]) || 1; const X = lerp(a[0], b[0], f), Y = lerp(a[1], b[1], f), n = Math.hypot(X, Y) || 1; return [X * R * k + X / n * e, Y * R * k + Y / n * e, z]; }, Math.max(48, o.length * 4), 8, () => r, { loop: true, up: () => [0, 0, 1] });
  const post = (k = .5) => loft(20, 3, (i, j) => { const a = i / 20 * TAU, r = R * k * [1.15, 1, .95, 1.1][j], q = pt(a, 1, 0), l = Math.hypot(q[0], q[1]) / R; return [Math.cos(a) * r * l, Math.sin(a) * r * l, lerp(low, -H * .5, j / 3)]; });
  const prongs = (n, off2, claw) => { for (let i = 0; i < n; i++) { const a = off2 + i / n * TAU, A = pt(a, .5, low), B = pt(a, 1.02, -H * .1), C = pt(a, 1.03, H * .45), D = pt(a, claw ? .6 : .8, H * (claw ? 1 : .82)); const P = [A, B, C, D], c = [0, 1, 2].map(k => curve(P.map((v, j) => [j / 3, v[k]]), 1)); m.push(tube(t => c.map(f => f(t)), 22, 8, (_, t) => w * .62 * (claw ? 1.15 - .9 * t ** 2 : 1 - .15 * t))); if (!claw) m.push(ballGeo(D, w * .68)); } };
  if (kind === 'bezel' || kind === 'halo') { m.push(gemGeo(it.kind, it.size, H, Math.max(.25, w * .8)).b); m.push(post(.8)); }
  if (kind === 'prong') { prongs(4, PI / 4); m.push(poly(.72, -H * .45, w * .45)); } if (kind === 'six') { prongs(6, PI / 6); m.push(poly(.72, -H * .45, w * .45)); } if (kind === 'claw') { prongs(5, PI / 2, 1); m.push(post(.5)); }
  if (kind === 'basket') { prongs(4, PI / 4); m.push(poly(.94, -H * .2, w * .42), poly(.62, Math.max(low * .6, -H * 1.1), w * .42)); }
  if (kind === 'halo') { const s = Math.max(.9, R * .34), E = o.map((q, i) => { const l = Math.hypot(...q) || 1; return [q[0] * R + q[0] / l * s * .75, q[1] * R + q[1] / l * s * .75]; }), D = E.map((q, i) => Math.hypot(q[0] - E[(i + 1) % E.length][0], q[1] - E[(i + 1) % E.length][1])), L = D.reduce((a, b) => a + b), n = Math.max(6, Math.round(L / s / 1.02)); m.push(poly(1, -.15, s * .62, s * .75)); for (let i = 0; i < n; i++) { let d = (i + .5) / n * L, c = 0; while (d > D[c]) d -= D[c++]; const A = E[c], B = E[(c + 1) % E.length], k = gemGeo('round', s * .98, s * .34, 0).g; k.translate(lerp(A[0], B[0], d / D[c]), lerp(A[1], B[1], d / D[c]), s * .45); g.push(k); } }
  if (kind === 'wire') { for (let i = 0; i < 3; i++) m.push(poly(1, -H * .25 + i * w * .8, w * .5, w * (.5 + .22 * (i & 1)))); for (const d of [-1, 1]) { const x0 = pt(d > 0 ? 0 : PI, 1, 0)[0] + d * w; m.push(tube(t => [x0 + d * t * w * 4.2, Math.cos(t * TAU * 4) * w * 1.15, Math.sin(t * TAU * 4) * w * 1.15 - it.lift * .6], 100, 7, () => w * .46, { up: () => [1, 0, 0] }), tube(t => [x0 + d * (t * w * 5.4 - w), Math.sin(t * PI) * w * .3, lerp(-H * .2, low + .6, t)], 12, 8, () => w * .6)); } const s = pt(.9, 1, 0); m.push(tube(t => { const a = .5 + t * TAU * 1.05, q = pt(.5, 1, 0), l = Math.hypot(q[0], q[1]) + w * (1.3 + t * .9); return [Math.cos(a) * l * .0 + Math.cos(a) * l, Math.sin(a) * l * 1, H * .05]; }, 60, 7, () => w * .38, { up: () => [0, 0, 1] })); }
  if (kind === 'none' || kind === 'flush') { if (it.lift > .3) m.push(post(.6)); }
  return [m, g];
}
export function copies(it) { const out = [], n = Math.max(1, it.repeat || 1), arc = (it.arc ?? 360) * PI / 180; for (let i = 0; i < n; i++) { const d = it.part === 'bridge' ? (n > 1 ? (i / (n - 1) - .5) * arc / TAU : 0) : arc > TAU - .01 ? i / n * TAU : n > 1 ? (i / (n - 1) - .5) * arc : 0; out.push({ ...it, a: it.a + d }); if (it.mirror) out.push({ ...it, a: it.part === 'bridge' ? 1 - it.a - d : -(it.a + d) || PI, flip: 1 }); } return out; }
const cutIn = (p, i) => i.mode === 'engraved' && (i.type === 'text' || i.type === 'orn' && i.kind === 'custom') && (i.part === 'band' || i.part === 'inside' || i.part === 'band2') && SOLID(p.band) && p.band !== 'split';
const flat2d = (i, fonts) => { if (i.type === 'text') return textGeo(i, fonts, 4); const g = customGeo(i.polys, i.size); if (g && i.rot) g.rotateZ(i.rot * PI / 180); return g; };
// Engraving: rasterise the artwork, then sink a fine patch of the band's own surface wherever it is filled
function stamp(p, M, it, fonts, q) {
  const g = flat2d({ ...it, rot: it.flip ? -it.rot : it.rot }, fonts); if (!g) return null; g.computeBoundingBox(); const b = g.boundingBox, W = b.max.x - b.min.x, H = b.max.y - b.min.y, k = Math.min(q > 1 ? 44 : 32, 2600 / W, 1400 / H), w = Math.ceil(W * k) + 6, h = Math.ceil(H * k) + 6, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), a = g.attributes.position;
  x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = .5; x.beginPath(); for (let n = 0; n < a.count; n += 3) { if (a.getZ(n) < .5 || a.getZ(n + 1) < .5 || a.getZ(n + 2) < .5) continue; const P = [0, 1, 2].map(e => [(a.getX(n + e) - b.min.x) * k + 3, (b.max.y - a.getY(n + e)) * k + 3]), cw = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]) < 0; (cw ? P : [P[0], P[2], P[1]]).forEach((v, e) => x[e ? 'lineTo' : 'moveTo'](...v)); x.closePath(); } x.fill(); x.stroke();
  const D = x.getImageData(0, 0, w, h).data, at = (u, v) => D[(v * w + u) * 4 + 3] / 255, ins = it.part === 'inside', C0 = M.sect(it.a), yc = it.b * (ins ? C0.wi : C0.w), d = depth(p, it), a0 = W2(it.a), face = !ins && M.sig && Math.abs(a0) < M.ta, X0 = M.H * Math.tan(a0), R = ins ? M.Ri : M.Ro;
  const span = face ? [Math.atan2(X0 + b.min.x, M.H), Math.atan2(X0 + b.max.x, M.H)] : ins ? [a0 - b.max.x / R, a0 - b.min.x / R] : [a0 + b.min.x / R, a0 + b.max.x / R];
  return { ins, d, span: [span[0] - .15 / R, span[1] + .15 / R], z: [yc - b.max.y - .12, yc - b.min.y + .12], f: (t, Z) => { const lx = face ? M.H * Math.tan(W2(t)) - X0 : ins ? -W2(t - it.a) * R : W2(t - it.a) * R, ly = yc - Z, u = (lx - b.min.x) * k + 2.5, v = (b.max.y - ly) * k + 2.5; if (face && Math.abs(W2(t)) > 1.4 || u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return 0; const i = u | 0, j = v | 0, e = u - i, o = v - j; return sstep(.3, .7, lerp(lerp(at(i, j), at(i + 1, j), e), lerp(at(i, j + 1), at(i + 1, j + 1), e), o)); } };
}
const refine = (list, spans, step) => { // add samples inside spans
  spans = spans.filter(v => v[1] > v[0]); if (!spans.length) return list; const lo = list[0], hi = list[list.length - 1], out = list.filter(v => !spans.some(q => v > q[0] && v < q[1])); const S = spans.map(v => [Math.max(lo, v[0]), Math.min(hi, v[1])]).filter(v => v[1] > v[0]).sort((a, b) => a[0] - b[0]), m = []; for (const v of S) { const l = m[m.length - 1]; if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]); else m.push([...v]); }
  for (const [a, b] of m) { const n = Math.ceil((b - a) / step); for (let i = 0; i <= n; i++) out.push(lerp(a, b, i / n)); } out.sort((a, b) => a - b); return out.filter((v, i) => !i || v - out[i - 1] > step * .05); };
const depth = (p, i) => Math.min(i.height, p.bandT * .6);
function itemGeos(p, base, fonts, q, M) {
  const out = []; for (const it of copies(base)) { const on = placer(p, it, M), rot = it.rot * PI / 180 * (it.flip ? -1 : 1), c = Math.cos(rot), n = Math.sin(rot), V = a => new THREE.Vector3(...a);
    const rigid = g => { const O = V(on(0, 0, 0)), e = .25, X = V(on(e, 0, 0)).sub(V(on(-e, 0, 0))).normalize(), Zd = it.part === 'inside' ? V(on(0, 0, 1)).sub(O).normalize() : null; let Z = Zd || V(on(0, 0, 1)).sub(O).normalize(); const Y = new THREE.Vector3().crossVectors(Z, X).normalize(); X.crossVectors(Y, Z); g.rotateZ(rot); return g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(O)); };
    if (it.type === 'gem') { const lift = it.setting === 'flush' ? -it.height * .25 : it.lift, { g } = gemGeo(it.kind, it.size, it.height, 0); g.translate(0, 0, lift); out.push({ geo: rigid(g) }); const [m, acc] = setting(it.setting, GEMS[it.kind][1], it.size / 2, it.height, it); if (m.filter(Boolean).length) { const s = merge(m); s.translate(0, 0, lift); out.push({ geo: rigid(s), sub: 'bezel' }); } if (acc.length) { const s = merge(acc); s.translate(0, 0, lift); out.push({ geo: rigid(s), sub: 'accent' }); } }
    if (it.type === 'crystal') { const g = crystalGeo(it.kind, it.size, it.spread, it.seed); g.rotateX(it.stand ? PI / 2 : 0); g.translate(0, it.stand ? 0 : -it.size * .2, it.stand ? -.3 : it.height); out.push({ geo: rigid(g) }); }
    if (it.type === 'orn' && it.kind !== 'custom') { const k = it.size / 100, hk = it.height / 15, g = ornament(it.kind); warp(g, (x, y, z) => { if (it.flip) x = -x; return on((x * c - y * n) * k, (x * n + y * c) * k, z > 0 ? z * hk : z * Math.min(.05, k)); }); if (it.flip) flipW(g); out.push({ geo: g }); }
    if ((it.type === 'text' || it.kind === 'custom') && !cutIn(p, it)) { const t = flat2d({ ...it, rot: it.flip ? -it.rot : it.rot }, fonts); if (t) out.push({ geo: warp(t, (x, y, z) => on(x, y, z > .5 ? it.height : -.5)) }); } }
  return out;
}
function flipW(g) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } g.computeVertexNormals(); }
export const RING_PARTS = { band: 'Band', bridge: 'Bridge', wireA: 'Wire, first strand', wireB: 'Wire, second strand', border: 'Borders' };
const cache = new Map(), memo = (k, f) => { if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; } const v = f(); cache.set(k, v); if (cache.size > 70) cache.delete(cache.keys().next().value); return v; };
export function buildRing(p, fonts, q = 1) {
  const out = [], add = (slot, geo, x = {}) => geo && out.push({ slot, part: 'band', geo, ...x }), F = Object.keys(fonts).length, rest = JSON.stringify(Object.entries(p).filter(([k]) => !/^(name|card|mats|items|wire|border|bridge|inFin|inAmt|outFin|outAmt|outWhere)/.test(k))), fin = JSON.stringify([p.outFin, p.outAmt, p.outWhere, p.inFin, p.inAmt]), br = JSON.stringify([p.bridgeW, p.bridgeT, p.bridgeArch, p.bridgeGap, p.bridgeExt]), two = p.fingers === 'two', items = (p.items || []).filter(i => ringPlaces(p).includes(i.part));
  for (const s of two ? [0, 1] : [0]) { const M = ringModel(p, s), cut = items.filter(i => cutIn(p, i) && (i.part === 'band2') === !!s), ck = JSON.stringify(cut.map(({ mat, ...i }) => i));
    const R = memo('b' + q + s + F + rest + fin + ck + br, () => { const inks = {}, cuts = []; for (const i of cut) for (const c of copies(i)) { const it = { ...c, part: c.part === 'band2' ? 'band' : c.part }, t = flat2d({ ...it, rot: it.flip ? -it.rot : it.rot }, fonts), k = stamp(p, M, it, fonts, q); if (!t || !k) continue; cuts.push(k); const on = placer(p, it, M), d = depth(p, it); (inks[i.id] ||= []).push(off(warp(t, (x, y, z) => on(x, y, z > .5 ? -d + .05 : -d - .1)), p, s)); } return { g: off(merge(bandGeos(p, M, q, cuts)), p, s), inks }; });
    add('band', R.g, { part: s ? 'band2' : 'band' }); for (const i of cut) for (const g of R.inks[i.id] || []) add('item:' + i.id, g, { item: i.id, decor: true });
    if (p.wire !== 'none') { const [A, B] = memo('w' + q + s + rest + br + JSON.stringify([p.wire, p.wireT, p.wireN, p.wireRep, p.wireGap, p.wirePos, p.wirePath]), () => wireGeos(p, M, q).map(l => l.length ? off(merge(l), p, s) : null)); add('wireA', A); add('wireB', B); }
    if (p.border !== 'none' && SOLID(p.band)) add('border', memo('e' + q + s + rest + br + p.border + p.borderT, () => off(merge(borderGeos(p, M, q)), p, s))); }
  if (two) add('bridge', memo('br' + q + br + p.circ + p.circ2 + p.bandT, () => bridgeGeo(p, q)), { part: 'bridge' });
  for (const i of items) if (!cutIn(p, i)) { const { mat, bezelMat, accentMat, ...I } = i; for (const r of memo('i' + q + F + rest + br + JSON.stringify(I), () => itemGeos(p, i, fonts, q, ringModel(p, i.part === 'band2')))) add(r.sub ? r.sub + ':' + i.id : 'item:' + i.id, r.geo, { part: i.part, item: i.id }); }
  return out;
}
export function locateRing(p, part, pt) {
  if (part === 'bridge') { const [X] = pairOffset(p); return { part, a: clamp(pt.x / X, -.1, 1.1), b: clamp(-0 + pt.z / (p.bridgeW / 2), -1, 1), side: 1 }; }
  const two = part === 'band2', o = two ? pairOffset(p) : [0, 0], x = pt.x - o[0], y = pt.y - o[1], M = ringModel(p, two), t = Math.atan2(x, y), C = M.sect(M.range && t < M.range[0] ? t + TAU : t), r = Math.hypot(x, y), inside = !two && r < M.Ri + C.h * .3, T = M.range && t < M.range[0] ? t + TAU : t;
  return { part: inside ? 'inside' : part, a: T, b: clamp((pt.z - M.zc(T, 0)) / (inside ? C.wi : C.w), -1, 1), side: 1 };
}
export const SIZES = { us: ['US', Array.from({ length: 27 }, (_, i) => 2 + i / 2).map(n => [String(n), (11.63 + .8128 * n) * PI])], uk: ['UK', Array.from({ length: 51 }, (_, i) => [String.fromCharCode(65 + (i >> 1)) + (i & 1 ? '½' : ''), 37.825 + i * .6257]).map(v => v)], eu: ['EU', Array.from({ length: 36 }, (_, i) => [String(41 + i), 41 + i])] };
export const nearest = (sys, c) => SIZES[sys][1].reduce((a, b) => Math.abs(b[1] - c) < Math.abs(a[1] - c) ? b : a);
export function checkRing(p, fonts) {
  const out = [], M = ringModel(p), W = p.bandW; if (p.bandT < 1.2) out.push({ t: `A ${p.bandT} mm wall is fragile in plastic or resin.`, label: 'Make it 1.5 mm', fix: () => { p.bandT = 1.5; } });
  if (p.wire === 'spiral') out.push({ t: 'The wrapped wire passes under your finger, so the ring will feel a little tighter.', label: 'Add half a size', fix: () => { p.circ = +(p.circ + 1.3).toFixed(1); } });
  for (const i of p.items) { const nm = i.type === 'text' ? `“${i.text}”` : 'Your artwork'; if (!ringPlaces(p).includes(i.part)) { out.push({ t: 'Something is placed on the second finger or bridge, so it is hidden.' }); continue; }
    if (i.type === 'text' || i.kind === 'custom') { const g = flat2d(i, fonts); if (!g) continue; g.computeBoundingBox(); const w = g.boundingBox.max.x * 2, h = g.boundingBox.max.y * 2, room = (i.part === 'bridge' ? p.bridgeW : i.part === 'inside' ? M.sect(i.a).wi * 2 : M.sect(i.a).w * 2) * .92, max = i.part === 'bridge' ? pairOffset(p)[0] : TAU * (i.part === 'inside' ? M.Ri : M.Ro) * .96, k = Math.min(room / h, max / w); if (k < 1) out.push({ t: `${nm} does not fit on the band.`, id: i.id, label: 'Shrink to fit', fix: () => { i.size = Math.max(.8, +(i.size * k * .97).toFixed(1)); i.b = 0; } });
      if (cutIn(p, i) && i.part === 'inside' && p.items.some(j => j !== i && j.part === 'band' && cutIn(p, j))) { if (i.height + Math.max(...p.items.filter(j => j.part === 'band' && cutIn(p, j)).map(j => j.height)) > p.bandT * .8) out.push({ t: 'Engraving on both sides nearly meets in the middle.', label: 'Make both shallower', fix: () => { p.items.forEach(j => { if (cutIn(p, j)) j.height = +(p.bandT * .25).toFixed(2); }); } }); }
      if (i.mode === 'engraved' && !cutIn(p, i)) out.push({ t: `${nm} cannot be cut into this band style, so it is raised instead.` }); else if (h < 1.6) out.push({ t: `${nm} is very small. Print it in resin.` }); }
    if (i.type === 'gem' && i.repeat > 1 && i.arc >= 355 && i.part !== 'bridge' && i.repeat * i.size * 1.02 > TAU * M.Ro) out.push({ t: 'The stones overlap around the band.', label: 'Use fewer', fix: () => { i.repeat = Math.floor(TAU * M.Ro / i.size / 1.05); } }); }
  return out;
}
