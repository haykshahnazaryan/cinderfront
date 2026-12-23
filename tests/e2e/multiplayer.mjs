/**
 * Real multiplayer check: starts the production server, connects two separate Chrome contexts,
 * and verifies room creation, joining, passwords, sync, damage, chat, reconnection and cleanup.
 */
import { spawn } from 'node:child_process';
import { launch, serveClient, watch } from './browser.mjs';
import { initPhysics } from '../../shared/src/physics.ts';
import { getWorld } from '../../shared/src/sim/match.ts';
await initPhysics(); const nav = getWorld('stalingrad').nav;
const PORT = 3100 + Math.floor(Math.random() * 400), site = await serveClient(), log = [], results = [];
const server = spawn('node', ['dist/server/main.js'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', CORS_ORIGINS: site.url.replace(/\/$/, '') }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => log.push(`[server] ${d}`)); await new Promise((r) => server.stdout.on('data', (d) => /server on/.test(String(d)) && r()));
const browser = await launch(), check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); };
const open = async (nick) => { const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }); await ctx.addInitScript((n) => localStorage.setItem('cinderfront.settings', JSON.stringify({ nick: n, quality: 'low' })), nick); const p = await ctx.newPage(); watch(p, nick, log); await p.goto(`${site.url}?server=http://127.0.0.1:${PORT}`); await p.waitForSelector('cf-menu main', { timeout: 20000 }); return p; };
const dbg = (p) => p.evaluate(() => window.cinder.session?.debug), until = (p, f, t = 15000) => p.waitForFunction(f, null, { timeout: t }).then(() => true, () => false);
try {
  const [a, b] = await Promise.all([open('Alpha'), open('Bravo')]);
  await a.getByRole('button', { name: 'Create Server' }).click(); await a.getByLabel('Server name').fill('Test ground'); await a.getByLabel('Password').fill('secret'); await a.locator('input[type=range]').nth(1).fill('0'); await a.locator('cf-server-form').getByRole('button', { name: 'Create Server' }).click();
  check('host creates a room', await a.waitForSelector('cf-deploy main', { timeout: 20000 }).then(() => true, () => false));
  await b.getByRole('button', { name: 'Server Browser' }).click(); const row = b.locator('tr', { hasText: 'Test ground' }); check('room appears in the browser', await row.waitFor({ timeout: 6000 }).then(() => true, () => false));
  await row.getByRole('button', { name: 'Join' }).click(); await row.getByLabel('Server password').fill('wrong'); await row.getByRole('button', { name: 'Join' }).click(); check('wrong password is refused', await b.getByText('Wrong password.').first().waitFor({ timeout: 6000 }).then(() => true, () => false));
  if (!(await b.locator('tr', { hasText: 'Test ground' }).count())) await b.getByRole('button', { name: 'Refresh' }).click(); const row2 = b.locator('tr', { hasText: 'Test ground' }); await row2.waitFor(); if (!(await row2.getByLabel('Server password').count())) await row2.getByRole('button', { name: 'Join' }).click(); await row2.getByLabel('Server password').fill('secret'); await row2.getByRole('button', { name: 'Join' }).click();
  check('second player joins', await b.waitForSelector('cf-deploy main', { timeout: 20000 }).then(() => true, () => false));
  await a.getByRole('button', { name: 'Deploy', exact: true }).click(); await b.getByRole('button', { name: 'Deploy', exact: true }).click(); // Both ask for Allies.
  await until(a, () => window.cinder.session.debug.alive); await until(b, () => window.cinder.session.debug.alive);
  const [da, db] = [await dbg(a), await dbg(b)]; check('teams are balanced by the server', da.team !== db.team, `${da.team} / ${db.team}`); check('match goes live', await until(a, () => window.cinder.session.debug.phase === 'live'));
  await b.keyboard.down('KeyW'); await b.waitForTimeout(1500); await b.keyboard.up('KeyW'); await b.waitForTimeout(500);
  const pb = (await dbg(b)).pos, seen = (await dbg(a)).remotes[0]; const err = Math.hypot(pb.x - seen.x, pb.z - seen.z); check('movement is synchronised', err < 0.15, `${(err * 100).toFixed(1)} cm apart`);
  check('prediction agrees with the server', (await dbg(b)).maxCorrection < 0.1, `largest correction ${((await dbg(b)).maxCorrection * 100).toFixed(1)} cm`);
  // Walk both players into an open street duel by steering through real inputs.
  const hp0 = (await dbg(b)).hp; const from = (await dbg(a)).pos, route = nav.path(nav.nearest(from), nav.nearest((await dbg(b)).pos), 3);
  const duel = await a.evaluate(async (route) => { let wp = 1; const s = window.cinder.session, inp = window.cinder.input, W = 1, FIRE = 128, AIM = 256, t0 = performance.now(); let hits = 0; const orig = window.cinder.ui.hit.bind(window.cinder.ui); window.cinder.ui.hit = (h, k) => { hits++; orig(h, k); };
    Object.defineProperty(inp, 'buttons', { configurable: true, get: () => { const d = s.debug, r = d.remotes[0]; if (!r || !d.pos) return 0; const dx = r.x - d.pos.x, dz = r.z - d.pos.z, l = Math.hypot(dx, dz), eye = { x: d.pos.x, y: d.pos.y + 1.64, z: d.pos.z }, clear = window.cinder.world.physics.clear(eye, { x: r.x, y: r.y + 1.2, z: r.z }); while (wp < route.length - 1 && Math.hypot(route[wp].x - d.pos.x, route[wp].z - d.pos.z) < 0.8) wp++; const near = clear && l < 45; inp.yaw = near ? Math.atan2(-dx, -dz) : Math.atan2(d.pos.x - route[wp].x, d.pos.z - route[wp].z); inp.pitch = Math.atan2(r.y + 1.2 - eye.y, l); return near ? AIM | (Math.floor(performance.now() / 150) % 2 ? FIRE : 0) : W | 64; } });
    while (performance.now() - t0 < 30000 && hits < 1) await new Promise((r) => setTimeout(r, 100)); delete inp.buttons; return { hits, dist: Math.hypot(s.debug.remotes[0]?.x - s.debug.pos.x, s.debug.remotes[0]?.z - s.debug.pos.z) }; }, route);
  await b.waitForTimeout(400); const after = await dbg(b); check('shots are validated and damage arrives', duel.hits > 0 && (after.hp < hp0 || !after.alive), `${hp0} to ${after.hp} hp from ${duel.dist?.toFixed(0)} m`);
  await a.keyboard.press('KeyT'); await a.locator('cf-chat input').fill('Hello <b>there</b>'); await a.keyboard.press('Enter'); check('chat is delivered as plain text', await b.locator('cf-chat li', { hasText: 'Hello <b>there</b>' }).waitFor({ timeout: 4000 }).then(() => true, () => false));
  const before = await dbg(b); await b.evaluate(() => window.cinder.session.net.simulateDrop()); await b.waitForTimeout(300); const held = await b.locator('.link').count(); const back = await until(b, () => window.cinder.session.debug.active && !document.querySelector('.link') && window.cinder.session.debug.snaps > 0, 12000); await b.waitForTimeout(1200); const again = await dbg(b); check('dropped player reconnects to the same slot', back && again.team === before.team && again.snaps > before.snaps, held ? 'banner shown' : 'instant');
  const s0 = await dbg(a), t0 = Date.now(); await a.waitForTimeout(3000); const s1 = await dbg(a), sec = (Date.now() - t0) / 1000; check('snapshot rate and size', (s1.snaps - s0.snaps) / sec > 24, `${((s1.snaps - s0.snaps) / sec).toFixed(1)}/s, ${((s1.bytes - s0.bytes) / sec / 1024).toFixed(2)} KB/s`);
  await b.screenshot({ path: 'tests/e2e/output/mp-b.jpg', type: 'jpeg' }); await a.screenshot({ path: 'tests/e2e/output/mp-a.jpg', type: 'jpeg' });
  await b.evaluate(() => document.exitPointerLock()); await b.getByRole('button', { name: 'Leave Match' }).click(); check('leaving frees the slot at once', await until(a, () => window.cinder.session.roster.size === 1, 5000));
} catch (e) { check(`unexpected error: ${e.message.split('\n')[0]}`, false); }
const health = await fetch(`http://127.0.0.1:${PORT}/health`).then((r) => r.json()); console.log('server', JSON.stringify(health)); const noise = [...new Set(log)].filter((l) => !/favicon|404/.test(l)); console.log(noise.slice(0, 8).join('\n') || 'no console errors');
await browser.close(); site.close(); server.kill(); process.exitCode = results.every(Boolean) ? 0 : 1;
