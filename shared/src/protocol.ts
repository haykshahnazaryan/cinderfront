import type { ClassId, Nation, Team, TeamChoice } from '@cf/characters';
import type { MapId } from '@cf/maps/types';
import { weaponIndex, WEAPON_IDS } from '@cf/weapons';
import type { MoveState } from './movement';
import type { WeaponState } from './weapon-sim';

export type ModeId = 'tdm' | 'ffa' | 'objective' | 'rounds';
export type Phase = 'warmup' | 'countdown' | 'live' | 'roundEnd' | 'results';
export type BotSkill = 'easy' | 'normal' | 'hard';

export const MODES: Record<ModeId, { label: string; blurb: string; limitLabel: string; defaultLimit: number }> = {
  tdm: { label: 'Team Deathmatch', blurb: 'Allies against Axis. Highest team score wins.', limitLabel: 'Kill limit', defaultLimit: 50 },
  ffa: { label: 'Free-for-All', blurb: 'No teams, no friends. Everyone fights alone.', limitLabel: 'Kill limit', defaultLimit: 25 },
  objective: { label: 'Objective', blurb: 'Attackers plant charges on two targets. Defenders hold until time runs out.', limitLabel: 'Targets', defaultLimit: 2 },
  rounds: { label: 'Round-Based', blurb: 'One life each round. The last team standing takes the point.', limitLabel: 'Rounds to win', defaultLimit: 5 },
};

export interface RoomConfig {
  name: string; map: MapId; mode: ModeId; maxPlayers: number; minutes: number; scoreLimit: number;
  respawnDelay: number; friendlyFire: boolean; bots: number; botSkill: BotSkill; isPrivate: boolean; password: string; rotation: boolean;
}
export type PublicConfig = Omit<RoomConfig, 'password'> & { locked: boolean };
export interface RoomSummary extends PublicConfig { id: string; players: number; botsNow: number; phase: Phase; }

export interface RosterEntry {
  id: number; nick: string; team: Team | 'spectator'; nation: Nation; cls: ClassId; primary: string;
  bot: boolean; alive: boolean; online: boolean; kills: number; deaths: number; score: number; ping: number;
}
export interface ObjectiveState { id: string; state: 'intact' | 'planted' | 'destroyed'; progress: number; fuse: number; }
export interface MatchState {
  phase: Phase; map: MapId; mode: ModeId; timeLeft: number; scores: { allies: number; axis: number }; round: number;
  objectives: ObjectiveState[]; attackers: Team;
}
export interface LoadoutRequest { team: TeamChoice; nation: Nation; cls: ClassId; primary: string; }
export interface KillMessage { killer: number; victim: number; weapon: string; head: boolean; }
export interface ChatMessage { from: number; nick: string; team: Team | 'spectator' | 'system'; scope: 'all' | 'team'; text: string; }
export interface MatchResults { winner: Team | 'draw' | number; reason: string; nextMap: MapId; roster: RosterEntry[]; scores: { allies: number; axis: number }; }
export interface Welcome { selfId: number; roomId: string; config: PublicConfig; state: MatchState; roster: RosterEntry[]; token: string; }

/** High-frequency cosmetic and feedback events, batched once per tick as compact tuples. */
export type FxEvent =
  | ['f', shooter: number, weapon: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, dist: number, flesh: 0 | 1]
  | ['r', player: number] | ['t', player: number] | ['m', player: number]
  | ['x', x: number, y: number, z: number]
  | ['h', damage: number, head: 0 | 1, kill: 0 | 1]
  | ['d', damage: number, fromX: number, fromZ: number]
  | ['v', player: number, kind: 'pain' | 'death' | 'grenade' | 'attack' | 'reload']
  | ['s', player: number];

/** Every server-to-client message, shared by the socket and the in-browser practice transport. */
export interface ServerMessages {
  welcome: [Welcome]; state: [MatchState]; roster: [RosterEntry[]]; snap: [ArrayBuffer]; fx: [FxEvent[]];
  kill: [KillMessage]; chat: [ChatMessage]; notice: [string]; results: [MatchResults]; map: [PublicConfig, MatchState];
}
export type ServerMessage = keyof ServerMessages;

// ---- snapshots --------------------------------------------------------------------------------
export const PF = { alive: 1, crouch: 2, sprint: 4, ads: 8, reload: 16, grounded: 32, busy: 64, protect: 128 } as const;
export interface NetPlayer { id: number; x: number; y: number; z: number; yaw: number; pitch: number; flags: number; weapon: number; }
export interface NetGrenade { id: number; weapon: number; x: number; y: number; z: number; }
export interface NetSelf { ack: number; hp: number; respawnIn: number; frozen: boolean; use: number; move: MoveState; weapon: WeaponState; }
export interface Snapshot { time: number; self: NetSelf | null; players: NetPlayer[]; grenades: NetGrenade[]; }

const Q = 200, ANG = 32767 / Math.PI;
const i16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 13 bytes per remote player; full precision only for the receiving player's own body. */
export function encodeSnapshot(s: Snapshot): ArrayBuffer {
  const selfBytes = s.self ? 4 + 1 + 4 + 1 + 4 + 24 + 4 + 4 + 1 + 1 + 5 * 4 + s.self.weapon.slots.length * 5 : 0;
  const buf = new ArrayBuffer(8 + 1 + selfBytes + 1 + s.players.length * 13 + 1 + s.grenades.length * 8), d = new DataView(buf);
  let o = 0;
  const u8 = (v: number) => { d.setUint8(o, v); o += 1; }, i = (v: number) => { d.setInt16(o, i16(v)); o += 2; }, f = (v: number) => { d.setFloat32(o, v); o += 4; };
  d.setFloat64(o, s.time); o += 8; u8(s.self ? 1 : 0);
  if (s.self) {
    const { move: m, weapon: w } = s.self;
    d.setUint32(o, s.self.ack); o += 4; u8(Math.max(0, Math.round(s.self.hp))); f(s.self.respawnIn); u8(s.self.frozen ? 1 : 0); f(s.self.use);
    f(m.pos.x); f(m.pos.y); f(m.pos.z); f(m.vel.x); f(m.vel.y); f(m.vel.z); f(m.crouchT); f(m.landed);
    u8((m.grounded ? 1 : 0) | (m.crouched ? 2 : 0) | (m.sprinting ? 4 : 0) | (m.jumpHeld ? 8 : 0) | (w.fireHeld ? 16 : 0) | (w.throwHeld ? 32 : 0));
    u8(w.cur); f(w.cooldown); f(w.reload); f(w.draw); f(w.ads); f(w.bloom);
    for (const sl of w.slots) { u8(weaponIndex(sl.id)); i(sl.ammo); i(sl.reserve); }
  }
  u8(s.players.length);
  for (const p of s.players) { u8(p.id); i(p.x * Q); i(p.y * Q); i(p.z * Q); i(wrap(p.yaw) * ANG); i(p.pitch * ANG); u8(p.flags); u8(p.weapon); }
  u8(s.grenades.length);
  for (const g of s.grenades) { u8(g.id & 255); u8(g.weapon); i(g.x * Q); i(g.y * Q); i(g.z * Q); }
  return buf;
}

export function decodeSnapshot(data: ArrayBuffer | ArrayBufferView): Snapshot {
  const d = ArrayBuffer.isView(data) ? new DataView(data.buffer, data.byteOffset, data.byteLength) : new DataView(data);
  let o = 0;
  const u8 = () => d.getUint8(o++), i = () => { const v = d.getInt16(o); o += 2; return v; }, f = () => { const v = d.getFloat32(o); o += 4; return v; };
  const time = d.getFloat64(o); o += 8;
  let self: NetSelf | null = null;
  if (u8()) {
    const ack = d.getUint32(o); o += 4;
    const hp = u8(), respawnIn = f(), frozen = u8() === 1, use = f();
    const pos = { x: f(), y: f(), z: f() }, vel = { x: f(), y: f(), z: f() }, crouchT = f(), landed = f(), b = u8(), cur = u8();
    const cooldown = f(), reload = f(), draw = f(), ads = f(), bloom = f(), slots = [];
    for (let k = 0; k < 4; k++) slots.push({ id: WEAPON_IDS[u8()], ammo: i(), reserve: i() });
    self = {
      ack, hp, respawnIn, frozen, use,
      move: { pos, vel, crouchT, landed, grounded: !!(b & 1), crouched: !!(b & 2), sprinting: !!(b & 4), jumpHeld: !!(b & 8) },
      weapon: { slots, cur, cooldown, reload, draw, ads, bloom, fireHeld: !!(b & 16), throwHeld: !!(b & 32) },
    };
  }
  const players: NetPlayer[] = [], grenades: NetGrenade[] = [];
  for (let n = u8(); n > 0; n--) { const p = { id: u8(), x: i() / Q, y: i() / Q, z: i() / Q, yaw: i() / ANG, pitch: i() / ANG, flags: u8(), weapon: u8() }; players.push(p); }
  for (let n = u8(); n > 0; n--) grenades.push({ id: u8(), weapon: u8(), x: i() / Q, y: i() / Q, z: i() / Q });
  return { time, self, players, grenades };
}
