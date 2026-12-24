/**
 * How hands hold things, in weapon space (barrel along -Z, up +Y), relative to a weapon's grip
 * socket. The hand sculptor and the third-person arm IK both read this, so they always agree.
 */
export type V3 = readonly [number, number, number];
export type GripId = 'rifleR' | 'pistolR' | 'foreL' | 'pistolL' | 'magL' | 'knifeR' | 'nadeR';

export interface Grip {
  right: boolean;
  /** Direction from the little finger towards the index finger, along what is being held. */
  axis: V3;
  /** Cross-section frame: angle 0 points along u, 90 degrees along v. Radii of the held object. */
  u: V3; v: V3; ru: number; rv: number;
  /** Knuckle angle, and which way the fingers wrap (-1 clockwise, 1 anticlockwise). */
  start: number; wrap: 1 | -1;
  /** Wrist joint and the direction the forearm runs from it. */
  wrist: V3; forearm: V3;
  /** Thumb joints; the index finger when it rests on a trigger instead of wrapping. */
  thumb: readonly [V3, V3, V3, V3];
  index?: readonly [V3, V3, V3, V3];
}
const n = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export const GRIPS: Record<GripId, Grip> = {
  // Straight-wristed stock: palm on the right, fingers under, thumb over the top.
  rifleR: { right: true, axis: n([0, 0.26, -0.96]), u: [1, 0, 0], v: n([0, 0.96, 0.26]), ru: 0.0195, rv: 0.0235, start: 38, wrap: -1, wrist: [0.047, 0.006, 0.083], forearm: n([0.34, -0.42, 0.84]), thumb: [[0.036, 0.024, 0.062], [0.018, 0.043, 0.03], [-0.013, 0.036, 0.008], [-0.03, 0.017, -0.006]], index: [[0.036, 0.016, -0.018], [0.0315, 0.004, -0.056], [0.0165, 0.0035, -0.071], [0.0005, 0.0045, -0.0725]] },
  // Pistol grip: web of the hand high on the backstrap.
  pistolR: { right: true, axis: n([0, 0.93, -0.36]), u: [1, 0, 0], v: n([0, 0.36, 0.93]), ru: 0.0165, rv: 0.0235, start: 28, wrap: -1, wrist: [0.022, 0.003, 0.093], forearm: n([0.24, -0.26, 0.93]), thumb: [[0.008, 0.026, 0.066], [-0.011, 0.045, 0.034], [-0.0275, 0.043, 0.004], [-0.0265, 0.042, -0.024]], index: [[0.033, 0.036, 0.004], [0.027, 0.035, -0.037], [0.0155, 0.031, -0.054], [0.0015, 0.0305, -0.0545]] },
  // Support hand under a fore-end: palm up, fingertips on the far side.
  foreL: { right: false, axis: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0], ru: 0.0215, rv: 0.0205, start: -58, wrap: 1, wrist: [-0.045, -0.047, 0.058], forearm: n([-0.38, -0.56, 0.74]), thumb: [[-0.05, -0.024, 0.036], [-0.042, -0.01, 0.0], [-0.0355, 0.011, -0.021], [-0.0305, 0.026, -0.038]] },
  // Support hand wrapped over the firing hand.
  pistolL: { right: false, axis: n([0, 0.93, -0.36]), u: [1, 0, 0], v: n([0, 0.36, 0.93]), ru: 0.033, rv: 0.04, start: 208, wrap: 1, wrist: [-0.058, -0.02, 0.075], forearm: n([-0.42, -0.32, 0.85]), thumb: [[-0.054, 0.004, 0.05], [-0.043, 0.026, 0.018], [-0.036, 0.0275, -0.014], [-0.0325, 0.0275, -0.04]] },
  // Pulling or seating a magazine.
  magL: { right: false, axis: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], ru: 0.0155, rv: 0.026, start: 214, wrap: 1, wrist: [-0.057, -0.026, 0.068], forearm: n([-0.44, -0.5, 0.75]), thumb: [[-0.046, 0.0, 0.05], [-0.03, 0.022, 0.036], [0.0, 0.031, 0.0375], [0.022, 0.031, 0.028]] },
  knifeR: { right: true, axis: n([0, 0.1, -0.99]), u: [1, 0, 0], v: n([0, 0.99, 0.1]), ru: 0.0135, rv: 0.0145, start: 40, wrap: -1, wrist: [0.038, -0.004, 0.086], forearm: n([0.3, -0.36, 0.88]), thumb: [[0.03, 0.018, 0.058], [0.014, 0.031, 0.018], [0.001, 0.0255, -0.018], [-0.002, 0.024, -0.044]] },
  nadeR: { right: true, axis: n([0, 0.95, -0.3]), u: [1, 0, 0], v: n([0, 0.3, 0.95]), ru: 0.0285, rv: 0.0285, start: 30, wrap: -1, wrist: [0.028, -0.014, 0.1], forearm: n([0.26, -0.5, 0.83]), thumb: [[0.012, 0.014, 0.076], [-0.014, 0.034, 0.05], [-0.036, 0.034, 0.018], [-0.039, 0.033, -0.01]] },
};
/** Which pose each weapon uses; anything not listed is held by a straight stock and fore-end. */
const PISTOL_GRIP = ['m1a1', 'sten', 'mp40', 'm1918', 'bren', 'mg42'], SIDEARM = ['m1911', 'webley', 'tt33', 'p38'], NADES = ['mk2', 'mills', 'f1', 'stick'];
export function gripsFor(model: string): { right: GripId; left: GripId | null } {
  if (SIDEARM.includes(model)) return { right: 'pistolR', left: 'pistolL' };
  if (NADES.includes(model)) return { right: 'nadeR', left: null };
  if (model === 'knife') return { right: 'knifeR', left: null };
  return { right: PISTOL_GRIP.includes(model) ? 'pistolR' : 'rifleR', left: 'foreL' };
}

/** Axes of a hand bone (elbow along +Y) in weapon space, as matrix columns. */
export function gripAxes(g: Grip): [V3, V3, V3] { const y = g.forearm, z = n([0, -y[2], y[1]]), x: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]]; return [x, y, z]; }
export const SLEEVE_COLOR = { us: 0x7f7752, uk: 0x75633e, ussr: 0x847651, de: 0x5c5e54 } as const;
