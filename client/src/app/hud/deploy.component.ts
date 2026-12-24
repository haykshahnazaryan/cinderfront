import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { CLASSES, CLASS_IDS, NATIONS, teamLabel, type ClassId, type Nation, type Team, type TeamChoice } from '@cf/characters';
import { MAP_META } from '@cf/maps';
import { WEAPONS } from '@cf/weapons';
import { SoldierPreview } from '../../game/soldier-preview';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';

@Component({
  selector: 'cf-deploy', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page">
      <h2 class="cf-title">Choose your side</h2>
      <div class="layout">
        <section class="sides">
          @for (t of teams(); track t.team) { <div class="side" [class.axis]="t.team === 'axis'"><header><h3>{{ t.label }}</h3><span>{{ t.count }} {{ t.count === 1 ? 'soldier' : 'soldiers' }}</span></header>@for (n of t.nations; track n.id) { <button (click)="pick(t.team, n.id)" [class.on]="team() === t.team && nation() === n.id" [attr.aria-pressed]="team() === t.team && nation() === n.id"><b>{{ n.soldier }}</b><small>{{ n.blurb }}</small></button> }</div> }
          <div class="cf-row"><button class="cf-btn" (click)="go('auto')">Auto Assign</button><button class="cf-btn ghost" (click)="go('spectator')">Spectate</button></div>
        </section>
        <section class="stage"><canvas #c aria-label="Soldier preview. Drag to turn."></canvas></section>
        <section class="kit"><div class="classes" role="radiogroup" aria-label="Class">@for (k of classes; track k.id) { <button role="radio" [attr.aria-checked]="cls() === k.id" [class.on]="cls() === k.id" (click)="cls.set(k.id); primary.set('')"><b>{{ k.label }}</b><small>{{ k.blurb }}</small></button> }</div>
          <div class="arms">@for (w of guns(); track w.id) { <button [class.on]="gun() === w.id" [attr.aria-pressed]="gun() === w.id" (click)="primary.set(w.id)"><b>{{ w.name }}</b><span class="stats"><i>Damage<u [style.width.%]="w.dmg"></u></i><i>Rate of fire<u [style.width.%]="w.rate"></u></i><i>Accuracy<u [style.width.%]="w.acc"></u></i><i>Magazine<em>{{ w.mag }}</em></i></span></button> }</div>
          <p class="also">Also carried: {{ extras() }}, two grenades and a trench knife.</p><button class="cf-btn primary go" (click)="go(team())">Deploy</button></section>
      </div>
    </main>`,
  styles: `
    .cf-page { background: linear-gradient(90deg, rgba(14,14,9,.93), rgba(14,14,9,.55) 45%, rgba(14,14,9,.93)); } .layout { display: grid; grid-template-columns: minmax(240px, 1fr) minmax(220px, 1.15fr) minmax(270px, 1.1fr); gap: 22px; flex: 1; min-height: 0; max-width: 1360px; width: 100%; margin: 0 auto; } button { text-align: left; } b { font-weight: 500; font-size: 18px; } small { display: block; color: var(--paper-dim); line-height: 1.35; margin-top: 2px; font-size: 14px; }
    .sides { display: grid; gap: 14px; align-content: start; } .side { background: var(--panel); border-top: 3px solid var(--allies); padding: 14px; display: grid; gap: 7px; } .side.axis { border-color: var(--axis); } .side header { display: flex; justify-content: space-between; align-items: baseline; } h3 { margin: 0; font: 400 21px var(--stencil); } header span { font-size: 14px; color: var(--paper-dim); } .side button, .classes button, .arms button { background: #1c1d15; border: 1px solid var(--line); padding: 10px 12px; } .side button:hover, .classes button:hover, .arms button:hover { border-color: var(--khaki); } .on { border-color: var(--ember) !important; background: #35311f !important; }
    .stage { min-height: 300px; position: relative; } .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; } .kit { display: grid; gap: 12px; align-content: start; } .classes { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; } .classes small { font-size: 13px; } .arms { display: grid; gap: 7px; } .arms button { display: grid; gap: 7px; } .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 16px; } .stats i { font-style: normal; font-size: 13px; color: var(--paper-dim); position: relative; padding-bottom: 6px; } .stats u { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--khaki); } .stats em { font-style: normal; color: var(--paper); float: right; } .also { margin: 0; font-size: 14px; color: var(--paper-dim); } .go { font-size: 21px; text-align: center; padding: 14px; }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr 1fr; } .stage { grid-column: 2; grid-row: 1; } .kit { grid-column: 1 / -1; } }`,
})
export class DeployComponent {
  private readonly store = inject(GameStore); private readonly svc = inject(GameService); private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c'); private preview: SoldierPreview | null = null;
  private readonly allowed = computed(() => MAP_META[this.store.config()?.map ?? 'stalingrad']!.nations); protected readonly classes = CLASS_IDS.map((i) => CLASSES[i]); private readonly me = this.store.me();
  protected readonly team = signal<Team>(this.me && this.me.team !== 'spectator' ? this.me.team : 'allies'); protected readonly nation = signal<Nation>(this.me && this.me.team !== 'spectator' ? this.me.nation : this.allowed().allies[0]); protected readonly cls = signal<ClassId>(this.me?.cls ?? 'rifleman'); protected readonly primary = signal(this.me?.primary ?? '');
  protected readonly teams = computed(() => (['allies', 'axis'] as Team[]).map((team) => ({ team, label: teamLabel(team), count: this.store.rosterList().filter((r) => r.team === team).length, nations: this.allowed()[team].map((n) => NATIONS[n]) })));
  protected readonly guns = computed(() => NATIONS[this.nation()].primaries[this.cls()].map((id) => { const w = WEAPONS[id]; return { id, name: w.name, dmg: Math.min(100, w.damage), rate: Math.min(100, 5.6 / w.interval), acc: Math.max(12, 100 - w.adsSpread * 7500), mag: w.magazine }; })); protected readonly gun = computed(() => (this.guns().some((g) => g.id === this.primary()) ? this.primary() : this.guns()[0].id)); protected readonly extras = computed(() => WEAPONS[NATIONS[this.nation()].pistol].name);
  constructor() { afterNextRender(() => { this.preview = new SoldierPreview(this.canvas().nativeElement, this.svc.game.assets); this.preview.show(this.nation(), this.gun()); }); effect(() => { const n = this.nation(), g = this.gun(); this.preview?.show(n, g); }); inject(DestroyRef).onDestroy(() => this.preview?.dispose()); }
  protected pick(t: Team, n: Nation) { this.team.set(t); this.nation.set(n); this.primary.set(''); this.svc.game.audio.click(); }
  protected go(t: TeamChoice) { this.svc.deploy({ team: t, nation: this.nation(), cls: this.cls(), primary: this.gun() }); }
}
