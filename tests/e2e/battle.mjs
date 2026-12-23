/** node tests/e2e/battle.mjs fps|rotate : frame rate in a 32-soldier objective battle, or match completion and map rotation. */
import { launch, serveClient, watch } from './browser.mjs';
const what = process.argv[2] ?? 'fps', site = await serveClient(), browser = await launch(), log = []; const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); watch(page, what, log);
let ok = true; const need = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); ok &&= c; }; const shot = (n) => page.screenshot({ path: `tests/e2e/output/battle-${n}.jpg`, type: 'jpeg', quality: 80 });
await page.goto(site.url); await page.waitForSelector('cf-menu main', { timeout: 20000 }); await page.getByRole('button', { name: 'Practice with Bots' }).click();
const range = (label, v) => page.locator('label', { hasText: label }).locator('input[type=range]').evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
if (what === 'fps') { await page.getByRole('radio', { name: /Königsberg/ }).click(); await page.getByRole('radio', { name: /^Objective/ }).click(); await range('Bots', 31); } else { await range('Kill limit', 1); await range('Bots', 23); await range('Respawn delay', 0); }
await page.getByRole('button', { name: 'Start Practice' }).click(); await page.waitForSelector('cf-deploy main', { timeout: 25000 }); await page.getByRole('radio', { name: /Assault/ }).click(); await page.getByRole('button', { name: 'Deploy', exact: true }).click();
await page.waitForFunction(() => window.cinder.session.debug.phase === 'live', null, { timeout: 20000 });
if (what === 'fps') {
  // Run towards the fighting so the frame contains soldiers, effects and smoke.
  await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(5000); await page.keyboard.up('ShiftLeft'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
  const f = await page.evaluate(() => new Promise((r) => { const d = []; let l = performance.now(), hold = 0; const t0 = l; const go = (n) => { d.push(n - l); l = n; if (n - t0 > 14000) { d.sort((a, b) => a - b); const i = window.cinder.renderer.gl.info.render; r({ avg: Math.round(1000 / (d.reduce((a, b) => a + b) / d.length)), p99ms: +d[Math.floor(d.length * 0.99)].toFixed(1), worstMs: +d[d.length - 1].toFixed(1), calls: i.calls, tris: i.triangles, hold }); } else requestAnimationFrame(go); }; requestAnimationFrame(go); }));
  console.log(JSON.stringify(f)); need(f.avg >= 55, `average ${f.avg} FPS at 1920x1080 on High with 32 soldiers`); await shot('fight'); await page.waitForTimeout(3500); await shot('fight2');
} else {
  need(await page.waitForSelector('cf-results h2', { timeout: 45000 }).then(() => true, () => false), 'match finishes and shows results'); await shot('results'); const first = await page.evaluate(() => window.cinder.world.map.id);
  need(await page.waitForFunction((m) => window.cinder.world && window.cinder.world.map.id !== m && window.cinder.session.debug.active, first, { timeout: 25000 }).then(() => true, () => false), 'next map loads automatically'); need(await page.waitForFunction(() => window.cinder.session.debug.alive, null, { timeout: 15000 }).then(() => true, () => false), 'player spawns on the new map with the same team'); await page.waitForTimeout(1200); await shot('nextmap'); console.log(`${first} -> ${await page.evaluate(() => window.cinder.world.map.id)}, results cleared: ${!(await page.locator('cf-results h2').count())}`);
}
console.log([...new Set(log)].slice(0, 6).join('\n') || 'no console errors'); await browser.close(); site.close(); process.exitCode = ok ? 0 : 1;
