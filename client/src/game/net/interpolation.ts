import { INTERP_DELAY_MS } from '@cf/shared/constants';
import { lerp, lerpAngle } from '@cf/shared/math';
import type { NetPlayer } from '@cf/shared/protocol';

/** Estimates server time from snapshot arrivals, trusting the least-delayed ones. */
export class ServerClock {
  private offset = 0; private ready = false;
  sample(serverTime: number) {
    const o = serverTime - performance.now();
    if (!this.ready || Math.abs(o - this.offset) > 1500) { this.offset = o; this.ready = true; }
    else if (o > this.offset) this.offset += (o - this.offset) * 0.35; else this.offset += (o - this.offset) * 0.012;
  }
  get now() { return performance.now() + this.offset; }
  /** Moment in the recent past at which other players are drawn. */
  get viewTime() { return this.now - INTERP_DELAY_MS; }
  reset() { this.ready = false; }
}

interface Frame extends NetPlayer { t: number; }
/** Buffers one remote player's states and blends between the two around the view time. */
export class Track {
  private readonly frames: Frame[] = [];
  readonly out: NetPlayer & { vx: number; vy: number; vz: number } = { id: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: 0, weapon: 0, vx: 0, vy: 0, vz: 0 };
  push(t: number, p: NetPlayer) {
    const last = this.frames[this.frames.length - 1];
    if (last && t <= last.t) return;
    if (last && Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 4) this.frames.length = 0; // Respawn or teleport.
    this.frames.push({ ...p, t }); if (this.frames.length > 24) this.frames.shift();
  }
  get latest() { return this.frames[this.frames.length - 1]?.t ?? 0; }
  sample(t: number) {
    const f = this.frames, o = this.out;
    if (!f.length) return o;
    let i = f.length - 1; while (i > 0 && f[i - 1].t > t) i--;
    const b = f[i], a = f[Math.max(0, i - 1)], span = b.t - a.t;
    // Up to 100 ms of extrapolation covers a late packet without sending anyone through a wall.
    const k = span > 0 ? Math.min((t - a.t) / span, 1 + 100 / span) : 1, q = Math.max(0, k);
    o.id = b.id; o.x = lerp(a.x, b.x, q); o.y = lerp(a.y, b.y, Math.min(q, 1)); o.z = lerp(a.z, b.z, q);
    o.yaw = lerpAngle(a.yaw, b.yaw, Math.min(q, 1)); o.pitch = lerp(a.pitch, b.pitch, Math.min(q, 1)); o.flags = b.flags; o.weapon = b.weapon;
    if (span > 0) { const s = 1000 / span; o.vx = (b.x - a.x) * s; o.vy = (b.y - a.y) * s; o.vz = (b.z - a.z) * s; }
    return o;
  }
}
