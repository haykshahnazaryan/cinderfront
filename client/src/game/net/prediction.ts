import type { InputCmd } from '@cf/shared/input';
import { cloneMoveState, createMoveState } from '@cf/shared/movement';
import type { PhysicsWorld } from '@cf/shared/physics';
import type { NetSelf } from '@cf/shared/protocol';
import { cloneWeapons, createWeapons, stepBody, type BodyState, type SimEvent } from '@cf/shared/weapon-sim';

/**
 * Client-side prediction with server reconciliation. Commands run locally at once; when the
 * server's verdict arrives, we rewind to it and replay whatever it has not processed yet.
 */
export class Predictor {
  body: BodyState = { move: createMoveState({ x: 0, y: 0, z: 0 }), weapon: createWeapons('m1', 'm1911', 'mk2') };
  /** Visual offset that hides corrections; decays to zero. */
  readonly error = { x: 0, y: 0, z: 0 };
  /** Size of the last correction in metres, for diagnostics and tests. */
  lastCorrection = 0;
  private pending: InputCmd[] = [];
  private readonly scratch: SimEvent[] = [];
  constructor(private readonly physics: PhysicsWorld, private readonly seed: number) {}

  step(cmd: InputCmd, events: SimEvent[]) {
    this.pending.push(cmd); if (this.pending.length > 180) this.pending.shift();
    stepBody(this.body, cmd, this.physics, this.seed, events);
  }
  reconcile(s: NetSelf, snap: boolean) {
    this.pending = this.pending.filter((c) => c.seq > s.ack);
    const before = this.body.move.pos, body: BodyState = { move: cloneMoveState(s.move), weapon: cloneWeapons(s.weapon) };
    for (const c of this.pending) { this.scratch.length = 0; stepBody(body, c, this.physics, this.seed, this.scratch); }
    const p = body.move.pos, dx = before.x - p.x, dy = before.y - p.y, dz = before.z - p.z;
    this.lastCorrection = Math.hypot(dx, dy, dz); this.body = body;
    if (snap || this.lastCorrection > 2.5) this.error.x = this.error.y = this.error.z = 0;
    else if (this.lastCorrection > 0.001) { this.error.x += dx; this.error.y += dy; this.error.z += dz; }
  }
  decay(dt: number) { const k = Math.exp(-dt * 14); this.error.x *= k; this.error.y *= k; this.error.z *= k; }
  reset() { this.pending = []; this.error.x = this.error.y = this.error.z = 0; }
}
