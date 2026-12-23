/**
 * Offline sky-visibility bake. For every static vertex it casts cosine-weighted rays through the
 * Rapier world and stores how much open sky the point sees, giving soft ambient shading in rooms,
 * corners and alleys at no runtime cost. Output: assets/bake/<map>.bin (one byte per vertex).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildMap, MAP_IDS, type MapId } from '@cf/maps';
import { buildMapMesh, buildTerrainMesh } from '@cf/maps/mesh';
import { PhysicsWorld, initPhysics } from '@cf/shared/physics';
import { Rng } from '@cf/shared/math';

const RAYS = 40, REACH = 16;
await initPhysics();
mkdirSync('assets/bake', { recursive: true });
const wanted = process.argv.slice(2) as MapId[];

for (const id of wanted.length ? wanted : MAP_IDS) {
  const t0 = Date.now(), map = buildMap(id), world = new PhysicsWorld(map), rng = new Rng(7);
  const dirs = Array.from({ length: RAYS }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / RAYS), a = i * 2.399963;
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
  const sample = (px: number, py: number, pz: number, nx: number, ny: number, nz: number) => {
    const ax = Math.abs(ny) > 0.9 ? 1 : 0, ay = ax ? 0 : 1;
    let tx = ay * nz, ty = -ax * nz, tz = ax * ny - ay * nx;
    const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const rot = rng.range(0, Math.PI * 2), c = Math.cos(rot), s = Math.sin(rot);
    const o = { x: px + nx * 0.06, y: py + ny * 0.06, z: pz + nz * 0.06 };
    let sum = 0;
    for (const [u0, v0, w] of dirs) {
      const u = u0 * c - v0 * s, v = u0 * s + v0 * c;
      const d = { x: tx * u + bx * v + nx * w, y: ty * u + by * v + ny * w, z: tz * u + bz * v + nz * w };
      const dist = world.rayDistance(o, d, REACH);
      // Open sky counts fully; occluders return a little bounced light that grows with distance.
      sum += dist >= REACH ? (d.y > -0.05 ? 1 : 0.55) : 0.06 + 0.3 * (dist / REACH);
    }
    return sum / RAYS;
  };

  const chunks = buildMapMesh(map), terrain = buildTerrainMesh(map), out: number[] = [];
  const push = (v: number) => out.push(Math.round(Math.min(1, v) * 255));
  for (const ch of chunks) {
    const n = ch.positions.length / 3, centre = new Float32Array(n * 3), weight = new Uint8Array(n);
    // Pull sample points off face edges, where rays would start inside a neighbouring wall.
    for (let i = 0; i < ch.indices.length; i += 3) {
      const [a, b, c] = [ch.indices[i], ch.indices[i + 1], ch.indices[i + 2]];
      for (const v of [a, b, c]) {
        for (let k = 0; k < 3; k++) centre[v * 3 + k] += (ch.positions[a * 3 + k] + ch.positions[b * 3 + k] + ch.positions[c * 3 + k]) / 3;
        weight[v]++;
      }
    }
    for (let v = 0; v < n; v++) {
      const p = [0, 1, 2].map((k) => {
        const from = ch.positions[v * 3 + k], to = centre[v * 3 + k] / Math.max(1, weight[v]);
        return from + (to - from) * 0.3;
      });
      push(sample(p[0], p[1], p[2], ch.normals[v * 3], ch.normals[v * 3 + 1], ch.normals[v * 3 + 2]));
    }
  }
  for (let v = 0; v < terrain.positions.length; v += 3)
    push(sample(terrain.positions[v], terrain.positions[v + 1], terrain.positions[v + 2], terrain.normals[v], terrain.normals[v + 1], terrain.normals[v + 2]));
  for (const p of map.props) push(sample(p.pos[0], p.pos[1] + 2.4, p.pos[2], 0, 1, 0));

  writeFileSync(`assets/bake/${id}.bin`, new Uint8Array(out));
  const tris = chunks.reduce((n, c) => n + c.indices.length / 3, 0) + terrain.indices.length / 3;
  console.log(`${id}: ${map.solids.length} solids, ${chunks.length} chunks, ${tris} tris, ${out.length} baked vertices, ${map.props.length} props, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  world.dispose();
}
