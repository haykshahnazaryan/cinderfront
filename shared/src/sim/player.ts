import type { ClassId, Nation, Team } from '@cf/characters';
import type { InputCmd } from '../input';
import type { Vec3 } from '../math';
import type { BodyState } from '../weapon-sim';
import type { Bot } from './bot';

export interface HistoryEntry { t: number; x: number; y: number; z: number; crouchT: number; }

/** Authoritative per-player record. Clients never write to this directly; they only send inputs. */
export interface SimPlayer {
  id: number; nick: string; token: string;
  team: Team | 'spectator'; nation: Nation; cls: ClassId; primary: string;
  bot: Bot | null; online: boolean; offlineAt: number;
  body: BodyState; yaw: number; pitch: number;
  alive: boolean; hp: number; respawnAt: number; protectedUntil: number; lastHurt: number;
  kills: number; deaths: number; score: number; ping: number;
  inputs: InputCmd[]; lastSeq: number; budget: number; lastInputAt: number;
  history: HistoryEntry[];
  damageFrom: Map<number, { amount: number; at: number }>;
  /** Seconds spent holding "use" on the current objective. */
  use: number; using: boolean;
  chatTimes: number[];
  violations: number;
}

/** Position of a player as another client saw them at time `t`. */
export function rewind(p: SimPlayer, t: number): { pos: Vec3; crouchT: number } {
  const h = p.history;
  if (!h.length || t >= h[h.length - 1].t) return { pos: p.body.move.pos, crouchT: p.body.move.crouchT };
  for (let i = h.length - 1; i > 0; i--) {
    const a = h[i - 1], b = h[i];
    if (t < a.t) continue;
    const k = (t - a.t) / Math.max(1, b.t - a.t);
    return { pos: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }, crouchT: a.crouchT + (b.crouchT - a.crouchT) * k };
  }
  return { pos: { x: h[0].x, y: h[0].y, z: h[0].z }, crouchT: h[0].crouchT };
}
