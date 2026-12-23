import type { MaterialId, PropId, PropInstance, Solid, V3 } from './types';

/** Collision primitive in prop space: centre, size, material and optional yaw. */
type Col = [cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: MaterialId, yaw?: number];

/** Prop collision volumes. The matching visual meshes live in tools/models/props.ts. */
const COLLIDERS: Record<PropId, Col[]> = {
  tankWreck: [[0, 0.85, 0, 2.9, 1.5, 5.6, 'metalRust'], [0, 1.95, -0.2, 1.9, 0.8, 2.3, 'metalRust']],
  halftrack: [[0, 0.95, 0.6, 2.1, 1.5, 3.8, 'metalRust'], [0, 0.85, -2.1, 1.7, 1.1, 1.8, 'metalRust']],
  truckWreck: [[0, 1.25, 1.2, 2.2, 1.7, 3.6, 'metalRust'], [0, 1.05, -1.9, 2, 1.7, 2.4, 'metalRust']],
  carWreck: [[0, 0.7, 0, 1.6, 1, 3.8, 'metalRust'], [0, 1.25, 0.3, 1.4, 0.6, 1.8, 'metalRust']],
  tram: [[0, 1.75, 0, 2.3, 3, 9, 'metal']],
  railWagon: [[0, 2.1, 0, 2.7, 3, 7.6, 'woodPlank']],
  locomotive: [[0, 1.9, -0.6, 2.4, 3, 8, 'metalRust'], [0, 2.3, 3.6, 2.7, 3.8, 2.2, 'metalRust']],
  fieldGun: [[0, 0.95, 0, 1.9, 1.4, 0.35, 'metal'], [0, 0.6, 1.4, 0.7, 0.8, 2.4, 'metal']],
  treeBare: [[0, 2.2, 0, 0.42, 4.4, 0.42, 'woodDark']],
  treeLeaf: [[0, 2.2, 0, 0.5, 4.4, 0.5, 'woodDark']],
  treeApple: [[0, 1.1, 0, 0.34, 2.2, 0.34, 'woodDark']],
  bush: [], hedge: [[0, 0.85, 0, 3, 1.7, 0.9, 'woodDark']],
  crate: [[0, 0.45, 0, 0.9, 0.9, 0.9, 'woodPlank']],
  barrel: [[0, 0.45, 0, 0.6, 0.9, 0.6, 'metalRust']],
  sandbags: [[0, 0.5, 0, 2.6, 1, 0.75, 'sandbag']],
  hedgehog: [[0, 0.5, 0, 1, 1, 1, 'metalRust']],
  lamp: [[0, 2.4, 0, 0.22, 4.8, 0.22, 'metal']],
  pole: [[0, 3.4, 0, 0.26, 6.8, 0.26, 'woodDark']],
  cart: [[0, 0.85, 0, 1.5, 0.9, 2.6, 'woodPlank']],
  haystack: [[0, 0.95, 0, 2.3, 1.9, 2.3, 'sandbag']],
  well: [[0, 0.5, 0, 1.6, 1, 1.6, 'stone']],
  fence: [[0, 0.6, 0, 3, 1.1, 0.12, 'woodPlank']],
  stoneWall: [[0, 0.55, 0, 3.04, 1.1, 0.45, 'stone']],
  wire: [[0, 0.4, 0, 3, 0.7, 0.5, 'metal']],
  rubbleS: [[0, 0.16, 0, 1, 0.4, 0.9, 'rubble']],
  rubbleL: [[0, 0.4, 0, 2.6, 0.9, 2.2, 'rubble', 0.4]],
  bench: [[0, 0.25, 0, 1.7, 0.5, 0.5, 'woodPlank']],
  table: [[0, 0.4, 0, 1.6, 0.8, 0.9, 'woodPlank']],
  chair: [], bed: [[0, 0.3, 0, 1, 0.6, 2, 'woodPlank']],
  stove: [[0, 0.5, 0, 0.7, 1, 0.6, 'metal']],
  shelf: [[0, 0.95, 0, 1.4, 1.9, 0.42, 'woodPlank']],
  machine: [[0, 0.75, 0, 1.3, 1.5, 2.3, 'metal']],
  radio: [[0, 0.65, 0, 1.3, 1.3, 0.7, 'metal']],
  bell: [], pew: [[0, 0.45, 0, 2.6, 0.9, 0.5, 'woodDark']],
  grave: [[0, 0.45, 0, 0.6, 0.9, 0.16, 'stone']],
  beam: [[0, 0.14, 0, 0.26, 0.28, 3.6, 'woodDark']],
  fountain: [[0, 0.4, 0, 4, 0.8, 4, 'stone'], [0, 1.3, 0, 0.8, 2.6, 0.8, 'stone']],
  signpost: [[0, 1.2, 0, 0.14, 2.4, 0.14, 'woodDark']],
};

export const PROP_IDS = Object.keys(COLLIDERS) as PropId[];

export function propColliders(p: PropInstance): Solid[] {
  const s = p.scale, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  return COLLIDERS[p.id].map(([cx, cy, cz, sx, sy, sz, mat, yaw = 0]) => {
    const x = cx * s, z = cz * s;
    const pos: V3 = [p.pos[0] + x * cos + z * sin, p.pos[1] + cy * s, p.pos[2] - x * sin + z * cos];
    return { shape: 'box', pos, size: [sx * s, sy * s, sz * s], rot: [0, p.yaw + yaw, 0], mat, collide: true, render: false };
  });
}
