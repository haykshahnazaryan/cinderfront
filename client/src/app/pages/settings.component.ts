import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { GameSettings } from '../../game/ui/bridge';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';
type Num = 'fov' | 'sensitivity' | 'adsSensitivity' | 'master' | 'effects' | 'music' | 'voice' | 'ambience'; type Bool = 'invertY' | 'toggleAim' | 'wheelSwitch' | 'viewBob' | 'showFps';

@Component({
  selector: 'cf-settings', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page" [class.solid]="inMatch()">
      <h2 class="cf-title">Settings</h2>
      <div class="cols">
        <section class="cf-panel"><h3>Graphics</h3><div class="q" role="radiogroup" aria-label="Graphics quality">@for (q of qualities; track q.id) { <button role="radio" [attr.aria-checked]="s().quality === q.id" [class.on]="s().quality === q.id" (click)="save({ quality: q.id })"><b>{{ q.label }}</b><small>{{ q.note }}</small></button> }</div>
          <label class="cf-field"><span>Field of view <b>{{ s().fov }}°</b></span><input type="range" min="60" max="100" [value]="s().fov" (input)="num('fov', $event)"></label>
          @for (b of view; track b[0]) { <label class="cf-check"><input type="checkbox" [checked]="s()[b[0]]" (change)="flag(b[0], $event)">{{ b[1] }}</label> }</section>
        <section class="cf-panel"><h3>Mouse and crosshair</h3>
          @for (r of mouse; track r[0]) { <label class="cf-field"><span>{{ r[1] }} <b>{{ s()[r[0]].toFixed(2) }}</b></span><input type="range" min="0.1" max="3" step="0.05" [value]="s()[r[0]]" (input)="num(r[0], $event)"></label> }
          @for (b of keys; track b[0]) { <label class="cf-check"><input type="checkbox" [checked]="s()[b[0]]" (change)="flag(b[0], $event)">{{ b[1] }}</label> }
          <label class="cf-check"><input type="color" [value]="s().crosshair" (input)="save({ crosshair: $any($event.target).value })">Crosshair colour</label></section>
        <section class="cf-panel"><h3>Sound</h3>@for (r of sound; track r[0]) { <label class="cf-field"><span>{{ r[1] }} <b>{{ (s()[r[0]] * 100).toFixed(0) }}%</b></span><input type="range" min="0" max="1" step="0.01" [value]="s()[r[0]]" (input)="num(r[0], $event)"></label> }</section>
      </div>
      <div class="cf-row"><button class="cf-btn primary" (click)="closed.emit()">Done</button></div>
    </main>`,
  styles: `.solid { background: rgba(14,14,9,.86); } .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 16px; max-width: 1180px; } section { display: grid; gap: 16px; align-content: start; } h3 { margin: 0; font-weight: 500; font-size: 21px; } .q { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .q button { text-align: left; background: #1b1c14; border: 1px solid var(--line); padding: 9px 11px; } .q .on { border-color: var(--ember); background: #33301f; } .q b { font-weight: 500; } .q small { display: block; color: var(--paper-dim); } input[type=color] { width: 34px; height: 26px; padding: 0; border: 1px solid var(--line); background: none; }`,
})
export class SettingsComponent {
  readonly inMatch = input(false); readonly closed = output<void>(); private readonly store = inject(GameStore); private readonly svc = inject(GameService); protected readonly s = this.store.settings;
  protected readonly qualities = [{ id: 'low', label: 'Low', note: 'Older laptops' }, { id: 'medium', label: 'Medium', note: 'Shadows, normal maps' }, { id: 'high', label: 'High', note: 'Bloom, colour grade' }, { id: 'ultra', label: 'Ultra', note: 'Strong desktop GPUs' }] as const;
  protected readonly mouse: [Num, string][] = [['sensitivity', 'Mouse sensitivity'], ['adsSensitivity', 'Aiming sensitivity']]; protected readonly sound: [Num, string][] = [['master', 'Master'], ['effects', 'Weapons and effects'], ['voice', 'Voices'], ['ambience', 'Ambience'], ['music', 'Music']]; protected readonly keys: [Bool, string][] = [['invertY', 'Invert vertical look'], ['toggleAim', 'Toggle aim instead of hold'], ['wheelSwitch', 'Change weapons by scrolling']]; protected readonly view: [Bool, string][] = [['viewBob', 'Camera bob'], ['showFps', 'Show frame rate']];
  protected save(p: Partial<GameSettings>) { this.store.saveSettings(p); this.svc.applySettings(); } protected num(k: Num, e: Event) { this.save({ [k]: Number((e.target as HTMLInputElement).value) }); } protected flag(k: Bool, e: Event) { this.save({ [k]: (e.target as HTMLInputElement).checked }); }
}
