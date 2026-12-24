import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { cellRect, type Cell } from './atlas';

export type Weights = [bone: number, weight: number][];
export type P2 = [number, number];
export type P3 = [number, number, number];
type Skin = Weights | ((p: THREE.Vector3) => Weights);
type Colour = number | ((p: [number, number, number], n: [number, number, number]) => [number, number, number]);

/** Accumulates triangles for one mesh: positions, normals, atlas UVs, vertex colours and skin weights. */
export class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []; joints: number[] = []; weights: number[] = [];
  skinned = false;

  private push(v: THREE.Vector3, n: THREE.Vector3, a: number, b: number, cell: Cell, c: readonly number[], skin?: Skin) {
    const r = cellRect(cell), pad = 0.006, A = pad + Math.min(Math.max(a, 0), 1) * (1 - 2 * pad), B = pad + Math.min(Math.max(b, 0), 1) * (1 - 2 * pad);
    this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.uv.push(r.x + A * r.s, r.y + B * r.s); this.col.push(Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]));
    if (skin) { this.skinned = true; const w = (typeof skin === 'function' ? skin(v) : skin).filter((e) => e[1] > 0.002).sort((x, y) => y[1] - x[1]).slice(0, 4), t = w.reduce((q, e) => q + e[1], 0); for (let k = 0; k < 4; k++) { this.joints.push(w[k]?.[0] ?? 0); this.weights.push((w[k]?.[1] ?? 0) / t); } }
  }

  add(g: THREE.BufferGeometry, cell: Cell, color: number, o: { at?: P3; rot?: P3; scale?: P3 | number; density?: number; keepUv?: boolean; skin?: Skin; shade?: (p: THREE.Vector3, n: THREE.Vector3) => number; worn?: number } = {}): this {
    const geo = (g.index ? g : mergeVertices(g)).clone(), s = o.scale ?? 1, sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]), 'YXZ')), sc), local = geo.getAttribute('position').clone(), ln = geo.getAttribute('normal')?.clone(); geo.applyMatrix4(m);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), uv = geo.getAttribute('uv'), box = new THREE.Box3().setFromBufferAttribute(local as THREE.BufferAttribute), size = box.getSize(new THREE.Vector3()).multiply(sc);
    const c = new THREE.Color(color), base = this.pos.length / 3, unit = o.density ?? 0.5, v = new THREE.Vector3(), vn = new THREE.Vector3(), ext = Math.max(size.x, size.y, size.z, unit), worn = o.worn ?? 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); vn.fromBufferAttribute(n, i).normalize(); let a: number, b: number;
      if (o.keepUv && uv) { a = uv.getX(i); b = 1 - uv.getY(i); }
      else { const lx = (local.getX(i) - box.min.x) * sc.x, ly = (local.getY(i) - box.min.y) * sc.y, lz = (local.getZ(i) - box.min.z) * sc.z, q = ln ? new THREE.Vector3().fromBufferAttribute(ln, i) : vn, ax = Math.abs(q.x), ay = Math.abs(q.y), az = Math.abs(q.z); [a, b] = ax >= ay && ax >= az ? [lz, ly] : ay >= az ? [lz, lx] : [lx, ly]; a /= ext; b /= ext; }
      // Bevels catch the light: metal is rubbed bright where faces meet.
      const edge = worn && ln ? 1 + worn * (1 - Math.min(1, (Math.max(Math.abs(ln.getX(i)), Math.abs(ln.getY(i)), Math.abs(ln.getZ(i))) - 0.6) / 0.38)) : 1, k = (o.shade ? o.shade(v, vn) : 1) * edge;
      this.push(v, vn, a, b, cell, [c.r * k, c.g * k, c.b * k], o.skin);
    }
    const ix = geo.index!, flip = sc.x * sc.y * sc.z < 0; for (let i = 0; i < ix.count; i += 3) { const [x, y, z] = [base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2)]; if (flip) this.idx.push(x, z, y); else this.idx.push(x, y, z); } return this;
  }

  /** Adds a sculpted surface. Each triangle is textured from its own best side, so nothing stretches. */
  sculpted(g: THREE.BufferGeometry, cell: Cell, color: Colour, o: { density?: number; skin?: Skin; at?: P3; map?: (p: THREE.Vector3) => [number, number]; wrapU?: boolean; shade?: (p: THREE.Vector3, n: THREE.Vector3) => number } = {}): this {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.index!, den = o.density ?? 0.24, seen = new Map<string, number>(), base = typeof color === 'number' ? new THREE.Color(color) : null, at = new THREE.Vector3(...(o.at ?? [0, 0, 0])), V = [0, 1, 2].map(() => new THREE.Vector3()), N = [0, 1, 2].map(() => new THREE.Vector3());
    for (let t = 0; t < ix.count; t += 3) {
      const id = [0, 1, 2].map((k) => ix.getX(t + k)); id.forEach((q, k) => { V[k].fromBufferAttribute(p, q); N[k].fromBufferAttribute(n, q); }); const f = N[0].clone().add(N[1]).add(N[2]), ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z), axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
      let uv: [number, number][], key: string;
      if (o.map) { uv = V.map((q) => o.map!(q)); if (o.wrapU) { const hi = Math.max(...uv.map((q) => q[0])); if (hi - Math.min(...uv.map((q) => q[0])) > 0.5) uv = uv.map(([a, b]) => [a < 0.5 ? 1 : a, b]); } key = o.wrapU ? `${uv.map((q) => q[0] === 1).join('')}` : ''; }
      else { uv = V.map((q): [number, number] => (axis === 0 ? [q.z / den, -q.y / den] : axis === 1 ? [q.x / den, q.z / den] : [q.x / den, -q.y / den])); const s = [0, 1].map((k) => { const lo = Math.min(uv[0][k], uv[1][k], uv[2][k]), hi = Math.max(uv[0][k], uv[1][k], uv[2][k]), fl = Math.floor(lo); return hi - fl > 1 ? hi - 1 : fl; }); key = `${axis},${s[0].toFixed(4)},${s[1].toFixed(4)}`; uv = uv.map(([a, b]) => [a - s[0], b - s[1]]); }
      id.forEach((q, k) => { const h = `${q}|${key}`; let e = seen.get(h); if (e === undefined) { e = this.pos.length / 3; seen.set(h, e); const w = V[k].clone().add(at), sh = o.shade ? o.shade(w, N[k]) : 1, c = base ? [base.r * sh, base.g * sh, base.b * sh] : (color as Exclude<Colour, number>)([V[k].x, V[k].y, V[k].z], [N[k].x, N[k].y, N[k].z]).map((q2) => q2 ** 2.2 * sh); this.push(w, N[k], uv[k][0], uv[k][1], cell, c, o.skin); } this.idx.push(e); });
    }
    return this;
  }
}

/** A named model: one mesh per part plus optional sockets. */
export class Model {
  readonly parts = new Map<string, { mesh: Mesh; material: 'atlas' | 'foliage'; at: P3 }>(); readonly sockets: Record<string, P3> = {};
  constructor(readonly name: string) {}
  part(name = 'body', material: 'atlas' | 'foliage' = 'atlas', at: P3 = [0, 0, 0]): Mesh { let p = this.parts.get(name); if (!p) this.parts.set(name, (p = { mesh: new Mesh(), material, at })); return p.mesh; }
}

// ---- geometry helpers ------------------------------------------------------------------------
const crease = (g: THREE.BufferGeometry, deg = 34) => mergeVertices(toCreasedNormals(g.index ? g.toNonIndexed() : g, (deg * Math.PI) / 180));
export const box = (x: number, y: number, z: number, bevel = 0, seg = 1) => {
  if (!bevel) return new THREE.BoxGeometry(x, y, z);
  const b = Math.min(bevel, x / 2.1, y / 2.1, z / 2.1), s = new THREE.Shape(), w = x / 2 - b, h = y / 2 - b; s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h); s.lineTo(-w, h); s.closePath();
  const d = Math.max(z - 2 * b, 0.0002), g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: 1 }).translate(0, 0, -d / 2); return seg > 1 ? crease(g, 50) : g;
};
/** Cylinder along Z from z0 to z1. */
export const tube = (r0: number, r1: number, z0: number, z1: number, seg = 12) => new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg, 1).rotateX((-Math.PI / 2) * Math.sign(z0 - z1 || 1)).translate(0, 0, (z0 + z1) / 2);
export const cyl = (r0: number, r1: number, h: number, seg = 12, open = false) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
export const ball = (r: number, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
/** Side silhouette in (z, y) extruded across X with softened edges. */
export const slab = (pts: P2[], width: number, bevel = 0.006, seg = 2) => {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), d = Math.max(width - bevel * 2, 0.0002), g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 6 }).translate(0, 0, -d / 2).rotateY(-Math.PI / 2); return bevel > 0 ? crease(g, seg > 2 ? 48 : 34) : g;
};
export const lathe = (pts: P2[], seg = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
export const torus = (r: number, t: number, arc = Math.PI * 2, seg = 12, sides = 5) => new THREE.TorusGeometry(r, t, sides, seg, arc);
/** Turned part along Z from [z, radius] pairs, listed front to back; every step keeps a crisp edge. */
export const turn = (prof: P2[], seg = 20) => {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], L = Math.abs(prof[prof.length - 1][0] - prof[0][0]) || 1;
  const ring = (z: number, r: number, nr: number, nz: number, flat = false) => { const s = pos.length / 3; for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, x = Math.sin(a), y = Math.cos(a); pos.push(x * r, y * r, z); nor.push(x * nr, y * nr, nz); uv.push(Math.min(1, ((z - prof[0][0]) / L) * Math.min(1, L * 3)), flat ? 0.1 + r * 4 : (i / seg) * Math.min(1, r * 14)); } return s; };
  for (let k = 0; k < prof.length - 1; k++) { const [z0, r0] = prof[k], [z1, r1] = prof[k + 1], dz = z1 - z0, dr = r1 - r0, l = Math.hypot(dz, dr) || 1, flat = Math.abs(dz) < 1e-6, a = ring(z0, r0, dz / l, -dr / l, flat), b = ring(z1, r1, dz / l, -dr / l, flat); for (let i = 0; i < seg; i++) idx.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
};
export interface Station { z: number; y: number; w: number; h: number; /** 2 is an ellipse; higher is boxier. */ e?: number; /** Moves the widest point up (+) or down (-). */ tilt?: number; }
/** Carved wood: superelliptical sections lofted along Z with smooth normals and grain running lengthwise. */
export const carve = (st: Station[], seg = 24, sub = 5) => {
  const S: Required<Station>[] = [], cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), F = st.map((s) => ({ e: 2.6, tilt: 0, ...s }));
  for (let i = 0; i < F.length - 1; i++) for (let k = 0; k < sub; k++) { const a = F[Math.max(0, i - 1)], b = F[i], c = F[i + 1], d = F[Math.min(F.length - 1, i + 2)], t = k / sub, q = (n: keyof Station) => cr(a[n]!, b[n]!, c[n]!, d[n]!, t); S.push({ z: b.z + (c.z - b.z) * t, y: q('y'), w: q('w'), h: q('h'), e: q('e'), tilt: q('tilt') }); } S.push(F[F.length - 1]);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], L = Math.abs(S[S.length - 1].z - S[0].z), w = seg + 1;
  S.forEach((s) => { for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), x = Math.sign(n) * Math.abs(n) ** (2 / s.e) * s.w / 2, y = Math.sign(c) * Math.abs(c) ** (2 / s.e) * s.h / 2; pos.push(x * (1 + s.tilt * (y / s.h)), s.y + y, s.z); uv.push(Math.abs(s.z - S[0].z) / Math.max(L, 0.62), (i / seg) * 0.42); } });
  const back = S[S.length - 1].z > S[0].z; for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if (back) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  for (const [j, dir] of [[0, back ? -1 : 1], [S.length - 1, back ? 1 : -1]]) { const c = pos.length / 3; pos.push(0, S[j].y, S[j].z + dir * Math.min(S[j].w, S[j].h) * 0.09); uv.push(0.5, 0.2); for (let i = 0; i < seg; i++) { const a = j * w + i; if (dir < 0) idx.push(c, a, a + 1); else idx.push(c, a + 1, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.getAttribute('normal'); for (let j = 0; j < S.length; j++) { const a = j * w, b = a + seg, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } return g;
};
/** Flat strip swept through points: slings, straps, netting. `up` sets which way its face looks. */
export const ribbon = (pts: P3[], width: number, thick: number, up: (i: number) => P3, sub = 1) => {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), N = (pts.length - 1) * sub, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) { const t = i / N, p = c.getPoint(t), T = c.getTangent(t), n = new THREE.Vector3(...up((i / N) * (pts.length - 1))).normalize(), s = new THREE.Vector3().crossVectors(T, n).normalize().multiplyScalar(width / 2), n2 = new THREE.Vector3().crossVectors(s, T).normalize().multiplyScalar(thick / 2); for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { pos.push(p.x + s.x * a + n2.x * b, p.y + s.y * a + n2.y * b, p.z + s.z * a + n2.z * b); uv.push(Math.min(1, t * N * 0.06 % 1), a * 0.1 + 0.5); } }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), d = a + 4, e = b + 4; idx.push(a, d, b, b, d, e); } idx.push(0, 1, 2, 0, 2, 3); const l = N * 4; idx.push(l, l + 2, l + 1, l, l + 3, l + 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return crease(g, 40);
};
/** Deterministic lumpy rock. */
export const rock = (r: number, seed: number, detail = 1, flat = 0.75) => {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * Math.abs(Math.sin((x * 9.1) / r + seed) * Math.cos((y * 7.3) / r + seed * 2) * Math.sin((z * 8.7) / r + seed * 3)); p.setXYZ(i, x * k, y * k * flat, z * k); }
  const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('normal'); f.computeVertexNormals(); return f;
};
