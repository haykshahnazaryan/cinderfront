import { GRENADE, WEAPONS, type WeaponDef } from '@cf/weapons';
import { PLAYER, STEP } from './constants';
import { Btn, type InputCmd } from './input';
import { approach, hash2, lerp } from './math';
import { stepMovement, type MoveState } from './movement';
import type { PhysicsWorld } from './physics';

export interface WeaponSlot { id: string; ammo: number; reserve: number; }
export const SLOT = { primary: 0, pistol: 1, grenade: 2, melee: 3 } as const;

export interface WeaponState {
  slots: WeaponSlot[];
  cur: number;
  /** Seconds until the weapon can fire, finish reloading, or finish being drawn. */
  cooldown: number; reload: number; draw: number;
  ads: number; bloom: number;
  fireHeld: boolean; throwHeld: boolean;
}

export type SimEvent =
  | { t: 'fire'; weapon: WeaponDef; ax: number; ay: number }
  | { t: 'melee'; weapon: WeaponDef }
  | { t: 'throw'; weapon: WeaponDef }
  | { t: 'reload'; weapon: WeaponDef; time: number }
  | { t: 'switch'; weapon: WeaponDef }
  | { t: 'dry' };

export interface BodyState { move: MoveState; weapon: WeaponState; }

export function createWeapons(primary: string, pistol: string, grenade: string): WeaponState {
  const slot = (id: string): WeaponSlot => ({ id, ammo: WEAPONS[id].magazine, reserve: WEAPONS[id].reserve });
  return {
    slots: [slot(primary), slot(pistol), { id: grenade, ammo: GRENADE.count, reserve: 0 }, slot('knife')],
    cur: 0, cooldown: 0, reload: 0, draw: 0.5, ads: 0, bloom: 0, fireHeld: true, throwHeld: false,
  };
}
export const cloneWeapons = (w: WeaponState): WeaponState => ({ ...w, slots: w.slots.map((s) => ({ ...s })) });
export const currentWeapon = (w: WeaponState) => WEAPONS[w.slots[w.cur].id];

export function spreadOf(def: WeaponDef, w: WeaponState, m: MoveState): number {
  const speed = Math.hypot(m.vel.x, m.vel.z) / PLAYER.runSpeed;
  let s = lerp(def.hipSpread * (1 + speed * 0.7), def.adsSpread * (1 + speed * 1.6), w.ads);
  if (m.crouched) s *= 0.72;
  if (!m.grounded) s = s * 2 + 0.02;
  return s + w.bloom;
}

/**
 * Advances movement and weapon handling by one fixed step. The server runs it to decide what
 * happened; the client runs the identical code to predict its own player without waiting.
 */
export function stepBody(b: BodyState, cmd: InputCmd, world: PhysicsWorld, seed: number, out: SimEvent[]) {
  const w = b.weapon, dt = STEP, fire = (cmd.buttons & Btn.fire) !== 0;
  let def = currentWeapon(w), slot = w.slots[w.cur];
  const gun = def.category !== 'grenade' && def.category !== 'melee';
  const aiming = (cmd.buttons & Btn.aim) !== 0 && gun && w.reload <= 0 && w.draw <= 0;
  stepMovement(b.move, cmd, world, def.moveScale, aiming || (fire && w.cooldown > 0));

  w.cooldown = Math.max(0, w.cooldown - dt); w.draw = Math.max(0, w.draw - dt);
  w.ads = approach(w.ads, aiming && !b.move.sprinting ? 1 : 0, dt / def.adsTime);
  w.bloom = approach(w.bloom, 0, dt * (0.02 + w.bloom * 5));
  if (w.reload > 0) {
    w.reload -= dt;
    if (w.reload <= 0) {
      w.reload = 0;
      const n = Math.min(def.magazine - slot.ammo, slot.reserve);
      slot.ammo += n; slot.reserve -= n;
    }
  }

  const want = cmd.slot, usable = want !== SLOT.grenade || w.slots[SLOT.grenade].ammo > 0;
  if (want !== w.cur && usable && w.slots[want]) {
    w.cur = want; def = currentWeapon(w); slot = w.slots[want];
    w.draw = def.draw; w.reload = 0; w.ads = 0; w.cooldown = Math.min(w.cooldown, 0.1); w.fireHeld = true;
    out.push({ t: 'switch', weapon: def });
  }

  // Quick throw works from any weapon.
  const quick = (cmd.buttons & Btn.grenade) !== 0, nade = w.slots[SLOT.grenade];
  if (quick && !w.throwHeld && nade.ammo > 0 && w.reload <= 0 && w.cooldown <= 0.2) {
    nade.ammo--; w.cooldown = 0.95; w.throwHeld = true;
    out.push({ t: 'throw', weapon: WEAPONS[nade.id] });
    return;
  }
  w.throwHeld = quick;

  if (def.category === 'grenade') {
    if (fire && !w.fireHeld && w.draw <= 0 && w.cooldown <= 0 && slot.ammo > 0) { slot.ammo--; w.cooldown = 1; out.push({ t: 'throw', weapon: def }); }
    w.fireHeld = fire;
    return;
  }
  if (def.category === 'melee') {
    if (fire && w.draw <= 0 && w.cooldown <= 0) { w.cooldown = def.interval; out.push({ t: 'melee', weapon: def }); }
    w.fireHeld = fire;
    return;
  }

  const empty = slot.ammo <= 0;
  // Asking to reload while the bolt is still cycling just folds the rest of that cycle into the reload.
  if (w.reload <= 0 && w.draw <= 0 && slot.ammo < def.magazine && slot.reserve > 0
    && ((cmd.buttons & Btn.reload) !== 0 || (empty && fire && !w.fireHeld && w.cooldown <= 0))) {
    w.reload = (empty ? def.reloadEmpty : def.reload) + Math.min(w.cooldown, 0.3); w.cooldown = 0; w.ads = 0;
    out.push({ t: 'reload', weapon: def, time: w.reload });
  } else if (fire && (def.auto || !w.fireHeld) && w.cooldown <= 0 && w.reload <= 0 && w.draw <= 0) {
    if (empty) { w.cooldown = 0.25; out.push({ t: 'dry' }); }
    else {
      slot.ammo--; w.cooldown += def.interval;
      const s = spreadOf(def, w, b.move), r = Math.sqrt(hash2(cmd.seq, seed, 1)) * s, a = hash2(cmd.seq, seed, 2) * Math.PI * 2;
      out.push({ t: 'fire', weapon: def, ax: Math.cos(a) * r, ay: Math.sin(a) * r });
      w.bloom = Math.min(w.bloom + def.bloom * (1 - w.ads * 0.6), def.bloom * 7);
    }
  }
  w.fireHeld = fire;
}
