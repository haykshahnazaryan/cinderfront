import RAPIER from '@dimforge/rapier3d-compat';
import type { Mesh } from './kit';
await RAPIER.init();

/** Darkens creases and contact areas by casting short rays from every vertex and storing the result in vertex colour. */
export function bakeAo(parts: Mesh[], reach: number, strength: number, rays: number) {
  const live = parts.filter((m) => m.idx.length); if (!live.length) return; const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  // Rapier is happiest with everyday sizes, so work at a scale where the reach is one unit.
  const k = 1 / reach; for (const m of live) world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(m.pos, (v) => v * k), Uint32Array.from(m.idx))); world.step();
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), dirs = Array.from({ length: rays }, (_, i) => { const r = Math.sqrt((i + 0.5) / rays) * 0.96, a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; }), cache = new Map<string, number>();
  for (const m of live) for (let i = 0; i < m.pos.length; i += 3) {
    const [px, py, pz, nx, ny, nz] = [m.pos[i], m.pos[i + 1], m.pos[i + 2], m.nor[i], m.nor[i + 1], m.nor[i + 2]], key = `${px.toFixed(4)},${py.toFixed(4)},${pz.toFixed(4)},${nx.toFixed(1)},${ny.toFixed(1)},${nz.toFixed(1)}`; let v = cache.get(key);
    if (v === undefined) {
      const ax = Math.abs(ny) > 0.9 ? 1 : 0, ay = ax ? 0 : 1; let tx = ay * nz, ty = -ax * nz, tz = ax * ny - ay * nx; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx; ray.origin = { x: px * k + nx * 0.035, y: py * k + ny * 0.035, z: pz * k + nz * 0.035 }; let sum = 0;
      for (const [a, b, c] of dirs) { ray.dir = { x: tx * a + bx * b + nx * c, y: ty * a + by * b + ny * c, z: tz * a + bz * b + nz * c }; const h = world.castRay(ray, 1, true); sum += h ? Math.min(1, h.timeOfImpact) ** 0.7 : 1; } v = 1 - strength * (1 - sum / rays); cache.set(key, v);
    }
    m.col[i] *= v; m.col[i + 1] *= v; m.col[i + 2] *= v;
  }
  world.free();
}
