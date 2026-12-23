import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, GRID, type Cell } from './atlas';

export type Weights = [bone: number, weight: number][];
export type P2 = [number, number];
export type P3 = [number, number, number];

/** Accumulates triangles for one mesh: positions, normals, atlas UVs, vertex colours and skin weights. */
export class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []; joints: number[] = []; weights: number[] = [];
  skinned = false;

  add(g: THREE.BufferGeometry, cell: Cell, color: number, o: { at?: P3; rot?: P3; scale?: P3 | number; density?: number; keepUv?: boolean; skin?: Weights | ((p: THREE.Vector3) => Weights); shade?: (p: THREE.Vector3, n: THREE.Vector3) => number; mirror?: boolean } = {}): this {
    let geo = g.index ? g : mergeVertices(g);
    geo = geo.clone();
    const s = o.scale ?? 1, sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]), 'YXZ')), sc);
    const local = geo.getAttribute('position').clone();
    geo.applyMatrix4(m);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
    const box = new THREE.Box3().setFromBufferAttribute(local as THREE.BufferAttribute), size = box.getSize(new THREE.Vector3()).multiply(sc);
    const c = new THREE.Color(color), base = this.pos.length / 3, cx = CELL[cell] % GRID, cy = Math.floor(CELL[cell] / GRID);
    const unit = o.density ?? 0.5, v = new THREE.Vector3(), vn = new THREE.Vector3(), ext = Math.max(size.x, size.y, size.z, unit);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); vn.fromBufferAttribute(n, i).normalize();
      this.pos.push(v.x, v.y, v.z); this.nor.push(vn.x, vn.y, vn.z);
      let a: number, b: number;
      if (o.keepUv && uv) { a = uv.getX(i); b = 1 - uv.getY(i); }
      else {
        // Box projection in object space, scaled so the part always fits inside its cell.
        const lx = (local.getX(i) - box.min.x) * sc.x, ly = (local.getY(i) - box.min.y) * sc.y, lz = (local.getZ(i) - box.min.z) * sc.z;
        const ax = Math.abs(vn.x), ay = Math.abs(vn.y), az = Math.abs(vn.z);
        [a, b] = ax >= ay && ax >= az ? [ly, lz] : ay >= az ? [lx, lz] : [lx, ly];
        a /= ext; b /= ext;
      }
      const pad = 0.012; a = pad + Math.min(Math.max(a, 0), 1) * (1 - 2 * pad); b = pad + Math.min(Math.max(b, 0), 1) * (1 - 2 * pad);
      this.uv.push((cx + a) / GRID, (cy + b) / GRID);
      const k = o.shade ? o.shade(v, vn) : 1; this.col.push(c.r * k, c.g * k, c.b * k);
      if (o.skin) {
        this.skinned = true;
        const w = (typeof o.skin === 'function' ? o.skin(v) : o.skin).filter((e) => e[1] > 0.001).slice(0, 4), t = w.reduce((q, e) => q + e[1], 0);
        for (let k2 = 0; k2 < 4; k2++) { this.joints.push(w[k2]?.[0] ?? 0); this.weights.push((w[k2]?.[1] ?? 0) / t); }
      }
    }
    const ix = geo.index!;
    for (let i = 0; i < ix.count; i += 3) this.idx.push(base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2));
    return this;
  }
}

/** A named model: one mesh per material plus optional child nodes (bolt, magazine, sockets). */
export class Model {
  readonly parts = new Map<string, { mesh: Mesh; material: 'atlas' | 'foliage'; at: P3 }>();
  readonly sockets: Record<string, P3> = {};
  constructor(readonly name: string) {}
  part(name = 'body', material: 'atlas' | 'foliage' = 'atlas', at: P3 = [0, 0, 0]): Mesh {
    let p = this.parts.get(name);
    if (!p) this.parts.set(name, (p = { mesh: new Mesh(), material, at }));
    return p.mesh;
  }
}

// ---- geometry helpers ------------------------------------------------------------------------
export const box = (x: number, y: number, z: number, bevel = 0) => {
  if (!bevel) return new THREE.BoxGeometry(x, y, z);
  const b = Math.min(bevel, x / 2.1, y / 2.1), s = new THREE.Shape(), w = x / 2 - b, h = y / 2 - b;
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h); s.lineTo(-w, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(z - 2 * b, 0.0005), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  return g.translate(0, 0, -Math.max(z - 2 * b, 0.0005) / 2);
};
/** Cylinder along Z from z0 to z1 (z0 > z1 points forward). */
export const tube = (r0: number, r1: number, z0: number, z1: number, seg = 12) =>
  new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg, 1).rotateX(-Math.PI / 2 * Math.sign(z0 - z1 || 1)).translate(0, 0, (z0 + z1) / 2);
export const cyl = (r0: number, r1: number, h: number, seg = 12, open = false) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
export const ball = (r: number, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
/** Side silhouette in (z, y) extruded across X with softened edges: stocks, hulls, receivers. */
export const slab = (pts: P2[], width: number, bevel = 0.006, seg = 2) => {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), d = Math.max(width - bevel * 2, 0.0005);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 6 });
  // Shape X becomes world Z, extrusion becomes world X.
  return g.translate(0, 0, -d / 2).rotateY(-Math.PI / 2);
};
export const lathe = (pts: P2[], seg = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
export const torus = (r: number, t: number, arc = Math.PI * 2, seg = 12) => new THREE.TorusGeometry(r, t, 5, seg, arc);
/** Deterministic lumpy rock. */
export const rock = (r: number, seed: number, detail = 1, flat = 0.75) => {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * Math.abs(Math.sin(x * 9.1 / r + seed) * Math.cos(y * 7.3 / r + seed * 2) * Math.sin(z * 8.7 / r + seed * 3));
    p.setXYZ(i, x * k, y * k * flat, z * k);
  }
  const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('normal'); f.computeVertexNormals(); return f;
};

export interface Ring { c: P3; rx: number; rz: number; w: Weights; }
/** Skins a tube through elliptical rings; ring weights blend smoothly across joints. */
export function loft(out: Mesh, rings: Ring[], seg: number, cell: Cell, color: number, o: { cap?: [boolean, boolean]; shade?: (t: number, a: number) => number; color2?: (t: number, a: number) => number } = {}) {
  const pos: number[] = [], idx: number[] = [], uv: number[] = [];
  rings.forEach((r, j) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(r.c[0] + Math.sin(a) * r.rx, r.c[1], r.c[2] + Math.cos(a) * r.rz);
      uv.push(i / seg, j / (rings.length - 1));
    }
  });
  const w = seg + 1, up = rings[rings.length - 1].c[1] > rings[0].c[1];
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
    if (up) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  // Weld the seam normals.
  const n = g.getAttribute('normal');
  for (let j = 0; j < rings.length; j++) { const a = j * w, b = a + seg, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  const ys = rings.map((r) => r.c[1]);
  const at = (y: number) => { let k = 0; while (k < rings.length - 2 && (up ? y > ys[k + 1] : y < ys[k + 1])) k++; const t = Math.min(1, Math.max(0, (y - ys[k]) / (ys[k + 1] - ys[k] || 1))); return [k, t] as const; };
  const skin = (p: THREE.Vector3): Weights => {
    const [k, t] = at(p.y), m = new Map<number, number>();
    for (const [b, v] of rings[k].w) m.set(b, (m.get(b) ?? 0) + v * (1 - t));
    for (const [b, v] of rings[k + 1].w) m.set(b, (m.get(b) ?? 0) + v * t);
    return [...m];
  };
  out.add(g, cell, color, { keepUv: true, skin, shade: o.shade ? (p) => { const [k, t] = at(p.y), r = rings[k]; return o.shade!((k + t) / (rings.length - 1), Math.atan2(p.x - r.c[0], p.z - r.c[2])); } : undefined });
  (o.cap ?? [true, true]).forEach((c, e) => {
    if (!c) return;
    const r = rings[e ? rings.length - 1 : 0], dir = e === (up ? 1 : 0) ? 1 : -1;
    out.add(new THREE.SphereGeometry(1, seg, 4, 0, Math.PI * 2, 0, Math.PI / 2), cell, color, { at: r.c, scale: [r.rx, dir * Math.min(r.rx, r.rz) * 0.35, r.rz], skin: r.w });
  });
}
