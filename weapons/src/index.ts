/** Weapon balance data. Shared verbatim by the authoritative server and the predicting client. */
export type WeaponCategory = 'bolt' | 'semi' | 'smg' | 'lmg' | 'sniper' | 'pistol' | 'grenade' | 'melee';
export type Nation = 'us' | 'uk' | 'ussr' | 'de';

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  /** GLB node used for first- and third-person models. */
  model: string;
  damage: number;
  headMult: number;
  limbMult: number;
  /** Distance at which falloff starts and ends, and damage multiplier at the end. */
  falloff: [start: number, end: number, mult: number];
  range: number;
  magazine: number;
  reserve: number;
  auto: boolean;
  /** Seconds between shots; for bolt actions this includes working the bolt. */
  interval: number;
  reload: number;
  reloadEmpty: number;
  draw: number;
  /** Cone half-angle in radians. */
  hipSpread: number;
  adsSpread: number;
  bloom: number;
  recoilPitch: number;
  recoilYaw: number;
  adsTime: number;
  adsFov: number;
  scoped: boolean;
  moveScale: number;
  sound: SoundProfile;
}

/** Parameters for the synthesised report; see audio/src. */
export interface SoundProfile { pitch: number; body: number; crack: number; tail: number; clack: number; }

const deg = Math.PI / 180;
const base: Omit<WeaponDef, 'id' | 'name' | 'category' | 'model'> = {
  damage: 50, headMult: 2.4, limbMult: 0.75, falloff: [40, 120, 0.7], range: 220,
  magazine: 8, reserve: 48, auto: false, interval: 0.2, reload: 2.4, reloadEmpty: 2.8, draw: 0.6,
  hipSpread: 2.4 * deg, adsSpread: 0.12 * deg, bloom: 0.5 * deg, recoilPitch: 1.6 * deg, recoilYaw: 0.4 * deg,
  adsTime: 0.22, adsFov: 0.72, scoped: false, moveScale: 1,
  sound: { pitch: 1, body: 1, crack: 1, tail: 1, clack: 0.4 },
};

type Over = Partial<Omit<WeaponDef, 'id' | 'name' | 'model'>>;
const make = (id: string, name: string, category: WeaponCategory, over: Over, model = id): WeaponDef =>
  ({ ...base, ...over, id, name, category, model });

const BOLT: Over = {
  damage: 82, magazine: 5, reserve: 45, interval: 1.25, reload: 2.9, reloadEmpty: 3.3, hipSpread: 3 * deg,
  adsSpread: 0.05 * deg, recoilPitch: 3.1 * deg, recoilYaw: 0.7 * deg, falloff: [80, 200, 0.85], range: 300,
  sound: { pitch: 0.92, body: 1.15, crack: 1.2, tail: 1.3, clack: 0.5 },
};
const SNIPER: Over = {
  ...BOLT, damage: 95, reserve: 35, interval: 1.45, reload: 3.4, reloadEmpty: 3.7, hipSpread: 4.5 * deg,
  adsSpread: 0.01 * deg, adsTime: 0.32, adsFov: 0.24, scoped: true, moveScale: 0.95, range: 400,
};
const SEMI: Over = {
  damage: 48, interval: 0.17, recoilPitch: 1.75 * deg, recoilYaw: 0.5 * deg, hipSpread: 2.7 * deg, adsSpread: 0.1 * deg,
  sound: { pitch: 1, body: 1.05, crack: 1.1, tail: 1.1, clack: 0.5 },
};
const SMG: Over = {
  damage: 27, headMult: 2, magazine: 30, reserve: 150, auto: true, interval: 0.09, reload: 2.2, reloadEmpty: 2.6,
  draw: 0.5, hipSpread: 2 * deg, adsSpread: 0.55 * deg, bloom: 0.32 * deg, recoilPitch: 0.62 * deg, recoilYaw: 0.34 * deg,
  adsTime: 0.17, adsFov: 0.8, falloff: [16, 55, 0.5], range: 130,
  sound: { pitch: 1.35, body: 0.75, crack: 0.75, tail: 0.6, clack: 0.7 },
};
const LMG: Over = {
  damage: 36, headMult: 2, magazine: 30, reserve: 150, auto: true, interval: 0.12, reload: 3.8, reloadEmpty: 4.3,
  draw: 0.9, hipSpread: 3.4 * deg, adsSpread: 0.22 * deg, bloom: 0.3 * deg, recoilPitch: 0.85 * deg, recoilYaw: 0.42 * deg,
  adsTime: 0.34, adsFov: 0.75, moveScale: 0.87, falloff: [50, 140, 0.7], range: 260,
  sound: { pitch: 0.95, body: 1.1, crack: 1, tail: 0.9, clack: 0.8 },
};
const PISTOL: Over = {
  damage: 34, headMult: 2.2, magazine: 8, reserve: 40, interval: 0.14, reload: 1.6, reloadEmpty: 1.9, draw: 0.35,
  hipSpread: 1.7 * deg, adsSpread: 0.35 * deg, bloom: 0.6 * deg, recoilPitch: 1.7 * deg, recoilYaw: 0.5 * deg,
  adsTime: 0.13, adsFov: 0.86, falloff: [14, 50, 0.5], range: 90, moveScale: 1.04,
  sound: { pitch: 1.5, body: 0.6, crack: 0.8, tail: 0.55, clack: 0.4 },
};
const FRAG: Over = { damage: 160, magazine: 1, reserve: 1, interval: 1, draw: 0.4, recoilPitch: 0, recoilYaw: 0 };

const list: WeaponDef[] = [
  make('m1903', 'M1903 Rifle', 'bolt', { ...BOLT, interval: 1.2 }),
  make('no4', 'No. 4 Rifle', 'bolt', { ...BOLT, magazine: 10, reserve: 40, interval: 1.05, damage: 76, reload: 3.4, reloadEmpty: 3.9 }),
  make('m9130', 'M91/30 Rifle', 'bolt', { ...BOLT, damage: 85, interval: 1.35 }),
  make('k98', 'Kar 98k', 'bolt', { ...BOLT, damage: 84, interval: 1.28 }),

  make('m1', 'M1 Rifle', 'semi', { ...SEMI, magazine: 8, reserve: 64, reload: 2.1, reloadEmpty: 1.9 }),
  make('svt40', 'SVT-40', 'semi', { ...SEMI, magazine: 10, reserve: 50, damage: 46, interval: 0.16, recoilPitch: 2 * deg }),
  make('g43', 'Gewehr 43', 'semi', { ...SEMI, magazine: 10, reserve: 50, damage: 47, interval: 0.18 }),

  make('m1a1', 'M1A1 SMG', 'smg', { ...SMG, damage: 30, interval: 0.088, recoilPitch: 0.75 * deg }),
  make('sten', 'Sten Mk II', 'smg', { ...SMG, magazine: 32, reserve: 128, damage: 26, interval: 0.11, recoilPitch: 0.45 * deg, moveScale: 1.03 }),
  make('ppsh', 'PPSh-41', 'smg', { ...SMG, magazine: 71, reserve: 142, damage: 23, interval: 0.066, reload: 3, reloadEmpty: 3.5, bloom: 0.36 * deg }),
  make('mp40', 'MP 40', 'smg', { ...SMG, magazine: 32, reserve: 160, damage: 27, interval: 0.118, recoilPitch: 0.42 * deg, recoilYaw: 0.2 * deg }),

  make('m1918', 'M1918 BAR', 'lmg', { ...LMG, magazine: 20, reserve: 160, damage: 42, reload: 2.8, reloadEmpty: 3.2, moveScale: 0.9 }),
  make('bren', 'Bren Mk I', 'lmg', { ...LMG, damage: 40, interval: 0.122, adsSpread: 0.14 * deg }),
  make('dp27', 'DP-27', 'lmg', { ...LMG, magazine: 47, reserve: 141, damage: 37, interval: 0.11, reload: 4.2, reloadEmpty: 4.7 }),
  make('mg42', 'MG 42', 'lmg', { ...LMG, magazine: 50, reserve: 150, damage: 29, interval: 0.056, reload: 4.8, reloadEmpty: 5.4, bloom: 0.42 * deg, recoilPitch: 0.7 * deg, moveScale: 0.82, sound: { pitch: 1.12, body: 1, crack: 1.05, tail: 0.8, clack: 0.9 } }),

  make('m1903s', 'M1903 Scoped', 'sniper', { ...SNIPER }),
  make('no4t', 'No. 4 Scoped', 'sniper', { ...SNIPER, magazine: 10, reserve: 30, damage: 90, interval: 1.3 }),
  make('m9130pu', 'M91/30 PU', 'sniper', { ...SNIPER, damage: 98, interval: 1.55 }),
  make('k98s', 'Kar 98k Scoped', 'sniper', { ...SNIPER, damage: 97, interval: 1.5 }),

  make('m1911', 'M1911', 'pistol', { ...PISTOL, magazine: 7, reserve: 35, damage: 40, recoilPitch: 2 * deg }),
  make('webley', 'Webley Mk VI', 'pistol', { ...PISTOL, magazine: 6, reserve: 30, damage: 48, interval: 0.28, reload: 2.5, reloadEmpty: 2.5, recoilPitch: 2.5 * deg }),
  make('tt33', 'TT-33', 'pistol', { ...PISTOL, damage: 35 }),
  make('p38', 'P38', 'pistol', { ...PISTOL, damage: 34, interval: 0.13 }),

  make('mk2', 'Mk II Grenade', 'grenade', FRAG),
  make('mills', 'Mills Bomb', 'grenade', FRAG),
  make('f1', 'F1 Grenade', 'grenade', FRAG),
  make('stick', 'Stick Grenade', 'grenade', FRAG),

  make('knife', 'Trench Knife', 'melee', {
    damage: 70, headMult: 1.5, limbMult: 1, magazine: 1, reserve: 0, interval: 0.6, range: 2.1, draw: 0.3,
    recoilPitch: 0, recoilYaw: 0, moveScale: 1.08, falloff: [2, 3, 1],
  }),
];

export const WEAPONS: Readonly<Record<string, WeaponDef>> = Object.fromEntries(list.map((w) => [w.id, w]));
export const WEAPON_IDS: readonly string[] = list.map((w) => w.id);
/** Compact ids for the wire format. */
export const weaponIndex = (id: string) => WEAPON_IDS.indexOf(id);

export const GRENADE = { fuse: 3.6, radius: 7.5, inner: 2, damage: 160, speed: 16, count: 2, bounce: 0.38 } as const;

export function damageAt(w: WeaponDef, dist: number): number {
  const [a, b, m] = w.falloff;
  const t = Math.min(Math.max((dist - a) / (b - a), 0), 1);
  return w.damage * (1 + (m - 1) * t);
}
