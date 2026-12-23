import { Rng, fbm } from '@cf/shared/math';
import { MapBuilder } from './kit';
import type { MapData, MapMeta } from './types';

export const stalingradMeta: MapMeta = {
  id: 'stalingrad', name: 'Stalingrad', place: 'Tractor works district, December 1942',
  description: 'A frozen tram avenue between gutted apartment blocks and a wrecked assembly hall. Fight along the street, across the rooftops or through the service tunnel beneath it.',
  players: [8, 24], nations: { allies: ['ussr'], axis: ['de'] }, attackers: 'allies',
};

export function buildStalingrad(): MapData {
  const b = new MapBuilder(64, new Rng(1942));
  const t = b.terrain;
  b.eachVertex((x, z, k) => {
    const edge = Math.max(Math.abs(x), Math.abs(z));
    t.heights[k] = (fbm(x * 0.09, z * 0.09, 3, 3) - 0.5) * 0.5 + Math.max(0, edge - 57) * 0.45;
    t.layerB[k] = Math.max(0, fbm(x * 0.13, z * 0.13, 3, 8) - 0.55) * 2.6;
  });
  // Tram avenue (north-south) and two cross streets.
  b.road([[0, -64], [0, 64]], 11, 'C', 0);
  b.road([[-64, -18], [64, -18]], 7, 'C', 0);
  b.road([[-64, 24], [64, 24]], 7, 'C', 0);
  for (const s of [-1, 1]) b.trim(s * 0.76, 0.04, 0, 0.09, 0.1, 124, 'metal');

  const blocks: Parameters<MapBuilder['building']>[0][] = [
    // West side: apartment row
    { x: -16, z: -33, w: 17, d: 11, floors: 4, wall: 'plasterOchre', damage: 0.45, stairs: 'nw', partition: 0.6, roof: 'ruin', doors: [{ side: 's', at: 3 }, { side: 'e', at: 0 }, { side: 'n', at: 2 }], seed: 3 },
    { x: -15, z: 3, w: 13, d: 24, floors: 3, wall: 'brickRed', damage: 0, stairs: 'nw', roofAccess: true, partition: 0.45, roof: 'flat', doors: [{ side: 'e', at: 3 }, { side: 'e', at: -7 }, { side: 'n', at: 0 }, { side: 's', at: 1 }, { side: 'w', at: 5, kind: 'breach' }], seed: 5 },
    { x: -17, z: 39, w: 18, d: 13, floors: 3, wall: 'plasterGrey', damage: 0.6, stairs: 'sw', roof: 'ruin', partition: 0.55, doors: [{ side: 'n', at: 0 }, { side: 'e', at: 1 }, { side: 's', at: 4 }], seed: 9 },
    // East side
    { x: 16, z: -36, w: 16, d: 13, floors: 3, wall: 'brickBrown', damage: 0, stairs: 'ne', roofAccess: true, roof: 'flat', partition: 0.4, doors: [{ side: 's', at: -2 }, { side: 'w', at: 0 }, { side: 'n', at: -3 }], seed: 12 },
    { x: 17, z: 38, w: 17, d: 12, floors: 4, wall: 'plasterCream', damage: 0.5, stairs: 'ne', roof: 'ruin', partition: 0.4, doors: [{ side: 'n', at: 2 }, { side: 'w', at: 0 }, { side: 's', at: 2 }], seed: 14 },
    // Outer blocks
    { x: -43, z: -36, w: 15, d: 14, floors: 2, wall: 'brickDark', damage: 0.8, stairs: 'none', roof: 'ruin', doors: [{ side: 's', at: 0, kind: 'breach' }, { side: 'e', at: 2 }, { side: 'n', at: 1 }], seed: 21 },
    { x: -44, z: 3, w: 14, d: 16, floors: 3, wall: 'plasterGrey', damage: 0.5, stairs: 'sw', roof: 'ruin', partition: 0.5, doors: [{ side: 'e', at: 0 }, { side: 's', at: 2 }, { side: 'n', at: -1 }], seed: 23 },
    { x: -43, z: 41, w: 14, d: 13, floors: 2, wall: 'brickBrown', damage: 0.35, stairs: 'nw', roof: 'ruin', doors: [{ side: 'n', at: 2 }, { side: 'e', at: 0 }], seed: 27 },
    { x: 44, z: -38, w: 16, d: 13, floors: 2, wall: 'plasterCream', damage: 0.7, stairs: 'none', roof: 'ruin', doors: [{ side: 's', at: 0, kind: 'breach' }, { side: 'w', at: 1 }], seed: 31 },
    { x: 44, z: 41, w: 15, d: 13, floors: 3, wall: 'brickRed', damage: 0.4, stairs: 'se', roof: 'ruin', partition: 0.5, doors: [{ side: 'n', at: -1 }, { side: 'w', at: 0 }], seed: 33 },
  ];
  for (const s of blocks) { b.flatten(s.x, s.z, s.w + 1, s.d + 1, 0, 0); b.building(s); }

  factory(b, 32, 3);
  tunnel(b);

  // Rows run away from the centre, sheltered by the outermost street wreckage.
  b.spawnGroup('allies', 0, 55, 8, 3, 1.9, 0); b.spawnGroup('allies', -30, 55, 4, 2, 2, 0);
  b.spawnGroup('axis', 0, -55, 8, 3, 1.9, Math.PI); b.spawnGroup('axis', 30, -55, 4, 2, 2, Math.PI);
  b.ffa([[0, 52], [0, -52], [-52, 24], [52, 24], [-52, -18], [52, -18], [-28, 0], [50, 3], [-28, 50], [28, 50], [-29, -46], [29, -48], [-6, 0], [7, 32], [-6, -26], [27, 6.5, 0.1], [23, 12, 0.1]]);

  // Street dressing
  b.prop('tram', 1.4, -4, 0.06); b.prop('tankWreck', -3.4, 27, 0.7); b.prop('tankWreck', 30, -19, 1.9);
  b.prop('truckWreck', 3.6, -27, -0.4); b.prop('halftrack', -29, 22, 1.35); b.prop('carWreck', -4.4, -46, 0.3); b.prop('carWreck', 27, 26.5, 1.2);
  b.prop('fieldGun', -30.5, -16, -1.4); b.prop('truckWreck', 8.8, 45, 2.9);
  for (const [x, z, yaw] of [[-4.4, 14, 0], [4.6, 17, 0.2], [-5, -12, 0.1], [5.2, -14, 0], [-26, -14.6, 1.5], [22, -14.2, 1.6], [24, 20.4, 1.5], [-24, 27.6, 1.6], [-1, 33.5, 0.1], [2, -41, 0]] as const) {
    b.prop('sandbags', x, z, yaw);
  }
  for (const [x, z] of [[-3, -20.5], [2.8, -21.5], [-2.4, 20.6], [3.2, 41], [-37, -18.5], [38, 25], [-9.6, 47], [9.6, -47]]) b.prop('hedgehog', x, z, x * 1.7);
  for (const z of [-41, -26, -9, 9, 33]) { b.prop('lamp', -6.6, z, Math.PI / 2); b.prop('lamp', 6.6, z + 6, -Math.PI / 2); }
  for (const [x, z, y] of [[-8, 21, 1.57], [10, 28.5, 1.5], [-34, 28, 1.6], [36, -13.8, 1.5]]) b.prop('wire', x, z, y);
  b.scatter('treeBare', 16, -60, -60, 60, 60, [0.8, 1.25], (x, z) => Math.abs(x) < 7 || Math.abs(z + 18) < 5 || Math.abs(z - 24) < 5);
  b.scatter('rubbleL', 18, -56, -56, 56, 56, [0.7, 1.2], (x) => Math.abs(x) < 3);
  b.scatter('rubbleS', 50, -58, -58, 58, 58, [0.6, 1.3]);
  b.scatter('crate', 14, -54, -54, 54, 54, [0.9, 1.1], (x) => Math.abs(x) < 4);
  b.scatter('barrel', 14, -54, -54, 54, 54, [1, 1], (x) => Math.abs(x) < 4);

  for (const [x, z, r, d] of [[-7, -22, 3.2, 1], [5, 9, 2.6, 0.8], [-28, -25, 3.6, 1.2], [-30, 12, 3, 0.9], [-14, 52, 2.6, 0.8], [27, 32, 2.6, 0.7], [-32, 33, 3, 1], [30, -28, 3.4, 1.1], [52, 14, 3, 1], [-54, -20, 3, 0.9]]) b.crater(x, z, r, d);

  b.emit('smoke', -3.4, 1.8, 27, 1.2); b.emit('fire', -3.2, 1.7, 26.6, 0.8); b.emit('smoke', 30, 2, -19, 1.1);
  b.emit('smoke', -43, 4, -36, 2.4); b.emit('smoke', 44, 3, -38, 2); b.emit('fire', 41, 0.4, -36, 1.1); b.emit('fire', -46, 0.4, -38, 1.2);
  b.light(-3.2, 2.4, 26.6, 0xff8a3c, 22, 12); b.light(41, 1.4, -36, 0xff8a3c, 20, 11); b.light(-46, 1.4, -38, 0xff8a3c, 20, 11);

  b.objectives.push(
    { id: 'A', label: 'Radio post', pos: [-15, 0.1, -3.5], radius: 2.4 },
    { id: 'B', label: 'Ammunition store', pos: [36, 0.1, -3], radius: 2.4 });
  b.prop('radio', -14.6, -4.6, 0, 1, 0.09);
  b.prop('crate', 36, -4.4, 0.2, 1, 0.09); b.prop('crate', 37.1, -4.2, -0.1, 1, 0.09); b.prop('crate', 36.5, -4.3, 0.3, 0.9, 0.99);

  b.hotspots.push([0, 0, 4], [0, 0, -18], [0, 0, 24], [-15, 0, 3], [32, 0, 3], [-29, 0, 0], [16, 0, -36], [-16, 0, 39], [17, 0, 38], [-30, 0, -18], [32, 0, 24], [-15, 6.3, 3], [0, -4, 24]);

  b.backdrop(['brickBrown', 'plasterGrey', 'brickDark', 'plasterOchre'], 26, [8, 19], 0.55);

  return b.finish(stalingradMeta, {
    cinematic: { from: [-5, 2.6, 46], to: [4, 5.5, 14], lookFrom: [2, 5, 0], lookTo: [-4, 6, -40] },
    atmosphere: {
      sunDir: [-0.55, 0.42, 0.5], sunColor: 0xffe2c0, sunIntensity: 3.4,
      skyTop: 0x7f8d9c, skyHorizon: 0xc9ced2, hemiSky: 0xbccbdc, hemiGround: 0x8b8a88, hemiIntensity: 2.7,
      fogColor: 0xb9c1c8, fogDensity: 0.0125, exposure: 1, weather: 'snow', clouds: 0.85,
      ambience: 'winterCity', ground: ['snow', 'mud', 'cobble'],
    },
  });
}

/** Tractor assembly hall: sawtooth roof, gantry catwalk and an office mezzanine. */
function factory(b: MapBuilder, x: number, z: number) {
  const w = 27, d = 30, h = 7.5;
  b.flatten(x, z, w + 2, d + 2, 0, 0);
  b.within(x, 0, z, 0, () => {
    b.box(0, -0.42, 0, w + 0.2, 1, d + 0.2, 'concrete'); b.box(0, 0.04, 0, w - 0.1, 0.1, d - 0.1, 'concrete');
    const bays = 5, bay = d / bays;
    for (const sx of [-1, 1]) for (let i = 0; i < bays; i++) {
      const cz = -d / 2 + (i + 0.5) * bay, px = sx * (w / 2 - 0.18);
      const door = (sx < 0 && (i === 1 || i === 3)) || (sx > 0 && i === 2);
      b.block(px, 0.08, cz - bay / 2 + 0.35, 0.5, h, 0.7, 'brickDark');
      if (door) b.block(px, 3.6, cz + 0.35, 0.34, h - 3.52, bay - 0.7, 'brickRed');
      else {
        b.block(px, 0.08, cz + 0.35, 0.34, 1.35, bay - 0.7, 'brickRed'); b.block(px, 5.6, cz + 0.35, 0.34, h - 5.52, bay - 0.7, 'brickRed');
        for (let k = 0; k <= 4; k++) b.trim(px, 3.5, cz - bay / 2 + 0.7 + ((bay - 0.7) * k) / 4, 0.07, 4.2, 0.07, 'metalRust');
        for (let k = 1; k < 4; k++) b.trim(px, 1.43 + k * 1.05, cz + 0.35, 0.06, 0.06, bay - 0.7, 'metalRust');
        b.box(px, 3.5, cz + 0.35, 0.05, 4.2, bay - 0.7, 'metalRust', { render: false });
      }
    }
    for (const sz of [-1, 1]) {
      const pz = sz * (d / 2 - 0.17);
      b.block(-w * 0.32, 0.08, pz, w * 0.36, h, 0.34, 'brickRed'); b.block(w * 0.32, 0.08, pz, w * 0.36, h, 0.34, 'brickRed');
      b.block(0, 3.9, pz, w * 0.28 + 0.1, h - 3.82, 0.34, 'brickRed'); b.trim(0, 3.95, pz + sz * 0.2, w * 0.3, 0.3, 0.12, 'concrete');
    }
    // Sawtooth roof with blown-out panels.
    for (let i = 0; i < bays; i++) {
      const cz = -d / 2 + (i + 0.5) * bay;
      b.box(0, h + 0.1, cz - bay / 2, w, 0.35, 0.3, 'metalRust');
      for (let k = 0; k < 6; k++) {
        if ((i * 7 + k * 3) % 5 === 0) continue;
        const a = 0.36, px = -w / 2 + (k + 0.5) * (w / 6);
        b.box(px, h + 1.15, cz, w / 6 - 0.04, 0.08, bay / Math.cos(a) - 0.1, 'corrugated', { rot: [a, 0, 0] });
      }
      for (let k = 0; k <= 6; k++) b.trim(-w / 2 + k * (w / 6), h + 0.95, cz, 0.12, 0.16, bay * 1.05, 'metalRust', [0.36, 0, 0]);
      if (i > 0) for (const px of [-w / 6, w / 6]) b.block(px, 0.08, cz - bay / 2, 0.36, h, 0.36, 'metalRust');
    }
    // Catwalk along the east wall, reached by stairs at both ends.
    const cy = 3.7;
    b.box(w / 2 - 1.5, cy, 0, 1.9, 0.14, d - 11, 'metal'); b.trim(w / 2 - 2.42, cy + 1, 0, 0.06, 0.06, d - 11, 'metalRust');
    for (let i = 0; i <= 9; i++) b.trim(w / 2 - 2.42, cy + 0.5, -(d - 11) / 2 + ((d - 11) * i) / 9, 0.05, 1, 0.05, 'metalRust');
    b.stairs(w / 2 - 1.5, 0.08, (d - 11) / 2 + 4.6, 1.5, cy - 0.01, 4.6, 0, 'metal');
    b.stairs(w / 2 - 1.5, 0.08, -(d - 11) / 2 - 4.6, 1.5, cy - 0.01, 4.6, Math.PI, 'metal');
    for (const [px, pz, yaw] of [[-7, -7, 0], [-7, 1.5, 0], [-7, 9.5, 0], [2, -10, 1.57], [2, 5, 0], [4.8, 10.5, 1.57]]) b.prop('machine', px, pz, yaw, 1, 0.09);
    b.prop('tankWreck', -1.6, 1.4, 0.2, 1, 0.09);
    for (const [px, pz] of [[7, 0], [7.9, 0.4], [7.2, 12], [-11, -12], [-11, 12.6], [6, -12]]) b.prop('crate', px, pz, px, 1, 0.09);
    for (const [px, pz] of [[-11.6, -10.6], [-10.8, 11.4], [8.6, 8]]) b.prop('barrel', px, pz, 0, 1, 0.09);
    b.trim(0, h - 0.6, 0, 0.4, 0.5, d - 0.6, 'metalRust'); b.trim(0, h - 1.6, 4, 0.06, 1.8, 0.06, 'metal'); b.trim(0, h - 2.6, 4, 0.7, 0.4, 0.5, 'metalRust');
    b.light(-6, 5.2, -6, 0xffc58a, 16, 14); b.light(5, 5.2, 8, 0xffc58a, 16, 14);
  });
}

/** Service tunnel under the southern cross street, linking the west yards to the factory. */
function tunnel(b: MapBuilder) {
  const z = 24, y = -4.2, x0 = -30, x1 = 22, w = 3.4, h = 2.9, len = x1 - x0, cx = (x0 + x1) / 2;
  b.box(cx, y - 0.15, z, len, 0.3, w, 'concrete'); b.box(cx, y + h + 0.15, z, len, 0.3, w + 0.8, 'concrete');
  // North wall has gaps where the two stairwells join.
  b.box(cx, y + h / 2, z + w / 2 + 0.2, len, h, 0.4, 'brickDark');
  const wells = [-23, 13], half = 1.1;
  let from = x0;
  for (const sx of [...wells, null]) {
    const to = sx === null ? x1 : sx - half;
    b.box((from + to) / 2, y + h / 2, z - w / 2 - 0.2, to - from, h, 0.4, 'brickDark');
    if (sx !== null) from = sx + half;
  }
  for (const ex of [x0 - 0.2, x1 + 0.2]) b.box(ex, y + h / 2, z, 0.4, h, w + 0.8, 'brickDark');
  for (const sx of wells) {
    const run = 5.4, top = z - w / 2 - 0.4 - run;
    b.hole(sx - 1, top - 0.1, sx + 1, z - w / 2 - 0.35);
    b.flatten(sx, (top + z) / 2, 5, run + 4, 0, 0, 1.5);
    b.stairs(sx, y, z - w / 2 - 0.4, half * 2, -y + 0.02, run, 0, 'concrete');
    for (const s of [-1, 1]) {
      b.box(sx + s * (half + 0.15), y / 2 + 0.3, top + run / 2, 0.3, -y + 0.65, run + 0.4, 'brickDark');
      b.trim(sx + s * (half + 0.15), 0.68, top + run / 2, 0.42, 0.12, run + 0.5, 'concrete');
    }
    b.box(sx, -0.1, z - w / 2 - 0.2, half * 2 + 0.6, 1.6, 0.4, 'concrete');
    b.light(sx, y + 2.2, z, 0xffb870, 12, 10);
  }
  b.trim(cx, y + h - 0.25, z + w / 2 - 0.16, len, 0.16, 0.16, 'metalRust'); b.trim(cx, y + h - 0.5, z + w / 2 - 0.12, len, 0.09, 0.09, 'metalRust');
  for (const px of [-28, -14, -4, 3, 20]) b.prop(px % 4 === 0 ? 'crate' : 'barrel', px, z + w / 2 - 0.65, px, 1, y);
  b.light(-5, y + 2.2, z, 0xffb870, 12, 11);
}
