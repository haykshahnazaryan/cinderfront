import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAP_META } from '@cf/maps';
import { MODES } from '@cf/shared/protocol';
import { GameStore } from '../core/store';
import { RosterTableComponent } from './roster-table.component';
@Component({
  selector: 'cf-scoreboard', changeDetection: ChangeDetectionStrategy.OnPush, imports: [RosterTableComponent],
  template: `<div class="cf-panel"><header><b>{{ store.config()?.name }}</b><span>{{ sub() }}</span></header><cf-roster [roster]="store.rosterList()" [mode]="store.match()?.mode ?? 'tdm'" [self]="store.selfId()" [scores]="store.match()?.scores ?? { allies: 0, axis: 0 }" /></div>`,
  styles: `:host { position: absolute; inset: 0; display: grid; place-content: center; z-index: 8; pointer-events: none; } .cf-panel { width: min(960px, 92vw); max-height: 84vh; overflow: auto; } header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; } header b { font: 400 24px var(--stencil); } header span { color: var(--paper-dim); }`,
})
export class ScoreboardComponent { protected readonly store = inject(GameStore); protected readonly sub = computed(() => { const c = this.store.config(); return c ? `${MAP_META[c.map]?.name}, ${MODES[c.mode].label}` : ''; }); }
