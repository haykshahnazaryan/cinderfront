import { Rng, fbm, clamp, smoothstep } from '@cf/shared/math';
import type {
  Emitter, MapData, MapMeta, MaterialId, Objective, PointLightDef, PropId, PropInstance, Solid, SpawnPoint, Terrain, V3,
} from './types';

export type Side = 'n' | 's' | 'e' | 'w';
export interface Opening { side: Side; at: number; w?: number; floor?: number; kind?: 'door' | 'window' | 'breach'; }

export interface BuildingSpec {
  x: number; z: number; w: number; d: number; yaw?: number; y?: number;
  floors?: number; floorH?: number;
  wall: MaterialId; trim?: MaterialId; inner?: MaterialId; floorMat?: MaterialId;
  chimney?: boolean;
  roof?: 'gable' | 'flat' | 'ruin' | 'none'; roofMat?: MaterialId; roofH?: number;
  doors?: Opening[];
  /** Automatic window spacing in metres, 0 for none. */
  windowGap?: number; windowW?: number; windowH?: number; sill?: number;
  shutters?: boolean;
  /** 0 intact .. 1 mostly collapsed. */
  damage?: number;
  stairs?: 'nw' | 'ne' | 'sw' | 'se' | 'none';
  roofAccess?: boolean;
  /** Interior wall across the short axis, as a fraction of the length. */
  partition?: number;
  furnish?: 'home' | 'factory' | 'barn' | 'church' | 'station' | 'none';
  seed?: number;
}

const WALL = 0.3;

/** Collects map geometry. All coordinates are metres; Y is up; -Z is north. */
export class MapBuilder {
  readonly solids: Solid[] = [];
  readonly props: PropInstance[] = [];
  readonly emitters: Emitter[] = [];
  readonly lights: PointLightDef[] = [];
  readonly objectives: Objective[] = [];
  readonly hotspots: V3[] = [];
  readonly spawns: { allies: SpawnPoint[]; axis: SpawnPoint[]; ffa: SpawnPoint[] } = { allies: [], axis: [], ffa: [] };
  readonly terrain: Terrain;
  private frame = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(readonly half: number, readonly rng: Rng, cell = 1) {
    const n = Math.round((half * 2) / cell), v = (n + 1) * (n + 1);
    this.terrain = {
      n, cell, origin: -half, heights: new Float32Array(v), holes: new Uint8Array(n * n),
      layerB: new Float32Array(v), layerC: new Float32Array(v),
    };
  }

  // ---- local frames -------------------------------------------------------------------------
  within(x: number, y: number, z: number, yaw: number, fn: () => void) {
    const prev = this.frame, p = this.toWorld(x, y, z);
    this.frame = { x: p[0], y: p[1], z: p[2], yaw: prev.yaw + yaw };
    fn();
    this.frame = prev;
  }
  private toWorld(x: number, y: number, z: number): V3 {
    const f = this.frame, s = Math.sin(f.yaw), c = Math.cos(f.yaw);
    return [f.x + x * c + z * s, f.y + y, f.z - x * s + z * c];
  }

  // ---- primitives ---------------------------------------------------------------------------
  add(shape: Solid['shape'], pos: V3, size: V3, mat: MaterialId, o: { rot?: V3; collide?: boolean; render?: boolean } = {}) {
    if (size[0] <= 0.005 || size[1] <= 0.005 || size[2] <= 0.005) return;
    const r = o.rot ?? [0, 0, 0];
    this.solids.push({
      shape, pos: this.toWorld(...pos), size, rot: [r[0], r[1] + this.frame.yaw, r[2]], mat,
      collide: o.collide ?? true, render: o.render ?? true,
    });
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: MaterialId, o?: { rot?: V3; collide?: boolean; render?: boolean }) {
    this.add('box', [x, y, z], [sx, sy, sz], mat, o);
  }
  /** Box given by its base centre instead of its middle. */
  block(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: MaterialId, o?: { rot?: V3; collide?: boolean }) {
    this.add('box', [x, y + sy / 2, z], [sx, sy, sz], mat, o);
  }
  trim(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: MaterialId, rot?: V3) {
    this.add('box', [x, y, z], [sx, sy, sz], mat, { collide: false, rot });
  }
  prop(id: PropId, x: number, z: number, yaw = 0, scale = 1, y?: number) {
    const p = this.toWorld(x, 0, z);
    p[1] = y !== undefined ? this.frame.y + y : this.heightAt(p[0], p[2]);
    this.props.push({ id, pos: p, yaw: yaw + this.frame.yaw, scale });
  }
  light(x: number, y: number, z: number, color = 0xffb066, intensity = 14, range = 11) {
    this.lights.push({ pos: this.toWorld(x, y, z), color, intensity, range });
  }
  emit(kind: Emitter['kind'], x: number, y: number, z: number, scale = 1) {
    this.emitters.push({ kind, pos: this.toWorld(x, y, z), scale });
  }

  // ---- terrain ------------------------------------------------------------------------------
  heightAt(x: number, z: number): number {
    const t = this.terrain;
    const gx = clamp((x - t.origin) / t.cell, 0, t.n - 1e-4), gz = clamp((z - t.origin) / t.cell, 0, t.n - 1e-4);
    const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, w = t.n + 1;
    const a = t.heights[j * w + i], b = t.heights[j * w + i + 1], c = t.heights[(j + 1) * w + i], d = t.heights[(j + 1) * w + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  eachVertex(fn: (x: number, z: number, k: number) => void) {
    const t = this.terrain;
    for (let j = 0; j <= t.n; j++) for (let i = 0; i <= t.n; i++) fn(t.origin + i * t.cell, t.origin + j * t.cell, j * (t.n + 1) + i);
  }
  crater(x: number, z: number, r: number, depth: number) {
    this.eachVertex((vx, vz, k) => {
      const d = Math.hypot(vx - x, vz - z) / r;
      if (d > 1.5) return;
      const t = this.terrain;
      t.heights[k] += d < 1 ? -depth * (1 - d * d) + depth * 0.22 * d * d : depth * 0.22 * (1 - (d - 1) / 0.5);
      t.layerB[k] = Math.max(t.layerB[k], smoothstep(1.4, 0.7, d));
      t.layerC[k] *= smoothstep(0.7, 1.3, d);
    });
  }
  /** Levels terrain inside a rotated rectangle, blending out over `blend` metres. */
  flatten(x: number, z: number, w: number, d: number, yaw: number, y: number, blend = 2.5) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    this.eachVertex((vx, vz, k) => {
      const dx = vx - x, dz = vz - z;
      const lx = Math.abs(dx * c - dz * s) - w / 2, lz = Math.abs(dx * s + dz * c) - d / 2;
      const e = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
      if (e < blend) this.terrain.heights[k] = y + (this.terrain.heights[k] - y) * smoothstep(0, blend, e);
    });
  }
  /** Paints a ground layer along a polyline. */
  road(points: [number, number][], width: number, layer: 'B' | 'C', flattenTo?: number) {
    const target = layer === 'B' ? this.terrain.layerB : this.terrain.layerC;
    this.eachVertex((vx, vz, k) => {
      let best = Infinity;
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, az] = points[i], [bx, bz] = points[i + 1];
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2;
        const t = clamp(((vx - ax) * (bx - ax) + (vz - az) * (bz - az)) / l2, 0, 1);
        best = Math.min(best, Math.hypot(vx - ax - (bx - ax) * t, vz - az - (bz - az) * t));
      }
      const edge = width / 2 + (fbm(vx * 0.4, vz * 0.4, 2, 9) - 0.5) * 1.4;
      const w = smoothstep(edge + 0.8, edge - 0.6, best);
      target[k] = Math.max(target[k], w);
      if (flattenTo !== undefined && best < width) {
        const h = this.terrain.heights;
        h[k] += (flattenTo - h[k]) * smoothstep(width, width / 2, best);
      }
    });
  }
  hole(x0: number, z0: number, x1: number, z1: number) {
    const t = this.terrain;
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const cx = t.origin + (i + 0.5) * t.cell, cz = t.origin + (j + 0.5) * t.cell;
      if (cx > x0 && cx < x1 && cz > z0 && cz < z1) t.holes[j * t.n + i] = 1;
    }
  }

  // ---- architecture -------------------------------------------------------------------------
  /** Straight flight rising along local -Z from (x, y, z). Collides as a smooth ramp. */
  stairs(x: number, y: number, z: number, width: number, rise: number, run: number, yaw: number, mat: MaterialId) {
    this.within(x, y, z, yaw, () => {
      const steps = Math.max(3, Math.round(rise / 0.2)), sh = rise / steps, sd = run / steps;
      for (let i = 0; i < steps; i++) {
        const h = sh * (i + 1);
        this.add('box', [0, h - Math.min(h, 0.5) / 2, -(i + 0.5) * sd], [width, Math.min(h, 0.5), sd + 0.01], mat, { collide: false });
      }
      const len = Math.hypot(rise, run), a = Math.atan2(rise, run), t = 0.2;
      this.add('box', [0, rise / 2 - (t / 2) * Math.cos(a) + 0.03, -run / 2 - (t / 2) * Math.sin(a)], [width, t, len], mat, { rot: [a, 0, 0], render: false });
    });
  }

  /** A wall along local X, centred at the origin, with openings cut out. */
  private wall(len: number, h: number, t: number, mat: MaterialId, inner: MaterialId | null, inSign: number,
    openings: { a: number; b: number; y0: number; y1: number }[], jag = 0) {
    const piece = (a: number, b: number, y0: number, y1: number) => {
      if (b - a < 0.02 || y1 - y0 < 0.02) return;
      this.box((a + b) / 2, (y0 + y1) / 2, 0, b - a, y1 - y0, t, mat);
      if (inner) this.trim((a + b) / 2, (y0 + y1) / 2, inSign * (t / 2 + 0.012), b - a, y1 - y0, 0.024, inner);
    };
    const span = (a: number, b: number, y0: number, y1: number) => {
      if (jag <= 0) return piece(a, b, y0, y1);
      // Broken masonry: stepped columns with a noisy skyline.
      const n = Math.max(1, Math.round((b - a) / 0.55));
      for (let i = 0; i < n; i++) {
        const c0 = a + ((b - a) * i) / n, c1 = a + ((b - a) * (i + 1)) / n, m = (c0 + c1) / 2;
        const nse = fbm(m * 0.33 + this.frame.x, this.frame.z * 0.7 + this.frame.y, 3, 5);
        const top = h * clamp(1.25 - jag * 1.5 * nse - jag * 0.35 + this.rng.range(-0.07, 0.07), 0.08, 1);
        piece(c0, c1, y0, Math.min(y1, Math.round(top / 0.16) * 0.16));
      }
    };
    const sorted = [...openings].sort((p, q) => p.a - q.a);
    let x = -len / 2;
    for (const o of sorted) {
      const a = Math.max(o.a, x), b = Math.min(o.b, len / 2);
      if (b <= a) continue;
      span(x, a, 0, h); span(a, b, 0, o.y0); span(a, b, o.y1, h);
      x = b;
    }
    span(x, len / 2, 0, h);
  }

  building(s: BuildingSpec) {
    const floors = s.floors ?? 2, H = s.floorH ?? 3.1, damage = s.damage ?? 0;
    const trim = s.trim ?? 'concrete', inner = s.inner ?? 'interior', floorMat = s.floorMat ?? 'woodFloor';
    const { w, d } = s, rng = new Rng((s.seed ?? 1) * 7919 + Math.round(s.x * 31 + s.z * 17));
    const roof = s.roof ?? (damage > 0.4 ? 'ruin' : 'flat');
    const doors = s.doors ?? [{ side: 's', at: 0 }];
    const gap = s.windowGap ?? 2.7, winW = s.windowW ?? 1.05, winH = s.windowH ?? 1.45, sill = s.sill ?? 0.95;
    const run = 3.9, sw = 1.25;
    const stairs = s.stairs ?? (floors > 1 || s.roofAccess ? 'nw' : 'none');
    const levels = roof === 'flat' ? floors : floors - 1;

    this.within(s.x, s.y ?? 0, s.z, s.yaw ?? 0, () => {
      // Plinth hides terrain seams and gives the walls a base course.
      this.box(0, -0.42, 0, w + 0.16, 1, d + 0.16, trim);
      this.box(0, 0.04, 0, w - 0.1, 0.1, d - 0.1, floorMat);

      const sides: { side: Side; len: number; x: number; z: number; yaw: number }[] = [
        { side: 's', len: w, x: 0, z: d / 2 - WALL / 2, yaw: 0 },
        { side: 'n', len: w, x: 0, z: -d / 2 + WALL / 2, yaw: Math.PI },
        { side: 'e', len: d - WALL * 2, x: w / 2 - WALL / 2, z: 0, yaw: Math.PI / 2 },
        { side: 'w', len: d - WALL * 2, x: -w / 2 + WALL / 2, z: 0, yaw: -Math.PI / 2 },
      ];

      for (let f = 0; f < floors; f++) {
        const top = f === floors - 1;
        const jag = damage > 0.15 && top ? damage : damage > 0.75 && f === floors - 2 ? damage * 0.55 : 0;
        for (const sd of sides) {
          this.within(sd.x, 0.08 + f * H, sd.z, sd.yaw, () => {
            const open: { a: number; b: number; y0: number; y1: number; kind: string }[] = [];
            for (const o of doors) {
              if (o.side !== sd.side || (o.floor ?? 0) !== f) continue;
              const kind = o.kind ?? 'door', ow = o.w ?? (kind === 'breach' ? 2.4 : 1.3);
              open.push({ a: o.at - ow / 2, b: o.at + ow / 2, y0: kind === 'window' ? sill : 0, y1: kind === 'breach' ? 2.5 : 2.25, kind });
            }
            if (gap > 0) {
              const n = Math.max(1, Math.floor((sd.len - 1) / gap));
              for (let i = 0; i < n; i++) {
                const at = (i - (n - 1) / 2) * gap;
                if (open.some((o) => at + winW / 2 + 0.3 > o.a && at - winW / 2 - 0.3 < o.b)) continue;
                open.push({ a: at - winW / 2, b: at + winW / 2, y0: sill, y1: Math.min(sill + winH, H - 0.3), kind: 'window' });
              }
            }
            this.wall(sd.len, H, WALL, s.wall, inner, -1, open, jag);
            if (jag < 0.55) for (const o of open) this.openingTrim(o, trim, s.shutters ?? false, rng, damage);
          });
        }
        // String course between storeys.
        if (f > 0 && jag === 0) this.ring(w, d, 0.08 + f * H, 0.09, 0.2, trim);
      }

      // Corner piers.
      if (damage < 0.6) for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
        this.trim(cx * (w / 2 - 0.12), 0.08 + (floors * H * (damage > 0.15 ? (floors - 1) / floors : 1)) / 2, cz * (d / 2 - 0.12),
          0.42, floors * H * (damage > 0.15 ? (floors - 1) / floors : 1), 0.42, trim);
      }

      this.floorsAndStairs(s, levels, H, run, sw, stairs, floorMat, damage, rng);
      if (s.partition) this.partition(s, floors, H, damage, inner, rng);
      this.roof(s, roof, floors, H, damage, trim, rng);
      this.furnish(s, floors, H, rng);
    });
  }

  private ring(w: number, d: number, y: number, out: number, h: number, mat: MaterialId) {
    this.trim(0, y, d / 2 + out / 2, w + out * 2, h, out, mat); this.trim(0, y, -d / 2 - out / 2, w + out * 2, h, out, mat);
    this.trim(w / 2 + out / 2, y, 0, out, h, d, mat); this.trim(-w / 2 - out / 2, y, 0, out, h, d, mat);
  }

  private openingTrim(o: { a: number; b: number; y0: number; y1: number; kind: string }, trim: MaterialId, shutters: boolean, rng: Rng, damage: number) {
    if (o.kind === 'breach') return;
    const m = (o.a + o.b) / 2, w = o.b - o.a, h = o.y1 - o.y0, out = WALL / 2 + 0.03;
    this.trim(m, o.y1 + 0.1, out, w + 0.36, 0.2, 0.1, trim);
    for (const s of [-1, 1]) this.trim(m + s * (w / 2 + 0.07), o.y0 + h / 2, out, 0.14, h, 0.07, trim);
    if (o.kind !== 'window') {
      for (const s of [-1, 1]) this.trim(m + s * (w / 2 - 0.03), h / 2, 0, 0.06, h, 0.16, 'woodDark');
      return;
    }
    this.trim(m, o.y0 - 0.05, out + 0.04, w + 0.3, 0.1, 0.2, trim);
    const wrecked = rng.chance(0.25 + damage);
    const fr = 0.055;
    this.trim(m, o.y0 + fr / 2, 0, w, fr, 0.08, 'woodPaint'); this.trim(m, o.y1 - fr / 2, 0, w, fr, 0.08, 'woodPaint');
    for (const s of [-1, 1]) this.trim(m + s * (w / 2 - fr / 2), o.y0 + h / 2, 0, fr, h, 0.08, 'woodPaint');
    if (!wrecked) this.trim(m, o.y0 + h / 2, 0, fr, h, 0.06, 'woodPaint');
    else if (rng.chance(0.35)) for (let i = 0; i < 2; i++) // Boards nailed across a blown-out window.
      this.trim(m, o.y0 + h * (0.3 + i * 0.4), out - 0.02, w + 0.3, 0.17, 0.04, 'woodPlank', [0, 0, rng.range(-0.16, 0.16)]);
    if (shutters) for (const s of [-1, 1]) {
      if (rng.chance(damage * 0.7)) continue;
      this.trim(m + s * (w / 2 + 0.3), o.y0 + h / 2, out + 0.05, 0.54, h + 0.06, 0.05, 'woodPaint', [0, 0, rng.chance(0.15) ? s * 0.12 : 0]);
    }
  }

  private floorsAndStairs(s: BuildingSpec, levels: number, H: number, run: number, sw: number, stairs: string, mat: MaterialId, damage: number, rng: Rng) {
    const { w, d } = s, ix = w / 2 - WALL, iz = d / 2 - WALL;
    const homeWest = stairs !== 'none' && stairs[1] === 'w', north = stairs[0] === 'n';
    // Shallow plans cannot fit two flights end to end, so successive flights swap side walls instead.
    const deep = iz * 2 > run * 2 + 2.6;
    for (let f = 1; f <= levels; f++) {
      const west = deep || f % 2 === 1 ? homeWest : !homeWest;
      const y = 0.08 + f * H, isRoof = f === s.floors! || (f === levels && f === (s.floors ?? 2));
      const reach = stairs !== 'none' && (!isRoof || s.roofAccess);
      // Alternate flights between the two ends of one side wall so they never overlap.
      const alt = f % 2 === 1 ? north : !north;
      const sx = west ? -ix + sw / 2 + 0.02 : ix - sw / 2 - 0.02;
      const z0 = alt ? -iz + 0.9 + run : iz - 0.9 - run;
      if (reach) this.stairs(sx, y - H, z0, sw, H, run, alt ? 0 : Math.PI, isRoof ? 'concrete' : 'woodDark');
      const slabMat = isRoof ? 'concrete' : mat, t = isRoof ? 0.24 : 0.2;
      const hx0 = west ? -ix : ix - sw - 0.08, hx1 = west ? -ix + sw + 0.08 : ix;
      const hz0 = alt ? -iz + 0.9 : iz - 0.9 - run, hz1 = hz0 + run;
      const slab = (x0: number, x1: number, zz0: number, zz1: number) =>
        this.box((x0 + x1) / 2, y - t / 2, (zz0 + zz1) / 2, x1 - x0, t, zz1 - zz0, slabMat);
      const fill = (x0: number, x1: number, zz0: number, zz1: number) => {
        // Shell holes: ragged bites out of damaged upper floors.
        if (damage < 0.35 || x1 - x0 < 3) return slab(x0, x1, zz0, zz1);
        const nx = Math.ceil((x1 - x0) / 1.4), nz = Math.ceil((zz1 - zz0) / 1.4);
        const cx = rng.range(x0 + 2, x1 - 1.4), cz = rng.range(zz0 + 1.5, zz1 - 1.5), r = 1 + damage * 2.2;
        for (let i = 0; i < nx; i++) {
          let start = -1;
          for (let j = 0; j <= nz; j++) {
            const px = x0 + ((i + 0.5) * (x1 - x0)) / nx, pz = zz0 + ((j + 0.5) * (zz1 - zz0)) / nz;
            const solid = j < nz && Math.hypot(px - cx, pz - cz) > r;
            if (solid && start < 0) start = j;
            if (!solid && start >= 0) {
              slab(x0 + (i * (x1 - x0)) / nx, x0 + ((i + 1) * (x1 - x0)) / nx, zz0 + (start * (zz1 - zz0)) / nz, zz0 + (j * (zz1 - zz0)) / nz);
              start = -1;
            }
          }
        }
      };
      if (reach) {
        fill(west ? hx1 : -ix, west ? ix : hx0, -iz, iz);
        slab(hx0, hx1, -iz, hz0); slab(hx0, hx1, hz1, iz);
        const rail = west ? hx1 : hx0;
        this.trim(rail, y + 0.95, (hz0 + hz1) / 2, 0.06, 0.07, run, 'woodDark');
        for (let i = 0; i <= 5; i++) this.trim(rail, y + 0.48, hz0 + (run * i) / 5, 0.05, 0.95, 0.05, 'woodDark');
      } else fill(-ix, ix, -iz, iz);
      for (let i = 1; i < Math.floor(w / 1.6); i++) {
        const bx = -ix + i * 1.6;
        if (reach && bx > hx0 - 0.1 && bx < hx1 + 0.1) continue;
        if (damage < 0.5) this.trim(bx, y - t - 0.07, 0, 0.12, 0.16, d - WALL * 2, 'woodDark');
      }
    }
  }

  private partition(s: BuildingSpec, floors: number, H: number, damage: number, inner: MaterialId, rng: Rng) {
    const alongX = s.w >= s.d, len = (alongX ? s.d : s.w) - WALL * 2, at = (s.partition! - 0.5) * (alongX ? s.w : s.d);
    for (let f = 0; f < floors; f++) {
      if (damage > 0.4 && f === floors - 1) continue;
      this.within(alongX ? at : 0, 0.08 + f * H, alongX ? 0 : at, alongX ? Math.PI / 2 : 0, () => {
        const door = rng.range(-0.18, 0.18) * len;
        this.wall(len, H - 0.2, 0.16, inner, null, 1, [{ a: door - 0.65, b: door + 0.65, y0: 0, y1: 2.2 }]);
        for (const sgn of [-1, 1]) this.trim(door + sgn * 0.62, 1.1, 0, 0.07, 2.2, 0.2, 'woodDark');
      });
    }
  }

  private roof(s: BuildingSpec, kind: string, floors: number, H: number, damage: number, trim: MaterialId, rng: Rng) {
    const { w, d } = s, y = 0.08 + floors * H, mat = s.roofMat ?? 'roofTile';
    if (kind === 'flat') {
      const ph = 0.75;
      for (const [x, z, sx, sz] of [[0, d / 2 - 0.12, w, 0.24], [0, -d / 2 + 0.12, w, 0.24], [w / 2 - 0.12, 0, 0.24, d], [-w / 2 + 0.12, 0, 0.24, d]])
        this.block(x, y, z, sx, ph, sz, s.wall);
      this.ring(w, d, y + ph, 0.06, 0.14, trim); this.ring(w, d, y - 0.05, 0.16, 0.26, trim);
      this.block(w * 0.28, y, -d * 0.22, 0.8, 1.7, 0.6, 'brickDark');
    } else if (kind === 'gable') {
      const rh = s.roofH ?? d * 0.42, over = 0.4, half = d / 2 + over;
      const drop = (over * rh) / (d / 2), slope = Math.atan2(rh + drop, half), len = Math.hypot(rh + drop, half);
      for (const sg of [-1, 1]) {
        const cy = y + (rh - drop) / 2 + 0.1, cz = (sg * half) / 2;
        this.box(0, cy, cz, w + over * 2, 0.14, len, mat, { rot: [sg * slope, 0, 0] });
        this.trim(0, y - drop + 0.06, sg * half, w + over * 2, 0.1, 0.12, 'woodDark');
      }
      this.trim(0, y + rh + 0.16, 0, w + over * 2, 0.14, 0.26, mat);
      for (const sg of [-1, 1]) this.add('prism', [sg * (w / 2 - WALL / 2), y + rh / 2, 0], [d - 0.05, rh, WALL], s.wall, { rot: [0, Math.PI / 2, 0] });
      if (s.chimney ?? true) {
        this.block(w * 0.3, y + rh * 0.35, d * 0.12, 0.75, rh * 0.95, 0.75, 'brickRed');
        this.block(w * 0.3, y + rh * 1.3, d * 0.12, 0.9, 0.16, 0.9, trim);
      }
    } else if (kind === 'ruin') {
      // Collapsed rafters rest on the top storey and against its walls.
      const top = y - H + 0.12;
      for (let i = 0; i < Math.floor(w / 3); i++) {
        const len = rng.range(2.4, 4.2), tilt = rng.range(0.25, 0.75);
        this.trim(rng.range(-0.4, 0.4) * w, top + (Math.sin(tilt) * len) / 2, rng.range(-0.28, 0.28) * d, 0.16, 0.2, len, 'woodDark', [rng.pick([-1, 1]) * tilt, rng.range(-0.5, 0.5), 0]);
      }
      const chunks = Math.round(3 + damage * 6);
      for (let i = 0; i < chunks; i++) {
        const side = rng.pick([[0, d / 2 + 1.1, w], [0, -d / 2 - 1.1, w], [w / 2 + 1.1, 0, -d], [-w / 2 - 1.1, 0, -d]]);
        const along = rng.range(-0.4, 0.4) * Math.abs(side[2]);
        const px = side[2] > 0 ? along : side[0], pz = side[2] > 0 ? side[1] : along;
        const blocked = (s.doors ?? []).some((o) => (o.floor ?? 0) === 0 && Math.abs((side[2] > 0 ? along : (o.side === 'e' ? -along : along)) - o.at) < 2.6
          && ((o.side === 's' && side[1] > 0) || (o.side === 'n' && side[1] < 0) || (o.side === 'e' && side[0] > 0) || (o.side === 'w' && side[0] < 0)));
        const doorNear = (s.doors ?? []).some((o) => (o.floor ?? 0) === 0 && Math.abs(Math.abs(along) - Math.abs(o.at)) < 2.4
          && ((o.side === 's' && side[1] > 0) || (o.side === 'n' && side[1] < 0) || (o.side === 'e' && side[0] > 0) || (o.side === 'w' && side[0] < 0)));
        if (!blocked && !doorNear) this.prop(rng.chance(0.4) ? 'rubbleL' : 'rubbleS', px, pz, rng.range(0, 6), rng.range(0.8, 1.25));
      }
    }
  }

  private furnish(s: BuildingSpec, floors: number, H: number, rng: Rng) {
    const kind = s.furnish ?? 'home';
    if (kind === 'none') return;
    const ix = s.w / 2 - 0.9, iz = s.d / 2 - 0.9;
    // Hug the wall opposite the stairs so furniture never blocks a flight.
    const st = s.stairs ?? 'nw', side = st !== 'none' && st[1] === 'w' ? 1 : -1;
    const blocked = (x: number, z: number) => (s.doors ?? [{ side: 's', at: 0 }]).some((o) => {
      const dx = o.side === 's' || o.side === 'n' ? (o.side === 'n' ? -o.at : o.at) : (o.side === 'e' ? s.w / 2 : -s.w / 2);
      const dz = o.side === 's' ? s.d / 2 : o.side === 'n' ? -s.d / 2 : (o.side === 'e' ? -o.at : o.at);
      return Math.hypot(dx - x, dz - z) < 2;
    });
    const put = (id: PropId, x: number, z: number, yaw: number, y: number) => { if (!blocked(x, z)) this.prop(id, x, z, yaw, 1, y); };
    for (let f = 0; f < Math.min(floors, (s.damage ?? 0) > 0.35 ? 1 : floors); f++) {
      const y = 0.09 + f * H;
      if (kind === 'home') {
        put('shelf', side * (ix + 0.32), rng.range(-0.4, 0.4) * iz, side * -Math.PI / 2, y);
        if (f === 0) {
          put('table', side * ix * 0.45, -iz * 0.35, rng.range(-0.2, 0.2), y);
          put('chair', side * ix * 0.45 + 0.4, -iz * 0.35 + 0.8, rng.range(2.6, 3.6), y);
          put('stove', side * ix, -iz, side * -Math.PI / 2, y);
        } else put('bed', side * (ix - 0.1), iz - 0.5, rng.pick([0, Math.PI]), y);
        if (rng.chance(0.5)) put('crate', side * ix * 0.7, iz * 0.75, rng.range(0, 1), y);
      } else if (kind === 'factory') {
        for (let i = 0; i < 3; i++) put('machine', side * ix * 0.35, -iz + 1.4 + i * (iz * 0.8), 0, y);
        put('barrel', side * ix, iz * 0.8, 0, y); put('barrel', side * (ix - 0.8), iz * 0.85, 0, y); put('crate', side * ix, -iz, 0.3, y);
      } else if (kind === 'barn') {
        put('haystack', side * ix * 0.7, -iz * 0.6, 0.3, y); put('haystack', side * ix * 0.75, iz * 0.55, 1.1, y); put('cart', 0, -iz * 0.4, 1.2, y);
      } else if (kind === 'station') {
        for (let i = -1; i <= 1; i++) put('bench', i * ix * 0.5, 0, 0, y);
        put('crate', ix * side, -iz, 0.2, y); put('crate', (ix - 1) * side, -iz, 0.5, y);
      }
    }
  }

  /** Scatter props inside a rectangle, skipping anything that lands on a solid footprint. */
  scatter(id: PropId, count: number, x0: number, z0: number, x1: number, z1: number, scale: [number, number], avoid: (x: number, z: number) => boolean = () => false) {
    for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
      const x = this.rng.range(x0, x1), z = this.rng.range(z0, z1);
      if (avoid(x, z) || this.nearSpawn(x, z, 3.2) || this.occupied(x, z, 1.2)) continue;
      this.prop(id, x, z, this.rng.range(0, Math.PI * 2), this.rng.range(...scale));
      i++;
    }
  }
  /** Conservative footprint test against collidable solids and existing props. */
  occupied(x: number, z: number, pad: number): boolean {
    for (const s of this.solids) {
      if (!s.collide || s.pos[1] + s.size[1] / 2 < -0.6) continue;
      const c = Math.cos(s.rot[1]), n = Math.sin(s.rot[1]), dx = x - s.pos[0], dz = z - s.pos[2];
      if (Math.abs(dx * c - dz * n) < s.size[0] / 2 + pad && Math.abs(dx * n + dz * c) < s.size[2] / 2 + pad) return true;
    }
    for (const p of this.props) if (Math.hypot(p.pos[0] - x, p.pos[2] - z) < 1.6 + pad) return true;
    return false;
  }

  /** Spawns must be declared before scattering so nothing is dropped on top of them. */
  private nearSpawn(x: number, z: number, r: number): boolean {
    const { allies, axis, ffa } = this.spawns;
    return [allies, axis, ffa].some((l) => l.some((s) => Math.hypot(s.pos[0] - x, s.pos[2] - z) < r));
  }
  /** Re-seats spawns on the final terrain once craters and flattening are done. */
  private settleSpawns() {
    for (const l of [this.spawns.allies, this.spawns.axis]) for (const s of l) s.pos[1] = this.heightAt(s.pos[0], s.pos[2]) + 0.15;
  }

  /** Ring of ruined shells beyond the playable area so streets end in a city, not a cliff. */
  backdrop(mats: MaterialId[], count: number, height: [number, number], ruin: number) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.rng.range(-0.06, 0.06), k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const d = (this.half + this.rng.range(9, 26)) * k, w = this.rng.range(11, 20), h = this.rng.range(...height), mat = this.rng.pick(mats);
      this.within(Math.cos(a) * d, 0, Math.sin(a) * d, this.rng.pick([0, 0.1, -0.12, Math.PI / 2]), () => {
        const cols = 6;
        for (let c = 0; c < cols; c++) {
          const top = Math.max(2.5, h * (1 - (this.rng.chance(ruin) ? this.rng.range(0.1, 0.55) : 0))), cw = w / cols;
          this.box((c - (cols - 1) / 2) * cw, top / 2 - 1, 0, cw, top + 2, 10 + (c % 2) * 0.5, mat, { collide: false });
          for (let y = 1.3; y < top - 1.6; y += 3.1) for (const s of [-1, 1]) this.trim((c - (cols - 1) / 2) * cw, y + 0.8, s * (5.02 + (c % 2) * 0.25), cw * 0.42, 1.5, 0.08, 'glass');
        }
      });
    }
  }

  spawnGroup(kind: 'allies' | 'axis' | 'ffa', x: number, z: number, cols: number, rows: number, gap: number, yaw: number) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const px = x + (c - (cols - 1) / 2) * gap, pz = z + (r - (rows - 1) / 2) * gap;
      this.spawns[kind].push({ pos: [px, this.heightAt(px, pz) + 0.15, pz], yaw });
    }
  }
  ffa(points: [x: number, z: number, y?: number][]) {
    for (const [x, z, y] of points) this.spawns.ffa.push({ pos: [x, (y ?? this.heightAt(x, z)) + 0.15, z], yaw: Math.atan2(x, z) });
  }

  finish(meta: MapMeta, extra: Pick<MapData, 'cinematic' | 'atmosphere'>): MapData {
    this.settleSpawns();
    const m = this.half - 3;
    return {
      ...meta, ...extra, bounds: { minX: -m, maxX: m, minZ: -m, maxZ: m },
      terrain: this.terrain, solids: this.solids, props: this.props, spawns: this.spawns, objectives: this.objectives,
      emitters: this.emitters, lights: this.lights, hotspots: this.hotspots,
    };
  }
}
