import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAP_META } from '@cf/maps';
import { MODES, type RoomSummary } from '@cf/shared/protocol';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';

@Component({
  selector: 'cf-browser', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page">
      <h2 class="cf-title">Server Browser</h2>
      <div class="cf-row"><button class="cf-btn" (click)="refresh()" [disabled]="loading()">{{ loading() ? (store.waking() ? 'Waking server' : 'Searching') : 'Refresh' }}</button><button class="cf-btn" (click)="store.screen.set('create')">Create Server</button><label class="cf-check"><input type="checkbox" (change)="hideFull.set($any($event.target).checked)">Hide full</label><label class="cf-check"><input type="checkbox" (change)="hideLocked.set($any($event.target).checked)">Hide passworded</label></div>
      <div class="cf-panel list">
        @if (rows().length) {
          <table><thead><tr><th>Server</th><th>Map</th><th>Mode</th><th>Players</th><th>Bots</th><th><span class="sr">Join</span></th></tr></thead><tbody>
            @for (r of rows(); track r.id) { <tr><td><b>{{ r.name }}</b><small>{{ r.id }}{{ r.locked ? ', password' : '' }}{{ r.friendlyFire ? ', friendly fire' : '' }}</small></td><td>{{ map(r) }}</td><td>{{ mode(r) }}</td><td>{{ r.players }} / {{ r.maxPlayers }}</td><td>{{ r.botsNow }}</td>
              <td class="act">@if (r.locked && asking() === r.id) { <input #pw type="password" placeholder="Password" aria-label="Server password" maxlength="32"><button class="cf-btn primary" (click)="join(r.id, pw.value)">Join</button> } @else { <button class="cf-btn" [disabled]="r.players >= r.maxPlayers" (click)="r.locked ? asking.set(r.id) : join(r.id, '')">{{ r.players >= r.maxPlayers ? 'Full' : 'Join' }}</button> }</td></tr> }
          </tbody></table>
        } @else if (store.waking()) { <p class="empty">The free server sleeps when nobody is playing. It is waking up now, which can take two minutes.</p> } @else if (!loading()) { <p class="empty">{{ error() ? 'No connection to the multiplayer server.' : 'No public servers are running. Create one and others will see it here.' }}</p> }
      </div>
      <p class="cf-error" role="alert">{{ error() }}</p><div class="cf-row"><button class="cf-btn ghost" (click)="store.screen.set('menu')">Back</button></div>
    </main>`,
  styles: `.list { flex: 1; overflow: auto; max-width: 1080px; width: 100%; min-height: 220px; } table { width: 100%; border-collapse: collapse; } th { text-align: left; font-weight: 500; font-size: 14px; color: var(--paper-dim); padding: 6px 10px; } td { padding: 10px; border-top: 1px solid var(--line); font-size: 17px; font-variant-numeric: tabular-nums; } small { display: block; color: var(--paper-dim); font-size: 13px; } .act { text-align: right; white-space: nowrap; } .act input { background: #191a12; border: 1px solid var(--line); padding: 9px; width: 130px; margin-right: 6px; user-select: text; } .empty { font-family: var(--type); color: var(--paper-dim); } .sr { position: absolute; clip-path: inset(50%); }`,
})
export class BrowserComponent {
  protected readonly store = inject(GameStore); private readonly svc = inject(GameService); private readonly all = signal<RoomSummary[]>([]); protected readonly loading = signal(false); protected readonly error = signal(''); protected readonly asking = signal(''); protected readonly hideFull = signal(false); protected readonly hideLocked = signal(false);
  protected readonly rows = computed(() => this.all().filter((r) => (!this.hideFull() || r.players < r.maxPlayers) && (!this.hideLocked() || !r.locked)).sort((a, b) => b.players - a.players));
  constructor() { void this.refresh(); }
  protected map(r: RoomSummary) { return MAP_META[r.map]?.name ?? r.map; } protected mode(r: RoomSummary) { return MODES[r.mode].label; }
  protected async refresh() { this.loading.set(true); this.error.set(''); try { this.all.set(await this.svc.rooms()); } catch (e) { this.all.set([]); this.error.set(e instanceof Error ? e.message : 'Search failed.'); } this.loading.set(false); }
  protected async join(id: string, pw: string) { const e = await this.svc.join(id, pw); if (e) { this.error.set(e); this.store.screen.set('browser'); } }
}
