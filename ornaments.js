// Relief ornaments: drawn as 100x100 shapes, puffed into 3D by distance to the outline.
import { field, sdfMesh, clamp, lerp } from './geo.js';
// f: filled paths, g: carved line paths, h: holes, m: mirror everything about x=50
const petals = (n, r0, r1, w) => Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), p = (r, k) => `${(50 + c * r - s * k).toFixed(1)} ${(50 + s * r + c * k).toFixed(1)}`; return `M${p(r0, 0)} C${p(r0 + 8, w)} ${p(r1 - 8, w)} ${p(r1, 0)} C${p(r1 - 8, -w)} ${p(r0 + 8, -w)} ${p(r0, 0)}Z`; }), disc = (x, y, r) => `M${x - r} ${y} A${r} ${r} 0 1 1 ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y}Z`;
export const ORNAMENTS = {
  flower: ['Daisy', 'Flowers', { f: [...petals(8, 6, 48, 15), disc(50, 50, 13)], g: petals(8, 14, 38, 0) }],
  blossom: ['Blossom', 'Flowers', { f: [...petals(5, 2, 49, 27), disc(50, 50, 10)], g: [...petals(5, 12, 34, 0), disc(50, 50, 11)] }],
  lily: ['Starflower', 'Flowers', { f: [...petals(6, 0, 49, 12), disc(50, 50, 8)], g: petals(6, 8, 42, 0) }],
  heart: ['Heart', 'Shapes', { m: 1, f: ['M50 94 C20 68 4 52 4 30 C4 12 18 4 30 6 C42 8 48 16 50 24Z'] }],
  star5: ['Star', 'Shapes', { f: ['M50 2 L62 37 L98 38 L69 60 L80 96 L50 75 L20 96 L31 60 L2 38 L38 37Z'], g: [0, 1, 2, 3, 4].map(i => `M50 52 L${50 + 40 * Math.sin(i * 1.2566)} ${52 - 40 * Math.cos(i * 1.2566)}`) }],
  crescent: ['Crescent', 'Shapes', { f: ['M62 4 C28 2 6 26 8 54 C10 82 36 100 66 92 C46 84 34 68 34 48 C34 28 44 12 62 4Z'] }],
  stud: ['Dome stud', 'Shapes', { f: [disc(50, 50, 46)] }], diamond: ['Diamond', 'Shapes', { f: ['M50 2 L86 50 L50 98 L14 50Z'], g: ['M50 20 L72 50 L50 80 L28 50Z'] }], hexa: ['Hexagon', 'Shapes', { f: ['M50 3 L91 27 L91 73 L50 97 L9 73 L9 27Z'], g: ['M50 24 L73 37 L73 63 L50 76 L27 63 L27 37Z'] }],
  grapes: ['Granule cluster', 'Shapes', { f: [[32, 24], [50, 24], [68, 24], [41, 41], [59, 41], [32, 58], [50, 58], [68, 58], [50, 76], [23, 41], [77, 41]].map(([x, y]) => disc(x, y, 9.4)) }],
  swirl: ['Swirl', 'Shapes', { f: ['M50 50 C50 42 62 42 62 52 C62 66 40 68 36 52 C30 30 56 18 72 32 C92 50 78 86 48 86 C18 86 2 58 12 32 C4 62 22 78 46 77 C70 76 80 52 66 40 C54 31 40 40 44 52 C46 58 54 58 54 52Z'] }],
  knot: ['Trinity knot', 'Shapes', { f: [0, 1, 2].map(i => { const R = (x, y) => { const a = i * 2.0944, X = x - 50, Y = y - 54; return `${(50 + X * Math.cos(a) - Y * Math.sin(a)).toFixed(1)} ${(54 + X * Math.sin(a) + Y * Math.cos(a)).toFixed(1)}`; }; return `M${R(50, 4)} C${R(78, 26)} ${R(78, 62)} ${R(50, 78)} C${R(22, 62)} ${R(22, 26)} ${R(50, 4)}Z M${R(50, 20)} C${R(34, 34)} ${R(34, 56)} ${R(50, 66)} C${R(66, 56)} ${R(66, 34)} ${R(50, 20)}Z`; }) }],
  cat: ['Cat head', 'Beasts', { m: 1, f: ['M50 30 C42 29 36 30 32 33 L18 8 C13 20 13 34 16 46 C9 58 14 76 28 86 C36 92 44 94 50 94Z'], g: ['M22 24 L26 40', 'M27 54 Q34 47 42 56 Q34 60 27 54', 'M46 66 L50 70 L50 77 Q43 84 36 79', 'M33 73 L14 69', 'M33 77 L15 79', 'M44 34 L46 46'] }],
  wolf: ['Wolf head', 'Beasts', { m: 1, f: ['M50 26 L38 24 L24 4 C18 16 17 28 20 40 L8 56 L19 56 L14 70 L27 68 L30 80 L40 84 L50 97Z'], g: ['M27 16 L30 32', 'M28 46 L42 52 L36 56Z', 'M40 60 L42 80 L50 84', 'M45 84 L50 89', 'M50 30 L46 50'] }],
  dragon: ['Dragon head', 'Beasts', { m: 1, f: ['M50 24 L40 20 C32 14 28 8 28 0 C18 10 18 24 27 32 L8 28 L19 42 L4 46 L18 54 L8 66 L25 64 L30 78 L38 92 L50 99Z'], g: ['M30 46 L44 54 L36 57Z', 'M40 64 L42 88', 'M46 84 L48 91', 'M50 22 L45 34 L50 46', 'M14 46 L26 50', 'M17 62 L28 58'] }],
  raven: ['Raven', 'Beasts', { f: ['M8 34 L26 22 C34 12 48 14 52 26 C62 34 78 44 96 78 L78 72 L84 90 L68 78 L62 94 L54 78 C36 76 26 60 28 38Z'], g: ['M30 28 L34 28', 'M46 40 C54 52 68 62 84 70', 'M42 50 C50 62 60 70 72 76', 'M10 34 L28 33'] }],
  skull: ['Skull', 'Dark', { m: 1, f: ['M50 6 C24 6 12 24 14 44 C15 56 22 60 26 66 L28 80 L34 80 L34 92 L50 94Z'], h: ['M24 44 C26 36 40 38 43 46 C44 56 28 62 24 52Z', 'M50 56 L44 68 L50 67Z'], g: ['M42 80 L42 92', 'M50 78 L50 94', 'M34 80 L50 80'] }],
  eye: ['Serpent eye', 'Dark', { f: ['M2 52 C18 22 40 14 52 16 C72 18 88 34 98 46 C86 74 66 84 50 84 C30 84 14 70 2 52Z'], g: ['M14 52 C28 32 42 28 51 28 C66 29 78 38 86 48 C76 66 62 73 50 73 C34 73 22 62 14 52Z', 'M50 32 C44 44 44 58 50 70 C56 58 56 44 50 32Z', 'M30 50 C30 38 40 30 50 30', 'M70 50 C70 62 60 70 50 70'] }],
  jaws: ['Fanged jaws', 'Dark', { m: 1, f: ['M50 8 C26 8 8 24 8 50 C8 76 26 94 50 94Z'], h: ['M50 30 L45 42 L38 32 L32 50 L25 40 L23 52 L27 64 L32 54 L38 70 L44 60 L50 72Z'], g: ['M16 36 C22 24 34 18 50 18', 'M16 68 C22 80 34 86 50 86'] }],
  bat: ['Bat wing', 'Dark', { f: ['M10 90 C10 50 30 16 92 6 C84 18 84 26 90 38 C76 38 70 44 70 58 C58 56 50 62 46 76 C34 72 22 78 10 90Z'], g: ['M12 86 C22 50 50 24 88 10', 'M34 42 L88 36', 'M30 46 L68 56', 'M24 54 L45 73'] }],
  oak: ['Oak leaf', 'Nature', { m: 1, f: ['M50 2 C42 2 38 8 41 15 C31 11 25 20 33 28 C20 25 15 36 27 42 C14 43 14 56 27 58 C20 64 27 74 36 70 C36 78 44 80 48 82 L47 98 L50 98Z'], g: ['M50 10 L50 96', 'M50 34 L36 24', 'M50 50 L30 42', 'M50 66 L32 60'] }],
  ivy: ['Ivy leaf', 'Nature', { m: 1, f: ['M50 2 C44 14 38 24 36 32 C26 28 14 28 4 34 C10 42 14 48 16 54 C12 62 12 72 18 82 C30 82 42 76 48 70 L46 98 L50 98Z'], g: ['M50 12 L50 94', 'M50 64 L12 38', 'M50 68 L22 76'] }],
  tree: ['World tree', 'Nature', { m: 1, f: ['M50 4 C40 2 34 8 34 12 C24 8 16 16 19 24 C8 26 6 38 14 44 C10 54 22 62 30 57 C34 62 42 62 44 58 L44 78 C38 86 28 88 20 94 C32 94 42 92 50 88Z'], g: ['M50 90 L50 30', 'M50 52 L32 36', 'M50 42 L38 20', 'M36 48 L20 40'] }],
  rose: ['Rose', 'Nature', { f: ['M50 4 C64 0 76 10 76 20 C92 22 98 40 90 52 C96 68 84 82 70 82 C62 96 40 96 32 82 C16 84 4 68 11 53 C2 40 10 22 25 21 C26 8 38 0 50 4Z'], g: ['M50 40 C58 38 62 48 54 54 C44 60 36 50 40 40 C44 28 62 28 68 40 C74 56 60 70 46 66 C28 62 24 42 32 30', 'M32 30 C40 18 62 16 72 28', 'M70 42 C82 46 80 64 66 72', 'M28 54 C24 68 40 80 54 76'] }],
  shell: ['Scallop shell', 'Sea', { m: 1, f: ['M50 6 C38 4 30 10 28 13 C16 14 9 26 9 32 C2 44 8 58 16 66 C26 76 36 80 40 84 L34 94 L50 95Z'], g: ['M50 84 L50 12', 'M46 84 L30 20', 'M43 83 L14 38', 'M41 82 L14 60'] }],
  koi: ['Koi', 'Sea', { f: ['M10 58 C16 36 38 20 62 26 C72 28 78 34 80 38 L98 16 C98 34 96 42 88 50 C92 58 94 68 90 84 C84 72 76 64 70 62 C56 78 28 80 10 58Z', 'M40 28 L58 8 L64 30Z', 'M38 68 L36 92 L54 72Z'], g: ['M30 38 C38 48 38 60 30 70', 'M20 52 L22 53', 'M46 36 C52 46 52 56 46 66', 'M58 34 C64 44 64 52 58 62', 'M82 44 L96 26', 'M82 50 L90 74'] }],
  wave: ['Tentacle', 'Sea', { f: ['M20 98 C10 70 20 46 40 34 C54 26 72 34 70 50 C68 62 52 62 52 52 C52 46 58 45 60 48 C60 42 50 40 46 48 C40 62 58 74 72 68 C90 60 90 32 72 18 C50 2 14 14 6 44 C2 62 4 84 8 98Z'], g: ['M15 92 C8 62 20 34 46 24 C66 20 82 34 78 52', 'M12 76 L6 76', 'M14 58 L6 56', 'M22 42 L14 36', 'M36 28 L32 18'] }],
  fleur: ['Fleur-de-lis', 'Heraldry', { m: 1, f: ['M50 2 C42 14 36 26 40 42 C42 50 44 54 44 60 L38 60 C40 48 34 34 22 34 C8 34 4 50 12 60 C14 52 22 50 26 58 L26 60 L26 68 L42 68 C42 80 36 84 32 86 C40 88 46 92 50 98Z'], g: ['M30 64 L50 64', 'M50 14 L50 56', 'M14 52 C14 42 26 42 32 58'] }],
  crown: ['Crown', 'Heraldry', { m: 1, f: ['M50 14 L40 46 L24 22 L22 50 L6 34 L16 84 L50 88Z'], g: ['M17 70 L50 74', 'M30 78 L34 79'] }],
  shield: ['Crest', 'Heraldry', { m: 1, f: ['M50 4 C38 12 24 12 12 8 C10 48 20 78 50 98Z'], g: ['M50 16 C40 22 30 22 21 20 C20 50 28 72 50 86', 'M50 20 L50 84', 'M22 46 L50 46'] }],
  flame: ['Flame sigil', 'Arcane', { f: ['M52 2 C58 22 84 34 80 64 C78 84 64 96 50 96 C32 96 18 82 20 62 C21 50 30 44 32 32 C40 38 42 44 42 50 C52 40 56 22 52 2Z'], h: ['M52 52 C56 62 66 64 64 76 C62 84 56 88 50 88 C42 88 36 80 38 72 C42 74 44 74 46 72 C50 66 52 60 52 52Z'], g: ['M28 62 C28 54 34 50 35 44', 'M72 66 C72 50 62 40 58 30'] }],
  moon: ['Moon and star', 'Arcane', { f: ['M60 4 C26 0 4 26 6 54 C8 82 34 100 62 94 C44 86 32 70 32 50 C32 30 42 12 60 4Z', 'M70 26 L76 42 L94 42 L80 53 L86 70 L70 60 L54 70 L60 53 L46 42 L64 42Z'], g: ['M44 12 C22 24 18 56 30 76', 'M70 32 L70 56'] }],
  star: ['Arcane star', 'Arcane', { f: ['M50 0 L60 30 L85 15 L70 40 L100 50 L70 60 L85 85 L60 70 L50 100 L40 70 L15 85 L30 60 L0 50 L30 40 L15 15 L40 30Z'], g: ['M50 10 L50 90', 'M10 50 L90 50', 'M50 36 C70 36 70 64 50 64 C30 64 30 36 50 36Z'] }],
  feather: ['Wing', 'Beasts', { f: ['M6 88 C2 50 20 14 92 4 C90 16 84 22 76 26 L90 26 C86 38 76 42 68 42 L80 46 C74 56 62 58 54 56 L64 62 C52 74 30 70 6 88Z'], g: ['M12 78 C18 48 40 26 86 10', 'M36 36 L78 26', 'M28 46 L68 43', 'M22 56 L54 57'] }]
};
const cache = {};
function raster(d) {
  const S = 100, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true });
  const each = (l, fn) => { for (const p of l || []) { const q = new Path2D(p); fn(q); if (d.m) { x.save(); x.translate(100, 0); x.scale(-1, 1); fn(q); x.restore(); } } };
  const read = () => { const a = x.getImageData(0, 0, S, S).data, o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = a[i * 4] / 255; return o; };
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.fillStyle = '#fff'; each(d.f, q => x.fill(q)); if (d.m) { x.fillRect(49, 0, 0, 0); }
  x.fillStyle = '#000'; each(d.h, q => x.fill(q)); const mask = read();
  x.fillRect(0, 0, S, S); x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = 3.4; each(d.g, q => x.stroke(q)); const groove = read();
  const dist = t => { const o = new Float32Array(S * S), W = 1e6, r = 14; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * S + i; if ((mask[k] > .5) !== t) { o[k] = 0; continue; } let m = W; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const u = i + a, v = j + b, inside = u >= 0 && v >= 0 && u < S && v < S && mask[v * S + u] > .5; if (inside !== t) { const q = a * a + b * b; if (q < m) m = q; } } o[k] = Math.min(r, Math.sqrt(m)) - .5; } return o; };
  const a = dist(true), b = dist(false), sd = new Float32Array(S * S); for (let i = 0; i < sd.length; i++) sd[i] = mask[i] > .5 ? -a[i] : b[i];
  return { S, sd, groove };
}
// Returns a relief about 100 units wide, face up +z, base sunk below z=0
export function ornament(kind) {
  if (cache[kind]) return cache[kind].clone();
  const { S, sd, groove } = raster(ORNAMENTS[kind][2]);
  const samp = (a, x, y) => { x = clamp(x + 49.5, 0, S - 1.01); y = clamp(49.5 - y, 0, S - 1.01); const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * S + i; return lerp(lerp(a[k], a[k + 1], u), lerp(a[k + S], a[k + S + 1], u), v); };
  const f = (x, y, z) => { const d = samp(sd, x, y), t = clamp(-d / 13), h = 4 + 11 * Math.sqrt(1 - (1 - t) * (1 - t)) - 4.5 * samp(groove, x, y); return Math.max(d, (z - h) * .8, -z - 14); };
  const g = sdfMesh([field(f, [-50, -50, -14], [50, 50, 15])], 1.35);
  return (cache[kind] = g).clone();
}
