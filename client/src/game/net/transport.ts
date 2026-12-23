import type { InputCmd } from '@cf/shared/input';
import type { LoadoutRequest, ServerMessage, ServerMessages } from '@cf/shared/protocol';

type Handler<T extends ServerMessage> = (...args: ServerMessages[T]) => void;

/** What the game needs from a server, whether it is across the internet or in a worker. */
export abstract class Transport {
  abstract readonly online: boolean;
  private readonly handlers = new Map<ServerMessage, ((...a: unknown[]) => void)[]>();
  onStatus: (s: 'connected' | 'reconnecting' | 'lost', detail?: string) => void = () => {};
  on<T extends ServerMessage>(type: T, fn: Handler<T>) { const l = this.handlers.get(type) ?? []; l.push(fn as unknown as (...a: unknown[]) => void); this.handlers.set(type, l); }
  clear() { this.handlers.clear(); this.onStatus = () => {}; }
  protected dispatch(type: ServerMessage, args: unknown[]) { for (const f of this.handlers.get(type) ?? []) f(...args); }
  abstract inputs(cmds: InputCmd[]): void;
  abstract loadout(r: LoadoutRequest): void;
  abstract chat(text: string, scope: 'all' | 'team'): void;
  abstract leave(): void;
}
export const SERVER_EVENTS: readonly ServerMessage[] = ['welcome', 'state', 'roster', 'snap', 'fx', 'kill', 'chat', 'notice', 'results', 'map'];
