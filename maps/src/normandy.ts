import { Rng, fbm, smoothstep } from '@cf/shared/math';
import { MapBuilder, type BuildingSpec } from './kit';
import type { MapData, MapMeta } from './types';

export const normandyMeta: MapMeta = {
  id: 'normandy', name: 'Saint-Aubry', place: 'France, Normandy, July 1944',
  description: 'A stone village around a fountain square. The church tower watches everything, the orchard hides everyone, and hedgerows break up the open fields on both flanks.',
  players: [6, 24], nations: { allies: ['us', 'uk'], axis: ['de'] }, attackers: 'allies',
};

export function buildNormandy(): MapData {
  const b = new MapBuilder(66, new Rng(1944)), t = b.terrain, PI = Math.PI;
  b.eachVertex((x, z, k) => {
    const village = smoothstep(40, 22, Math.hypot(x - 4, (z + 2) * 0.9)), edge = Math.max(Math.abs(x), Math.abs(z));
    t.heights[k] = (fbm(x * 0.035, z * 0.035, 4, 12) - 0.45) * 5.5 * (1 - village) + Math.max(0, edge - 58) * 0.4;
    t.layerB[k] = Math.max(0, fbm(x * 0.12, z * 0.12, 3, 5) - 0.6) * 2.4;
  });
  b.road([[-6, 66], [-5, 44], [-3, 28], [-4, 10], [-3, -8], [-6, -34], [-2, -66]], 5.5, 'C', 0);
  b.road([[-66, -2], [-40, 2], [-22, 8], [-4, 9], [14, 4], [38, 2], [66, 6]], 5, 'C', 0);
  b.road([[4, -12], [4, 6]], 20, 'C', 0);
  b.road([[-22, 8], [-34, 20], [-38, 40]], 4, 'B'); b.road([[-6, -34], [-24, -26], [-40, -14]], 3.6, 'B'); b.road([[38, 2], [46, -18], [40, -40]], 3.6, 'B');

  const house = (o: Partial<BuildingSpec> & Pick<BuildingSpec, 'x' | 'z' | 'w' | 'd'>) => {
    const s: BuildingSpec = { wall: 'stone', trim: 'stoneBlock', inner: 'interior', roof: 'gable', roofMat: 'roofTile', shutters: true, floors: 2, floorH: 2.95, windowGap: 2.9, windowW: 0.95, windowH: 1.3, ...o };
    b.flatten(s.x, s.z, s.w + 2, s.d + 2, s.yaw ?? 0, 0, 4); b.building(s);
  };
  // West side of the square and main street
  house({ x: -15, z: -15, w: 11, d: 9, stairs: 'nw', partition: 0.6, doors: [{ side: 'e', at: 0 }, { side: 's', at: 2.5 }, { side: 'n', at: -2 }], seed: 2 });
  house({ x: -14.5, z: -1, w: 10, d: 9, wall: 'plasterCream', roofMat: 'roofSlate', stairs: 'sw', doors: [{ side: 'e', at: 1 }, { side: 'n', at: 2 }, { side: 'w', at: 0 }], seed: 4 });
  house({ x: -14, z: 20, w: 10, d: 10, stairs: 'nw', partition: 0.5, doors: [{ side: 'e', at: 2 }, { side: 'n', at: -2 }, { side: 's', at: 2 }], seed: 6 });
  // North
  house({ x: 4, z: -24, w: 13, d: 8.5, wall: 'plasterOchre', stairs: 'ne', partition: 0.4, doors: [{ side: 's', at: -2 }, { side: 'n', at: 0 }, { side: 'w', at: 0 }], seed: 8 });
  house({ x: -16, z: -34, w: 9, d: 9, damage: 0.55, roof: 'ruin', stairs: 'nw', doors: [{ side: 'e', at: 0 }, { side: 's', at: 1, kind: 'breach' }], seed: 10 });
  house({ x: 14, z: -41, w: 11, d: 8, roofMat: 'roofSlate', stairs: 'nw', doors: [{ side: 's', at: 0 }, { side: 'w', at: 0 }, { side: 'n', at: 3 }], seed: 12 });
  // South
  house({ x: 9, z: 18, w: 13, d: 9, wall: 'plasterCream', damage: 0.5, roof: 'ruin', stairs: 'ne', partition: 0.45, doors: [{ side: 'n', at: 1 }, { side: 'w', at: 0 }, { side: 's', at: -3, kind: 'breach' }], seed: 14 });
  house({ x: 27, z: 15, w: 9, d: 11, stairs: 'se', doors: [{ side: 'n', at: 0 }, { side: 'w', at: 2 }, { side: 's', at: 0 }], seed: 16 });
  house({ x: 12, z: 37, w: 10, d: 8.5, wall: 'stone', roofMat: 'roofSlate', stairs: 'nw', doors: [{ side: 'w', at: 0 }, { side: 'n', at: 2 }, { side: 'e', at: 0 }], seed: 18 });
  house({ x: 44, z: 12, w: 9, d: 9, damage: 0.8, floors: 1, roof: 'ruin', stairs: 'none', doors: [{ side: 'n', at: 0 }, { side: 'w', at: 1, kind: 'breach' }], seed: 20 });

  church(b, 27, -13);
  farm(b, -38, 30);

  // Orchard and gun position (target A) on the western flank
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if ((i * 3 + j) % 7) b.prop('treeApple', -57 + i * 5.4 + b.rng.range(-0.7, 0.7), -44 + j * 5.6 + b.rng.range(-0.7, 0.7), b.rng.range(0, 6), b.rng.range(0.9, 1.2));
  b.flatten(-37, -15, 9, 9, 0, b.heightAt(-37, -15), 3); b.prop('fieldGun', -37, -14.6, PI);
  for (const [x, z, y] of [[-39.6, -10.8, 0], [-36.6, -10.6, 0.08], [-33.4, -12.6, 1.3], [-41.4, -13.6, 1.5]]) b.prop('sandbags', x, z, y);
  b.prop('crate', -34.4, -17.4, 0.3); b.prop('crate', -33.3, -17.2, 0.7); b.prop('crate', -40.4, -17.8, 0.1);
  b.objectives.push({ id: 'A', label: 'Field gun', pos: [-37, b.heightAt(-37, -13) + 0.05, -12.8], radius: 2.6 }, { id: 'B', label: 'Church radio', pos: [34.2, 0.15, -13], radius: 2.4 });

  // Square and streets
  b.prop('fountain', 4, -4); for (const [x, z, y] of [[-3.5, -9, 0], [12, -9.4, 0.1], [11.5, 1.5, PI]]) b.prop('bench', x, z, y);
  b.prop('cart', -7.6, 14, 0.4); b.prop('carWreck', 9, 6.4, 1.2); b.prop('halftrack', 0.6, 30, 0.25); b.prop('truckWreck', -5.6, -22, 0.15); b.prop('tankWreck', 45, -6, 2.2); b.prop('signpost', -7.4, 6.2, 0.4); b.prop('well', -22, -7.5, 0);
  for (const [x, z, y] of [[-1.2, 13.5, 0], [-6.4, -14.5, 0.1], [17, 3, 1.5], [-2.4, -30, 0], [30, 4, 1.4], [-20.5, 11.5, 1.2]]) b.prop('sandbags', x, z, y);
  for (const [x, z] of [[-1, 44], [-8.6, 34], [-7.6, -44]]) b.prop('hedgehog', x, z, x);
  for (const [x, z] of [[-9.5, 26], [-9.4, 40], [0.6, -16.5], [-9, -40], [20, 6.6], [40, 6]]) b.prop('pole', x, z, 0.1);

  // Declared before the hedgerows so gaps open where soldiers form up.
  b.spawnGroup('allies', -4, 57, 8, 3, 1.9, 0); b.spawnGroup('allies', 28, 56, 4, 2, 2, 0); b.spawnGroup('axis', -4, -57, 8, 3, 1.9, PI); b.spawnGroup('axis', 28, -56, 4, 2, 2, PI);
  b.ffa([[-4, 55], [-4, -55], [-56, 2], [56, 4], [-54, 48], [52, 46], [-52, -52], [52, -50], [4, 2], [-24, -24], [37, -33], [-24, 46], [30.5, 30], [20, -31], [-50, -8], [-24, 16]]);

  const row = (x0: number, z0: number, x1: number, z1: number, id: 'hedge' | 'stoneWall' | 'fence', gaps: number[] = []) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 2.95), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) if (!gaps.includes(i)) { const k = (i + 0.5) / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; b.prop(id, x, z, yaw + (id === 'hedge' && i % 2 ? PI : 0)); }
  };
  row(-62, -20, -44, -20, 'hedge', [3]); row(-30, -46, -30, -22, 'hedge', [2, 6]); row(20, 46, 46, 46, 'hedge', [2, 6]); row(36, 24, 60, 24, 'hedge', [1, 5]); row(48, 26, 48, 44, 'hedge', [3]); row(34, -48, 60, -40, 'hedge', [2, 6]); row(50, -36, 50, -12, 'hedge', [2, 6]); row(-30, 52, -12, 50, 'hedge', [3]); row(-62, 12, -46, 14, 'hedge', [2]);
  row(17, -27.5, 40, -27.5, 'stoneWall', [3]); row(41, -26, 41, -7, 'stoneWall', [3]); row(-24, -40, -24, -30, 'fence', [1]); row(0, 45, 18, 45, 'stoneWall', [2]); row(34, 21, 34, 34, 'fence', [2]);

  const clear = (x: number, z: number) => Math.hypot(x - 4, z + 2) < 21 || Math.abs(x + 4) < 7;
  b.scatter('treeLeaf', 24, -61, -61, 61, 61, [0.8, 1.25], clear); b.scatter('bush', 46, -61, -61, 61, 61, [0.7, 1.4], clear); b.scatter('haystack', 9, 32, 26, 60, 44, [0.85, 1.1]); b.scatter('haystack', 5, -60, -6, -46, 10, [0.85, 1.1]);
  b.scatter('rubbleS', 20, 0, 8, 26, 26, [0.7, 1.2]); b.scatter('rubbleL', 4, 1, 10, 20, 26, [0.7, 1]); b.scatter('crate', 10, -24, -40, 34, 40, [0.9, 1.05], (x) => Math.abs(x + 4) < 4); b.scatter('barrel', 9, -24, -40, 34, 40, [1, 1], (x) => Math.abs(x + 4) < 4);
  for (const [x, z, r, d] of [[17, 11, 2.6, 0.8], [38, 28, 3, 1], [-26, -10, 2.8, 0.9], [46, -30, 3.2, 1.1], [-20, 32, 2.6, 0.8], [20, -52, 2.8, 0.8], [2, 40, 2.4, 0.7]]) b.crater(x, z, r, d);

  b.emit('smoke', 45, 2, -6, 1); b.emit('smoke', 9, 4, 18, 1.4); b.emit('smoke', -16, 3.4, -34, 1.2);
  b.hotspots.push([4, 0, -4], [-4, 0, 10], [27, 0, -13], [-37, 0, -13], [-38, 0, 30], [9, 0, 18], [-14, 0, 20], [4, 0, -24], [40, 0, 2], [-4, 0, -20], [-15, 3, -15], [34, 0, 20], [-28, 0, 8], [19.6, 9, -22]);
  return b.finish(normandyMeta, {
    cinematic: { from: [-6, 2.2, 32], to: [-9, 7.5, 8], lookFrom: [2, 4, 0], lookTo: [16, 6, -14] },
    atmosphere: { sunDir: [0.55, 0.62, 0.42], sunColor: 0xfff0d0, sunIntensity: 4.3, skyTop: 0x4f7fae, skyHorizon: 0xc4d3da, hemiSky: 0xb6cde2, hemiGround: 0x8a7f5c, hemiIntensity: 2.7, fogColor: 0xb8c8d0, fogDensity: 0.0062, exposure: 0.95, weather: 'none', clouds: 0.5, ambience: 'countryside', ground: ['grass', 'dirt', 'cobble'] },
  });
}

/** Norman parish church with a saddle-roofed tower that can be climbed to the bell. */
function church(b: MapBuilder, x: number, z: number) {
  const PI = Math.PI;
  b.flatten(x, z - 3, 26, 24, 0, 0, 4);
  b.building({ x, z, w: 22, d: 10.5, wall: 'stoneBlock', trim: 'stone', inner: 'interior', floorMat: 'tile', floors: 1, floorH: 6.4, windowGap: 3.7, windowW: 1.15, windowH: 3.3, sill: 1.9, roof: 'gable', roofMat: 'roofSlate', roofH: 5.2, chimney: false, stairs: 'none', furnish: 'none', doors: [{ side: 'w', at: 0, w: 1.9 }, { side: 's', at: 5 }, { side: 'n', at: -6.5 }], seed: 40 });
  b.within(x, 0, z, 0, () => {
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { b.block(-9.2 + i * 4.6, 0, s * 5.55, 0.6, 5.4, 0.7, 'stoneBlock'); b.trim(-9.2 + i * 4.6, 5.5, s * 5.5, 0.66, 0.3, 0.86, 'stone', [s * 0.45, 0, 0]); }
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) if (!(i === 3 && s === 1)) b.prop('pew', -6.6 + i * 2.3, s * 2.5, -PI / 2, 1, 0.1);
    b.block(8.6, 0.09, 0, 3.6, 0.22, 7, 'stoneBlock'); b.block(9, 0.3, 0, 0.9, 1, 2.2, 'stoneBlock'); b.trim(10.72, 3.7, 0, 0.12, 2.2, 0.2, 'woodDark'); b.trim(10.72, 4.1, 0, 0.12, 0.2, 1.2, 'woodDark');
    b.prop('radio', 7.2, 1.9, -PI / 2, 1, 0.3); for (let i = 0; i < 4; i++) b.trim(-8 + i * 5, 6.5, 0, 0.24, 0.28, 10, 'woodDark');
    b.light(7.5, 2.6, -1.6, 0xffb060, 14, 11); b.light(-5, 3, 0, 0xffc080, 8, 10);
    for (let i = 0; i < 9; i++) b.prop('grave', -7.6 + (i % 5) * 3.5, -10.4 - Math.floor(i / 5) * 2.7, 0.08 * (i % 3), 1);
  });
  b.building({ x: x - 7.6, z: z - 8.75, w: 6.7, d: 6.7, wall: 'stoneBlock', trim: 'stone', inner: 'interior', floorMat: 'woodFloor', floors: 4, floorH: 3.5, windowGap: 9, windowW: 1.5, windowH: 1.8, sill: 1, roof: 'gable', roofMat: 'roofSlate', roofH: 3.4, chimney: false, stairs: 'nw', furnish: 'none', doors: [{ side: 'e', at: 0 }, { side: 'n', at: 0 }], seed: 41 });
  b.prop('bell', x - 6.4, z - 8.75, 0, 1, 12.4);
}

/** Walled farmyard: house, open barn and a line of outbuildings. */
function farm(b: MapBuilder, x: number, z: number) {
  const PI = Math.PI, y = 0;
  b.flatten(x, z, 32, 30, 0, y, 6);
  b.building({ x: x - 9, z: z - 4, w: 8.5, d: 13, wall: 'stone', trim: 'stoneBlock', floors: 2, floorH: 2.9, roof: 'gable', roofMat: 'roofTile', roofH: 3.6, shutters: true, stairs: 'nw', partition: 0.6, doors: [{ side: 'e', at: 2 }, { side: 's', at: 0 }, { side: 'w', at: -2 }], seed: 50 });
  b.building({ x: x + 6, z: z + 9.5, w: 15, d: 9, wall: 'woodPlank', trim: 'woodDark', inner: 'woodPlank', floorMat: 'woodPlank', floors: 1, floorH: 4, windowGap: 0, roof: 'gable', roofMat: 'roofTile', roofH: 3.8, chimney: false, stairs: 'none', furnish: 'barn', doors: [{ side: 'n', at: 0, w: 3.2, kind: 'breach' }, { side: 's', at: -3 }, { side: 'e', at: 0 }], seed: 52 });
  b.building({ x: x + 10.5, z: z - 8, w: 6, d: 7, wall: 'stone', trim: 'woodDark', floors: 1, floorH: 2.8, windowGap: 3, roof: 'gable', roofMat: 'roofSlate', roofH: 2, chimney: false, stairs: 'none', furnish: 'none', doors: [{ side: 'w', at: 0 }, { side: 'e', at: 1 }], seed: 54 });
  for (let i = 0; i < 6; i++) if (i !== 2) b.prop('stoneWall', x - 3 + i * 3, z - 13.4, 0); for (let i = 0; i < 7; i++) if (i !== 3) b.prop('stoneWall', x + 15.4, z - 11.5 + i * 3, PI / 2); for (let i = 0; i < 4; i++) if (i !== 1) b.prop('fence', x - 13 + i * 3, z + 8.5, 0);
  b.prop('cart', x + 1, z - 2, 0.7); b.prop('haystack', x - 2, z + 4.4, 0); b.prop('barrel', x - 4, z - 9.6, 0); b.prop('barrel', x - 3.3, z - 9.9, 0); b.prop('crate', x + 7, z + 2, 0.4); b.prop('well', x + 3.6, z - 7.6, 0);
}
