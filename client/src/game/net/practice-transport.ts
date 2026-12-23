import { encodeInputs, type InputCmd } from '@cf/shared/input';
import type { LoadoutRequest, RoomConfig, ServerMessage } from '@cf/shared/protocol';
import { Transport } from './transport';

/** Talks to the in-browser practice server through the same messages used online. */
export class PracticeTransport extends Transport {
  readonly online = false;
  private readonly worker = new Worker(new URL('./practice.worker', import.meta.url), { type: 'module' });
  constructor(private readonly config: RoomConfig, private readonly nick: string) {
    super();
    this.worker.onmessage = ({ data }: MessageEvent<{ type: ServerMessage; args: unknown[] }>) => this.dispatch(data.type, data.args);
    this.worker.onerror = (e) => this.onStatus('lost', e.message);
  }
  start() { this.worker.postMessage({ t: 'start', config: this.config, nick: this.nick }); }
  inputs(cmds: InputCmd[]) { const d = encodeInputs(cmds); this.worker.postMessage({ t: 'i', d }, [d]); }
  loadout(r: LoadoutRequest) { this.worker.postMessage({ t: 'loadout', r }); }
  chat(text: string, scope: 'all' | 'team') { this.worker.postMessage({ t: 'chat', text, scope }); }
  leave() { this.worker.terminate(); }
}
