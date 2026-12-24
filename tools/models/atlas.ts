import sharp from 'sharp';
import { hash2, valueNoise, clamp } from '../../shared/src/math';

/**
 * Shared 2048px atlas for every prop, weapon and soldier, tinted by vertex colour.
 * Surfaces seen up close get 512px cells, battlefield props 256px. Units below are 256px.
 */
const L = {
  cloth: [0, 0, 2], webbing: [2, 0, 2], leather: [4, 0, 2], skin: [6, 0, 2], blued: [0, 2, 2], steel: [2, 2, 2], stock: [4, 2, 2], face: [6, 2, 2],
  paint: [0, 4, 2], rust: [2, 4, 1], leaf: [3, 4, 1], twig: [2, 5, 1], bark: [3, 5, 1], plank: [4, 4, 1], rock: [5, 4, 1], straw: [4, 5, 1], needle: [5, 5, 1], plain: [6, 4, 1], bakelite: [7, 4, 1], sole: [6, 5, 1], brass: [7, 5, 1],
} as const;
export type Cell = keyof typeof L;
export const ATLAS = 2048;
/** Cell rectangle in 0..1 atlas space. */
export const cellRect = (c: Cell) => { const [x, y, s] = L[c]; return { x: x / 8, y: y / 8, s: s / 8 }; };

const f = (x: number, y: number, s: number, o = 4) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { v += valueNoise(x, y, s + i) * a; n += a; a *= 0.5; x *= 2; y *= 2; } return v / n; };
const st = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bmp = (v: number, c: number, w: number) => { const t = Math.abs(v - c) / w; return t >= 1 ? 0 : (1 - t * t) ** 2; };
type Rgb = [number, number, number];
interface Px { c: number | Rgb; a?: number; r: number; m?: number; h: number; }
const lerp3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Painted face, unwrapped around the head: u is the angle from the back, v the height from collar to crown. */
export const FACE = { y0: 1.47, y1: 1.775 };
function face(u: number, v: number): Px {
  const ang = (u - 0.5) * Math.PI * 2, y = FACE.y1 + (FACE.y0 - FACE.y1) * v, ax = Math.abs(ang), x = Math.sin(ang) * 0.088, sx = Math.abs(x), front = st(1.5, 1.0, ax), mott = f(u * 14, v * 14, 60), pore = f(u * 150, v * 150, 61, 2);
  let c: Rgb = lerp3([0.8, 0.56, 0.43], [0.7, 0.45, 0.34], mott * 0.8), h = 0.55 + pore * 0.07, r = 0.56 + pore * 0.14;
  const flush = front * (bmp(sx, 0.05, 0.03) * bmp(y, 1.615, 0.032) * 0.6 + bmp(x, 0, 0.017) * bmp(y, 1.617, 0.02) * 0.75) + bmp(ax, 1.62, 0.3) * bmp(y, 1.64, 0.05) * 0.55; c = lerp3(c, [0.72, 0.33, 0.25], flush * 0.42);
  // Tired eyes: shaded lids and bags, then brows drawn hair by hair.
  const ex = sx - 0.031, ey = y - 1.6455, lid = Math.hypot(ex / 0.021, ey / 0.0135); c = lerp3(c, [0.42, 0.25, 0.2], front * st(1.35, 0.55, lid) * 0.6); c = lerp3(c, [0.5, 0.32, 0.28], front * bmp(ex, 0, 0.018) * bmp(ey, -0.0155, 0.0065) * 0.45); c = lerp3(c, [0.12, 0.07, 0.05], front * st(0.0021, 0.0008, Math.abs(ey - 0.0062 + ex * ex * 14)) * st(0.0175, 0.0145, Math.abs(ex)) * 0.85);
  const by = 1.6655 + 0.0035 - (sx - 0.034) ** 2 * 9, hair = f(u * 260 + v * 90, v * 60, 62, 2), brow = front * st(0.0062, 0.0025, Math.abs(y - by) * (1 + st(0.03, 0.055, sx))) * st(0.009, 0.014, sx) * st(0.058, 0.048, sx) * st(0.25, 0.5, hair); c = lerp3(c, [0.17, 0.105, 0.07], brow * 0.92); h += brow * 0.12;
  // Stubble on the jaw, lip and chin, thinning towards the cheeks.
  const beard = front * st(1.632, 1.578, y + st(0.018, 0.06, sx) * -0.014) * st(1.512, 1.545, y) * (1 - bmp(x, 0, 0.026) * bmp(y, 1.5885, 0.0095)) + st(0.9, 1.3, ax) * st(1.75, 1.45, ax) * bmp(y, 1.61, 0.045) * 0.7, dots = st(0.52, 0.72, f(u * 330, v * 330, 63, 1)); c = lerp3(c, [0.36, 0.28, 0.25], clamp(beard, 0, 1) * (0.2 + dots * 0.3)); h += beard * dots * 0.1;
  const lipU = front * bmp(x, 0, 0.0255) ** 0.4 * st(0.0052, 0.002, Math.abs(y - 1.5925 - bmp(sx, 0.006, 0.006) * 0.0016)), lipL = front * bmp(x, 0, 0.023) ** 0.4 * st(0.0062, 0.0025, Math.abs(y - 1.5835)); c = lerp3(c, [0.55, 0.27, 0.23], Math.max(lipU * 0.75, lipL * 0.62)); if (lipL + lipU > 0.3) r -= 0.12; c = lerp3(c, [0.2, 0.08, 0.07], front * st(0.0016, 0.0004, Math.abs(y - 1.5886)) * st(0.026, 0.021, sx) * 0.9);
  c = lerp3(c, [0.24, 0.12, 0.1], front * Math.max(st(0.0052, 0.002, Math.hypot(sx - 0.0085, (y - 1.6085) * 1.5)), 0) * 0.8); h -= front * (st(0.0014, 0.0004, Math.abs(y - (1.606 - (sx - 0.018) * 0.95))) * st(0.018, 0.022, sx) * st(0.036, 0.03, sx) * 0.22 + st(0.0011, 0.0003, Math.abs(((y * 1000) % 9) / 1000 - 0.0045)) * bmp(y, 1.69, 0.016) * st(0.05, 0.035, sx) * 0.12);
  // Cropped hair at the temples and nape.
  const line = 1.692 - st(0.8, 1.25, ax) * 0.055 - st(1.5, 1.9, ax) * 0.055, scalp = st(line - 0.006, line + 0.004, y + (f(u * 90, v * 90, 64, 2) - 0.5) * 0.012), strand = f(u * 300, v * 34, 65, 3); c = lerp3(c, lerp3([0.09, 0.06, 0.045], [0.26, 0.17, 0.11], strand), scalp * 0.96); if (scalp > 0.4) { h = 0.45 + strand * 0.5; r = 0.78; }
  const dirt = st(0.58, 0.78, f(u * 7, v * 7, 66, 5)); c = lerp3(c, [0.32, 0.24, 0.18], dirt * 0.32 * (1 - scalp)); const neck = st(1.535, 1.5, y); c = lerp3(c, [0.6, 0.38, 0.29], neck * 0.4); return { c, r, h };
}

const shade: Record<Cell, (u: number, v: number) => Px> = {
  // Wool serge: twill lines, nap, faint mud and wear.
  cloth: (u, v) => { const tw = Math.sin((u * 0.8 + v) * 640), nap = f(u * 130, v * 130, 21, 3), wear = f(u * 5, v * 5, 1, 5), crease = Math.abs(f(u * 7 + 3, v * 4, 22, 3) - 0.5); return { c: 0.8 + tw * 0.035 + (nap - 0.5) * 0.26 + (wear - 0.5) * 0.34 - st(0.03, 0, crease) * 0.07, r: 0.96, h: 0.5 + tw * 0.09 + nap * 0.25 + st(0.09, 0, crease) * -0.3 }; },
  webbing: (u, v) => { const a = Math.sin(u * 420), b = Math.sin(v * 210 + (a > 0 ? 1.57 : 0)), n = f(u * 60, v * 60, 2, 3); return { c: 0.82 + a * b * 0.03 + (n - 0.5) * 0.24 + (f(u * 6, v * 6, 23) - 0.5) * 0.25, r: 0.93, h: 0.5 + b * 0.13 + a * 0.06 + n * 0.2 }; },
  leather: (u, v) => { const g = f(u * 70, v * 70, 3, 3), big = f(u * 6, v * 6, 4, 5), cr = Math.abs(f(u * 13, v * 9, 24, 4) - 0.5), k = st(0.008, 0, cr) * st(0.45, 0.6, f(u * 8, v * 8, 37, 3)), scuff = st(0.62, 0.8, big); return { c: lerp3([0.8, 0.78, 0.76], [1.05, 0.97, 0.88], scuff * 0.4 + g * 0.25).map((q) => q * (1 - k * 0.16)) as Rgb, r: 0.4 + g * 0.2 + scuff * 0.25, h: 0.5 + g * 0.3 - k * 0.2 }; },
  skin: (u, v) => { const m = f(u * 9, v * 9, 5, 4), p = f(u * 110, v * 110, 25, 2), ln = Math.abs(f(u * 26, v * 70, 26, 3) - 0.5), vein = st(0.018, 0, Math.abs(f(u * 4 + 7, v * 3, 27, 3) - 0.5)); return { c: lerp3(lerp3([0.98, 0.93, 0.9], [0.9, 0.76, 0.7], m), [0.72, 0.76, 0.78], vein * 0.16).map((q) => q * (0.95 + p * 0.1 - st(0.02, 0, ln) * 0.07)) as Rgb, r: 0.5 + p * 0.16, h: 0.5 + p * 0.16 - st(0.035, 0, ln) * 0.24 + vein * 0.12 }; },
  // Blued steel: deep polish, hairline scratches, bright wear where it is handled.
  blued: (u, v) => { const s = f(u * 4, v * 260, 6, 2), w = f(u * 5, v * 5, 7, 5), scr = st(0.012, 0, Math.abs(f(u * 9 + v * 3, v * 40, 28, 2) - 0.5)) * st(0.45, 0.6, w), worn = st(0.66, 0.9, w); return { c: lerp3([0.78, 0.79, 0.82], [1.15, 1.12, 1.06], worn * 0.4 + scr * 0.35).map((q) => q * (0.88 + s * 0.2)) as Rgb, r: 0.27 + s * 0.13 + w * 0.13 - worn * 0.05, m: 0.96, h: 0.5 + s * 0.06 - scr * 0.12 }; },
  // Parkerised and machined parts: matt, fine grained.
  steel: (u, v) => { const g = f(u * 170, v * 170, 30, 2), w = f(u * 6, v * 6, 31, 5), worn = st(0.66, 0.92, w); return { c: lerp3([0.82, 0.84, 0.83], [1.15, 1.13, 1.08], worn * 0.5).map((q) => q * (0.86 + g * 0.24)) as Rgb, r: 0.5 + g * 0.16 - worn * 0.16, m: 0.92, h: 0.5 + g * 0.16 }; },
  // Oiled walnut: long figure along u, pores, dents and darkened handling marks.
  stock: (u, v) => { const wob = f(u * 2.4, v * 3, 8, 3) * 0.22, fig = f(u * 2.2, (v + wob) * 15, 9, 4), line = Math.sin((v + wob * 1.6) * 88 + f(u * 5, v * 7, 32) * 5) * 0.5 + 0.5, pore = st(0.6, 0.78, f(u * 26, v * 330, 33, 2)), dent = st(0.68, 0.8, f(u * 9, v * 9, 34, 4)), oil = f(u * 4, v * 4, 35, 4); return { c: lerp3(lerp3([0.62, 0.5, 0.42], [1.18, 1.02, 0.86], fig), [0.55, 0.42, 0.35], line * 0.34).map((q) => q * (0.94 - pore * 0.26 - dent * 0.14 - st(0.55, 0.75, oil) * 0.16)) as Rgb, r: 0.36 + fig * 0.1 + pore * 0.2 + dent * 0.14, h: 0.6 - pore * 0.3 - dent * 0.18 + fig * 0.07 }; },
  face,
  paint: (u, v) => { const c = f(u * 11, v * 11, 10, 5), s = f(u * 70, v * 70, 11, 2), chip = st(0.665, 0.69, c), dust = f(u * 5, v * 5, 36, 4); return { c: lerp3([0.8 + s * 0.14, 0.8 + s * 0.14, 0.78 + s * 0.13], [0.62, 0.44, 0.32], chip).map((q) => q * (0.88 + dust * 0.22)) as Rgb, r: 0.72 + s * 0.12, m: chip * 0.3, h: 0.55 + s * 0.14 - chip * 0.22 }; },
  rust: (u, v) => { const n = f(u * 8, v * 8, 12, 5), g = f(u * 40, v * 40, 13); return { c: lerp3([0.62, 0.55, 0.5], [0.95, 0.62, 0.42], n).map((q) => q * (0.75 + g * 0.4)) as Rgb, r: 0.9, m: 0.15, h: n * 0.6 + g * 0.3 }; },
  leaf: (u, v) => { let best = 9, id = 0; for (let i = 0; i < 46; i++) { const a = hash2(i, 1, 3) * 6.283, r = Math.sqrt(hash2(i, 2, 3)) * 0.39, x = u - 0.5 - Math.cos(a) * r, y = v - 0.5 - Math.sin(a) * r, t = hash2(i, 3, 3) * 6.283, p = (x * Math.cos(t) + y * Math.sin(t)) / 0.085, q = (-x * Math.sin(t) + y * Math.cos(t)) / 0.045, d = p * p + q * q; if (d < best) { best = d; id = i; } } return { c: 0.5 + hash2(id, 9, 1) * 0.5 - Math.min(best, 1) * 0.12, a: best < 1 ? 1 : 0, r: 0.85, h: 0.5 }; },
  twig: (u, v) => { let a = 0; const seg = (x0: number, y0: number, x1: number, y1: number, w: number) => { const dx = x1 - x0, dy = y1 - y0, t = clamp(((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy), 0, 1); if (Math.hypot(u - x0 - dx * t, v - y0 - dy * t) < w * (1.25 - t)) a = 1; }, grow = (x: number, y: number, g: number, l: number, w: number, d: number, s: number) => { const x1 = x + Math.cos(g) * l, y1 = y + Math.sin(g) * l; seg(x, y, x1, y1, w); if (d > 0) for (let i = 0; i < 3; i++) grow(x + (x1 - x) * (0.45 + i * 0.27), y + (y1 - y) * (0.45 + i * 0.27), g + (hash2(s, i, 4) - 0.5) * 1.9, l * 0.62, w * 0.62, d - 1, s * 3 + i + 1); }; grow(0.5, 0.02, Math.PI / 2, 0.42, 0.013, 3, 1); grow(0.46, 0.02, 1.95, 0.36, 0.011, 3, 7); grow(0.54, 0.02, 1.15, 0.36, 0.011, 3, 11); return { c: 0.75, a, r: 0.95, h: 0.5 }; },
  bark: (u, v) => { const n = f(u * 22, v * 5, 14); return { c: 0.42 + n * 0.75, r: 0.97, h: n }; },
  plank: (u, v) => { const p = Math.floor(u * 5), e = Math.min(u * 5 - p, 1 - u * 5 + p), g = f(u * 50, v * 3 + p * 7, 15, 3); return { c: (0.5 + g * 0.5 + (hash2(p, 1, 2) - 0.5) * 0.25) * (e < 0.035 ? 0.35 : 1), r: 0.9, h: (e < 0.035 ? 0 : 0.6) + g * 0.3 }; },
  rock: (u, v) => { const n = f(u * 10, v * 10, 16, 5); return { c: 0.45 + n * 0.75, r: 0.95, h: n }; },
  straw: (u, v) => { const a = f(u * 70, v * 6, 17, 2), b = f(u * 6, v * 70, 18, 2); return { c: 0.45 + a * 0.35 + b * 0.35, r: 0.97, h: (a + b) / 2 }; },
  needle: (u, v) => { const n = f(u * 26, v * 26, 19, 3), e = Math.min(u, 1 - u, v, 1 - v) * 9; return { c: 0.35 + n * 0.9, a: n + clamp(e, 0, 1) * 0.35 > 0.62 ? 1 : 0, r: 0.95, h: 0.5 }; },
  plain: (u, v) => ({ c: 0.9 + (f(u * 12, v * 12, 20) - 0.5) * 0.2, r: 0.8, h: 0.5 }),
  bakelite: (u, v) => { const n = f(u * 5 + f(u * 3, v * 3, 40) * 2, v * 9, 41, 4), s = f(u * 90, v * 90, 42, 2); return { c: lerp3([0.7, 0.62, 0.58], [1.15, 1, 0.9], n), r: 0.34 + s * 0.2, h: 0.5 + s * 0.08 }; },
  sole: (u, v) => { const n = f(u * 30, v * 30, 43); return { c: 0.6 + n * 0.5, r: 0.95, h: n }; },
  brass: (u, v) => { const n = f(u * 20, v * 20, 44); return { c: 0.8 + n * 0.3, r: 0.3 + n * 0.2, m: 1, h: 0.5 }; },
};
const BUMP: Partial<Record<Cell, number>> = { cloth: 2.2, webbing: 2.4, leather: 2.2, skin: 1.5, face: 1.6, blued: 0.8, steel: 1, stock: 1.4, paint: 1.5, bark: 3, rock: 3, plank: 2.5, straw: 3, rust: 2 };

export async function buildAtlas(): Promise<{ color: Uint8Array; orm: Uint8Array; normal: Uint8Array }> {
  const N = ATLAS, c = Buffer.alloc(N * N * 4, 255), o = Buffer.alloc(N * N * 3, 200), nm = Buffer.alloc(N * N * 3), b = (v: number) => clamp(Math.round(v * 255), 0, 255); for (let i = 0; i < N * N; i++) nm.set([128, 128, 255], i * 3);
  for (const cell of Object.keys(L) as Cell[]) {
    const [cx, cy, cs] = L[cell], S = cs * 256, h = new Float32Array(S * S), k = BUMP[cell] ?? 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const p = shade[cell]((x + 0.5) / S, (y + 0.5) / S), rgb = typeof p.c === 'number' ? [p.c, p.c, p.c] : p.c, i = (cy * 256 + y) * N + cx * 256 + x; c.set([b(rgb[0]), b(rgb[1]), b(rgb[2]), b(p.a ?? 1)], i * 4); o.set([255, b(p.r), b(p.m ?? 0)], i * 3); h[y * S + x] = p.h; }
    if (k) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const g = (a: number, d: number) => h[clamp(d, 0, S - 1) * S + clamp(a, 0, S - 1)], dx = (g(x - 1, y) - g(x + 1, y)) * k, dy = (g(x, y - 1) - g(x, y + 1)) * k, l = 1 / Math.hypot(dx, dy, 1); nm.set([b(dx * l * 0.5 + 0.5), b(0.5 - dy * l * 0.5), b(l * 0.5 + 0.5)], ((cy * 256 + y) * N + cx * 256 + x) * 3); }
  }
  const webp = (d: Buffer, channels: 3 | 4, quality: number) => sharp(d, { raw: { width: N, height: N, channels } }).webp({ quality, alphaQuality: 90, effort: 5 }).toBuffer();
  return { color: await webp(c, 4, 86), orm: await webp(o, 3, 80), normal: await webp(nm, 3, 88) };
}
