import * as THREE from 'three';
import { Mesh, Model, ball, box, cyl, lathe, loft, tube, type P2, type P3, type Ring, type Weights } from './kit';

/** Skeleton in bind pose: arms and legs hang straight down so limbs bend along local -Y. */
export const BONES: { name: string; parent: number; at: P3 }[] = [
  { name: 'hips', parent: -1, at: [0, 0.96, 0] }, { name: 'spine', parent: 0, at: [0, 1.1, 0] }, { name: 'chest', parent: 1, at: [0, 1.28, 0] },
  { name: 'head', parent: 2, at: [0, 1.53, 0] },
  { name: 'armR', parent: 2, at: [0.195, 1.44, 0] }, { name: 'foreR', parent: 4, at: [0.195, 1.16, 0] }, { name: 'handR', parent: 5, at: [0.195, 0.905, 0] },
  { name: 'armL', parent: 2, at: [-0.195, 1.44, 0] }, { name: 'foreL', parent: 7, at: [-0.195, 1.16, 0] }, { name: 'handL', parent: 8, at: [-0.195, 0.905, 0] },
  { name: 'thighR', parent: 0, at: [0.098, 0.92, 0] }, { name: 'shinR', parent: 10, at: [0.098, 0.5, 0] }, { name: 'footR', parent: 11, at: [0.098, 0.085, 0] },
  { name: 'thighL', parent: 0, at: [-0.098, 0.92, 0] }, { name: 'shinL', parent: 13, at: [-0.098, 0.5, 0] }, { name: 'footL', parent: 14, at: [-0.098, 0.085, 0] },
];
const B = Object.fromEntries(BONES.map((b, i) => [b.name, i])) as Record<string, number>;

interface Uniform { glove: number; tunic: number; trousers: number; web: number; boot: number; helmet: number; lowerLeg: number; lowerLegCell: 'webbing' | 'leather' | 'cloth'; skirt: number; quilt?: boolean; kit: (m: Mesh, u: Uniform) => void; helmetShape: (m: Mesh, u: Uniform, seg: number) => void; }

const helmetLathe = (m: Mesh, pts: P2[], color: number, seg: number, scale: P3, tilt = 0) => {
  const g = lathe(pts, seg); (g as THREE.BufferGeometry).computeVertexNormals();
  m.add(g, 'paint', color, { at: [0, 1.655, -0.008], rot: [tilt, 0, 0], scale: [scale[0] * 0.93, scale[1] * 0.95, scale[2] * 0.93], skin: [[B['head'], 1]], density: 0.3 });
};
const rigid = (bone: string): Weights => [[B[bone], 1]];
const pouch = (m: Mesh, x: number, y: number, z: number, s: P3, color: number, yaw = 0, cell: 'webbing' | 'leather' = 'webbing') => {
  m.add(box(s[0], s[1], s[2], 0.012), cell, color, { at: [x, y, z], rot: [0, yaw, 0], skin: rigid('hips') });
  m.add(box(s[0] * 1.04, s[1] * 0.4, s[2] * 1.06, 0.01), cell, color, { at: [x, y + s[1] * 0.32, z], rot: [0, yaw, 0], skin: rigid('hips'), shade: () => 0.86 });
};
const strap = (m: Mesh, a: P3, b: P3, w: number, color: number, cell: 'webbing' | 'leather', skin: Weights = rigid('chest')) => {
  const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  m.add(box(w, l, 0.008), cell, color, { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [e.x, e.y, e.z], skin });
};
const canteen = (m: Mesh, x: number, z: number, color: number) => { m.add(cyl(0.055, 0.05, 0.14, 10), 'cloth', color, { at: [x, 0.9, z], scale: [1, 1, 0.65], skin: rigid('hips') }); m.add(cyl(0.018, 0.018, 0.03, 8), 'steel', 0x3a3a38, { at: [x, 0.985, z], skin: rigid('hips') }); };

const UNIFORMS: Record<string, Uniform> = {
  us: { glove: 0x6a4a30, tunic: 0x7d7550, trousers: 0x6e6644, web: 0x9a9068, boot: 0x5b3a22, helmet: 0x555a38, lowerLeg: 0x9a9068, lowerLegCell: 'webbing', skirt: 0.1,
    helmetShape: (m, u, s) => helmetLathe(m, [[0, 0.155], [0.06, 0.147], [0.1, 0.118], [0.124, 0.07], [0.131, 0.02], [0.134, -0.008], [0.145, -0.02], [0.14, -0.024], [0.126, -0.012], [0.11, 0.03]], u.helmet, s, [0.94, 1, 1.12], 0.05),
    kit: (m, u) => { for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const a = s * (0.24 + i * 0.36); pouch(m, Math.sin(a) * 0.168, 0.975, -Math.cos(a) * 0.132, [0.054, 0.075, 0.034], u.web, -a); } canteen(m, 0.15, 0.09, 0x6e6644); for (const s of [-1, 1]) strap(m, [s * 0.07, 1.02, -0.135], [s * 0.085, 1.46, -0.075], 0.035, u.web, 'webbing'); m.add(box(0.25, 0.27, 0.11, 0.025), 'webbing', u.web, { at: [0, 1.28, 0.175], skin: rigid('chest') }); m.add(box(0.18, 0.13, 0.05, 0.015), 'webbing', u.web, { at: [0, 1.29, 0.245], skin: rigid('chest'), shade: () => 0.88 }); } },
  uk: { glove: 0x6b6344, tunic: 0x79663f, trousers: 0x715e3a, web: 0xa3966c, boot: 0x2a211c, helmet: 0x5e5a38, lowerLeg: 0xa3966c, lowerLegCell: 'webbing', skirt: 0.03,
    helmetShape: (m, u, s) => { helmetLathe(m, [[0, 0.142], [0.07, 0.132], [0.112, 0.096], [0.124, 0.05], [0.13, 0.03], [0.186, 0.002], [0.188, -0.004], [0.13, 0.018], [0.11, 0.04]], u.helmet, s, [0.98, 1, 1.06], -0.04); },
    kit: (m, u) => { for (const s of [-1, 1]) { pouch(m, s * 0.105, 1.1, -0.15, [0.105, 0.17, 0.055], u.web, -s * 0.35); strap(m, [s * 0.1, 1.16, -0.135], [s * 0.085, 1.46, -0.07], 0.045, u.web, 'webbing'); } canteen(m, 0.165, 0.07, u.web); m.add(box(0.23, 0.24, 0.1, 0.02), 'webbing', u.web, { at: [0, 1.3, 0.17], skin: rigid('chest') }); m.add(tube(0.045, 0.045, -0.13, 0.13, 10), 'cloth', 0x6a6440, { at: [0, 1.46, 0.17], rot: [0, Math.PI / 2, 0], skin: rigid('chest') }); m.add(box(0.05, 0.22, 0.02, 0.006), 'webbing', u.web, { at: [-0.17, 0.86, 0.03], skin: rigid('hips') }); } },
  ussr: { glove: 0x4b4436, tunic: 0x8a7c55, trousers: 0x6d6342, web: 0x6b4a2c, boot: 0x211d1b, helmet: 0x4a5134, lowerLeg: 0x211d1b, lowerLegCell: 'leather', skirt: 0.2, quilt: true,
    helmetShape: (m, u, s) => helmetLathe(m, [[0, 0.16], [0.055, 0.153], [0.098, 0.124], [0.122, 0.076], [0.132, 0.02], [0.142, -0.022], [0.138, -0.027], [0.126, -0.006], [0.11, 0.04]], u.helmet, s, [0.95, 1, 1.1], 0.03),
    kit: (m, u) => { pouch(m, 0.09, 0.97, -0.142, [0.07, 0.085, 0.04], u.web, -0.35, 'leather'); pouch(m, -0.1, 0.94, -0.145, [0.13, 0.14, 0.055], 0x7d7450, 0.4); canteen(m, 0.165, 0.06, 0x6d6342);
      for (let i = 0; i < 14; i++) { const t = i / 13, a = -0.6 + t * Math.PI * 1.2; m.add(ball(0.05, 7, 5), 'cloth', 0x8d8263, { at: [Math.cos(a + 0.8) * 0.19, 1.24 + Math.sin(a + 0.8) * 0.235, Math.sin(t * Math.PI) * 0.03 - 0.12 * Math.cos(t * Math.PI * 2) * 0.3 + (i % 2 ? 0.004 : 0)], scale: [1, 1, 0.9], skin: rigid('chest') }); }
      m.add(box(0.24, 0.27, 0.12, 0.04), 'webbing', 0x8b8262, { at: [0, 1.26, 0.18], skin: rigid('chest') }); } },
  de: { glove: 0x3f403c, tunic: 0x5c6353, trousers: 0x585c56, web: 0x231e1b, boot: 0x1d1a19, helmet: 0x43483f, lowerLeg: 0x1d1a19, lowerLegCell: 'leather', skirt: 0.17,
    helmetShape: (m, u, s) => { helmetLathe(m, [[0, 0.15], [0.06, 0.143], [0.1, 0.116], [0.121, 0.072], [0.127, 0.03], [0.134, 0.004], [0.13, 0], [0.12, 0.02], [0.108, 0.05]], u.helmet, s, [0.96, 1, 1.12]); for (const [a, w, d, dz] of [[0, 0.2, 0.05, -0.15], [Math.PI, 0.2, 0.07, 0.155], [1.57, 0.2, 0.066, 0], [-1.57, 0.2, 0.066, 0]]) m.add(box(w, d, 0.012, 0.004), 'paint', u.helmet, { at: [Math.sin(a) * 0.131, 1.655 - d / 2 + 0.018, a === 0 || a === Math.PI ? dz : 0.02], rot: [a === 0 ? -0.75 : a === Math.PI ? 0.6 : 0.32, a === 0 ? 0 : a, 0], skin: rigid('head') }); },
    kit: (m, u) => { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pouch(m, s * (0.05 + i * 0.044), 0.975, -0.148 + i * i * 0.007, [0.04, 0.07, 0.036], u.web, -s * (0.1 + i * 0.16), 'leather'); for (const s of [-1, 1]) strap(m, [s * 0.085, 1.01, -0.135], [s * 0.085, 1.46, -0.07], 0.024, u.web, 'leather'); canteen(m, 0.13, 0.12, 0x5a4a38); m.add(cyl(0.055, 0.055, 0.24, 12), 'paint', 0x4c5245, { at: [-0.11, 1.0, 0.155], rot: [0, 0, 1.25], skin: rigid('hips') }); m.add(box(0.16, 0.16, 0.07, 0.02), 'webbing', 0x6d6a50, { at: [0.05, 0.9, 0.16], skin: rigid('hips') }); strap(m, [-0.08, 1.02, 0.12], [0, 1.44, 0.09], 0.03, u.web, 'leather'); } },
};

const ring = (x: number, y: number, z: number, rx: number, rz: number, ...w: [string, number][]): Ring => ({ c: [x, y, z], rx, rz, w: w.map(([n, v]) => [B[n], v]) });

function body(u: Uniform, lod: boolean): Mesh {
  const m = new Mesh(), seg = lod ? 7 : 14, thick = u.quilt ? 1.07 : 1;
  const fold = (t: number, a: number) => 0.86 + 0.14 * Math.sin(t * 21 + Math.sin(a * 3) * 2) * Math.sin(a * 2 + t * 5);
  const quilt = (_t: number, a: number) => 0.8 + 0.2 * Math.abs(Math.sin(a * 9));
  loft(m, [ring(0, 0.94 - u.skirt, 0.004, 0.182 * thick, 0.142 * thick, ['hips', 0.8], ['thighR', 0.1], ['thighL', 0.1]), ring(0, 0.94, 0, 0.172 * thick, 0.13 * thick, ['hips', 1]), ring(0, 1.02, 0, 0.158 * thick, 0.12 * thick, ['hips', 0.7], ['spine', 0.3]), ring(0, 1.12, 0, 0.164 * thick, 0.122 * thick, ['spine', 1]),
    ring(0, 1.24, -0.004, 0.18 * thick, 0.13 * thick, ['spine', 0.3], ['chest', 0.7]), ring(0, 1.35, -0.002, 0.19 * thick, 0.13 * thick, ['chest', 1]), ring(0, 1.43, 0.004, 0.178, 0.112, ['chest', 1]), ring(0, 1.485, 0.008, 0.105, 0.085, ['chest', 1]), ring(0, 1.515, 0.008, 0.066, 0.068, ['chest', 0.6], ['head', 0.4])], seg, 'cloth', u.tunic, { shade: u.quilt ? quilt : fold });
  loft(m, [ring(0, 1.0, 0, 0.166 * thick, 0.126 * thick, ['hips', 1]), ring(0, 1.045, 0, 0.166 * thick, 0.126 * thick, ['hips', 0.8], ['spine', 0.2])], seg, u.web === 0x231e1b || u.web === 0x6b4a2c ? 'leather' : 'webbing', u.web, { cap: [false, false] });
  m.add(box(0.05, 0.045, 0.012, 0.004), 'steel', 0x8a8674, { at: [0, 1.022, -0.128 * thick], skin: rigid('hips') });
  for (const [s, S] of [[1, 'R'], [-1, 'L']] as const) {
    const x = s * 0.195, l = s * 0.098, a = `arm${S}`, f = `fore${S}`, h = `hand${S}`, th = `thigh${S}`, sh = `shin${S}`, ft = `foot${S}`;
    loft(m, [ring(s * 0.15, 1.468, 0, 0.05, 0.066, ['chest', 0.8], [a, 0.2]), ring(s * 0.185, 1.445, 0, 0.066, 0.072, ['chest', 0.3], [a, 0.7]), ring(x, 1.38, 0, 0.063 * thick, 0.066 * thick, [a, 1]), ring(x, 1.26, 0, 0.055 * thick, 0.058 * thick, [a, 1]), ring(x, 1.19, 0.002, 0.053 * thick, 0.056 * thick, [a, 0.75], [f, 0.25]), ring(x, 1.13, 0.002, 0.053 * thick, 0.055 * thick, [a, 0.25], [f, 0.75]), ring(x, 1.02, 0, 0.047 * thick, 0.048 * thick, [f, 1]), ring(x, 0.93, 0, 0.04 * thick, 0.042 * thick, [f, 1])], lod ? 6 : 10, 'cloth', u.tunic, { shade: fold });
    m.add(ball(1, lod ? 6 : 9, lod ? 4 : 6), 'skin', 0xc89a78, { at: [x, 0.862, -0.006], scale: [0.03, 0.055, 0.042], skin: rigid(h) });
    if (!lod) { for (let i = 0; i < 4; i++) m.add(box(0.03, 0.05, 0.015, 0.005), 'skin', 0xc08f6e, { at: [x - s * 0.012, 0.822, -0.034 + i * 0.018], rot: [0, 0, s * 0.35], skin: rigid(h) }); m.add(box(0.018, 0.05, 0.018, 0.006), 'skin', 0xc89a78, { at: [x - s * 0.026, 0.868, -0.036], rot: [0.5, 0, 0], skin: rigid(h) }); }
    loft(m, [ring(l * 0.98, 0.95, 0, 0.092, 0.108, ['hips', 0.7], [th, 0.3]), ring(l, 0.86, 0, 0.09, 0.1, [th, 1]), ring(l, 0.7, 0, 0.078, 0.084, [th, 1]), ring(l, 0.56, 0, 0.066, 0.07, [th, 0.8], [sh, 0.2]), ring(l, 0.47, 0, 0.063, 0.066, [th, 0.2], [sh, 0.8]), ring(l, 0.37, 0.004, 0.064, 0.068, [sh, 1])], lod ? 6 : 10, 'cloth', u.trousers, { shade: fold });
    loft(m, [ring(l, 0.4, 0.004, 0.061, 0.066, [sh, 1]), ring(l, 0.3, 0.008, 0.06, 0.068, [sh, 1]), ring(l, 0.18, 0.004, 0.048, 0.054, [sh, 1]), ring(l, 0.1, 0.002, 0.047, 0.058, [sh, 0.5], [ft, 0.5])], lod ? 6 : 10, u.lowerLegCell, u.lowerLeg);
    m.add(box(0.092, 0.075, 0.25, 0.022), 'leather', u.boot, { at: [l, 0.052, -0.042], skin: rigid(ft) }); m.add(box(0.098, 0.022, 0.27, 0.006), 'leather', 0x17120f, { at: [l, 0.012, -0.044], skin: rigid(ft) });
    if (!lod) m.add(box(0.07, 0.055, 0.02, 0.008), 'cloth', u.tunic, { at: [s * 0.088, 1.32, -0.13 * thick], rot: [-0.05, -s * 0.38, 0], skin: rigid('chest'), shade: () => 0.88 });
  }
  if (!lod) { for (let i = 0; i < 4; i++) m.add(ball(0.008, 6, 4), 'steel', 0x77746a, { at: [0, 1.1 + i * 0.085, -0.131 * thick], skin: rigid('chest') }); m.add(box(0.1, 0.03, 0.03, 0.01), 'cloth', u.tunic, { at: [0, 1.485, -0.07], rot: [-0.5, 0, 0], skin: rigid('chest'), shade: () => 0.75 }); }
  head(m, lod); u.helmetShape(m, u, lod ? 10 : 20);
  if (!lod) { u.kit(m, u); for (const s of [-1, 1]) strap(m, [s * 0.098, 1.65, -0.022], [s * 0.03, 1.548, -0.07], 0.014, 0x4a3422, 'leather', rigid('head')); }
  return m;
}

/** Sculpted head: a sphere pushed into cheekbones, brow, jaw and nose, with painted eyes and stubble. */
function head(m: Mesh, lod: boolean) {
  const g = new THREE.SphereGeometry(1, lod ? 10 : 22, lod ? 8 : 18), p = g.getAttribute('position');
  const bump = (x: number, y: number, cx: number, cy: number, r: number) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const front = Math.max(0, -z), ax = Math.abs(x);
    const jaw = y < 0 ? 1 - 0.3 * y * y - (z > 0 ? 0.12 * -y : 0) : 1;
    let push = 0; push += 0.24 * bump(x, y, 0, -0.1, 0.17) * front; push -= 0.13 * bump(ax, y, 0.36, 0.13, 0.17) * front; push += 0.06 * bump(ax, y, 0.5, -0.12, 0.2) * front; push += 0.1 * bump(x, y, 0, -0.78, 0.24) * front; push -= 0.04 * bump(x, y, 0, -0.52, 0.12) * front; push += 0.05 * bump(x, y, 0, 0.32, 0.4) * front;
    x *= 0.078 * jaw; y *= 0.118; z = z * 0.098 * (y < 0 && z > 0 ? 0.92 : 1) - push * 0.1; p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  m.add(g, 'skin', 0xd0a17e, { at: [0, 1.632, -0.012], skin: (q) => (q.y < 1.55 ? [[B['head'], 0.8], [B['chest'], 0.2]] : [[B['head'], 1]]), shade: (q) => { const x = Math.abs(q.x), y = q.y - 1.632, f = q.z < -0.05 ? 1 : 0; let k = 1; if (q.z > 0.012 - y * 0.35 && y > -0.052) return 0.24; if (f && Math.hypot((x - 0.028) / 0.017, (y - 0.016) / 0.009) < 1) k = 0.28; else if (f && Math.abs(y - 0.032) < 0.007 && x > 0.01 && x < 0.05) k = 0.42; else if (f && Math.abs(y + 0.06) < 0.006 && x < 0.026) k = 0.62; else if (y < -0.045) k = 0.84; return k; } });
  loft(m, [ring(0, 1.47, 0.008, 0.056, 0.058, ['chest', 1]), ring(0, 1.56, 0, 0.05, 0.054, ['head', 1])], lod ? 6 : 10, 'skin', 0xc4946f, { cap: [false, false] });
  if (!lod) for (const s of [-1, 1]) m.add(ball(1, 7, 5), 'skin', 0xc89676, { at: [s * 0.079, 1.632, 0.004], scale: [0.01, 0.028, 0.018], skin: rigid('head') });
}

/** Rigid first-person arm with a gloved hand: origin at the palm, forearm running back along +Z. */
function viewArm(u: Uniform, right: boolean): Mesh {
  const m = new Mesh(), s = right ? 1 : -1, t = new Mesh(), hips = rigid('hips'), G = u.glove, cell = u.glove === 0x6a4a30 ? 'leather' : 'cloth';
  const dark = (k: number) => () => k, cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);
  // Wrist, knitted cuff and sleeve.
  loft(t, [ring(0, 0.03, 0, 0.021, 0.033, ['hips', 1]), ring(0, 0.052, 0, 0.0245, 0.031, ['hips', 1]), ring(0, 0.075, 0, 0.026, 0.0285, ['hips', 1]), ring(0, 0.118, 0, 0.03, 0.032, ['hips', 1])], 14, cell, G);
  loft(t, [ring(0, 0.1, 0, 0.0335, 0.0355, ['hips', 1]), ring(0, 0.112, 0, 0.038, 0.04, ['hips', 1]), ring(0, 0.135, 0, 0.0385, 0.0405, ['hips', 1]), ring(0, 0.21, 0, 0.044, 0.046, ['hips', 1]), ring(0, 0.34, 0.004, 0.052, 0.054, ['hips', 1]), ring(0, 0.52, 0, 0.06, 0.062, ['hips', 1])], 18, 'cloth', u.tunic, { shade: (k, a) => 0.8 + 0.2 * Math.sin(k * 24 + Math.sin(a * 2) * 2.4) * Math.sin(a + k * 5) });
  loft(t, [ring(0, 0.099, 0, 0.0345, 0.0365, ['hips', 1]), ring(0, 0.11, 0, 0.0392, 0.0412, ['hips', 1]), ring(0, 0.131, 0, 0.0398, 0.0418, ['hips', 1])], 18, 'cloth', u.tunic, { shade: () => 0.66 });
  // Palm as a rounded wedge, thicker at the heel.
  t.add(new THREE.SphereGeometry(1, 14, 10), cell, G, { at: [s * 0.013, 0.012, 0.001], scale: [0.0195, 0.041, 0.0375], skin: hips });
  t.add(new THREE.SphereGeometry(1, 10, 8), cell, G, { at: [s * 0.002, 0.018, -0.02], rot: [0.3, 0, 0], scale: [0.0165, 0.027, 0.0165], skin: hips });
  for (let i = 0; i < 4; i++) { // Three phalanges per finger curl around the grip.
    const z = -0.0265 + i * 0.0172, l = [0.88, 1, 0.95, 0.78][i], r = [0.0078, 0.0081, 0.0079, 0.0071][i], y = [0, -0.004, -0.003, 0.003][i];
    t.add(cap(r, 0.024 * l), cell, G, { at: [s * 0.0195, -0.03 + y, z], rot: [0, 0, s * 0.28], skin: hips, shade: dark(0.95) });
    t.add(cap(r * 0.95, 0.018 * l), cell, G, { at: [s * 0.007, -0.0525 + y, z], rot: [0, 0, s * 1.25], skin: hips, shade: dark(0.86) });
    t.add(cap(r * 0.88, 0.012 * l), cell, G, { at: [-s * 0.0125, -0.0475 + y, z], rot: [0, 0, s * 2.45], skin: hips, shade: dark(0.78) });
  }
  t.add(cap(0.0088, 0.022), cell, G, { at: [-s * 0.004, 0.004, -0.0365], rot: [0.55, 0, s * 0.55], skin: hips }); t.add(cap(0.0082, 0.018), cell, G, { at: [-s * 0.0165, -0.018, -0.0425], rot: [0.12, 0, s * 0.35], skin: hips, shade: dark(0.9) });
  t.skinned = false; t.joints = []; t.weights = [];
  // Loft builds along +Y; rotate so the forearm points back along +Z.
  const rot = new THREE.Matrix4().makeRotationX(Math.PI / 2), v = new THREE.Vector3();
  for (const key of ['pos', 'nor'] as const) for (let i = 0; i < t[key].length; i += 3) { v.set(t[key][i], t[key][i + 1], t[key][i + 2]).applyMatrix4(rot); t[key][i] = v.x; t[key][i + 1] = v.y; t[key][i + 2] = v.z; }
  Object.assign(m, t);
  return m;
}

export interface SoldierModel { name: string; mesh: Mesh; }
export const buildSoldiers = (): SoldierModel[] => Object.entries(UNIFORMS).flatMap(([id, u]) => [{ name: id, mesh: body(u, false) }, { name: `${id}-lod`, mesh: body(u, true) }]);
export const buildViewArms = (): Model[] => Object.entries(UNIFORMS).map(([id, u]) => { const m = new Model(`arms-${id}`); m.parts.set('armR', { mesh: viewArm(u, true), material: 'atlas', at: [0, 0, 0] }); m.parts.set('armL', { mesh: viewArm(u, false), material: 'atlas', at: [0, 0, 0] }); return m; });
