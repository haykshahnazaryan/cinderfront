import * as THREE from 'three';
import { fbm, hash2 } from '@cf/shared/math';

/** 4x4 atlas of soft sprites and decals drawn in code. */
export const SPR = { smoke: 0, smoke2: 1, spark: 2, flash: 3, dust: 4, chip: 5, fire: 6, drop: 7, hole: 8, holeWood: 9, scorch: 10, holeMetal: 11, shell: 12, streak: 13, ring: 14, splinter: 15 } as const;
const S = 128;

export function buildSprites(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d')!, img = g.createImageData(S * 4, S * 4);
  const cell = (k: number, f: (x: number, y: number, r: number, a: number) => [number, number, number, number]) => {
    const ox = (k % 4) * S, oy = Math.floor(k / 4) * S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, v = f(x, y, Math.hypot(x, y), Math.atan2(y, x)), o = ((oy + j) * S * 4 + ox + i) * 4; for (let q = 0; q < 4; q++) img.data[o + q] = Math.max(0, Math.min(255, v[q] * 255)); }
  };
  const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const puff = (s: number) => (x: number, y: number, r: number): [number, number, number, number] => { const n = fbm(x * 2.4 + s, y * 2.4 + s, 5, s); return [0.7 + n * 0.4, 0.7 + n * 0.4, 0.7 + n * 0.4, sm(1, 0.25, r + (n - 0.5) * 0.9) * (0.45 + n * 0.7)]; };
  cell(SPR.smoke, puff(3)); cell(SPR.smoke2, puff(17)); cell(SPR.dust, puff(41));
  cell(SPR.spark, (_x, _y, r) => [1, 0.85, 0.5, sm(1, 0, r) ** 2]);
  cell(SPR.flash, (x, y, r, a) => { const p = 0.35 + 0.65 * Math.abs(Math.sin(a * 2.5 + 0.6)) ** 3, v = sm(p, 0, r), core = sm(0.34, 0, r); return [1, 0.72 + core * 0.28, 0.32 + core * 0.6, Math.min(1, v * 0.95 + core) * (0.85 + 0.15 * hash2(x * 20, y * 20))]; });
  cell(SPR.fire, (x, y, r) => { const n = fbm(x * 2 + 9, y * 2, 5, 8), v = sm(1, 0.1, r + (n - 0.5) * 0.9); return [1, 0.35 + v * 0.5, 0.08 + v * v * 0.35, v]; });
  cell(SPR.chip, (x, y) => { const e = Math.abs(x) * 0.8 + Math.abs(y) * 1.1 + Math.abs(x + y) * 0.35; return [0.8, 0.8, 0.8, e < 0.7 ? 1 : 0]; });
  cell(SPR.splinter, (x, y) => [0.8, 0.65, 0.45, Math.abs(y) < 0.13 * (1 - Math.abs(x)) + 0.02 && Math.abs(x) < 0.95 ? 1 : 0]);
  cell(SPR.drop, (_x, _y, r) => [1, 1, 1, sm(0.8, 0.4, r)]);
  cell(SPR.shell, (x, y) => [0.86 - Math.abs(y) * 0.8, 0.64 - Math.abs(y) * 0.7, 0.28, Math.abs(y) < 0.22 && Math.abs(x) < 0.85 ? 1 : 0]);
  cell(SPR.streak, (x, y) => [1, 0.8, 0.5, sm(1, 0, Math.abs(y) * 2.4) * sm(1, 0.7, Math.abs(x))]);
  cell(SPR.ring, (_x, _y, r) => [1, 1, 1, sm(0.7, 0.9, r) * sm(1, 0.92, r)]);
  const hole = (core: number, rim: [number, number, number], n0: number) => (x: number, y: number, r: number, a: number): [number, number, number, number] => { const j = 0.7 + fbm(Math.cos(a) * 2 + n0, Math.sin(a) * 2, 3, n0) * 0.6, q = r / j; return q < core ? [0.03, 0.03, 0.03, 1] : [...rim.map((v) => v * (0.6 + hash2(x * 40, y * 40, n0) * 0.5)) as [number, number, number], sm(0.75, core, q) * 0.85]; };
  cell(SPR.hole, hole(0.17, [0.42, 0.4, 0.37], 2)); cell(SPR.holeWood, hole(0.14, [0.45, 0.32, 0.18], 5)); cell(SPR.holeMetal, hole(0.2, [0.62, 0.62, 0.62], 7));
  cell(SPR.scorch, (x, y, r) => { const n = fbm(x * 3 + 5, y * 3, 5, 11); return [0.04, 0.035, 0.03, sm(1, 0.2, r + (n - 0.5) * 0.7) * 0.85]; });
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = false; return t;
}
/** Single-cell copy for the first-person muzzle flash. */
export function cropSprite(t: THREE.CanvasTexture, k: number): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d')!.drawImage(t.image as HTMLCanvasElement, (k % 4) * S, Math.floor(k / 4) * S, S, S, 0, 0, S, S); const o = new THREE.CanvasTexture(c); o.colorSpace = THREE.SRGBColorSpace; return o; }
