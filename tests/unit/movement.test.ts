import { beforeAll, describe, expect, it } from 'vitest';
import { buildMap, MAP_IDS } from '@cf/maps';
import { PhysicsWorld, initPhysics } from '@cf/shared/physics';
import { createMoveState, stepMovement } from '@cf/shared/movement';
import { Btn, decodeInputs, encodeInputs, type InputCmd } from '@cf/shared/input';

const cmd = (buttons: number, yaw = 0, seq = 0): InputCmd => ({ seq, buttons, yaw, pitch: 0, slot: 0, viewTime: 0 });

describe('input codec', () => {
  it('round-trips and rejects malformed packets', () => {
    const c = { seq: 7, buttons: Btn.fire | Btn.forward, yaw: 1.5, pitch: -0.25, slot: 2, viewTime: 123456.5 };
    expect(decodeInputs(encodeInputs([c]))).toEqual([c]);
    expect(decodeInputs(new ArrayBuffer(3))).toBeNull();
    expect(decodeInputs('x')).toBeNull();
    expect(decodeInputs(encodeInputs([{ ...c, yaw: NaN }]))).toBeNull();
    expect(decodeInputs(encodeInputs([{ ...c, pitch: 9 }]))).toBeNull();
  });
});

describe.each(MAP_IDS)('map %s', (id) => {
  let world: PhysicsWorld;
  beforeAll(async () => { await initPhysics(); world = new PhysicsWorld(buildMap(id)); });

  it('has room to stand and solid ground at every spawn', () => {
    const { allies, axis, ffa } = world.map.spawns;
    expect(allies.length).toBeGreaterThanOrEqual(16);
    expect(axis.length).toBeGreaterThanOrEqual(16);
    const bad: string[] = [];
    for (const s of [...allies, ...axis, ...ffa]) {
      const p = { x: s.pos[0], y: s.pos[1], z: s.pos[2] };
      const m = createMoveState(p);
      for (let i = 0; i < 40; i++) stepMovement(m, cmd(0), world, 1, false);
      if (!world.canStand(p) || !m.grounded || Math.abs(m.pos.y - p.y) > 0.6) bad.push(`${s.pos.map((n) => n.toFixed(1))} -> ${m.pos.y.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });

  it('keeps players inside the map and above the floor', () => {
    for (const s of world.map.spawns.ffa) for (let a = 0; a < 6; a++) {
      const m = createMoveState({ x: s.pos[0], y: s.pos[1], z: s.pos[2] });
      for (let i = 0; i < 300; i++) stepMovement(m, cmd(Btn.forward | Btn.sprint | (i % 50 === 0 ? Btn.jump : 0), a), world, 1, false);
      const b = world.map.bounds;
      expect(m.pos.x).toBeGreaterThan(b.minX - 0.5); expect(m.pos.x).toBeLessThan(b.maxX + 0.5);
      expect(m.pos.z).toBeGreaterThan(b.minZ - 0.5); expect(m.pos.z).toBeLessThan(b.maxZ + 0.5);
      expect(m.pos.y).toBeGreaterThan(-6); expect(m.pos.y).toBeLessThan(20);
    }
  });

  it('replays identically, which prediction depends on', () => {
    const run = () => {
      const s = world.map.spawns.ffa[0], m = createMoveState({ x: s.pos[0], y: s.pos[1], z: s.pos[2] });
      for (let i = 0; i < 240; i++) stepMovement(m, cmd(Btn.forward | (i > 100 ? Btn.sprint : 0), i * 0.01), world, 1, false);
      return m.pos;
    };
    expect(run()).toEqual(run());
  });
});

describe('player movement', () => {
  let world: PhysicsWorld;
  beforeAll(async () => { await initPhysics(); world = new PhysicsWorld(buildMap('stalingrad')); });

  it('runs at the configured speed and jumps to a sensible height', () => {
    const m = createMoveState({ x: 3, y: 0.2, z: 38 });
    for (let i = 0; i < 60; i++) stepMovement(m, cmd(0), world, 1, false);
    const z = m.pos.z;
    for (let i = 0; i < 60; i++) stepMovement(m, cmd(Btn.forward), world, 1, false);
    expect(z - m.pos.z).toBeGreaterThan(3.8); expect(z - m.pos.z).toBeLessThan(5);
    const y = m.pos.y; let peak = y;
    for (let i = 0; i < 60; i++) { stepMovement(m, cmd(i === 0 ? Btn.jump : 0), world, 1, false); peak = Math.max(peak, m.pos.y); }
    expect(peak - y).toBeGreaterThan(0.6); expect(peak - y).toBeLessThan(1.1); expect(m.grounded).toBe(true);
  });

  it('climbs stairs to the first floor and descends into the tunnel', () => {
    // West apartment block: first flight runs north along the west wall.
    const up = createMoveState({ x: -15 - 6.5 + 0.3 + 0.65, y: 0.2, z: 3 - 12 + 0.3 + 0.9 + 3.9 + 0.8 });
    for (let i = 0; i < 150; i++) stepMovement(up, cmd(Btn.forward), world, 1, false);
    expect(up.pos.y).toBeGreaterThan(2.9);
    const down = createMoveState({ x: -23, y: 0.2, z: 15.6 });
    for (let i = 0; i < 240; i++) stepMovement(down, cmd(Btn.forward, Math.PI), world, 1, false);
    expect(down.pos.y).toBeLessThan(-3.8);
  });
});
