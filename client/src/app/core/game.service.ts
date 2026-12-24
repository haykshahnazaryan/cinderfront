import { Injectable, inject } from '@angular/core';
import { MAP_IDS } from '@cf/maps';
import type { LoadoutRequest, RoomConfig, RoomSummary } from '@cf/shared/protocol';
import { environment } from '../../environments/environment';
import { Game } from '../../game/game';
import { PracticeTransport } from '../../game/net/practice-transport';
import { SocketTransport, type JoinResult } from '../../game/net/socket-transport';
import { GameStore } from './store';

/** Bridges Angular screens to the engine: starting, joining and leaving matches. */
@Injectable({ providedIn: 'root' })
export class GameService {
  private readonly store = inject(GameStore); game!: Game; private lobby: SocketTransport | null = null;
  /** ?server=wss://... overrides the built-in address, handy for self-hosters. */
  readonly serverUrl = new URLSearchParams(location.search).get('server') ?? environment.serverUrl;

  async boot(canvas: HTMLCanvasElement) {
    this.game = new Game(canvas, this.store.settings(), this.store); (window as unknown as { cinder: Game }).cinder = this.game;
    const inp = this.game.input;
    inp.onLockChange = (l) => { this.store.locked.set(l); if (!l && this.store.inMatch() && this.store.overlay() === 'none' && !this.store.chatMode() && !this.store.result() && !this.store.loadingView()) this.pause(); };
    inp.onAction = (a, down) => { if (a === 'scoreboard') this.store.scoreboard.set(down); else if (a === 'chatAll' || a === 'chatTeam') { this.store.chatMode.set(a === 'chatAll' ? 'all' : 'team'); inp.enabled = false; inp.release(); } else if (a === 'team') this.openDeploy(); else if (a === 'menu') this.pause(); };
    this.store.onReady = () => this.onReady(); document.addEventListener('pointerdown', () => void this.game.audio.unlock(), { capture: true }); document.addEventListener('keydown', () => void this.game.audio.unlock(), { capture: true });
    await this.game.init(); await this.backdrop();
  }
  private async backdrop() { await this.game.showMenu(MAP_IDS[Math.floor(Date.now() / 3.6e6) % MAP_IDS.length]); this.store.loadingView.set(null); void this.game.audio.playTheme(); }
  private onReady() { if (this.store.inMatch() && this.game.session?.active) { const t = this.store.me()?.team; if (!t || t === 'spectator') this.openDeploy(); else this.resume(); } }

  // ---- lobby --------------------------------------------------------------------------------
  private transport() {
    return (this.lobby ??= new SocketTransport(this.serverUrl, environment.production && !!this.serverUrl, (s) => {
      this.store.waking.set(true); if (this.store.loadingView()) this.store.loading(Math.min(0.95, s / 110), 'The free server is waking up. This can take two minutes.');
    }));
  }
  /** Gives up on a sleeping server and returns to the menu. */
  cancelWake() { this.lobby?.cancel(); }
  rooms(): Promise<RoomSummary[]> { return this.transport().rooms().catch((e) => { this.lobby = null; throw e; }).finally(() => this.store.waking.set(false)); }
  /** Starts the session first so the welcome message always finds a listener. */
  private async enter(fn: (t: SocketTransport) => Promise<JoinResult>): Promise<string> {
    const t = this.transport(); this.store.resetMatch(); this.store.online.set(true); this.game.startMatch(t); this.store.loadingView.set({ f: 0, label: 'Contacting headquarters' });
    try { const r = await fn(t); if (r.ok) { this.store.screen.set('match'); if (!this.store.loadingView()) this.onReady(); return ''; } this.abort(); return r.error; } catch (e) { this.abort(); const m = e instanceof Error ? e.message : 'Could not reach the server.'; return m === 'Cancelled.' ? '' : m; } finally { this.store.waking.set(false); }
  }
  private abort() { this.game.endMatch(); this.lobby = null; this.store.loadingView.set(null); void this.game.audio.playTheme(); }
  quick() { return this.enter((t) => t.quick(this.store.settings().nick)); }
  create(c: RoomConfig) { return this.enter((t) => t.create(c, this.store.settings().nick)); }
  join(id: string, password: string) { return this.enter((t) => t.join(id, password, this.store.settings().nick)); }
  practice(c: RoomConfig) { this.store.resetMatch(); this.store.online.set(false); const t = new PracticeTransport(c, this.store.settings().nick); this.game.startMatch(t); this.store.loadingView.set({ f: 0, label: 'Preparing the exercise' }); this.store.screen.set('match'); t.start(); }

  // ---- in match -----------------------------------------------------------------------------
  openDeploy() { this.game.input.enabled = false; this.store.overlay.set('deploy'); this.game.input.unlock(); }
  deploy(r: LoadoutRequest) { this.game.session?.loadout(r); this.resume(); }
  pause() { this.game.input.enabled = false; this.store.scoreboard.set(false); this.store.overlay.set('pause'); this.game.input.unlock(); }
  resume() { this.store.overlay.set('none'); this.store.chatMode.set(null); this.game.input.enabled = true; void this.game.input.lock(); }
  sendChat(text: string) { const m = this.store.chatMode(); if (text.trim() && m) this.game.session?.net.chat(text, m); this.store.chatMode.set(null); this.game.input.enabled = this.store.overlay() === 'none'; }
  async leave() { this.game.endMatch(); this.lobby = null; this.store.resetMatch(); this.store.screen.set('menu'); await this.backdrop(); }
  applySettings() { this.game.applySettings(this.store.settings()); }
  fullscreen() { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); }
}
