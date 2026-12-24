import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer as createHttp, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { extname, join, resolve, sep } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { MAP_IDS, type MapId } from '@cf/maps';
import { PROTOCOL_VERSION, SERVER_TICK_HZ } from '@cf/shared/constants';
import { decodeInputs } from '@cf/shared/input';
import { initPhysics } from '@cf/shared/physics';
import type { LoadoutRequest } from '@cf/shared/protocol';
import { getWorld, worldLoaded } from '@cf/shared/sim/match';
import { config } from './config';
import { RoomManager, type Room } from './rooms';
import { RateLimit, cleanConfig, cleanNick, cleanToken } from './validate';

const started = Date.now(), manager = new RoomManager(config.maxRooms);
const allowed = (origin?: string) => !origin || config.origins.includes('*') || config.origins.includes(origin);
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.wasm': 'application/wasm' };

function handle(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin, path = new URL(req.url ?? '/', 'http://local').pathname;
  if (origin && allowed(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const json = (code: number, body: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Method not allowed' });
  if (path === '/health') return json(200, { ok: true, ready: MAP_IDS.every(worldLoaded), memoryMb: Math.round(process.memoryUsage.rss() / 1048576), protocol: PROTOCOL_VERSION, uptime: Math.round((Date.now() - started) / 1000), rooms: manager.rooms.size, tickMs: Number(manager.load.toFixed(2)) });
  if (path === '/api/rooms') return json(200, manager.list());
  if (config.clientDir) {
    const root = resolve(config.clientDir); let file: string;
    try { file = resolve(join(root, decodeURIComponent(path))); } catch { return json(400, { error: 'Bad path' }); }
    if (path.endsWith('/')) file = join(file, 'index.html');
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': /-[A-Z0-9]{8}\./.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache' });
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(file).pipe(res); return;
    }
  }
  json(404, { error: 'Not found' });
}

const http = config.tls ? createHttps(config.tls, handle) : createHttp(handle);
const io = new Server(http, {
  cors: { origin: config.origins.includes('*') ? true : config.origins },
  // Browsers send an Origin header on WebSocket upgrades, which CORS alone does not check.
  allowRequest: (req, done) => { const o = req.headers.origin, host = req.headers.host; done(null, allowed(o) || (!!o && new URL(o).host === host)); },
  maxHttpBufferSize: 16 * 1024, perMessageDeflate: false, pingInterval: 10_000, pingTimeout: 12_000, serveClient: false,
});

const perIp = new Map<string, number>();
const ipOf = (s: Socket) => (config.trustProxy && String(s.handshake.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || s.handshake.address;
io.use((s, next) => ((perIp.get(ipOf(s)) ?? 0) >= config.maxPerIp ? next(new Error('Too many connections')) : s.handshake.auth?.['v'] !== PROTOCOL_VERSION ? next(new Error('Client is out of date. Refresh the page.')) : next()));

const STARTING = 'The server is waking up. Try again in a few seconds.';
type Ack = (r: unknown) => void;
io.on('connection', (socket) => {
  const ip = ipOf(socket); perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
  let room: Room | null = null, id = 0, strikes = 0;
  const lobby = new RateLimit(4, 12), inputs = new RateLimit(75, 150), misc = new RateLimit(4, 10);
  const leave = (left: boolean) => { room?.detach(id, socket, left); room = null; id = 0; };
  const enter = (r: Room | null, nick: unknown, password: unknown, token: unknown, ack: Ack) => {
    if (!r) return ack({ ok: false, error: 'That server no longer exists.' });
    if (room) leave(true);
    const j = r.join(socket, cleanNick(nick), typeof password === 'string' ? password : '', cleanToken(token));
    if (j.ok) { room = r; id = j.id; ack({ ok: true, id: r.id }); } else ack(j);
  };
  const guard = (ack: unknown): ack is Ack => typeof ack === 'function' && lobby.take();

  socket.on('rooms', (ack: unknown) => { if (guard(ack)) ack(manager.list()); });
  socket.on('create', (raw: unknown, nick: unknown, ack: unknown) => {
    if (!guard(ack)) return;
    const c = cleanConfig(raw); if (!worldLoaded(c.map)) return ack({ ok: false, error: STARTING });
    const r = manager.create(c);
    if (!r) return ack({ ok: false, error: 'The host is at capacity. Try again soon.' });
    enter(r, nick, c.password, null, ack);
  });
  socket.on('join', (q: { id?: unknown; password?: unknown; nick?: unknown; token?: unknown } | null, ack: unknown) => {
    if (guard(ack) && q && typeof q === 'object') enter(typeof q.id === 'string' ? manager.rooms.get(q.id.toUpperCase()) ?? null : null, q.nick, q.password, q.token, ack);
  });
  socket.on('quick', (q: { nick?: unknown; map?: unknown } | null, ack: unknown) => {
    if (!guard(ack)) return;
    const loaded = MAP_IDS.filter(worldLoaded); if (!loaded.length) return ack({ ok: false, error: STARTING });
    const map = loaded.find((m) => m === q?.map), r = manager.best(map) ?? manager.create(cleanConfig({ name: 'Quick match', map: map ?? loaded[Math.floor(Math.random() * loaded.length)], maxPlayers: 16, bots: 9 }));
    enter(r, q?.nick, '', null, ack);
  });
  socket.on('leave', () => leave(true));
  socket.on('i', (data: unknown) => {
    if (!room) return;
    const cmds = inputs.take() ? decodeInputs(data) : null;
    if (cmds) room.match.receiveInputs(id, cmds); else if (++strikes > 400) socket.disconnect(true); // Persistent garbage or flooding.
  });
  socket.on('loadout', (r: LoadoutRequest) => { if (room && misc.take()) room.match.requestLoadout(id, r); });
  socket.on('chat', (text: unknown, scope: unknown) => { if (room && misc.take()) room.match.chat(id, text, scope); });

  // The server measures round-trip time itself instead of trusting a number from the client.
  const rtt = setInterval(() => { const t = performance.now(); socket.timeout(3000).emit('rtt', (err: unknown) => { if (!err) room?.match.setPing(id, performance.now() - t); }); }, 2000);
  socket.on('disconnect', (reason) => {
    clearInterval(rtt); const n = (perIp.get(ip) ?? 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    leave(reason === 'client namespace disconnect');
  });
});

await initPhysics();
http.listen(config.port, config.host, () => console.log(`Cinderfront server on ${config.tls ? 'https' : 'http'}://${config.host}:${config.port} at ${SERVER_TICK_HZ} Hz, maps: ${MAP_IDS.join(', ')}, origins: ${config.origins.join(', ')}`));

// Listen first, so health checks and early visitors get an answer while a slow host prepares the maps.
await new Promise((r) => http.once('listening', r));
for (const m of MAP_IDS as MapId[]) { getWorld(m); await new Promise((r) => setTimeout(r, 20)); }
manager.start(io);
console.log(`All maps ready after ${((Date.now() - started) / 1000).toFixed(1)} s`);

const stop = () => { manager.stop(); io.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
