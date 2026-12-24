import { io, type Socket } from 'socket.io-client';
import { PROTOCOL_VERSION } from '@cf/shared/constants';
import { encodeInputs, type InputCmd } from '@cf/shared/input';
import type { LoadoutRequest, RoomConfig, RoomSummary, Welcome } from '@cf/shared/protocol';
import { SERVER_EVENTS, Transport } from './transport';

export type JoinResult = { ok: true; id: string } | { ok: false; error: string };

/** Socket.IO connection with room management and automatic rejoin after a dropped link. */
export class SocketTransport extends Transport {
  readonly online = true;
  private readonly socket: Socket;
  private session: { roomId: string; token: string; nick: string } | null = null;
  private dropped = false;

  private cancelled = false;

  /** `patient` waits for hosts that sleep when idle; `onWaking` reports how long that has taken. */
  constructor(private readonly url: string, private readonly patient = false, private readonly onWaking: (seconds: number) => void = () => {}) {
    super();
    this.socket = io(url || undefined, { transports: ['websocket', 'polling'], auth: { v: PROTOCOL_VERSION }, reconnectionDelay: 500, reconnectionDelayMax: 4000, timeout: 6000, autoConnect: false });
    for (const e of SERVER_EVENTS) this.socket.on(e, (...a: unknown[]) => {
      if (e === 'welcome' && this.session) { const w = a[0] as Welcome; this.session.roomId = w.roomId; this.session.token = w.token; }
      this.dispatch(e, a);
    });
    this.socket.on('rtt', (ack: () => void) => ack());
    this.socket.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') return;
      this.dropped = true; this.onStatus('reconnecting');
      if (reason === 'io server disconnect') this.socket.connect();
    });
    this.socket.on('connect', () => { if (this.dropped && this.session) void this.rejoin(); this.dropped = false; });
  }
  /** Polls the health endpoint, which also wakes a sleeping host, until the maps are loaded. */
  private async wake() {
    const t0 = performance.now(), seconds = () => (performance.now() - t0) / 1000;
    while (seconds() < 180) {
      if (this.cancelled) throw new Error('Cancelled.');
      const h = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? (r.json() as Promise<{ ready?: boolean }>) : null), () => null);
      if (h?.ready) return;
      this.onWaking(seconds()); await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error('The multiplayer server is not reachable.');
  }
  cancel() { this.cancelled = true; }

  async connect(): Promise<void> {
    if (this.socket.connected) return;
    if (this.patient) await this.wake();
    return new Promise((ok, fail) => {
      const done = () => { this.socket.off('connect', good); this.socket.off('connect_error', bad); clearTimeout(t); };
      const good = () => { done(); ok(); }, bad = (e: Error) => { done(); this.socket.disconnect(); fail(new Error(/date|many/.test(e.message) ? e.message : 'The multiplayer server is not reachable.')); };
      const t = setTimeout(() => bad(new Error('timeout')), 9000);
      this.socket.on('connect', good); this.socket.on('connect_error', bad); this.socket.connect();
    });
  }
  private async ask<T>(event: string, ...args: unknown[]): Promise<T> {
    await this.connect();
    try { return (await this.socket.timeout(8000).emitWithAck(event, ...args)) as T; } catch { throw new Error('The server did not answer in time.'); }
  }
  private async enter(nick: string, event: string, ...args: unknown[]): Promise<JoinResult> {
    this.session = { roomId: '', token: '', nick };
    const r = await this.ask<JoinResult>(event, ...args);
    if (!r.ok) this.session = null;
    return r;
  }
  rooms() { return this.ask<RoomSummary[]>('rooms'); }
  create(c: RoomConfig, nick: string) { return this.enter(nick, 'create', c, nick); }
  join(id: string, password: string, nick: string) { return this.enter(nick, 'join', { id, password, nick }); }
  quick(nick: string) { return this.enter(nick, 'quick', { nick }); }
  private async rejoin() {
    const s = this.session!;
    try { const r = await this.ask<JoinResult>('join', { id: s.roomId, nick: s.nick, token: s.token }); if (r.ok) this.onStatus('connected'); else { this.session = null; this.onStatus('lost', r.error); } }
    catch { if (this.session) this.onStatus('reconnecting'); }
  }
  /** Drops the raw connection without leaving, to exercise reconnection in tests. */
  simulateDrop() { this.socket.io.engine.close(); }

  inputs(cmds: InputCmd[]) { if (this.socket.connected) this.socket.emit('i', encodeInputs(cmds)); }
  loadout(r: LoadoutRequest) { this.socket.emit('loadout', r); }
  chat(text: string, scope: 'all' | 'team') { this.socket.emit('chat', text, scope); }
  leave() { this.session = null; this.socket.emit('leave'); this.socket.disconnect(); }
}
