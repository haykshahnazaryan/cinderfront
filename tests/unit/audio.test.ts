import { describe, expect, it } from 'vitest';
import { ambience, explosion, footstep, gunshot, reload, shout, whiz } from '@cf/audio';
import { WEAPONS } from '@cf/weapons';

const check = (name: string, s: Float32Array) => { let peak = 0, sum = 0, bad = 0; for (const v of s) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; } expect(bad, name).toBe(0); expect(peak, name).toBeGreaterThan(0.1); expect(peak, name).toBeLessThanOrEqual(1); expect(Math.sqrt(sum / s.length), name).toBeGreaterThan(0.002); };
describe('synthesised audio', () => {
  it('produces finite, audible, unclipped samples for every sound', () => {
    for (const w of Object.values(WEAPONS)) if (!['grenade', 'melee'].includes(w.category)) { check(w.id, gunshot(w.sound, 3)); check(`${w.id} reload`, reload(w.category as 'bolt', w.reload, 2)); }
    for (const s of ['snow', 'stone', 'wood', 'metal', 'dirt'] as const) check(s, footstep(s, 1));
    for (const k of ['pain', 'death', 'grenade', 'attack', 'reload'] as const) check(k, shout(k, 1));
    for (const a of ['winterCity', 'countryside', 'dyingCity'] as const) check(a, ambience(a));
    check('boom', explosion(1)); check('far', explosion(1, true)); check('whiz', whiz(1));
  });
});
