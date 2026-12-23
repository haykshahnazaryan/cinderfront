import { Rng, fbm } from '@cf/shared/math';
import { MapBuilder, type BuildingSpec } from './kit';
import type { MapData, MapMeta, MaterialId } from './types';

export const konigsbergMeta: MapMeta = {
  id: 'konigsberg', name: 'Königsberg', place: 'East Prussia, April 1945',
  description: 'The last days of a brick city. Push from the gabled old town through a burning tenement courtyard to the shattered station and its wrecked trains.',
  players: [8, 32], nations: { allies: ['ussr'], axis: ['de'] }, attackers: 'allies',
};

export function buildKonigsberg(): MapData {
  const b = new MapBuilder(68, new Rng(1945)), t = b.terrain, PI = Math.PI;
  b.eachVertex((x, z, k) => {
    const edge = Math.max(Math.abs(x), Math.abs(z));
    t.heights[k] = (fbm(x * 0.1, z * 0.1, 3, 31) - 0.5) * 0.5 + Math.max(0, edge - 60) * 0.4; t.layerB[k] = Math.max(0, fbm(x * 0.11, z * 0.11, 4, 6) - 0.48) * 2.6;
  });
  b.road([[-68, 24], [68, 24]], 9, 'C', 0); b.road([[-24, 68], [-24, -14]], 7.5, 'C', 0); b.road([[27, 68], [27, -28]], 7.5, 'C', 0); b.road([[-68, -10], [68, -10]], 8, 'C', 0); b.road([[-68, -40], [68, -40]], 15, 'B', 0);

  const add = (s: BuildingSpec) => { b.flatten(s.x, s.z, s.w + 1.5, s.d + 1.5, s.yaw ?? 0, 0); b.building(s); };
  const town = (x: number, z: number, w: number, d: number, wall: MaterialId, floors: number, o: Partial<BuildingSpec> = {}) => add({ x, z, w, d, wall, floors, trim: 'stoneBlock', floorH: 3.2, stairs: 'nw', windowGap: 2.5, windowH: 1.7, partition: 0.5, ...o });

  // Tenement block around a courtyard, entered through gateways on three sides.
  town(-9.5, 7, 18, 9, 'brickRed', 4, { damage: 0.45, roof: 'ruin', doors: [{ side: 's', at: -5 }, { side: 'n', at: 4 }, { side: 'e', at: 0 }], seed: 3 });
  town(13, 7, 14, 9, 'plasterGrey', 3, { roof: 'flat', roofAccess: true, stairs: 'ne', doors: [{ side: 's', at: 3 }, { side: 'n', at: -2 }, { side: 'w', at: 0 }], seed: 5 });
  town(-14.5, -1.6, 8, 7.6, 'brickBrown', 3, { damage: 0.5, roof: 'ruin', partition: undefined, stairs: 'sw', doors: [{ side: 'e', at: 0 }, { side: 'w', at: 1 }], seed: 7 });
  town(16, -1.2, 8, 7, 'brickRed', 2, { damage: 0.7, roof: 'ruin', partition: undefined, stairs: 'none', doors: [{ side: 'w', at: 0, kind: 'breach' }, { side: 'n', at: 1 }], seed: 9 });
  for (const x of [1.6, 3.9]) { b.block(x - (x < 2 ? 0.6 : -0.6), 0, 10.4, 0.8, 4.4, 1.4, 'brickDark'); } b.block(2.75, 3.4, 10.4, 3.5, 1.3, 1.4, 'brickDark'); b.trim(2.75, 4.8, 10.4, 4.6, 0.22, 1.7, 'stoneBlock');

  station(b, -22, -26);
  warehouse(b, 45, -6);
  hall(b, -47, 5);

  // Old-town row with stepped gables facing the market street
  const row: [number, MaterialId, number, number][] = [[-10, 'brickRed', 3, 0], [0.5, 'plasterOchre', 3, 0.4], [11, 'brickDark', 3, 0]];
  row.forEach(([x, wall, floors, damage], i) => { town(x, 38, 9.6, 12, wall, floors, { damage, roof: damage ? 'ruin' : 'none', partition: undefined, stairs: i % 2 ? 'ne' : 'nw', doors: [{ side: 'n', at: 1 }, { side: 's', at: -1.5 }], seed: 20 + i }); if (!damage) steppedGable(b, x, 38, 9.6, 12, 0.08 + floors * 3.2, wall); });
  town(-41, 38, 14, 11, 'plasterCream', 3, { damage: 0.55, roof: 'ruin', doors: [{ side: 'n', at: 0 }, { side: 'e', at: 1 }, { side: 's', at: 2 }], seed: 31 });
  town(43, 38, 15, 12, 'brickBrown', 4, { damage: 0.4, roof: 'ruin', stairs: 'se', doors: [{ side: 'n', at: 2 }, { side: 'w', at: 0 }, { side: 's', at: 0 }], seed: 33 });
  town(12, -24, 13, 10, 'brickBrown', 3, { damage: 0, roof: 'flat', roofAccess: true, stairs: 'ne', doors: [{ side: 's', at: 2 }, { side: 'n', at: 0 }, { side: 'w', at: 1 }], seed: 35 });

  // Rail yard
  for (const z of [-37, -42.5]) { for (const s of [-1, 1]) b.trim(0, 0.12, z + s * 0.76, 128, 0.14, 0.09, 'metalRust'); for (let x = -62; x < 62; x += 1.15) b.trim(x, 0.04, z, 0.24, 0.1, 2.5, 'woodDark', [0, b.rng.range(-0.03, 0.03), 0]); }
  b.prop('locomotive', 4, -37, PI / 2, 1, 0.12); b.prop('railWagon', -6.6, -37, PI / 2, 1, 0.12); b.prop('railWagon', 26, -42.5, PI / 2, 1, 0.12); b.prop('railWagon', 35, -42.2, PI / 2 + 0.12, 1, 0.08); b.prop('railWagon', -38, -42.5, PI / 2, 1, 0.12); b.prop('railWagon', 46, -36, 2.1, 1, 0);
  b.objectives.push({ id: 'A', label: 'Locomotive', pos: [4, 0.12, -34.3], radius: 2.6 }, { id: 'B', label: 'Signals post', pos: [13, 0.15, 6], radius: 2.4 }); b.prop('radio', 14.8, 4.6, 0, 1, 0.1);

  b.spawnGroup('allies', -24, 57, 5, 4, 1.8, 0); b.spawnGroup('allies', 27, 57, 5, 4, 1.8, 0); b.spawnGroup('allies', 1, 57, 4, 3, 1.9, 0); b.spawnGroup('axis', -20, -56, 6, 4, 1.9, PI); b.spawnGroup('axis', 20, -56, 6, 4, 1.9, PI);
  b.ffa([[-24, 54], [27, 54], [1, 55], [-20, -54], [20, -54], [-58, 24], [58, 24], [-58, -10], [58, -28], [1, -4], [-24, 14], [27, 14], [-47, 5, 0.1], [47.5, -3, 0.1], [-54, -40], [56, -46], [-2, -18], [34, -26]]);

  // Street dressing
  for (const [id, x, z, y] of [['tankWreck', -21, 17, 2.7], ['tankWreck', 30, -12, 0.6], ['tram', 4, 24.8, PI / 2 + 0.04], ['truckWreck', 38, 22, 1.3], ['halftrack', -34, -9, 1.9], ['carWreck', -26.4, 34, 0.2], ['carWreck', 24.6, 42, 3.3], ['fieldGun', -4, -13, 0], ['truckWreck', -30, 28, 1.7]] as const) b.prop(id, x, z, y);
  for (const [x, z, y] of [[-24, 9, 0], [-21.4, 9.4, 0.1], [27, 7, 0], [-12, 20.5, 0], [16, 21, 0], [-6.6, -12.6, 1.4], [-1.4, -12.6, 1.7], [20, -14, 0.1], [-38, 20, 0.1], [4, -29, 0], [-9, -29.4, 0], [1, 2, 0.3], [44, 21, 0]]) b.prop('sandbags', x, z, y);
  for (const [x, z] of [[-27, 44], [30, 47], [-27, -13], [24, 30], [-46, 25], [50, 26], [8, -12], [-15, -50], [14, -49]]) b.prop('hedgehog', x, z, x * 2.1); for (const [x, z, y] of [[-32, 24, PI / 2], [34, 26.6, PI / 2], [40, -13, 1.4], [-40, -12, 1.6]]) b.prop('wire', x, z, y);
  for (const x of [-52, -34, -4, 18, 40, 56]) { b.prop('lamp', x, 18.9, PI); b.prop('lamp', x + 5, -5.4 - (x === 40 ? 0 : 0), PI); }
  const street = (x: number, z: number) => Math.abs(z - 24) < 3 || Math.abs(x + 24) < 3 || Math.abs(x - 27) < 3 || Math.abs(z + 10) < 2.5;
  b.scatter('rubbleL', 30, -60, -60, 60, 60, [0.7, 1.35], street); b.scatter('rubbleS', 80, -61, -61, 61, 61, [0.6, 1.4]); b.scatter('treeBare', 14, -61, -61, 61, 61, [0.7, 1.1], (x, z) => street(x, z) || Math.abs(z + 40) < 7); b.scatter('crate', 22, -58, -52, 58, 52, [0.9, 1.1], street); b.scatter('barrel', 20, -58, -52, 58, 52, [1, 1], street); b.scatter('beam', 14, -50, -30, 50, 50, [0.8, 1.2]);
  for (const [x, z, r, d] of [[-30, 14, 3.4, 1.2], [21, 28, 3, 1], [33, 3, 3.2, 1.1], [-4, -21, 3.2, 1.1], [-36, -30, 2.8, 0.9], [2, -47, 3, 1], [-52, 30, 3, 0.9], [36, -48, 3.2, 1.1], [54, 14, 3, 1], [3, 19, 2.4, 0.6], [-20, 46, 2.6, 0.8]]) b.crater(x, z, r, d);
  for (const [x, y, z, s] of [[-14, 7, -1.6, 2.2], [16, 4, -1, 1.8], [0.5, 8, 38, 2], [-47, 3, 1, 2], [30, 2, -12, 1.2], [44, 9, 36, 2.4]]) b.emit('smoke', x, y, z, s); for (const [x, y, z] of [[17.5, 0.2, -1.4], [-46, 0.2, 1], [-1, 0.3, 40], [30, 1.8, -12], [-16, 3.4, -2]]) { b.emit('fire', x, y, z, 1.2); b.light(x, y + 1.4, z, 0xff7a30, 26, 14); }
  b.light(3, 3, 5, 0xffa060, 14, 12); b.light(-22, 4, -25, 0xffb070, 14, 14); b.light(45, 4, -6, 0xffb070, 14, 14);
  b.hotspots.push([1, 0, 0], [-24, 0, 14], [27, 0, 10], [-22, 0, -26], [4, 0, -34], [45, 0, -6], [-47, 0, 5], [13, 0, 6], [0, 0, 24], [12, 9.7, -24], [-4, 0, -12], [28, 0, -24], [-10, 0, 38], [36, 0, 26], [-30, 0, -10]);
  b.backdrop(['brickRed', 'brickDark', 'brickBrown', 'plasterGrey'], 28, [9, 23], 0.6);
  return b.finish(konigsbergMeta, {
    cinematic: { from: [-24, 2.4, 44], to: [-20, 6, 20], lookFrom: [-22, 5, 0], lookTo: [6, 4, 2] },
    atmosphere: { sunDir: [-0.7, 0.3, 0.35], sunColor: 0xff9d62, sunIntensity: 3.6, skyTop: 0x454a52, skyHorizon: 0x9c8672, hemiSky: 0x8a93a3, hemiGround: 0x75675c, hemiIntensity: 3.7, fogColor: 0x84766b, fogDensity: 0.0125, exposure: 1.18, weather: 'ash', clouds: 0.95, ambience: 'dyingCity', ground: ['dirt', 'gravel', 'cobble'] },
  });
}

/** Steep roof hidden behind stepped brick gables, ridge running north-south. */
function steppedGable(b: MapBuilder, x: number, z: number, w: number, d: number, y: number, wall: MaterialId) {
  const h = 5.4, half = w / 2 + 0.2, slope = Math.atan2(h, half), len = Math.hypot(h, half), steps = 6;
  b.within(x, 0, z, 0, () => {
    for (const s of [-1, 1]) {
      b.box((s * half) / 2, y + h / 2, 0, len, 0.14, d - 0.5, 'roofTile', { rot: [0, 0, -s * slope] });
      const gz = s * (d / 2 - 0.15); for (let i = 0; i < steps; i++) { const ww = w * (1 - i / steps), sh = (h + 0.6) / steps; b.block(0, y + i * sh, gz, ww, sh, 0.32, wall); for (const q of [-1, 1]) b.trim(q * (ww / 2 - w / steps / 4), y + (i + 1) * sh + 0.05, gz, w / steps / 2 + 0.12, 0.1, 0.46, 'stoneBlock'); }
      for (const q of [-1, 1]) b.trim(q * 1.1, y + 1.5, gz + s * 0.17, 0.7, 1.1, 0.03, 'glass'); b.trim(0, y + 3.3, gz + s * 0.17, 0.6, 0.9, 0.03, 'glass');
    }
  });
}

/** Station: ticket hall, blown-open glazed roof and a platform canopy along the first track. */
function station(b: MapBuilder, x: number, z: number) {
  const PI = Math.PI; b.flatten(x, z - 2, 38, 18, 0, 0);
  b.building({ x, z, w: 30, d: 11, wall: 'brickRed', trim: 'stoneBlock', inner: 'interior', floorMat: 'tile', floors: 1, floorH: 6.2, windowGap: 3.6, windowW: 1.6, windowH: 3.4, sill: 1.1, roof: 'none', stairs: 'none', furnish: 'station', doors: [{ side: 's', at: 0, w: 3 }, { side: 's', at: -10 }, { side: 'n', at: -6, w: 2 }, { side: 'n', at: 6, w: 2 }, { side: 'e', at: 0, w: 1.6 }, { side: 'w', at: 0, w: 1.6 }], seed: 60 });
  b.within(x, 0, z, 0, () => {
    for (let i = 0; i <= 8; i++) { const px = -14 + i * 3.5; for (const s of [-1, 1]) b.trim(px, 7.5, s * 2.65, 0.16, 0.2, 6, 'metalRust', [s * 0.45, 0, 0]); if (i < 8) for (const s of [-1, 1]) if ((i * 5 + s) % 4 > 0) b.box(px + 1.75, 7.6, s * 2.65, 3.4, 0.07, 5.9, i % 3 ? 'corrugated' : 'roofSlate', { rot: [s * 0.45, 0, 0] }); }
    b.block(0, 6.28, 5.4, 9, 2.6, 0.5, 'brickRed'); b.trim(0, 9, 5.4, 9.6, 0.26, 0.8, 'stoneBlock'); b.add('cyl', [0, 7.6, 5.7], [1.7, 0.12, 1.7], 'plasterCream', { rot: [PI / 2, 0, 0], collide: false }); b.trim(0.16, 7.85, 5.78, 0.07, 0.62, 0.03, 'metal', [0, 0, -0.5]); b.trim(-0.16, 7.55, 5.78, 0.06, 0.42, 0.03, 'metal', [0, 0, 1.2]);
    // Platform and canopy
    b.block(1, -0.3, -7.6, 40, 0.72, 3.6, 'concrete'); b.trim(1, 0.46, -9.35, 40, 0.1, 0.24, 'stoneBlock');
    for (let i = 0; i < 9; i++) { const px = -17 + i * 4.5; b.block(px, 0.4, -8, 0.2, 3.2, 0.2, 'metalRust'); b.trim(px, 3.45, -7.8, 0.14, 0.18, 3.4, 'metalRust', [-0.12, 0, 0]); if (i % 4 !== 2) b.box(px + 2.2, 3.66, -7.8, 4.4, 0.06, 3.6, 'corrugated', { rot: [-0.12, 0, 0] }); }
    b.box(-19.6, 0.02, -7.6, 2.6, 0.12, 3.4, 'concrete', { rot: [0, 0, 0.3] }); b.box(21.6, 0.02, -7.6, 2.6, 0.12, 3.4, 'concrete', { rot: [0, 0, -0.3] });
    for (const px of [-12, -1, 11]) b.prop('bench', px, -6.6, PI, 1, 0.42); b.prop('crate', 5, -7, 0.3, 1, 0.42); b.prop('crate', 6, -7.2, 0.7, 1, 0.42); b.prop('barrel', -8, -7.2, 0, 1, 0.42);
    b.block(10.4, 0.09, 2.2, 0.3, 2.4, 5.6, 'woodPaint'); b.block(8.4, 0.09, -0.4, 4, 1.1, 0.5, 'woodDark');
  });
}

/** Goods warehouse with a loading gallery, stack and yard wall. */
function warehouse(b: MapBuilder, x: number, z: number) {
  const PI = Math.PI, w = 20, d = 24, h = 6.6; b.flatten(x, z, w + 4, d + 4, 0, 0);
  b.building({ x, z, w, d, wall: 'brickDark', trim: 'concrete', inner: 'brickBrown', floorMat: 'concrete', floors: 1, floorH: h, windowGap: 4, windowW: 2, windowH: 2, sill: 3.3, roof: 'none', stairs: 'none', furnish: 'none', doors: [{ side: 'w', at: -5, w: 3.4, kind: 'breach' }, { side: 'w', at: 7 }, { side: 'n', at: 3, w: 2 }, { side: 's', at: -3, w: 2 }, { side: 'e', at: 0 }], seed: 70 });
  b.within(x, 0, z, 0, () => {
    for (let i = 0; i < 6; i++) { const pz = -10 + i * 4; b.trim(0, h + 0.35, pz, w - 0.6, 0.35, 0.22, 'metalRust'); if (i < 5) for (let k = 0; k < 4; k++) if ((i * 3 + k * 5) % 6) b.box(-7.5 + k * 5, h + 0.6 + (k === 1 || k === 2 ? 0.5 : 0.1), pz + 2, 5, 0.08, 3.9, 'corrugated', { rot: [0, 0, k < 2 ? 0.1 : -0.1] }); }
    b.box(6.9, 3.2, 0, 5.4, 0.2, 14, 'woodPlank'); for (let i = 0; i < 4; i++) b.block(4.4, 0.08, -6.4 + i * 4.2, 0.24, 3.05, 0.24, 'woodDark'); b.trim(4.25, 4.2, 0, 0.07, 0.08, 14, 'woodDark'); for (let i = 0; i <= 7; i++) b.trim(4.25, 3.75, -7 + i * 2, 0.06, 0.95, 0.06, 'woodDark');
    b.stairs(8.2, 0.08, 7 + 4.1, 1.6, 3.2, 4.1, 0, 'woodDark'); b.stairs(8.2, 0.08, -7 - 4.1, 1.6, 3.2, 4.1, PI, 'woodDark');
    for (const [px, pz, y] of [[-5, -6, 0.2], [-4, -6.2, 0.5], [-4.6, -5, 0], [0, 4, 0.3], [1, 4.2, 0], [-6, 8.6, 0.2]]) b.prop('crate', px, pz, y, 1, 0.09); b.prop('crate', -4.5, -6, 0.3, 0.95, 0.99); for (const [px, pz] of [[1.6, -8], [2.3, -8.3], [1.9, -7.4], [-8, 2]]) b.prop('barrel', px, pz, 0, 1, 0.09); b.prop('machine', -2, -1, 0.1, 1, 0.09); b.prop('truckWreck', -4.6, 4.6, PI, 1, 0.09); b.prop('crate', 7, 1.4, 0.2, 1, 3.3); b.prop('crate', 6.4, -2, 0.5, 1, 3.3);
    b.add('cyl', [6.6, 7.5, -15.4], [2.6, 16, 2.6], 'brickRed'); b.add('cyl', [6.6, 15.4, -15.4], [2.9, 0.5, 2.9], 'stoneBlock');
  });
}

/** Roofless brick guildhall: tall piers, pointed windows and a collapsed east end. */
function hall(b: MapBuilder, x: number, z: number) {
  b.flatten(x, z, 18, 30, 0, 0);
  b.building({ x, z, w: 14, d: 26, wall: 'brickRed', trim: 'stoneBlock', inner: 'brickBrown', floorMat: 'tile', floors: 1, floorH: 10, windowGap: 4.1, windowW: 1.5, windowH: 5.4, sill: 2.3, roof: 'ruin', damage: 0.5, stairs: 'none', furnish: 'none', doors: [{ side: 'e', at: -4, w: 2.2 }, { side: 'e', at: 8, kind: 'breach' }, { side: 's', at: 0, w: 2 }, { side: 'n', at: 0, w: 1.6 }], seed: 80 });
  b.within(x, 0, z, 0, () => {
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) if (!(s > 0 && (i === 1 || i === 4))) { const hh = 6 + ((i * 7 + s * 3) % 5); b.block(s * 7.35, 0, -11.2 + i * 4.5, 1, hh, 0.9, 'brickDark'); b.trim(s * 7.3, hh + 0.06, -11.2 + i * 4.5, 1.2, 0.2, 1.1, 'stoneBlock', [0, 0, -s * 0.3]); }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const hh = [7.6, 4.2, 6.8, 2.4][(i + (s > 0 ? 2 : 0)) % 4]; b.add('cyl', [s * 3.4, hh / 2, -8 + i * 5.2], [0.9, hh, 0.9], 'stoneBlock'); b.block(s * 3.4, 0, -8 + i * 5.2, 1.2, 0.5, 1.2, 'stoneBlock'); }
    for (const [px, pz, y] of [[0, -4, 0.4], [2, 5, 1.7], [-3, 9, 2.4]]) b.prop('rubbleL', px, pz, y, 1.15, 0.05); for (const [px, pz, y] of [[-1, 2, 0.8], [1.4, -8, 2.2]]) b.prop('beam', px, pz, y, 1.2, 0.1);
  });
}
