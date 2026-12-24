import { Injectable, computed, signal } from '@angular/core';
import type { ChatMessage, KillMessage, MatchResults, MatchState, PublicConfig, RosterEntry } from '@cf/shared/protocol';
import type { CompassMark, GameSettings, GameUi, HudState } from '../../game/ui/bridge';

export type Screen = 'menu' | 'browser' | 'create' | 'practice' | 'settings' | 'howto' | 'match';
export type Overlay = 'none' | 'deploy' | 'pause' | 'settings';
export interface FeedItem { key: number; killer: string; killerTeam: string; victim: string; victimTeam: string; weapon: string; head: boolean; mine: boolean; }
export interface ChatItem extends ChatMessage { key: number; }

const DEFAULTS: GameSettings = { quality: 'high', fov: 78, sensitivity: 1, adsSensitivity: 0.8, invertY: false, toggleAim: false, wheelSwitch: true, viewBob: true, master: 0.8, effects: 0.9, music: 0.55, voice: 0.85, ambience: 0.7, crosshair: '#e9e2c6', nick: '', showFps: false };
const KEY = 'cinderfront.settings';
const HUD: HudState = { hp: 100, ammo: 0, reserve: 0, weaponId: 'm1', slot: 0, grenades: 0, reloading: false, alive: false, respawnIn: 0, frozen: false, scoped: false, prompt: '', use: 0, spectating: '', aimName: '', aimTeam: '' };

/** Single source of truth for the interface, fed by the engine through the GameUi contract. */
@Injectable({ providedIn: 'root' })
export class GameStore implements GameUi {
  readonly screen = signal<Screen>('menu'); readonly overlay = signal<Overlay>('none');
  readonly loadingView = signal<{ f: number; label: string } | null>({ f: 0, label: 'Starting' }); readonly error = signal(''); readonly waking = signal(false);
  readonly settings = signal<GameSettings>(this.restore());
  readonly selfId = signal(0); readonly config = signal<PublicConfig | null>(null); readonly match = signal<MatchState | null>(null); readonly rosterList = signal<RosterEntry[]>([]);
  readonly hudState = signal<HudState>(HUD); readonly feed = signal<FeedItem[]>([]); readonly chatLog = signal<ChatItem[]>([]); readonly notices = signal<{ key: number; text: string }[]>([]);
  readonly result = signal<MatchResults | null>(null); readonly scoreboard = signal(false); readonly chatMode = signal<'all' | 'team' | null>(null); readonly link = signal<{ status: string; detail?: string } | null>(null);
  readonly hitMark = signal<{ key: number; head: boolean; kill: boolean } | null>(null); readonly wounds = signal<{ key: number; angle: number; amount: number }[]>([]); readonly locked = signal(false); readonly online = signal(true);
  readonly me = computed(() => this.rosterList().find((r) => r.id === this.selfId())); readonly inMatch = computed(() => this.screen() === 'match');
  /** Set by the HUD component; runs every frame outside change detection. */
  onFrame: ((yaw: number, spread: number, ads: number, marks: CompassMark[]) => void) | null = null; onReady: () => void = () => {};
  private key = 0;

  private restore(): GameSettings { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GameSettings>; const out = { ...DEFAULTS, ...s }; if (!['low', 'medium', 'high', 'ultra'].includes(out.quality)) out.quality = 'high'; if (!out.nick) out.nick = `Recruit${Math.floor(100 + Math.random() * 900)}`; return out; } catch { return { ...DEFAULTS, nick: 'Recruit' }; } }
  saveSettings(p: Partial<GameSettings>) { this.settings.update((s) => ({ ...s, ...p })); try { localStorage.setItem(KEY, JSON.stringify(this.settings())); } catch { /* storage may be blocked; settings still apply for this visit */ } }
  resetMatch() { this.match.set(null); this.rosterList.set([]); this.feed.set([]); this.chatLog.set([]); this.notices.set([]); this.result.set(null); this.scoreboard.set(false); this.chatMode.set(null); this.link.set(null); this.wounds.set([]); this.hudState.set(HUD); this.overlay.set('none'); }

  loading(f: number, label: string) { this.loadingView.set({ f, label }); }
  ready() { this.loadingView.set(null); this.onReady(); }
  self(id: number, c: PublicConfig) { this.selfId.set(id); this.config.set(c); }
  hud(h: HudState) { const a = this.hudState(); if ((Object.keys(h) as (keyof HudState)[]).some((k) => (k === 'use' || k === 'respawnIn' ? Math.abs(Number(a[k]) - Number(h[k])) > 0.04 : a[k] !== h[k]))) this.hudState.set(h); }
  frame(yaw: number, spread: number, ads: number, marks: CompassMark[]) { this.onFrame?.(yaw, spread, ads, marks); }
  state(s: MatchState) { this.match.set(s); }
  roster(r: RosterEntry[]) { this.rosterList.set(r); }
  kill(k: KillMessage) { const n = (id: number) => this.rosterList().find((r) => r.id === id), a = n(k.killer), v = n(k.victim), key = ++this.key; this.feed.update((f) => [...f.slice(-4), { key, killer: k.killer === k.victim ? '' : a?.nick ?? '', killerTeam: a?.team ?? '', victim: v?.nick ?? '?', victimTeam: v?.team ?? '', weapon: k.weapon, head: k.head, mine: k.killer === this.selfId() || k.victim === this.selfId() }]); setTimeout(() => this.feed.update((f) => f.filter((x) => x.key !== key)), 6000); }
  chat(c: ChatMessage) { const key = ++this.key; this.chatLog.update((l) => [...l.slice(-7), { ...c, key }]); setTimeout(() => this.chatLog.update((l) => l.filter((x) => x.key !== key)), 14000); }
  notice(text: string) { const key = ++this.key; this.notices.update((l) => [...l.slice(-2), { key, text }]); setTimeout(() => this.notices.update((l) => l.filter((x) => x.key !== key)), 4200); }
  results(r: MatchResults | null) { this.result.set(r); if (r) { this.overlay.set('none'); this.scoreboard.set(false); } }
  hit(head: boolean, kill: boolean) { const key = ++this.key; this.hitMark.set({ key, head, kill }); setTimeout(() => { if (this.hitMark()?.key === key) this.hitMark.set(null); }, kill ? 380 : 200); }
  hurt(angle: number, amount: number) { const key = ++this.key; this.wounds.update((w) => [...w.slice(-4), { key, angle, amount }]); setTimeout(() => this.wounds.update((w) => w.filter((x) => x.key !== key)), 1100); }
  connection(status: 'connected' | 'reconnecting' | 'lost', detail?: string) { this.link.set(status === 'connected' ? null : { status, detail }); }
}
