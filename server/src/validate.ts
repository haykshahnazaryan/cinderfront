import { MAP_IDS } from '@cf/maps';
import { ROOM_LIMITS } from '@cf/shared/constants';
import { MODES, type RoomConfig } from '@cf/shared/protocol';

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export const cleanNick = (v: unknown) => text(v, ROOM_LIMITS.nickLength) || 'Recruit';
export const cleanToken = (v: unknown) => (typeof v === 'string' && /^[\w-]{16,64}$/.test(v) ? v : null);

/** Builds a safe room configuration from untrusted input; anything odd falls back to a default. */
export function cleanConfig(raw: unknown): RoomConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const mode = typeof r['mode'] === 'string' && Object.hasOwn(MODES, r['mode']) ? (r['mode'] as RoomConfig['mode']) : 'tdm';
  const map = MAP_IDS.find((m) => m === r['map']) ?? MAP_IDS[0], maxPlayers = int(r['maxPlayers'], ROOM_LIMITS.minPlayers, ROOM_LIMITS.maxPlayers, 16);
  const skill = r['botSkill'];
  return {
    name: text(r['name'], ROOM_LIMITS.nameLength) || 'Cinderfront server', map, mode, maxPlayers,
    minutes: int(r['minutes'], ROOM_LIMITS.minMinutes, ROOM_LIMITS.maxMinutes, 12), scoreLimit: int(r['scoreLimit'], 1, 200, MODES[mode].defaultLimit),
    respawnDelay: int(r['respawnDelay'], 0, 20, 4), friendlyFire: r['friendlyFire'] === true, bots: int(r['bots'], 0, maxPlayers - 1, 0),
    botSkill: skill === 'easy' || skill === 'hard' ? skill : 'normal', isPrivate: r['isPrivate'] === true, password: text(r['password'], 32), rotation: r['rotation'] !== false,
  };
}

/** Token bucket used per socket and message type. */
export class RateLimit {
  private tokens: number; private last = performance.now();
  constructor(private readonly perSecond: number, private readonly burst: number) { this.tokens = burst; }
  take(): boolean {
    const now = performance.now(); this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond); this.last = now;
    if (this.tokens < 1) return false;
    this.tokens--; return true;
  }
}
