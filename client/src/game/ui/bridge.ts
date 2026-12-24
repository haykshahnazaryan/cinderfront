import type { Team } from '@cf/characters';
import type { ChatMessage, KillMessage, MatchResults, MatchState, PublicConfig, RosterEntry } from '@cf/shared/protocol';

export interface HudState {
  hp: number; ammo: number; reserve: number; weaponId: string; slot: number; grenades: number; reloading: boolean;
  alive: boolean; respawnIn: number; frozen: boolean; scoped: boolean; prompt: string; use: number; spectating: string; aimName: string; aimTeam: Team | '';
}
export interface CompassMark { label: string; bearing: number; hot: boolean; }

/** The only thing the engine knows about the interface. Implemented by the Angular GameStore. */
export interface GameUi {
  loading(fraction: number, label: string): void;
  ready(): void;
  self(id: number, config: PublicConfig): void;
  hud(h: HudState): void;
  /** Called every rendered frame; implementations should write styles directly. */
  frame(yaw: number, spreadPx: number, ads: number, marks: CompassMark[]): void;
  state(s: MatchState): void;
  roster(r: RosterEntry[]): void;
  kill(k: KillMessage): void;
  chat(c: ChatMessage): void;
  notice(text: string): void;
  results(r: MatchResults | null): void;
  hit(head: boolean, kill: boolean): void;
  hurt(angle: number, amount: number): void;
  connection(status: 'connected' | 'reconnecting' | 'lost', detail?: string): void;
}
export interface GameSettings {
  quality: 'low' | 'medium' | 'high' | 'ultra'; fov: number; sensitivity: number; adsSensitivity: number; invertY: boolean; toggleAim: boolean; wheelSwitch: boolean; viewBob: boolean;
  master: number; effects: number; music: number; voice: number; ambience: number; crosshair: string; nick: string; showFps: boolean;
}
