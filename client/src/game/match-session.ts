import * as THREE from 'three';
import { NATIONS, type Nation } from '@cf/characters';
import type { StepSurface } from '@cf/audio';
import { hitPlayer, spreadDir } from '@cf/shared/combat';
import { STEP } from '@cf/shared/constants';
import { Btn, type InputCmd } from '@cf/shared/input';
import { clamp, lerp, wrapAngle, type Vec3 } from '@cf/shared/math';
import { eyeHeight } from '@cf/shared/movement';
import { PF, decodeSnapshot, type FxEvent, type LoadoutRequest, type MatchState, type NetSelf, type PublicConfig, type RosterEntry, type Welcome } from '@cf/shared/protocol';
import { SLOT, currentWeapon, spreadOf, type SimEvent } from '@cf/shared/weapon-sim';
import { WEAPONS, WEAPON_IDS } from '@cf/weapons';
import { SoldierView } from './entities/soldier';
import { ViewModel, viewFov } from './entities/viewmodel';
import { cropSprite, SPR } from './fx/sprites';
import { surfaceKind } from './fx/effects';
import type { Game, LoadedWorld } from './game';
import { ServerClock, Track } from './net/interpolation';
import { Predictor } from './net/prediction';
import type { Transport } from './net/transport';
import { QUALITY } from './render/quality';
import type { CompassMark, HudState } from './ui/bridge';

interface Remote { track: Track; view: SoldierView; seen: number; }
interface Corpse { view: SoldierView; t: number; }
const DOWN = { x: 0, y: -1, z: 0 };

/** One connected match on the client: applies server messages, predicts the player, draws everyone else. */
export class MatchSession {
  active = false; selfId = 0; roomId = ''; config!: PublicConfig; state!: MatchState;
  roster = new Map<number, RosterEntry>();
  readonly clock = new ServerClock(); predictor: Predictor | null = null;
  private world: LoadedWorld | null = null; private vm: ViewModel | null = null; private self: NetSelf | null = null;
  private readonly remotes = new Map<number, Remote>(); private corpses: Corpse[] = []; private readonly nades = new Map<number, { o: THREE.Object3D; to: THREE.Vector3 }>();
  private readonly events: SimEvent[] = []; private out: InputCmd[] = []; private seq = 0; private acc = 0; private alive = false; private deadAt = 0; private killer = 0;
  private readonly prev = new THREE.Vector3(); private eye = 1.64; private stepDist = 0; private recoilDebt = 0; private roll = 0; private hudT = 0; private indoor = 0; private sky = 1; private skyT = 0; private sunlit = 1; private readonly sunDir = new THREE.Vector3(0, 1, 0); private bobT = 0;
  private readonly free = { pos: new THREE.Vector3(0, 8, 0), target: 0 }; private readonly marks = new Map<string, THREE.Sprite>(); private readonly friend: THREE.SpriteMaterial; private readonly tags = new Map<number, THREE.Sprite>(); private readonly charges = new Map<string, THREE.Object3D>();
  private reloadSound: AudioBufferSourceNode | null = null; private aimName = ''; private aimTeam: HudState['aimTeam'] = ''; private specName = ''; private lastPhase = ''; private clickHeld = false;
  /** Diagnostics for automated tests. */
  stats = { snaps: 0, corrections: 0, maxCorrection: 0, bytes: 0 };

  constructor(private readonly game: Game, readonly net: Transport) {
    this.friend = new THREE.SpriteMaterial({ map: label('▾', '#a9cf7c'), depthTest: false, transparent: true, opacity: 0.85, fog: false });
    const ui = game.ui;
    net.on('welcome', (w) => void this.onWelcome(w)); net.on('state', (s) => this.onState(s)); net.on('roster', (r) => this.onRoster(r)); net.on('snap', (b) => this.onSnap(b)); net.on('fx', (e) => { if (this.active) for (const x of e) this.onFx(x); });
    net.on('kill', (k) => { this.onKill(k.killer, k.victim); ui.kill(k); }); net.on('chat', (c) => ui.chat(c)); net.on('notice', (t) => ui.notice(t)); net.on('results', (r) => { ui.results(r); const me = this.roster.get(this.selfId); void game.audio.sting(r.winner === this.selfId || r.winner === me?.team ? 'win' : 'lose'); });
    net.on('map', (c, s) => void this.onMap(c, s)); net.onStatus = (s, d) => ui.connection(s, d);
  }

  // ---- lifecycle ----------------------------------------------------------------------------
  private async onWelcome(w: Welcome) {
    const again = this.active && this.world?.map.id === w.config.map; this.selfId = w.selfId; this.roomId = w.roomId; this.config = w.config; this.clock.reset(); this.seq = 0; this.game.ui.self(w.selfId, w.config); this.onRoster(w.roster); this.onState(w.state);
    if (again) { this.clearActors(); this.predictor = new Predictor(this.world!.physics, this.selfId); this.game.ui.connection('connected'); return; }
    await this.enter(w.config);
  }
  private async onMap(c: PublicConfig, s: MatchState) { this.config = c; this.game.ui.self(this.selfId, c); this.game.ui.results(null); this.onState(s); if (this.world?.map.id !== c.map) await this.enter(c); else this.clearActors(); }
  private async enter(c: PublicConfig) {
    this.active = false; this.game.input.enabled = false; await this.game.audio.unlock().catch(() => {});
    const ok = this.game.world?.map.id === c.map ? (this.attachWorld(this.game.world), true) : await this.game.loadWorld(c.map); if (!ok || !this.world) return;
    const kit = [...this.world.map.nations.allies, ...this.world.map.nations.axis].flatMap((n) => [...Object.values(NATIONS[n].primaries).flat(), NATIONS[n].pistol]);
    await this.game.audio.preload(kit, (f) => this.game.ui.loading(0.9 + f * 0.1, 'Loading ammunition')); this.game.audio.startAmbience(this.world.map.atmosphere.ambience);
    this.active = true; this.game.ui.ready();
  }
  attachWorld(w: LoadedWorld) {
    this.detachWorld(); this.world = w; const a = w.map.atmosphere, r = this.game.renderer; this.predictor = new Predictor(w.physics, this.selfId);
    this.vm = new ViewModel(r.viewScene, this.game.assets, cropSprite(w.fx.texture, SPR.flash)); this.sunDir.set(...a.sunDir).normalize(); this.vm.setLighting(a.hemiSky, a.hemiGround, a.sunColor, a.hemiIntensity, a.sunIntensity);
    if (this.config?.mode === 'objective') for (const o of w.map.objectives) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: label(o.id, '#f0c070', true), depthTest: false, transparent: true, opacity: 0.8, fog: false })); s.position.set(o.pos[0], o.pos[1] + 2.4, o.pos[2]); s.renderOrder = 20; this.marks.set(o.id, s); w.view.group.add(s);
      const c = this.game.assets.weapon('charge'); c.position.set(o.pos[0], o.pos[1] + 0.02, o.pos[2]); c.visible = false; this.charges.set(o.id, c); w.view.group.add(c);
    }
    const c = w.map.cinematic; this.free.pos.set(...c.to);
  }
  detachWorld() { this.clearActors(); this.vm?.dispose(); this.vm = null; this.marks.clear(); this.charges.clear(); this.world = null; }
  private clearActors() { for (const r of this.remotes.values()) r.view.dispose(); this.remotes.clear(); for (const c of this.corpses) c.view.dispose(); this.corpses = []; for (const n of this.nades.values()) n.o.removeFromParent(); this.nades.clear(); for (const t of this.tags.values()) t.removeFromParent(); this.tags.clear(); this.self = null; this.alive = false; }

  loadout(r: LoadoutRequest) { this.net.loadout(r); }
  private get me() { return this.roster.get(this.selfId); }
  private friendly(id: number) { const a = this.me, b = this.roster.get(id); return !!a && !!b && this.config.mode !== 'ffa' && a.team === b.team; }

  // ---- server messages ----------------------------------------------------------------------
  private onState(s: MatchState) { this.state = s; if (s.phase !== this.lastPhase) { if (s.phase === 'live' && this.lastPhase === 'countdown') void this.game.audio.sting('start'); this.lastPhase = s.phase; } for (const o of s.objectives) { const m = this.marks.get(o.id), c = this.charges.get(o.id); if (m) m.visible = o.state !== 'destroyed'; if (c) c.visible = o.state === 'planted'; } this.game.ui.state(s); }
  private onRoster(r: RosterEntry[]) { this.roster = new Map(r.map((e) => [e.id, e])); this.game.ui.roster(r); }

  private onSnap(b: ArrayBuffer) {
    if (!this.active || !this.world || !this.predictor) return; const s = decodeSnapshot(b); this.clock.sample(s.time); this.stats.snaps++; this.stats.bytes += b.byteLength;
    for (const p of s.players) { let r = this.remotes.get(p.id); if (!r) r = this.addRemote(p.id); r?.track.push(s.time, p); if (r) r.seen = s.time; }
    for (const [id, r] of this.remotes) if (r.seen < s.time - 250) { r.view.dispose(); this.remotes.delete(id); }
    const live = new Set<number>(); for (const g of s.grenades) { live.add(g.id); let n = this.nades.get(g.id); if (!n) { n = { o: this.game.assets.weapon(WEAPON_IDS[g.weapon]), to: new THREE.Vector3(g.x, g.y, g.z) }; n.o.position.copy(n.to); this.world.view.group.add(n.o); this.nades.set(g.id, n); } n.to.set(g.x, g.y, g.z); } for (const [id, n] of this.nades) if (!live.has(id)) { n.o.removeFromParent(); this.nades.delete(id); }
    this.self = s.self; if (!s.self) { this.alive = false; return; }
    const was = this.alive; this.alive = s.self.hp > 0;
    if (this.alive) {
      if (!was) { this.predictor.reset(); const p = s.self.move.pos; this.prev.set(p.x, p.y, p.z); const sp = [...this.world.map.spawns.allies, ...this.world.map.spawns.axis, ...this.world.map.spawns.ffa].reduce((a, q) => (Math.hypot(q.pos[0] - p.x, q.pos[2] - p.z) < Math.hypot(a.pos[0] - p.x, a.pos[2] - p.z) ? q : a)); this.game.input.yaw = sp.yaw; this.game.input.pitch = 0; this.game.input.slot = 0; this.recoilDebt = 0; this.eye = 1.64; }
      this.predictor.reconcile(s.self, !was); const e = this.predictor.lastCorrection; if (was && e > 0.02) { this.stats.corrections++; this.stats.maxCorrection = Math.max(this.stats.maxCorrection, e); }
    } else if (was) { this.deadAt = performance.now(); this.reloadSound?.stop(); this.reloadSound = null; }
  }
  private addRemote(id: number): Remote | undefined {
    const e = this.roster.get(id); if (!e || !this.world) return; const view = new SoldierView(this.game.assets, e.nation), r: Remote = { track: new Track(), view, seen: 0 };
    view.onStep = () => { const p = r.track.out, sp = Math.hypot(p.vx, p.vz); if (sp < 1.6 || p.flags & PF.crouch) return; const at = { x: p.x, y: p.y, z: p.z }; this.game.audio.step(this.surfaceAt(at), at, sp); if (sp > 5.4) this.world?.fx.footPuff(at, 1); };
    this.world.view.group.add(view.group); this.remotes.set(id, r); return r;
  }
  private onKill(killer: number, victim: number) {
    const r = this.remotes.get(victim); if (r) { const k = this.positionOf(killer), p = r.track.out, behind = k ? Math.cos(Math.atan2(-(k.x - p.x), -(k.z - p.z)) - p.yaw) < 0 : false; r.view.die(behind); this.corpses.push({ view: r.view, t: 0 }); this.remotes.delete(victim); if (this.corpses.length > 14) this.corpses.shift()!.view.dispose(); }
    if (victim === this.selfId) { this.killer = killer === this.selfId ? 0 : killer; this.deadAt = performance.now(); this.alive = false; }
  }
  private positionOf(id: number): Vec3 | null { if (id === this.selfId) return this.predictor?.body.move.pos ?? null; const r = this.remotes.get(id); return r ? r.track.out : null; }

  private onFx(e: FxEvent) {
    const w = this.world!, a = this.game.audio, cam = this.game.renderer.camera.position;
    switch (e[0]) {
      case 'f': {
        const [, id, wi, ox, oy, oz, dx, dy, dz, dist, flesh] = e, o = { x: ox, y: oy, z: oz }, d = { x: dx, y: dy, z: dz }, end = { x: ox + dx * dist, y: oy + dy * dist, z: oz + dz * dist };
        if (flesh) { w.fx.impact(end, { x: -dx, y: -dy, z: -dz }, '', true); a.impactAt('flesh', end); }
        if (id === this.selfId) return;
        const r = this.remotes.get(id), weapon = WEAPON_IDS[wi]; let from = new THREE.Vector3(ox, oy, oz); if (r) { r.view.fired(); from = r.view.muzzle.clone(); }
        w.fx.muzzle(from, d, false); a.shotAt(weapon, o); const len = Math.hypot(end.x - from.x, end.y - from.y, end.z - from.z); w.fx.tracer(from, { x: (end.x - from.x) / len, y: (end.y - from.y) / len, z: (end.z - from.z) / len }, len); if (!flesh) this.wallImpact(o, d, dist);
        const t = (cam.x - ox) * dx + (cam.y - oy) * dy + (cam.z - oz) * dz; if (t > 4 && t < dist) { const q = { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t }; if (Math.hypot(q.x - cam.x, q.y - cam.y, q.z - cam.z) < 2.4) a.passBy(q); } return;
      }
      case 'x': w.fx.explosion({ x: e[1], y: e[2], z: e[3] }, Math.hypot(e[1] - cam.x, e[2] - cam.y, e[3] - cam.z)); a.explosionAt({ x: e[1], y: e[2], z: e[3] }); return;
      case 'h': a.hit(e[2] === 1); this.game.ui.hit(e[2] === 1, e[3] === 1); return;
      case 'd': { const p = this.predictor!.body.move.pos, ang = Math.atan2(-(e[2] - p.x), -(e[3] - p.z)) - this.game.input.yaw; this.game.ui.hurt(-wrapAngle(ang), e[1]); this.game.renderer.hurt = Math.min(1, this.game.renderer.hurt + e[1] / 60); this.roll += (Math.random() - 0.5) * Math.min(0.09, e[1] * 0.002); a.hurtOwn(this.selfId); return; }
      case 'r': { const r = this.remotes.get(e[1]); if (r) a.reloadAt(WEAPON_IDS[r.track.out.weapon], r.track.out); return; }
      case 't': this.remotes.get(e[1])?.view.threw(); return;
      case 'm': { const r = this.remotes.get(e[1]); if (r) { r.view.swung(); a.swing(r.track.out); } return; }
      case 'v': { const p = this.remotes.get(e[1])?.track.out ?? this.corpses[this.corpses.length - 1]?.view.group.position; if (e[1] !== this.selfId && p) a.shoutAt(e[2], e[1], { x: p.x, y: p.y + 1.5, z: p.z }); return; }
      case 's': { const r = this.remotes.get(e[1]); if (r) { r.view.dispose(); this.remotes.delete(e[1]); } }
    }
  }
  private wallImpact(o: Vec3, d: Vec3, dist: number) { const w = this.world!, h = w.physics.raycast(o, d, dist + 0.5); if (!h) return; w.fx.impact(h.point, h.normal, h.surface, false); const k = surfaceKind(h.surface, w.map.atmosphere.ground[0] === 'snow'); this.game.audio.impactAt(k === 'snow' ? 'dirt' : k, h.point); }
  private surfaceAt(p: Vec3): StepSurface {
    const w = this.world!, h = w.physics.raycast({ x: p.x, y: p.y + 0.4, z: p.z }, DOWN, 1.2), s = h?.surface ?? 'ground';
    if (s === 'ground') { const t = w.map.terrain, i = clamp(Math.round((p.x - t.origin) / t.cell), 0, t.n), j = clamp(Math.round((p.z - t.origin) / t.cell), 0, t.n), k = j * (t.n + 1) + i, g = w.map.atmosphere.ground, l = t.layerC[k] > 0.5 ? g[2] : t.layerB[k] > 0.5 ? g[1] : g[0]; return l === 'snow' ? 'snow' : l === 'cobble' || l === 'asphalt' || l === 'gravel' ? 'stone' : 'dirt'; }
    return /wood|roof/.test(s) ? 'wood' : /metal|corrugated/.test(s) ? 'metal' : 'stone';
  }

  // ---- per-frame ----------------------------------------------------------------------------
  /** Advances and draws the match. Returns whether the first-person weapon should be shown. */
  update(dt: number): boolean {
    const w = this.world, pr = this.predictor; if (!w || !pr) return false; const cam = this.game.renderer.camera, inp = this.game.input;
    this.acc = Math.min(this.acc + dt, 0.25); while (this.acc >= STEP) { this.acc -= STEP; if (this.alive) this.stepSelf(pr); }
    if (this.out.length >= 2) { this.net.inputs(this.out); this.out = []; }
    pr.decay(dt); this.game.renderer.hurt *= Math.exp(-dt * 2.4); this.roll *= Math.exp(-dt * 7);
    this.updateRemotes(dt, cam.position);
    let fp = false; if (this.alive && this.self) { this.firstPerson(dt, cam, pr); fp = true; } else this.spectate(dt, cam);
    this.updateMarks(cam); if ((this.skyT -= dt) <= 0) { this.skyT = 0.15; let open = 0; for (const [x, z] of [[0, 0], [0.5, 0.2], [-0.4, 0.4], [0.1, -0.6], [-0.5, -0.3]]) { const l = Math.hypot(x, 1, z); if (w.physics.rayDistance(cam.position, { x: x / l, y: 1 / l, z: z / l }, 14) >= 14) open += 0.2; } this.sky = open; const d = this.sunDir; this.sunlit = w.physics.rayDistance(cam.position, d, 90) >= 90 ? 1 : 0; }
    this.indoor += (1 - this.sky - this.indoor) * Math.min(1, dt * 3); this.game.audio.listener(cam, this.indoor);
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.06; this.pushHud(pr); }
    inp.zoom = this.alive ? lerp(1, currentWeapon(pr.body.weapon).adsFov * inp.adsSensitivity * 1.25, pr.body.weapon.ads) : 1; return fp;
  }

  private stepSelf(pr: Predictor) {
    const inp = this.game.input, frozen = this.self!.frozen, p = pr.body.move.pos; this.prev.set(p.x, p.y, p.z);
    if (this.recoilDebt > 0.0001) { const k = Math.min(this.recoilDebt, this.recoilDebt * STEP * 7); this.recoilDebt -= k; inp.pitch -= k; }
    const wp = pr.body.weapon; if (inp.slot === SLOT.grenade && wp.slots[SLOT.grenade].ammo <= 0 && wp.cooldown <= 0) inp.slot = SLOT.primary;
    const cmd: InputCmd = { seq: ++this.seq, buttons: frozen ? inp.buttons & Btn.crouch : inp.buttons, yaw: inp.yaw, pitch: inp.pitch, slot: inp.slot, viewTime: this.clock.viewTime };
    inp.consume(); this.events.length = 0; pr.step(cmd, this.events); this.out.push(cmd); for (const e of this.events) this.localEvent(e, cmd, pr);
    const m = pr.body.move, sp = Math.hypot(m.vel.x, m.vel.z); if (m.landed > 2.5) { this.game.audio.land(m.landed); this.game.audio.step(this.surfaceAt(m.pos), null, 6); }
    if (m.grounded && sp > 1) { this.stepDist += sp * STEP; const stride = m.sprinting ? 2.5 : m.crouched ? 1.5 : 2.05; if (this.stepDist > stride) { this.stepDist = 0; if (!m.crouched) this.game.audio.step(this.surfaceAt(m.pos), null, sp); } }
  }
  private localEvent(e: SimEvent, cmd: InputCmd, pr: Predictor) {
    const w = this.world!, a = this.game.audio, cam = this.game.renderer.camera, inp = this.game.input, slot = pr.body.weapon.slots[pr.body.weapon.cur];
    if (e.t === 'fire') {
      const m = pr.body.move, o = { x: m.pos.x, y: m.pos.y + eyeHeight(m), z: m.pos.z }, d = spreadDir(cmd.yaw, cmd.pitch, e.ax, e.ay); let dist = w.physics.rayDistance(o, d, e.weapon.range), flesh = false;
      for (const r of this.remotes.values()) { const t = r.track.out, h = hitPlayer(o, d, dist, { pos: t, crouchT: t.flags & PF.crouch ? 1 : 0 }); if (h) { dist = h.dist; flesh = true; } }
      const from = this.vm!.muzzleWorld(cam, new THREE.Vector3()), end = new THREE.Vector3(o.x + d.x * dist, o.y + d.y * dist, o.z + d.z * dist), dir = end.clone().sub(from), len = dir.length(); dir.normalize();
      this.vm!.fired(e.weapon); w.fx.muzzle(from, dir, true); if (len > 8) w.fx.tracer(from, dir, len); if (!flesh) this.wallImpact(o, d, dist);
      if (e.weapon.category !== 'bolt' && e.weapon.category !== 'sniper') w.fx.shell(this.vm!.ejectWorld(cam, new THREE.Vector3()), new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)); a.shotOwn(e.weapon.id, slot.ammo === 0);
      const k = (1 - pr.body.weapon.ads * 0.25) * (m.crouched ? 0.8 : 1), up = e.weapon.recoilPitch * k * (0.85 + Math.random() * 0.3); inp.pitch = Math.min(1.53, inp.pitch + up); inp.yaw += (Math.random() - 0.5) * 2 * e.weapon.recoilYaw * k; this.recoilDebt += up * 0.62;
    } else if (e.t === 'reload') { this.reloadSound?.stop(); this.reloadSound = a.reloadOwn(e.weapon.id, slot.ammo === 0); } else if (e.t === 'dry') a.dry(); else if (e.t === 'switch') { a.draw(); this.reloadSound?.stop(); this.reloadSound = null; } else if (e.t === 'throw') { this.vm!.threw(); a.throwOwn(); } else if (e.t === 'melee') { this.vm!.swung(); a.swing(null); }
  }

  private firstPerson(dt: number, cam: THREE.PerspectiveCamera, pr: Predictor) {
    const b = pr.body, m = b.move, inp = this.game.input, k = this.acc / STEP, s = this.game.settings, w = this.world!, sp = Math.hypot(m.vel.x, m.vel.z); this.eye += (eyeHeight(m) - this.eye) * Math.min(1, dt * 18);
    this.bobT += dt * (m.grounded ? sp * 1.75 : 0); const amp = s.viewBob ? Math.min(1, sp / 5) * (1 - b.weapon.ads * 0.8) : 0, sh = w.fx.shake * w.fx.shake, r = () => (Math.random() - 0.5) * sh;
    // Smooth only the vertical axis on stairs; horizontal motion stays exact for responsive aim.
    cam.position.set(lerp(this.prev.x, m.pos.x, k) + pr.error.x, lerp(this.prev.y, m.pos.y, k) + pr.error.y + this.eye - Math.abs(Math.sin(this.bobT)) * 0.035 * amp, lerp(this.prev.z, m.pos.z, k) + pr.error.z);
    const side = (m.vel.x * Math.cos(inp.yaw) - m.vel.z * Math.sin(inp.yaw)) / 5; cam.rotation.set(inp.pitch + r() * 0.08, inp.yaw + Math.cos(this.bobT) * 0.0022 * amp + r() * 0.08, -side * 0.012 + this.roll + r() * 0.06, 'YXZ');
    const fov = viewFov(s.fov, b.weapon) + (m.sprinting ? 3 : 0); if (Math.abs(cam.fov - fov) > 0.01) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 16); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); this.vm!.setSun(this.sunDir, cam.quaternion, this.sunlit, dt); this.vm!.update(dt, b.weapon, m, inp.yaw, inp.pitch, this.me?.nation ?? 'us', this.sky);
  }

  private spectate(dt: number, cam: THREE.PerspectiveCamera) {
    const inp = this.game.input, since = (performance.now() - this.deadAt) / 1000, team = this.me?.team; if (cam.fov !== this.game.settings.fov) { cam.fov = this.game.settings.fov; cam.updateProjectionMatrix(); } this.specName = '';
    if (team && team !== 'spectator' && this.self && since < 2.6 && this.deadAt) { // Death view: sink to the ground and look at whoever fired.
      const p = this.predictor!.body.move.pos, k = this.positionOf(this.killer); cam.position.lerp(new THREE.Vector3(p.x, p.y + Math.max(0.45, 1.5 - since * 1.6), p.z), Math.min(1, dt * 9)); if (k && since > 0.5) { const q = cam.quaternion.clone(); cam.lookAt(k.x, k.y + 1.2, k.z); const to = cam.quaternion.clone(); cam.quaternion.copy(q).slerp(to, Math.min(1, dt * 5)); } else cam.rotation.z = Math.min(0.5, since * 0.9); return;
    }
    const pool = [...this.remotes.keys()].filter((id) => team === 'spectator' || !team || this.friendly(id) || this.config.mode === 'ffa'), click = (inp.buttons & (Btn.fire | Btn.jump)) !== 0;
    if (click && !this.clickHeld && pool.length) { const i = pool.indexOf(this.free.target); this.free.target = i === pool.length - 1 && team === 'spectator' ? 0 : pool[(i + 1) % pool.length]; } this.clickHeld = click;
    if (!this.remotes.has(this.free.target)) this.free.target = team === 'spectator' ? 0 : pool[0] ?? 0;
    const t = this.remotes.get(this.free.target);
    if (t) { const p = t.track.out, yaw = inp.enabled && inp.locked ? inp.yaw : p.yaw, o = { x: p.x, y: p.y + 1.7, z: p.z }, d = { x: Math.sin(yaw) * 0.94, y: 0.3, z: Math.cos(yaw) * 0.94 }, l = Math.min(3.1, this.world!.physics.rayDistance(o, d, 3.3) - 0.25); cam.position.lerp(new THREE.Vector3(o.x + d.x * l, o.y + d.y * l, o.z + d.z * l), Math.min(1, dt * 12)); cam.rotation.set(clamp(inp.pitch, -0.9, 0.6) - 0.12, yaw, 0, 'YXZ'); this.specName = this.roster.get(this.free.target)?.nick ?? ''; return; }
    if (inp.enabled) { const v = new THREE.Vector3(Number((inp.buttons & Btn.right) !== 0) - Number((inp.buttons & Btn.left) !== 0), 0, Number((inp.buttons & Btn.back) !== 0) - Number((inp.buttons & Btn.forward) !== 0)); cam.rotation.set(inp.pitch, inp.yaw, 0, 'YXZ'); this.free.pos.addScaledVector(v.applyQuaternion(cam.quaternion), dt * (inp.buttons & Btn.sprint ? 22 : 10)); const b = this.world!.map.bounds; this.free.pos.set(clamp(this.free.pos.x, b.minX, b.maxX), clamp(this.free.pos.y, 1, 40), clamp(this.free.pos.z, b.minZ, b.maxZ)); }
    else { const c = this.world!.map.cinematic; cam.position.set(...c.to); cam.lookAt(...c.lookTo); return; } cam.position.copy(this.free.pos);
  }

  private updateRemotes(dt: number, cam: THREE.Vector3) {
    const t = this.clock.viewTime, q = QUALITY[this.game.settings.quality], g = this.world!.view.group;
    for (const [id, r] of this.remotes) {
      const s = r.track.sample(t), d = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z); r.view.group.visible = d < 200;
      r.view.update({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, vx: s.vx, vz: s.vz, crouch: !!(s.flags & PF.crouch), sprint: !!(s.flags & PF.sprint), ads: !!(s.flags & PF.ads), reload: !!(s.flags & PF.reload), grounded: !!(s.flags & PF.grounded), weapon: WEAPON_IDS[s.weapon] }, dt, d, q.lodDistance);
      let tag = this.tags.get(id); if (this.friendly(id)) { if (!tag) { tag = new THREE.Sprite(this.friend); tag.renderOrder = 19; this.tags.set(id, tag); g.add(tag); } const k = clamp(d * 0.018, 0.12, 0.7); tag.scale.set(k, k, 1); tag.position.set(s.x, s.y + (s.flags & PF.crouch ? 1.55 : 2.1) + k * 0.3, s.z); tag.visible = d > 2; } else if (tag) { tag.removeFromParent(); this.tags.delete(id); }
    }
    for (const [id, tag] of this.tags) if (!this.remotes.has(id)) { tag.removeFromParent(); this.tags.delete(id); }
    for (let i = this.corpses.length - 1; i >= 0; i--) { const c = this.corpses[i]; c.t += dt; if (c.t > 10) { c.view.group.position.y -= dt * 0.35; if (c.t > 12) { c.view.dispose(); this.corpses.splice(i, 1); continue; } } c.view.update(null as never, dt, c.view.group.position.distanceTo(cam), q.lodDistance); }
    for (const n of this.nades.values()) { const v = n.to.distanceTo(n.o.position); n.o.position.lerp(n.to, Math.min(1, dt * 22)); n.o.rotation.x += v * dt * 60; n.o.rotation.z += v * dt * 34; }
  }
  private updateMarks(cam: THREE.PerspectiveCamera) {
    const list: CompassMark[] = [];
    for (const o of this.state?.objectives ?? []) { const m = this.marks.get(o.id); if (!m || o.state === 'destroyed') continue; const d = m.position.distanceTo(cam.position), k = clamp(d * 0.045, 0.35, 2.4) * (cam.fov / 75), hot = o.state === 'planted'; m.scale.set(k, k, 1); (m.material as THREE.SpriteMaterial).opacity = hot ? 0.65 + 0.35 * Math.sin(performance.now() * 0.012) : 0.75; list.push({ label: o.id, bearing: Math.atan2(-(m.position.x - cam.position.x), -(m.position.z - cam.position.z)), hot }); }
    const w = this.predictor!.body, def = currentWeapon(w.weapon), gun = def.category !== 'grenade' && def.category !== 'melee', spread = this.alive ? (gun ? spreadOf(def, w.weapon, w.move) : 0.012) : 0;
    this.game.ui.frame(this.alive ? this.game.input.yaw : cam.rotation.y, (Math.tan(spread) / Math.tan((cam.fov * Math.PI) / 360)) * (this.game.renderer.height / 2), this.alive ? w.weapon.ads : 1, list);
  }

  private pushHud(pr: Predictor) {
    const w = pr.body.weapon, sl = w.slots[w.cur], def = WEAPONS[sl.id], m = pr.body.move; let prompt = ''; this.aimName = ''; this.aimTeam = '';
    if (this.alive && this.state?.mode === 'objective' && this.state.phase === 'live') for (const o of this.state.objectives) { const d = this.world!.map.objectives.find((x) => x.id === o.id)!, att = this.me?.team === this.state.attackers; if (Math.hypot(d.pos[0] - m.pos.x, d.pos[1] - m.pos.y, d.pos[2] - m.pos.z) < d.radius) prompt = o.state === 'intact' && att ? 'Hold E to plant the charge' : o.state === 'planted' && !att ? 'Hold E to defuse the charge' : ''; }
    if (this.alive) { const c = this.game.renderer.camera, f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), o = c.position; let best = Math.min(60, this.world!.physics.rayDistance(o, f, 60)); for (const [id, r] of this.remotes) { const h = hitPlayer(o, f, best, { pos: r.track.out, crouchT: r.track.out.flags & PF.crouch ? 1 : 0 }); if (h && (this.friendly(id) || h.dist < 35)) { best = h.dist; const e = this.roster.get(id); this.aimName = e?.nick ?? ''; this.aimTeam = e && e.team !== 'spectator' ? e.team : ''; } } }
    this.game.ui.hud({ hp: this.self?.hp ?? 0, ammo: sl.ammo, reserve: sl.reserve, weaponId: sl.id, slot: w.cur, grenades: w.slots[SLOT.grenade].ammo, reloading: w.reload > 0, alive: this.alive, respawnIn: this.self?.respawnIn ?? 0, frozen: this.self?.frozen ?? false, scoped: this.alive && def.scoped && w.ads > 0.86, prompt, use: this.self?.use ?? 0, spectating: this.specName, aimName: this.aimName, aimTeam: this.aimTeam });
  }
  get debug() { const p = this.predictor?.body; return { ...this.stats, active: this.active, alive: this.alive, hp: this.self?.hp ?? 0, pos: p ? { ...p.move.pos } : null, ammo: p?.weapon.slots[p.weapon.cur].ammo, remotes: [...this.remotes].map(([id, r]) => ({ id, x: r.track.out.x, y: r.track.out.y, z: r.track.out.z })), phase: this.state?.phase, team: this.me?.team, nation: this.me?.nation as Nation | undefined }; }
  dispose() { this.active = false; this.net.leave(); this.net.clear(); this.detachWorld(); this.reloadSound?.stop(); this.friend.map?.dispose(); this.friend.dispose(); }
}

function label(text: string, color: string, badge = false): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  if (badge) { g.fillStyle = 'rgba(20,20,14,.78)'; g.strokeStyle = color; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 54, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = color; g.font = `600 ${badge ? 72 : 110}px Oswald, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, badge ? 70 : 66); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
