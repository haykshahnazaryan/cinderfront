import { Model, ball, box, cyl, slab, torus, tube, type P2, type P3 } from './kit';

/** Metres; barrel along -Z, origin at the trigger. Parts named bolt/mag animate at runtime. */
const STEEL = 0x4a4d52, DARK = 0x2f3135, WALNUT = 0x7a4a2a, BIRCH = 0x8f5c33, BLACK = 0x26262a, BRASS = 0xb08a45;

function sights(m: Model, front: number, rear: number, y: number, h: number, hood = false) {
  const b = m.part();
  b.add(box(0.004, h, 0.006), 'steel', DARK, { at: [0, y + h / 2, front] });
  b.add(box(0.014, 0.007, 0.022), 'steel', DARK, { at: [0, y + 0.002, front] });
  if (hood) b.add(torus(0.012, 0.0016, Math.PI * 2, 10), 'steel', DARK, { at: [0, y + h * 0.8, front] });
  for (const s of [-1, 1]) b.add(box(0.006, h * 0.9, 0.008), 'steel', DARK, { at: [s * 0.007, y + h * 0.45, rear] });
  b.add(box(0.02, h * 0.45, 0.02), 'steel', DARK, { at: [0, y + h * 0.2, rear] });
  m.sockets['sight'] = [0, y + h * 0.95, rear];
}
function guard(m: Model, z = -0.012, y = -0.035, r = 0.026) {
  const b = m.part();
  b.add(torus(r, 0.0028, Math.PI, 10), 'steel', DARK, { at: [0, y, z], rot: [0, Math.PI / 2, Math.PI], scale: [1.35, 1, 1] });
  b.add(box(0.005, 0.022, 0.006), 'steel', STEEL, { at: [0, y + 0.004, z], rot: [0.25, 0, 0] });
}
function scope(m: Model, y: number, z: number, len = 0.26, r = 0.0135) {
  const b = m.part();
  b.add(tube(r, r, z + len * 0.35, z - len * 0.3), 'steel', BLACK, { at: [0, y, 0] });
  b.add(tube(r, r * 1.45, z - len * 0.3, z - len * 0.5), 'steel', BLACK, { at: [0, y, 0] });
  b.add(tube(r * 1.35, r, z + len * 0.5, z + len * 0.35), 'steel', BLACK, { at: [0, y, 0] });
  b.add(cyl(0.008, 0.008, 0.02, 10), 'steel', DARK, { at: [0, y + r + 0.006, z] });
  b.add(cyl(0.008, 0.008, 0.018, 10), 'steel', DARK, { at: [r + 0.006, y, z], rot: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) { b.add(box(0.012, y - 0.03, 0.02), 'steel', DARK, { at: [-0.012, (y + 0.03) / 2, z + s * len * 0.22] }); b.add(torus(r + 0.002, 0.0035, Math.PI * 2, 12), 'steel', DARK, { at: [0, y, z + s * len * 0.22] }); }
  m.sockets['sight'] = [0, y, z + len * 0.5];
}
interface RifleSpec { wood: number; fore: number; muzzle: number; butt: number; drop: number; bands: number[]; bolt?: 'bent' | 'straight'; nose?: boolean; guardTo?: number; mag?: [w: number, h: number, l: number, z: number, tilt: number]; barrel?: number; receiver?: number; }

/** Full-stocked rifle; every silhouette number differs per weapon. */
function rifle(name: string, s: RifleSpec): Model {
  const m = new Model(name), b = m.part(), R = s.receiver ?? 0.2, br = s.barrel ?? 0.0085;
  const stock: P2[] = [
    [s.butt, 0.0 - s.drop], [s.butt + 0.006, -0.125 - s.drop], [0.13, -0.072], [0.055, -0.062], [0.02, -0.04], [-0.05, -0.032], [-0.2, -0.03], [s.fore + 0.02, -0.018], [s.fore, -0.004],
    [s.fore, 0.012], [-0.2, 0.014], [0.05, 0.014], [0.085, -0.004], [0.14, -0.006]];
  b.add(slab(stock, 0.043, 0.011, 3), 'stock', s.wood);
  b.add(slab([[s.butt + 0.007, 0.001 - s.drop], [s.butt + 0.013, -0.126 - s.drop], [s.butt + 0.001, -0.126 - s.drop], [s.butt - 0.004, 0.001 - s.drop]], 0.041, 0.003), 'steel', DARK);
  if (s.guardTo) b.add(tube(0.0185, 0.0155, -R + 0.04, s.guardTo, 12), 'stock', s.wood, { at: [0, 0.018, 0], scale: [1, 0.95, 1] });
  b.add(tube(0.0165, 0.0155, 0.07, -R, 14), 'steel', STEEL, { at: [0, 0.021, 0] });
  b.add(box(0.034, 0.018, R + 0.05, 0.004), 'steel', STEEL, { at: [0, 0.012, -R / 2 + 0.03] });
  b.add(tube(br * 1.35, br, -R, s.muzzle, 12), 'steel', STEEL, { at: [0, 0.021, 0] });
  b.add(tube(br * 0.55, br * 0.55, s.muzzle + 0.001, s.muzzle - 0.0015, 8), 'plain', 0x050505, { at: [0, 0.021, 0] });
  for (const z of s.bands) b.add(box(0.046, 0.05, 0.014, 0.01), 'steel', DARK, { at: [0, 0.006, z] });
  if (s.nose) b.add(tube(0.02, 0.013, s.fore + 0.004, s.fore - 0.03, 10), 'steel', DARK, { at: [0, 0.012, 0] });
  if (s.mag) { const [w, h, l, z, t] = s.mag; m.part('mag').add(box(w, h, l, 0.003), 'steel', DARK, { at: [0, -0.03 - h / 2, z], rot: [t, 0, 0] }); }
  if (s.bolt) {
    const bolt = m.part('bolt');
    bolt.add(tube(0.0085, 0.0085, 0.085, -0.03, 10), 'steel', 0x8a8d92, { at: [0, 0.026, 0] });
    bolt.add(tube(0.0115, 0.009, 0.108, 0.08, 10), 'steel', DARK, { at: [0, 0.026, 0] });
    const bent = s.bolt === 'bent';
    bolt.add(cyl(0.0042, 0.0042, 0.045, 8), 'steel', 0x8a8d92, { at: [bent ? 0.024 : 0.03, bent ? 0.012 : 0.026, 0.052], rot: [0, 0, bent ? 0.9 : Math.PI / 2] });
    bolt.add(ball(0.0085, 8, 6), 'steel', 0x8a8d92, { at: [bent ? 0.043 : 0.054, bent ? -0.003 : 0.026, 0.052] });
  }
  guard(m);
  m.sockets['muzzle'] = [0, 0.021, s.muzzle]; m.sockets['eject'] = [0.02, 0.03, -0.06];
  m.sockets['gripR'] = [0, -0.036, 0.055]; m.sockets['gripL'] = [0, -0.022, Math.max(s.fore * 0.62, -0.42)];
  return m;
}

function pistol(name: string, s: { len: number; slide: [h: number, w: number]; grip: number; rake: number; color: number; gripColor: number; open?: boolean }): Model {
  const m = new Model(name), b = m.part(), [h, w] = s.slide, k = s.rake;
  b.add(slab([[0.03, 0.006], [0.03 + k * 0.11, -s.grip], [-0.012 + k * 0.11, -s.grip - 0.004], [-0.016, -0.014], [-0.075, -0.012], [-0.08, 0.006]], w * 0.92, 0.004), 'steel', s.color);
  b.add(slab([[0.026, -0.014], [0.024 + k * 0.1, -s.grip + 0.006], [-0.006 + k * 0.1, -s.grip + 0.004], [-0.01, -0.016]], w * 1.18, 0.004), 'stock', s.gripColor);
  const slide = m.part('bolt');
  if (s.open) {
    slide.add(box(w, h, 0.1, 0.003), 'steel', s.color, { at: [0, 0.018, 0.0] });
    b.add(tube(0.0078, 0.0068, -0.04, -s.len, 12), 'steel', s.color, { at: [0, 0.018, 0] });
  } else {
    slide.add(box(w, h, s.len + 0.035, 0.0045), 'steel', s.color, { at: [0, 0.019, (0.035 - s.len) / 2] });
    b.add(tube(0.0068, 0.0068, -s.len + 0.01, -s.len - 0.004, 10), 'steel', DARK, { at: [0, 0.02, 0] });
  }
  b.add(box(0.008, 0.014, 0.01), 'steel', DARK, { at: [0, 0.024, 0.04], rot: [-0.5, 0, 0] });
  slide.add(box(0.003, 0.007, 0.006), 'steel', DARK, { at: [0, 0.019 + h / 2 + 0.003, -s.len + 0.012] });
  for (const q of [-1, 1]) slide.add(box(0.004, 0.007, 0.006), 'steel', DARK, { at: [q * 0.0045, 0.019 + h / 2 + 0.003, 0.026] });
  m.part('mag').add(box(w * 0.7, 0.012, 0.03, 0.002), 'steel', DARK, { at: [0, -s.grip - 0.006, 0.01 + k * 0.11] });
  guard(m, -0.034, -0.012, 0.019);
  m.sockets['muzzle'] = [0, 0.02, -s.len]; m.sockets['eject'] = [0.014, 0.03, -0.03]; m.sockets['gripR'] = [0, -0.045, 0.014]; m.sockets['gripL'] = [-0.004, -0.06, 0.004];
  m.sockets['sight'] = [0, 0.019 + h / 2 + 0.0065, 0.026];
  return m;
}
const bipod = (m: Model, z: number, y = 0) => { for (const s of [-1, 1]) { m.part().add(tube(0.0055, 0.0045, 0, 0.24, 8), 'steel', DARK, { at: [s * 0.016, y, z], rot: [0.12, s * 0.07, 0] }); m.part().add(box(0.02, 0.006, 0.03), 'steel', DARK, { at: [s * 0.034, y - 0.03, z + 0.24] }); } };
const curved = (m: Model, at: P3, w: number, l: number, h: number, bend: number, color = DARK) => {
  for (let i = 0; i < 6; i++) { const t = i / 5, a = bend * t; m.part('mag').add(box(w, h / 5 + 0.004, l, 0.002), 'steel', color, { at: [at[0], at[1] - Math.cos(a * 0.6) * h * (t * 0.86 + 0.08), at[2] - Math.sin(a) * h * t * 0.7], rot: [a, 0, 0] }); }
};

export function buildWeapons(): Model[] {
  const out: Model[] = [];
  const bolt = (name: string, scoped: string, spec: RifleSpec, front: number, rear: number, hood: boolean, sc: [number, number, number]) => {
    const a = rifle(name, spec); sights(a, front, rear, 0.033, 0.017, hood);
    const b = rifle(scoped, { ...spec, bolt: 'bent' }); sights(b, front, rear, 0.033, 0.014, hood); scope(b, ...sc);
    out.push(a, b);
  };
  bolt('m1903', 'm1903s', { wood: WALNUT, fore: -0.62, muzzle: -0.76, butt: 0.33, drop: 0.032, bands: [-0.36, -0.58], bolt: 'bent', guardTo: -0.56 }, -0.735, -0.16, false, [0.062, -0.02, 0.3]);
  bolt('no4', 'no4t', { wood: BIRCH, fore: -0.64, muzzle: -0.74, butt: 0.32, drop: 0.024, bands: [-0.3, -0.47, -0.62], bolt: 'bent', guardTo: -0.62, nose: true, mag: [0.028, 0.055, 0.085, -0.065, 0.08] }, -0.715, 0.075, false, [0.066, 0.0, 0.24]);
  bolt('m9130', 'm9130pu', { wood: 0x96562a, fore: -0.76, muzzle: -0.9, butt: 0.34, drop: 0.028, bands: [-0.42, -0.68], bolt: 'straight', guardTo: -0.72, mag: [0.024, 0.045, 0.07, -0.07, -0.12] }, -0.875, -0.17, true, [0.07, -0.03, 0.17]);
  bolt('k98', 'k98s', { wood: 0x6d4226, fore: -0.55, muzzle: -0.72, butt: 0.33, drop: 0.036, bands: [-0.34, -0.52], bolt: 'bent', guardTo: -0.36, nose: true }, -0.69, -0.19, true, [0.066, -0.01, 0.27]);

  { const m = rifle('m1', { wood: WALNUT, fore: -0.44, muzzle: -0.67, butt: 0.33, drop: 0.03, bands: [-0.43], guardTo: -0.54, receiver: 0.16 });
    const b = m.part(); b.add(tube(0.0085, 0.0085, -0.43, -0.6, 10), 'steel', DARK, { at: [0, 0.002, 0] });
    b.add(box(0.03, 0.02, 0.12, 0.005), 'steel', STEEL, { at: [0, 0.036, -0.02] });
    m.part('bolt').add(box(0.012, 0.01, 0.075, 0.002), 'steel', 0x8a8d92, { at: [0.012, 0.038, -0.07] }).add(box(0.018, 0.008, 0.012), 'steel', DARK, { at: [0.026, 0.034, -0.1] });
    sights(m, -0.64, 0.045, 0.044, 0.015); out.push(m); }
  { const m = rifle('svt40', { wood: 0x9a5c30, fore: -0.4, muzzle: -0.78, butt: 0.33, drop: 0.026, bands: [-0.39], receiver: 0.2, mag: [0.028, 0.095, 0.075, -0.075, 0.06] });
    const b = m.part(); b.add(tube(0.018, 0.016, -0.2, -0.6, 10), 'steel', DARK, { at: [0, 0.02, 0] });
    for (let i = 0; i < 6; i++) b.add(box(0.034, 0.007, 0.022), 'plain', 0x101010, { at: [0, 0.026, -0.44 - i * 0.026] });
    b.add(box(0.026, 0.024, 0.05, 0.004), 'steel', DARK, { at: [0, 0.021, -0.76] });
    m.part('bolt').add(box(0.022, 0.02, 0.11, 0.004), 'steel', 0x8a8d92, { at: [0, 0.036, 0.01] }).add(tube(0.005, 0.005, 0, -0.03, 8), 'steel', DARK, { at: [0.02, 0.036, -0.02], rot: [0, -Math.PI / 2, 0] });
    sights(m, -0.69, -0.16, 0.038, 0.017, true); out.push(m); }
  { const m = rifle('g43', { wood: 0x74502f, fore: -0.42, muzzle: -0.68, butt: 0.33, drop: 0.032, bands: [-0.41], guardTo: -0.4, receiver: 0.2, mag: [0.027, 0.085, 0.075, -0.08, 0.05] });
    const b = m.part(); b.add(box(0.036, 0.03, 0.21, 0.006), 'steel', STEEL, { at: [0, 0.028, -0.05] }); b.add(tube(0.007, 0.007, -0.42, -0.5, 8), 'steel', DARK, { at: [0, 0.044, 0] });
    m.part('bolt').add(box(0.016, 0.014, 0.1, 0.003), 'steel', 0x8a8d92, { at: [0, 0.046, 0.0] }).add(tube(0.005, 0.005, 0, 0.032, 8), 'steel', DARK, { at: [-0.018, 0.04, 0.02], rot: [0, -Math.PI / 2, 0] });
    sights(m, -0.655, -0.17, 0.046, 0.015, true); out.push(m); }

  { const m = new Model('m1a1'), b = m.part();
    b.add(box(0.036, 0.05, 0.27, 0.005), 'steel', STEEL, { at: [0, 0.012, -0.075] });
    b.add(slab([[0.05, 0.012], [0.33, -0.03], [0.335, -0.145], [0.31, -0.148], [0.12, -0.06], [0.05, -0.03]], 0.04, 0.01, 3), 'stock', WALNUT);
    b.add(slab([[0.045, -0.012], [0.07, -0.1], [0.036, -0.108], [0.0, -0.02]], 0.032, 0.009, 3), 'stock', WALNUT);
    b.add(slab([[-0.2, 0.006], [-0.2, -0.026], [-0.35, -0.02], [-0.36, 0.006]], 0.036, 0.01, 3), 'stock', WALNUT);
    b.add(tube(0.011, 0.0085, -0.2, -0.42), 'steel', STEEL, { at: [0, 0.018, 0] });
    m.part('mag').add(box(0.022, 0.19, 0.034, 0.003), 'steel', DARK, { at: [0, -0.1, -0.12] });
    m.part('bolt').add(cyl(0.006, 0.006, 0.022, 8), 'steel', DARK, { at: [0.026, 0.024, -0.1], rot: [0, 0, Math.PI / 2] });
    sights(m, -0.405, 0.03, 0.037, 0.015); guard(m, -0.018, -0.014);
    Object.assign(m.sockets, { muzzle: [0, 0.018, -0.42], eject: [0.02, 0.026, -0.08], gripR: [0, -0.06, 0.046], gripL: [0, -0.022, -0.28] }); out.push(m); }
  { const m = new Model('sten'), b = m.part();
    b.add(tube(0.0195, 0.0195, 0.09, -0.24, 14), 'steel', DARK, { at: [0, 0.015, 0] }); b.add(tube(0.017, 0.017, -0.24, -0.34, 12), 'steel', STEEL, { at: [0, 0.015, 0] });
    for (let i = 0; i < 4; i++) for (const a of [0, 1.57, 3.14, 4.71]) b.add(box(0.008, 0.004, 0.012), 'plain', 0x0c0c0c, { at: [Math.sin(a) * 0.017, 0.015 + Math.cos(a) * 0.017, -0.255 - i * 0.022], rot: [0, 0, -a] });
    b.add(tube(0.008, 0.008, -0.34, -0.4, 10), 'steel', STEEL, { at: [0, 0.015, 0] });
    b.add(tube(0.008, 0.008, 0.09, 0.34, 8), 'steel', DARK, { at: [0, 0.008, 0], rot: [0.09, 0, 0] }); b.add(box(0.014, 0.13, 0.014, 0.004), 'steel', DARK, { at: [0, -0.068, 0.335] });
    b.add(box(0.024, 0.032, 0.1, 0.005), 'steel', DARK, { at: [0, -0.016, 0.02] }); b.add(slab([[0.05, -0.02], [0.075, -0.09], [0.05, -0.1], [0.015, -0.03]], 0.02, 0.005), 'steel', DARK);
    b.add(box(0.05, 0.036, 0.055, 0.004), 'steel', DARK, { at: [-0.036, 0.015, -0.14] });
    m.part('mag').add(box(0.19, 0.022, 0.034, 0.003), 'steel', STEEL, { at: [-0.15, 0.015, -0.14] });
    m.part('bolt').add(cyl(0.005, 0.005, 0.026, 8), 'steel', 0x8a8d92, { at: [0.03, 0.018, -0.04], rot: [0, 0, Math.PI / 2] });
    sights(m, -0.33, 0.07, 0.034, 0.015); guard(m, -0.015, -0.03);
    Object.assign(m.sockets, { muzzle: [0, 0.015, -0.4], eject: [0.02, 0.02, -0.14], gripR: [0, -0.055, 0.05], gripL: [0, -0.002, -0.29] }); out.push(m); }
  { const m = new Model('ppsh'), b = m.part();
    b.add(slab([[0.33, -0.035], [0.335, -0.15], [0.12, -0.07], [0.04, -0.066], [0.0, -0.03], [-0.19, -0.028], [-0.19, 0.0], [0.05, 0.002], [0.1, -0.012]], 0.042, 0.011, 3), 'stock', 0x9a5c30);
    b.add(box(0.038, 0.034, 0.24, 0.01), 'steel', STEEL, { at: [0, 0.018, -0.04] });
    b.add(slab([[-0.15, 0.036], [-0.15, -0.004], [-0.43, -0.004], [-0.45, 0.036]], 0.036, 0.009), 'steel', STEEL);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.add(box(0.003, 0.014, 0.032, 0.001), 'plain', 0x0c0c0c, { at: [s * 0.0185, 0.018, -0.2 - i * 0.048] });
    b.add(tube(0.008, 0.008, -0.42, -0.46), 'steel', DARK, { at: [0, 0.016, 0] });
    m.part('mag').add(cyl(0.068, 0.068, 0.042, 22), 'steel', DARK, { at: [0, -0.09, -0.115], rot: [Math.PI / 2, 0, 0] }).add(cyl(0.05, 0.05, 0.048, 18), 'steel', STEEL, { at: [0, -0.09, -0.115], rot: [Math.PI / 2, 0, 0] }).add(box(0.026, 0.05, 0.036), 'steel', DARK, { at: [0, -0.025, -0.115] });
    m.part('bolt').add(cyl(0.005, 0.005, 0.024, 8), 'steel', 0x8a8d92, { at: [0.03, 0.024, -0.05], rot: [0, 0, Math.PI / 2] });
    sights(m, -0.42, -0.05, 0.036, 0.016, true); guard(m);
    Object.assign(m.sockets, { muzzle: [0, 0.016, -0.46], eject: [0, 0.036, -0.09], gripR: [0, -0.045, 0.06], gripL: [0, -0.03, -0.2] }); out.push(m); }
  { const m = new Model('mp40'), b = m.part();
    b.add(tube(0.019, 0.019, 0.1, -0.2, 14), 'steel', DARK, { at: [0, 0.018, 0] }); b.add(tube(0.012, 0.0085, -0.2, -0.42), 'steel', STEEL, { at: [0, 0.018, 0] });
    b.add(slab([[0.08, 0.004], [0.07, -0.026], [-0.17, -0.026], [-0.2, 0.004]], 0.03, 0.006), 'plain', 0x3a2620);
    b.add(slab([[0.05, -0.024], [0.09, -0.115], [0.056, -0.122], [0.01, -0.024]], 0.028, 0.008, 3), 'plain', 0x3a2620);
    b.add(box(0.032, 0.05, 0.05, 0.004), 'steel', DARK, { at: [0, -0.026, -0.14] });
    for (const s of [-1, 1]) b.add(box(0.006, 0.014, 0.25, 0.002), 'steel', DARK, { at: [s * 0.019, -0.006, 0.21], rot: [0.1, 0, 0] });
    b.add(box(0.044, 0.1, 0.012, 0.004), 'steel', DARK, { at: [0, -0.055, 0.335] }); b.add(box(0.012, 0.012, 0.12), 'steel', DARK, { at: [0, -0.002, -0.32] });
    m.part('mag').add(box(0.022, 0.2, 0.032, 0.003), 'steel', STEEL, { at: [0, -0.14, -0.14] });
    m.part('bolt').add(cyl(0.005, 0.005, 0.026, 8), 'steel', 0x8a8d92, { at: [-0.028, 0.022, -0.03], rot: [0, 0, Math.PI / 2] });
    sights(m, -0.405, -0.02, 0.036, 0.016, true); guard(m, -0.014, -0.028);
    Object.assign(m.sockets, { muzzle: [0, 0.018, -0.42], eject: [0.019, 0.024, -0.12], gripR: [0, -0.066, 0.052], gripL: [0, -0.052, -0.14] }); out.push(m); }

  { const m = new Model('m1918'), b = m.part();
    b.add(box(0.044, 0.062, 0.25, 0.006), 'steel', STEEL, { at: [0, 0.006, -0.06] }); b.add(slab([[0.06, 0.01], [0.36, -0.03], [0.365, -0.15], [0.14, -0.075], [0.06, -0.035]], 0.044, 0.011, 3), 'stock', WALNUT);
    b.add(slab([[0.05, -0.02], [0.078, -0.1], [0.045, -0.107], [0.008, -0.026]], 0.032, 0.009, 3), 'stock', WALNUT);
    b.add(slab([[-0.2, 0.028], [-0.2, -0.03], [-0.42, -0.02], [-0.42, 0.024]], 0.048, 0.012, 3), 'stock', WALNUT);
    b.add(tube(0.012, 0.009, -0.18, -0.74), 'steel', STEEL, { at: [0, 0.022, 0] }); b.add(tube(0.0085, 0.0085, -0.42, -0.58), 'steel', DARK, { at: [0, -0.006, 0] }); b.add(tube(0.013, 0.013, -0.72, -0.78), 'steel', DARK, { at: [0, 0.022, 0] });
    m.part('mag').add(box(0.026, 0.12, 0.075, 0.003), 'steel', DARK, { at: [0, -0.08, -0.1] }); m.part('bolt').add(box(0.022, 0.01, 0.02), 'steel', DARK, { at: [-0.028, 0.02, -0.06] });
    bipod(m, -0.7, 0.01); sights(m, -0.71, 0.045, 0.038, 0.017); guard(m, -0.016, -0.026);
    Object.assign(m.sockets, { muzzle: [0, 0.022, -0.78], eject: [0.024, 0.02, -0.08], gripR: [0, -0.062, 0.05], gripL: [0, -0.028, -0.31] }); out.push(m); }
  { const m = new Model('bren'), b = m.part();
    b.add(slab([[0.1, 0.03], [0.1, -0.03], [-0.2, -0.032], [-0.24, 0.0], [-0.2, 0.034]], 0.042, 0.005), 'steel', DARK); b.add(slab([[0.09, 0.02], [0.35, -0.004], [0.36, -0.135], [0.32, -0.138], [0.16, -0.055], [0.09, -0.03]], 0.044, 0.011, 3), 'stock', BIRCH);
    b.add(slab([[0.06, -0.03], [0.084, -0.112], [0.052, -0.118], [0.02, -0.03]], 0.03, 0.008, 3), 'stock', BIRCH);
    b.add(tube(0.013, 0.01, -0.22, -0.72), 'steel', STEEL, { at: [0, 0.018, 0] }); b.add(tube(0.01, 0.018, -0.72, -0.8), 'steel', DARK, { at: [0, 0.018, 0] }); b.add(tube(0.01, 0.01, -0.22, -0.56), 'steel', DARK, { at: [0, -0.014, 0] });
    b.add(cyl(0.007, 0.007, 0.13, 8), 'stock', BIRCH, { at: [0.0, 0.064, -0.27], rot: [Math.PI / 2 - 0.1, 0, 0] }); b.add(box(0.008, 0.04, 0.01), 'steel', DARK, { at: [0, 0.04, -0.23] });
    for (let i = 0; i < 6; i++) { const t = i / 5; m.part('mag').add(box(0.026, 0.045, 0.07, 0.003), 'steel', DARK, { at: [0, 0.055 + t * 0.17, -0.09 - t * t * 0.06], rot: [-t * 0.55, 0, 0] }); }
    m.part('bolt').add(box(0.02, 0.01, 0.02), 'steel', STEEL, { at: [0.03, 0.0, -0.03] });
    bipod(m, -0.62, 0.0); sights(m, -0.7, 0.06, 0.036, 0.017); m.sockets['sight'] = [-0.026, 0.052, 0.06];
    for (const z of [-0.7, 0.06]) b.add(box(0.03, 0.006, 0.012), 'steel', DARK, { at: [-0.014, 0.036, z] }).add(box(0.004, 0.02, 0.006), 'steel', DARK, { at: [-0.026, 0.044, z] });
    guard(m, -0.004, -0.03); Object.assign(m.sockets, { muzzle: [0, 0.018, -0.8], eject: [0.0, -0.034, -0.08], gripR: [0, -0.07, 0.056], gripL: [0, 0.066, -0.27] }); out.push(m); }
  { const m = new Model('dp27'), b = m.part();
    b.add(box(0.042, 0.05, 0.28, 0.006), 'steel', DARK, { at: [0, 0.006, -0.05] }); b.add(slab([[0.08, 0.014], [0.36, -0.03], [0.365, -0.145], [0.17, -0.09], [0.12, -0.035], [0.08, -0.025]], 0.042, 0.011, 3), 'stock', 0x9a5c30);
    b.add(tube(0.02, 0.02, -0.18, -0.55, 14), 'steel', STEEL, { at: [0, 0.018, 0] }); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.add(box(0.004, 0.014, 0.03), 'plain', 0x0c0c0c, { at: [s * 0.0195, 0.02, -0.23 - i * 0.052] });
    b.add(tube(0.009, 0.009, -0.55, -0.72), 'steel', DARK, { at: [0, 0.018, 0] }); b.add(tube(0.011, 0.024, -0.72, -0.8), 'steel', DARK, { at: [0, 0.018, 0] });
    m.part('mag').add(cyl(0.125, 0.12, 0.022, 28), 'steel', DARK, { at: [0, 0.052, -0.09] }).add(cyl(0.09, 0.05, 0.012, 24), 'steel', STEEL, { at: [0, 0.067, -0.09] });
    m.part('bolt').add(box(0.02, 0.01, 0.018), 'steel', STEEL, { at: [0.03, 0.004, 0.0] });
    bipod(m, -0.56, 0.0); sights(m, -0.7, 0.05, 0.034, 0.05); m.sockets['sight'] = [0, 0.083, 0.06]; guard(m, -0.014, -0.02);
    Object.assign(m.sockets, { muzzle: [0, 0.018, -0.8], eject: [0, -0.024, -0.07], gripR: [0, -0.05, 0.09], gripL: [0, -0.008, -0.3] }); out.push(m); }
  { const m = new Model('mg42'), b = m.part();
    b.add(box(0.05, 0.062, 0.3, 0.006), 'steel', STEEL, { at: [0, 0.008, -0.05] }); b.add(slab([[0.1, 0.028], [0.34, 0.012], [0.35, -0.1], [0.32, -0.11], [0.2, -0.03], [0.1, -0.024]], 0.036, 0.009, 3), 'plain', 0x352420);
    b.add(slab([[0.07, -0.022], [0.1, -0.108], [0.066, -0.114], [0.03, -0.022]], 0.03, 0.008, 3), 'plain', 0x352420);
    b.add(box(0.044, 0.048, 0.46, 0.008), 'steel', STEEL, { at: [0, 0.02, -0.43] }); for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(box(0.003, 0.02, 0.034, 0.001), 'plain', 0x0c0c0c, { at: [s * 0.0225, 0.022, -0.25 - i * 0.052] });
    b.add(tube(0.013, 0.02, -0.66, -0.74), 'steel', DARK, { at: [0, 0.02, 0] });
    m.part('mag').add(cyl(0.062, 0.062, 0.085, 20), 'steel', DARK, { at: [-0.072, -0.03, -0.1], rot: [Math.PI / 2, 0, 0] }).add(box(0.05, 0.03, 0.06, 0.004), 'steel', DARK, { at: [-0.04, 0.012, -0.1] });
    m.part('bolt').add(tube(0.006, 0.006, 0, -0.05, 8), 'steel', DARK, { at: [0.03, 0.0, 0.0], rot: [0, -Math.PI / 2, 0] });
    bipod(m, -0.6, 0.0); sights(m, -0.63, -0.02, 0.044, 0.018); guard(m, -0.004, -0.024);
    Object.assign(m.sockets, { muzzle: [0, 0.02, -0.74], eject: [0, -0.026, -0.1], gripR: [0, -0.066, 0.064], gripL: [0, -0.012, -0.32] }); out.push(m); }

  out.push(pistol('m1911', { len: 0.15, slide: [0.026, 0.026], grip: 0.105, rake: 0.28, color: 0x55585c, gripColor: 0x5a3622 }));
  out.push(pistol('tt33', { len: 0.145, slide: [0.024, 0.023], grip: 0.1, rake: 0.12, color: 0x3c3f44, gripColor: BLACK }));
  out.push(pistol('p38', { len: 0.155, slide: [0.024, 0.024], grip: 0.102, rake: 0.32, color: 0x34363b, gripColor: 0x3a2218, open: true }));
  { const m = new Model('webley'), b = m.part();
    b.add(slab([[0.03, 0.02], [0.03, -0.006], [-0.075, -0.012], [-0.08, 0.03], [0.01, 0.034]], 0.02, 0.004), 'steel', DARK); b.add(slab([[0.034, 0.012], [0.075, -0.086], [0.038, -0.1], [0.0, -0.008]], 0.03, 0.009, 3), 'stock', 0x3a2a20);
    b.add(tube(0.01, 0.0085, -0.06, -0.21, 8), 'steel', DARK, { at: [0, 0.026, 0] }); b.add(box(0.007, 0.01, 0.13), 'steel', DARK, { at: [0, 0.037, -0.135] });
    m.part('mag').add(tube(0.021, 0.021, -0.008, -0.055, 12), 'steel', STEEL, { at: [0, 0.014, 0] }); for (let i = 0; i < 6; i++) m.part('mag').add(tube(0.004, 0.004, -0.01, -0.058, 6), 'steel', BRASS, { at: [Math.sin(i * 1.047) * 0.0165, 0.014 + Math.cos(i * 1.047) * 0.0165, 0] });
    m.part('bolt').add(box(0.008, 0.022, 0.012, 0.002), 'steel', DARK, { at: [0, 0.034, 0.034], rot: [-0.5, 0, 0] });
    b.add(box(0.003, 0.012, 0.012), 'steel', DARK, { at: [0, 0.046, -0.195] }); for (const s of [-1, 1]) b.add(box(0.004, 0.008, 0.006), 'steel', DARK, { at: [s * 0.0045, 0.042, 0.02] });
    guard(m, -0.02, -0.01, 0.02); Object.assign(m.sockets, { muzzle: [0, 0.026, -0.21], eject: [0.02, 0.03, -0.02], gripR: [0, -0.04, 0.034], gripL: [-0.004, -0.056, 0.024], sight: [0, 0.0485, 0.02] }); out.push(m); }

  const nade = (name: string, f: (b: ReturnType<Model['part']>) => void) => { const m = new Model(name); f(m.part()); m.sockets['gripR'] = [0, 0, 0.01]; out.push(m); };
  const lumps = (b: ReturnType<Model['part']>, r: number, h: number, c: number, rows: number) => { b.add(ball(r, 12, 9), 'steel', c, { scale: [1, h, 1] }); for (let j = 0; j < rows; j++) for (let i = 0; i < 8; i++) { const v = ((j + 0.5) / rows - 0.5) * 2, k = Math.sqrt(1 - v * v * 0.62), a = i * 0.785; b.add(box(r * 0.55, r * h * 1.45 / rows, r * 0.3, 0.002), 'steel', c, { at: [Math.sin(a) * r * k * 0.95, v * r * h * 0.82, Math.cos(a) * r * k * 0.95], rot: [0, a, 0] }); } };
  const lever = (b: ReturnType<Model['part']>, y: number) => { b.add(cyl(0.009, 0.009, 0.022, 8), 'steel', STEEL, { at: [0, y, 0] }); b.add(box(0.012, 0.004, 0.03), 'steel', STEEL, { at: [0, y + 0.012, 0.01] }); b.add(box(0.011, 0.06, 0.003), 'steel', STEEL, { at: [0, y - 0.018, 0.031], rot: [-0.18, 0, 0] }); b.add(torus(0.011, 0.0012), 'steel', 0x9a9a9a, { at: [0.018, y, 0], rot: [0, 0.6, 0] }); };
  nade('mk2', (b) => { lumps(b, 0.029, 1.45, 0x4b5232, 4); lever(b, 0.05); }); nade('mills', (b) => { lumps(b, 0.031, 1.25, 0x3e3a30, 3); lever(b, 0.046); }); nade('f1', (b) => { lumps(b, 0.029, 1.35, 0x465038, 4); lever(b, 0.048); });
  nade('stick', (b) => { b.add(cyl(0.0125, 0.0115, 0.25, 10), 'stock', 0xa07a4c, { at: [0, -0.05, 0] }); b.add(cyl(0.033, 0.033, 0.085, 16), 'paint', 0x4c5245, { at: [0, 0.11, 0] }); b.add(cyl(0.034, 0.03, 0.008, 16), 'steel', DARK, { at: [0, 0.156, 0] }); b.add(cyl(0.014, 0.014, 0.014, 10), 'steel', STEEL, { at: [0, -0.18, 0] }); });
  { const m = new Model('knife'), b = m.part(); b.add(slab([[-0.02, 0.012], [-0.02, -0.012], [-0.15, -0.011], [-0.195, 0.004], [-0.15, 0.011]], 0.0045, 0.0015, 1), 'steel', 0x9a9ea4); b.add(box(0.012, 0.05, 0.008, 0.002), 'steel', DARK, { at: [0, 0, -0.016] }); b.add(tube(0.0125, 0.0135, 0.095, -0.012, 10), 'leather', 0x4a3120); b.add(ball(0.014, 8, 6), 'steel', DARK, { at: [0, 0, 0.098] }); m.sockets['gripR'] = [0, 0, 0.04]; m.sockets['muzzle'] = [0, 0, -0.19]; out.push(m); }
  { const m = new Model('charge'), b = m.part(); for (let i = 0; i < 5; i++) b.add(cyl(0.028, 0.028, 0.2, 12), 'paint', 0x6a5230, { at: [(i - 2) * 0.056, 0.03, 0], rot: [Math.PI / 2, 0, 0] }); for (const z of [-0.05, 0.05]) b.add(box(0.3, 0.07, 0.022), 'webbing', 0x77684a, { at: [0, 0.03, z] }); b.add(box(0.1, 0.045, 0.09, 0.006), 'steel', DARK, { at: [0, 0.085, 0] }); b.add(cyl(0.028, 0.028, 0.008, 16), 'plain', 0xd8d2bc, { at: [0, 0.11, 0.01] }); out.push(m); }
  return out;
}
