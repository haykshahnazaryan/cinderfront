/** Tiny offline DSP toolkit. Every function returns mono samples in -1..1 with no external assets. */
export const RATE = 44100;
export type Samples = Float32Array<ArrayBuffer>;
export const buffer = (seconds: number): Samples => new Float32Array(Math.ceil(seconds * RATE));

export class Noise { private s: number; constructor(seed: number) { this.s = (seed * 1103515245 + 12345) >>> 0 || 1; } next() { let x = this.s; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 2147483648 - 1; } }

/** Two-pole state-variable filter with a time-varying cutoff. */
export class Filter {
  private lo = 0; private band = 0;
  constructor(private readonly mode: 'low' | 'high' | 'band', private readonly q = 0.8) {}
  run(x: number, freq: number): number {
    const f = 2 * Math.sin(Math.PI * Math.min(freq, RATE / 6.5) / RATE);
    this.lo += f * this.band; const hi = x - this.lo - this.band / this.q; this.band += f * hi;
    return this.mode === 'low' ? this.lo : this.mode === 'high' ? hi : this.band;
  }
}
export const mixInto = (out: Samples, add: Samples, at = 0, gain = 1) => { const o = Math.round(at * RATE); for (let i = 0; i < add.length && i + o < out.length; i++) out[i + o] += add[i] * gain; return out; };
/** Soft-clips and scales to a peak, with a short fade so loops and tails never click. */
export function finish(b: Samples, peak = 0.9, drive = 1, fade = 0.012): Samples {
  let m = 1e-6; for (let i = 0; i < b.length; i++) { b[i] = Math.tanh(b[i] * drive); m = Math.max(m, Math.abs(b[i])); }
  const f = Math.floor(fade * RATE); for (let i = 0; i < b.length; i++) b[i] *= (peak / m) * Math.min(1, (b.length - i) / f);
  return b;
}
export const make = (seconds: number, fn: (t: number, i: number) => number): Samples => { const b = buffer(seconds); for (let i = 0; i < b.length; i++) b[i] = fn(i / RATE, i); return b; };
/** Crossfades the end of a texture into its start for seamless looping. */
export function loopable(b: Samples, overlap = 1): Samples { const n = Math.floor(overlap * RATE), out = b.slice(0, b.length - n) as Samples; for (let i = 0; i < n; i++) { const t = i / n; out[i] = b[i] * Math.sqrt(t) + b[b.length - n + i] * Math.sqrt(1 - t); } return out; }
