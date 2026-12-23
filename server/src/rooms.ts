import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { ROOM_LIMITS, SERVER_TICK_HZ } from '@cf/shared/constants';
import { Match, publicConfig, type Send } from '@cf/shared/sim/match';
import type { RoomConfig, RoomSummary, Welcome } from '@cf/shared/protocol';

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** One match plus the sockets attached to it. */
export class Room {
  readonly match: Match;
  private readonly sockets = new Map<number, Socket>();
  emptySince = Date.now();
  constructor(readonly id: string, readonly config: RoomConfig) {
    const send: Send = (to, type, ...args) => {
      if (to === 'all') { for (const s of this.sockets.values()) s.emit(type, ...args); return; }
      const s = this.sockets.get(to);
      if (!s) return;
      // Snapshots are disposable: on a congested link it is better to skip one than to queue it.
      if (type === 'snap') s.volatile.emit(type, Buffer.from(args[0] as ArrayBuffer)); else s.emit(type, ...args);
    };
    this.match = new Match(config, send);
  }
  get online() { return this.sockets.size; }

  join(socket: Socket, nick: string, password: string, token: string | null): { ok: true; id: number } | { ok: false; error: string } {
    const back = token ? [...this.match.players.values()].find((p) => !p.bot && same(p.token, token)) : undefined;
    if (!back && this.config.password && !same(this.config.password, password)) return { ok: false, error: 'Wrong password.' };
    if (back) { const old = this.sockets.get(back.id); if (old && old !== socket) old.disconnect(true); this.match.setOnline(back.id, true); }
    const p = back ?? this.match.addPlayer(this.unique(nick), randomUUID());
    if (!p) return { ok: false, error: 'That server is full.' };
    this.sockets.set(p.id, socket);
    if (back) { p.lastSeq = 0; p.inputs = []; }
    const welcome: Welcome = { selfId: p.id, roomId: this.id, config: publicConfig(this.config), state: this.match.state(), roster: this.match.roster(), token: p.token };
    socket.emit('welcome', welcome);
    if (back) this.match.notice(`${p.nick} reconnected`);
    return { ok: true, id: p.id };
  }
  private unique(nick: string) { const used = new Set([...this.match.players.values()].map((p) => p.nick)); let n = nick; for (let i = 2; used.has(n); i++) n = `${nick.slice(0, ROOM_LIMITS.nickLength - 3)} ${i}`; return n; }

  /** `left` removes the player at once; a dropped connection keeps the slot for a while. */
  detach(id: number, socket: Socket, left: boolean) {
    if (this.sockets.get(id) !== socket) return;
    this.sockets.delete(id);
    if (left) this.match.removePlayer(id); else this.match.setOnline(id, false);
    if (!this.sockets.size) this.emptySince = Date.now();
  }
  tick(dt: number) {
    if (this.sockets.size) this.match.tick(dt);
    for (const p of [...this.match.players.values()]) if (!p.bot && !p.online && !this.sockets.has(p.id) && this.match.now - p.offlineAt > ROOM_LIMITS.reconnectMs) this.match.removePlayer(p.id);
  }
  summary(): RoomSummary { return { ...publicConfig(this.config), id: this.id, players: this.match.humans, botsNow: this.match.botCount, phase: this.match.phase }; }
}

/** Creates, lists and retires rooms, and drives every match from one drift-corrected loop. */
export class RoomManager {
  readonly rooms = new Map<string, Room>();
  private timer: NodeJS.Timeout | null = null; private next = 0; private last = 0;
  /** Exponentially smoothed tick duration in ms, reported by /health. */
  load = 0;
  constructor(private readonly maxRooms: number) {}

  create(config: RoomConfig): Room | null {
    if (this.rooms.size >= this.maxRooms) this.sweep(0);
    if (this.rooms.size >= this.maxRooms) return null;
    let id = ''; do id = randomBytes(4).toString('hex').slice(0, 6).toUpperCase(); while (this.rooms.has(id));
    const room = new Room(id, config); this.rooms.set(id, room);
    return room;
  }
  list(): RoomSummary[] { return [...this.rooms.values()].filter((r) => !r.config.isPrivate).map((r) => r.summary()); }
  /** The busiest open public room, optionally on a particular map. */
  best(map?: string): Room | null {
    return [...this.rooms.values()].filter((r) => !r.config.isPrivate && !r.config.password && r.match.humans < r.config.maxPlayers && (!map || r.config.map === map)).sort((a, b) => b.match.humans - a.match.humans)[0] ?? null;
  }
  private sweep(ms: number) { for (const [id, r] of this.rooms) if (!r.online && Date.now() - r.emptySince > ms) this.rooms.delete(id); }

  start(_io: Server) {
    const step = 1000 / SERVER_TICK_HZ; this.next = this.last = performance.now(); let sweep = 0;
    const loop = () => {
      const now = performance.now();
      let n = 0;
      while (this.next <= now && n++ < 5) {
        for (const r of this.rooms.values()) { try { r.tick(1 / SERVER_TICK_HZ); } catch (e) { console.error(`[room ${r.id}]`, e); } }
        this.next += step;
      }
      if (this.next < now) this.next = now + step; // Far behind (suspend, GC): drop time instead of spiralling.
      this.load += (performance.now() - now - this.load) * 0.05;
      if (now - sweep > 5000) { sweep = now; this.sweep(ROOM_LIMITS.reconnectMs); }
      this.timer = setTimeout(loop, Math.max(0, this.next - performance.now()));
    };
    loop();
  }
  stop() { if (this.timer) clearTimeout(this.timer); }
}
