import { beforeAll, describe, expect, it } from 'vitest';
import { Match, getWorld } from '@cf/shared/sim/match';
import { initPhysics } from '@cf/shared/physics';
import { Btn, type InputCmd } from '@cf/shared/input';
import { decodeSnapshot, encodeSnapshot } from '@cf/shared/protocol';
import { createMoveState } from '@cf/shared/movement';
import { createWeapons, stepBody, type SimEvent } from '@cf/shared/weapon-sim';
import { hitPlayer } from '@cf/shared/combat';
import { MAP_IDS } from '@cf/maps';
import { WEAPONS } from '@cf/weapons';

import { cfg, loadout, recorder, run } from './support';

beforeAll(async () => { await initPhysics(); });

describe('snapshots', () => {
  it('round-trip within quantisation error', () => {
    const move = createMoveState({ x: 1.25, y: 2, z: -30.5 }), weapon = createWeapons('ppsh', 'tt33', 'f1');
    const s = decodeSnapshot(encodeSnapshot({ time: 1234.5, self: { ack: 99, hp: 87, respawnIn: 0, frozen: false, use: 0.5, move, weapon }, players: [{ id: 3, x: -60.12, y: 9.3, z: 60.4, yaw: 3, pitch: -0.7, flags: 33, weapon: 4 }], grenades: [{ id: 1, weapon: 2, x: 1, y: 2, z: 3 }] }));
    expect(s.time).toBe(1234.5); expect(s.self).toMatchObject({ ack: 99, hp: 87, move: { grounded: true } }); expect(s.self!.weapon.slots).toEqual(weapon.slots);
    expect(s.players[0].x).toBeCloseTo(-60.12, 2); expect(s.players[0].yaw).toBeCloseTo(3, 3); expect(s.grenades[0].z).toBeCloseTo(3, 2);
  });
});

describe('weapons and hits', () => {
  it('respects fire rate, ammunition and reload time', () => {
    const w = getWorld('stalingrad').physics, b = { move: createMoveState({ x: 3, y: 0.1, z: 40 }), weapon: createWeapons('ppsh', 'tt33', 'f1') }, out: SimEvent[] = [];
    const cmd = (seq: number, buttons: number): InputCmd => ({ seq, buttons, yaw: 0, pitch: 0, slot: 0, viewTime: 0 });
    for (let i = 0; i < 60; i++) stepBody(b, cmd(i, 0), w, 1, out);
    for (let i = 0; i < 120; i++) stepBody(b, cmd(i, Btn.fire), w, 1, out);
    const shots = out.filter((e) => e.t === 'fire').length;
    expect(shots).toBeGreaterThan(27); expect(shots).toBeLessThanOrEqual(Math.ceil(2 / WEAPONS['ppsh'].interval) + 1); expect(b.weapon.slots[0].ammo).toBe(71 - shots);
    stepBody(b, cmd(1, 0), w, 1, out); stepBody(b, cmd(2, Btn.reload), w, 1, out);
    for (let i = 0; i < 8; i++) stepBody(b, cmd(3, 0), w, 1, out);
    stepBody(b, cmd(2, Btn.reload), w, 1, out); expect(b.weapon.reload).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 3.2; i++) stepBody(b, cmd(4, 0), w, 1, out);
    expect(b.weapon.slots[0].ammo).toBe(71);
  });
  it('distinguishes head, torso and legs', () => {
    const p = { pos: { x: 0, y: 0, z: -10 }, crouchT: 0 }, d = { x: 0, y: 0, z: -1 };
    expect(hitPlayer({ x: 0, y: 1.64, z: 0 }, d, 50, p)?.part).toBe('head'); expect(hitPlayer({ x: 0, y: 1.2, z: 0 }, d, 50, p)?.part).toBe('torso');
    expect(hitPlayer({ x: 0, y: 0.4, z: 0 }, d, 50, p)?.part).toBe('legs'); expect(hitPlayer({ x: 0.6, y: 1.2, z: 0 }, d, 50, p)).toBeNull(); expect(hitPlayer({ x: 0, y: 1.2, z: 0 }, d, 5, p)).toBeNull();
  });
});

describe('server authority', () => {
  it('limits sped-up clients to real-time movement', () => {
    const { send } = recorder(), m = new Match(cfg({ bots: 1 }), send), p = m.addPlayer('Cheater', 'x')!;
    m.requestLoadout(p.id, loadout); let seq = 0;
    run(m, 8, () => m.receiveInputs(p.id, [{ seq: ++seq, buttons: 0, yaw: 0, pitch: 0, slot: 0, viewTime: 0 }]));
    expect(m.phase).toBe('live'); const a = { ...p.body.move.pos };
    // Sends 8 commands per tick instead of 2: four times normal speed.
    run(m, 1, () => m.receiveInputs(p.id, Array.from({ length: 8 }, () => ({ seq: ++seq, buttons: Btn.forward | Btn.sprint, yaw: 0, pitch: 0, slot: 0, viewTime: 0 }))));
    expect(Math.hypot(p.body.move.pos.x - a.x, p.body.move.pos.z - a.z)).toBeLessThan(9);
  });
  it('corrects illegal loadouts and keeps human teams balanced', () => {
    const { send } = recorder(), m = new Match(cfg(), send), a = m.addPlayer('A', 'a')!, b = m.addPlayer('B', 'b')!, c = m.addPlayer('C', 'c')!;
    m.requestLoadout(a.id, { ...loadout, nation: 'de', primary: 'mg42' }); expect(a.nation).toBe('ussr'); expect(a.primary).toBe('m9130');
    m.requestLoadout(b.id, loadout); expect(b.team).toBe('axis'); m.requestLoadout(c.id, loadout); expect(c.team).toBe('allies');
    m.requestLoadout(a.id, { ...loadout, team: 'gods' as never }); expect(a.team).toBe('allies');
  });
  it('keeps the same kind of gun when the map changes armies, and tells the player', () => {
    const { send, of } = recorder(), m = new Match(cfg({ scoreLimit: 1, rotation: true, bots: 3 }), send, 7), p = m.addPlayer('A', 'a')!; m.requestLoadout(p.id, loadout); expect(p.primary).toBe('svt40');
    m.finish('allies', 'test'); run(m, 16); expect(m.config.map).toBe('normandy'); expect(p.nation).toBe('us'); expect(p.primary).toBe('m1'); expect(of<string>('notice').some((n) => n.includes('M1 Rifle'))).toBe(true);
    const kept = p.primary; for (let i = 0; i < 3; i++) { p.alive = false; p.respawnAt = 0; run(m, 1); expect(p.primary).toBe(kept); expect(p.body.weapon.slots[0].id).toBe(kept); }
  });
  it('rate-limits and cleans chat', () => {
    const { send, of } = recorder(), m = new Match(cfg(), send), a = m.addPlayer('A', 'a')!;
    for (let i = 0; i < 9; i++) m.chat(a.id, ` hi\u0000\u202e ${i} `, 'all');
    m.chat(a.id, { evil: 1 }, 'all'); const c = of<{ text: string }>('chat'); expect(c.length).toBe(5); expect(c[0].text).toBe('hi 0');
  });
  it('gives up bot slots as people join', () => {
    const { send } = recorder(), m = new Match(cfg({ bots: 4, maxPlayers: 4 }), send);
    m.addPlayer('A', 'a'); expect(m.botCount).toBe(3); m.addPlayer('B', 'b'); m.addPlayer('C', 'c'); m.addPlayer('D', 'd'); expect(m.botCount).toBe(0); expect(m.addPlayer('E', 'e')).toBeNull();
  });
});

describe.each(MAP_IDS)('navigation on %s', (id) => {
  it('connects both teams to every objective, hotspot and upper floor', () => {
    const { nav, map } = getWorld(id), at = (p: readonly number[]) => nav.nearest({ x: p[0], y: p[1], z: p[2] });
    expect(nav.reachable.length / nav.size).toBeGreaterThan(0.7); expect(Math.max(...nav.reachable.map((n) => nav.y[n]))).toBeGreaterThan(6);
    const missing: string[] = [];
    for (const side of ['allies', 'axis'] as const) for (const [name, p] of [...map.objectives.map((o) => [o.label, o.pos] as const), ...map.hotspots.map((h) => [`hotspot ${h}`, h] as const)]) { const goal = at(p); if (!nav.path(at(map.spawns[side][0].pos), goal, 1) || Math.hypot(nav.x[goal] - p[0], nav.z[goal] - p[2]) > 3.5) missing.push(`${side}: ${name}`); }
    expect(missing).toEqual([]);
  });
  it('gives both teams a similar distance to the middle of the map', () => {
    const { nav, map } = getWorld(id), len = (side: 'allies' | 'axis') => { const p = nav.path(nav.nearest({ x: map.spawns[side][0].pos[0], y: 0, z: map.spawns[side][0].pos[2] }), nav.nearest({ x: map.hotspots[0][0], y: map.hotspots[0][1], z: map.hotspots[0][2] }), 0)!; return p.slice(1).reduce((n, q, i) => n + Math.hypot(q.x - p[i].x, q.z - p[i].z), 0); };
    const a = len('allies'), x = len('axis'); expect(Math.max(a, x) / Math.min(a, x), `${a.toFixed(0)} m vs ${x.toFixed(0)} m`).toBeLessThan(1.4);
  });
});
