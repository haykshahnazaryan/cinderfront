import type { SoundProfile } from '@cf/weapons';
import { Filter, Noise, buffer, finish, loopable, make, mixInto, type Samples } from './dsp';

const exp = (t: number, k: number) => Math.exp(-t * k);

/** Gunshot: supersonic crack, chest-level thump, mechanical clack and a rolling tail. */
export function gunshot(p: SoundProfile, seed: number): Samples {
  const n = new Noise(seed), hp = new Filter('high'), body = new Filter('low', 1.1), tail = new Filter('low', 0.7), mech = new Filter('band', 6); let ph = 0;
  return finish(make(0.55 + 0.75 * p.tail, (t) => {
    const w = n.next(), crack = hp.run(w, 2400 * p.pitch) * exp(t, 95) * 1.5 * p.crack, thump = body.run(w, 260 + 1900 * p.pitch * exp(t, 42)) * exp(t, 17 / p.body) * 2.4;
    ph += (2 * Math.PI * (48 + 110 * p.pitch * exp(t, 34))) / 44100; const boom = Math.sin(ph) * exp(t, 15 / p.body) * 1.1 * p.body;
    const roll = tail.run(w, 190 + 850 * exp(t, 5)) * exp(t, 5.2 / p.tail) * 0.55 * p.tail * (0.75 + 0.25 * Math.sin(t * 41)), tick = mech.run(w, 3100) * (exp(Math.abs(t - 0.052), 210) + 0.6 * exp(Math.abs(t - 0.083), 230)) * p.clack * 0.6;
    return crack + thump + boom + roll + tick;
  }), 0.95, 1.7);
}
/** Same report heard from far away: no crack, long low rumble. */
export const distantShot = (seed: number): Samples => { const n = new Noise(seed), f = new Filter('low', 0.7), g = new Filter('low', 0.7); return finish(make(1.5, (t) => g.run(f.run(n.next(), 700 * exp(t, 4) + 120), 900) * (exp(t, 13) + 0.45 * exp(Math.max(0, t - 0.16), 5) * (t > 0.16 ? 1 : 0)) * 3), 0.8, 1.2); };

export function explosion(seed: number, far = false): Samples {
  const n = new Noise(seed), low = new Filter('low', 0.9), rub = new Filter('band', 1.4); let ph = 0;
  return finish(make(far ? 3.2 : 2.6, (t) => {
    const w = n.next(); ph += (2 * Math.PI * (30 + 78 * exp(t, 9))) / 44100;
    const debris = far ? 0 : rub.run(w, 1500 + 900 * Math.sin(t * 37)) * exp(Math.max(0, t - 0.25), 3.2) * (t > 0.2 ? 0.16 : 0) * (0.5 + 0.5 * Math.sin(t * 90 + Math.sin(t * 23) * 4));
    return Math.sin(ph) * exp(t, 3.2) * 1.5 + low.run(w, (far ? 260 : 2600) * exp(t, 5) + 85) * exp(t, 2.6) * 2.6 + debris + (far ? 0 : w * exp(t, 60) * 0.9);
  }), 0.98, 2);
}

const click = (f: number, k: number, q: number, seed: number, len = 0.09) => { const n = new Noise(seed), b = new Filter('band', q), c = new Filter('band', q * 1.4); return make(len, (t) => { const w = n.next() * exp(t, k); return b.run(w, f) + c.run(w, f * 1.83) * 0.7; }); };
export type ReloadKind = 'bolt' | 'semi' | 'smg' | 'lmg' | 'pistol' | 'sniper';
/** Reload: release, magazine out, magazine seated, action closed; spread across the reload time. */
export function reload(kind: ReloadKind, seconds: number, seed: number): Samples {
  const b = buffer(seconds), heavy = kind === 'lmg' ? 0.72 : kind === 'pistol' ? 1.3 : 1, slide = (at: number, len: number, g: number) => { const n = new Noise(seed + at * 99), f = new Filter('band', 1.6); mixInto(b, make(len, (t) => f.run(n.next(), 1500 * heavy + 1400 * (t / len)) * Math.sin((t / len) * Math.PI)), at * seconds, g); };
  mixInto(b, click(2300 * heavy, 70, 5, seed), 0.1 * seconds, 1.1); slide(0.16, 0.2, 0.35); mixInto(b, click(900 * heavy, 45, 3, seed + 1, 0.14), 0.27 * seconds, 1);
  slide(0.5, 0.16, 0.3); mixInto(b, click(1250 * heavy, 48, 3.4, seed + 2, 0.13), 0.6 * seconds, 1.7); mixInto(b, click(2700 * heavy, 85, 6, seed + 3), 0.615 * seconds, 1);
  slide(0.74, 0.12, 0.45); mixInto(b, click(1900 * heavy, 60, 5, seed + 4), 0.79 * seconds, 1.2); mixInto(b, click(1500 * heavy, 52, 4, seed + 5, 0.13), 0.86 * seconds, 1.9);
  return finish(b, 0.75);
}
export function boltCycle(seed: number): Samples { const b = buffer(0.75); [[0.02, 2600, 0.8], [0.13, 1400, 1.2], [0.44, 1700, 1], [0.54, 2300, 1.3]].forEach(([at, f, g], i) => mixInto(b, click(f, 62, 5, seed + i), at, g)); return finish(b, 0.6); }
export const dryFire = () => finish(click(3200, 90, 6, 5), 0.45);
export const clipPing = () => finish(make(0.6, (t) => (Math.sin(t * 2 * Math.PI * 3560) + 0.6 * Math.sin(t * 2 * Math.PI * 5870) + 0.3 * Math.sin(t * 2 * Math.PI * 8120)) * exp(t, 9) * Math.min(1, t * 900)), 0.38);
export const shellDrop = (seed: number) => { const b = buffer(0.5), n = new Noise(seed); [0, 0.11, 0.18, 0.23].forEach((at, i) => mixInto(b, make(0.1, (t) => Math.sin(t * 2 * Math.PI * (4200 + n.next() * 40 + i * 260)) * exp(t, 62)), at, 0.9 ** (i * 4))); return finish(b, 0.16); };
export const pinPull = () => { const b = buffer(0.4); mixInto(b, click(4200, 60, 9, 3), 0, 1); mixInto(b, click(2600, 50, 6, 4), 0.12, 0.8); return finish(b, 0.4); };
export const swish = (seed: number) => { const n = new Noise(seed), f = new Filter('band', 1.3); return finish(make(0.26, (t) => f.run(n.next(), 500 + 2600 * Math.sin((t / 0.26) * Math.PI)) * Math.sin((t / 0.26) * Math.PI) ** 2), 0.5); };
/** Bullet passing close by. */
export const whiz = (seed: number) => { const n = new Noise(seed), f = new Filter('band', 7), g = new Filter('high'); return finish(make(0.24, (t) => { const w = n.next(); return f.run(w, 3600 - 9500 * t) * Math.sin((t / 0.24) * Math.PI) ** 2 * 2 + g.run(w, 5000) * exp(Math.abs(t - 0.08), 160) * 0.8; }), 0.5); };

export type StepSurface = 'snow' | 'stone' | 'wood' | 'metal' | 'dirt';
export function footstep(s: StepSurface, seed: number): Samples {
  const n = new Noise(seed * 7 + 1), a = new Filter('band', 1.2), l = new Filter('low', 1), v = 0.9 + ((seed * 37) % 10) / 45;
  if (s === 'snow') return finish(make(0.26, (t) => { const w = n.next(), g = Math.abs(n.next()) > 0.72 ? 1 : 0.22; return a.run(w * g, 2100 * v + 700 * Math.sin(t * 60)) * Math.sin(Math.min(1, t / 0.24) * Math.PI) * 1.3 + l.run(w, 260) * exp(t, 28); }), 0.42);
  if (s === 'wood') { let p = 0; return finish(make(0.24, (t) => { p += (2 * Math.PI * (92 * v + 70 * exp(t, 60))) / 44100; return Math.sin(p) * exp(t, 26) * 1.4 + a.run(n.next(), 850 * v) * exp(t, 46); }), 0.46); }
  if (s === 'metal') return finish(make(0.38, (t) => (Math.sin(t * 2 * Math.PI * 412 * v) + 0.6 * Math.sin(t * 2 * Math.PI * 1093 * v) + 0.4 * Math.sin(t * 2 * Math.PI * 1762 * v)) * exp(t, 15) * 0.5 + a.run(n.next(), 1800) * exp(t, 60)), 0.4);
  if (s === 'dirt') return finish(make(0.2, (t) => { const w = n.next(); return l.run(w, 420 * v) * exp(t, 26) * 1.6 + a.run(w, 1500) * exp(t, 40) * 0.4; }), 0.4);
  return finish(make(0.19, (t) => { const w = n.next(); return a.run(w, 1500 * v) * exp(t, 62) * 1.5 + l.run(w, 330) * exp(t, 38) + a.run(w, 2600) * exp(Math.abs(t - 0.055), 120) * 0.5; }), 0.42);
}
export function impact(k: 'stone' | 'wood' | 'metal' | 'dirt' | 'flesh', seed: number): Samples {
  const n = new Noise(seed + 9), a = new Filter('band', k === 'metal' ? 9 : 2), l = new Filter('low', 1);
  if (k === 'metal') { const f = 1900 + ((seed * 311) % 900); return finish(make(0.4, (t) => Math.sin(t * 2 * Math.PI * f) * exp(t, 16) * 0.6 + Math.sin(t * 2 * Math.PI * f * 2.41) * exp(t, 24) * 0.4 + a.run(n.next(), 3000) * exp(t, 80)), 0.5); }
  if (k === 'flesh') return finish(make(0.16, (t) => l.run(n.next(), 520) * exp(t, 34) * 2), 0.55);
  const f = k === 'wood' ? 900 : k === 'dirt' ? 480 : 2100; return finish(make(0.24, (t) => { const w = n.next(); return a.run(w, f) * exp(t, 38) * 1.6 + l.run(w, 700) * exp(t, 30); }), 0.5);
}
export const ricochet = (seed: number) => { let p = 0; return finish(make(0.55, (t) => { p += (2 * Math.PI * (2900 - 2600 * t + ((seed * 97) % 500))) / 44100; return Math.sin(p + Math.sin(p * 0.51) * 1.4) * exp(t, 6.5) * Math.min(1, t * 60); }), 0.26); };
export const hitTick = (head: boolean) => finish(make(0.09, (t) => (Math.sin(t * 2 * Math.PI * (head ? 1900 : 1150)) + 0.4 * Math.sin(t * 2 * Math.PI * (head ? 2850 : 1720))) * exp(t, 58)), 0.4);

/** Formant voice: a buzzing glottal source shaped by moving vowel resonances. No recordings involved. */
type Vowel = [number, number, number];
const V: Record<string, Vowel> = { a: [730, 1090, 2440], o: [570, 840, 2410], e: [530, 1840, 2480], i: [300, 2200, 2950], u: [320, 870, 2240], r: [420, 1250, 1650] };
function voice(syl: { v: string; to?: string; t: number; f0: number; f1: number; hiss?: number }[], pitch: number, seed: number, rasp: number): Samples {
  const total = syl.reduce((s, x) => s + x.t, 0) + 0.08, out = buffer(total), n = new Noise(seed); let at = 0, ph = 0;
  const F = [new Filter('band', 7), new Filter('band', 9), new Filter('band', 9)], h = new Filter('high');
  for (const s of syl) {
    const N = Math.floor(s.t * 44100), o = Math.floor(at * 44100), A = V[s.v], B = V[s.to ?? s.v];
    for (let i = 0; i < N; i++) { const k = i / N, f0 = (s.f0 + (s.f1 - s.f0) * k) * pitch * (1 + n.next() * 0.02 * rasp); ph += f0 / 44100; const p = ph % 1, w = n.next(), src = (p < 0.58 ? 3 * (p / 0.58) ** 2 - 2 * (p / 0.58) ** 3 : 0) * 1.6 - 0.6 + w * 0.22 * rasp, env = Math.min(1, k * 9) * Math.min(1, (1 - k) * 5); let y = 0; for (let q = 0; q < 3; q++) y += F[q].run(src, A[q] + (B[q] - A[q]) * k) * [1, 0.75, 0.4][q]; out[o + i] = y * env + h.run(w, 3500) * (s.hiss ?? 0) * exp(k, 7); }
    at += s.t;
  }
  return finish(out, 0.8, 1.6);
}
export type VoiceKind = 'pain' | 'death' | 'grenade' | 'attack' | 'reload';
export function shout(kind: VoiceKind, variant: number): Samples {
  const p = [0.88, 1, 1.13, 0.95][variant % 4], s = variant * 13 + 5;
  if (kind === 'pain') return voice([{ v: variant % 2 ? 'a' : 'o', to: 'r', t: 0.26, f0: 215, f1: 135 }], p, s, 1.6);
  if (kind === 'death') return voice([{ v: 'a', to: 'o', t: 0.34, f0: 245, f1: 180 }, { v: 'o', to: 'u', t: 0.55, f0: 175, f1: 78 }], p, s, 2.2);
  if (kind === 'grenade') return voice([{ v: 'r', to: 'e', t: 0.16, f0: 185, f1: 235, hiss: 0.25 }, { v: 'e', to: 'i', t: 0.24, f0: 255, f1: 235 }, { v: 'a', to: 'e', t: 0.24, f0: 215, f1: 150 }], p, s, 1);
  if (kind === 'reload') return voice([{ v: 'r', to: 'i', t: 0.14, f0: 160, f1: 170 }, { v: 'o', to: 'u', t: 0.24, f0: 185, f1: 170, hiss: 0.1 }, { v: 'i', t: 0.12, f0: 160, f1: 130 }], p, s, 0.8);
  return voice([{ v: 'o', to: 'e', t: 0.18, f0: 170, f1: 225, hiss: 0.2 }, { v: 'a', t: 0.36, f0: 235, f1: 170 }], p, s, 1.2);
}

export type AmbienceId = 'winterCity' | 'countryside' | 'dyingCity';
/** Seamless background bed: wind everywhere, plus crackling fire, or insects and birdsong. */
export function ambience(id: AmbienceId): Samples {
  const n = new Noise(77), w1 = new Filter('band', 1.1), w2 = new Filter('low', 0.8), c = new Filter('band', 4), hiss = new Filter('high'); let spark = 0, bird = 0, bp = 0, bf = 3000;
  const b = make(13, (t) => {
    const w = n.next(), g = 0.55 + 0.3 * Math.sin(t * 0.71) + 0.2 * Math.sin(t * 1.93 + 1); let y = 0;
    if (id === 'countryside') {
      y = w1.run(w, 520 + 160 * g) * 0.12 * g + hiss.run(w, 4500) * 0.012 * (0.6 + 0.4 * Math.sin(t * 38 * Math.PI)) * (Math.sin(t * 0.9) > 0 ? 1 : 0.3);
      if (bird <= 0 && Math.abs(n.next()) > 0.99994) { bird = 0.5; bf = 2700 + Math.abs(n.next()) * 1900; }
      if (bird > 0) { bird -= 1 / 44100; const k = 0.5 - bird; bp += (2 * Math.PI * (bf + 620 * Math.sin(k * 62) * Math.sin(k * 9))) / 44100; y += Math.sin(bp) * 0.05 * Math.max(0, Math.sin(k * 44)) * Math.sin(k * 2 * Math.PI); }
    } else {
      y = w1.run(w, (id === 'winterCity' ? 430 : 260) + 240 * g) * 0.32 * g + w2.run(w, 120) * 0.5;
      if (id === 'winterCity') y += c.run(w, 1150 + 260 * Math.sin(t * 0.83)) * 0.045 * Math.max(0, Math.sin(t * 0.52)) ** 2;
      else { if (Math.abs(n.next()) > 0.9996) spark = 1; spark *= 0.992; y += c.run(w * spark, 2600) * 0.5; }
    }
    return y;
  });
  return finish(loopable(b, 1.5), 0.5, 1, 0.0001);
}
