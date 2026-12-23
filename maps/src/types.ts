export type MapId = 'stalingrad' | 'normandy' | 'konigsberg';
export type V3 = [number, number, number];

/** Tiling surface materials; each has a procedural texture on the client. */
export type MaterialId =
  | 'brickRed' | 'brickBrown' | 'brickDark' | 'plasterCream' | 'plasterGrey' | 'plasterOchre' | 'wallpaper' | 'interior'
  | 'stone' | 'stoneBlock' | 'concrete' | 'woodFloor' | 'woodPlank' | 'woodDark' | 'woodPaint' | 'roofTile' | 'roofSlate'
  | 'metal' | 'metalRust' | 'corrugated' | 'glass' | 'snow' | 'rubble' | 'sandbag' | 'cobble' | 'tile';

export interface Solid {
  shape: 'box' | 'prism' | 'cyl';
  pos: V3;
  size: V3;
  /** Euler angles, YXZ order. */
  rot: V3;
  mat: MaterialId;
  collide: boolean;
  render: boolean;
}

export type PropId =
  | 'tankWreck' | 'truckWreck' | 'carWreck' | 'tram' | 'railWagon' | 'locomotive' | 'fieldGun' | 'halftrack'
  | 'treeBare' | 'treeLeaf' | 'treeApple' | 'bush' | 'hedge' | 'crate' | 'barrel' | 'sandbags' | 'hedgehog' | 'lamp'
  | 'pole' | 'cart' | 'haystack' | 'well' | 'fence' | 'stoneWall' | 'wire' | 'rubbleS' | 'rubbleL' | 'bench' | 'table' | 'chair'
  | 'bed' | 'stove' | 'shelf' | 'machine' | 'radio' | 'bell' | 'pew' | 'grave' | 'beam' | 'fountain' | 'signpost';

export interface PropInstance { id: PropId; pos: V3; yaw: number; scale: number; }

export interface Terrain {
  /** Cells per side, cell size in metres and world coordinate of the first vertex. */
  n: number; cell: number; origin: number;
  heights: Float32Array;
  holes: Uint8Array;
  /** Blend weights per vertex for the second and third ground layers. */
  layerB: Float32Array;
  layerC: Float32Array;
}

export interface SpawnPoint { pos: V3; yaw: number; }
export interface Objective { id: string; label: string; pos: V3; radius: number; }
export interface Emitter { kind: 'smoke' | 'fire' | 'steam'; pos: V3; scale: number; }
export interface PointLightDef { pos: V3; color: number; intensity: number; range: number; }

export interface Atmosphere {
  sunDir: V3; sunColor: number; sunIntensity: number;
  skyTop: number; skyHorizon: number; hemiSky: number; hemiGround: number; hemiIntensity: number;
  fogColor: number; fogDensity: number; exposure: number;
  weather: 'snow' | 'none' | 'ash' | 'rain'; clouds: number;
  ambience: 'winterCity' | 'countryside' | 'dyingCity';
  ground: [GroundLayer, GroundLayer, GroundLayer];
}
export type GroundLayer = 'snow' | 'grass' | 'dirt' | 'mud' | 'cobble' | 'asphalt' | 'gravel';

export interface MapMeta {
  id: MapId;
  name: string;
  place: string;
  description: string;
  players: [min: number, max: number];
  nations: { allies: ('us' | 'uk' | 'ussr')[]; axis: ['de'] };
  attackers: 'allies' | 'axis';
}

export interface MapData extends MapMeta {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  terrain: Terrain;
  solids: Solid[];
  props: PropInstance[];
  spawns: { allies: SpawnPoint[]; axis: SpawnPoint[]; ffa: SpawnPoint[] };
  objectives: Objective[];
  emitters: Emitter[];
  lights: PointLightDef[];
  /** Places bots like to fight over. */
  hotspots: V3[];
  /** Camera path for the menu backdrop and map preview. */
  cinematic: { from: V3; to: V3; lookFrom: V3; lookTo: V3 };
  atmosphere: Atmosphere;
}
