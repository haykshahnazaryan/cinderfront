import { CLASS_IDS, NATIONS, legalPrimary, type Nation, type Team } from '@cf/characters';
import { MAP_IDS, buildMap, type MapData, type MapId, type SpawnPoint } from '@cf/maps';
import { GRENADE, WEAPONS, damageAt, weaponIndex, type WeaponDef } from '@cf/weapons';
import { blastDamage, hitPlayer, spreadDir, stepGrenade, type BodyPart, type Grenade } from '../combat';
import { MAX_REWIND_MS, PHASE_SECONDS, PLAYER, ROOM_LIMITS, STEP } from '../constants';
import { Btn, type InputCmd } from '../input';
import { Rng, clamp, dirFromAngles, dist3, type Vec3 } from '../math';
import { createMoveState, eyeHeight } from '../movement';
import { PhysicsWorld } from '../physics';
import {
  PF, encodeSnapshot, type FxEvent, type LoadoutRequest, type MatchState, type NetPlayer, type Phase, type PublicConfig,
  type RoomConfig, type RosterEntry, type ServerMessage, type ServerMessages,
} from '../protocol';
import { SLOT, createWeapons, currentWeapon, stepBody, type SimEvent } from '../weapon-sim';
import { Bot } from './bot';
import { createMode, type GameMode } from './modes';
import { NavGrid } from './nav';
import { rewind, type SimPlayer } from './player';

export type Send = <T extends ServerMessage>(to: number | 'all', type: T, ...args: ServerMessages[T]) => void;

const BOT_NAMES = ['Harper', 'Novak', 'Bell', 'Orlov', 'Finch', 'Keller', 'Doyle', 'Sokol', 'Brandt', 'Mercer', 'Lysenko', 'Pryce', 'Voss', 'Tanner', 'Zaytsev', 'Hale', 'Lindner', 'Cobb', 'Morozov', 'Ashby', 'Reuter', 'Quinn', 'Belov', 'Stroud', 'Hartmann', 'Drake', 'Popov', 'Wells', 'Falk', 'Rourke', 'Gromov', 'Lowe'];

interface World { map: MapData; physics: PhysicsWorld; nav: NavGrid; }
const worlds = new Map<MapId, World>();
/** Collision and navigation are immutable, so rooms on the same map share one copy. */
export function getWorld(id: MapId): World {
  let w = worlds.get(id);
  if (!w) { const map = buildMap(id), physics = new PhysicsWorld(map); worlds.set(id, (w = { map, physics, nav: new NavGrid(physics) })); map.solids = []; map.props = []; } // Geometry now lives in the physics world.
  return w;
}

export const worldLoaded = (id: MapId) => worlds.has(id);

export const publicConfig = (c: RoomConfig): PublicConfig => { const { password, ...rest } = c; return { ...rest, locked: password !== '' }; };

/**
 * The authoritative game. It has no idea how messages travel, so the Node server runs it behind
 * Socket.IO and the browser runs the same class in a worker for offline practice.
 */
export class Match {
  now = 0; tickCount = 0;
  phase: Phase = 'warmup'; phaseEnds = 0; timeLeft: number;
  scores = { allies: 0, axis: 0 }; round = 1;
  readonly players = new Map<number, SimPlayer>();
  map!: MapData; physics!: PhysicsWorld; nav!: NavGrid; mode!: GameMode;
  stateDirty = true; private rosterDirty = true; private stateAt = 0; private rosterAt = 0; private readonly rng: Rng;
  private grenades: Grenade[] = []; private nextGrenade = 1; private pathBudget = 0;
  private shared: FxEvent[] = []; private readonly personal = new Map<number, FxEvent[]>();
  private readonly events: SimEvent[] = [];

  /** The same seed, inputs and tick sequence always produce the same match. */
  constructor(readonly config: RoomConfig, private readonly send: Send, seed = Date.now()) { this.rng = new Rng(seed & 0xffffffff); this.timeLeft = config.minutes * 60; this.loadMap(config.map); }

  private loadMap(id: MapId) {
    this.config.map = id;
    const w = getWorld(id); this.map = w.map; this.physics = w.physics; this.nav = w.nav;
    this.mode = createMode(this.config.mode); this.mode.start(this);
    this.scores = { allies: 0, axis: 0 }; this.round = 1; this.timeLeft = this.config.minutes * 60; this.grenades = [];
    for (const p of this.players.values()) {
      const before = p.primary; this.fixNation(p);
      if (!p.bot && p.primary !== before) this.send(p.id, 'notice', `${NATIONS[p.nation].label} fights here. You now carry the ${WEAPONS[p.primary].name}. Press M to change.`);
    }
  }
  private fixNation(p: SimPlayer) {
    if (p.team === 'spectator') return;
    const allowed: readonly Nation[] = this.map.nations[p.team];
    if (!allowed.includes(p.nation)) p.nation = p.bot ? this.rng.pick(allowed) : allowed[0];
    p.primary = legalPrimary(p.nation, p.cls, p.primary);
  }

  // ---- players ------------------------------------------------------------------------------
  get humans() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }
  get botCount() { return this.players.size - this.humans; }

  addPlayer(nick: string, token: string, bot: Bot | null = null): SimPlayer | null {
    if (!bot && this.humans >= this.config.maxPlayers) return null;
    let id = 1; while (this.players.has(id)) id++;
    const p: SimPlayer = {
      id, nick, token, team: 'spectator', nation: 'us', cls: 'rifleman', primary: 'm1', bot, online: true, offlineAt: 0,
      body: { move: createMoveState({ x: 0, y: 30, z: 0 }), weapon: createWeapons('m1', 'm1911', 'mk2') }, yaw: 0, pitch: 0,
      alive: false, hp: 0, respawnAt: Infinity, protectedUntil: 0, lastHurt: 0, kills: 0, deaths: 0, score: 0, ping: 0,
      inputs: [], lastSeq: 0, budget: 0, lastInputAt: 0, history: [], damageFrom: new Map(), use: 0, using: false, chatTimes: [], violations: 0,
    };
    this.players.set(id, p); this.rosterDirty = true;
    if (!bot) this.balanceBots();
    return p;
  }
  removePlayer(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id); this.personal.delete(id); this.rosterDirty = true;
    if (!p.bot) { this.balanceBots(); this.notice(`${p.nick} left the battle`); }
  }
  setOnline(id: number, online: boolean) { const p = this.players.get(id); if (p) { p.online = online; p.offlineAt = this.now; p.inputs = []; this.rosterDirty = true; } }

  private count(team: Team, humansOnly = false) { let n = 0; for (const p of this.players.values()) if (p.team === team && (!humansOnly || !p.bot)) n++; return n; }
  /** Keeps the configured number of bots, giving up slots as people join and evening out the teams. */
  private balanceBots() {
    const want = Math.min(this.config.bots, Math.max(0, this.config.maxPlayers - this.humans)), bots = [...this.players.values()].filter((p) => p.bot);
    while (bots.length > want) {
      const big: Team = this.count('allies') >= this.count('axis') ? 'allies' : 'axis', i = Math.max(0, bots.findIndex((b) => b.team === big));
      const [out] = bots.splice(i, 1); this.players.delete(out.id);
    }
    while (bots.length < want) {
      const used = new Set([...this.players.values()].map((p) => p.nick)), nick = BOT_NAMES.find((n) => !used.has(n)) ?? `Recruit ${bots.length + 1}`;
      const b = this.addPlayer(nick, '', new Bot(this.rng.int(1, 1e6), this.config.botSkill))!;
      this.assign(b, { team: 'auto', nation: 'us', cls: this.rng.pick(['rifleman', 'rifleman', 'assault', 'assault', 'support', 'sniper'] as const), primary: '' });
      bots.push(b);
    }
    if (this.mode.teams) for (let guard = 0; guard < 16 && Math.abs(this.count('allies') - this.count('axis')) > 1; guard++) {
      const big: Team = this.count('allies') > this.count('axis') ? 'allies' : 'axis', b = [...this.players.values()].find((p) => p.bot && p.team === big);
      if (!b) break;
      b.team = big === 'allies' ? 'axis' : 'allies'; this.fixNation(b); if (b.alive) this.kill(b, null, 'none', false, true);
    }
    this.rosterDirty = true;
  }

  /** Validates and applies a team/class request. Everything the client asks for is re-checked. */
  requestLoadout(id: number, r: LoadoutRequest) {
    const p = this.players.get(id);
    if (!p || typeof r !== 'object' || !r) return;
    if (!['allies', 'axis', 'auto', 'spectator'].includes(r.team) || !CLASS_IDS.includes(r.cls)) return;
    this.assign(p, r); this.balanceBots();
  }
  private assign(p: SimPlayer, r: LoadoutRequest) {
    let team = r.team;
    if (team === 'auto') team = this.count('allies') - (p.team === 'allies' ? 1 : 0) <= this.count('axis') - (p.team === 'axis' ? 1 : 0) ? 'allies' : 'axis';
    if (this.mode.teams && !p.bot && team !== 'spectator' && team !== p.team) {
      const mine = this.count(team, true) + 1, other: Team = team === 'allies' ? 'axis' : 'allies', theirs = this.count(other, true) - (p.team === other ? 1 : 0);
      if (mine - theirs > 1) { team = other; if (r.team !== 'auto') this.send(p.id, 'notice', 'That side is full. You were moved to keep the teams even.'); }
    }
    const changed = team !== p.team;
    p.team = team; p.cls = r.cls;
    if (team !== 'spectator') {
      const allowed: readonly Nation[] = this.map.nations[team];
      p.nation = allowed.includes(r.nation) ? r.nation : p.bot ? this.rng.pick(allowed) : allowed[0];
      p.primary = p.bot && !r.primary ? this.rng.pick(NATIONS[p.nation].primaries[p.cls]) : legalPrimary(p.nation, p.cls, r.primary);
    }
    if (changed) {
      if (p.alive) this.kill(p, null, 'none', false, true);
      p.respawnAt = team === 'spectator' ? Infinity : this.now + (this.phase === 'live' ? 1500 : 200);
      if (!p.bot && team !== 'spectator') this.notice(`${p.nick} joined the ${team === 'allies' ? 'Allied' : 'Axis'} forces`);
    }
    this.rosterDirty = true;
  }

  hostile(a: SimPlayer, b: SimPlayer) { return a !== b && a.team !== 'spectator' && b.team !== 'spectator' && (!this.mode.teams || a.team !== b.team); }

  // ---- input --------------------------------------------------------------------------------
  /** Queues client commands. Order is enforced and the queue is bounded, so replays and floods do nothing. */
  receiveInputs(id: number, cmds: InputCmd[]) {
    const p = this.players.get(id);
    if (!p) return;
    p.lastInputAt = this.now;
    for (const c of cmds) if (c.seq > p.lastSeq && (!p.inputs.length || c.seq > p.inputs[p.inputs.length - 1].seq)) p.inputs.push(c);
    if (p.inputs.length > 40) { p.inputs.splice(0, p.inputs.length - 40); p.violations++; }
  }
  setPing(id: number, ms: number) { const p = this.players.get(id); if (p) p.ping = clamp(Math.round(ms), 0, 999); }

  chat(id: number, text: unknown, scope: unknown) {
    const p = this.players.get(id);
    if (!p || typeof text !== 'string') return;
    const clean = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, ROOM_LIMITS.chatLength);
    p.chatTimes = p.chatTimes.filter((t) => this.now - t < 8000);
    if (!clean || p.chatTimes.length >= 5) { if (clean) this.send(id, 'notice', 'Slow down: too many messages.'); return; }
    p.chatTimes.push(this.now);
    const team = scope === 'team' && this.mode.teams, msg = { from: p.id, nick: p.nick, team: p.team, scope: team ? 'team' as const : 'all' as const, text: clean };
    if (!team) this.send('all', 'chat', msg); else for (const o of this.players.values()) if (!o.bot && o.team === p.team) this.send(o.id, 'chat', msg);
  }
  notice(text: string) { this.send('all', 'notice', text); }

  // ---- main loop ----------------------------------------------------------------------------
  tick(dt: number) {
    this.now += dt * 1000; this.tickCount++; this.pathBudget = 3;
    this.updatePhase(dt);
    const steps = Math.max(1, Math.round(dt / STEP));
    for (const p of [...this.players.values()]) {
      if (p.team === 'spectator') { p.inputs.length = 0; continue; }
      if (!p.alive) { if (p.inputs.length) { p.lastSeq = p.inputs[p.inputs.length - 1].seq; p.inputs.length = 0; } this.tryRespawn(p); continue; }
      if (p.bot) for (let i = 0; i < steps && p.alive; i++) this.runCommand(p, p.bot.think(this, p, STEP));
      else this.runInputs(p, dt);
    }
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      let boom = false; for (let k = 0; k < steps && !boom; k++) boom = stepGrenade(g, STEP, this.physics);
      if (boom) { this.grenades.splice(i, 1); this.explode(g.pos, this.players.get(g.owner) ?? null, g.weapon, 1); }
    }
    if (this.phase === 'live') this.mode.tick(this, dt);
    for (const p of this.players.values()) if (p.alive) {
      const m = p.body.move; p.history.push({ t: this.now, x: m.pos.x, y: m.pos.y, z: m.pos.z, crouchT: m.crouchT });
      if (p.history.length > 20) p.history.shift();
      if (p.hp < PLAYER.maxHealth && this.now - p.lastHurt > 9000) p.hp = Math.min(PLAYER.maxHealth, p.hp + dt * 6);
    }
    this.broadcast();
  }
  takePathBudget() { return this.pathBudget-- > 0; }

  /** Consumes queued commands at real-time speed; a sped-up client simply runs out of budget. */
  private runInputs(p: SimPlayer, dt: number) {
    p.budget = Math.min(p.budget + dt * 1.03, 0.3);
    while (p.inputs.length && p.budget >= STEP * 0.98 && p.alive) { p.budget -= STEP; const c = p.inputs.shift()!; p.lastSeq = c.seq; this.runCommand(p, c); }
    // A silent connection must not leave someone hanging in mid-air.
    if (p.alive && !p.inputs.length && this.now - p.lastInputAt > 250) {
      this.runCommand(p, { seq: p.lastSeq, buttons: 0, yaw: p.yaw, pitch: p.pitch, slot: p.body.weapon.cur, viewTime: this.now });
    }
  }

  private runCommand(p: SimPlayer, c: InputCmd) {
    const frozen = this.phase === 'countdown';
    if (frozen) c = { ...c, buttons: c.buttons & Btn.crouch };
    p.yaw = c.yaw; p.pitch = c.pitch; p.using = (c.buttons & Btn.use) !== 0; if (!p.using) p.use = 0;
    this.events.length = 0;
    stepBody(p.body, c, this.physics, p.id, this.events);
    if (p.body.move.landed > PLAYER.fallDamageSpeed) this.hurt(p, null, (p.body.move.landed - PLAYER.fallDamageSpeed) * 14, 'fall', 'legs', p.body.move.pos);
    for (const e of this.events) {
      if (!p.alive) break;
      if (e.t === 'fire') this.fire(p, c, e.weapon, e.ax, e.ay);
      else if (e.t === 'melee') this.melee(p, c, e.weapon);
      else if (e.t === 'throw') this.throwGrenade(p, c, e.weapon);
      else if (e.t === 'reload') { this.fx(['r', p.id]); if (this.rng.chance(0.25)) this.fx(['v', p.id, 'reload']); }
    }
  }

  // ---- combat -------------------------------------------------------------------------------
  private trace(p: SimPlayer, o: Vec3, d: Vec3, max: number, viewTime: number) {
    const t = clamp(viewTime, this.now - MAX_REWIND_MS, this.now);
    let best: { target: SimPlayer; dist: number; part: BodyPart } | null = null;
    for (const q of this.players.values()) {
      if (q === p || !q.alive) continue;
      const h = hitPlayer(o, d, best ? best.dist : max, p.bot ? { pos: q.body.move.pos, crouchT: q.body.move.crouchT } : rewind(q, t));
      if (h) best = { target: q, ...h };
    }
    return best;
  }
  private fire(p: SimPlayer, c: InputCmd, w: WeaponDef, ax: number, ay: number) {
    p.protectedUntil = 0;
    const m = p.body.move, o = { x: m.pos.x, y: m.pos.y + eyeHeight(m), z: m.pos.z }, d = spreadDir(c.yaw, c.pitch, ax, ay);
    const wall = this.physics.rayDistance(o, d, w.range), hit = this.trace(p, o, d, wall, c.viewTime), dist = hit ? hit.dist : wall;
    const r2 = (v: number) => Math.round(v * 100) / 100, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    this.fx(['f', p.id, weaponIndex(w.id), r2(o.x), r2(o.y), r2(o.z), r4(d.x), r4(d.y), r4(d.z), r2(dist), hit ? 1 : 0]);
    if (hit) this.hurt(hit.target, p, damageAt(w, hit.dist) * (hit.part === 'head' ? w.headMult : hit.part === 'legs' ? w.limbMult : 1), w.id, hit.part, o);
    for (const b of this.players.values()) if (b.bot && b.alive && this.hostile(b, p) && dist3(b.body.move.pos, m.pos) < 32) b.bot.alert(m.pos);
  }
  private melee(p: SimPlayer, c: InputCmd, w: WeaponDef) {
    this.fx(['m', p.id]);
    const m = p.body.move, o = { x: m.pos.x, y: m.pos.y + eyeHeight(m) - 0.1, z: m.pos.z };
    for (const a of [0, 0.18, -0.18, 0.34, -0.34]) {
      const d = spreadDir(c.yaw, c.pitch, a, 0), hit = this.trace(p, o, d, this.physics.rayDistance(o, d, w.range), c.viewTime);
      if (hit) { this.hurt(hit.target, p, w.damage * (hit.part === 'head' ? w.headMult : 1), w.id, hit.part, o); return; }
    }
  }
  private throwGrenade(p: SimPlayer, c: InputCmd, w: WeaponDef) {
    p.protectedUntil = 0;
    const m = p.body.move, d = dirFromAngles(c.yaw, Math.min(c.pitch + 0.14, 1.45)), eye = { x: m.pos.x, y: m.pos.y + eyeHeight(m), z: m.pos.z };
    const ahead = Math.min(0.5, this.physics.rayDistance(eye, d, 0.6) - 0.1);
    this.grenades.push({
      id: this.nextGrenade++ & 255, weapon: w.id, owner: p.id, fuse: GRENADE.fuse, pos: { x: eye.x + d.x * ahead, y: eye.y + d.y * ahead, z: eye.z + d.z * ahead },
      vel: { x: d.x * GRENADE.speed + m.vel.x * 0.5, y: d.y * GRENADE.speed, z: d.z * GRENADE.speed + m.vel.z * 0.5 },
    });
    this.fx(['t', p.id]); this.fx(['v', p.id, 'grenade']);
  }
  explode(at: Vec3, owner: SimPlayer | null, weapon: string, scale: number) {
    this.fx(['x', Math.round(at.x * 100) / 100, Math.round(at.y * 100) / 100, Math.round(at.z * 100) / 100]);
    for (const q of [...this.players.values()]) {
      if (!q.alive) continue;
      const dmg = blastDamage(at, { pos: q.body.move.pos, crouchT: q.body.move.crouchT }, this.physics) * scale;
      if (dmg > 1) this.hurt(q, owner, dmg, weapon, 'torso', at);
    }
  }

  private hurt(v: SimPlayer, by: SimPlayer | null, raw: number, weapon: string, part: BodyPart, from: Vec3) {
    if (!v.alive || this.phase === 'countdown' || this.phase === 'results' || this.now < v.protectedUntil) return;
    if (by && by !== v && !this.hostile(by, v) && !this.config.friendlyFire) return;
    const dmg = Math.max(1, Math.round(raw));
    v.hp -= dmg; v.lastHurt = this.now; v.use = 0;
    this.toPlayer(v, ['d', dmg, Math.round(from.x * 10) / 10, Math.round(from.z * 10) / 10]);
    if (by && by !== v) {
      const e = v.damageFrom.get(by.id); v.damageFrom.set(by.id, { amount: (e?.amount ?? 0) + dmg, at: this.now });
      this.toPlayer(by, ['h', dmg, part === 'head' ? 1 : 0, v.hp <= 0 ? 1 : 0]); v.bot?.alert(by.body.move.pos);
    }
    if (v.hp <= 0) this.kill(v, by, weapon, part === 'head'); else if (dmg > 12) this.fx(['v', v.id, 'pain']);
  }
  private kill(v: SimPlayer, by: SimPlayer | null, weapon: string, head: boolean, silent = false) {
    v.alive = false; v.hp = 0; v.use = 0; v.using = false; v.history = []; v.respawnAt = this.now + this.config.respawnDelay * 1000; this.rosterDirty = true;
    if (silent) { v.damageFrom.clear(); return; }
    v.deaths++;
    if (by && by !== v) {
      if (this.hostile(by, v)) { by.kills++; by.score += 10; } else by.score -= 10;
      for (const [id, d] of v.damageFrom) { const a = this.players.get(id); if (a && a !== by && d.amount >= 35 && this.now - d.at < 10000) a.score += 5; }
    } else if (by === v) v.score -= 5;
    v.damageFrom.clear();
    this.fx(['v', v.id, 'death']);
    this.send('all', 'kill', { killer: by?.id ?? 0, victim: v.id, weapon, head });
    if (this.phase === 'live') this.mode.onKill(this, by, v);
  }

  // ---- spawning -----------------------------------------------------------------------------
  private tryRespawn(p: SimPlayer) {
    if (this.now < p.respawnAt || this.phase === 'results' || (!p.bot && !p.online)) return;
    if (this.phase === 'live' && !this.mode.canRespawn(this, p) ) return;
    this.spawn(p);
  }
  private pickSpawn(p: SimPlayer): SpawnPoint {
    const list = this.mode.teams ? this.map.spawns[p.team as Team] : this.map.spawns.ffa;
    let best = list[0], bs = -Infinity;
    for (const s of list) {
      const at = { x: s.pos[0], y: s.pos[1], z: s.pos[2] };
      let score = this.rng.range(0, this.mode.teams ? 14 : 8);
      for (const q of this.players.values()) {
        if (!q.alive || q === p) continue;
        const d = dist3(q.body.move.pos, at);
        if (d < 1.4) score -= 200;
        if (this.hostile(p, q)) score -= Math.max(0, 40 - d) * 2;
      }
      if (score > bs) { bs = score; best = s; }
    }
    return best;
  }
  private spawn(p: SimPlayer) {
    this.fixNation(p);
    const s = this.pickSpawn(p), n = NATIONS[p.nation];
    p.body = { move: createMoveState({ x: s.pos[0], y: s.pos[1], z: s.pos[2] }), weapon: createWeapons(p.primary, n.pistol, n.grenade) };
    p.yaw = s.yaw; p.pitch = 0; p.hp = PLAYER.maxHealth; p.alive = true; p.inputs = []; p.budget = 0.1; p.history = []; p.damageFrom.clear(); p.lastInputAt = this.now;
    p.protectedUntil = this.now + 2500; p.bot?.reset(); this.rosterDirty = true;
    this.fx(['s', p.id]);
  }

  // ---- match flow ---------------------------------------------------------------------------
  setPhase(ph: Phase, seconds = 0) { this.phase = ph; this.phaseEnds = this.now + seconds * 1000; this.stateDirty = true; }
  addScore(t: Team, n: number) { this.scores[t] += n; this.stateDirty = true; }
  private ready() {
    const a = this.count('allies'), x = this.count('axis');
    return [...this.players.values()].some((p) => !p.bot && p.team !== 'spectator' && p.online) && (this.mode.teams ? a > 0 && x > 0 : a + x > 1);
  }
  private updatePhase(dt: number) {
    if (this.phase === 'warmup') { if (this.ready()) this.beginRound(); }
    else if (this.phase === 'countdown') { if (this.now >= this.phaseEnds) { this.setPhase('live'); this.mode.start(this); } }
    else if (this.phase === 'live') { this.timeLeft -= dt; if (this.timeLeft <= 0) { this.timeLeft = 0; this.mode.onTimeUp(this); } }
    else if (this.phase === 'roundEnd') { if (this.now >= this.phaseEnds) { this.round++; this.beginRound(); } }
    else if (this.now >= this.phaseEnds) this.nextMatch();
  }
  private beginRound() {
    this.setPhase('countdown', PHASE_SECONDS.countdown); this.grenades = [];
    for (const p of this.players.values()) if (p.team !== 'spectator') this.spawn(p);
  }
  finishByScore(reason: string) { const { allies: a, axis: x } = this.scores; this.finish(a === x ? 'draw' : a > x ? 'allies' : 'axis', reason); }
  finish(winner: Team | 'draw' | number, reason: string) {
    if (this.phase === 'results') return;
    this.setPhase('results', PHASE_SECONDS.results);
    this.send('all', 'results', { winner, reason, nextMap: this.nextMapId(), roster: this.roster(), scores: { ...this.scores } });
  }
  private nextMapId(): MapId { return this.config.rotation ? MAP_IDS[(MAP_IDS.indexOf(this.config.map) + 1) % MAP_IDS.length] : this.config.map; }
  private nextMatch() {
    this.loadMap(this.nextMapId());
    for (const p of this.players.values()) { p.kills = p.deaths = p.score = 0; p.alive = false; p.respawnAt = this.now + 1500; p.inputs = []; }
    this.balanceBots();
    // Long enough for clients to rebuild the world before the countdown starts.
    this.setPhase('warmup'); this.rosterDirty = true;
    this.send('all', 'map', publicConfig(this.config), this.state());
  }

  // ---- output -------------------------------------------------------------------------------
  fx(e: FxEvent) { this.shared.push(e); }
  private toPlayer(p: SimPlayer, e: FxEvent) { if (p.bot) return; const l = this.personal.get(p.id); if (l) l.push(e); else this.personal.set(p.id, [e]); }

  state(): MatchState {
    const t = this.phase === 'live' || this.phase === 'warmup' ? this.timeLeft : Math.max(0, (this.phaseEnds - this.now) / 1000);
    return { phase: this.phase, map: this.config.map, mode: this.config.mode, timeLeft: t, scores: { ...this.scores }, round: this.round, objectives: this.mode.objectives.map((o) => ({ ...o })), attackers: this.map.attackers };
  }
  roster(): RosterEntry[] {
    return [...this.players.values()].map((p) => ({ id: p.id, nick: p.nick, team: p.team, nation: p.nation, cls: p.cls, primary: p.primary, bot: !!p.bot, alive: p.alive, online: p.online, kills: p.kills, deaths: p.deaths, score: p.score, ping: p.ping }));
  }
  private broadcast() {
    if (this.stateDirty || this.now - this.stateAt > 1000 || (this.mode.objectives.some((o) => o.progress > 0) && this.tickCount % 6 === 0)) { this.send('all', 'state', this.state()); this.stateDirty = false; this.stateAt = this.now; }
    if ((this.rosterDirty && this.now - this.rosterAt > 100) || this.now - this.rosterAt > 2500) { this.send('all', 'roster', this.roster()); this.rosterDirty = false; this.rosterAt = this.now; }
    const all: NetPlayer[] = [];
    for (const p of this.players.values()) {
      if (p.team === 'spectator' || !p.alive) continue;
      const m = p.body.move, w = p.body.weapon;
      const flags = PF.alive | (m.crouched ? PF.crouch : 0) | (m.sprinting ? PF.sprint : 0) | (w.ads > 0.5 ? PF.ads : 0) | (w.reload > 0 ? PF.reload : 0) | (m.grounded ? PF.grounded : 0) | (w.cur === SLOT.grenade ? PF.busy : 0) | (this.now < p.protectedUntil ? PF.protect : 0);
      all.push({ id: p.id, x: m.pos.x, y: m.pos.y, z: m.pos.z, yaw: p.yaw, pitch: p.pitch, flags, weapon: weaponIndex(currentWeapon(w).id) });
    }
    const grenades = this.grenades.map((g) => ({ id: g.id, weapon: weaponIndex(g.weapon), x: g.pos.x, y: g.pos.y, z: g.pos.z }));
    for (const p of this.players.values()) {
      if (p.bot || !p.online) continue;
      const self = p.team === 'spectator' ? null : { ack: p.lastSeq, hp: p.alive ? Math.max(1, p.hp) : 0, respawnIn: this.phase === 'live' && !this.mode.canRespawn(this, p) ? -1 : Math.max(0, (p.respawnAt - this.now) / 1000), frozen: this.phase === 'countdown', use: p.use, move: p.body.move, weapon: p.body.weapon };
      this.send(p.id, 'snap', encodeSnapshot({ time: this.now, self, players: all.filter((q) => q.id !== p.id), grenades }));
      const mine = this.personal.get(p.id), fx = mine?.length ? [...this.shared, ...mine] : this.shared;
      if (fx.length) this.send(p.id, 'fx', fx);
      if (mine) mine.length = 0;
    }
    this.shared = [];
  }
}
