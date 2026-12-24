import * as THREE from 'three';
import { ball, cyl, ribbon, type Mesh, type P3, type Weights } from './kit';

type Nation = 'us' | 'uk' | 'ussr' | 'de';
interface Shell { a: number; b: number; top: number; base: number; round: number; /** Skirt drop and flare by angle from the front. */ drop: (t: number) => number; out: (t: number) => number; color: number; net?: number; rivets: number[]; rim: number; }
const st = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, D = Math.PI / 180, Z0 = 0.01;

const SHELLS: Record<Nation, Shell> = {
  // Deep pot with a small brim at the front and a gentle flare behind.
  us: { a: 0.113, b: 0.136, top: 1.8, base: 1.722, round: 0.9, drop: (t) => 0.03 + 0.024 * st(20 * D, 75 * D, t), out: (t) => 0.015 - 0.0125 * st(15 * D, 65 * D, t) + 0.0045 * st(120 * D, 180 * D, t), color: 0x4c5134, net: 0x6b6a45, rivets: [], rim: 0.0021 },
  // Shallow bowl with a wide, almost level brim.
  uk: { a: 0.114, b: 0.133, top: 1.792, base: 1.72, round: 0.86, drop: (t) => 0.017 + 0.005 * Math.sin(t) ** 2, out: () => 0.047, color: 0x5a5534, net: 0x71693f, rivets: [], rim: 0.0023 },
  // Smooth round dome with a short, even flare and six rivets.
  ussr: { a: 0.115, b: 0.138, top: 1.803, base: 1.722, round: 0.93, drop: (t) => 0.036 + 0.014 * st(35 * D, 95 * D, t), out: (t) => 0.014 + 0.004 * st(110 * D, 180 * D, t), color: 0x474e33, rivets: [32, 90, 148, 212, 270, 328], rim: 0.0018 },
  // Visor in front, then a sharp step down over the ears into a flared neck guard.
  de: { a: 0.114, b: 0.137, top: 1.797, base: 1.72, round: 0.88, drop: (t) => 0.025 + 0.04 * st(40 * D, 72 * D, t), out: (t) => 0.02 - 0.012 * st(28 * D, 58 * D, t) + 0.026 * st(95 * D, 165 * D, t), color: 0x40453c, rivets: [66, 180, 294], rim: 0.0024 },
};

export function helmet(m: Mesh, nation: Nation, skin: Weights, lod: boolean) {
  // Each army samples its own patch of paint, away from the big chips.
  const spot = { us: [0.34, 0.32], uk: [0.41, 0.45], ussr: [0.34, 0.68], de: [0.4, 0.47] }[nation], S = SHELLS[nation], seg = lod ? 18 : 52, dome = lod ? 5 : 13, skirt = lod ? 2 : 7, w = seg + 1;
  /** Shell point: s 0..1 is the dome, 1..2 the skirt; inset moves it inwards for the liner side. */
  const at = (t: number, s: number, inset = 0): THREE.Vector3 => {
    const ta = Math.abs(((t + Math.PI) % (2 * Math.PI)) - Math.PI), f = Math.min(s, 1) * Math.PI / 2, k = Math.max(0, s - 1), r = Math.sin(f) ** S.round, o = S.out(ta) * k ** 1.6, ra = (S.a - inset) * r + o, rb = (S.b - inset) * r + o;
    return new THREE.Vector3(Math.sin(t) * ra, S.base + (S.top - inset - S.base) * Math.cos(f) ** 0.96 - S.drop(ta) * k, Z0 - Math.cos(t) * rb);
  };
  const shell = (inset: number, flip: boolean) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], rows = dome + skirt;
    for (let j = 0; j <= rows; j++) { const s = j <= dome ? j / dome : 1 + (j - dome) / skirt; for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2, p = at(t, s, inset); pos.push(p.x, p.y, p.z); uv.push(spot[0] + p.x / 0.95, spot[1] + (p.z - Z0) / 0.95); } }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const n = g.getAttribute('normal'); for (let j = 0; j <= rows; j++) { const a = j * w, b = a + seg, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } for (let i = 0; i <= seg; i++) n.setXYZ(i, 0, flip ? -1 : 1, 0); return g;
  };
  // Outward faces must point away from the head; the winding is checked rather than assumed.
  const outer = shell(0, false), n = outer.getAttribute('normal'), p = outer.getAttribute('position'), mid = Math.floor(dome * 0.7) * w + Math.floor(seg / 4), away = n.getX(mid) * p.getX(mid) > 0;
  const o2 = away ? outer : shell(0, true), inner = shell(0.0032, away);
  m.add(o2, 'paint', S.color, { keepUv: true, skin, shade: (q) => 0.9 + 0.12 * st(1.69, 1.78, q.y) }); m.add(inner, 'leather', 0x3a3124, { keepUv: true, skin, shade: () => 0.62 });
  // Rolled edge all the way round.
  const edge = Array.from({ length: seg }, (_, i) => at((i / seg) * Math.PI * 2, 2, 0.0012)), loop = new THREE.CatmullRomCurve3(edge, true);
  m.add(new THREE.TubeGeometry(loop, seg, S.rim, lod ? 4 : 7, true), 'paint', S.color, { skin, shade: () => 1.12, density: 0.6 });
  if (lod) return;
  for (const r of S.rivets) { const t = r * D, q = at(t, 0.985), nrm = new THREE.Vector3(Math.sin(t), 0.12, -Math.cos(t)).normalize(); m.add(ball(1, 9, 6), 'paint', S.color, { at: [q.x + nrm.x * 0.0004, q.y, q.z + nrm.z * 0.0004], scale: [0.0046, 0.0046, 0.0034], rot: [0, -t + Math.PI, 0], skin, shade: () => 1.18 }); }
  // Leather liner band and chinstrap with its buckle.
  const band = Array.from({ length: 33 }, (_, i): P3 => { const t = (i / 32) * Math.PI * 2; return [Math.sin(t) * 0.0905, 1.7 + 0.004 * Math.cos(t), Z0 - Math.cos(t) * 0.109]; }); m.add(ribbon(band, 0.026, 0.002, (i) => band[Math.round(i) % 33].map((v, k) => (k === 1 ? 0 : v - (k === 2 ? Z0 : 0))) as P3), 'leather', 0x6b4a30, { keepUv: true, skin });
  const strap: P3[] = [[0.096, 1.7, -0.004], [0.088, 1.655, -0.016], [0.076, 1.602, -0.034], [0.05, 1.556, -0.062], [0.02, 1.5365, -0.082], [0, 1.5345, -0.086], [-0.02, 1.5365, -0.082], [-0.05, 1.556, -0.062], [-0.076, 1.602, -0.034], [-0.088, 1.655, -0.016], [-0.096, 1.7, -0.004]];
  const web = nation === 'us' || nation === 'uk'; m.add(ribbon(strap, web ? 0.017 : 0.0145, 0.002, (i) => { const q = strap[Math.round(i)]; return [q[0], q[1] - 1.64, q[2] * 0.8 - 0.01]; }, 3), web ? 'webbing' : 'leather', web ? 0x8a8058 : 0x3a281b, { keepUv: true, skin });
  m.add(cyl(0.006, 0.006, 0.003, 4), 'steel', 0x77756a, { at: [-0.082, 1.628, -0.028], rot: [0, 0.3, Math.PI / 2], scale: [1.5, 1, 1.1], skin });
  if (S.net) { // Hessian net: two crossing families of cords hugging the shell.
    const cords = 13; for (const dir of [1, -1]) for (let c = 0; c < cords; c++) { const pts: P3[] = [], ups: P3[] = []; for (let k = 0; k <= 9; k++) { const s = 0.1 + (k / 9) * (nation === 'uk' ? 1.62 : 1.5), t = (c / cords) * Math.PI * 2 + dir * k * 0.13, q = at(t, s, -0.0014), e = at(t, s, 0.02); pts.push([q.x, q.y, q.z]); ups.push([q.x - e.x, q.y - e.y + 0.001, q.z - e.z]); } m.add(ribbon(pts, 0.0033, 0.0018, (i) => ups[Math.round(i)]), 'webbing', S.net, { keepUv: true, skin }); }
    const ring = Array.from({ length: 41 }, (_, i): P3 => { const q = at((i / 40) * Math.PI * 2, nation === 'uk' ? 1.02 : 1.35, -0.0022); return [q.x, q.y, q.z]; }); m.add(ribbon(ring, nation === 'uk' ? 0.006 : 0.013, 0.0022, (i) => { const q = ring[Math.round(i) % 41]; return [q[0], 0, q[2] - Z0]; }), 'webbing', S.net, { keepUv: true, skin, shade: () => 0.85 });
  }
}
