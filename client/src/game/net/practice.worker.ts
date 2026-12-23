/// <reference lib="webworker" />
import { SERVER_TICK_HZ } from '@cf/shared/constants';
import { decodeInputs } from '@cf/shared/input';
import { initPhysics } from '@cf/shared/physics';
import type { LoadoutRequest, RoomConfig } from '@cf/shared/protocol';
import { Match, publicConfig } from '@cf/shared/sim/match';

/** Runs the same authoritative match as the online server, on this machine, for practice with bots. */
let match: Match | null = null, self_ = 0;
type In = { t: 'start'; config: RoomConfig; nick: string } | { t: 'i'; d: ArrayBuffer } | { t: 'loadout'; r: LoadoutRequest } | { t: 'chat'; text: string; scope: string };

addEventListener('message', async ({ data }: MessageEvent<In>) => {
  if (data.t === 'start') {
    await initPhysics();
    match = new Match(data.config, (_to, type, ...args) => postMessage({ type, args }));
    const p = match.addPlayer(data.nick, 'local')!; self_ = p.id;
    postMessage({ type: 'welcome', args: [{ selfId: p.id, roomId: 'PRACTICE', config: publicConfig(data.config), state: match.state(), roster: match.roster(), token: '' }] });
    const step = 1000 / SERVER_TICK_HZ; let next = performance.now();
    const loop = () => { const now = performance.now(); let n = 0; while (next <= now && n++ < 4) { match!.tick(1 / SERVER_TICK_HZ); next += step; } if (next < now) next = now + step; setTimeout(loop, Math.max(0, next - performance.now())); };
    loop();
  } else if (!match) return;
  else if (data.t === 'i') { const c = decodeInputs(data.d); if (c) match.receiveInputs(self_, c); }
  else if (data.t === 'loadout') match.requestLoadout(self_, data.r);
  else match.chat(self_, data.text, data.scope);
});
