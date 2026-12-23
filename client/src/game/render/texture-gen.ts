import { clamp, hash2, lerp } from '@cf/shared/math';
import type { GroundLayer, MaterialId } from '@cf/maps';

export type LayerId = MaterialId | GroundLayer;
type Rgb = [number, number, number];
interface Texel { c: Rgb; h: number; r: number; }
type Shader = (u: number, v: number) => Texel;

/** Periodic value noise: `p` cells per tile, so every texture repeats without seams. */
function pn(u: number, v: number, p: number, seed: number): number {
  const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const w = (a: number) => ((a % p) + p) % p;
  const s = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy);
  const a = hash2(w(xi), w(yi), seed), b = hash2(w(xi + 1), w(yi), seed), c = hash2(w(xi), w(yi + 1), seed), d = hash2(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t;
}
const pf = (u: number, v: number, p: number, seed: number, oct = 4) => {
  let sum = 0, amp = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { sum += pn(u, v, p, seed + i * 13) * amp; n += amp; amp *= 0.55; p *= 2; }
  return sum / n;
};
/** Periodic Worley noise: distance to the nearest and second-nearest cell point plus the cell id. */
function worley(u: number, v: number, p: number, seed: number, jitter = 0.8): [number, number, number] {
  const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % p) + p) % p, wy = ((cy % p) + p) % p;
    const px = cx + 0.5 + (hash2(wx, wy, seed) - 0.5) * jitter, py = cy + 0.5 + (hash2(wx, wy, seed + 5) - 0.5) * jitter;
    const d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash2(wx, wy, seed + 9); } else if (d < d2) d2 = d;
  }
  return [d1, d2, id];
}
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const crack = (u: number, v: number, p: number, seed: number) => {
  const wx = pf(u, v, p * 2, seed + 40, 2) * 0.08, w = Math.abs(pf(u + wx, v + wx, p, seed, 3) - 0.5);
  return 1 - step(0.002, 0.012, w);
};

const brick = (tone: Rgb, tone2: Rgb, mortar: Rgb, seed: number): Shader => (u, v) => {
  const rows = 24, cols = 8, y = v * rows, row = Math.floor(y), x = u * cols + (row % 2) * 0.5, col = Math.floor(x);
  const fx = x - col, fy = y - row, id = hash2(((col % cols) + cols) % cols, row, seed);
  const chip = pf(u, v, 32, seed + 2, 2) * 0.05;
  const e = Math.min(Math.min(fx, 1 - fx) * 3, Math.min(fy, 1 - fy)) - chip;
  const in_ = step(0.05, 0.14, e), grit = pf(u, v, 48, seed + 3, 3), grime = pf(u, v, 3, seed + 4, 4);
  const face = mul(mix(tone, tone2, id * 0.75 + grit * 0.25), 0.78 + grit * 0.38 - (id > 0.93 ? 0.28 : 0));
  return { c: mul(mix(mul(mortar, 0.75 + grit * 0.4), face, in_), 0.72 + grime * 0.5), h: in_ * (0.75 + id * 0.18) + grit * 0.16, r: 0.93 };
};
const plaster = (tone: Rgb, seed: number, wear: number): Shader => {
  const under = brick([0.46, 0.27, 0.2], [0.36, 0.2, 0.16], [0.5, 0.47, 0.42], seed + 70);
  return (u, v) => {
    const g = pf(u, v, 40, seed, 3), stain = pf(u, v, 3, seed + 1, 5), streak = pf(u * 1, v, 14, seed + 6, 2) * pn(u, v, 5, seed + 8);
    const patch = pf(u, v, 4, seed + 2, 5), k = crack(u, v, 4, seed + 3) * step(0.52, 0.66, pf(u, v, 3, seed + 12, 3));
    const bare = step(1 - wear, 1 - wear + 0.018, patch);
    const c = mul(mix(tone, mul(tone, 0.6), step(0.42, 0.8, stain) * 0.7 + streak * 0.35), 0.88 + g * 0.2);
    if (bare < 0.02) return { c: mul(c, 1 - k * 0.3), h: 0.72 + g * 0.08 - k * 0.14, r: 0.95 };
    const b = under((u * 1.8) % 1, (v * 1.8) % 1);
    return { c: mix(c, b.c, bare), h: lerp(0.72 + g * 0.08, b.h * 0.42, bare), r: 0.95 };
  };
};
const wood = (tone: Rgb, planks: number, seed: number, gap = 0.035, vary = 0.35): Shader => (u, v) => {
  const x = u * planks, p = Math.floor(x), f = x - p, id = hash2(p, 0, seed);
  const grain = pf((f / planks + id) % 1, (v * 0.09 + id) % 1, 96, seed + 1, 3), fine = pn(u, v * 0.06, 220, seed + 4);
  const e = step(gap * 0.5, gap * 1.6, Math.min(f, 1 - f)), knot = worley((u + id) % 1, v, 5, seed + p)[0];
  const k = 1 - step(0.02, 0.09, knot);
  return { c: mul(tone, (0.62 + grain * 0.55 + fine * 0.14 + (id - 0.5) * vary) * (0.35 + 0.65 * e) * (1 - k * 0.5)), h: e * 0.7 + grain * 0.22, r: 0.85 };
};
const stones = (tone: Rgb, tone2: Rgb, gapC: Rgb, p: number, seed: number, round = 0.32): Shader => (u, v) => {
  const [d1, d2, id] = worley(u, v, p, seed, 0.75), g = pf(u, v, 40, seed + 2, 3), e = step(0.03, round, d2 - d1);
  const c = mul(mix(tone, tone2, id), 0.72 + g * 0.5);
  return { c: mix(mul(gapC, 0.7 + g * 0.5), c, step(0.05, 0.16, d2 - d1)), h: Math.sqrt(e) * 0.8 + g * 0.14 + id * 0.08, r: 0.88 };
};
const noisy = (a: Rgb, b: Rgb, p: number, seed: number, fine: number, r: number, bump = 0.5): Shader => (u, v) => {
  const n = pf(u, v, p, seed, 5), f = pf(u, v, fine, seed + 3, 3);
  return { c: mul(mix(a, b, step(0.25, 0.75, n)), 0.8 + f * 0.4), h: n * bump + f * 0.3, r };
};

const GEN: Record<LayerId, Shader> = {
  brickRed: brick([0.52, 0.25, 0.18], [0.4, 0.17, 0.13], [0.55, 0.52, 0.47], 11),
  brickBrown: brick([0.42, 0.29, 0.21], [0.33, 0.21, 0.15], [0.47, 0.44, 0.39], 21),
  brickDark: brick([0.3, 0.18, 0.15], [0.21, 0.14, 0.12], [0.33, 0.31, 0.29], 31),
  plasterCream: plaster([0.76, 0.7, 0.57], 41, 0.36), plasterGrey: plaster([0.56, 0.56, 0.53], 51, 0.4),
  plasterOchre: plaster([0.72, 0.56, 0.34], 61, 0.38), interior: plaster([0.62, 0.6, 0.52], 71, 0.3),
  wallpaper: (u, v) => {
    const s = Math.sin(u * Math.PI * 24) > 0.2 ? 1 : 0.88, tear = step(0.62, 0.64, pf(u, v, 4, 82, 5)), g = pf(u, v, 30, 83, 3);
    const d = worley(u, v, 12, 84, 0)[0] < 0.18 ? 0.84 : 1, damp = pf(u, v, 2, 85, 4);
    return { c: mix(mul([0.5, 0.54, 0.42], s * d * (0.75 + damp * 0.4)), mul([0.6, 0.56, 0.48], 0.8 + g * 0.3), tear), h: 0.6 - tear * 0.15 + g * 0.05, r: 0.95 };
  },
  stone: stones([0.56, 0.52, 0.45], [0.43, 0.41, 0.37], [0.4, 0.37, 0.32], 7, 91),
  stoneBlock: (u, v) => {
    const rows = 6, y = v * rows, row = Math.floor(y), x = u * 3 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, fy = y - row;
    const id = hash2(((col % 3) + 3) % 3, row, 101), g = pf(u, v, 40, 102, 4), e = step(0.012, 0.06, Math.min(Math.min(fx, 1 - fx) * 2, Math.min(fy, 1 - fy)));
    return { c: mul(mix([0.6, 0.57, 0.5], [0.49, 0.47, 0.42], id), (0.7 + g * 0.5) * (0.55 + e * 0.45)), h: e * 0.75 + g * 0.2, r: 0.9 };
  },
  concrete: (u, v) => {
    const n = pf(u, v, 4, 111, 5), g = pf(u, v, 64, 112, 2), k = crack(u, v, 3, 113) * step(0.5, 0.65, pf(u, v, 3, 115, 3)), pit = (1 - step(0.04, 0.1, worley(u, v, 26, 114)[0])) * step(0.55, 0.7, pf(u, v, 6, 116, 3));
    return { c: mul([0.52, 0.51, 0.49], (0.68 + n * 0.45 + g * 0.12) * (1 - k * 0.4 - pit * 0.18)), h: 0.7 + g * 0.1 - k * 0.3 - pit * 0.2, r: 0.93 };
  },
  woodFloor: wood([0.46, 0.33, 0.21], 11, 121), woodPlank: wood([0.5, 0.39, 0.27], 8, 131, 0.05, 0.45), woodDark: wood([0.27, 0.19, 0.13], 5, 141),
  woodPaint: (u, v) => {
    const w = wood([0.42, 0.33, 0.24], 5, 151)(u, v), t = step(0.5, 0.56, pf(u, v, 10, 152, 4));
    return { c: mix(mul([0.33, 0.4, 0.36], 0.8 + w.h * 0.25), w.c, t), h: w.h + (1 - t) * 0.12, r: 0.8 };
  },
  roofTile: (u, v) => {
    const rows = 9, y = v * rows, row = Math.floor(y), x = u * 12, col = Math.floor(x), fx = x - col, fy = y - row;
    const id = hash2(col % 12, row, 161), g = pf(u, v, 36, 162, 3), moss = step(0.55, 0.75, pf(u, v, 4, 163, 4));
    const curve = Math.sin(fx * Math.PI);
    return { c: mul(mix(mix([0.56, 0.27, 0.17], [0.42, 0.2, 0.14], id), [0.26, 0.28, 0.17], moss * 0.55), (0.55 + curve * 0.4 + g * 0.25) * (0.6 + 0.4 * step(0, 0.16, fy))), h: curve * 0.5 + (1 - fy) * 0.45 + g * 0.08, r: 0.88 };
  },
  roofSlate: (u, v) => {
    const rows = 12, y = v * rows, row = Math.floor(y), x = u * 9 + (row % 2) * 0.5, col = Math.floor(x), fx = x - col, fy = y - row;
    const id = hash2(((col % 9) + 9) % 9, row, 171), g = pf(u, v, 40, 172, 3), e = step(0.01, 0.06, Math.min(fx, 1 - fx)) * step(0, 0.12, fy);
    return { c: mul(mix([0.27, 0.29, 0.32], [0.36, 0.36, 0.37], id), (0.65 + g * 0.5) * (0.5 + 0.5 * e)), h: e * 0.4 + (1 - fy) * 0.4 + id * 0.12, r: 0.72 };
  },
  metal: (u, v) => {
    const g = pf(u, v, 60, 181, 2), s = pn(u, v * 0.05, 200, 182), rust = step(0.6, 0.72, pf(u, v, 6, 183, 5));
    return { c: mix(mul([0.3, 0.32, 0.32], 0.75 + s * 0.3 + g * 0.1), mul([0.36, 0.2, 0.11], 0.7 + g * 0.6), rust), h: 0.6 + rust * 0.1 + g * 0.05, r: 0.55 + rust * 0.35 };
  },
  metalRust: noisy([0.2, 0.17, 0.15], [0.41, 0.23, 0.13], 7, 191, 50, 0.86, 0.3),
  corrugated: (u, v) => {
    const w = Math.sin(u * Math.PI * 2 * 14) * 0.5 + 0.5, rust = step(0.42, 0.7, pf(u, v, 5, 201, 5)), g = pf(u, v, 60, 202, 2);
    return { c: mul(mix([0.42, 0.43, 0.42], [0.36, 0.2, 0.12], rust), 0.5 + w * 0.42 + g * 0.2), h: w, r: 0.7 };
  },
  glass: noisy([0.16, 0.19, 0.2], [0.24, 0.27, 0.27], 4, 211, 30, 0.2, 0.05),
  snow: (u, v) => {
    const n = pf(u, v, 5, 221, 5), f = pf(u, v, 90, 222, 2);
    return { c: mul(mix([0.8, 0.84, 0.9], [0.94, 0.95, 0.97], n), 0.93 + f * 0.09), h: n * 0.8 + f * 0.14, r: 0.9 };
  },
  rubble: stones([0.48, 0.42, 0.37], [0.42, 0.26, 0.2], [0.24, 0.22, 0.2], 9, 231, 0.4),
  sandbag: (u, v) => {
    const w = (Math.sin(u * Math.PI * 128) * Math.sin(v * Math.PI * 128)) * 0.5 + 0.5, n = pf(u, v, 6, 241, 4);
    return { c: mul([0.5, 0.45, 0.33], 0.6 + n * 0.45 + w * 0.15), h: w * 0.4 + n * 0.4, r: 0.97 };
  },
  cobble: stones([0.4, 0.39, 0.38], [0.29, 0.29, 0.3], [0.21, 0.19, 0.17], 13, 251, 0.45),
  tile: (u, v) => {
    const x = u * 8, y = v * 8, cx = Math.floor(x), cy = Math.floor(y), g = pf(u, v, 20, 261, 4), fx = x - cx, fy = y - cy;
    const e = step(0.01, 0.05, Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy)));
    return { c: mul((cx + cy) % 2 ? [0.5, 0.46, 0.4] : [0.23, 0.2, 0.19], (0.65 + g * 0.5) * (0.5 + e * 0.5)), h: e * 0.6 + hash2(cx, cy, 3) * 0.08, r: 0.6 };
  },
  grass: (u, v) => {
    const n = pf(u, v, 5, 271, 5), b = pn(u, v * 0.4, 180, 272), f = pf(u, v, 60, 273, 3);
    return { c: mul(mix([0.2, 0.27, 0.1], [0.36, 0.38, 0.17], step(0.3, 0.75, n)), 0.55 + b * 0.35 + f * 0.45), h: b * 0.4 + f * 0.4, r: 0.96 };
  },
  dirt: (u, v) => {
    const n = pf(u, v, 5, 281, 5), f = pf(u, v, 50, 282, 3), w = worley(u, v, 19, 283, 1), s = w[2] > 0.68 ? 1 - step(0.08, 0.24 * w[2], w[0]) : 0;
    return { c: mix(mul(mix([0.33, 0.25, 0.17], [0.45, 0.36, 0.25], n), 0.7 + f * 0.5), [0.47, 0.44, 0.39], s * 0.5), h: n * 0.4 + f * 0.25 + s * 0.3, r: 0.96 };
  },
  mud: (u, v) => {
    const n = pf(u, v, 6, 291, 5), f = pf(u, v, 44, 292, 3);
    return { c: mul(mix([0.2, 0.16, 0.12], [0.33, 0.28, 0.23], n), 0.7 + f * 0.5), h: n * 0.7 + f * 0.25, r: 0.62 + n * 0.3 };
  },
  asphalt: noisy([0.2, 0.2, 0.2], [0.29, 0.28, 0.27], 5, 301, 90, 0.9, 0.25),
  gravel: noisy([0.27, 0.23, 0.19], [0.43, 0.38, 0.33], 7, 311, 70, 0.95, 0.4),
};

/** Renders one layer into albedo and packed normal (xy) + roughness (z) buffers. */
export function generateLayer(id: LayerId, size: number, albedo: Uint8Array, normal: Uint8Array, offset: number) {
  const shade = GEN[id], h = new Float32Array(size * size), rough = new Float32Array(size * size);
  const enc = (c: number) => clamp(Math.round(255 * Math.pow(clamp(c, 0, 1), 1 / 1.12)), 0, 255);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const t = shade((x + 0.5) / size, (y + 0.5) / size), o = offset + i * 4;
    albedo[o] = enc(t.c[0]); albedo[o + 1] = enc(t.c[1]); albedo[o + 2] = enc(t.c[2]); albedo[o + 3] = 255;
    h[i] = t.h; rough[i] = t.r;
  }
  const k = (size / 512) * 5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xm = (x + size - 1) % size, xp = (x + 1) % size, ym = (y + size - 1) % size, yp = (y + 1) % size;
    const dx = (h[y * size + xm] - h[y * size + xp]) * k, dy = (h[ym * size + x] - h[yp * size + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1), o = offset + (y * size + x) * 4;
    normal[o] = Math.round((dx * l * 0.5 + 0.5) * 255); normal[o + 1] = Math.round((dy * l * 0.5 + 0.5) * 255);
    normal[o + 2] = Math.round(rough[y * size + x] * 255); normal[o + 3] = 255;
  }
}
