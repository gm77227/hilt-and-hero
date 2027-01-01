// Parametric dagger. Units are millimetres, +y runs toward the tip, y=0 is where grip meets guard.
import * as THREE from 'three';
import { Evaluator, Brush, SUBTRACTION } from 'three-bvh-csg';
import { TAU, clamp, lerp, sstep, bump, curve, rng, noise, cells, finish, loft, tube, merge, bare, warp, superell, polyR, geom } from './geo.js';
import { ornament } from './ornaments.js';

const S = (pts, smooth = 1) => { const f = curve(pts, smooth); return { l: f, r: f }; };
export const OUTLINES = {
  lance: ['Lance leaf', S([[0, .78], [.14, 1], [.25, .8], [1, .07]], 0)],
  taper: ['Straight taper', S([[0, 1], [1, .07]], 0)],
  leaf: ['Leaf', S([[0, .6], [.2, .7], [.46, 1], [.76, .66], [1, .07]])],
  waisted: ['Waisted leaf', S([[0, .95], [.28, .58], [.58, .86], [.82, .55], [1, .07]])],
  stiletto: ['Stiletto', S([[0, .55], [.1, .5], [1, .07]], 0)],
  broad: ['Cinquedea', S([[0, 1.35], [.6, .78], [1, .07]])],
  single: ['Single edge', { l: () => .72, r: curve([[0, .85], [.55, .82], [.8, .5], [1, -.6]], 1) }],
  tanto: ['Tanto', { l: () => .68, r: curve([[0, .72], [.84, .66], [1, -.55]], 0) }],
  curved: ['Curved', { ...S([[0, .85], [.5, .78], [.8, .5], [1, .07]]), c: v => 1.5 * v * v }],
  recurved: ['Recurved', { ...S([[0, .75], [.35, .7], [.62, .9], [1, .07]]), c: v => .55 * Math.sin(v * TAU * .9) }],
  wavy: ['Flamberge', { ...S([[0, .85], [.5, .7], [1, .07]]), c: v => .3 * Math.sin(v * TAU * 3.2) * (1 - v * .45) * sstep(0, .1, v) }],
  fang: ['Swept fang', { l: curve([[0, .6], [.6, .5], [1, .07]], 1), r: curve([[0, .8], [.4, .8], [1, .07]], 1), c: v => 2.2 * v ** 2.2 }]
};
export const SECTIONS = {
  diamond: ['Diamond', s => 1 - Math.abs(s)], lens: ['Lenticular', s => 1 - s * s], hex: ['Hexagonal', s => Math.min(1, (1 - Math.abs(s)) * 2.1)],
  hollow: ['Hollow ground', s => (1 - Math.abs(s)) ** 1.8], flat: ['Flat, bevelled', s => Math.min(1, (1 - Math.abs(s)) * 5)], ridge: ['Raised spine', s => Math.max(.55 * (1 - s * s), 1 - Math.abs(s) * 4.5)],
  wedge: ['Wedge', s => Math.min((1 - s) * .55, (1 + s) * 6)]
};
export const FULLERS = { none: ['No fuller'], single: ['Single', [0]], wide: ['Wide', [0], 2], twin: ['Twin', [-.34, .34]], triple: ['Triple', [-.48, 0, .48], .8], short: ['Half length', [0], 1.3, .5] };
const circ = (x, y, rx, ry = rx, n = 20) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos(i / n * TAU), y + ry * Math.sin(i / n * TAU)]);
// Cutouts: x in -1..1 of blade half width, y in mm within 0..L
export const CUTOUTS = {
  none: ['No cutouts'],
  leaves: ['Leaf pairs', (p, hw) => { const o = [], n = p.cutCount, s = p.cutLen / (n + .55); for (let i = 0; i < n; i++) for (const d of [-1, 1]) { const y0 = i * s + s * .08, H = s * 1.42, k = (1 - .34 * i / Math.max(1, n)), a = [], b = []; for (let t = 0; t <= 12; t++) { const u = t / 12, c = .16 + .62 * k * u ** (1 + p.cutCurve), w = .2 * Math.sin(Math.PI * u ** .8); a.push([d * (c + w), y0 + H * u]); b.push([d * (c - w * .75), y0 + H * u]); } o.push(a.concat(b.slice(1, -1).reverse())); } return o; }],
  round: ['Round holes', (p, hw) => { const n = p.cutCount * 2, s = p.cutLen / n; return Array.from({ length: n }, (_, i) => ({ r: Math.min(s * .36, hw * .55), x: 0, y: (i + .5) * s })); }],
  channels: ['Twin rows', (p, hw) => { const n = p.cutCount * 2, s = p.cutLen / n, o = []; for (let i = 0; i < n; i++) for (const x of [-.5, .5]) o.push({ r: Math.min(s * .32, hw * .2), x, y: (i + .5) * s }); return o; }],
  three: ['Three columns', (p, hw) => { const n = p.cutCount * 2, s = p.cutLen / n, o = []; for (let i = 0; i < n; i++) for (const x of [-.62, 0, .62]) if (i > 0 && i < n - 1 || !x) o.push({ r: Math.min(s * .32, hw * .16), x, y: (i + .5) * s }); return o; }],
  hourglass: ['Dots and hourglasses', (p, hw) => { const n = p.cutCount * 2 - 1, s = p.cutLen / n, r = Math.min(s * .33, hw * .5), o = []; for (let i = 0; i < n; i++) { const y = (i + .5) * s; if (i % 2) o.push({ poly: [[-r, -r * 1.25], [-r * .28, 0], [-r, r * 1.25], [r, r * 1.25], [r * .28, 0], [r, -r * 1.25]], x: 0, y }); else o.push({ r, x: 0, y }); } return o; }],
  windows: ['Twin windows', (p, hw) => { const o = [], n = Math.max(1, Math.round(p.cutCount / 2)), s = p.cutLen / n; for (let i = 0; i < n; i++) { const a = [], b = [], H = s * .84; for (let t = 0; t <= 14; t++) { const u = t / 14, w = .17 + .22 * (2 * u - 1) ** 4 * (1 - p.cutCurve * .3); a.push([w * (u % 1 ? 1 : .6), i * s + H * u]); b.push([-w * (u % 1 ? 1 : .6), i * s + H * u]); } o.push(a.concat(b.reverse())); } return o; }],
  moons: ['Crescents', (p, hw) => { const n = p.cutCount, s = p.cutLen / n, r = Math.min(s * .42, hw * .62); return Array.from({ length: n }, (_, i) => { const a = []; for (let t = 0; t <= 16; t++) { const q = -Math.PI * (1 - t / 16); a.push([r * Math.cos(q), r * Math.sin(q)]); } for (let t = 1; t < 16; t++) { const q = Math.PI * t / 16; a.push([r * Math.cos(q), -r * .38 * Math.sin(q)]); } return { poly: a, x: 0, y: (i + .55) * s }; }); }],
  diamonds: ['Diamonds', (p, hw) => { const n = p.cutCount, s = p.cutLen / n; return Array.from({ length: n }, (_, i) => [[0, i * s + s * .08], [.5, i * s + s * .5], [0, i * s + s * .92], [-.5, i * s + s * .5]]); }]
};
export const GUARDS = {
  none: ['No guard'],
  swept: ['Swept up', { y: s => s * s, h: curve([[0, .8], [.3, .5], [.7, .34], [1, .5]], 1), d: curve([[0, 1], [.4, .62], [1, .6]], 1), n: 2.6 }],
  bar: ['Straight bar', { y: () => 0, h: s => .42 + .2 * bump(s, .93, .09), d: s => .6 + .25 * bump(s, .93, .09), n: 3.5 }],
  down: ['Swept down', { y: s => -s * s, h: curve([[0, .7], [1, .32]], 1), d: curve([[0, 1], [1, .5]], 1), n: 2.4 }],
  ess: ['S-curve', { y: (s, q) => q * s * s, h: curve([[0, .6], [.8, .36], [1, .5]], 1), d: curve([[0, .9], [1, .6]], 1), n: 2 }],
  crescent: ['Crescent', { y: s => 1.5 * (1 - Math.sqrt(1 - .88 * s * s)), h: curve([[0, .85], [.5, .6], [1, .06]], 1), d: curve([[0, .9], [1, .2]], 1), n: 2 }],
  leaves: ['Leaf ends', { y: s => .5 * s * s, h: s => .3 + .1 * (1 - s) + .75 * bump(s, .78, .24) ** 1.5 - (s > .94 ? (s - .94) * 4 : 0), d: curve([[0, .8], [1, .32]], 1), n: 2 }],
  wings: ['Winged', { y: s => .9 * s ** 1.3, h: s => .45 + .62 * s * (1 - .55 * ((s * 4) % 1)) * (1 - s * .3), d: curve([[0, .9], [1, .3]], 1), n: 3 }],
  twist: ['Twisted bar', { y: () => 0, h: s => .42, d: () => .6, n: 5, tw: 5 }],
  thorn: ['Thorned', { y: s => .7 * s * s, h: s => .28 + .5 * Math.max(0, 1 - ((s * 3.2) % 1) * 1.6) * (1 - s * .35), d: curve([[0, .9], [1, .32]], 1), n: 2 }],
  disc: ['Rondel disc', { disc: 1 }], collar: ['Collar', { collar: 1 }]
};
export const SIDEGUARDS = { none: ['No side guard'], ring: ['Round side ring'], lancet: ['Lancet ring'], scallop: ['Scallop shell'], dish: ['Dished shell'] };
export const FERRULES = { none: ['No ferrule'], rope: ['Rope rims'], plain: ['Plain band'], ring: ['Single ring'], rolled: ['Rolled rims'], stepped: ['Stepped collar'], faceted: ['Faceted cuff'], fluted: ['Fluted cuff'], beaded: ['Beaded rims'] };
export const HANDLES = {
  waisted: ['Waisted', curve([[0, 1.12], [.5, .84], [1, 1.1]], 1)], oval: ['Oval', () => 1], round: ['Round', () => 1, { round: 1 }], faceted: ['Faceted', curve([[0, 1], [.5, 1.05], [1, 1]], 1), { facets: 8 }],
  curved: ['Curved', () => 1, { bow: .34 }], barrel: ['Barrel', curve([[0, .9], [.5, 1.16], [1, .9]], 1)], tapered: ['Tapered', v => 1.12 - .28 * v], cigar: ['Cigar', curve([[0, .78], [.4, 1.14], [1, .74]], 1)],
  bottle: ['Bottle', curve([[0, 1.15], [.3, .85], [.7, .8], [1, 1.25]], 1)], coffin: ['Coffin', curve([[0, .85], [.72, 1.25], [1, 1]], 0), { facets: 6 }], grips: ['Finger grooves', v => 1.05 - .12 * Math.abs(Math.sin(v * Math.PI * 4))]
};
export const CARVINGS = {
  none: ['No carving'], flutes: ['Flutes', (t, y) => .5 - .5 * Math.cos(t * 12)], spiral: ['Spiral flutes', (t, y) => .5 - .5 * Math.cos(t * 7 + y * .22)], rings: ['Rings', (t, y) => Math.max(0, Math.cos(y * 1.1)) ** 3],
  cross: ['Crosshatch', (t, y) => { const a = Math.abs(Math.sin(t * 6 + y * .35)), b = Math.abs(Math.sin(t * 6 - y * .35)); return 1 - sstep(0, .35, Math.min(a, b)); }],
  scales: ['Scales', (t, y) => { const r = Math.floor(y / 4), u = ((t / TAU * 12 + (r & 1) * .5) % 1 + 1) % 1 - .5, v = y / 4 - r, d = Math.hypot(u * 1.7, v - 1); return d > .95 ? 1 : .5 * (1 - v); }],
  weave: ['Basket weave', (t, y) => { const a = Math.floor(t / TAU * 12), b = Math.floor(y / 5), u = (t / TAU * 12 % 1 + 1) % 1, v = y / 5 - b; return (a + b) & 1 ? (2 * u - 1) ** 4 * .9 + .1 : (2 * v - 1) ** 4 * .5 + .5; }],
  vines: ['Climbing vine', (t, y) => { const q = Math.abs(Math.sin((t - y * .12) * 1)) * 11, l = Math.abs(((y / 9) % 1 + 1) % 1 - .5) * 9; return 1 - Math.min(sstep(.5, 1.6, q), sstep(.8, 2, Math.hypot(q - 3, l) - 1.1)) * 1; }]
};
export const WRAPS = { none: ['No wrap'], cord: ['Twisted cord'], wire: ['Fine wire'], strap: ['Leather strap'], cross: ['Crossed cord'], diamond: ['Diamond wrap'], rings: ['Cord rings'] };
const pf = (x, z, o = {}) => ({ x, z: z || x, ...o });
export const POMMELS = {
  none: ['No pommel'],
  vine: ['Vine bud', pf(curve([[0, .7], [.1, .6], [.22, .78], [.5, 1], [.72, .86], [.9, .42], [1, .05]], 1), 0, { H: 1.75, vine: 1 })],
  chamfer: ['Chamfered cube', pf(curve([[0, .55], [.08, .55], [.28, 1], [.78, 1], [1, .62]], 0), 0, { H: 1.1, n: 7 })],
  stopper: ['Scent stopper', pf(curve([[0, .6], [.7, 1], [.88, .95], [1, .45]], 0), 0, { H: 1.35, facets: 8 })],
  wheel: ['Wheel', pf(v => Math.sqrt(Math.max(.02, 1 - (2 * clamp(v) - 1) ** 2)), v => .3 + .1 * bump(v, .5, .34), { H: 1.7, n: 5 })],
  brazil: ['Brazil nut', pf(curve([[0, .55], [.3, 1.35], [.6, 1.1], [1, .1]], 1), curve([[0, .6], [.35, .66], [1, .1]], 1), { H: .85 })],
  rondel: ['Domed rondel', pf(curve([[0, .55], [.3, .6], [.42, 1.25], [.58, 1.25], [.8, .75], [1, .1]], 1), 0, { H: .8 })],
  hexrondel: ['Hex rondel', pf(curve([[0, .55], [.3, .7], [.5, 1.2], [.75, 1.2], [1, .8]], 0), 0, { H: .8, facets: 6 })],
  fishtail: ['Fishtail', pf(curve([[0, .6], [.45, .7], [.8, 1.35], [1, 1.25]], 1), curve([[0, .62], [1, .42]], 1), { H: 1.3, dip: .35 })],
  cap: ['Baselard cap', pf(curve([[0, .6], [.5, .68], [.66, 1.5], [.9, 1.5], [1, 1.3]], 1), curve([[0, .62], [.6, .55], [1, .5]], 1), { H: 1.05, n: 3.5 })],
  fig: ['Faceted fig', pf(curve([[0, .5], [.2, .52], [.62, 1], [.85, .82], [1, .3]], 0), 0, { H: 1.7, facets: 7 })],
  orb: ['Orb', pf(v => Math.max(.45 * (v < .2), Math.sqrt(Math.max(.002, 1 - (2 * clamp(v) - 1) ** 2))), 0, { H: 1.8 })],
  crown: ['Crown', pf(curve([[0, .6], [.25, .7], [.32, .95], [.42, .8], [1, 1.15]], 0), 0, { H: 1.25, points: 7 })],
  spike: ['Skull-crusher', pf(curve([[0, .7], [.18, 1], [.3, .8], [1, .05]], 1), 0, { H: 1.5, facets: 4 })],
  ring: ['Ring', { ring: 1, H: 1.9 }]
};
export const SCARS = {
  dent: ['Small dent', (x, y) => 1 - sstep(0, 1, Math.hypot(x, y) + .2 * noise(x * 3 + 9, y * 3, 1))],
  ding: ['Glancing ding', (x, y) => (1 - sstep(.1, 1, Math.hypot(x * 2.4, y))) * (.6 + .4 * y)],
  double: ['Double ding', (x, y) => Math.max(1 - sstep(0, .6, Math.hypot(x + .35, y + .35)), .8 * (1 - sstep(0, .5, Math.hypot(x - .4, y - .4))))],
  impact: ['Blunt impact', (x, y) => { const r = Math.hypot(x, y); return .8 * (1 - sstep(.1, .75, r)) - .35 * bump(r, .85, .2) * noise(x * 4, y * 4, 5); }],
  hairline: ['Hairline', (x, y) => .5 * (1 - sstep(.03, .13, Math.abs(x + .12 * Math.sin(y * 4)))) * (1 - y * y)],
  scratch: ['Deep scratch', (x, y) => (1 - sstep(.03, .2, Math.abs(x + .08 * Math.sin(y * 3)))) * Math.sqrt(1 - Math.min(1, y * y))],
  crossed: ['Crossed cuts', (x, y) => Math.max(...[1, -1].map(k => (1 - sstep(.03, .15, Math.abs(x * .8 + k * y * .6))) * (1 - Math.min(1, x * x + y * y))))],
  claws: ['Claw marks', (x, y) => Math.max(...[-.55, 0, .55].map((c, i) => (1 - sstep(.03, .16, Math.abs(x - c - .18 * y))) * (1 - Math.min(1, (y * (1 + .25 * Math.abs(c))) ** 2))))],
  gouge: ['Gouge', (x, y) => bump(Math.hypot(x * 2.6 / (1.2 + y), y), 0, 1)],
  crack: ['Crack', (x, y) => { const c = cells(x * 1.6 + 3, y * 1.6, 2); return (1 - sstep(.02, .16, c[1] - c[0])) * (1 - sstep(.5, 1, Math.hypot(x, y))); }],
  notch: ['V-notch', null, () => [[1, -.55], [1, .55], [0, .06], [-.05, -.02]]],
  chip: ['Chipped edge', null, () => [[1, -.9], [1, .8], [.55, .6], [.35, .3], [.1, .24], [.18, -.1], [-.04, -.25], [.3, -.5], [.5, -.72]]],
  bite: ['Crescent bite', null, () => circ(.8, 0, .8, .7, 18)]
};
const heart = t => { const a = t, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); return [x / 17, (y + 2) / 15]; };
const el = (n, k = 1) => Array.from({ length: n }, (_, i) => { const a = (i + .5) / n * TAU; return [Math.cos(a) * k, Math.sin(a)]; });
const oct = (w, h, c) => [[w, h - c], [w - c, h], [c - w, h], [-w, h - c], [-w, c - h], [c - w, -h], [w - c, -h], [w, c - h]];
export const GEMS = {
  marquise: ['Marquise', Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU; return [Math.cos(a) * .52 * Math.abs(Math.cos(a)) ** .25, Math.sin(a)]; })],
  pear: ['Pear', Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU + Math.PI / 2; const s = Math.sin(a); return [Math.cos(a) * .72 * (1 - .42 * (s + 1) / 2 * (s > 0 ? 1 : .6)) * (s > .3 ? 1 - .5 * (s - .3) : 1), s * (s > 0 ? 1 : .8)]; })],
  cushion: ['Cushion', Array.from({ length: 16 }, (_, i) => { const a = (i + .5) / 16 * TAU, r = superell(a, 4) * .85; return [Math.cos(a) * r, Math.sin(a) * r]; })],
  round: ['Round brilliant', el(16, 1).map(p => p.map(v => v * .9))], oval: ['Oval', el(16, .7)], emerald: ['Emerald', oct(.68, 1, .24), 3], asscher: ['Asscher', oct(.85, .85, .32), 3], radiant: ['Radiant', oct(.72, .95, .2)],
  princess: ['Princess', oct(.82, .82, .04)], heart: ['Heart', Array.from({ length: 20 }, (_, i) => heart((i + .5) / 20 * TAU))], trillion: ['Trillion', Array.from({ length: 15 }, (_, i) => { const a = i / 15 * TAU + Math.PI / 2, r = lerp(1, polyR(a, 3, -Math.PI / 2 + Math.PI / 3), .55); return [Math.cos(a) * r * .95, Math.sin(a) * r * .95]; })],
  kite: ['Kite', [[0, 1], [-.55, .25], [0, -1], [.55, .25]]], hex: ['Hexagon', Array.from({ length: 6 }, (_, i) => [.9 * Math.cos(i / 6 * TAU), .9 * Math.sin(i / 6 * TAU)])], cabochon: ['Cabochon', el(28, .76), 0]
};
export const CRYSTALS = {
  fan: ['Radiant fan', 7, (i, n, r) => ({ a: (i / (n - 1) - .5) * 1.9, x: (i / (n - 1) - .5) * .5, l: 1 - .55 * Math.abs(i / (n - 1) - .5) * 1.6, w: .15 })],
  twins: ['Cathedral twins', 4, (i, n, r) => ({ a: [.03, -.06, .3, -.34][i], x: [-.12, .15, .3, -.3][i], l: [1, .78, .4, .34][i], w: [.19, .17, .12, .11][i] })],
  garden: ['Sweeping garden', 12, (i, n, r) => ({ a: .35 + (r() - .5) * .7, x: (i / n - .5) * 1.3, l: .35 + .5 * r(), w: .09 + .07 * r(), t: (r() - .3) * .8 })],
  cross: ['Crossed growth', 5, (i, n, r) => ({ a: [.62, -.62, 0, 1.1, -1.05][i], x: [-.14, .14, 0, .1, -.1][i], l: [1, .95, .5, .45, .4][i], w: [.16, .16, .13, .1, .1][i], t: [.1, .25, .5, .2, .3][i] })],
  crown: ['Jagged crown', 9, (i, n, r) => ({ a: (r() - .5) * .5, x: (i / (n - 1) - .5) * .7, l: 1 - 1.5 * Math.abs(i / (n - 1) - .5) + .2 * r(), w: .11 + .05 * r(), t: (r() - .5) * .5 })],
  reef: ['Low reef', 16, (i, n, r) => ({ a: (r() - .5) * 2, x: (r() - .5) * 1.4, y0: (r() - .5) * .5, l: .2 + .24 * r(), w: .09 + .08 * r(), t: .6 + r() * .6 })],
  ridge: ['Broken ridge', 9, (i, n, r) => ({ a: (r() - .5) * .9, x: 0, y0: (i / (n - 1) - .5) * 1.6, l: .3 + .25 * r(), w: .12 + .06 * r(), t: 1 + r() * .4 })],
  shard: ['Shard cluster', 11, (i, n, r) => ({ a: r() * TAU, x: 0, l: .45 + .4 * r(), w: .1 + .07 * r(), t: .35 + r() * .7 })]
};

const cache = new Map();
const memo = (k, f) => { if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; } const v = f(); cache.set(k, v); if (cache.size > 90) cache.delete(cache.keys().next().value); return v; };
const ev = new Evaluator(); ev.attributes = ['position', 'normal']; ev.useGroups = false;
export const carve = (g, c) => { try { const a = new Brush(g), b = new Brush(bare(c)); a.updateMatrixWorld(); b.updateMatrixWorld(); const r = ev.evaluate(a, b, SUBTRACTION).geometry; r.setDrawRange(0, Infinity); return bare(r); } catch (e) { console.warn('cut skipped', e); return g; } };
const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const segD = (p, x, y) => { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][0], ay = p[j][1], dx = p[i][0] - ax, dy = p[i][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); m = Math.min(m, Math.hypot(x - ax - dx * t, y - ay - dy * t)); } return m; };
const area = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };
const prism = (poly, z0, z1) => { if (area(poly) < 0) poly = [...poly].reverse(); const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(...p))), { depth: z1 - z0, bevelEnabled: false }); g.translate(0, 0, z0); return bare(g); };

/* ---- shape models: cheap functions that describe each part's surface ---- */
export function bladeModel(p) {
  const o = OUTLINES[p.outline][1], W = p.bladeWidth / 2, L = p.bladeLen, y0 = guardTop(p) - .6, prof = SECTIONS[p.section][1];
  const neck = curve([[0, .66], [.055, .86], [.115, .5], [.185, 1]], 0), neckOn = p.ricasso;
  const edge = y => {
    const v = clamp((y - y0) / L); let c = (o.c ? o.c(v) : 0) * W, l = o.l(v) * W, r = o.r(v) * W;
    if (neckOn && v < .185) { const k = neck(v); l = lerp(W, l, v / .185) * k; r = lerp(W, r, v / .185) * k; }
    const tip = Math.min(3, L * .04) / L; if (v > 1 - tip) { const q = Math.sqrt(Math.max(0, 1 - ((v - 1 + tip) / tip) ** 2)), m = (r - l) / 2, h = Math.max(.02, (l + r) / 2 * q); l = h - m; r = h + m; }
    return [c - l, c + r];
  };
  const fl = FULLERS[p.fuller], e = .45;
  const half = (x, y, E = edge(y)) => {
    const v = clamp((y - y0) / L), w = E[1] - E[0], s = clamp((x - E[0]) / (w || 1) * 2 - 1, -1, 1);
    let T = Math.min(p.core / 2 * (1 - .55 * v ** 1.6), w * .5 + .25); if (neckOn) T = Math.max(T, p.core / 2 * (1 - sstep(.1, .2, v)) * .96); const ee = Math.min(e, T);
    let h = ee + (T - ee) * clamp(neckOn && v < .2 ? lerp(Math.min(1, (1 - Math.abs(s)) * 2.4), prof(s), sstep(.1, .2, v)) : prof(s));
    if (fl[1]) { const lim = (fl[3] || 1) * p.fullerLen / 100, a = neckOn ? .2 : .03, k = sstep(a, a + .05, v) * (1 - sstep(a + (.94 - a) * lim - .08, a + (.94 - a) * lim, v)); let q = 0; for (const f of fl[1]) { const fw = p.fullerWidth * (fl[2] || 1) / 100 * W * .5; q = Math.max(q, bump(x - (E[0] + E[1]) / 2, f * w / 2, Math.min(fw, w * .3))); } h -= k * q * Math.min(p.fullerDepth, h * .62); }
    return h;
  };
  const tw = p.twist * Math.PI / 180, bend = (x, y, z) => { if (!tw) return [x, y, z]; const a = tw * clamp((y - y0) / L), c = Math.cos(a), s = Math.sin(a); return [x * c - z * s, y, x * s + z * c]; };
  return { y0, y1: y0 + L, L, W, edge, half, bend, tw };
}
export function cutPolys(p, B = bladeModel(p)) {
  const c = CUTOUTS[p.cutout][1]; if (!c) return [];
  const base = B.y0 + p.cutOffset + (p.ricasso ? B.L * .1 : 0), mid = B.edge(base + p.cutLen / 2), R = p.cutReach / 100, hw = (mid[1] - mid[0]) / 2 * R;
  return c(p, hw).map(q => {
    if (Array.isArray(q)) return q.map(([x, y]) => { const Y = base + y, E = B.edge(Y); return [(E[0] + E[1]) / 2 + x * R * (E[1] - E[0]) / 2, Y]; });
    const Y = base + q.y, E = B.edge(Y), w = (E[1] - E[0]) / 2 * R, X = (E[0] + E[1]) / 2 + q.x * w, pol = q.poly || circ(0, 0, Math.min(q.r, Math.max(.3, w * (1 - Math.abs(q.x)) * .95)), undefined, 24);
    return pol.map(([a, b]) => [X + a, Y + b]);
  }).filter(q => q.every(t => t[1] < B.y1 - 4));
}
const guardTop = p => GUARDS[p.guard][1] ? p.guardH / 2 + (GUARDS[p.guard][1].disc ? 0 : p.guardH * .3) : .5;
export function handleModel(p) {
  const [, prof, o = {}] = HANDLES[p.handle], a = p.handleWidth / 2, b = (o.round ? p.handleWidth : p.handleDepth) / 2, L = p.handleLen;
  const at = (t, y) => { const v = clamp(-y / L), k = prof(v), f = o.facets ? polyR(t, o.facets, Math.PI / o.facets) * 1.04 : 1, c = (o.bow || 0) * p.handleWidth * Math.sin(v * Math.PI); return [a * k * f * Math.cos(t) + c, y, b * k * f * Math.sin(t)]; };
  return { at, a, b, L, r: v => [a * prof(v), b * prof(v)], lo: -L, hi: 0, cx: v => (o.bow || 0) * p.handleWidth * Math.sin(clamp(v) * Math.PI), facets: o.facets };
}
export function pommelModel(p) {
  const d = POMMELS[p.pommel][1]; if (!d) return null; const R = p.pommelSize / 2, H = d.H * R * p.pommelLen / 100, top = -p.handleLen + .4;
  if (d.ring) return { ring: 1, R, H, top, lo: top - H, hi: top };
  const at = (t, y) => { const v = clamp((top - y) / H); let m = d.facets ? polyR(t, d.facets, Math.PI / d.facets) : d.n ? superell(t, d.n) : 1;
    if (d.vine) { const q = (k, o) => Math.abs(Math.sin(t * 1.5 * k + v * 5.2 + o)), a = q(1, 0), b = q(-1, 1.1), fade = Math.min(1, v * 6) * sstep(0, .2, 1 - v); m += fade * (.11 * (1 - sstep(.04, .2, Math.min(a, b))) - .035 * (1 - sstep(0, .12, Math.abs(Math.sin(t * 6 + v * 16))))); }
    let y2 = top - v * H; if (d.dip) y2 += d.dip * H * v ** 3 * (1 - Math.min(1, Math.abs(Math.cos(t)) * 1.1)); if (d.points) { const c = Math.abs(((t / TAU * d.points) % 1 + 1) % 1 - .5) * 2; y2 += sstep(.45, 1, v) * H * .42 * c; }
    return [R * d.x(v) * m * Math.cos(t), y2, R * d.z(v) * m * Math.sin(t)]; };
  return { at, R, H, top, lo: top - H, hi: top, d };
}
/* ---- surface frames for placed items. part: blade|guard|handle|pommel; a,b are normalised coordinates ---- */
export function surfacePoint(p, it, x = 0, y = 0, z = 0, M) {
  M = M || itemModel(p, it);
  if (it.part === 'blade') { const B = M, Y = B.y0 + it.b * B.L + y, E0 = B.edge(B.y0 + it.b * B.L), X = (E0[0] + E0[1]) / 2 + it.a * (E0[1] - E0[0]) / 2 + x * it.side; return [X, Y, it.side * (B.half(X, Y) + z)]; }
  if (it.part === 'guard') return [it.a * p.guardWidth / 2 + x * it.side, it.b * p.guardH / 2 + y, it.side * (M.z(it.a, it.b) + z)];
  const Y0 = lerp(M.hi, M.lo, it.b), t0 = it.a, q = (t, Y) => M.at(t, Y), e = .02, s0 = q(t0 - e, Y0), s1 = q(t0 + e, Y0), sp = Math.hypot(s1[0] - s0[0], s1[2] - s0[2]) / (2 * e) || 1;
  const t = t0 - x / sp, Y = clamp(Y0 + y, M.lo, M.hi), P = q(t, Y), c = M.cx ? M.cx(-Y / M.L) : 0, ca = Math.cos(t) / (M.a || M.R * M.d.x(.5)), sa = Math.sin(t) / (M.b || M.R * M.d.z(.5)), l = Math.hypot(ca, sa);
  return [P[0] + ca / l * z, P[1] + (Y0 + y - Y), P[2] + sa / l * z];
}
function itemModel(p, it) { return it.part === 'blade' ? bladeModel(p) : it.part === 'handle' ? handleModel(p) : it.part === 'pommel' ? pommelModel(p) : guardModel(p); }
function guardModel(p) { const g = GUARDS[p.guard][1] || {}; return { z: a => { const s = Math.abs(a), d = p.guardD / 2, c = s * p.guardWidth / 2 < blockR(p)[0] * .8 ? blockR(p)[1] * .97 : 0; return Math.max(c, g.d ? d * g.d(s) * .93 : d * .9); } }; }
const blockR = p => [Math.max(p.handleWidth * .62, p.bladeWidth * (p.ricasso ? .4 : .5)) + 1.2, Math.max(p.handleDepth * .62, p.core * .6) + 1];
export function partExists(p, part) { return part === 'blade' || part === 'handle' || part === 'guard' && p.guard !== 'none' || part === 'pommel' && p.pommel !== 'none' && p.pommel !== 'ring'; }

const engraved = i => i.type === 'text' && i.mode === 'engraved' && i.part === 'blade';
function bladeGeo(p, items, q, fonts) {
  const B = bladeModel(p), polys = cutPolys(p, B), scars = items.filter(i => i.type === 'scar' && SCARS[i.kind][1]), cuts = items.filter(i => i.type === 'scar' && SCARS[i.kind][2]);
  const NU = q > 1 ? 58 : q ? 40 : 22, NV = q > 1 ? 280 : q ? 170 : 90, fin = finish(p.bladeFinish, p.finishAmt / 100), rim = p.cutRim;
  const bb = polys.map(P => [Math.min(...P.map(t => t[0])) - rim, Math.max(...P.map(t => t[0])) + rim, Math.min(...P.map(t => t[1])) - rim, Math.max(...P.map(t => t[1])) + rim]);
  const sc = scars.map(i => { const E = B.edge(B.y0 + i.b * B.L), r = i.rot * Math.PI / 180; return { i, x: (E[0] + E[1]) / 2 + i.a * (E[1] - E[0]) / 2, y: B.y0 + i.b * B.L, c: Math.cos(r), s: Math.sin(r), f: SCARS[i.kind][1] }; });
  const H = (x, y, E, side) => {
    let h = B.half(x, y, E); const h0 = h;
    if (rim > .05) polys.forEach((P, k) => { const b = bb[k]; if (x < b[0] || x > b[1] || y < b[2] || y > b[3]) return; const d = inPoly(P, x, y) ? 0 : segD(P, x, y) / rim; if (d < 1) h -= Math.min(rim, h0 * .5) * (1 - Math.sqrt(1 - (1 - d) ** 2)); });
    for (const s of sc) if (s.i.side === side || s.i.both) { const dx = (x - s.x) * (s.i.both ? 1 : side), dy = y - s.y, R = s.i.size / 2, u = (dx * s.c + dy * s.s) / R, v = (dy * s.c - dx * s.s) / R; if (Math.abs(u) < 1.15 && Math.abs(v) < 1.15 && Math.hypot(u, v) < 1.3) h -= Math.max(-.6, s.f(u, v)) * s.i.height; }
    if (fin) h -= fin(x, y, side * 7) * Math.min(1, h0);
    return Math.max(h, Math.min(h0, .3));
  };
  const rows = []; for (let j = 0; j <= NV; j++) { const u = j / NV, v = u > .97 ? .97 + .03 * Math.sin((u - .97) / .03 * Math.PI / 2) : u, y = B.y0 + v * B.L; rows.push([y, B.edge(y)]); }
  let g = loft(2 * NU + 2, NV, (i, j) => { const [y, E] = rows[j], f = i <= NU, s = f ? i : 2 * NU + 1 - i, x = lerp(E[0], E[1], s / NU); return [x, y, (f ? 1 : -1) * H(x, y, E, f ? 1 : -1)]; }, { caps: 'strip' });
  const Z = p.core + 6; if (polys.length) { const c = polys.map(P => prism(P, -Z, Z)); g = carve(g, c.length > 1 ? merge(c) : c[0]); }
  for (const i of cuts) { const y = B.y0 + i.b * B.L, E = B.edge(y), sg = i.a < 0 ? -1 : 1, X = sg < 0 ? E[0] : E[1], R = i.size / 2; g = carve(g, prism(SCARS[i.kind][2]().map(([a, b]) => [X + sg * (a * R * 1.1 - i.height * 1.4), y + b * R]), -Z, Z)); }
  const ink = {};
  for (const i of items.filter(engraved)) for (const s of i.both ? [1, -1] : [i.side]) { const it = { ...i, side: s }, t = textGeo(i, fonts, 3); if (!t) continue; const d = Math.min(i.height, B.half(0, B.y0 + i.b * B.L) * .7);
    const place = (lo, hi) => warp(t.clone(), (x, y, z) => surfacePoint(p, it, x, y, z > .5 ? hi : lo, B)); let c = place(-d, 2); if (s < 0) flip(c); g = carve(g, c); const f = place(-d - .25, -d + .12); if (s < 0) flip(f); (ink[i.id] ||= []).push(f); }
  if (B.tw) { warp(g, B.bend); for (const k in ink) ink[k].forEach(f => warp(f, B.bend)); }
  if (!g.index) { /* keep crisp cut normals */ }
  return { g, ink };
}
const flip = g => g; // mirrored placement keeps winding because x and z both change sign

function guardGeo(p, q) {
  const G = GUARDS[p.guard][1]; if (!G) return null; const A = p.guardWidth / 2, h = p.guardH, d = p.guardD / 2, [bx, bz] = blockR(p), fin = finish(p.guardFinish, p.finishAmt / 100), out = [];
  const block = (x, z, hh, n) => loft(q ? 56 : 28, 14, (i, j) => { const t = i / (q ? 56 : 28) * TAU, v = j / 14 * 2 - 1, k = (1 - Math.abs(v) ** 5) ** .2 * (1 - .12 * v * v) || .001, r = superell(t, n) * Math.max(k, .6); return [x * r * Math.cos(t), hh * v, z * r * Math.sin(t)]; });
  if (G.disc) out.push(loft(q ? 96 : 48, 18, (i, j) => { const t = i / (q ? 96 : 48) * TAU, v = j / 18 * 2 - 1, r = A * .62 * (1 - .5 * Math.max(0, Math.abs(v) - .25) ** 1.2) * (Math.abs(v) > .97 ? .96 : 1); return [r * Math.cos(t), h / 2 * v, r * .82 * Math.sin(t)]; }));
  else if (G.collar) out.push(block(bx * 1.15, bz * 1.15, h / 2, 4));
  else {
    const M = q ? 110 : 54, N = q ? 28 : 16, sw = p.guardSweep;
    const at = u => { const s = Math.abs(u), sg = Math.sign(u) || 1; return [u * A, G.y(s, sg) * sw]; };
    out.push(tube(t => { const c = at(t * 2 - 1); return [c[0], c[1], 0]; }, M, N, (t, v) => { const u = v * 2 - 1, s = Math.abs(u), e = s > .95 ? Math.sqrt(Math.max(.01, 1 - ((s - .95) / .05) ** 2)) : 1, r = superell(t + (G.tw || 0) * u * 3, G.n); return [Math.max(.3, d * G.d(s) * r * e), Math.max(.3, h * G.h(s) * r * e)]; }, { up: () => [0, 1, 0] }));
    out.push(block(bx, bz, h * .8, 3.2));
  }
  out.push(sideGuard(p, bz, q));
  let g = merge(out); if (fin) { const a = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < a.count; i++) { const k = -fin(a.getX(i), a.getY(i), a.getZ(i)) * .8; a.setXYZ(i, a.getX(i) + n.getX(i) * k, a.getY(i) + n.getY(i) * k, a.getZ(i) + n.getZ(i) * k); } g = smooth(g); } return g;
}
function smooth(g) { // recompute normals across duplicated vertices
  const a = g.attributes.position.array, m = new Map(), n = g.attributes.normal.array; g.computeVertexNormals(); const key = i => Math.round(a[i] * 500) + '_' + Math.round(a[i + 1] * 500) + '_' + Math.round(a[i + 2] * 500);
  for (let i = 0; i < a.length; i += 3) { const k = key(i), v = m.get(k); if (v) { v[0] += n[i]; v[1] += n[i + 1]; v[2] += n[i + 2]; } else m.set(k, [n[i], n[i + 1], n[i + 2]]); }
  for (let i = 0; i < a.length; i += 3) { const v = m.get(key(i)), l = Math.hypot(...v) || 1; n[i] = v[0] / l; n[i + 1] = v[1] / l; n[i + 2] = v[2] / l; } return g;
}
function sideGuard(p, bz, q) {
  const k = p.sideGuard, R = p.sideSize / 2; if (k === 'none') return null; const M = q ? 48 : 24;
  if (k === 'ring' || k === 'lancet') return tube(t => { const a = (t * 1.2 - .1) * Math.PI, pt = k === 'lancet' ? 1 + .35 * Math.sin(a) ** 6 : 1; return [-Math.cos(a) * R, 0, bz * .7 + Math.max(-.15, Math.sin(a)) * R * .9 * pt]; }, M, 12, () => Math.max(1.3, p.guardH * .2));
  const rib = k === 'scallop'; // curved plate
  return loft(2 * M + 2, 16, (i, j) => { const top = i <= M, a = (top ? i : 2 * M + 1 - i) / M * Math.PI, v = j / 16, r = R * (.12 + .98 * v) * (rib ? 1 + .07 * v * Math.abs(Math.sin(a * 5)) : 1), y = (rib ? -.35 : -.28) * R * v * v + (rib ? .07 * R * v * Math.abs(Math.sin(a * 5)) : 0); return [-Math.cos(a) * r, y + (top ? .8 : -.8), bz * .55 + Math.sin(a) * r * .9]; }, { caps: 'strip' });
}
function bands(kind, H, rim, q) { // returns radial function (t, v) -> extra mm
  const r1 = clamp(rim / H, .05, .45), edge = v => Math.max(bump(v, r1, r1), bump(v, 1 - r1, r1));
  switch (kind) {
    case 'ring': return (t, v) => .4 + rim * bump(v, .5, .5);
    case 'rolled': return (t, v) => .5 + rim * edge(v);
    case 'stepped': return (t, v) => .4 + rim * (v < .34 ? 1 : v < .67 ? .5 : 0);
    case 'beaded': return (t, v) => .5 + rim * edge(v) * Math.abs(Math.sin(t * 15)) ** .7;
    case 'rope': return (t, v) => .5 + rim * edge(v) * (.55 + .45 * Math.abs(Math.sin(t * 9 + v * H * 1.6)));
    case 'fluted': return (t, v) => .5 + rim * (.5 + .5 * Math.cos(t * 16)) * Math.sin(v * Math.PI) ** .3;
    default: return () => .5 + rim * .35;
  }
}
function ferruleGeo(p, lower, q) {
  const kind = lower ? p.ferLow : p.ferUp; if (kind === 'none') return null; const H = lower ? p.ferLowH : p.ferUpH, rim = lower ? p.ferLowRim : p.ferUpRim, M = handleModel(p), y1 = lower ? -p.handleLen + H : .2, f = bands(kind, H, rim), N = q ? 180 : 72, J = q ? 26 : 14;
  return loft(N, J, (i, j) => { const t = i / N * TAU, v = clamp((j - 1) / (J - 2)), y = y1 - v * H, [a, b] = M.r(clamp(-y / p.handleLen)), e = j === 0 || j === J ? -1.5 : f(t, v), k = kind === 'faceted' ? polyR(t, 10) * 1.05 : 1; return [(a + e) * k * Math.cos(t) + M.cx(-y / p.handleLen), y, (b + e) * k * Math.sin(t)]; });
}
function gripGeo(p, q) {
  const M = handleModel(p), c = CARVINGS[p.carving][1], fin = finish(p.gripFinish, p.finishAmt / 100), dt = c || fin, N = q ? (dt ? 128 : M.facets ? M.facets * 12 : 64) : 48, J = q ? (dt ? 170 : 50) : 40;
  return loft(N, J, (i, j) => { const t = i / N * TAU, y = -j / J * p.handleLen, P = M.at(t, y), s = (c ? c(t, y) * p.carveDepth : 0) + (fin ? fin(...P) * .7 : 0); P[0] -= Math.cos(t) * s; P[2] -= Math.sin(t) * s; return P; });
}
function wrapGeo(p, q) {
  const k = p.wrap; if (k === 'none') return null; const M = handleModel(p), up = p.ferUp === 'none' ? 1 : p.ferUpH, lo = p.ferLow === 'none' ? 1 : p.ferLowH, y0 = -up, y1 = -p.handleLen + lo, n = p.wrapTurns, th = p.wrapThick;
  const hel = (dir, off, amp = 0) => t => { const a = dir * t * n * TAU + off, y = lerp(y0, y1, t), P = M.at(a, y), l = 1 + (th * .28 + amp * Math.sin(t * n * TAU * 2 + off)) / Math.hypot(P[0] - M.cx(-y / M.L), P[2]); const c = M.cx(-y / M.L); return [(P[0] - c) * l + c, y, P[2] * l]; };
  const seg = Math.round(n * (q ? 40 : 20)), up3 = (t, c) => [0, 1, 0];
  if (k === 'cord') return tube(hel(1, 0), seg * (q > 1 ? 2 : 1), 12, (a, t) => th * .5 * (.78 + .3 * Math.abs(Math.cos(a - t * n * 16))), { up: up3 });
  if (k === 'wire') return merge([0, 1, 2].map(i => tube(t => { const P = hel(1, 0)(t); return [P[0], P[1] + (i - 1) * th * .55, P[2]]; }, seg, 8, () => th * .28, { up: up3 })));
  if (k === 'strap') { const w = (y0 - y1) / n * .42; return tube(hel(1, 0), seg, 14, a => { const r = superell(a, 4); return [Math.max(.5, th * .42) * r, w * r]; }, { up: up3 }); }
  if (k === 'rings') return merge(Array.from({ length: n }, (_, i) => { const y = lerp(y0, y1, (i + .5) / n); return tube(t => { const P = M.at(t * TAU, y); return P; }, q ? 64 : 32, 10, (a, t) => th * .5 * (.8 + .25 * Math.abs(Math.cos(a - t * 40))), { loop: true, up: up3 }); }));
  const tw = k === 'diamond' ? [0, Math.PI] : [0]; return merge(tw.flatMap(o => [tube(hel(1, o, th * .22), seg, 10, a => k === 'diamond' ? [th * .4, th * 1.1] : th * .46, { up: up3 }), tube(hel(-1, o + Math.PI, -th * .22), seg, 10, a => k === 'diamond' ? [th * .4, th * 1.1] : th * .46, { up: up3 })]));
}
function pommelGeo(p, q) {
  const M = pommelModel(p); if (!M) return null; const fin = finish(p.pommelFinish, p.finishAmt / 100), R = M.R;
  if (M.ring) return merge([tube(t => [Math.sin(t * TAU) * R * .72, M.top - R - Math.cos(t * TAU) * -R * .72 - R * .08, 0], q ? 72 : 36, 16, () => R * .22, { loop: true, up: () => [0, 0, 1] }), loft(32, 4, (i, j) => { const t = i / 32 * TAU, r = R * (j === 2 ? .52 : .42); return [r * Math.cos(t), M.top - j * R * .08, r * Math.sin(t)]; })]);
  const d = M.d, N = q ? (d.vine || fin ? 144 : d.facets ? d.facets * 12 : 80) : 48, J = q ? (d.vine || fin ? 90 : 44) : 24;
  return loft(N, J, (i, j) => { const t = i / N * TAU, P = M.at(t, lerp(M.hi, M.lo, j / J)); if (fin) { const s = fin(...P) * .8 / (Math.hypot(P[0], P[2]) + .1); P[0] *= 1 - s; P[2] *= 1 - s; } return P; });
}

/* ---- placed items ---- */
const RUNES = { a: 'ᚨ', b: 'ᛒ', c: 'ᚲ', d: 'ᛞ', e: 'ᛖ', f: 'ᚠ', g: 'ᚷ', h: 'ᚺ', i: 'ᛁ', j: 'ᛃ', k: 'ᚲ', l: 'ᛚ', m: 'ᛗ', n: 'ᚾ', o: 'ᛟ', p: 'ᛈ', q: 'ᚲ', r: 'ᚱ', s: 'ᛊ', t: 'ᛏ', u: 'ᚢ', v: 'ᚹ', w: 'ᚹ', x: 'ᛉ', y: 'ᛇ', z: 'ᛉ' };
// Long triangles would cut corners on a curved band, so split them
function subdivide(g, L) { let P = [...(g.index ? g.toNonIndexed() : g).attributes.position.array]; L = Math.max(L, .6); for (let k = 0; k < 5; k++) { const o = []; let hit = 0; for (let i = 0; i < P.length; i += 9) { const v = [P.slice(i, i + 3), P.slice(i + 3, i + 6), P.slice(i + 6, i + 9)], d = [0, 1, 2].map(a => { const p = v[a], q = v[(a + 1) % 3]; return Math.abs(p[0] - q[0]); }), m = d.map(x => x > L); if (!m.some(Boolean)) { o.push(...v.flat()); continue; } hit = 1; const M = m.map((y, a) => y ? v[a].map((x, c) => (x + v[(a + 1) % 3][c]) / 2) : null), n = m.filter(Boolean).length, put = (...t) => o.push(...t.flat()); if (n === 3) { put(v[0], M[0], M[2]); put(M[0], v[1], M[1]); put(M[2], M[1], v[2]); put(M[0], M[1], M[2]); } else if (n === 1) { const a = m.indexOf(true); put(v[a], M[a], v[(a + 2) % 3]); put(M[a], v[(a + 1) % 3], v[(a + 2) % 3]); } else { const a = m.indexOf(false), A = v[a], B = v[(a + 1) % 3], C = v[(a + 2) % 3], x = M[(a + 1) % 3], y = M[(a + 2) % 3]; put(C, y, x); put(A, B, x); put(A, x, y); } } P = o; if (!hit) break; } const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); r.computeVertexNormals(); return r; }
export function customGeo(polys, size) { // uploaded outline, normalised to 1 unit wide
  const g = new THREE.ExtrudeGeometry((polys || []).map(q => { const s = new THREE.Shape(q.c.map(v => new THREE.Vector2(v[0] * size, v[1] * size))); s.holes = (q.h || []).map(h => new THREE.Path(h.map(v => new THREE.Vector2(v[0] * size, v[1] * size)))); return s; }), { depth: 1, bevelEnabled: false }); return g.attributes.position?.count ? bare(subdivide(g, size * .2)) : null;
}
export function textGeo(i, fonts, curves = 5) { // flat text centred on origin, z 0..1, height = size
  const F = fonts[i.font] || fonts['uncial-antiqua'], Y = fonts.symbols; if (!F || !i.text.trim()) return null; let s = i.text; if (i.font === 'noto-sans-runic') s = s.toLowerCase().replace(/[a-z]/g, c => RUNES[c]);
  const mono = i.mono && i.mono !== 'none', sh = [], put = (c, size, x, y = 0) => { const has = f => f?.data.glyphs[c], f = has(F) ? F : has(Y) ? Y : null; if (!f) return size * .4; const w = f.data.glyphs[c].ha * size / f.data.resolution; if (c !== ' ') for (const q of f.generateShapes(c, size)) { const mv = l => l.map(v => new THREE.Vector2(v.x + x, v.y + y)), e = q.extractPoints(curves), n = new THREE.Shape(mv(e.shape)); n.holes = e.holes.map(h => new THREE.Path(mv(h))); sh.push(n); } return w; };
  if (mono) { s = [...s.replace(/\s/g, '')].slice(0, 3); const big = i.size, sm = s.length === 3 ? big * .66 : big; let x = 0; s.forEach((c, n) => { const z = s.length === 3 && n === 1 ? big : sm; x += put(c, z, x, (big - z) * .36) + big * (.02 + (i.space || 0) / 100); }); }
  else { let x = 0; for (const c of s) x += put(c, i.size, x) + i.size * (i.space || 0) / 100; }
  if (!sh.length) return null; const bb = new THREE.Box2(); sh.forEach(q => q.getPoints().forEach(v => bb.expandByPoint(v))); const C = bb.getCenter(new THREE.Vector2()), D = bb.getSize(new THREE.Vector2());
  if (mono && i.mono !== 'plain') { const rx = D.x * .5 * 1.28 + i.size * .1, ry = D.y * .5 * 1.3 + i.size * .12, R = Math.max(rx, ry), w = i.size * .085, n = i.mono === 'diamond' ? 4 : 48, mk = k => Array.from({ length: n }, (_, a) => { const t = a / n * TAU; return i.mono === 'diamond' ? new THREE.Vector2(C.x + Math.cos(t) * (R * 1.5 + k), C.y + Math.sin(t) * (R * 1.5 + k)) : i.mono === 'oval' ? new THREE.Vector2(C.x + Math.cos(t) * (rx * 1.15 + k), C.y + Math.sin(t) * (ry * 1.15 + k)) : new THREE.Vector2(C.x + Math.cos(t) * (R * 1.1 + k), C.y + Math.sin(t) * (R * 1.1 + k)); }), fr = new THREE.Shape(mk(w)); fr.holes = [new THREE.Path(mk(0))]; sh.push(fr); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: curves }); g.translate(-C.x, -C.y, 0); if (i.rot) g.rotateZ(i.rot * Math.PI / 180); return bare(subdivide(g, i.size * .5));
}
export function gemGeo(kind, size, height, bezel) {
  const [, o, steps = 2] = GEMS[kind], R = size / 2, rings = steps === 0 ? [[1, -.5], [1, 0], [.97, .3], [.86, .6], [.66, .84], [.36, .97], [.06, 1]] : steps === 3 ? [[.7, -.7], [1, -.05], [1, .12], [.84, .55], [.66, .86], [.52, 1]] : [[.5, -.7], [1, -.05], [1, .16], [.8, .68], [.56, 1]];
  const g = loft(o.length, rings.length - 1, (i, j) => { const [k, z] = rings[j], q = o[i], h = o[(i + 1) % o.length], m = steps === 2 && j === 3 ? .5 : 0; return [lerp(q[0], h[0], m) * k * R, lerp(q[1], h[1], m) * k * R, z * height]; }, { flat: steps !== 0 });
  let b = null; if (bezel > .05) { const dir = o.map((q, i) => { const a = o[(i + o.length - 1) % o.length], c = o[(i + 1) % o.length], dx = c[1] - a[1], dy = a[0] - c[0], l = Math.hypot(dx, dy) || 1, s = area(o) < 0 ? -1 : 1; return [dx / l * s, dy / l * s]; }); const w = bezel, pr = [[-.2, -.9], [w, -.9], [w, .1], [w * .7, .34], [0, .4], [-.15, .3]]; b = loft(o.length, pr.length, (i, j) => { const [e, z] = pr[j]; return [o[i][0] * R + dir[i][0] * e, o[i][1] * R + dir[i][1] * e, z * Math.max(1.2, height * .8)]; }, { caps: 'loop' }); }
  return { g, b };
}
export function crystalGeo(kind, size, spread = 1, seed = 1) { // grows up +y, lies near z=0
  const [, n, f] = CRYSTALS[kind], r = rng(seed * 977 + n), out = [];
  for (let i = 0; i < n; i++) { const c = f(i, n, r), L = Math.max(.15, c.l) * size, w = c.w * size, sq = .8 + .3 * r(), ph = r() * 2, ts = (r() - .5) * .5;
    const g = loft(6, 4, (k, j) => { const a = k / 6 * TAU + ph, v = [-.12, 0, .74, .8, 1][j], m = [.7, 1, .92, .88, .04][j]; return [w * m * Math.cos(a) + (j === 4 ? ts * w : 0), v * L, w * m * sq * Math.sin(a)]; }, { flat: true });
    g.rotateX((c.t || 0)); g.rotateZ(-c.a * spread); g.translate(c.x * size * .5 * spread, (c.y0 || 0) * size * .5, 0); out.push(g); }
  return merge(out);
}
function itemGeos(p, it, fonts, q) { // -> [{geo, sub}]
  const M = itemModel(p, it), sides = it.both && (it.part === 'blade' || it.part === 'guard') ? [1, -1] : [it.part === 'blade' || it.part === 'guard' ? it.side : 1], out = [];
  for (const s of sides) { const I = { ...it, side: s }, bend = it.part === 'blade' ? M.bend : (x, y, z) => [x, y, z], on = (x, y, z) => bend(...surfacePoint(p, I, x, y, z, M));
    const rot = it.rot * Math.PI / 180, c = Math.cos(rot), n = Math.sin(rot);
    const rigid = g => { const O = new THREE.Vector3(...on(0, 0, 0)), e = .4, X = new THREE.Vector3(...on(e, 0, 0)).sub(new THREE.Vector3(...on(-e, 0, 0))).normalize(); let Y = new THREE.Vector3(...on(0, e, 0)).sub(new THREE.Vector3(...on(0, -e, 0))).normalize(); const Z = new THREE.Vector3().crossVectors(X, Y).normalize(); if (it.part === 'blade') { Z.set(0, 0, s); if (M.tw) { const a = bend(0, O.y, 1), a0 = bend(0, O.y, 0); Z.set((a[0] - a0[0]) * s, 0, (a[2] - a0[2]) * s); } X.crossVectors(Y.set(0, 1, 0), Z); } Y.crossVectors(Z, X); g.rotateZ(rot); return g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(O)); };
    if (it.type === 'gem') { const { g, b } = gemGeo(it.kind, it.size, it.height, it.bezel); out.push({ geo: rigid(g) }); if (b) out.push({ geo: rigid(b), sub: 'bezel' }); }
    if (it.type === 'crystal') { const g = crystalGeo(it.kind, it.size, it.spread, it.seed); g.translate(0, 0, it.height); out.push({ geo: rigid(g) }); }
    if (it.type === 'orn' && it.kind === 'custom') { const t = customGeo(it.polys, it.size); if (t) out.push({ geo: warp(t, (x, y, z) => on(x * c - y * n, x * n + y * c, z > .5 ? it.height : -1)) }); }
    if (it.type === 'orn' && it.kind !== 'custom') { const k = it.size / 100, hk = it.height / 15, g = ornament(it.kind); warp(g, (x, y, z) => on((x * c - y * n) * k, (x * n + y * c) * k, z > 0 ? z * hk : z * Math.min(.09, k))); out.push({ geo: g }); }
    if (it.type === 'text' && !engraved(it)) { const t = textGeo(it, fonts, q ? 6 : 3); if (t) out.push({ geo: warp(t, (x, y, z) => on(x, y, z > .5 ? it.height : -1)) }); }
  }
  return out;
}
export const DAGGER_PARTS = { blade: 'Blade', guard: 'Guard', grip: 'Grip', wrap: 'Wrapping', pommel: 'Pommel', ferUp: 'Upper ferrule', ferLow: 'Lower ferrule' };
const KEYS = { guard: ['guard', 'sideGuard', 'sideSize', 'handleWidth', 'handleDepth', 'bladeWidth', 'ricasso', 'core', 'finishAmt'], h: ['handle'] };
const pick = (p, re) => JSON.stringify(Object.entries(p).filter(([k, v]) => re.test(k) && typeof v !== 'object'));
// q: 0 dragging, 1 normal, 2 export
export function buildDagger(p, fonts, q = 1, only) {
  const out = [], want = k => !only || only.includes(k), add = (slot, geo, x = {}) => geo && out.push({ slot, part: slot, geo, ...x }), F = Object.keys(fonts).length;
  const items = (p.items || []).filter(i => partExists(p, i.part)), bl = items.filter(i => i.type === 'scar' || engraved(i));
  const bk = pick(p, /^(outline|section|blade|core|twist|ricasso|fuller|cut|finishAmt|guard$|guardH)/);
  if (want('blade')) { const r = memo('b' + q + F + bk + JSON.stringify(bl), () => bladeGeo(p, bl, q, fonts)); add('blade', r.g); for (const i of bl) if (r.ink[i.id]) for (const g of r.ink[i.id]) add('item:' + i.id, g, { part: i.part, item: i.id, decor: true }); }
  if (want('guard')) add('guard', memo('g' + q + pick(p, /^(guard|side|handle|blade[WF]|ricasso|core|finishAmt)/), () => guardGeo(p, q)));
  const hk = pick(p, /^(handle|carv|grip|finishAmt)/);
  if (want('grip')) add('grip', memo('h' + q + hk, () => gripGeo(p, q)), { part: 'handle' });
  if (want('wrap')) add('wrap', memo('w' + q + hk + pick(p, /^(wrap|fer)/), () => wrapGeo(p, q)), { part: 'handle' });
  if (want('ferUp')) add('ferUp', memo('u' + q + hk + pick(p, /^ferUp/), () => ferruleGeo(p, 0, q)), { part: 'handle' });
  if (want('ferLow')) add('ferLow', memo('l' + q + hk + pick(p, /^ferLow/), () => ferruleGeo(p, 1, q)), { part: 'handle' });
  if (want('pommel')) add('pommel', memo('p' + q + pick(p, /^(pommel|handleLen|finishAmt)/), () => pommelGeo(p, q)));
  if (!only) for (const i of items) if (i.type !== 'scar' && !(engraved(i))) { const { mat, ...I } = i; for (const r of memo('i' + q + F + JSON.stringify(I) + (i.part === 'blade' ? bk : pick(p, /^(handle|guard|pommel|blade|core|ricasso)/)), () => itemGeos(p, i, fonts, q))) add(r.sub ? 'bezel:' + i.id : 'item:' + i.id, r.geo, { part: i.part, item: i.id }); }
  return out;
}
export function daggerLength(p) { const M = pommelModel(p); return { top: bladeModel(p).y1, bottom: M ? M.lo : -p.handleLen }; }
// Turn a picked 3D point into item coordinates
export function locate(p, part, pt) {
  if (part === 'blade') { const B = bladeModel(p); let { x, y, z } = pt; if (B.tw) { const a = -B.tw * clamp((y - B.y0) / B.L), c = Math.cos(a), s = Math.sin(a), X = x * c - z * s; z = x * s + z * c; x = X; } const E = B.edge(y); return { part, a: clamp((x - (E[0] + E[1]) / 2) / ((E[1] - E[0]) / 2), -1, 1), b: clamp((y - B.y0) / B.L), side: z < 0 ? -1 : 1 }; }
  if (part === 'guard') return { part, a: clamp(pt.x / (p.guardWidth / 2), -1, 1), b: pt.y / (p.guardH / 2), side: pt.z < 0 ? -1 : 1 };
  const M = part === 'handle' ? handleModel(p) : pommelModel(p); if (!M) return null; const a = part === 'handle' ? M.a : M.R * M.d.x(.5), b = part === 'handle' ? M.b : M.R * M.d.z(.5), c = M.cx ? M.cx(-pt.y / M.L) : 0;
  return { part, a: Math.atan2(pt.z / b, (pt.x - c) / a), b: clamp((M.hi - pt.y) / (M.hi - M.lo)), side: 1 };
}
// Printability checks; each may carry a fix
export function checkDagger(p, fonts) {
  const out = [], B = bladeModel(p), polys = cutPolys(p, B), L = daggerLength(p);
  for (const i of p.items) {
    if (i.type !== 'text' && i.type !== 'gem' && i.type !== 'orn') continue; const name = i.type === 'text' ? `“${i.text}”` : (i.type === 'gem' ? 'A gemstone' : 'An ornament');
    if (!partExists(p, i.part)) { out.push({ t: `${name} sits on a part you removed, so it is hidden.`, id: i.id }); continue; }
    if (i.part === 'blade') { const g = i.type === 'text' ? textGeo(i, fonts, 2) : null; let w = i.size / 2 * .8, h = i.size / 2; if (g) { g.computeBoundingBox(); w = g.boundingBox.max.x; h = g.boundingBox.max.y; }
      const y = B.y0 + i.b * B.L, E = B.edge(y), x = (E[0] + E[1]) / 2 + i.a * (E[1] - E[0]) / 2, room = Math.min(...[y - h * .7, y, y + h * .7].map(Y => { const e = B.edge(Y); return Math.min(x - e[0], e[1] - x); }));
      if (w > room) out.push({ t: `${name} hangs over the blade edge.`, id: i.id, label: 'Shrink to fit', fix: () => { i.size = Math.max(1.5, +(i.size * Math.max(.3, (room - .4) / w)).toFixed(1)); i.a = Math.abs(i.a) < .08 ? 0 : i.a; } });
      else if (polys.some(P => inPoly(P, x, y) || segD(P, x, y) < Math.min(w, h) * .8)) out.push({ t: `${name} overlaps a cutout.`, id: i.id, label: 'Move clear', fix: () => { const top = Math.max(...polys.flat().map(t => t[1])); i.b = clamp((top + h + 2 - B.y0) / B.L, 0, .97); i.a = 0; } }); }
    if (i.type === 'text' && i.size < 4) out.push({ t: `${name} is ${i.size} mm tall. Strokes may vanish on a filament printer; resin is fine.`, id: i.id });
  }
  if (p.cutout !== 'none' && p.cutReach > 92) out.push({ t: 'The cutouts leave a very thin edge.', label: 'Set reach to 86%', fix: () => { p.cutReach = 86; } });
  const len = L.top - L.bottom; if (len > 250) out.push({ t: `At ${Math.round(len)} mm it is longer than most printer beds. Lay it diagonally, scale it down, or print the blade and hilt separately.` });
  return out;
}
