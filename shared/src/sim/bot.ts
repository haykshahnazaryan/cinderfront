import { Btn, type InputCmd } from '../input';
import { Rng, anglesFromDir, approach, clamp, dist2, dist3, wrapAngle, type Vec3 } from '../math';
import { eyeHeight } from '../movement';
import type { BotSkill } from '../protocol';
import { SLOT, currentWeapon } from '../weapon-sim';
import type { Match } from './match';
import type { SimPlayer } from './player';

interface Skill { reaction: number; error: number; settle: number; turn: number; fov: number; range: number; burst: number; grenade: number; }
const SKILLS: Record<BotSkill, Skill> = {
  easy: { reaction: 0.85, error: 0.1, settle: 1.9, turn: 3.2, fov: 0.95, range: 45, burst: 0.6, grenade: 0.015 },
  normal: { reaction: 0.45, error: 0.055, settle: 1.1, turn: 5.5, fov: 1.15, range: 70, burst: 0.85, grenade: 0.04 },
  hard: { reaction: 0.22, error: 0.028, settle: 0.6, turn: 9, fov: 1.35, range: 100, burst: 1, grenade: 0.07 },
};

/** Drives one server-side player through the same input commands a human client sends. */
export class Bot {
  private readonly rng: Rng;
  private readonly s: Skill;
  private path: Vec3[] = []; private wp = 0; private goal: Vec3 | null = null; private repathAt = 0;
  private target = -1; private seenAt = 0; private acquiredAt = 0; private lastKnown: Vec3 | null = null; private lookAt = 0;
  private aimErr = { x: 0, y: 0 }; private errAt = 0;
  private strafe = 0; private strafeAt = 0; private crouchUntil = 0;
  private stuck = 0; private lastPos: Vec3 = { x: 0, y: 0, z: 0 }; private jumpUntil = 0; private unstick = 0;
  private holdFire = 0; private triggerUp = false; private waitUntil = 0; private using = false;
  private seq = 0;

  constructor(seed: number, skill: BotSkill) { this.rng = new Rng(seed * 2654435761); this.s = SKILLS[skill]; }

  reset() { this.path = []; this.goal = null; this.target = -1; this.lastKnown = null; this.repathAt = 0; this.waitUntil = 0; this.stuck = 0; }
  /** Called when something loud or painful happens nearby. */
  alert(at: Vec3) { if (this.target < 0) { this.lastKnown = { ...at }; this.lookAt = 1.6; } }

  think(m: Match, p: SimPlayer, dt: number): Omit<InputCmd, 'seq'> & { seq: number } {
    const now = m.now, pos = p.body.move.pos, eye = { x: pos.x, y: pos.y + eyeHeight(p.body.move), z: pos.z };
    const w = p.body.weapon, def = currentWeapon(w);
    let buttons = 0, slot: number = SLOT.primary;
    if ((p.id + m.tickCount) % 4 === 0) this.perceive(m, p, eye);
    this.lookAt = Math.max(0, this.lookAt - dt);

    const foe = this.target >= 0 ? m.players.get(this.target) : undefined;
    let wantYaw = p.yaw, wantPitch = 0, moveTo: Vec3 | null = null;

    if (foe && foe.alive) {
      const d = dist3(foe.body.move.pos, pos), visible = now - this.seenAt < 350;
      const held = (now - this.acquiredAt) / 1000;
      if (now > this.errAt) { // Aim wanders, tightening the longer a target is tracked.
        this.errAt = now + this.rng.range(160, 380);
        const e = this.s.error * (0.3 + 0.7 * Math.exp(-held / this.s.settle)) * (1 + Math.hypot(foe.body.move.vel.x, foe.body.move.vel.z) * 0.12);
        this.aimErr = { x: this.rng.range(-e, e), y: this.rng.range(-e, e) * 0.6 };
      }
      const f = foe.body.move, h = eyeHeight(f) - (d > 28 || this.s.reaction > 0.4 ? 0.42 : 0.2);
      const at = visible ? { x: f.pos.x + f.vel.x * 0.05, y: f.pos.y + h, z: f.pos.z + f.vel.z * 0.05 } : { ...this.lastKnown!, y: this.lastKnown!.y + 1.2 };
      const a = anglesFromDir({ x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z });
      wantYaw = a.yaw + this.aimErr.x; wantPitch = a.pitch + this.aimErr.y;

      if (w.slots[0].ammo === 0 && (w.slots[0].reserve === 0 || d < 9) && w.slots[1].ammo > 0) slot = SLOT.pistol;
      const off = Math.abs(wrapAngle(wantYaw - p.yaw)) + Math.abs(wantPitch - p.pitch);
      if (d > 11 && visible) buttons |= Btn.aim;
      if (visible && held > this.s.reaction && off < 0.05 + 0.9 / Math.max(d, 4) && (!def.scoped || w.ads > 0.85 || d < 8)) this.trigger(def.auto, d, dt, (b) => { buttons |= b; });
      else this.triggerUp = true;

      if (now > this.strafeAt) {
        this.strafeAt = now + this.rng.range(500, 1500);
        this.strafe = this.rng.pick(def.scoped || d > 35 ? [0, 0, 1, -1] : [1, -1, 1, -1, 0]);
        if (this.rng.chance(d > 14 ? 0.3 : 0.12)) this.crouchUntil = now + this.rng.range(900, 2400);
      }
      if (this.strafe > 0) buttons |= Btn.right; else if (this.strafe < 0) buttons |= Btn.left;
      if (now < this.crouchUntil) buttons |= Btn.crouch;
      if (!visible) moveTo = this.follow(m, p, this.lastKnown!, dt);
      else if (d > 22 && !def.scoped && def.category === 'smg') buttons |= Btn.forward;
      if (!visible && now - this.seenAt < 1800 && d > 9 && d < 26 && w.slots[2].ammo > 0 && this.rng.chance(this.s.grenade)) { buttons |= Btn.grenade; wantPitch += 0.22 + d * 0.006; }
      if (now - this.seenAt > 4500) this.target = -1;
    } else {
      this.target = -1; this.triggerUp = true;
      const obj = m.mode.botGoal(m, p, this.rng);
      if (obj && obj.use && dist3(obj.pos, pos) < obj.radius * 0.8) {
        buttons |= Btn.use | Btn.crouch; this.using = true;
        wantYaw = p.yaw + Math.sin(now * 0.0012 + p.id) * 0.03;
      } else {
        this.using = false;
        if (now >= this.waitUntil) moveTo = this.follow(m, p, obj?.pos ?? null, dt);
        if (w.slots[0].ammo < def.magazine * 0.45 && w.slots[0].reserve > 0) buttons |= Btn.reload;
      }
      if (this.lookAt > 0 && this.lastKnown) { const a = anglesFromDir({ x: this.lastKnown.x - eye.x, y: 0, z: this.lastKnown.z - eye.z }); wantYaw = a.yaw; }
      else if (moveTo) {
        const a = anglesFromDir({ x: moveTo.x - pos.x, y: 0, z: moveTo.z - pos.z });
        wantYaw = a.yaw + Math.sin(now * 0.0011 + p.id * 3) * 0.22; wantPitch = clamp((moveTo.y - pos.y) * 0.12, -0.35, 0.35);
      } else if (!this.using) wantYaw = p.yaw + Math.sin(now * 0.0008 + p.id * 2) * 0.05;
    }

    const turn = this.s.turn * dt, dy = wrapAngle(wantYaw - p.yaw);
    const yaw = p.yaw + clamp(dy * Math.min(1, turn * 1.8), -turn, turn), pitch = clamp(approach(p.pitch, clamp(wantPitch, -1.4, 1.4), turn * 0.8), -1.5, 1.5);

    if (moveTo) {
      const dx = moveTo.x - pos.x, dz = moveTo.z - pos.z, l = Math.hypot(dx, dz) || 1, sin = Math.sin(yaw), cos = Math.cos(yaw);
      const fwd = (-dx * sin - dz * cos) / l, right = (dx * cos - dz * sin) / l;
      if (fwd > 0.38) buttons |= Btn.forward; else if (fwd < -0.38) buttons |= Btn.back;
      if (right > 0.38) buttons |= Btn.right; else if (right < -0.38) buttons |= Btn.left;
      if (fwd > 0.85 && this.target < 0 && this.path.length - this.wp > 3) buttons |= Btn.sprint;
      this.checkStuck(pos, now, dt);
      if (now < this.jumpUntil) buttons |= Btn.jump;
      if (this.unstick > 0) { this.unstick -= dt; buttons = (buttons & ~(Btn.left | Btn.right)) | (p.id % 2 ? Btn.left : Btn.right); }
    }
    return { seq: ++this.seq, buttons, yaw, pitch, slot, viewTime: now };
  }

  private trigger(auto: boolean, d: number, dt: number, press: (b: number) => void) {
    this.holdFire -= dt;
    if (!auto) { if (this.triggerUp && this.holdFire <= 0) { press(Btn.fire); this.triggerUp = false; this.holdFire = this.rng.range(0.05, 0.3) / this.s.burst; } else this.triggerUp = true; return; }
    if (this.holdFire <= -(d < 12 ? 1.4 : 0.35) * this.s.burst) { this.holdFire = this.rng.range(0.15, 0.5) * (d < 12 ? 0.4 : 1); this.triggerUp = true; }
    else if (this.holdFire <= 0) press(Btn.fire);
  }

  private perceive(m: Match, p: SimPlayer, eye: Vec3) {
    let best = -1, bs = Infinity;
    for (const o of m.players.values()) {
      if (o === p || !o.alive || !m.hostile(p, o) || m.now < o.protectedUntil) continue;
      const t = o.body.move, d = dist3(t.pos, p.body.move.pos);
      if (d > this.s.range * (p.cls === 'sniper' ? 1.4 : 1)) continue;
      const a = anglesFromDir({ x: t.pos.x - eye.x, y: t.pos.y + 1.2 - eye.y, z: t.pos.z - eye.z });
      if (Math.abs(wrapAngle(a.yaw - p.yaw)) > this.s.fov && d > 3.5) continue;
      const head = { x: t.pos.x, y: t.pos.y + eyeHeight(t), z: t.pos.z };
      if (!m.physics.clear(eye, head) && !m.physics.clear(eye, { ...head, y: t.pos.y + 0.8 })) continue;
      const s = d - (o.id === this.target ? 8 : 0);
      if (s < bs) { bs = s; best = o.id; }
    }
    if (best < 0) return;
    if (best !== this.target) { this.target = best; this.acquiredAt = m.now; this.errAt = 0; if (this.rng.chance(0.2)) m.fx(['v', p.id, 'attack']); }
    this.seenAt = m.now; this.lastKnown = { ...m.players.get(best)!.body.move.pos };
  }

  private follow(m: Match, p: SimPlayer, goal: Vec3 | null, _dt: number): Vec3 | null {
    const pos = p.body.move.pos, arrived = this.wp >= this.path.length;
    const moved = goal && this.goal && dist2(goal, this.goal) > 4;
    if ((arrived || moved || !this.goal) && m.now >= this.repathAt && m.takePathBudget()) {
      if (arrived && this.goal && !goal && this.rng.chance(0.45)) { this.waitUntil = m.now + this.rng.range(700, 3800); this.goal = null; return null; }
      this.repathAt = m.now + this.rng.range(700, 1500);
      const to = goal ?? m.mode.botRoam(m, p, this.rng), nav = m.nav;
      this.goal = { ...to };
      this.path = nav.path(nav.nearest(pos), nav.nearest(to), p.id * 31 + Math.floor(m.now / 45000)) ?? []; this.wp = 1;
    }
    while (this.wp < this.path.length && dist2(this.path[this.wp], pos) < 0.5 && Math.abs(this.path[this.wp].y - pos.y) < 1.4) this.wp++;
    return this.path[this.wp] ?? null;
  }

  private checkStuck(pos: Vec3, now: number, dt: number) {
    if (dist2(pos, this.lastPos) > 0.35) { this.lastPos = { ...pos }; this.stuck = 0; return; }
    this.stuck += dt;
    if (this.stuck > 0.6 && now > this.jumpUntil + 900) { this.jumpUntil = now + 120; this.unstick = 0.35; }
    if (this.stuck > 2.4) { this.path = []; this.goal = null; this.repathAt = 0; this.stuck = 0; }
  }
}
