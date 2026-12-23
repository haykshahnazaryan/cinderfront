/** Load check: a full 32-player room driven by real Socket.IO clients, half of them on a noisy schedule. */
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';
import { encodeInputs } from '../../shared/src/input.ts';
const PORT = 3600 + Math.floor(Math.random() * 300), N = 32, SECONDS = 18;
const server = spawn('node', ['dist/server/main.js'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', MAX_CONNECTIONS_PER_IP: '64' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => server.stdout.once('data', r));
const url = `http://127.0.0.1:${PORT}`, conn = () => new Promise((ok, no) => { const s = io(url, { transports: ['websocket'], auth: { v: 1 }, forceNew: true }); s.once('connect', () => ok(s)); s.once('connect_error', no); });
let bytes = 0, snaps = 0; const socks = []; const host = await conn(); const room = await host.emitWithAck('create', { name: 'Load', map: 'konigsberg', mode: 'tdm', maxPlayers: N, minutes: 10, scoreLimit: 200, bots: 0 }, 'P0'); socks.push(host);
for (let i = 1; i < N; i++) { const s = await conn(); const r = await s.emitWithAck('join', { id: room.id, nick: `P${i}` }); if (!r.ok) throw new Error(r.error); socks.push(s); }
const extra = await conn(), full = await extra.emitWithAck('join', { id: room.id, nick: 'Late' }); extra.close();
socks.forEach((s, i) => { s.on('snap', (b) => { bytes += b.byteLength; snaps++; }); s.on('rtt', (a) => a()); s.emit('loadout', { team: 'auto', nation: 'ussr', cls: ['rifleman', 'assault', 'support', 'sniper'][i % 4], primary: '' }); });
let seq = 0; const t = setInterval(() => { seq += 2; socks.forEach((s, i) => s.emit('i', encodeInputs([seq - 1, seq].map((q) => ({ seq: q, buttons: 1 | (q % 90 < 45 ? 64 : 128) | (i % 3 ? 4 : 8), yaw: Math.sin(q / 200 + i) * 3, pitch: 0, slot: 0, viewTime: 0 }))))); }, 1000 / 30);
await new Promise((r) => setTimeout(r, 6000)); bytes = snaps = 0; const t0 = performance.now(); let peak = 0; const poll = setInterval(async () => { peak = Math.max(peak, (await fetch(`${url}/health`).then((r) => r.json())).tickMs); }, 500);
await new Promise((r) => setTimeout(r, SECONDS * 1000)); const sec = (performance.now() - t0) / 1000, h = await fetch(`${url}/health`).then((r) => r.json());
const rate = snaps / N / sec, kb = bytes / N / sec / 1024; console.log(JSON.stringify({ players: N, extraRejected: !full.ok, snapshotsPerSecond: +rate.toFixed(1), kbPerSecondPerPlayer: +kb.toFixed(1), tickMs: h.tickMs, peakTickMs: peak }));
clearInterval(t); clearInterval(poll); socks.forEach((s) => s.close()); server.kill(); process.exit(!full.ok && rate > 25 && peak < 15 ? 0 : 1);
