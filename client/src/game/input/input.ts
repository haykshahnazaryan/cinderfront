import { Btn } from '@cf/shared/input';
import { clamp } from '@cf/shared/math';

export type Action = 'scoreboard' | 'chatAll' | 'chatTeam' | 'menu' | 'team';

const HELD: Record<string, number> = {
  KeyW: Btn.forward, ArrowUp: Btn.forward, KeyS: Btn.back, ArrowDown: Btn.back, KeyA: Btn.left, ArrowLeft: Btn.left,
  KeyD: Btn.right, ArrowRight: Btn.right, Space: Btn.jump, ControlLeft: Btn.crouch, KeyC: Btn.crouch,
  ShiftLeft: Btn.sprint, ShiftRight: Btn.sprint, KeyR: Btn.reload, KeyG: Btn.grenade, KeyE: Btn.use,
};

/**
 * Turns raw scrolling into deliberate weapon changes. A notched wheel sends one event per click;
 * trackpads and Magic Mice stream dozens of tiny ones, even from a resting finger, so for those
 * one whole swipe counts as a single step and anything lighter is ignored.
 */
export class WheelSteps {
  private last = -1e9; private sum = 0; private used = false;
  /** Returns 1 for the next weapon, -1 for the previous one, or 0 for nothing. */
  step(dx: number, dy: number, time: number): number {
    if (Math.abs(dx) > Math.abs(dy) || dy === 0) return 0;
    const gap = time - this.last; this.last = time; if (gap > 170) { this.sum = 0; this.used = false; }
    // Windows and Linux wheels report 100 or more per click; macOS wheels about 4, never a whole number.
    if (Math.abs(dy) >= 100 || (!Number.isInteger(dy) && Math.abs(dy) >= 3.9 && gap > 50)) { this.used = true; return Math.sign(dy); }
    this.sum += dy; if (this.used || Math.abs(this.sum) < 60) return 0;
    this.used = true; return Math.sign(this.sum);
  }
}

/** Keyboard, mouse and Pointer Lock. Knows nothing about the game beyond button bits. */
export class InputSystem {
  yaw = 0; pitch = 0; slot = 0;
  sensitivity = 1; adsSensitivity = 0.75; invertY = false; toggleAim = false; wheelSwitch = true;
  private readonly wheel = new WheelSteps();
  /** Set by the game each frame: scales mouse movement while looking down sights. */
  zoom = 1;
  enabled = false;
  onAction: (a: Action, down: boolean) => void = () => {};
  onLockChange: (locked: boolean) => void = () => {};
  private keys = 0;
  private mouse = 0;
  /** Presses not yet seen by a simulation step, so a very quick tap is never lost. */
  private taps = 0;
  private readonly off: (() => void)[] = [];

  constructor(private readonly el: HTMLElement) {
    const on = <K extends keyof DocumentEventMap>(t: EventTarget, k: K | 'blur', f: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(document, 'keydown', (e: KeyboardEvent) => this.key(e, true));
    on(document, 'keyup', (e: KeyboardEvent) => this.key(e, false));
    on(document, 'mousemove', (e: MouseEvent) => this.move(e));
    on(el, 'mousedown', (e: MouseEvent) => this.button(e, true));
    on(document, 'mouseup', (e: MouseEvent) => this.button(e, false));
    on(el, 'contextmenu', (e: Event) => e.preventDefault());
    on(el, 'wheel', (e: WheelEvent) => { if (this.enabled && this.locked && this.wheelSwitch) this.slot = (this.slot + this.wheel.step(e.deltaX, e.deltaY, e.timeStamp) + 4) % 4; }, { passive: true });
    on(window, 'blur', () => this.release());
    on(document, 'pointerlockchange', () => { if (!this.locked) this.release(); this.onLockChange(this.locked); });
  }
  get locked() { return document.pointerLockElement === this.el; }
  get buttons() { return this.enabled ? this.keys | this.mouse | this.taps : 0; }
  /** Call once a simulation step has used the current buttons. */
  consume() { this.taps = 0; }

  async lock() {
    if (this.locked) return;
    try { await (this.el.requestPointerLock as (o?: object) => Promise<void> | void).call(this.el, { unadjustedMovement: true }); }
    catch { try { await this.el.requestPointerLock(); } catch { /* the browser asks for another click */ } }
  }
  unlock() { if (this.locked) document.exitPointerLock(); }
  release() { this.keys = 0; this.mouse = 0; this.taps = 0; }

  private typing(e: Event) { const t = e.target as HTMLElement | null; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }

  private key(e: KeyboardEvent, down: boolean) {
    if (this.typing(e)) return;
    if (this.enabled && e.code === 'Tab') { e.preventDefault(); if (!e.repeat) this.onAction('scoreboard', down); return; }
    if (!this.enabled) return;
    const bit = HELD[e.code];
    if (bit) { e.preventDefault(); if (down && !e.repeat) this.taps |= bit; this.keys = down ? this.keys | bit : this.keys & ~bit; return; }
    if (!down || e.repeat) return;
    if (/^Digit[1-4]$/.test(e.code)) this.slot = Number(e.code[5]) - 1;
    else if (e.code === 'KeyT') { e.preventDefault(); this.onAction('chatAll', true); }
    else if (e.code === 'KeyY') { e.preventDefault(); this.onAction('chatTeam', true); }
    else if (e.code === 'KeyM') this.onAction('team', true);
    else if (e.code === 'Escape' && !this.locked) this.onAction('menu', true);
  }
  private button(e: MouseEvent, down: boolean) {
    if (down && !this.enabled) return;
    const bit = e.button === 0 ? Btn.fire : e.button === 2 ? Btn.aim : 0;
    if (!bit) return;
    if (down && !this.locked) { void this.lock(); return; }
    if (bit === Btn.aim && this.toggleAim) { if (down) this.mouse ^= bit; return; }
    if (down) this.taps |= bit;
    this.mouse = down ? this.mouse | bit : this.mouse & ~bit;
  }
  private move(e: MouseEvent) {
    if (!this.locked || !this.enabled) return;
    // Chrome occasionally reports a huge jump right after locking; ignore it.
    if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
    const k = 0.0021 * this.sensitivity * this.zoom;
    this.yaw -= e.movementX * k;
    this.pitch = clamp(this.pitch - e.movementY * k * (this.invertY ? -1 : 1), -1.53, 1.53);
  }
  dispose() { this.off.forEach((f) => f()); this.unlock(); }
}
