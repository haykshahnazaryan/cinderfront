import type { BufferGeometry } from 'three';
import { GRIPS, type Grip, type GripId } from '../../characters/src/grips';
import { add, bump, clamp01, cone, cross, displace, dot, join, len, mix3, mul, norm, sculpt, smin, sphere, sstep, sub, type Sdf, type V } from './sdf';

/** Phalange lengths and radii in metres: index, middle, ring, little finger. */
const LEN = [[0.043, 0.026, 0.021], [0.047, 0.03, 0.022], [0.044, 0.028, 0.022], [0.035, 0.021, 0.019]], RAD = [0.0091, 0.0094, 0.0089, 0.0078], SPREAD = [0.0305, 0.0102, -0.0098, -0.0285];

export interface Hand { sdf: Sdf; fingers: V[][]; thumb: V[]; wrist: V; arm: V; palm: V; g: Grip; }

/** Builds a hand whose fingers follow the real outline of the object being held. */
export function handSdf(id: GripId): Hand {
  const g = GRIPS[id], rad = Math.PI / 180, W = g.wrist as V, arm = g.forearm as V;
  const on = (s: number, deg: number, out: number): V => { const c = Math.cos(deg * rad), n = Math.sin(deg * rad); return add(add(mul(g.axis as V, s), g.u as V, c * (g.ru + out)), g.v as V, n * (g.rv + out)); };
  const fingers = [0, 1, 2, 3].map((i): V[] => {
    if (i === 0 && g.index) return g.index as unknown as V[];
    const r = RAD[i], s = SPREAD[i], out = [V(on(s, g.start + (i - 1.5) * 3, r + 0.0055))]; let deg = g.start + (i - 1.5) * 3;
    LEN[i].forEach((l, k) => { const h = r + [0.0022, 0.0008, 0.0002][k]; let gone = 0, p = out[out.length - 1]; for (let q = 0; q < 240 && gone < l; q++) { deg += g.wrap; p = on(s * (1 - k * 0.05), deg, h); gone = len(sub(p, out[out.length - 1])); } out.push(p); });
    return out;
  });
  const knuckles = fingers.map((f) => f[0]), mid = mul(knuckles.reduce((a, b) => add(a, b), [0, 0, 0] as V), 0.25), across = norm(sub(knuckles[0], knuckles[3])), palm = norm(sub(cross(across, norm(sub(mid, W))), mul(arm, 0))), toward = dot(palm, mul(mid, -1)) > 0 ? palm : mul(palm, -1);
  const T = g.thumb as unknown as V[], carpal = (i: number) => add(add(W, across, (1.5 - i) * 0.0088), arm, -0.006);
  const digits: Sdf[] = fingers.map((f, i) => { const r = RAD[i]; return join(0.0028, cone(f[0], f[1], r * 1.09, r * 0.98), cone(f[1], f[2], r * 1.0, r * 0.93), cone(f[2], f[3], r * 0.94, r * 0.79), sphere(f[1], r * 1.055), sphere(f[2], r * 0.99)); });
  const thumb = join(0.004, cone(T[0], T[1], 0.0135, 0.0118), cone(T[1], T[2], 0.0112, 0.0101), cone(T[2], T[3], 0.0104, 0.0084), sphere(T[1], 0.0122), sphere(T[2], 0.0109));
  const back = join(0.016, ...knuckles.map((k, i) => cone(add(k, toward, 0.001), carpal(i), 0.0102, 0.0126))), heel = cone(add(carpal(3), toward, 0.0065), add(knuckles[3], toward, 0.0055), 0.0132, 0.0098), thenar = cone(add(mix3(carpal(0), T[0], 0.5), toward, 0.0055), T[1], 0.0168, 0.0112), web = cone(mix3(T[1], T[0], 0.35), mix3(knuckles[0], carpal(0), 0.35), 0.0088, 0.0088);
  const side = norm(sub(across, mul(arm, dot(across, arm)))), wrist = join(0.014, cone(add(W, side, 0.0115), add(add(W, arm, 0.1), side, 0.0135), 0.0184, 0.0245), cone(add(W, side, -0.0115), add(add(W, arm, 0.1), side, -0.0135), 0.0178, 0.0245));
  const palmy: Sdf = (x, y, z) => { let d = back(x, y, z); d = smin(d, heel(x, y, z), 0.014); d = smin(d, thenar(x, y, z), 0.016); d = smin(d, web(x, y, z), 0.016); return smin(d, wrist(x, y, z), 0.02); };
  const bones = knuckles.map((k, i) => join(0.003, sphere(add(k, toward, -0.0046), 0.0084), cone(add(k, toward, -0.0088), add(carpal(i), toward, -0.0118), 0.0021, 0.0017)));
  const raw: Sdf = (x, y, z) => { let f = Infinity; for (const d of digits) f = smin(f, d(x, y, z), 0.0016); let p = palmy(x, y, z); for (const b of bones) p = smin(p, b(x, y, z), 0.0075); return smin(smin(p, f, 0.0085), thumb(x, y, z), 0.008); };
  // Knuckle wrinkles on the outside of each joint.
  const joints = [...fingers.flatMap((f, i) => [[f[1], norm(sub(f[2], f[0])), RAD[i]], [f[2], norm(sub(f[3], f[1])), RAD[i] * 0.9]] as [V, V, number][]), [T[2], norm(sub(T[3], T[1])), 0.0105] as [V, V, number]];
  return { sdf: displace(raw, (x, y, z) => { let h = 0; for (const [c, d, r] of joints) { const p: V = [x - c[0], y - c[1], z - c[2]], l = len(p); if (l > r * 1.7) continue; const t = dot(p, d); h -= (bump(t, 0, 0.0011) + bump(t, 0.0029, 0.0009) * 0.7 + bump(t, -0.0029, 0.0009) * 0.7) * 0.00042; } return h; }), fingers, thumb: T, wrist: W, arm, palm: toward, g };
}
const V = (v: V): V => v;

export type Tint = (p: V, n: V) => [number, number, number];
/** Skin tone by region: flushed knuckles and tips, pale palm, nails, grime in the creases. */
export function handTint(h: Hand): Tint {
  const tips = [...h.fingers.map((f, i) => ({ a: f[2], b: f[3], r: RAD[i] })), { a: h.thumb[2], b: h.thumb[3], r: 0.0098 }], joints = [...h.fingers.flatMap((f) => [f[0], f[1], f[2]]), h.thumb[1], h.thumb[2]];
  return (p, n) => {
    let c: [number, number, number] = [0.78, 0.565, 0.45]; const to = (q: [number, number, number], t: number) => { c = [c[0] + (q[0] - c[0]) * t, c[1] + (q[1] - c[1]) * t, c[2] + (q[2] - c[2]) * t]; };
    const inner = clamp01(dot(n, h.palm)); to([0.83, 0.6, 0.5], inner * 0.5); let red = 0; for (const j of joints) red = Math.max(red, 1 - sstep(0.004, 0.0135, len(sub(p, j)))); to([0.74, 0.42, 0.33], red * 0.5 * (1 - inner * 0.6));
    for (const t of tips) { const ax = norm(sub(t.b, t.a)), out = norm(sub(sub(p, t.b), mul(ax, dot(sub(p, t.b), ax)))), radial = norm(sub(mix3(t.a, t.b, 0.85), mul(ax, dot(mix3(t.a, t.b, 0.85), ax)))), along = dot(sub(p, t.b), ax), up = dot(out, radial); if (len(sub(p, t.b)) < t.r * 1.7) { to([0.78, 0.46, 0.38], 0.25); if (along > -0.0075 && along < t.r * 0.62 && up > 0.74) to([0.93, 0.76, 0.69], 0.75 * sstep(0.74, 0.84, up)); } }
    to([0.4, 0.29, 0.22], 0.1 + 0.16 * clamp01(Math.sin(p[0] * 310 + p[2] * 190) * Math.sin(p[1] * 270 + 1) * 1.5)); return c;
  };
}
export function sculptHand(id: GripId, cell: number, tris: number): { geo: BufferGeometry; hand: Hand } {
  const h = handSdf(id), pts = [...h.fingers.flat(), ...h.thumb, h.wrist, add(h.wrist, h.arm, 0.075)], lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])) - 0.03) as unknown as V, hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) + 0.03) as unknown as V;
  const cut: Sdf = (x, y, z) => Math.max(h.sdf(x, y, z), dot([x - h.wrist[0], y - h.wrist[1], z - h.wrist[2]], h.arm) - 0.068);
  return { geo: sculpt(cut, lo, hi, cell, tris), hand: h };
}
