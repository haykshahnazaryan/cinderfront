import { deflateSync } from 'node:zlib';
import { hash2, valueNoise, clamp } from '../../shared/src/math';

/** Shared 1024px atlas for every prop, weapon and soldier: 4x4 cells, tinted by vertex colour. */
export const CELL = {
  cloth: 0, webbing: 1, leather: 2, skin: 3, steel: 4, stock: 5, paint: 6, rust: 7,
  leaf: 8, twig: 9, bark: 10, plank: 11, rock: 12, straw: 13, needle: 14, plain: 15,
} as const;
export type Cell = keyof typeof CELL;
export const ATLAS = 1024, GRID = 4;

const f = (x: number, y: number, s: number, o = 4) => { let v = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { v += valueNoise(x, y, s + i) * a; n += a; a *= 0.5; x *= 2; y *= 2; } return v / n; };
type Px = [lum: number, alpha: number, rough: number, metal: number, warm?: number];

const shade: Record<Cell, (u: number, v: number) => Px> = {
  cloth: (u, v) => [0.8 + 0.035 * Math.sin((u + v) * 700) + (f(u * 60, v * 60, 21, 2) - 0.5) * 0.16 + (f(u * 7, v * 7, 1) - 0.5) * 0.36, 1, 0.97, 0],
  webbing: (u, v) => [0.8 + 0.07 * Math.sin(u * 400) * Math.sin(v * 400) + (f(u * 12, v * 12, 2) - 0.5) * 0.34, 1, 0.95, 0],
  leather: (u, v) => [0.7 + (f(u * 26, v * 26, 3) - 0.5) * 0.5 + (f(u * 4, v * 4, 4) - 0.5) * 0.3, 1, 0.58, 0],
  skin: (u, v) => [0.9 + (f(u * 20, v * 20, 5) - 0.5) * 0.14, 1, 0.72, 0],
  steel: (u, v) => { const s = f(u * 90, v * 3, 6, 2), w = f(u * 7, v * 7, 7); return [0.62 + s * 0.25 + (w > 0.66 ? 0.22 : 0), 1, 0.36 + w * 0.22, 0.85]; },
  stock: (u, v) => { const g = f(u * 5 + f(u * 2, v * 6, 8) * 1.4, v * 46, 9); return [0.55 + g * 0.6, 1, 0.55, 0]; },
  paint: (u, v) => { const c = f(u * 14, v * 14, 10), s = f(u * 60, v * 5, 11, 2); return c > 0.7 ? [0.52, 1, 0.8, 0.3, 0.5] : [0.78 + s * 0.2, 1, 0.68, 0.25]; },
  rust: (u, v) => { const n = f(u * 8, v * 8, 12, 5), g = f(u * 40, v * 40, 13); return [0.45 + n * 0.5 + g * 0.25, 1, 0.9, 0.2, n > 0.5 ? 0.8 : 0.1]; },
  leaf: (u, v) => {
    let best = 9, id = 0;
    for (let i = 0; i < 46; i++) {
      const a = hash2(i, 1, 3) * 6.283, r = Math.sqrt(hash2(i, 2, 3)) * 0.39, x = u - 0.5 - Math.cos(a) * r, y = v - 0.5 - Math.sin(a) * r;
      const t = hash2(i, 3, 3) * 6.283, p = (x * Math.cos(t) + y * Math.sin(t)) / 0.085, q = (-x * Math.sin(t) + y * Math.cos(t)) / 0.045;
      const d = p * p + q * q; if (d < best) { best = d; id = i; }
    }
    return [0.5 + hash2(id, 9, 1) * 0.5 - Math.min(best, 1) * 0.12, best < 1 ? 1 : 0, 0.9, 0];
  },
  twig: (u, v) => {
    let a = 0;
    const seg = (x0: number, y0: number, x1: number, y1: number, w: number) => {
      const dx = x1 - x0, dy = y1 - y0, t = clamp(((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy), 0, 1);
      if (Math.hypot(u - x0 - dx * t, v - y0 - dy * t) < w * (1.25 - t)) a = 1;
    };
    const grow = (x: number, y: number, ang: number, len: number, w: number, d: number, s: number) => {
      const x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len; seg(x, y, x1, y1, w);
      if (d > 0) for (let i = 0; i < 3; i++) grow(x + (x1 - x) * (0.45 + i * 0.27), y + (y1 - y) * (0.45 + i * 0.27), ang + (hash2(s, i, 4) - 0.5) * 1.9, len * 0.62, w * 0.62, d - 1, s * 3 + i + 1);
    };
    grow(0.5, 0.02, Math.PI / 2, 0.42, 0.013, 3, 1); grow(0.46, 0.02, 1.95, 0.36, 0.011, 3, 7); grow(0.54, 0.02, 1.15, 0.36, 0.011, 3, 11);
    return [0.75, a, 0.95, 0];
  },
  bark: (u, v) => [0.42 + f(u * 22, v * 5, 14) * 0.75, 1, 0.97, 0],
  plank: (u, v) => { const p = Math.floor(u * 5), e = Math.min(u * 5 - p, 1 - u * 5 + p); return [(0.5 + f(u * 50, v * 3 + p * 7, 15, 3) * 0.5 + (hash2(p, 1, 2) - 0.5) * 0.25) * (e < 0.035 ? 0.35 : 1), 1, 0.9, 0]; },
  rock: (u, v) => [0.45 + f(u * 10, v * 10, 16, 5) * 0.75, 1, 0.95, 0],
  straw: (u, v) => [0.45 + f(u * 70, v * 6, 17, 2) * 0.35 + f(u * 6, v * 70, 18, 2) * 0.35, 1, 0.97, 0],
  needle: (u, v) => { const n = f(u * 26, v * 26, 19, 3), e = Math.min(u, 1 - u, v, 1 - v) * 9; return [0.35 + n * 0.9, n + clamp(e, 0, 1) * 0.35 > 0.62 ? 1 : 0, 0.95, 0]; },
  plain: (u, v) => [0.9 + (f(u * 12, v * 12, 20) - 0.5) * 0.2, 1, 0.8, 0],
};

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePng(w: number, h: number, rgba: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]);
}

export function buildAtlas(): { color: Uint8Array; orm: Uint8Array } {
  const c = new Uint8Array(ATLAS * ATLAS * 4), o = new Uint8Array(ATLAS * ATLAS * 4), s = ATLAS / GRID;
  const cells = Object.keys(CELL) as Cell[], b = (v: number) => clamp(Math.round(v * 255), 0, 255);
  for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) {
    const cx = Math.floor(x / s), cy = Math.floor(y / s), [l, a, r, m, w = 0] = shade[cells[cy * GRID + cx]]((x % s) / s, (y % s) / s), i = (y * ATLAS + x) * 4;
    c.set([b(l * (1 + w * 0.25)), b(l * (1 - w * 0.12)), b(l * (1 - w * 0.4)), a * 255], i); o.set([255, b(r), b(m), 255], i);
  }
  return { color: encodePng(ATLAS, ATLAS, c), orm: encodePng(ATLAS, ATLAS, o) };
}
