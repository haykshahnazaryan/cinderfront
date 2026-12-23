import { expect } from 'vitest';
import { Match, type Send } from '@cf/shared/sim/match';
import type { FxEvent, KillMessage, MatchResults, ModeId, RoomConfig } from '@cf/shared/protocol';
import { WEAPONS } from '@cf/weapons';

export const cfg = (o: Partial<RoomConfig> = {}): RoomConfig => ({ name: 'Test', map: 'stalingrad', mode: 'tdm', maxPlayers: 16, minutes: 5, scoreLimit: 20, respawnDelay: 3, friendlyFire: false, bots: 0, botSkill: 'hard', isPrivate: false, password: '', rotation: false, ...o });
export const recorder = () => {
  const log: { to: number | 'all'; type: string; args: unknown[] }[] = [];
  const send: Send = (to, type, ...args) => { log.push({ to, type, args }); };
  const of = <T>(type: string) => log.filter((l) => l.type === type).map((l) => l.args[0] as T);
  return { log, send, of };
};
export const run = (m: Match, seconds: number, each?: (t: number) => void) => { for (let i = 0; i < seconds * 30; i++) { each?.(i); m.tick(1 / 30); } };
export const loadout = { team: 'allies' as const, nation: 'ussr' as const, cls: 'rifleman' as const, primary: 'svt40' };


/** Plays a whole match with bots and checks that it ends properly and rolls into the next one. */
export function playToFinish(mode: ModeId, over: Partial<RoomConfig>) {
  const { send, of } = recorder(), m = new Match(cfg({ mode, bots: 12, ...over }), send, 1944), p = m.addPlayer('Watcher', 'w')!;
  m.requestLoadout(p.id, { ...loadout, team: 'auto' });
  const t0 = performance.now(); let t = 0;
  for (; t < 30 * 60 * 14 && !of('results').length; t++) m.tick(1 / 30);
  // Seeded, so match length does not vary between runs or machines.
  const ms = (performance.now() - t0) / t, kills = of<KillMessage>('kill'), res = of<MatchResults>('results')[0], fx = of<FxEvent[]>('fx').flat();
  console.log(`${mode}/${m.config.map}: ${(t / 30).toFixed(0)}s match, ${kills.length} kills (${kills.filter((k) => k.head).length} head, ${kills.filter((k) => WEAPONS[k.weapon]?.category === 'grenade').length} grenade), ${fx.filter((e) => e[0] === 'f').length} shots, scores ${JSON.stringify(res?.scores)}, winner ${res?.winner} (${res?.reason}), ${ms.toFixed(2)} ms/tick, notices: ${[...new Set(of<string>('notice'))].filter((n) => /Charge|destroyed/.test(n)).join('; ')}`);
  expect(res).toBeDefined(); expect(kills.length).toBeGreaterThan(4); expect(ms).toBeLessThan(12);
  run(m, 16); expect(m.phase).not.toBe('results'); expect(m.roster().every((r) => r.kills <= 1)).toBe(true);
}
