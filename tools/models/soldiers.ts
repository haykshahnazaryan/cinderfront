import * as THREE from 'three';
import { valueNoise } from '../../shared/src/math';
import { GRIPS, SLEEVE_COLOR, gripAxes, type GripId } from '../../characters/src/grips';
import { FACE } from './atlas';
import { handTint, sculptHand } from './hands';
import { helmet } from './helmets';
import { Mesh, Model, ball, box, cyl, ribbon, torus, type P3, type Weights } from './kit';
import { add, bump, carve, clamp01, clip, cone, cross, displace, ellipsoid, join, norm, rbox, sculpt, smax, smin, sphere, sstep, type Sdf, type V } from './sdf';

/** Skeleton in bind pose: arms and legs hang straight down so limbs bend along local -Y. */
export const BONES: { name: string; parent: number; at: P3 }[] = [
  { name: 'hips', parent: -1, at: [0, 0.96, 0] }, { name: 'spine', parent: 0, at: [0, 1.1, 0] }, { name: 'chest', parent: 1, at: [0, 1.28, 0] }, { name: 'head', parent: 2, at: [0, 1.53, 0] },
  { name: 'armR', parent: 2, at: [0.195, 1.44, 0] }, { name: 'foreR', parent: 4, at: [0.195, 1.16, 0] }, { name: 'handR', parent: 5, at: [0.195, 0.905, 0] }, { name: 'armL', parent: 2, at: [-0.195, 1.44, 0] }, { name: 'foreL', parent: 7, at: [-0.195, 1.16, 0] }, { name: 'handL', parent: 8, at: [-0.195, 0.905, 0] },
  { name: 'thighR', parent: 0, at: [0.098, 0.92, 0] }, { name: 'shinR', parent: 10, at: [0.098, 0.5, 0] }, { name: 'footR', parent: 11, at: [0.098, 0.085, 0] }, { name: 'thighL', parent: 0, at: [-0.098, 0.92, 0] }, { name: 'shinL', parent: 13, at: [-0.098, 0.5, 0] }, { name: 'footL', parent: 14, at: [-0.098, 0.085, 0] },
];
const B = Object.fromEntries(BONES.map((b, i) => [b.name, i])) as Record<string, number>, on = (n: string): Weights => [[B[n], 1]];
type Nation = 'us' | 'uk' | 'ussr' | 'de';

interface Uniform { tunic: number; trousers: number; web: number; webCell: 'webbing' | 'leather'; boot: number; skirt: number; legging: 'tall' | 'short' | 'boot'; leg: number; quilt?: boolean; head: { wide: number; nose: number; jaw: number; tone: number; iris: number }; }
const UNIFORMS: Record<Nation, Uniform> = {
  us: { tunic: SLEEVE_COLOR.us, trousers: 0x665f41, web: 0x8d8560, webCell: 'webbing', boot: 0x5a3820, skirt: 0.075, legging: 'tall', leg: 0x8c845f, head: { wide: 1, nose: 1, jaw: 1, tone: 1, iris: 0x5a3f28 } },
  uk: { tunic: SLEEVE_COLOR.uk, trousers: 0x6e5c39, web: 0x978b62, webCell: 'webbing', boot: 0x241c17, skirt: 0.0, legging: 'short', leg: 0x978b62, head: { wide: 0.96, nose: 1.14, jaw: 0.94, tone: 1.05, iris: 0x4c6272 } },
  ussr: { tunic: SLEEVE_COLOR.ussr, trousers: 0x655b3c, web: 0x5e4128, webCell: 'leather', boot: 0x1e1a18, skirt: 0.15, legging: 'boot', leg: 0x1e1a18, quilt: true, head: { wide: 1.05, nose: 0.98, jaw: 1.06, tone: 0.98, iris: 0x4a5a4a } },
  de: { tunic: SLEEVE_COLOR.de, trousers: 0x545850, web: 0x211b18, webCell: 'leather', boot: 0x1b1817, skirt: 0.155, legging: 'boot', leg: 0x1b1817, head: { wide: 0.98, nose: 1.05, jaw: 1.02, tone: 1.03, iris: 0x536877 } },
};

/** Three-dimensional value noise for cloth folds. */
const n3 = (x: number, y: number, z: number, s: number) => (valueNoise(x + z * 0.7, y + 31.7, s) + valueNoise(y + 17.3 + x * 0.3, z - 8.1, s + 5) + valueNoise(z + 5.5, x + y * 0.4, s + 9)) / 3;
const folds = (x: number, y: number, z: number, fx: number, fy: number, s: number) => { const w = n3(x * 9, y * 9, z * 9, s + 20) * 2.4; return (1 - Math.abs(n3(x * fx + w, y * fy + w * 0.6, z * fx, s) * 2 - 1)) ** 2.2; };

// ---- skinning --------------------------------------------------------------------------------
const mixW = (a: Weights, b: Weights, t: number): Weights => { const m = new Map<number, number>(); for (const [i, w] of a) m.set(i, (m.get(i) ?? 0) + w * (1 - t)); for (const [i, w] of b) m.set(i, (m.get(i) ?? 0) + w * t); return [...m]; };
const legs = (x: number, a: string): Weights => { const t = sstep(-0.05, 0.05, x); return [[B[`${a}L`], 1 - t], [B[`${a}R`], t]]; };
const torsoSkin = (p: THREE.Vector3): Weights => {
  let w = mixW(on('hips'), on('spine'), sstep(0.98, 1.15, p.y)); w = mixW(w, on('chest'), sstep(1.15, 1.33, p.y)); if (p.y < 0.97) w = mixW(w, legs(p.x, 'thigh'), sstep(0.97, 0.8, p.y) * 0.62); w = mixW(w, on('head'), sstep(1.5, 1.56, p.y) * 0.5);
  return mixW(w, on(p.x > 0 ? 'armR' : 'armL'), sstep(0.125, 0.205, Math.abs(p.x)) * sstep(1.3, 1.41, p.y) * 0.72);
};
const sleeveSkin = (s: string) => (p: THREE.Vector3): Weights => mixW(mixW(on(`arm${s}`), on(`fore${s}`), sstep(1.215, 1.105, p.y)), on('chest'), sstep(1.405, 1.5, p.y) * 0.62);
const legSkin = (p: THREE.Vector3): Weights => { let w = mixW(on('hips'), legs(p.x, 'thigh'), sstep(1.0, 0.85, p.y)); w = mixW(w, legs(p.x, 'shin'), sstep(0.57, 0.43, p.y)); return mixW(w, legs(p.x, 'foot'), sstep(0.15, 0.075, p.y)); };

// ---- garments --------------------------------------------------------------------------------
function torso(u: Uniform): Sdf {
  const q = u.quilt ? 0.012 : 0, low = 0.94 - u.skirt;
  const core = join(0.07, ellipsoid([0, 1.33, -0.004], [0.168 + q, 0.19, 0.116 + q]), ellipsoid([0, 1.13, -0.002], [0.149 + q, 0.18, 0.11 + q]), ellipsoid([0, 0.97, 0.002], [0.166 + q, 0.13, 0.124 + q]), cone([-0.135, 1.43, 0.004], [0.135, 1.43, 0.004], 0.064 + q * 0.6, 0.064 + q * 0.6)), traps = join(0.05, core, cone([0, 1.51, 0.016], [0.1, 1.462, 0.008], 0.052, 0.05), cone([0, 1.51, 0.016], [-0.1, 1.462, 0.008], 0.052, 0.05));
  const skirt: Sdf = (x, y, z) => { const t = clamp01((0.98 - y) / 0.17), rx = 0.168 + q + t * 0.026, rz = 0.127 + q + t * 0.026, k = Math.hypot(x / rx, z / rz); return Math.max((k - 1) * Math.min(rx, rz), y - 1.0, low - y); };
  const hem: Sdf = u.skirt > 0 ? (x, y, z) => smin(traps(x, y, z), skirt(x, y, z), 0.035) : (x, y, z) => smin(traps(x, y, z), ellipsoid([0, 1.0, 0], [0.171, 0.05, 0.127])(x, y, z), 0.03);
  return (x, y, z) => smax(hem(x, y, z), low - y, 0.008);
}
/** Conformal patch pocket with a pointed flap, centred at (cx, cy) on the front. */
const pocket = (x: number, y: number, z: number, cx: number, cy: number, w: number, h: number) => { if (z > -0.03) return 0; const dx = Math.abs(Math.abs(x) - cx), dy = y - cy, edge = sstep(w, w - 0.005, dx) * sstep(h, h - 0.005, Math.abs(dy)), flap = sstep(w + 0.002, w - 0.003, dx) * sstep(h * 0.28 - dx * 0.12, h * 0.28 + 0.004 - dx * 0.12, dy) * sstep(h + 0.004, h - 0.001, dy); return edge * 0.0036 + flap * 0.0034 - bump(dx, 0, 0.003) * edge * (1 - flap) * 0.0012; };
function tunic(u: Uniform, nation: Nation): Sdf {
  const base = torso(u);
  return displace(base, (x, y, z) => {
    const front = z < 0 ? 1 : 0, cinch = bump(y, 1.025, 0.04); let d = 0;
    if (u.quilt) { const a = Math.atan2(x, -z); d += (Math.abs(Math.sin(a * 15 + (n3(x * 6, y * 5, z * 6, 77) - 0.5) * 1.3)) ** 0.55 - 0.72) * 0.0056 * (1 - cinch * 0.7) + (n3(x * 34, y * 34, z * 34, 3) - 0.5) * 0.0062; }
    d += folds(x, y, z, 13, 5, 1) * 0.0075 * (0.35 + bump(y, 1.1, 0.13) + bump(y, 1.0, 0.09) * 0.8 + bump(Math.abs(x), 0.16, 0.06) * bump(y, 1.32, 0.13)) - 0.002; d -= cinch * 0.0085;
    if (front) { d += sstep(0.021, 0.018, Math.abs(x - 0.004)) * sstep(1.47, 1.45, y) * 0.0022 - bump(x, 0.0225, 0.0018) * 0.0015; if (nation === 'de') d += pocket(x, y, z, 0.086, 1.318, 0.05, 0.061) + pocket(x, y, z, 0.1, 0.905, 0.056, 0.066); if (nation === 'uk') d += pocket(x, y, z, 0.085, 1.29, 0.055, 0.066); if (nation === 'us') d += pocket(x, y, z, 0.105, 1.075, 0.026, 0.05) * 0.6; }
    d += (sstep(0.0022, 0.0008, Math.abs(Math.abs(x) - 0.1455 - (y - 1.42) * 0.25)) * sstep(1.32, 1.36, y)) * -0.0016; return d;
  });
}
function collar(m: Mesh, u: Uniform, nation: Nation, lod: boolean) {
  const stand = nation === 'ussr', c: Sdf = (x, y, z) => { const h = y - (1.492 + z * -0.16), lean = stand ? 0 : 0.012 * clamp01((h - 0.012) / 0.03), r = Math.hypot(x / 1.02, (z - 0.012) / 1.08) - (0.0675 + lean); return smax(Math.abs(r) - 0.0042, Math.abs(h - 0.016) - (stand ? 0.025 : 0.021), 0.003); };
  const fall: Sdf = (x, y, z) => { if (stand) return 1; const h = y - (1.492 + z * -0.16), r = Math.hypot(x / 1.02, (z - 0.012) / 1.08) - (0.082 - h * 0.18); const gap = z < -0.02 ? Math.max(0, 0.034 - Math.abs(x)) * 0.9 : 0; return smax(smax(Math.abs(r) - 0.0036, Math.abs(h - 0.012) - 0.0235, 0.003), gap - 0.004, 0.003); };
  m.sculpted(sculpt((x, y, z) => Math.min(c(x, y, z), fall(x, y, z)), [-0.115, 1.44, -0.11], [0.115, 1.57, 0.12], lod ? 0.007 : 0.0036, lod ? 90 : 900), 'cloth', u.tunic, { skin: (p) => [[B['chest'], 0.65], [B['head'], 0.35 * (p.y > 1.49 ? 1 : 0.4)]], shade: () => 0.92 });
}
function sleeve(s: 1 | -1, u: Uniform): Sdf {
  const X = s * 0.195, q = u.quilt ? 0.009 : 0, base = join(0.03, cone([s * 0.166, 1.446, 0.002], [X + s * 0.002, 1.16, 0.004], 0.0615 + q, 0.0525 + q), cone([X + s * 0.002, 1.16, 0.004], [X, 0.955, 0], 0.052 + q, 0.0405 + q));
  const cut: Sdf = (x, y, z) => smax(base(x, y, z), 0.928 - y, 0.005);
  return displace(cut, (x, y, z) => { const elbow = bump(y, 1.15, 0.13), a = Math.atan2(x - X, -z); let d = folds(x, y, z, 14, 11, 4) * (0.0035 + elbow * 0.0085) - 0.002 + Math.sin(y * 95 + Math.sin(a) * 2.4) * elbow * 0.0017 * (Math.cos(a) * 0.5 + 0.5); d += sstep(0.972, 0.968, y) * 0.0032 - bump(y, 0.9745, 0.0025) * 0.0016; if (u.quilt) d += (Math.abs(Math.sin(a * 7)) ** 0.55 - 0.72) * 0.0042; return d; });
}
function trousers(u: Uniform, nation: Nation): Sdf {
  const hem = u.legging === 'boot' ? 0.33 : u.legging === 'tall' ? 0.33 : 0.255, leg = (s: number) => join(0.03, cone([s * 0.083, 0.9, 0.002], [s * 0.099, 0.52, -0.004], 0.0905, 0.0635), cone([s * 0.099, 0.52, -0.004], [s * 0.099, 0.3, 0.008], 0.0635, 0.059)), l = leg(-1), r = leg(1), hip = ellipsoid([0, 0.955, 0.004], [0.155, 0.105, 0.116]);
  const base: Sdf = (x, y, z) => smax(smin(Math.min(l(x, y, z), r(x, y, z)), hip(x, y, z), 0.05), hem - y, 0.006);
  return displace(base, (x, y, z) => { const knee = bump(y, 0.5, 0.13), blouse = bump(y, hem + 0.045, 0.05); let d = folds(x, y, z, 11, 9, 7) * (0.004 + knee * 0.008 + blouse * 0.009 + bump(y, 0.86, 0.1) * 0.005) - 0.0022 + blouse * 0.005 + sstep(0.0018, 0.0006, Math.abs(z - 0.002)) * -0.0013; if (nation === 'uk' && x < -0.08) d += sstep(0.052, 0.046, Math.abs(z + 0.022)) * sstep(0.075, 0.069, Math.abs(y - 0.7)) * 0.007; return d; });
}
function boots(m: Mesh, u: Uniform, s: 1 | -1, lod: boolean) {
  const X = s * 0.099, side = s > 0 ? 'R' : 'L', skin = (p: THREE.Vector3) => mixW(on(`shin${side}`), on(`foot${side}`), sstep(0.15, 0.085, p.y)), tall = u.legging === 'boot';
  const foot = join(0.022, cone([X, 0.058, 0.044], [X, 0.05, -0.052], 0.0395, 0.0425, { dir: [0, 1, 0], k: 0.95 }), cone([X, 0.05, -0.052], [X - s * 0.006, 0.043, -0.132], 0.0425, 0.0365, { dir: [0, 1, 0], k: 0.84 }), cone([X, 0.06, 0.035], [X, tall ? 0.36 : 0.165, 0.012], 0.041, tall ? 0.062 : 0.047));
  const upper: Sdf = displace((x, y, z) => smax(smax(foot(x, y, z), 0.016 - y, 0.004), y - (tall ? 0.375 : 0.175), 0.004), (x, y, z) => folds(x, y, z, 16, 24, 11) * (0.0022 + bump(y, 0.13, 0.06) * 0.0062) - 0.001 - bump(z, -0.093 + (y - 0.05) * 0.2, 0.0022) * sstep(0.09, 0.07, y) * 0.0016);
  m.sculpted(sculpt(upper, [X - 0.09, 0, -0.19], [X + 0.09, 0.4, 0.11], lod ? 0.014 : 0.0062, lod ? 130 : 1300), 'leather', u.boot, { skin, density: 0.3 });
  const outline = join(0.02, cone([X, 0, 0.046], [X, 0, -0.05], 0.0405, 0.0445), cone([X, 0, -0.05], [X - s * 0.006, 0, -0.136], 0.0445, 0.0375)), sole: Sdf = (x, y, z) => smax(outline(x, 0, z), Math.abs(y - 0.0105) - (z > 0.006 || z < -0.018 ? 0.0105 : 0.0065), 0.002);
  m.sculpted(sculpt(sole, [X - 0.07, -0.01, -0.19], [X + 0.07, 0.035, 0.1], lod ? 0.014 : 0.006, lod ? 50 : 420), 'sole', 0x1d1712, { skin: on(`foot${side}`) });
  if (lod) return; if (!tall) for (let i = 0; i < 5; i++) m.add(cyl(0.0021, 0.0021, 0.034, 5), 'leather', 0x2b1c12, { at: [X, 0.088 + i * 0.013, -0.058 + i * 0.0085], rot: [0.2, 0, Math.PI / 2 + (i % 2 ? 0.25 : -0.25)], skin: on(`foot${side}`) }); else m.add(ribbon([[X - 0.05, 0.352, 0.012], [X, 0.35, -0.052], [X + 0.05, 0.352, 0.012]], 0.01, 0.002, () => [0, 0, -1], 4), 'leather', u.boot, { keepUv: true, skin: on(`shin${side}`) });
}
function legging(m: Mesh, u: Uniform, s: 1 | -1, lod: boolean) {
  if (u.legging === 'boot') return; const X = s * 0.099, top = u.legging === 'tall' ? 0.37 : 0.285, side = s > 0 ? 'R' : 'L', shaft = cone([X, 0.1, 0.012], [X, top, 0.01], 0.0545, 0.0635), f: Sdf = displace((x, y, z) => smax(smax(shaft(x, y, z), y - top, 0.004), 0.098 - y, 0.004), (x, y, z) => folds(x, y, z, 18, 12, 15) * 0.0026 + (s * (x - X) > 0 ? sstep(0.0075, 0.005, Math.abs(z + 0.012)) * 0.0024 : 0) + (sstep(0.004, 0.002, Math.abs(y - top + 0.006)) + sstep(0.004, 0.002, Math.abs(y - 0.106))) * 0.0014);
  m.sculpted(sculpt(f, [X - 0.085, 0.08, -0.075], [X + 0.085, top + 0.02, 0.095], lod ? 0.014 : 0.0056, lod ? 70 : 720), 'webbing', u.leg, { skin: on(`shin${side}`) });
  if (!lod) { if (u.legging === 'tall') for (let i = 0; i < 7; i++) { const y = 0.125 + i * 0.036; m.add(ball(0.0034, 6, 4), 'brass', 0x9a8448, { at: [X + s * 0.0605, y, -0.006], skin: on(`shin${side}`) }); m.add(cyl(0.0013, 0.0013, 0.026, 4), 'webbing', 0x4c452f, { at: [X + s * 0.0615, y + 0.008, -0.013], rot: [1.1, 0, 0], skin: on(`shin${side}`) }); } else for (const y of [0.145, 0.235]) m.add(torus(0.0605, 0.004, Math.PI * 2, 22, 4), 'webbing', u.leg, { at: [X, y, 0.011], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.9], skin: on(`shin${side}`), shade: () => 0.8 }); }
}

// ---- head ------------------------------------------------------------------------------------
const EYE = { x: 0.031, y: 1.6455, z: -0.0772, r: 0.0122 };
function headSdf(h: Uniform['head']): Sdf {
  const w = h.wide, pair = (f: (s: number) => Sdf): Sdf => { const a = f(1), b = f(-1); return (x, y, z) => (x > 0 ? a(x, y, z) : b(x, y, z)); };
  const skull = join(0.035, ellipsoid([0, 1.672, 0.012], [0.0735 * w, 0.088, 0.0915]), ellipsoid([0, 1.6, -0.022], [0.0555 * w * h.jaw, 0.062, 0.0635]), ellipsoid([0, 1.638, -0.03], [0.064 * w, 0.06, 0.06])), jaw = pair((s) => cone([s * 0.0555 * w * h.jaw, 1.594, 0.0], [s * 0.018, 1.5615, -0.069], 0.0135, 0.0155)), cheek = pair((s) => ellipsoid([s * 0.0445 * w, 1.628, -0.0605], [0.021, 0.0145, 0.018])), brow = pair((s) => cone([s * 0.012, 1.6655, -0.0855], [s * 0.05 * w, 1.6645, -0.0655], 0.0095, 0.0085)), socket = pair((s) => ellipsoid([s * EYE.x, 1.6475, -0.101], [0.0195, 0.0135, 0.0165]));
  const nose = join(0.007, cone([0, 1.662, -0.0855], [0, 1.6215, -0.1025 - 0.004 * h.nose], 0.0062, 0.0084), sphere([0, 1.6168, -0.104 - 0.0045 * h.nose], 0.0088), pair((s) => ellipsoid([s * 0.0108, 1.6135, -0.098], [0.0066, 0.0062, 0.0092]))), nostril = pair((s) => ellipsoid([s * 0.0062, 1.6072, -0.1025], [0.0035, 0.0042, 0.0052]));
  const muzzle = ellipsoid([0, 1.59, -0.072], [0.027, 0.024, 0.0225]), upper = join(0.004, cone([-0.021, 1.5898, -0.0835], [0, 1.5932, -0.0935], 0.0032, 0.0052), cone([0.021, 1.5898, -0.0835], [0, 1.5932, -0.0935], 0.0032, 0.0052)), lower = join(0.004, cone([-0.018, 1.5865, -0.083], [0, 1.5835, -0.0925], 0.003, 0.0058), cone([0.018, 1.5865, -0.083], [0, 1.5835, -0.0925], 0.003, 0.0058)), slit = join(0.002, cone([-0.024, 1.5885, -0.0855], [0, 1.5887, -0.0995], 0.0014, 0.0016), cone([0.024, 1.5885, -0.0855], [0, 1.5887, -0.0995], 0.0014, 0.0016)), chin = ellipsoid([0, 1.5565, -0.0775], [0.0195 * h.jaw, 0.0145, 0.0155]), fold = pair((s) => cone([s * 0.0195, 1.6115, -0.0925], [s * 0.031, 1.585, -0.076], 0.0022, 0.0018));
  const neck = join(0.02, cone([0, 1.585, 0.018], [0, 1.47, 0.014], 0.0525, 0.0585, { dir: [0, 0, 1], k: 0.98 }), pair((s) => cone([s * 0.05, 1.612, 0.018], [s * 0.016, 1.49, -0.036], 0.0085, 0.0085)), ellipsoid([0, 1.535, -0.036], [0.0095, 0.014, 0.0115]));
  const ear = pair((s) => { const o: V = [s * 0.0765 * w, 1.6375, 0.012], shell = ellipsoid(o, [0.0085, 0.0315, 0.0185]), bowl = ellipsoid([o[0] + s * 0.0075, 1.641, 0.0095], [0.0072, 0.0195, 0.0105]); return carve(shell, bowl, 0.004); });
  const lids = pair((s) => { const c: V = [s * EYE.x, EYE.y, EYE.z], b = sphere(c, EYE.r + 0.0021), open = ellipsoid([c[0], c[1] - 0.0004, c[2] - 0.0125], [0.0148, 0.0048, 0.0115]); return carve(b, open, 0.0016); }), balls = pair((s) => sphere([s * EYE.x, EYE.y, EYE.z + 0.0016], EYE.r - 0.0012));
  return (x, y, z) => { let d = skull(x, y, z); d = smin(d, jaw(x, y, z), 0.026); d = smin(d, cheek(x, y, z), 0.024); d = smin(d, brow(x, y, z), 0.018); d = smin(d, muzzle(x, y, z), 0.022); d = smax(d, -socket(x, y, z), 0.014); d = smin(d, nose(x, y, z), 0.0095); d = smin(d, chin(x, y, z), 0.016); d = smin(d, Math.min(upper(x, y, z), lower(x, y, z)), 0.006); d = smax(d, -slit(x, y, z), 0.0025); d = smax(d, -nostril(x, y, z), 0.0022); d = smax(d, -fold(x, y, z), 0.008); d = smin(d, neck(x, y, z), 0.03); d = smin(d, ear(x, y, z), 0.007); d = smin(d, lids(x, y, z), 0.0042); return Math.min(d, balls(x, y, z)); };
}
function head(m: Mesh, u: Uniform, lod: boolean) {
  const f = headSdf(u.head), g = sculpt((x, y, z) => smax(f(x, y, z), 1.472 - y, 0.004), [-0.1, 1.46, -0.14], [0.1, 1.775, 0.12], lod ? 0.0075 : 0.0024, lod ? 420 : 5200), t = u.head.tone;
  m.sculpted(g, 'face', () => [1, 1, 1], { map: (p) => [Math.atan2(p.x, -(p.z - 0.004)) / (Math.PI * 2) + 0.5, (FACE.y1 - p.y) / (FACE.y1 - FACE.y0)], wrapU: true, skin: (p) => mixW(on('chest'), on('head'), sstep(1.485, 1.56, p.y)), shade: () => Math.min(1, 0.96 * t) });
  if (lod) return; const iris = new THREE.Color(u.head.iris);
  for (const s of [1, -1]) { const e = new THREE.SphereGeometry(EYE.r, 26, 18).rotateX(-Math.PI / 2), c: P3 = [s * EYE.x, EYE.y, EYE.z]; const p = e.getAttribute('position'), n = e.getAttribute('normal'), col = m.col.length; m.add(e, 'bakelite', 0xffffff, { at: c, skin: on('head') }); for (let i = 0; i < p.count; i++) { const a = Math.acos(Math.min(1, Math.max(-1, -n.getZ(i)))), k = a < 0.2 ? [0.012, 0.01, 0.01] : a < 0.48 ? [iris.r * (0.7 + a), iris.g * (0.7 + a), iris.b * (0.7 + a)] : a < 0.55 ? [0.05, 0.04, 0.035] : [0.62, 0.53, 0.47]; m.col[col + i * 3] = k[0]; m.col[col + i * 3 + 1] = k[1]; m.col[col + i * 3 + 2] = k[2]; } }
}

// ---- equipment -------------------------------------------------------------------------------
function pouch(m: Mesh, u: Uniform, a: number, y: number, w: number, h: number, d: number, bone = 'hips', color = u.web, cell = u.webCell) {
  const R = [0.166, 0.126], x = Math.sin(a) * (R[0] + d * 0.42), z = -Math.cos(a) * (R[1] + d * 0.42), yaw = -a, c = Math.cos(yaw), s = Math.sin(yaw), at = (lx: number, ly: number, lz: number): P3 => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], skin = on(bone);
  m.add(box(w, h, d, 0.007, 3), cell, color, { at: at(0, 0, 0), rot: [0, yaw, 0], skin }); m.add(box(w * 1.05, h * 0.46, d * 1.07, 0.006, 3), cell, color, { at: at(0, h * 0.29, -0.0008), rot: [0, yaw, 0], skin, shade: () => 0.88 }); m.add(ball(0.0042, 8, 5), cell === 'leather' ? 'steel' : 'brass', cell === 'leather' ? 0x8a8a84 : 0x8a7a48, { at: at(0, h * 0.13, -d * 0.55), skin }); m.add(box(w * 0.2, h * 0.42, 0.003, 0.001), cell, color, { at: at(0, h * 0.02, -d * 0.52), rot: [0, yaw, 0], skin, shade: () => 0.78 });
}
function gear(m: Mesh, u: Uniform, nation: Nation, lod: boolean) {
  const base = torso(u), cell = lod ? 0.012 : 0.0058, H = on('hips');
  const belt: Sdf = (x, y, z) => smax(base(x, y, z) - 0.0042, Math.abs(y - 1.024) - 0.0225, 0.0025); m.sculpted(sculpt(belt, [-0.2, 0.99, -0.16], [0.2, 1.06, 0.165], cell, lod ? 160 : 1500), u.webCell, u.web, { skin: (p) => torsoSkin(new THREE.Vector3(p.x, 1.02, p.z)) });
  const cx = nation === 'uk' ? 0.082 : 0.078, line = (y: number, z: number) => (z > 0 ? (nation === 'de' ? cx * sstep(1.2, 1.46, y) + 0.004 : nation === 'uk' ? cx * Math.abs((y - 1.24) / 0.22) : cx * (0.72 + 0.28 * sstep(1.05, 1.4, y))) : cx), wide = nation === 'uk' ? 0.024 : nation === 'us' ? 0.02 : 0.0135;
  if (nation !== 'ussr') m.sculpted(sculpt((x, y, z) => smax(smax(base(x, y, z) - 0.0056, Math.abs(Math.abs(x) - line(y, z)) - wide, 0.0022), 1.03 - y, 0.003), [-0.14, 1.01, -0.17], [0.14, 1.54, 0.17], cell, lod ? 260 : 2600), u.webCell, u.web, { skin: torsoSkin, shade: () => 0.95 });
  if (lod) { m.add(box(0.24, 0.26, 0.1, 0.02), 'webbing', nation === 'de' ? 0x5c5a44 : nation === 'ussr' ? 0x7d7452 : u.web, { at: [0, nation === 'de' ? 1.0 : 1.28, 0.165], scale: nation === 'de' ? [0.8, 0.6, 0.8] : 1, skin: on(nation === 'de' ? 'hips' : 'chest') }); return; }
  m.add(box(0.05, 0.043, 0.006, 0.002, 2), nation === 'de' || nation === 'ussr' ? 'steel' : 'brass', nation === 'de' ? 0x7c8078 : 0x8a7c50, { at: [0, 1.024, -0.1225 - (u.quilt ? 0.012 : 0)], skin: H, worn: 0.3 });
  const canteen = (a: number, color: number, cup: boolean) => { const x = Math.sin(a) * 0.196, z = -Math.cos(a) * 0.158, f = displace(ellipsoid([0, 0, 0], [0.058, 0.082, 0.036]), (px, py) => (cup && py < -0.02 ? 0.0025 : 0) + folds(px, py, 0, 14, 14, 30) * 0.003); m.sculpted(sculpt(f, [-0.07, -0.1, -0.05], [0.07, 0.1, 0.05], 0.0068, 520).rotateY(-a), 'cloth', color, { at: [x, 0.925, z], skin: H }); m.add(cyl(0.0135, 0.0135, 0.022, 14), 'steel', 0x2c2c2a, { at: [x, 1.012, z], skin: H }); };
  const pack = (c: V, h: V, color: number, bone: string, tris = 1500) => { const f = displace(rbox([0, 0, 0], h, 0.026), (x, y, z) => folds(x, y, z, 11, 11, 33) * 0.008 - 0.003 + sstep(h[1] * 0.12, h[1] * 0.12 + 0.004, y) * (z > 0 ? 0.0045 : 0) - bump(Math.abs(x), h[0] * 0.55, 0.012) * 0.004); m.sculpted(sculpt(f, [-h[0] - 0.02, -h[1] - 0.02, -h[2] - 0.02], [h[0] + 0.02, h[1] + 0.02, h[2] + 0.02], 0.0075, tris), 'webbing', color, { at: [...c] as P3, skin: on(bone) }); for (const s of [-1, 1]) { m.add(box(0.017, h[1] * 1.7, 0.003, 0.001), 'webbing', color, { at: [c[0] + s * h[0] * 0.55, c[1], c[2] + h[2] + 0.004], skin: on(bone), shade: () => 0.72 }); m.add(box(0.022, 0.017, 0.004, 0.001), 'brass', 0x83754a, { at: [c[0] + s * h[0] * 0.55, c[1] - h[1] * 0.25, c[2] + h[2] + 0.007], skin: on(bone) }); } };
  const roll = (y: number, z: number, r: number, half: number, color: number, bone: string) => { const f = displace(cone([-half, 0, 0], [half, 0, 0], r, r), (x, py, pz) => { const a = Math.atan2(py, pz); return Math.sin(a * 1 + Math.hypot(py, pz) * 90) * 0.0015 + folds(x, py, pz, 12, 20, 36) * 0.005 - (bump(Math.abs(x), half * 0.62, 0.012) * 0.0075); }); m.sculpted(sculpt(f, [-half - r - 0.02, -r - 0.02, -r - 0.02], [half + r + 0.02, r + 0.02, r + 0.02], 0.0078, 900), 'cloth', color, { at: [0, y, z], skin: on(bone) }); };
  if (nation === 'us') { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) pouch(m, u, s * (0.33 + i * 0.36), 1.002, 0.05, 0.072, 0.032); canteen(2.35, 0x6b6544, true); pack([0, 1.3, 0.168], [0.118, 0.13, 0.05], u.web, 'chest'); roll(1.445, 0.17, 0.045, 0.13, 0x5f5a3d, 'chest'); m.add(box(0.03, 0.055, 0.016, 0.004, 2), 'webbing', u.web, { at: [0.13, 0.93, -0.118], rot: [0, -0.6, 0], skin: H }); }
  if (nation === 'uk') { for (const s of [-1, 1]) pouch(m, u, s * 0.62, 1.105, 0.098, 0.165, 0.058, 'spine'); canteen(2.2, 0x6f6440, false); pack([0, 1.31, 0.17], [0.125, 0.125, 0.055], u.web, 'chest'); roll(1.455, 0.168, 0.04, 0.13, 0x5c5638, 'chest'); m.sculpted(sculpt(displace(rbox([0, 0, 0], [0.052, 0.085, 0.024], 0.01), (x, y, z) => folds(x, y, z, 12, 12, 38) * 0.004), [-0.07, -0.1, -0.04], [0.07, 0.1, 0.04], 0.0075, 380).rotateY(1.2), 'webbing', u.web, { at: [-0.185, 0.93, 0.04], skin: H }); }
  if (nation === 'ussr') { for (const a of [0.42, -0.42]) pouch(m, u, a, 0.992, 0.088, 0.078, 0.042); canteen(2.2, 0x666043, false); const f = displace(join(0.05, ellipsoid([0, -0.03, 0], [0.135, 0.145, 0.082]), ellipsoid([0, 0.1, -0.012], [0.075, 0.07, 0.05])), (x, y, z) => folds(x, y, z, 9, 6, 40) * 0.014 - 0.004 - bump(y, 0.115, 0.02) * 0.012); m.sculpted(sculpt(f, [-0.17, -0.2, -0.11], [0.17, 0.2, 0.11], 0.0085, 1700), 'cloth', 0x7d7452, { at: [0, 1.3, 0.182], skin: on('chest') }); for (const s of [-1, 1]) m.add(ribbon([[s * 0.075, 1.44, 0.13], [s * 0.088, 1.503, 0.03], [s * 0.1, 1.45, -0.092], [s * 0.118, 1.31, -0.13], [s * 0.15, 1.18, -0.075], [s * 0.15, 1.16, 0.08]], 0.03, 0.004, (i) => [s * 0.3, i < 2 ? 1 : 0.3, i < 1 ? 0.5 : i > 4 ? 0.4 : -0.9], 4), 'webbing', 0x7a7150, { keepUv: true, skin: torsoSkin }); }
  if (nation === 'de') { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pouch(m, u, s * (0.3 + i * 0.27), 0.996, 0.041, 0.068, 0.036); canteen(2.05, 0x54452f, true);
    m.add(cyl(0.052, 0.052, 0.235, 26), 'paint', 0x474d40, { at: [-0.115, 1.0, 0.172], rot: [0, 0.25, 1.22], skin: H }); for (let i = 0; i < 9; i++) m.add(torus(0.0522, 0.0018, Math.PI * 2, 24, 4), 'paint', 0x474d40, { at: [-0.115 + (i - 4) * 0.0185 * -Math.sin(1.22), 1.0 + (i - 4) * 0.0185 * Math.cos(1.22), 0.172], rot: [Math.PI / 2 - 0, 0.25, 0], scale: 0.001, skin: H }); m.add(cyl(0.0545, 0.0545, 0.032, 26), 'paint', 0x474d40, { at: [-0.115 - Math.sin(1.22) * 0.104, 1.0 + Math.cos(1.22) * 0.104, 0.172], rot: [0, 0.25, 1.22], skin: H, shade: () => 1.1 });
    m.sculpted(sculpt(displace(rbox([0, 0, 0], [0.085, 0.085, 0.032], 0.016), (x, y, z) => folds(x, y, z, 11, 11, 42) * 0.007 - 0.002 + (y > -0.01 && z > 0 ? 0.004 : 0)), [-0.11, -0.11, -0.055], [0.11, 0.11, 0.055], 0.0078, 620).rotateY(-0.35), 'cloth', 0x625f45, { at: [0.08, 0.925, 0.158], skin: H }); roll(1.13, 0.168, 0.04, 0.115, 0x5a5c4a, 'spine'); m.add(box(0.13, 0.15, 0.02, 0.005, 2), 'leather', 0x2a211c, { at: [0.165, 0.9, 0.075], rot: [0, 1.15, 0], skin: H }); m.add(cyl(0.013, 0.015, 0.13, 10), 'stock', 0x8a6038, { at: [0.183, 1.03, 0.07], rot: [0.05, 0, 0], skin: H }); }
  // Buttons, epaulettes.
  const nb = nation === 'us' ? 5 : 6, col = nation === 'de' ? 0x6d7168 : 0x5a4a30; for (let i = 0; i < nb; i++) { const y = 1.075 + i * 0.068, z = -0.2; let zz = z; for (let q = 0; q < 60 && base(0.004, y, zz) > 0.002; q++) zz += 0.002; m.add(cyl(0.0068, 0.0068, 0.0032, 12), nation === 'de' ? 'steel' : 'bakelite', col, { at: [0.004, y, zz - 0.002], rot: [Math.PI / 2, 0, 0], skin: torsoSkin(new THREE.Vector3(0, y, zz)) }); }
  if (nation !== 'ussr') for (const s of [-1, 1]) m.add(ribbon([[s * 0.082, 1.4995, 0.01], [s * 0.12, 1.498, 0.006], [s * 0.168, 1.499, 0.004]], 0.034, 0.004, () => [s * 0.25, 1, 0], 3), 'cloth', u.tunic, { keepUv: true, skin: torsoSkin(new THREE.Vector3(s * 0.13, 1.47, 0)), shade: () => 0.86 });
}

/** Orientation of a hand bone (elbow along +Y) expressed in weapon space for a grip. */
export function gripBasis(id: GripId): THREE.Matrix4 { const [x, y, z] = gripAxes(GRIPS[id]); return new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)); }
/** Distant soldiers carry simple built-in hands; close ones get a separate hand per grip (see buildBodyHands). */
function bodyHand(m: Mesh, right: boolean) {
  const id: GripId = right ? 'rifleR' : 'foreL', { geo, hand } = sculptHand(id, 0.0062, 150), g = GRIPS[id], bone = right ? 'handR' : 'handL', at = BONES[B[bone]].at, inv = gripBasis(id).invert().multiply(new THREE.Matrix4().makeTranslation(-g.wrist[0], -g.wrist[1], -g.wrist[2])), tint = handTint(hand), colors: [number, number, number][] = [], p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  for (let i = 0; i < p.count; i++) colors.push(tint([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)])); const find = new Map(colors.map((c, i) => [`${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`, c])), moved = geo.clone().applyMatrix4(new THREE.Matrix4().makeTranslation(...at).multiply(inv)), back = new THREE.Matrix4().makeTranslation(...at).multiply(inv).invert();
  m.sculpted(moved, 'skin', (q) => { const v = new THREE.Vector3(...q).applyMatrix4(back), k = `${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)}`; return find.get(k) ?? tint([v.x, v.y, v.z], [0, 1, 0]); }, { skin: on(bone), density: 0.13 });
}

function body(nation: Nation, lod: boolean): Mesh {
  const u = UNIFORMS[nation], m = new Mesh(), low = 0.9 - u.skirt;
  m.sculpted(sculpt(tunic(u, nation), [-0.24, low - 0.02, -0.18], [0.24, 1.56, 0.18], lod ? 0.015 : 0.0062, lod ? 520 : 6200), 'cloth', u.tunic, { skin: torsoSkin }); collar(m, u, nation, lod);
  for (const s of [1, -1] as const) { const S = s > 0 ? 'R' : 'L'; m.sculpted(sculpt(sleeve(s, u), [s * 0.195 - 0.12, 0.91, -0.1], [s * 0.195 + 0.12, 1.54, 0.1], lod ? 0.015 : 0.0056, lod ? 170 : 2200), 'cloth', u.tunic, { skin: sleeveSkin(S) }); boots(m, u, s, lod); legging(m, u, s, lod); if (lod) bodyHand(m, s > 0); }
  m.sculpted(sculpt(trousers(u, nation), [-0.21, 0.23, -0.15], [0.21, 1.06, 0.15], lod ? 0.016 : 0.0068, lod ? 340 : 3800), 'cloth', u.trousers, { skin: legSkin }); gear(m, u, nation, lod); head(m, u, lod); helmet(m, nation, on('head'), lod); return m;
}

/** First-person arms: one hand per grip, plus its sleeve. Sleeves are tinted per nation at runtime. */
export function buildViewArms(): Model[] {
  return (Object.keys(GRIPS) as GripId[]).map((id) => {
    const M = new Model(`hand-${id}`), { geo, hand } = sculptHand(id, 0.0017, 6400), t = handTint(hand), W = hand.wrist, A = hand.arm; M.part('hand').sculpted(geo, 'skin', t, { density: 0.115 });
    const X = norm(cross(A, [0, 1, 0])), Y = norm(cross(X, A)), P = (d: number): V => add(W, A, d), tubeD = cone(P(0.052), P(0.44), 0.0375, 0.0565), folded: Sdf = displace((x, y, z) => { const d = (x - W[0]) * A[0] + (y - W[1]) * A[1] + (z - W[2]) * A[2]; return smax(smax(tubeD(x, y, z), 0.046 - d, 0.003), d - 0.4, 0.004); }, (x, y, z) => { const q: V = [x - W[0], y - W[1], z - W[2]], d = q[0] * A[0] + q[1] * A[1] + q[2] * A[2], a = Math.atan2(q[0] * X[0] + q[1] * X[1] + q[2] * X[2], q[0] * Y[0] + q[1] * Y[1] + q[2] * Y[2]); return folds(Math.cos(a) * 0.05, d, Math.sin(a) * 0.05, 15, 13, 50) * (0.0025 + sstep(0.08, 0.2, d) * 0.0065) - 0.002 + sstep(0.092, 0.0885, d) * 0.0028 - bump(d, 0.0945, 0.0022) * 0.0016 - bump(d, 0.0515, 0.0016) * 0.0008 + bump(a, 1.2, 0.05) * sstep(0.2, 0.15, d) * 0.0012; });
    // Hollow cuff so the wrist visibly disappears into the sleeve.
    const bore = cone(P(0.03), P(0.075), 0.0338, 0.0325), sl = clip(carve(folded, bore, 0.002), () => -1), lo = [0, 1, 2].map((k) => Math.min(P(0.04)[k], P(0.41)[k]) - 0.075) as unknown as V, hi = [0, 1, 2].map((k) => Math.max(P(0.04)[k], P(0.41)[k]) + 0.075) as unknown as V;
    M.part('sleeve').sculpted(sculpt(sl, lo, hi, 0.0036, 5200), 'cloth', 0xffffff, { density: 0.2 }); const b = add(P(0.07), X, id.endsWith('R') ? 0.0415 : -0.0415); M.part('sleeve').add(ball(0.0062, 12, 8), 'bakelite', 0x8a7a58, { at: [...b] as P3, scale: [0.6, 1, 1] }); return M;
  });
}
export const buildBodyHands = (): Model[] => (Object.keys(GRIPS) as GripId[]).filter((id) => id !== 'magL').map((id) => { const M = new Model(`grip-${id}`), { geo, hand } = sculptHand(id, 0.0027, 1700); M.part('hand').sculpted(geo, 'skin', handTint(hand), { density: 0.12 }); return M; });
export interface SoldierModel { name: string; mesh: Mesh; }
export const buildSoldiers = (): SoldierModel[] => (Object.keys(UNIFORMS) as Nation[]).flatMap((id) => [{ name: id, mesh: body(id, false) }, { name: `${id}-lod`, mesh: body(id, true) }]);
