/** Visual review: node tests/e2e/shots.mjs <map> <quality> name:px,py,pz,lx,ly,lz ... */
import { launch, serveClient, watch } from './browser.mjs';
const [map, quality, ...views] = process.argv.slice(2);
const site = await serveClient(), browser = await launch(), log = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(page, map, log);
const t0 = Date.now();
await page.goto(`${site.url}?explore=${map}&q=${quality}`);
await page.waitForFunction(() => window.cf, null, { timeout: 60000 }).catch(() => {});
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
for (const v of views) {
  const [name, coords] = v.split(':');
  await page.evaluate((c) => window.cf?.look(...c), coords.split(',').map(Number));
  await page.waitForTimeout(700);
  await page.screenshot({ path: `tests/e2e/output/${map}-${name}.jpg`, quality: 82, type: 'jpeg' });
  console.log(name, JSON.stringify(await page.evaluate(() => window.cf?.stats)));
}
console.log('fps', await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t > 2000 ? r(Math.round((n * 1000) / (performance.now() - t))) : requestAnimationFrame(f); }; f(); })));
console.log([...new Set(log)].slice(0, 12).join('\n') || 'no console errors');
await browser.close(); site.close();
