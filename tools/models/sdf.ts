import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

/** Sculpting with signed distance fields: shapes blend like clay, then get turned into a clean triangle mesh. */
export type V = readonly [number, number, number];
export type Sdf = (x: number, y: number, z: number) => number;
await MeshoptSimplifier.ready;

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => mul(a, 1 / (len(a) || 1));
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix3 = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const sstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Smooth 0..1 bump centred on c with half-width w. */
export const bump = (v: number, c: number, w: number) => { const t = Math.abs(v - c) / w; return t >= 1 ? 0 : (1 - t * t) ** 2; };

export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const sphere = (c: V, r: number): Sdf => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
/** Approximate ellipsoid distance, accurate near the surface. */
export const ellipsoid = (c: V, r: V): Sdf => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]); return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1; };
/** Capsule whose radius changes from ra to rb, optionally flattened along a direction. */
export const cone = (a: V, b: V, ra: number, rb: number, flat?: { dir: V; k: number }): Sdf => {
  const ab = sub(b, a), l2 = dot(ab, ab) || 1e-9;
  return (x, y, z) => { let px = x - a[0], py = y - a[1], pz = z - a[2]; const t = clamp01((px * ab[0] + py * ab[1] + pz * ab[2]) / l2); px -= ab[0] * t; py -= ab[1] * t; pz -= ab[2] * t; let s = 1; if (flat) { const q = px * flat.dir[0] + py * flat.dir[1] + pz * flat.dir[2]; px += flat.dir[0] * q * (1 / flat.k - 1); py += flat.dir[1] * q * (1 / flat.k - 1); pz += flat.dir[2] * q * (1 / flat.k - 1); s = flat.k; } const r = ra + (rb - ra) * t, d = Math.hypot(px, py, pz) - r; return d > 0 ? d * (s < 1 ? 0.5 + s * 0.5 : 1) : d * s; };
};
export const rbox = (c: V, h: V, r: number, rot?: THREE.Euler): Sdf => { const m = rot ? new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot)).transpose().elements : null; return (x, y, z) => { let px = x - c[0], py = y - c[1], pz = z - c[2]; if (m) [px, py, pz] = [m[0] * px + m[3] * py + m[6] * pz, m[1] * px + m[4] * py + m[7] * pz, m[2] * px + m[5] * py + m[8] * pz]; const qx = Math.abs(px) - h[0] + r, qy = Math.abs(py) - h[1] + r, qz = Math.abs(pz) - h[2] + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; }; };
export const join = (k: number, ...s: Sdf[]): Sdf => (x, y, z) => { let d = s[0](x, y, z); for (let i = 1; i < s.length; i++) d = smin(d, s[i](x, y, z), k); return d; };
export const union = (...s: Sdf[]): Sdf => (x, y, z) => { let d = Infinity; for (const f of s) d = Math.min(d, f(x, y, z)); return d; };
export const carve = (a: Sdf, b: Sdf, k: number): Sdf => (x, y, z) => smax(a(x, y, z), -b(x, y, z), k);
export const clip = (a: Sdf, b: Sdf, k = 0.004): Sdf => (x, y, z) => smax(a(x, y, z), b(x, y, z), k);
/** Pushes the surface outwards by f(x, y, z) metres: folds, seams, pockets. */
export const displace = (a: Sdf, f: Sdf): Sdf => (x, y, z) => { const d = a(x, y, z); return d > 0.05 || d < -0.05 ? d : d - f(x, y, z); };

/** Naive surface nets with vertices snapped to the true surface and normals taken from the field. */
export function sculpt(f: Sdf, min: V, max: V, cell: number, tris: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => k * nx * ny + j * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[at(i, j, k)] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const id = new Int32Array(val.length).fill(-1), pos: number[] = [], idx: number[] = [], C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = C.map(([a, b, c]) => val[at(i + a, j + b, k + c)]); if (v.every((q) => q > 0) || v.every((q) => q <= 0)) continue;
    let x = 0, y = 0, z = 0, m = 0; for (const [a, b] of E) if (v[a] > 0 !== v[b] > 0) { const t = v[a] / (v[a] - v[b]); x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; m++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(min[0] + (i + x / m) * cell, min[1] + (j + y / m) * cell, min[2] + (k + z / m) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)] <= 0;
    if (s !== val[at(i + 1, j, k)] <= 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] <= 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] <= 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const e = cell * 0.35, P = new Float32Array(pos), grad = (x: number, y: number, z: number): V => norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
  for (let i = 0; i < P.length; i += 3) for (let q = 0; q < 2; q++) { const d = Math.max(-cell * 0.6, Math.min(cell * 0.6, f(P[i], P[i + 1], P[i + 2]))), g = grad(P[i], P[i + 1], P[i + 2]); P[i] -= g[0] * d; P[i + 1] -= g[1] * d; P[i + 2] -= g[2] * d; }
  let index: Uint32Array = new Uint32Array(idx); if (index.length / 3 > tris) [index] = MeshoptSimplifier.simplify(index, P, 3, tris * 3, 0.02, []);
  const map = new Map<number, number>(), op: number[] = [], on: number[] = [], oi: number[] = [];
  for (const v of index) { let m = map.get(v); if (m === undefined) { m = op.length / 3; map.set(v, m); const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; op.push(x, y, z); on.push(...grad(x, y, z)); } oi.push(m); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(op, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3)); g.setIndex(oi); return g;
}
