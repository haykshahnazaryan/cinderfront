import * as THREE from 'three';
import { RATE, ambience, boltCycle, clipPing, distantShot, dryFire, explosion, footstep, gunshot, hitTick, impact, pinPull, reload, ricochet, shellDrop, shout, stingLose, stingStart, stingWin, swish, whiz, type AmbienceId, type ReloadKind, type Samples, type StepSurface, type VoiceKind } from '@cf/audio';
import type { Vec3 } from '@cf/shared/math';
import type { PhysicsWorld } from '@cf/shared/physics';
import { WEAPONS } from '@cf/weapons';
import { renderSting, renderTheme } from './music';

export interface Volumes { master: number; effects: number; music: number; voice: number; ambience: number; }
type Bus = 'effects' | 'music' | 'voice' | 'ambience';

/** Web Audio mixer with HRTF panning, wall occlusion and an indoor/outdoor reverb send. */
export class AudioEngine {
  private ctx: AudioContext | null = null; private master!: GainNode; private readonly bus = {} as Record<Bus, GainNode>; private reverb!: GainNode;
  private readonly cache = new Map<string, AudioBuffer>(); private active = 0; private theme: AudioBufferSourceNode | null = null; private themeBuf: Promise<AudioBuffer> | null = null; private themeOn = false; private bed: AudioBufferSourceNode | null = null; private rumbleAt = 0;
  private readonly ear = new THREE.Vector3(); private vol: Volumes = { master: 0.8, effects: 1, music: 0.6, voice: 0.9, ambience: 0.7 };
  physics: PhysicsWorld | null = null;

  /** Browsers only allow sound after a gesture; safe to call repeatedly. */
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }); const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.18;
      this.master = c.createGain(); this.master.connect(comp).connect(c.destination); for (const b of ['effects', 'music', 'voice', 'ambience'] as Bus[]) { this.bus[b] = c.createGain(); this.bus[b].connect(this.master); }
      const ir = c.createBuffer(2, RATE * 1.5, RATE); for (let q = 0; q < 2; q++) { const d = ir.getChannelData(q); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; lp += (Math.random() * 2 - 1 - lp) * (0.75 - 0.6 * t); d[i] = lp * Math.exp(-t * 7) + (i > 900 && i % 3571 < 3 ? (Math.random() - 0.5) * 0.5 * Math.exp(-t * 6) : 0); } }
      const conv = c.createConvolver(); conv.buffer = ir; this.reverb = c.createGain(); this.reverb.gain.value = 0.25; this.reverb.connect(conv).connect(this.master); this.setVolumes(this.vol);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    if (this.themeOn && !this.theme) void this.playTheme();
  }
  setVolumes(v: Volumes) { this.vol = v; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(v.master, t, 0.05); for (const b of ['effects', 'music', 'voice', 'ambience'] as Bus[]) this.bus[b].gain.setTargetAtTime(v[b] * v[b], t, 0.05); }

  private buf(key: string, make: () => Samples): AudioBuffer { let b = this.cache.get(key); if (!b) { const s = make(); b = this.ctx!.createBuffer(1, s.length, RATE); b.copyToChannel(s, 0); this.cache.set(key, b); } return b; }
  /** Synthesises the sounds a match will need so nothing is generated mid-fight. */
  async preload(weapons: readonly string[], progress: (f: number) => void) {
    if (!this.ctx) return; const jobs: (() => void)[] = [];
    for (const id of new Set(weapons)) { const w = WEAPONS[id]; if (!w || w.category === 'grenade' || w.category === 'melee') continue; for (let v = 0; v < 2; v++) jobs.push(() => this.shotBuf(id, v)); jobs.push(() => this.reloadBuf(id, false), () => this.reloadBuf(id, true)); }
    for (const s of ['snow', 'stone', 'wood', 'metal', 'dirt'] as StepSurface[]) for (let v = 0; v < 4; v++) jobs.push(() => this.buf(`step-${s}-${v}`, () => footstep(s, v)));
    for (const k of ['stone', 'wood', 'metal', 'dirt', 'flesh'] as const) for (let v = 0; v < 2; v++) jobs.push(() => this.buf(`hit-${k}-${v}`, () => impact(k, v)));
    for (const k of ['pain', 'death', 'grenade', 'attack', 'reload'] as VoiceKind[]) for (let v = 0; v < 4; v++) jobs.push(() => this.buf(`v-${k}-${v}`, () => shout(k, v)));
    jobs.push(() => this.buf('boom', () => explosion(3)), () => this.buf('boomFar', () => explosion(5, true)), () => this.buf('far0', () => distantShot(1)), () => this.buf('far1', () => distantShot(2)));
    let last = performance.now(); for (let i = 0; i < jobs.length; i++) { jobs[i](); if (performance.now() - last > 14) { progress(i / jobs.length); await new Promise((r) => setTimeout(r, 0)); last = performance.now(); } } progress(1);
  }
  private shotBuf(id: string, v: number) { const p = WEAPONS[id].sound; return this.buf(`shot-${id}-${v}`, () => gunshot({ ...p, pitch: p.pitch * (0.985 + v * 0.03) }, id.length * 31 + id.charCodeAt(0) + v * 7)); }
  private reloadBuf(id: string, empty: boolean) { const w = WEAPONS[id]; return this.buf(`reload-${id}-${empty}`, () => reload(w.category as ReloadKind, empty ? w.reloadEmpty : w.reload, id.charCodeAt(1) + 3)); }

  listener(cam: THREE.Camera, indoors: number) {
    if (!this.ctx) return; const l = this.ctx.listener, p = cam.position, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), t = this.ctx.currentTime; this.ear.copy(p);
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    this.reverb.gain.setTargetAtTime(0.16 + indoors * 0.3, t, 0.3); this.bus.ambience.gain.setTargetAtTime(this.vol.ambience ** 2 * (1 - indoors * 0.55), t, 0.4);
    if (this.bed && t > this.rumbleAt) { if (this.rumbleAt) { const a = Math.random() * 6.3; this.at(Math.random() < 0.5 ? 'boomFar' : 'far0', { x: p.x + Math.cos(a) * 55, y: 8, z: p.z + Math.sin(a) * 55 }, { gain: 0.35, ref: 40, bus: 'ambience', free: true, rate: 0.7 + Math.random() * 0.3 }); } this.rumbleAt = t + 5 + Math.random() * 13; }
  }
  /** Plays at the listener: own weapon, hit feedback, interface. */
  private flat(b: AudioBuffer, gain = 1, bus: Bus = 'effects', rate = 1, wet = 0.5) { const c = this.ctx!; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(this.bus[bus]); if (wet) { const w = c.createGain(); w.gain.value = wet * gain; s.connect(w).connect(this.reverb); } s.start(); return s; }
  private at(key: string | AudioBuffer, p: Vec3, o: { gain?: number; ref?: number; roll?: number; bus?: Bus; rate?: number; free?: boolean; max?: number } = {}) {
    const c = this.ctx, b = typeof key === 'string' ? this.cache.get(key) : key; if (!c || !b) return;
    const d = Math.hypot(p.x - this.ear.x, p.y - this.ear.y, p.z - this.ear.z); if (d > (o.max ?? 130) || (this.active > 44 && d > 14)) return;
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), pan = new PannerNode(c, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: o.ref ?? 4, rolloffFactor: o.roll ?? 1.1, positionX: p.x, positionY: p.y, positionZ: p.z });
    const blocked = !o.free && this.physics ? !this.physics.clear(this.ear, { x: p.x, y: p.y + 0.3, z: p.z }) : false; f.type = 'lowpass'; f.frequency.value = Math.min(19000, (blocked ? 1500 : 19000) / (1 + d * (blocked ? 0.012 : 0.03)));
    s.buffer = b; s.playbackRate.value = (o.rate ?? 1) * (0.97 + Math.random() * 0.06); g.gain.value = (o.gain ?? 1) * (blocked ? 0.62 : 1); s.connect(f).connect(g).connect(pan).connect(this.bus[o.bus ?? 'effects']); const w = c.createGain(); w.gain.value = 0.35; pan.connect(w).connect(this.reverb);
    this.active++; s.onended = () => { this.active--; pan.disconnect(); w.disconnect(); }; s.start();
  }
  private get ok() { return !!this.ctx && this.ctx.state === 'running'; }
  private v(n: number) { return Math.floor(Math.random() * n); }

  shotOwn(id: string, last: boolean) { if (!this.ok) return; this.flat(this.shotBuf(id, this.v(2)), 0.62, 'effects', 0.98 + Math.random() * 0.04); const cat = WEAPONS[id].category; if (cat === 'bolt' || cat === 'sniper') setTimeout(() => this.ok && this.flat(this.buf('bolt', () => boltCycle(4)), 0.5), 230); if (id === 'm1' && last) this.flat(this.buf('ping', clipPing), 0.7); setTimeout(() => this.ok && this.flat(this.buf('shell', () => shellDrop(2)), 0.5, 'effects', 0.9 + Math.random() * 0.3), 420 + Math.random() * 200); }
  shotAt(id: string, p: Vec3) { if (!this.ok) return; const d = Math.hypot(p.x - this.ear.x, p.z - this.ear.z); if (d > 62) this.at(`far${this.v(2)}`, p, { ref: 14, gain: 0.9 }); else this.at(this.shotBuf(id, this.v(2)), p, { ref: 7, gain: 0.95 }); }
  passBy(p: Vec3) { if (this.ok) this.at(this.buf(`whiz${this.v(3)}`, () => whiz(this.v(9) + 1)), p, { ref: 1.5, free: true }); }
  reloadOwn(id: string, empty: boolean) { return this.ok ? this.flat(this.reloadBuf(id, empty), 0.55) : null; }
  reloadAt(id: string, p: Vec3) { if (this.ok) this.at(this.reloadBuf(id, false), p, { ref: 1.6, max: 25 }); }
  dry() { if (this.ok) this.flat(this.buf('dry', dryFire), 0.6); }
  draw() { if (this.ok) this.flat(this.buf('hit-wood-0', () => impact('wood', 0)), 0.16, 'effects', 1.7); }
  throwOwn() { if (!this.ok) return; this.flat(this.buf('pin', pinPull), 0.6); this.flat(this.buf('swish', () => swish(2)), 0.4); }
  swing(p: Vec3 | null) { if (!this.ok) return; const b = this.buf('swish', () => swish(2)); if (p) this.at(b, p, { ref: 1.5 }); else this.flat(b, 0.6); }
  step(s: StepSurface, p: Vec3 | null, speed: number) { if (!this.ok) return; const b = this.buf(`step-${s}-${this.v(4)}`, () => footstep(s, this.v(4))), g = 0.35 + Math.min(1, speed / 6.5) * 0.5; if (p) this.at(b, p, { ref: 2.2, gain: g, roll: 1.4, max: 34 }); else this.flat(b, g * 0.42, 'effects', 0.95 + Math.random() * 0.1, 0.3); }
  land(speed: number) { if (this.ok) this.flat(this.buf('hit-flesh-0', () => impact('flesh', 0)), Math.min(0.8, speed / 12), 'effects', 0.7); }
  impactAt(k: 'stone' | 'wood' | 'metal' | 'dirt' | 'flesh', p: Vec3) { if (!this.ok) return; this.at(this.buf(`hit-${k}-${this.v(2)}`, () => impact(k, 0)), p, { ref: 2.4, max: 45 }); if ((k === 'metal' || k === 'stone') && Math.random() < 0.16) this.at(this.buf('ric', () => ricochet(3)), p, { ref: 3 }); }
  explosionAt(p: Vec3) { if (!this.ok) return; const d = Math.hypot(p.x - this.ear.x, p.z - this.ear.z); this.at(d > 48 ? 'boomFar' : 'boom', p, { ref: 11, gain: 1.4 }); }
  shoutAt(kind: VoiceKind, id: number, p: Vec3) { if (this.ok) this.at(this.buf(`v-${kind}-${id % 4}`, () => shout(kind, id % 4)), p, { ref: 3.4, bus: 'voice', max: 55, rate: 0.95 + (id % 7) * 0.016 }); }
  hurtOwn(id: number) { if (this.ok) this.flat(this.buf(`v-pain-${id % 4}`, () => shout('pain', id % 4)), 0.4, 'voice'); }
  hit(head: boolean) { if (this.ok) this.flat(this.buf(`tick-${head}`, () => hitTick(head)), 0.5, 'effects', 1, 0); }
  click() { if (this.ok) this.flat(this.buf('dry', dryFire), 0.3, 'effects', 1.4, 0); }
  async sting(kind: 'start' | 'win' | 'lose') { if (!this.ctx) return; const k = `sting-${kind}`; let b = this.cache.get(k); if (!b) { b = await renderSting(kind === 'start' ? stingStart : kind === 'win' ? stingWin : stingLose); this.cache.set(k, b); } if (this.ok) this.flat(b, 0.9, 'music', 1, 0); }

  async playTheme() {
    this.themeOn = true; if (!this.ctx || this.theme) return; const b = await (this.themeBuf ??= renderTheme()); if (!this.themeOn || this.theme) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, this.ctx.currentTime); g.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 2.5); s.connect(g).connect(this.bus.music); s.start(); (s as unknown as { g: GainNode }).g = g; this.theme = s;
  }
  stopTheme() { this.themeOn = false; const s = this.theme; if (!s || !this.ctx) return; this.theme = null; (s as unknown as { g: GainNode }).g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); s.stop(this.ctx.currentTime + 2.5); }
  startAmbience(id: AmbienceId) { this.stopAmbience(); if (!this.ctx) return; const s = this.ctx.createBufferSource(); s.buffer = this.buf(`amb-${id}`, () => ambience(id)); s.loop = true; s.connect(this.bus.ambience); s.start(); this.bed = s; this.rumbleAt = 0; }
  stopAmbience() { this.bed?.stop(); this.bed = null; }
}
