import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAP_META } from '@cf/maps';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';
import { RosterTableComponent } from './roster-table.component';
@Component({
  selector: 'cf-results', changeDetection: ChangeDetectionStrategy.OnPush, imports: [RosterTableComponent],
  template: `@if (store.result(); as r) { <div class="cf-panel"><h2>{{ title() }}</h2><p>{{ r.reason }}. Next map: {{ next() }}, starting shortly.</p><cf-roster [roster]="r.roster" [mode]="store.match()?.mode ?? 'tdm'" [self]="store.selfId()" [scores]="r.scores" /><button class="cf-btn" (click)="svc.leave()">Leave Match</button></div> }`,
  styles: `:host { position: absolute; inset: 0; display: grid; place-content: center; background: rgba(14,14,9,.62); z-index: 9; } .cf-panel { width: min(980px, 93vw); max-height: 90vh; overflow: auto; } h2 { font: 400 clamp(32px, 5vw, 58px)/1 var(--stencil); margin: 0; color: var(--ember); } p { font-family: var(--type); color: var(--paper-dim); margin: 10px 0 18px; } .cf-btn { margin-top: 18px; }`,
})
export class ResultsComponent { protected readonly store = inject(GameStore); protected readonly svc = inject(GameService); protected readonly next = computed(() => MAP_META[this.store.result()!.nextMap]?.name ?? ''); protected readonly title = computed(() => { const w = this.store.result()!.winner; return w === 'draw' ? 'No victor' : w === 'allies' ? 'Allied victory' : w === 'axis' ? 'Axis victory' : w === this.store.selfId() ? 'You win' : `${this.store.result()!.roster.find((r) => r.id === w)?.nick ?? 'Someone else'} wins`; }); }
