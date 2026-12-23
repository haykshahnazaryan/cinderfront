import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { GameService } from '../core/game.service';
import { GameStore } from '../core/store';
@Component({
  selector: 'cf-chat', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ul aria-live="polite">@for (c of store.chatLog(); track c.key) { <li><span [class]="c.team">{{ c.scope === 'team' ? '(team) ' : '' }}{{ c.nick }}:</span> {{ c.text }}</li> }</ul>@if (store.chatMode(); as m) { <form (submit)="send($event)"><label>{{ m === 'team' ? 'Team' : 'All' }}<input #box maxlength="140" autocomplete="off" (keydown.escape)="svc.sendChat('')" (blur)="svc.sendChat('')"></label></form> }`,
  styles: `:host { position: absolute; left: 24px; bottom: 92px; width: min(430px, 60vw); z-index: 6; pointer-events: none; text-shadow: 0 1px 3px #000; } ul { list-style: none; margin: 0 0 8px; padding: 0; display: grid; gap: 3px; font-size: 16px; } li { overflow-wrap: anywhere; } .allies { color: #b9d98f; } .axis { color: #e59a8a; } .spectator { color: var(--paper-dim); } form { pointer-events: auto; background: var(--panel); border: 1px solid var(--khaki); } label { display: flex; align-items: center; gap: 10px; padding: 0 12px; font-size: 15px; color: var(--ember); } input { flex: 1; background: none; border: 0; outline: 0; padding: 10px 0; font-size: 16px; color: var(--paper); user-select: text; }`,
})
export class ChatComponent {
  protected readonly store = inject(GameStore); protected readonly svc = inject(GameService); private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  constructor() { effect(() => { const b = this.box(); if (b) setTimeout(() => b.nativeElement.focus()); }); }
  protected send(e: Event) { e.preventDefault(); this.svc.sendChat(this.box()?.nativeElement.value ?? ''); }
}
