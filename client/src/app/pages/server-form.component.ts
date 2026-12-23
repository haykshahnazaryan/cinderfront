import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MAP_IDS, MAP_META, type MapId, type MapMeta } from '@cf/maps';
import { MODES, type BotSkill, type ModeId, type RoomConfig } from '@cf/shared/protocol';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';

@Component({
  selector: 'cf-server-form', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page">
      <h2 class="cf-title">{{ practice() ? 'Practice with Bots' : 'Create Server' }}</h2>
      <section class="maps" role="radiogroup" aria-label="Map">@for (m of maps; track m.id) { <button role="radio" [attr.aria-checked]="c().map === m.id" [class.on]="c().map === m.id" (click)="set({ map: m.id })"><img [src]="'assets/previews/' + m.id + '.jpg'" [alt]="m.name + ' preview'" width="640" height="360"><span class="t"><b>{{ m.name }}</b><em>{{ m.players[0] }} to {{ m.players[1] }} players</em></span><small>{{ m.place }}</small><p>{{ m.description }}</p></button> }</section>
      <section class="cf-panel opts">
        <div class="modes" role="radiogroup" aria-label="Game mode">@for (m of modes; track m.id) { <button role="radio" [attr.aria-checked]="c().mode === m.id" [class.on]="c().mode === m.id" (click)="setMode(m.id)"><b>{{ m.label }}</b><small>{{ m.blurb }}</small></button> }</div>
        <div class="grid">
          @if (!practice()) { <label class="cf-field">Server name<input [value]="c().name" maxlength="28" (input)="set({ name: v($event) })"></label><label class="cf-field"><span>Maximum players <b>{{ c().maxPlayers }}</b></span><input type="range" min="2" max="32" step="1" [value]="c().maxPlayers" (input)="setMax(+v($event))"></label> }
          <label class="cf-field"><span>Bots <b>{{ c().bots }}</b></span><input type="range" min="0" [max]="maxBots()" [value]="c().bots" (input)="set({ bots: +v($event) })"></label>
          <label class="cf-field">Bot skill<select (change)="set({ botSkill: $any(v($event)) })">@for (s of skills; track s) { <option [value]="s" [selected]="c().botSkill === s">{{ s === 'easy' ? 'Easy' : s === 'hard' ? 'Hard' : 'Normal' }}</option> }</select></label>
          <label class="cf-field"><span>Match length <b>{{ c().minutes }} min</b></span><input type="range" min="3" max="45" [value]="c().minutes" (input)="set({ minutes: +v($event) })"></label>
          @if (c().mode !== 'objective') { <label class="cf-field"><span>{{ limitLabel() }} <b>{{ c().scoreLimit }}</b></span><input type="range" min="1" [max]="c().mode === 'rounds' ? 15 : 150" [value]="c().scoreLimit" (input)="set({ scoreLimit: +v($event) })"></label> }
          @if (c().mode !== 'rounds') { <label class="cf-field"><span>Respawn delay <b>{{ c().respawnDelay }} s</b></span><input type="range" min="0" max="20" [value]="c().respawnDelay" (input)="set({ respawnDelay: +v($event) })"></label> }
          @if (!practice()) { <label class="cf-field">Password<input type="text" [value]="c().password" maxlength="32" placeholder="None" autocomplete="off" (input)="set({ password: v($event) })"></label> }
        </div>
        <div class="cf-row"><label class="cf-check"><input type="checkbox" [checked]="c().friendlyFire" (change)="set({ friendlyFire: k($event) })">Friendly fire</label><label class="cf-check"><input type="checkbox" [checked]="c().rotation" (change)="set({ rotation: k($event) })">Rotate maps</label>@if (!practice()) { <label class="cf-check"><input type="checkbox" [checked]="c().isPrivate" (change)="set({ isPrivate: k($event) })">Private (join by code only)</label> }</div>
      </section>
      <p class="cf-error" role="alert">{{ error() }}</p>
      <div class="cf-row"><button class="cf-btn primary" [disabled]="busy()" (click)="start()">{{ practice() ? 'Start Practice' : 'Create Server' }}</button><button class="cf-btn ghost" (click)="store.screen.set('menu')">Back</button></div>
    </main>`,
  styles: `
    .maps { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; max-width: 1240px; } .maps button { text-align: left; background: var(--panel); border: 2px solid transparent; padding: 0 0 12px; display: grid; gap: 4px; align-content: start; } .maps button:hover { border-color: var(--khaki); } .maps .on { border-color: var(--ember) !important; }
    .maps img { width: 100%; height: auto; aspect-ratio: 16/9; object-fit: cover; display: block; background: #2a2b20; } .maps span, .maps small, .maps p { padding: 0 14px; margin: 0; } .t { display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px !important; } .t b { font: 400 23px var(--stencil); } .t em { font-style: normal; font-size: 13px; color: var(--paper-dim); } .maps small { font-family: var(--type); color: var(--khaki); font-size: 13px; } .maps p { font-size: 14px; line-height: 1.45; color: var(--paper-dim); font-weight: 400; }
    .opts { max-width: 1240px; display: grid; gap: 20px; } .modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; } .modes button { text-align: left; background: #1b1c14; border: 1px solid var(--line); padding: 10px 12px; } .modes .on { border-color: var(--ember); background: #33301f; } .modes b { font-weight: 500; font-size: 17px; } .modes small { display: block; color: var(--paper-dim); line-height: 1.35; margin-top: 3px; } .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px 24px; align-items: end; }`,
})
export class ServerFormComponent {
  readonly practice = input.required<boolean>(); protected readonly store = inject(GameStore); private readonly svc = inject(GameService);
  protected readonly maps = MAP_IDS.map((i) => MAP_META[i]).filter((m): m is MapMeta => !!m); protected readonly modes = (Object.keys(MODES) as ModeId[]).map((id) => ({ id, ...MODES[id] })); protected readonly skills: BotSkill[] = ['easy', 'normal', 'hard'];
  protected readonly c = signal<RoomConfig>({ name: `${this.store.settings().nick}'s server`.slice(0, 28), map: MAP_IDS[0] as MapId, mode: 'tdm', maxPlayers: 16, minutes: 12, scoreLimit: 50, respawnDelay: 4, friendlyFire: false, bots: 11, botSkill: 'normal', isPrivate: false, password: '', rotation: true });
  protected readonly busy = signal(false); protected readonly error = signal(''); protected readonly maxBots = computed(() => (this.practice() ? 31 : this.c().maxPlayers - 1)); protected readonly limitLabel = computed(() => MODES[this.c().mode].limitLabel);
  protected v(e: Event) { return (e.target as HTMLInputElement).value; } protected k(e: Event) { return (e.target as HTMLInputElement).checked; } protected set(p: Partial<RoomConfig>) { this.c.update((c) => ({ ...c, ...p })); } protected setMode(mode: ModeId) { this.set({ mode, scoreLimit: MODES[mode].defaultLimit }); } protected setMax(n: number) { this.set({ maxPlayers: n, bots: Math.min(this.c().bots, n - 1) }); }
  protected async start() { this.error.set(''); if (this.practice()) { const b = this.c().bots; if (!b) { this.error.set('Add at least one bot to practice against.'); return; } this.svc.practice({ ...this.c(), name: 'Practice', maxPlayers: Math.min(32, b + 1), password: '' }); return; } this.busy.set(true); const e = await this.svc.create(this.c()); this.busy.set(false); if (e) this.error.set(e); }
}
