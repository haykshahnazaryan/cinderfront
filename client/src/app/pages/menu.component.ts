import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { GameService } from '../core/game.service';
import { GameStore, type Screen } from '../core/store';

@Component({
  selector: 'cf-menu', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page">
      <header><h1>CINDERFRONT</h1><p>Eastern and Western Fronts, 1942 to 1945</p></header>
      <nav aria-label="Main menu">
        <button class="main" (click)="quick()" [disabled]="busy()">Quick Match</button>
        <button (click)="go('browser')">Play Online</button>
        <button (click)="go('create')">Create Server</button>
        <button (click)="joining.set(!joining())" [attr.aria-expanded]="joining()">Join Server</button>
        @if (joining()) { <form class="join" (submit)="join($event, code.value, pass.value)"><label>Server code<input #code maxlength="6" autocomplete="off" placeholder="4F2A9C"></label><label>Password<input #pass type="password" maxlength="32" placeholder="If required" autocomplete="off"></label><button class="cf-btn primary" [disabled]="busy()">Join</button></form> }
        <button (click)="go('browser')">Server Browser</button>
        <button (click)="go('practice')">Practice with Bots</button>
        <button (click)="go('settings')">Settings</button>
        <button (click)="go('howto')">How to Play</button>
        <button (click)="svc.fullscreen()">Fullscreen</button>
      </nav>
      <p class="cf-error" role="alert">{{ error() }}</p>
      <label class="nick">Playing as <input [value]="store.settings().nick" maxlength="18" (change)="rename($any($event.target).value)" aria-label="Nickname"></label>
    </main>`,
  styles: `
    .cf-page { justify-content: space-between; gap: 14px; } h1 { font: 400 clamp(44px, 8.4vw, 118px)/.9 var(--stencil); letter-spacing: .02em; margin: 0; color: #e6dcbd; text-shadow: 0 3px 0 rgba(0,0,0,.45); } header p { font: 400 clamp(14px, 1.4vw, 19px) var(--type); color: var(--paper-dim); margin: 14px 0 0 4px; }
    nav { display: grid; justify-items: start; gap: 2px; } nav > button { background: none; border: 0; padding: 7px 14px 7px 4px; font-size: clamp(18px, 1.9vw, 25px); font-weight: 500; color: var(--paper); border-left: 3px solid transparent; transition: padding .12s, border-color .12s, color .12s; }
    nav > button:hover, nav > button:focus-visible { padding-left: 16px; border-color: var(--ember); color: #fff3d2; } nav > .main { font-size: clamp(24px, 2.7vw, 36px); color: var(--ember); } nav > .main:hover { color: #f5aa55; }
    .join { display: flex; gap: 10px; align-items: end; padding: 12px; background: var(--panel); border: 1px solid var(--line); flex-wrap: wrap; } .join label { display: grid; gap: 4px; font-size: 13px; color: var(--paper-dim); } .join input, .nick input { background: #191a12; border: 1px solid var(--line); padding: 9px 11px; color: var(--paper); width: 150px; user-select: text; } .join input:first-of-type { text-transform: uppercase; }
    .nick { color: var(--paper-dim); font-size: 15px; } .nick input { margin-left: 8px; width: 190px; }`,
})
export class MenuComponent {
  protected readonly store = inject(GameStore); protected readonly svc = inject(GameService); protected readonly joining = signal(false); protected readonly busy = signal(false); protected readonly error = signal('');
  protected go(s: Screen) { this.svc.game.audio.click(); this.store.screen.set(s); }
  protected rename(v: string) { this.store.saveSettings({ nick: v.trim() || 'Recruit' }); }
  private async run(p: Promise<string>) { this.busy.set(true); this.error.set(''); const e = await p; this.busy.set(false); if (e) this.error.set(`${e} You can still practice with bots offline.`); }
  protected quick() { void this.run(this.svc.quick()); }
  protected join(e: Event, code: string, pass: string) { e.preventDefault(); if (!code.trim()) { this.error.set('Enter the server code first.'); return; } void this.run(this.svc.join(code.trim(), pass)); }
}
