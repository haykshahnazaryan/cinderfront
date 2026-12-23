import RAPIER from '@dimforge/rapier3d-compat';
import type { MapData, Solid } from '@cf/maps/types';
import { propColliders } from '@cf/maps/props';
import { PLAYER } from './constants';
import type { Vec3 } from './math';

const G_STATIC = 0x0001, G_PROBE = 0x0002;
const groups = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
/** Query filter that only sees map geometry, never the player probes. */
const Q_STATIC = groups(0xffff, G_STATIC);

let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());

export interface RayHit { dist: number; point: Vec3; normal: Vec3; surface: string; }
export interface MoveResult { x: number; y: number; z: number; grounded: boolean; }

export type Quat = { x: number; y: number; z: number; w: number };

/** Quaternion for the YXZ Euler order used by every map solid. */
export function quatYXZ(rx: number, ry: number, rz: number): Quat {
  const c1 = Math.cos(rx / 2), c2 = Math.cos(ry / 2), c3 = Math.cos(rz / 2);
  const s1 = Math.sin(rx / 2), s2 = Math.sin(ry / 2), s3 = Math.sin(rz / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3, y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3, w: c1 * c2 * c3 + s1 * s2 * s3,
  };
}

/**
 * Rapier-backed collision world for one map. Holds only static geometry plus two reusable
 * kinematic probes; all players are swept through it one at a time, so one instance serves a
 * whole room on the server and the same code predicts the local player on the client.
 */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly stand: RAPIER.Collider;
  private readonly crouch: RAPIER.Collider;
  private readonly surfaces = new Map<number, string>();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly standShape = new RAPIER.Capsule(PLAYER.standHeight / 2 - PLAYER.radius, PLAYER.radius - 0.03);

  constructor(readonly map: MapData) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.addTerrain(map);
    for (const s of map.solids) if (s.collide) this.addSolid(s);
    for (const p of map.props) {
      for (const c of propColliders(p)) this.addSolid(c);
    }
    this.addBounds(map);

    const probe = (h: number) => this.world.createCollider(
      RAPIER.ColliderDesc.capsule(h / 2 - PLAYER.radius, PLAYER.radius)
        .setTranslation(0, -500, 0).setCollisionGroups(groups(G_PROBE, G_STATIC)));
    this.stand = probe(PLAYER.standHeight);
    this.crouch = probe(PLAYER.crouchHeight);

    this.controller = this.world.createCharacterController(0.02);
    this.controller.enableAutostep(PLAYER.stepHeight, 0.15, false);
    this.controller.enableSnapToGround(0.35);
    this.controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((56 * Math.PI) / 180);
    this.controller.setSlideEnabled(true);
    // One step builds the broad-phase tree; nothing in the world moves afterwards.
    this.world.step();
  }

  private track(c: RAPIER.Collider, surface: string) { this.surfaces.set(c.handle, surface); }

  private addTerrain(map: MapData) {
    const t = map.terrain, n = t.n;
    const verts = new Float32Array((n + 1) * (n + 1) * 3);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i;
      verts[k * 3] = t.origin + i * t.cell;
      verts[k * 3 + 1] = t.heights[k];
      verts[k * 3 + 2] = t.origin + j * t.cell;
    }
    const idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (t.holes[j * n + i]) continue;
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    this.track(this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, new Uint32Array(idx)).setCollisionGroups(groups(G_STATIC, 0xffff))), 'ground');
  }

  private addSolid(s: Solid) {
    const [sx, sy, sz] = s.size;
    let desc: RAPIER.ColliderDesc | null;
    if (s.shape === 'cyl') desc = RAPIER.ColliderDesc.cylinder(sy / 2, sx / 2);
    else if (s.shape === 'prism') {
      const x = sx / 2, y = sy / 2, z = sz / 2;
      desc = RAPIER.ColliderDesc.convexHull(new Float32Array([
        -x, -y, -z, x, -y, -z, 0, y, -z, -x, -y, z, x, -y, z, 0, y, z]));
    } else desc = RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2);
    if (!desc) return;
    desc.setTranslation(s.pos[0], s.pos[1], s.pos[2])
      .setRotation(quatYXZ(s.rot[0], s.rot[1], s.rot[2]))
      .setCollisionGroups(groups(G_STATIC, 0xffff));
    this.track(this.world.createCollider(desc), s.mat);
  }

  private addBounds(map: MapData) {
    const b = map.bounds, h = 40, t = 2;
    const wall = (x: number, z: number, hx: number, hz: number) => this.track(this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, h, hz).setTranslation(x, 0, z)
        .setCollisionGroups(groups(G_STATIC, G_PROBE))), 'boundary');
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const hx = (b.maxX - b.minX) / 2, hz = (b.maxZ - b.minZ) / 2;
    wall(b.minX - t, cz, t, hz + t * 2); wall(b.maxX + t, cz, t, hz + t * 2);
    wall(cx, b.minZ - t, hx + t * 2, t); wall(cx, b.maxZ + t, hx + t * 2, t);
  }

  /** Sweeps a player capsule. `pos` is the feet position. */
  move(pos: Vec3, crouched: boolean, dx: number, dy: number, dz: number): MoveResult {
    const c = crouched ? this.crouch : this.stand;
    const half = (crouched ? PLAYER.crouchHeight : PLAYER.standHeight) / 2;
    c.setTranslation({ x: pos.x, y: pos.y + half, z: pos.z });
    if (dy > 0) this.controller.disableSnapToGround();
    else this.controller.enableSnapToGround(0.35);
    this.controller.computeColliderMovement(c, { x: dx, y: dy, z: dz }, undefined, groups(G_PROBE, G_STATIC));
    const m = this.controller.computedMovement();
    return { x: m.x, y: m.y, z: m.z, grounded: this.controller.computedGrounded() };
  }

  /** True when a standing capsule fits at the feet position. */
  canStand(pos: Vec3): boolean {
    return !this.world.intersectionWithShape(
      { x: pos.x, y: pos.y + PLAYER.standHeight / 2 + 0.06, z: pos.z }, { x: 0, y: 0, z: 0, w: 1 },
      this.standShape, undefined, Q_STATIC);
  }

  /** Nearest map hit along a normalised direction, ignoring players and invisible map bounds. */
  raycast(o: Vec3, d: Vec3, max: number): RayHit | null {
    this.ray.origin = o; this.ray.dir = d;
    const hit = this.world.castRayAndGetNormal(this.ray, max, true, undefined, Q_STATIC);
    if (!hit) return null;
    const t = hit.timeOfImpact;
    return {
      dist: t, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t },
      normal: hit.normal, surface: this.surfaces.get(hit.collider.handle) ?? 'stone',
    };
  }

  rayDistance(o: Vec3, d: Vec3, max: number): number {
    this.ray.origin = o; this.ray.dir = d;
    const hit = this.world.castRay(this.ray, max, true, undefined, Q_STATIC);
    return hit ? hit.timeOfImpact : max;
  }

  /** Unobstructed line between two points. */
  clear(a: Vec3, b: Vec3): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-3) return true;
    return this.rayDistance(a, { x: dx / len, y: dy / len, z: dz / len }, len) >= len - 1e-3;
  }

  dispose() { this.world.free(); }
}
