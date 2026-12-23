/** Renders assets/previews/<map>.jpg from the live engine. Build the client first. */
import { launch, serveClient } from '../tests/e2e/browser.mjs';
const SHOTS = {
  stalingrad: { cam: [-2.2, 1.7, 47, 1, 3.4, 20], men: [['ussr', 'ppsh', 1.6, 42.4, 0.15, { vz: -5, sprint: false, ads: false }], ['ussr', 'm9130', -0.6, 40.2, -0.1, { crouch: true }], ['ussr', 'dp27', 3.4, 38.6, 0.2, {}]] },
  normandy: { cam: [-7.5, 1.9, 13.5, 11, 5.2, -14], men: [['us', 'm1', -3.8, 7.6, -0.7, { vz: -4, vx: 3 }], ['us', 'm1a1', -1.2, 9.4, -0.5, { crouch: true }], ['uk', 'bren', 1.6, 5.4, -0.8, {}]] },
  konigsberg: { cam: [-27, 1.8, 45, -17, 4.8, 12], men: [['ussr', 'ppsh', -24.2, 40.2, -0.2, { vz: -5 }], ['ussr', 'svt40', -22, 38, 0.1, {}], ['ussr', 'm9130', -26, 37, -0.15, { crouch: true }]] },
};
const site = await serveClient(), browser = await launch();
await Promise.all(Object.entries(SHOTS).map(async ([map, s]) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); await page.goto(`${site.url}?explore=${map}&q=high`); await page.waitForFunction(() => window.cf, null, { timeout: 40000 });
  await page.evaluate((v) => { v.men.forEach((m) => window.cf.pose(...m)); window.cf.look(...v.cam); }, s); await page.waitForTimeout(2200);
  await page.screenshot({ path: `assets/previews/${map}.jpg`, type: 'jpeg', quality: 80 }); console.log(`${map}.jpg`);
}));
await browser.close(); site.close();
