import { WEAPONS, type Nation } from '@cf/weapons';
export * from './grips';

export type Team = 'allies' | 'axis';
export type TeamChoice = Team | 'auto' | 'spectator';
export type ClassId = 'rifleman' | 'assault' | 'sniper' | 'support';
export type { Nation };

export interface NationDef {
  id: Nation;
  team: Team;
  label: string;
  soldier: string;
  blurb: string;
  pistol: string;
  grenade: string;
  primaries: Record<ClassId, string[]>;
}

/** Historically inspired forces. Uniform models carry no political insignia. */
export const NATIONS: Record<Nation, NationDef> = {
  us: {
    id: 'us', team: 'allies', label: 'United States', soldier: 'American soldier',
    blurb: 'Olive field jacket, canvas leggings and web gear.',
    pistol: 'm1911', grenade: 'mk2',
    primaries: { rifleman: ['m1', 'm1903'], assault: ['m1a1'], sniper: ['m1903s'], support: ['m1918'] },
  },
  uk: {
    id: 'uk', team: 'allies', label: 'Great Britain', soldier: 'British soldier',
    blurb: 'Khaki serge battledress and a shallow-brimmed helmet.',
    pistol: 'webley', grenade: 'mills',
    primaries: { rifleman: ['no4'], assault: ['sten'], sniper: ['no4t'], support: ['bren'] },
  },
  ussr: {
    id: 'ussr', team: 'allies', label: 'Soviet Union', soldier: 'Soviet soldier',
    blurb: 'Quilted winter jacket, canvas rucksack and tall boots.',
    pistol: 'tt33', grenade: 'f1',
    primaries: { rifleman: ['m9130', 'svt40'], assault: ['ppsh'], sniper: ['m9130pu'], support: ['dp27'] },
  },
  de: {
    id: 'de', team: 'axis', label: 'Germany', soldier: 'German soldier',
    blurb: 'Field-grey wool tunic, leather belt kit and a flared helmet.',
    pistol: 'p38', grenade: 'stick',
    primaries: { rifleman: ['k98', 'g43'], assault: ['mp40'], sniper: ['k98s'], support: ['mg42'] },
  },
};
export const NATION_IDS: readonly Nation[] = ['us', 'uk', 'ussr', 'de'];

export interface ClassDef { id: ClassId; label: string; blurb: string; }
export const CLASSES: Record<ClassId, ClassDef> = {
  rifleman: { id: 'rifleman', label: 'Rifleman', blurb: 'Accurate at every range. The backbone of the squad.' },
  assault: { id: 'assault', label: 'Assault', blurb: 'Submachine gun. Clears rooms and stairwells.' },
  sniper: { id: 'sniper', label: 'Sniper', blurb: 'Scoped rifle. Holds long streets and rooftops.' },
  support: { id: 'support', label: 'Support', blurb: 'Light machine gun. Slow to move, hard to push past.' },
};
export const CLASS_IDS: readonly ClassId[] = ['rifleman', 'assault', 'sniper', 'support'];

export const teamLabel = (t: Team) => (t === 'allies' ? 'Allied Forces' : 'Axis Forces');

/** Returns a weapon the nation/class pair may legally carry, correcting anything invalid. */
export function legalPrimary(nation: Nation, cls: ClassId, wanted?: string): string {
  const options = NATIONS[nation].primaries[cls];
  if (wanted && options.includes(wanted)) return wanted;
  // Another army: keep the same kind of weapon where it has one.
  const kind = wanted ? WEAPONS[wanted]?.category : undefined;
  return options.find((id) => WEAPONS[id].category === kind) ?? options[0];
}
