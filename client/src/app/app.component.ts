import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import type { MapId } from '@cf/maps';
import { ExploreSession } from '../game/explore';
import type { QualityId } from '../game/render/quality';
import { GameService } from './core/game.service';
import { GameStore } from './core/store';
import { HudComponent } from './hud/hud.component';
import { ChatComponent } from './hud/chat.component';
import { DeployComponent } from './hud/deploy.component';
import { PauseComponent } from './hud/pause.component';
import { ResultsComponent } from './hud/results.component';
import { ScoreboardComponent } from './hud/scoreboard.component';
import { BrowserComponent } from './pages/browser.component';
import { HowtoComponent } from './pages/howto.component';
import { MenuComponent } from './pages/menu.component';
import { ServerFormComponent } from './pages/server-form.component';
import { SettingsComponent } from './pages/settings.component';

@Component({
  selector: 'cf-root', changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HudComponent, ChatComponent, DeployComponent, PauseComponent, ResultsComponent, ScoreboardComponent, BrowserComponent, HowtoComponent, MenuComponent, ServerFormComponent, SettingsComponent],
  template: `
    <canvas #canvas aria-label="Game view"></canvas>
    @if (failed()) { <div class="fatal" role="alert"><h1>Cinderfront could not start</h1><p>{{ failed() }}</p><p>The game needs WebGL 2. Update your browser or enable hardware acceleration, then reload.</p></div> }
    @else if (!explore) {
      @if (store.inMatch() && !store.loadingView()) {
        <cf-hud [class.off]="store.overlay() === 'deploy' || store.overlay() === 'settings'" /> <cf-chat />
        @if (store.result()) { <cf-results /> } @else if (store.scoreboard()) { <cf-scoreboard /> }
        @switch (store.overlay()) { @case ('deploy') { <cf-deploy /> } @case ('pause') { <cf-pause /> } @case ('settings') { <cf-settings [inMatch]="true" (closed)="store.overlay.set('pause')" /> } }
      }
      @if (!store.inMatch() && booted()) {
        <div class="shade"></div>
        @switch (store.screen()) { @case ('menu') { <cf-menu /> } @case ('browser') { <cf-browser /> } @case ('create') { <cf-server-form [practice]="false" /> } @case ('practice') { <cf-server-form [practice]="true" /> } @case ('settings') { <cf-settings (closed)="store.screen.set('menu')" /> } @case ('howto') { <cf-howto /> } }
      }
      @if (store.loadingView(); as l) { <div class="loading" role="status"><div class="brand">CINDERFRONT</div><div class="bar"><i [style.transform]="'scaleX(' + l.f + ')'"></i></div><p>{{ l.label }}</p>@if (store.waking() && !store.inMatch()) { <button class="cf-btn" (click)="svc.cancelWake()">Cancel</button> }</div> }
    }`,
  styles: `
    :host { position: fixed; inset: 0; } canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
    .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(14,14,9,.88) 0%, rgba(14,14,9,.55) 42%, rgba(14,14,9,.12) 75%), linear-gradient(0deg, rgba(14,14,9,.75), transparent 34%); pointer-events: none; }
    .loading { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: #12130d; z-index: 50; } .brand { font: 400 clamp(34px, 6vw, 68px)/1 var(--stencil); letter-spacing: .06em; color: var(--paper); }
    .bar { width: min(420px, 70vw); height: 4px; background: rgba(214,200,160,.16); } .bar i { display: block; height: 100%; background: var(--ember); transform-origin: left; transition: transform .2s; } .loading p { margin: 0; font-family: var(--type); color: var(--paper-dim); }
    .off { visibility: hidden; }
    .fatal { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; padding: 24px; background: #12130d; } .fatal h1 { font-family: var(--stencil); font-weight: 400; }`,
})
export class AppComponent {
  protected readonly store = inject(GameStore); protected readonly svc = inject(GameService); protected readonly booted = signal(false); protected readonly failed = signal('');
  protected readonly explore = new URLSearchParams(location.search).get('explore'); private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  constructor() {
    afterNextRender(async () => {
      try {
        if (this.explore) { const s = await ExploreSession.start(this.canvas().nativeElement, this.explore as MapId, (new URLSearchParams(location.search).get('q') ?? 'high') as QualityId, () => {}); (window as unknown as { cf: unknown }).cf = s; return; }
        await this.svc.boot(this.canvas().nativeElement); this.booted.set(true);
      } catch (e) { console.error(e); this.failed.set(e instanceof Error ? e.message : String(e)); }
    });
  }
}
