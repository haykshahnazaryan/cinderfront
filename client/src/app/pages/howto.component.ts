import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MODES } from '@cf/shared/protocol';
import { GameStore } from '../core/store';
@Component({
  selector: 'cf-howto', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="cf-page"><h2 class="cf-title">How to Play</h2><div class="cols">
      <section class="cf-panel"><h3>Controls</h3><dl>@for (k of keys; track k[1]) { <dt>{{ k[0] }}</dt><dd>{{ k[1] }}</dd> }</dl></section>
      <section class="cf-panel"><h3>Modes</h3>@for (m of modes; track m.label) { <p><b>{{ m.label }}</b>{{ m.blurb }}</p> }</section>
      <section class="cf-panel"><h3>Staying alive</h3>@for (t of tips; track t) { <p>{{ t }}</p> }</section></div>
      <div class="cf-row"><button class="cf-btn primary" (click)="store.screen.set('practice')">Practice with Bots</button><button class="cf-btn ghost" (click)="store.screen.set('menu')">Back</button></div></main>`,
  styles: `.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; max-width: 1180px; } h3 { margin: 0 0 12px; font-weight: 500; font-size: 21px; } dl { display: grid; grid-template-columns: auto 1fr; gap: 7px 18px; margin: 0; } dt { font-weight: 500; color: var(--ember); white-space: nowrap; } dd { margin: 0; } p { margin: 0 0 12px; line-height: 1.5; color: var(--paper-dim); } p b { display: block; color: var(--paper); font-weight: 500; }`,
})
export class HowtoComponent {
  protected readonly store = inject(GameStore); protected readonly modes = Object.values(MODES);
  protected readonly keys = [['W A S D', 'Move'], ['Mouse', 'Look'], ['Left button', 'Fire'], ['Right button', 'Aim down sights'], ['R', 'Reload'], ['Space', 'Jump'], ['Ctrl or C', 'Crouch'], ['Shift', 'Sprint'], ['1 to 4, wheel', 'Rifle, pistol, grenades, knife'], ['G', 'Quick grenade'], ['E', 'Plant or defuse'], ['Tab', 'Scoreboard'], ['T / Y', 'Chat to all / team'], ['M', 'Change team or class'], ['Esc', 'Pause menu']];
  protected readonly tips = ['Stop before you shoot. Moving opens the crosshair; crouching and aiming close it.', 'Two rifle hits or one to the head will drop anyone. Submachine guns win inside buildings and lose across a street.', 'Wounds slowly close if you stay out of trouble for nine seconds.', 'Footsteps carry. Snow crunches, planks thud and catwalks ring, so listen before you round a corner.', 'Chrome closes the tab on Ctrl+W. Crouch with C if you play outside fullscreen.'];
}
