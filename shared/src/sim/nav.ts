import { hash2, type Vec3 } from '../math';
import type { PhysicsWorld } from '../physics';

const DOWN = { x: 0, y: -1, z: 0 };
const OFFSETS = [[0, 0], [0.33, 0], [-0.33, 0], [0, 0.33], [0, -0.33], [0.33, 0.33], [-0.33, 0.33], [0.33, -0.33], [-0.33, -0.33]];
const NEIGHBOURS = [[1, 0], [0, 1], [1, 1], [-1, 1]];

/**
 * Layered navigation grid sampled from the real collision world: every storey, stairwell and
 * tunnel that a player capsule fits in becomes a node, so bots can use the whole map.
 */
export class NavGrid {
  readonly x: number[] = []; readonly y: number[] = []; readonly z: number[] = [];
  private readonly columns = new Map<number, number[]>();
  private readonly links: number[][] = [];
  private readonly costs: number[][] = [];
  /** Nodes reachable from the team spawns; goals are only ever picked from here. */
  readonly reachable: number[] = [];
  private isReachable!: Uint8Array;
  private g!: Float32Array; private from!: Int32Array; private stamp!: Uint32Array; private closed!: Uint32Array; private run = 0;
  private readonly minX: number; private readonly minZ: number; private readonly w: number; private readonly h: number;

  constructor(private readonly world: PhysicsWorld) {
    const b = world.map.bounds;
    this.minX = Math.floor(b.minX); this.minZ = Math.floor(b.minZ);
    this.w = Math.ceil(b.maxX) - this.minX; this.h = Math.ceil(b.maxZ) - this.minZ;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) this.column(i, j);
    for (let n = 0; n < this.x.length; n++) { this.links.push([]); this.costs.push([]); }
    this.connect();
    this.flood();
    const c = this.x.length;
    this.g = new Float32Array(c); this.from = new Int32Array(c); this.stamp = new Uint32Array(c); this.closed = new Uint32Array(c);
  }
  get size() { return this.x.length; }
  pos(n: number): Vec3 { return { x: this.x[n], y: this.y[n], z: this.z[n] }; }

  private column(i: number, j: number) {
    const cx = this.minX + i + 0.5, cz = this.minZ + j + 0.5, found: number[] = [];
    for (const [ox, oz] of OFFSETS) {
      const x = cx + ox, z = cz + oz;
      let y = 24;
      while (y > -7) {
        const d = this.world.rayDistance({ x, y, z }, DOWN, 40);
        if (d >= 40) break;
        if (d < 0.01) { y -= 0.3; continue; }
        const at = y - d;
        if (!found.some((n) => Math.abs(this.y[n] - at) < 0.9)) {
          const hit = this.world.raycast({ x, y: at + 0.3, z }, DOWN, 0.6);
          if (hit && hit.normal.y > 0.6 && this.world.canStand({ x, y: at + 0.02, z })) { found.push(this.x.length); this.x.push(x); this.y.push(at); this.z.push(z); }
        }
        y = at - 0.25;
      }
    }
    if (found.length) this.columns.set(j * this.w + i, found);
  }

  private walkable(a: number, b: number): boolean {
    const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], len = Math.hypot(dx, dz), px = (-dz / len) * 0.24, pz = (dx / len) * 0.24;
    for (const h of [0.55, 1.45]) for (const s of [-1, 1]) {
      if (!this.world.clear({ x: this.x[a] + px * s, y: this.y[a] + h, z: this.z[a] + pz * s }, { x: this.x[b] + px * s, y: this.y[b] + h, z: this.z[b] + pz * s })) return false;
    }
    return true;
  }
  private connect() {
    const link = (a: number, b: number, c: number) => { this.links[a].push(b); this.costs[a].push(c); };
    for (const [key, nodes] of this.columns) {
      const i = key % this.w, j = Math.floor(key / this.w);
      for (const [di, dj] of NEIGHBOURS) {
        if (i + di < 0 || i + di >= this.w) continue;
        const other = this.columns.get((j + dj) * this.w + i + di);
        if (!other) continue;
        for (const a of nodes) for (const b of other) {
          const dh = this.y[b] - this.y[a], len = Math.hypot(this.x[b] - this.x[a], this.z[b] - this.z[a]);
          if (Math.abs(dh) > 3.1 || len < 0.05) continue;
          let ok = Math.abs(dh) <= 0.4;
          if (!ok && Math.abs(dh) / len < 1.15) {
            // Steeper than a step: only a ramp or staircase has ground halfway between.
            const top = Math.max(this.y[a], this.y[b]) + 0.5, d = this.world.rayDistance({ x: (this.x[a] + this.x[b]) / 2, y: top, z: (this.z[a] + this.z[b]) / 2 }, DOWN, 3);
            ok = Math.abs(top - d - (this.y[a] + this.y[b]) / 2) < 0.28;
          }
          if (ok) { if (this.walkable(a, b)) { const c = Math.hypot(len, dh * 1.4); link(a, b, c); link(b, a, c); } }
          else if (Math.abs(dh) > 0.6) {
            // One-way drop off a ledge.
            const [hi, lo] = dh < 0 ? [a, b] : [b, a], lip = { x: this.x[lo], y: this.y[hi] + 0.6, z: this.z[lo] };
            if (this.world.clear({ x: this.x[hi], y: this.y[hi] + 0.6, z: this.z[hi] }, lip) && this.world.clear(lip, { ...lip, y: this.y[lo] + 0.3 })) link(hi, lo, len + 4 + Math.abs(dh));
          }
        }
      }
    }
  }
  private flood() {
    this.isReachable = new Uint8Array(this.x.length);
    const stack: number[] = [], s = this.world.map.spawns;
    for (const sp of [...s.allies, ...s.axis]) { const n = this.nearest({ x: sp.pos[0], y: sp.pos[1], z: sp.pos[2] }, false); if (n >= 0 && !this.isReachable[n]) { this.isReachable[n] = 1; stack.push(n); } }
    while (stack.length) { const n = stack.pop()!; this.reachable.push(n); for (const m of this.links[n]) if (!this.isReachable[m]) { this.isReachable[m] = 1; stack.push(m); } }
  }

  nearest(p: Vec3, reachable = true): number {
    const ci = Math.floor(p.x) - this.minX, cj = Math.floor(p.z) - this.minZ;
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 5 && best < 0; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || i >= this.w) continue;
      for (const n of this.columns.get(j * this.w + i) ?? []) {
        if (reachable && !this.isReachable[n]) continue;
        const d = Math.hypot(this.x[n] - p.x, (this.y[n] - p.y) * 2.5, this.z[n] - p.z);
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }

  /** A* with per-seed cost noise, so different bots choose different streets. */
  path(start: number, goal: number, seed: number): Vec3[] | null {
    if (start < 0 || goal < 0) return null;
    const run = ++this.run, { g, from, stamp, closed } = this, heap: number[] = [], pri: number[] = [];
    const h = (n: number) => Math.hypot(this.x[n] - this.x[goal], this.y[n] - this.y[goal], this.z[n] - this.z[goal]);
    const push = (n: number, p: number) => { let i = heap.length; heap.push(n); pri.push(p); while (i > 0) { const q = (i - 1) >> 1; if (pri[q] <= p) break; heap[i] = heap[q]; pri[i] = pri[q]; i = q; } heap[i] = n; pri[i] = p; };
    const pop = () => {
      const top = heap[0], n = heap.pop()!, p = pri.pop()!;
      if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && pri[c + 1] < pri[c]) c++; if (pri[c] >= p) break; heap[i] = heap[c]; pri[i] = pri[c]; i = c; } heap[i] = n; pri[i] = p; }
      return top;
    };
    g[start] = 0; from[start] = -1; stamp[start] = run; push(start, h(start));
    while (heap.length) {
      const n = pop();
      if (closed[n] === run) continue;
      closed[n] = run;
      if (n === goal) {
        const out: Vec3[] = [];
        for (let k = goal; k >= 0; k = from[k]) out.push(this.pos(k));
        return this.smooth(out.reverse());
      }
      const ls = this.links[n], cs = this.costs[n];
      for (let k = 0; k < ls.length; k++) {
        const m = ls[k];
        if (closed[m] === run) continue;
        const c = g[n] + cs[k] * (1 + 0.9 * hash2(Math.floor(this.x[m] / 9), Math.floor(this.z[m] / 9) + Math.floor(this.y[m] / 3) * 101, seed));
        if (stamp[m] !== run || c < g[m]) { stamp[m] = run; g[m] = c; from[m] = n; push(m, c + h(m)); }
      }
    }
    return null;
  }
  /** Drops waypoints that can be skipped in a straight, level, unobstructed line. */
  private smooth(p: Vec3[]): Vec3[] {
    if (p.length < 3) return p;
    const out = [p[0]];
    let a = 0;
    while (a < p.length - 1) {
      let b = Math.min(a + 7, p.length - 1);
      for (; b > a + 1; b--) if (Math.abs(p[b].y - p[a].y) < 0.15 && this.straight(p, a, b)) break;
      out.push(p[b]); a = b;
    }
    return out;
  }
  private straight(p: Vec3[], a: number, b: number): boolean {
    for (let k = a + 1; k < b; k++) if (Math.abs(p[k].y - p[a].y) > 0.2) return false;
    const dx = p[b].x - p[a].x, dz = p[b].z - p[a].z, len = Math.hypot(dx, dz) || 1, ox = (-dz / len) * 0.32, oz = (dx / len) * 0.32;
    for (const h of [0.45, 1.4]) for (const s of [-1, 1]) if (!this.world.clear({ x: p[a].x + ox * s, y: p[a].y + h, z: p[a].z + oz * s }, { x: p[b].x + ox * s, y: p[b].y + h, z: p[b].z + oz * s })) return false;
    // Do not cut across stairwells or tunnel mouths.
    const n = Math.ceil(len / 0.8);
    for (let k = 1; k < n; k++) { const t = k / n, y = p[a].y + (p[b].y - p[a].y) * t + 0.4; if (this.world.rayDistance({ x: p[a].x + dx * t, y, z: p[a].z + dz * t }, DOWN, 1.2) > 0.85) return false; }
    return true;
  }
}
