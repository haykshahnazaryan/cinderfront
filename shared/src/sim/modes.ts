import type { Team } from '@cf/characters';
import { PHASE_SECONDS } from '../constants';
import { Btn } from '../input';
import { dist3, type Rng, type Vec3 } from '../math';
import type { ModeId, ObjectiveState } from '../protocol';
import type { Match } from './match';
import type { SimPlayer } from './player';

export interface BotGoal { pos: Vec3; radius: number; use: boolean; }

/** Rules for one game mode. The match owns players and time; the mode decides scoring and victory. */
export abstract class GameMode {
  readonly teams: boolean = true;
  objectives: ObjectiveState[] = [];
  start(_m: Match) {}
  tick(_m: Match, _dt: number) {}
  onKill(_m: Match, _killer: SimPlayer | null, _victim: SimPlayer) {}
  canRespawn(_m: Match, _p: SimPlayer) { return true; }
  onTimeUp(m: Match) { m.finishByScore('Time expired'); }
  botGoal(_m: Match, _p: SimPlayer, _r: Rng): BotGoal | null { return null; }
  /** Somewhere interesting to patrol: usually a contested hotspot, sometimes anywhere. */
  botRoam(m: Match, _p: SimPlayer, r: Rng): Vec3 {
    if (r.chance(0.25)) return m.nav.pos(r.pick(m.nav.reachable));
    const [x, y, z] = r.pick(m.map.hotspots);
    return { x: x + r.range(-6, 6), y, z: z + r.range(-6, 6) };
  }
}

class TeamDeathmatch extends GameMode {
  override onKill(m: Match, killer: SimPlayer | null, victim: SimPlayer) {
    if (killer && killer !== victim && m.hostile(killer, victim)) m.addScore(killer.team as Team, 1);
    if (Math.max(m.scores.allies, m.scores.axis) >= m.config.scoreLimit) m.finishByScore('Kill limit reached');
  }
}

class FreeForAll extends GameMode {
  override readonly teams = false;
  override onKill(m: Match, killer: SimPlayer | null) {
    if (killer && killer.kills >= m.config.scoreLimit) m.finish(killer.id, 'Kill limit reached');
  }
  override onTimeUp(m: Match) {
    const [a, b] = [...m.players.values()].filter((p) => p.team !== 'spectator').sort((x, y) => y.kills - x.kills || x.deaths - y.deaths);
    m.finish(!a || (b && a.kills === b.kills && a.deaths === b.deaths) ? 'draw' : a.id, 'Time expired');
  }
}

/** Attackers plant timed charges on two targets; defenders stop them or run out the clock. */
class ObjectiveMode extends GameMode {
  static readonly PLANT = 4; static readonly DEFUSE = 5; static readonly FUSE = 30;
  override start(m: Match) { this.objectives = m.map.objectives.map((o) => ({ id: o.id, state: 'intact', progress: 0, fuse: 0 })); }
  override tick(m: Match, dt: number) {
    for (const o of this.objectives) {
      const def = m.map.objectives.find((d) => d.id === o.id)!, at = { x: def.pos[0], y: def.pos[1], z: def.pos[2] };
      if (o.state === 'destroyed') continue;
      if (o.state === 'planted' && (o.fuse -= dt) <= 0) { this.destroy(m, o, at); if (m.phase !== 'live') return; continue; }
      const side: Team = o.state === 'intact' ? m.map.attackers : m.map.attackers === 'allies' ? 'axis' : 'allies';
      const need = o.state === 'intact' ? ObjectiveMode.PLANT : ObjectiveMode.DEFUSE;
      let best: SimPlayer | null = null;
      for (const p of m.players.values()) {
        const near = p.alive && p.team === side && p.using && dist3(p.body.move.pos, at) < def.radius;
        if (near && (!best || p.use > best.use)) best = p;
      }
      for (const p of m.players.values()) if (p === best) p.use += dt; else if (p.team === side && p.use > 0 && dist3(p.body.move.pos, at) < def.radius + 3) p.use = 0;
      o.progress = best ? Math.min(1, best.use / need) : 0;
      if (best && best.use >= need) {
        best.use = 0; best.score += 30; o.progress = 0;
        if (o.state === 'intact') { o.state = 'planted'; o.fuse = ObjectiveMode.FUSE; m.notice(`Charge planted: ${def.label}`); }
        else { o.state = 'intact'; o.fuse = 0; m.notice(`Charge defused: ${def.label}`); }
        m.stateDirty = true;
      }
    }
  }
  private destroy(m: Match, o: ObjectiveState, at: Vec3) {
    o.state = 'destroyed'; o.fuse = 0; m.stateDirty = true;
    m.explode({ ...at, y: at.y + 0.6 }, null, 'charge', 1.6);
    m.addScore(m.map.attackers, 1); m.notice(`${m.map.objectives.find((d) => d.id === o.id)!.label} destroyed`);
    if (this.objectives.every((x) => x.state === 'destroyed')) m.finish(m.map.attackers, 'All targets destroyed');
  }
  override onTimeUp(m: Match) {
    if (this.objectives.some((o) => o.state === 'planted')) { m.timeLeft = 0.5; return; } // A live charge plays out.
    m.finish(m.map.attackers === 'allies' ? 'axis' : 'allies', 'Targets held');
  }
  override botGoal(m: Match, p: SimPlayer): BotGoal | null {
    const open = this.objectives.filter((o) => o.state !== 'destroyed');
    if (!open.length) return null;
    const planted = open.find((o) => o.state === 'planted'), attacking = p.team === m.map.attackers;
    // A few defenders roam; the rest split between targets and collapse on a planted charge.
    if (!attacking && !planted && p.id % 4 === 3) return null;
    const o = planted && !attacking ? planted : open[p.id % open.length], def = m.map.objectives.find((d) => d.id === o.id)!;
    const pos = { x: def.pos[0], y: def.pos[1], z: def.pos[2] }, use = attacking ? o.state === 'intact' : o.state === 'planted';
    if (!use) { const a = p.id * 2.4; pos.x += Math.cos(a) * 5; pos.z += Math.sin(a) * 5; }
    return { pos, radius: use ? def.radius : 0, use };
  }
}

/** One life per round; the surviving team scores. */
class RoundMode extends GameMode {
  static readonly ROUND_SECONDS = 150;
  private left = 0;
  override start() { this.left = RoundMode.ROUND_SECONDS; }
  override canRespawn(m: Match) { return m.phase !== 'live'; }
  override tick(m: Match, dt: number) {
    this.left -= dt;
    const n = { allies: 0, axis: 0 }, total = { allies: 0, axis: 0 };
    for (const p of m.players.values()) if (p.team !== 'spectator') { total[p.team]++; if (p.alive) n[p.team]++; }
    if (!total.allies || !total.axis) return;
    let winner: Team | 'draw' | null = null;
    if (!n.allies && !n.axis) winner = 'draw'; else if (!n.axis) winner = 'allies'; else if (!n.allies) winner = 'axis';
    else if (this.left <= 0) winner = n.allies === n.axis ? 'draw' : n.allies > n.axis ? 'allies' : 'axis';
    if (!winner) return;
    if (winner !== 'draw') m.addScore(winner, 1);
    if (Math.max(m.scores.allies, m.scores.axis) >= m.config.scoreLimit) return m.finishByScore('Round limit reached');
    m.notice(winner === 'draw' ? 'Round drawn' : `${winner === 'allies' ? 'Allied' : 'Axis'} forces win the round`);
    m.setPhase('roundEnd', PHASE_SECONDS.roundEnd);
  }
  override onTimeUp(m: Match) { m.finishByScore('Time expired'); }
}

export const createMode = (id: ModeId): GameMode =>
  id === 'ffa' ? new FreeForAll() : id === 'objective' ? new ObjectiveMode() : id === 'rounds' ? new RoundMode() : new TeamDeathmatch();
export const isUsing = (buttons: number) => (buttons & Btn.use) !== 0;
