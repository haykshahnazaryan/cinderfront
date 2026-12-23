import { BEATS, BPM, basses, freq, horn, snare, strings, timpani, type Note } from '@cf/audio';

const RATE = 44100, beat = 60 / BPM;
function hall(ctx: BaseAudioContext, seconds: number) { const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; lp += (Math.random() * 2 - 1 - lp) * (0.6 - t * 0.45); d[i] = lp * (1 - t) ** 2.6; } } const n = ctx.createConvolver(); n.buffer = b; return n; }

function ensemble(ctx: BaseAudioContext, out: AudioNode, notes: Note[], o: { gain: number; voices: number; spread: number; cutoff: number; attack: number; release: number; pan: number; vibrato: number; swell?: boolean }, bps = beat) {
  for (const [p, at, len] of notes) {
    const t = at * bps + 0.02, end = t + len * bps, f = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner();
    f.type = 'lowpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(o.cutoff * 0.5, t); f.frequency.linearRampToValueAtTime(o.cutoff, t + Math.min(o.attack * 2.4, len * bps * 0.6)); f.frequency.linearRampToValueAtTime(o.cutoff * 0.55, end);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain * (o.swell ? 0.75 : 1), t + o.attack); if (o.swell) g.gain.linearRampToValueAtTime(o.gain, t + len * bps * 0.55); g.gain.setTargetAtTime(0, end - o.release * 0.4, o.release * 0.4); pan.pan.value = o.pan;
    const lfo = ctx.createOscillator(), depth = ctx.createGain(); lfo.frequency.value = 4.9 + (p % 5) * 0.16; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(o.vibrato, t + 0.5); lfo.connect(depth); lfo.start(t); lfo.stop(end + 1);
    for (let i = 0; i < o.voices; i++) { const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = freq(p); s.detune.value = (i - (o.voices - 1) / 2) * o.spread + ((p * 7 + i * 13) % 5) - 2; depth.connect(s.detune); s.connect(f); s.start(t); s.stop(end + 1); }
    f.connect(g).connect(pan).connect(out);
  }
}
function drums(ctx: BaseAudioContext, out: AudioNode, notes: Note[], gain: number, bps = beat) {
  for (const [p, at, len] of notes) { const t = at * bps + 0.02, o = ctx.createOscillator(), g = ctx.createGain(), f = freq(p); o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * (len < 1 ? 0.7 : 1), t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 1.5); o.connect(g).connect(out); o.start(t); o.stop(t + 1.6); }
}
function snares(ctx: BaseAudioContext, out: AudioNode, from: number, to: number, gain: number) {
  const n = ctx.createBuffer(1, RATE * 0.25, RATE), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / RATE) * 26);
  for (let bar = from; bar < to; bar++) for (const [b, v] of snare) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = n; f.type = 'bandpass'; f.frequency.value = 2300; f.Q.value = 0.5; g.gain.value = v * gain * (0.6 + (0.4 * (bar - from)) / (to - from)); s.connect(f).connect(g).connect(out); s.start((bar * 4 + b) * beat + 0.02); }
}
function master(ctx: OfflineAudioContext) { const bus = ctx.createGain(), wet = ctx.createGain(), h = hall(ctx, 3.2), comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; wet.gain.value = 0.55; bus.connect(comp); bus.connect(h).connect(wet).connect(comp); comp.connect(ctx.destination); return bus; }

/** Renders the menu theme off the main thread, then folds the reverb tail back over the loop point. */
export async function renderTheme(): Promise<AudioBuffer> {
  const loop = Math.round(BEATS * beat * RATE), ctx = new OfflineAudioContext(2, loop + RATE * 4, RATE), bus = master(ctx);
  ensemble(ctx, bus, strings, { gain: 0.05, voices: 5, spread: 7, cutoff: 1500, attack: 0.7, release: 1.1, pan: -0.25, vibrato: 7, swell: true });
  ensemble(ctx, bus, basses, { gain: 0.13, voices: 3, spread: 5, cutoff: 420, attack: 0.35, release: 0.9, pan: 0.2, vibrato: 3, swell: true });
  ensemble(ctx, bus, horn, { gain: 0.1, voices: 2, spread: 5, cutoff: 1150, attack: 0.09, release: 0.35, pan: 0.15, vibrato: 5 });
  drums(ctx, bus, timpani, 0.5); snares(ctx, bus, 4, 16, 0.2);
  const full = await ctx.startRendering(), out = new AudioBuffer({ length: loop, numberOfChannels: 2, sampleRate: RATE });
  for (let c = 0; c < 2; c++) { const a = full.getChannelData(c), b = out.getChannelData(c); b.set(a.subarray(0, loop)); for (let i = loop; i < a.length; i++) b[i - loop] += a[i]; }
  return out;
}
export async function renderSting(notes: Note[]): Promise<AudioBuffer> {
  const bps = 0.44, len = Math.max(...notes.map((n) => n[1] + n[2])) * bps + 2.6, ctx = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE), bus = master(ctx);
  ensemble(ctx, bus, notes, { gain: 0.15, voices: 3, spread: 6, cutoff: 1700, attack: 0.04, release: 0.5, pan: 0, vibrato: 4 }, bps); drums(ctx, bus, [[38, notes[notes.length - 1][1], 1]], 0.6, bps);
  return ctx.startRendering();
}
