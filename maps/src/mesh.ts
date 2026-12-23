import { hash2 } from '@cf/shared/math';
import { quatYXZ } from '@cf/shared/physics';
import type { MapData, MaterialId, Solid } from './types';

/**
 * Turns map solids into render geometry. Used by the client and by the offline light baker, so
 * vertex order must stay deterministic: baked values are matched to vertices by index.
 */
export const MATERIALS: readonly MaterialId[] = [
  'brickRed', 'brickBrown', 'brickDark', 'plasterCream', 'plasterGrey', 'plasterOchre', 'wallpaper', 'interior',
  'stone', 'stoneBlock', 'concrete', 'woodFloor', 'woodPlank', 'woodDark', 'woodPaint', 'roofTile', 'roofSlate',
  'metal', 'metalRust', 'corrugated', 'glass', 'snow', 'rubble', 'sandbag', 'cobble', 'tile',
];
/** Metres covered by one texture repeat. */
const TILE: Record<MaterialId, number> = {
  brickRed: 2, brickBrown: 2, brickDark: 2, plasterCream: 3.6, plasterGrey: 3.6, plasterOchre: 3.6, wallpaper: 2, interior: 3.6,
  stone: 2.6, stoneBlock: 2.4, concrete: 3.2, woodFloor: 2, woodPlank: 1.8, woodDark: 1.4, woodPaint: 1.4, roofTile: 2.2, roofSlate: 2.4,
  metal: 1.6, metalRust: 1.8, corrugated: 2, glass: 1.5, snow: 4, rubble: 2.2, sandbag: 1.2, cobble: 2.4, tile: 2,
};

export interface MeshChunk {
  positions: Float32Array; normals: Float32Array; uvs: Float32Array;
  material: Uint8Array; tint: Uint8Array; indices: Uint32Array;
}

class Sink {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; mat: number[] = []; tint: number[] = []; idx: number[] = [];
  get count() { return this.pos.length / 3; }
  bake(): MeshChunk {
    return {
      positions: new Float32Array(this.pos), normals: new Float32Array(this.nor), uvs: new Float32Array(this.uv),
      material: new Uint8Array(this.mat), tint: new Uint8Array(this.tint), indices: new Uint32Array(this.idx),
    };
  }
}

const CHUNK = 32, MAX_SEG = 2.4;

export function buildMapMesh(map: MapData): MeshChunk[] {
  const sinks = new Map<string, Sink>();
  for (const s of map.solids) {
    if (!s.render) continue;
    const key = `${Math.floor(s.pos[0] / CHUNK)},${Math.floor(s.pos[2] / CHUNK)}`;
    let sink = sinks.get(key);
    if (!sink) sinks.set(key, (sink = new Sink()));
    emit(sink, s);
  }
  return [...sinks.keys()].sort().map((k) => sinks.get(k)!.bake());
}

function emit(out: Sink, s: Solid) {
  const [hx, hy, hz] = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  const q = quatYXZ(...s.rot), m = MATERIALS.indexOf(s.mat), tile = TILE[s.mat];
  const rot = (x: number, y: number, z: number): [number, number, number] => {
    const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
    return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
  };
  const tint = Math.round(215 + 40 * hash2(Math.round(s.pos[0] * 10), Math.round(s.pos[2] * 10 + s.pos[1] * 77)));
  // Continuous UVs: project world position on the solid's own axes, so split walls line up.
  const face = (o: V, u: V, v: V, n: V) => {
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const su = Math.min(8, Math.max(1, Math.ceil(lu / MAX_SEG))), sv = Math.min(8, Math.max(1, Math.ceil(lv / MAX_SEG)));
    const wu = rot(u[0] / lu, u[1] / lu, u[2] / lu), wv = rot(v[0] / lv, v[1] / lv, v[2] / lv), wn = rot(...n);
    const start = out.count;
    for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
      const a = i / su, b = j / sv;
      const p = rot(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b);
      const x = p[0] + s.pos[0], y = p[1] + s.pos[1], z = p[2] + s.pos[2];
      out.pos.push(x, y, z); out.nor.push(...wn);
      out.uv.push((x * wu[0] + y * wu[1] + z * wu[2]) / tile, (x * wv[0] + y * wv[1] + z * wv[2]) / tile);
      out.mat.push(m); out.tint.push(tint);
    }
    for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
      const a = start + j * (su + 1) + i, b = a + 1, c = a + su + 1, d = c + 1;
      out.idx.push(a, b, d, a, d, c);
    }
  };

  if (s.shape === 'box') {
    // Planks run along the longest side, so swap the UV axes on faces that are taller than wide.
    face([-hx, -hy, hz], [2 * hx, 0, 0], [0, 2 * hy, 0], [0, 0, 1]);
    face([hx, -hy, -hz], [-2 * hx, 0, 0], [0, 2 * hy, 0], [0, 0, -1]);
    face([hx, -hy, hz], [0, 0, -2 * hz], [0, 2 * hy, 0], [1, 0, 0]);
    face([-hx, -hy, -hz], [0, 0, 2 * hz], [0, 2 * hy, 0], [-1, 0, 0]);
    face([-hx, hy, hz], [2 * hx, 0, 0], [0, 0, -2 * hz], [0, 1, 0]);
    face([-hx, -hy, -hz], [2 * hx, 0, 0], [0, 0, 2 * hz], [0, -1, 0]);
  } else if (s.shape === 'prism') {
    const slope = Math.hypot(hx, 2 * hy), nx = (2 * hy) / slope, ny = hx / slope;
    face([hx, -hy, hz], [0, 0, -2 * hz], [-hx, 2 * hy, 0], [nx, ny, 0]);
    face([-hx, -hy, -hz], [0, 0, 2 * hz], [hx, 2 * hy, 0], [-nx, ny, 0]);
    for (const sg of [1, -1]) {
      const wn = rot(0, 0, sg), wu = rot(1, 0, 0), wv = rot(0, 1, 0), start = out.count;
      for (const [x, y] of [[-hx * sg, -hy], [hx * sg, -hy], [0, hy]]) {
        const p = rot(x, y, hz * sg), w = [p[0] + s.pos[0], p[1] + s.pos[1], p[2] + s.pos[2]];
        out.pos.push(w[0], w[1], w[2]); out.nor.push(...wn);
        out.uv.push((w[0] * wu[0] + w[1] * wu[1] + w[2] * wu[2]) / tile, (w[0] * wv[0] + w[1] * wv[1] + w[2] * wv[2]) / tile);
        out.mat.push(m); out.tint.push(tint);
      }
      out.idx.push(start, start + 1, start + 2);
    }
  } else {
    const seg = 14;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, mid = (a + b) / 2;
      const ax = Math.sin(a) * hx, az = Math.cos(a) * hx, bx = Math.sin(b) * hx, bz = Math.cos(b) * hx;
      face([ax, -hy, az], [bx - ax, 0, bz - az], [0, 2 * hy, 0], [Math.sin(mid), 0, Math.cos(mid)]);
      const start = out.count;
      for (const [x, z] of [[0, 0], [ax, az], [bx, bz]]) {
        const p = rot(x, hy, z);
        out.pos.push(p[0] + s.pos[0], p[1] + s.pos[1], p[2] + s.pos[2]); out.nor.push(...rot(0, 1, 0));
        out.uv.push(x / tile, z / tile); out.mat.push(m); out.tint.push(tint);
      }
      out.idx.push(start, start + 1, start + 2);
    }
  }
}
type V = [number, number, number];

export interface TerrainMesh { positions: Float32Array; normals: Float32Array; layers: Float32Array; indices: Uint32Array; }

export function buildTerrainMesh(map: MapData): TerrainMesh {
  const t = map.terrain, w = t.n + 1, count = w * w;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), layers = new Float32Array(count * 2);
  const h = (i: number, j: number) => t.heights[Math.min(Math.max(j, 0), t.n) * w + Math.min(Math.max(i, 0), t.n)];
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    positions.set([t.origin + i * t.cell, t.heights[k], t.origin + j * t.cell], k * 3);
    const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), ny = 2 * t.cell, l = Math.hypot(nx, ny, nz);
    normals.set([nx / l, ny / l, nz / l], k * 3);
    layers.set([t.layerB[k], t.layerC[k]], k * 2);
  }
  const idx: number[] = [];
  for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
    if (t.holes[j * t.n + i]) continue;
    const a = j * w + i;
    idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  return { positions, normals, layers, indices: new Uint32Array(idx) };
}
