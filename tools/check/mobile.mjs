// Checks the phone layout: fullscreen, stick, camera swipe, buttons and an upright phone.
// usage: node tools/check/mobile.mjs [url] [landscape|portrait]   (needs a running dev or preview server and Playwright)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/', only = process.argv[3], results = [];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [name, width, height] of [['landscape', 844, 390], ['portrait', 390, 844]].filter(([n]) => !only || n === only)) {
  const check = (what, ok, info) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${what}  ${JSON.stringify(info)}`); };
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true }), page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('jade.quality', 'low')); await page.goto(`${url}?debug`); await page.waitForFunction(() => ['title', 'error'].includes(document.body.dataset.mode), null, { timeout: 120000 });
  await page.evaluate(() => { const g = window.__jade; g.gl.setAnimationLoop(null); window.T = { g, a: g.world.adventure, p: g.world.player, run: async (s) => { for (let i = 0; i < s * 60; i++) { g.step(1 / 60); if (i % 30 === 0) await new Promise((r) => setTimeout(r)); } } }; });
  const tap = async (q) => { const r = await page.locator(q).first().boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); };
  await tap('#start'); await page.waitForTimeout(400); const start = await page.evaluate(() => ({ mode: document.body.dataset.mode, full: !!document.fullscreenElement, w: T.g.gl.domElement.clientWidth, h: T.g.gl.domElement.clientHeight }));
  check('starts fullscreen in landscape', start.mode === 'play' && start.full && start.w > start.h, start);
  const cdp = await context.newCDPSession(page), touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id]) => (name === 'portrait' ? { x: width - y, y: x, id } : { x, y, id })) });
  const before = await page.evaluate(() => ({ x: T.p.position.x, z: T.p.position.z, yaw: T.g.world.rig.yaw }));
  await touch('touchStart', [110, 300, 1]); await touch('touchMove', [110, 215, 1]); await page.evaluate(() => T.run(1.2)); const moved = await page.evaluate((b) => Math.hypot(T.p.position.x - b.x, T.p.position.z - b.z), before); await touch('touchEnd');
  check('the stick runs forward', moved > 6, { moved });
  await touch('touchStart', [500, 180, 2]); await touch('touchMove', [560, 180, 2]); await page.evaluate(() => T.run(0.3)); await touch('touchEnd'); const turned = await page.evaluate((b) => ({ yaw: T.g.world.rig.yaw - b.yaw, stick: T.g.input.touch }), before);
  check('swiping turns the camera and the stick lets go', turned.yaw < -0.1 && !turned.stick.x && !turned.stick.y, turned);
  await tap("[data-key='KeyI']"); const open = await page.evaluate(() => T.a.panel.open); await tap('.panel-close'); check('the bag opens and closes', open && await page.evaluate(() => !T.a.panel.open && T.g.input.enabled), {});
  await page.waitForTimeout(250); await tap("[data-touch='attack']"); check('attack button', await page.evaluate(async () => { await T.run(0.2); return T.p.busy; }), {});
  await tap('#skills .slot:nth-child(5)'); check('flight button', await page.evaluate(async () => { await T.run(1); return T.p.flying; }), {});
  check('no runtime errors', errors.length === 0, errors.slice(0, 4)); await context.close();
}
await browser.close(); console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
