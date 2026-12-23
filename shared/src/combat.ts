import { GRENADE } from '@cf/weapons';
import { eyeHeight } from './movement';
import type { Vec3 } from './math';
import type { PhysicsWorld } from './physics';

export type BodyPart = 'head' | 'torso' | 'legs';
export interface Pose { pos: Vec3; crouchT: number; }

function raySphere(o: Vec3, d: Vec3, cx: number, cy: number, cz: number, r: number): number {
  const x = o.x - cx, y = o.y - cy, z = o.z - cz, b = x * d.x + y * d.y + z * d.z, c = x * x + y * y + z * z - r * r;
  const h = b * b - c;
  if (h < 0) return Infinity;
  const t = -b - Math.sqrt(h);
  return t >= 0 ? t : c <= 0 ? 0 : Infinity;
}
/** Ray against a vertical capsule whose axis runs from y0 to y1. */
function rayCapsule(o: Vec3, d: Vec3, cx: number, cz: number, y0: number, y1: number, r: number): number {
  const x = o.x - cx, z = o.z - cz, a = d.x * d.x + d.z * d.z, b = x * d.x + z * d.z, c = x * x + z * z - r * r;
  let best = Infinity;
  if (a > 1e-8) {
    const h = b * b - a * c;
    if (h >= 0) { const t = (-b - Math.sqrt(h)) / a, y = o.y + d.y * t; if (t >= 0 && y >= y0 && y <= y1) best = t; }
  }
  return Math.min(best, raySphere(o, d, cx, y0, cz, r), raySphere(o, d, cx, y1, cz, r));
}

/** Tests a shot against one player's head, torso and legs. */
export function hitPlayer(o: Vec3, d: Vec3, max: number, p: Pose): { dist: number; part: BodyPart } | null {
  const { x, y, z } = p.pos, k = 1 - 0.34 * p.crouchT, eye = y + eyeHeight(p);
  const head = raySphere(o, d, x, eye, z, 0.145);
  const torso = rayCapsule(o, d, x, z, y + 1.0 * k, y + 1.32 * k, 0.25);
  const legs = rayCapsule(o, d, x, z, y + 0.18, y + 0.8 * k, 0.19);
  const dist = Math.min(head, torso, legs);
  if (dist > max) return null;
  return { dist, part: dist === head ? 'head' : dist === torso ? 'torso' : 'legs' };
}

/** Applies a spread offset to a view direction. */
export function spreadDir(yaw: number, pitch: number, ax: number, ay: number): Vec3 {
  const y = yaw + ax / Math.max(0.3, Math.cos(pitch)), p = pitch + ay, c = Math.cos(p);
  return { x: -Math.sin(y) * c, y: Math.sin(p), z: -Math.cos(y) * c };
}

/** Blast damage with line-of-sight checks to the chest and head, 0 when shielded or out of range. */
export function blastDamage(at: Vec3, p: Pose, world: PhysicsWorld): number {
  const chest = { x: p.pos.x, y: p.pos.y + 1.1 - 0.35 * p.crouchT, z: p.pos.z }, head = { ...chest, y: p.pos.y + eyeHeight(p) };
  const d = Math.hypot(chest.x - at.x, chest.y - at.y, chest.z - at.z);
  if (d > GRENADE.radius) return 0;
  const from = { x: at.x, y: at.y + 0.15, z: at.z }, seen = (world.clear(from, chest) ? 0.65 : 0) + (world.clear(from, head) ? 0.35 : 0);
  const f = d <= GRENADE.inner ? 1 : 1 - (d - GRENADE.inner) / (GRENADE.radius - GRENADE.inner);
  return GRENADE.damage * f * seen;
}

export interface Grenade { id: number; weapon: string; owner: number; pos: Vec3; vel: Vec3; fuse: number; }

/** Bouncing projectile step; returns true when it detonates. */
export function stepGrenade(g: Grenade, dt: number, world: PhysicsWorld): boolean {
  g.fuse -= dt;
  g.vel.y -= 12 * dt;
  const sp = Math.hypot(g.vel.x, g.vel.y, g.vel.z);
  if (sp > 0.05) {
    const d = { x: g.vel.x / sp, y: g.vel.y / sp, z: g.vel.z / sp }, step = sp * dt, hit = world.raycast(g.pos, d, step + 0.06);
    if (hit) {
      const n = hit.normal, vn = g.vel.x * n.x + g.vel.y * n.y + g.vel.z * n.z, e = 1 + GRENADE.bounce, fr = 0.72;
      g.pos = { x: hit.point.x + n.x * 0.07, y: hit.point.y + n.y * 0.07, z: hit.point.z + n.z * 0.07 };
      g.vel = { x: (g.vel.x - vn * n.x * e) * fr, y: (g.vel.y - vn * n.y * e) * (Math.abs(n.y) > 0.6 ? 1 : fr), z: (g.vel.z - vn * n.z * e) * fr };
      if (n.y > 0.6 && Math.abs(g.vel.y) < 0.9) g.vel.y = 0;
    } else { g.pos.x += g.vel.x * dt; g.pos.y += g.vel.y * dt; g.pos.z += g.vel.z * dt; }
  }
  return g.fuse <= 0;
}
