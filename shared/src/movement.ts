import { PLAYER, STEP } from './constants';
import { Btn, type InputCmd } from './input';
import { approach, clamp, type Vec3 } from './math';
import type { PhysicsWorld } from './physics';

export interface MoveState {
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
  crouched: boolean;
  sprinting: boolean;
  /** Blocks bunny-hopping: jump must be released before it can trigger again. */
  jumpHeld: boolean;
  /** Vertical impact speed of the landing that happened this step, 0 otherwise. */
  landed: number;
  /** Smoothed 0..1 crouch amount used for eye height. */
  crouchT: number;
}

export const createMoveState = (pos: Vec3): MoveState => ({
  pos: { ...pos }, vel: { x: 0, y: 0, z: 0 }, grounded: true, crouched: false,
  sprinting: false, jumpHeld: false, landed: 0, crouchT: 0,
});

export const cloneMoveState = (s: MoveState): MoveState => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } });

export const eyeHeight = (s: { crouchT: number }) =>
  PLAYER.standEye + (PLAYER.crouchEye - PLAYER.standEye) * s.crouchT;

/** Advances one player by one fixed step. Pure apart from `s`, so replays are deterministic. */
export function stepMovement(s: MoveState, cmd: InputCmd, world: PhysicsWorld, speedScale: number, aiming: boolean) {
  const b = cmd.buttons, dt = STEP;
  const wantCrouch = (b & Btn.crouch) !== 0;
  if (wantCrouch) s.crouched = true;
  else if (s.crouched && world.canStand(s.pos)) s.crouched = false;
  s.crouchT = approach(s.crouchT, s.crouched ? 1 : 0, dt * 7);

  let fx = 0, fz = 0;
  if (b & Btn.forward) fz -= 1;
  if (b & Btn.back) fz += 1;
  if (b & Btn.left) fx -= 1;
  if (b & Btn.right) fx += 1;
  const len = Math.hypot(fx, fz);
  if (len > 0) { fx /= len; fz /= len; }

  s.sprinting = (b & Btn.sprint) !== 0 && fz < -0.5 && !s.crouched && !aiming && s.grounded;
  let speed: number = s.crouched ? PLAYER.crouchSpeed : aiming ? PLAYER.adsSpeed : s.sprinting ? PLAYER.sprintSpeed : PLAYER.runSpeed;
  speed *= speedScale * (fz > 0.1 ? PLAYER.backFactor : 1);

  const sin = Math.sin(cmd.yaw), cos = Math.cos(cmd.yaw);
  const wx = (fx * cos + fz * sin) * speed, wz = (-fx * sin + fz * cos) * speed;

  const accel = s.grounded ? (len > 0 ? PLAYER.groundAccel : PLAYER.groundFriction) : (len > 0 ? PLAYER.airAccel : 0);
  const k = clamp(accel * dt, 0, 1);
  s.vel.x += (wx - s.vel.x) * k;
  s.vel.z += (wz - s.vel.z) * k;
  if (len === 0 && s.grounded && Math.hypot(s.vel.x, s.vel.z) < 0.05) { s.vel.x = 0; s.vel.z = 0; }

  const jump = (b & Btn.jump) !== 0;
  let jumped = false;
  if (jump && !s.jumpHeld && s.grounded && !s.crouched) { s.vel.y = PLAYER.jumpVelocity; jumped = true; }
  s.jumpHeld = jump;

  if (!jumped) {
    // Ground snapping keeps feet planted on slopes; a real downward push here would fight the climb.
    if (s.grounded && s.vel.y <= 0) s.vel.y = -0.1;
    else s.vel.y = Math.max(s.vel.y - PLAYER.gravity * dt, -PLAYER.maxFall);
  }

  const fall = s.vel.y;
  const wasGrounded = s.grounded;
  const dx = s.vel.x * dt, dy = s.vel.y * dt, dz = s.vel.z * dt;
  const m = world.move(s.pos, s.crouched, dx, dy, dz);
  s.pos.x += m.x; s.pos.y += m.y; s.pos.z += m.z;
  s.grounded = m.grounded && !jumped;
  s.landed = !wasGrounded && s.grounded ? -fall : 0;

  // Bleed off speed that went into walls so the player does not "stick" when turning away.
  const h2 = dx * dx + dz * dz;
  if (h2 > 1e-9) {
    const keep = clamp((m.x * dx + m.z * dz) / h2, 0, 1);
    if (keep < 0.9 && m.y < 0.004) { s.vel.x = m.x / dt; s.vel.z = m.z / dt; }
  }
  if (s.vel.y > 0 && m.y < dy * 0.5) s.vel.y = 0;
  // Safety net if geometry ever lets someone through the floor.
  if (s.pos.y < -30) { s.pos.y = 30; s.vel.y = 0; }
}
