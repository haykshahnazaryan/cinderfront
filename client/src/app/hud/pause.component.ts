import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';
@Component({
  selector: 'cf-pause', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="cf-panel"><h2 class="cf-title">Paused</h2>@if (store.online()) { <p>The battle goes on without you. Server code <button class="code" (click)="copy()" title="Copy the server code">{{ room() }}</button>{{ copied() ? ' copied' : '' }}</p> }<button class="cf-btn primary" (click)="svc.resume()">Resume</button><button class="cf-btn" (click)="svc.openDeploy()">Change Team or Class</button><button class="cf-btn" (click)="store.overlay.set('settings')">Settings</button><button class="cf-btn" (click)="svc.fullscreen()">Fullscreen</button><button class="cf-btn" (click)="svc.leave()">Leave Match</button></div>`,
  styles: `:host { position: absolute; inset: 0; display: grid; place-content: center; background: rgba(14,14,9,.6); z-index: 9; } .cf-panel { display: grid; gap: 10px; width: min(380px, 90vw); } p { margin: 0 0 6px; color: var(--paper-dim); line-height: 1.5; } .code { background: #191a12; border: 1px solid var(--line); padding: 1px 8px; font-family: var(--type); color: var(--ember); }`,
})
export class PauseComponent { protected readonly store = inject(GameStore); protected readonly svc = inject(GameService); protected readonly copied = signal(false); protected room() { return this.svc.game.session?.roomId ?? ''; } protected copy() { void navigator.clipboard?.writeText(this.room()).then(() => this.copied.set(true), () => {}); } }
