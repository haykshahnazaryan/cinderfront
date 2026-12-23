/** Lines up posed soldiers for a visual check of models and animation. */
import { launch, serveClient, watch } from './browser.mjs';
const site = await serveClient(), browser = await launch(), log = [], page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(page, 'soldiers', log);
await page.goto(`${site.url}?explore=stalingrad&q=high`); await page.waitForFunction(() => window.cf, null, { timeout: 20000 });
await page.evaluate(() => { const c = window.cf, W = ['m1', 'sten', 'ppsh', 'mg42'], N = ['us', 'uk', 'ussr', 'de']; N.forEach((n, i) => c.pose(n, W[i], -2.6 + i * 1.7, 44, Math.PI + 0.35)); c.pose('ussr', 'm9130', -2.6, 41, 2.4, { vz: 4.9, vx: 0, ads: false }); c.pose('de', 'mp40', -0.6, 41, 1.2, { vx: -6.6, sprint: true, ads: false }); c.pose('us', 'm1911', 1.2, 41, 3.6, { crouch: true }); c.pose('de', 'k98', 3, 41, 0.4, {}, true); });
const go = async (n, v) => { await page.evaluate((a) => window.cf.look(...a), v); await page.waitForTimeout(900); await page.screenshot({ path: `tests/e2e/output/soldiers-${n}.jpg`, type: 'jpeg', quality: 85 }); };
await go('front', [0, 1.5, 48.3, 0, 1.0, 44]); await go('back', [0.2, 1.6, 37.2, 0.2, 0.9, 41]); await go('face', [-0.45, 1.68, 45.1, -0.9, 1.6, 44]);
console.log([...new Set(log)].slice(0, 6).join('\n') || 'no console errors'); await browser.close(); site.close();
