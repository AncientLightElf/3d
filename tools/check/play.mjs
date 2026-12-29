// Drives the real game in headless Chromium and checks movement, collision, swimming and the camera.
// usage: node tools/check/play.mjs [url]   (needs a running dev or preview server and Playwright)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await page.addInitScript(() => localStorage.setItem('jade.quality', 'low'));
await page.goto(`${url}?debug`); await page.waitForFunction(() => ['title', 'error'].includes(document.body.dataset.mode), null, { timeout: 120000 });
await page.evaluate(() => window.__jade.gl.setAnimationLoop(null)); // software rendering is too slow to keep drawing
await page.click('#start');
await page.evaluate(() => {
  const g = window.__jade, w = g.world, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = window.T = { g, w, p: w.player,
    run: async (s, each) => { for (let t = 0; t < s; t += 1 / 60) { g.step(1 / 60); each?.(); if (Math.round(t * 60) % 20 === 0) await wait(0); } },
    at: async (x, z, y) => { await w.data.loadAround(x, z, 300); T.release(); w.player.teleport(w.player.position.clone().set(x, y ?? w.data.height(x, z) + 0.2, z)); w.rig.snap(); await T.run(0.7); },
    release: () => g.input.held.clear(), ground: () => w.data.height(w.player.position.x, w.player.position.z), dist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
    aim: (x, z) => { w.rig.yaw = Math.atan2(w.player.position.x - x, w.player.position.z - z); },
  };
});
const results = []; const check = (name, ok, info) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const act = (fn, arg) => page.evaluate(fn, arg);

await act(() => T.at(-125, 690)); await act(() => { T.w.rig.yaw = Math.PI / 2; T.w.rig.pitch = 0.2; });
const move = async (keys, s) => { const a = await act(() => T.p.position.toArray()); for (const k of keys) await page.keyboard.down(k); await act((t) => T.run(t), s); for (const k of keys) await page.keyboard.up(k); const b = await act(() => T.p.position.toArray()); await act(() => T.run(0.5)); return Math.hypot(b[0] - a[0], b[2] - a[2]) / s; };
const idle = await move([], 1); check('stands still without input', idle < 0.02, { idle });
const run = await move(['KeyS'], 2); check('WASD runs at about 5 m/s', run > 3.8 && run < 5.4, { run });
const sprint = await move(['KeyW', 'ShiftLeft'], 2); check('Shift sprints faster', sprint > run * 1.45, { sprint });
const dirs = await act(async () => { const o = {}; for (const [k, a] of [['forward', [-1, 0]], ['left', [0, 1]], ['back', [1, 0]], ['right', [0, -1]]]) { await T.at(-125, 690); T.w.rig.yaw = Math.PI / 2; const s = T.p.position.clone(); T.g.input.held.add(k); await T.run(0.8); T.release(); const d = T.p.position.clone().sub(s); o[k] = +((d.x * a[0] + d.z * a[1]) / Math.hypot(d.x, d.z)).toFixed(2); } return o; });
check('directions follow the camera', Object.values(dirs).every((d) => d > 0.9), dirs);

await act(() => T.at(-125, 690)); const y0 = await act(() => T.p.position.y); await page.keyboard.press('Space');
const jump = await act(async (y) => { let top = y, air = false; await T.run(1.4, () => { top = Math.max(top, T.p.position.y); air ||= T.p.state === 'air'; }); return { height: top - y, air, state: T.p.state }; }, y0);
check('Space jumps and lands', jump.air && jump.height > 1 && jump.height < 2.2 && jump.state === 'ground', jump);

const follow = await act(async () => { let worst = 0; for (const [x, z, a] of [[-18, 722, 0], [-125, 690, 2], [412, 190, 1], [-250, 240, 4]]) { await T.at(x, z); T.w.rig.yaw = a; T.g.input.held.add('forward'); await T.run(2, () => { if (T.p.state === 'ground') worst = Math.max(worst, T.ground() - T.p.position.y); }); T.release(); } return worst; });
check('feet never sink into the terrain', follow < 0.25, { deepest: follow });

const tree = await act(async () => { let best = null; for (const it of T.w.forest.trees.items) if (it.s > 0.8 && Math.hypot(it.x + 125, it.z - 690) < 260 && T.w.data.normal(it.x, it.z, 5)[1] > 0.97) { best = it; break; } await T.at(best.x + 4, best.z); T.aim(best.x, best.z); T.g.input.held.add('forward'); let min = 9; await T.run(2, () => { min = Math.min(min, Math.hypot(T.p.position.x - best.x, T.p.position.z - best.z)); }); T.release(); return { closest: min, needed: 0.34 + 0.24 * best.s }; });
check('tree trunks are solid', tree.closest >= tree.needed - 0.05 && tree.closest < 3.5, tree);
const rock = await act(async () => { const it = T.w.rocks.scatter.items.find((i) => i.type < 3 && i.s > 1.7 && i.s < 2.4 && T.w.data.normal(i.x, i.z, 5)[1] > 0.96); await T.at(it.x + 6, it.z); T.aim(it.x, it.z); T.g.input.held.add('forward'); let inside = 0; await T.run(2, () => { const d = Math.hypot(T.p.position.x - it.x, T.p.position.z - it.z); if (d < it.s * 0.5 && T.p.position.y < it.y) inside++; }); T.release(); return { inside, size: it.s, d: Math.hypot(T.p.position.x - it.x, T.p.position.z - it.z) }; });
check('boulders are solid', rock.inside === 0, rock);

const pav = await act(async () => { const [x, , z] = T.w.data.meta.landmarks.pavilion; await T.at(x, z + 10); const y = T.p.position.y; T.aim(x, z); T.g.input.held.add('forward'); await T.run(2.0); T.release(); await T.run(0.3); return { climbed: T.p.position.y - y, above: T.p.position.y - T.ground(), z: T.p.position.z - z }; });
check('pavilion stairs lead to its floor', pav.above > 0.6, pav);
const bridge = await act(async () => { const [x0, z0, x1, z1, y] = T.w.data.meta.bridges[0]; const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l; await T.at(x0 + ux * 3, z0 + uz * 3, y + 1.5); let low = 99, off = 0; T.g.input.held.add('forward'); await T.run(l / 5 + 1.5, () => { const t = (T.p.position.x - x0) * ux + (T.p.position.z - z0) * uz; T.aim(x0 + ux * (t + 10), z0 + uz * (t + 10)); if (t > 4 && t < l - 4) { low = Math.min(low, T.p.position.y - y); off = Math.max(off, t); } }); T.release(); return { lowest: low, reached: off / l }; });
check('bridge can be crossed', bridge.lowest > -0.6 && bridge.reached > 0.9, bridge);

const swim = await act(async () => { const r = T.w.data.meta.river, q = r.reduce((a, b) => (T.w.data.waterLevel(b[0], b[1]) - T.w.data.coarseHeight(b[0], b[1]) > T.w.data.waterLevel(a[0], a[1]) - T.w.data.coarseHeight(a[0], a[1]) ? b : a)); await T.at(q[0], q[1], q[2] + 0.5); await T.run(1.5); return { state: T.p.state, submerged: T.w.data.waterLevel(T.p.position.x, T.p.position.z) - T.p.position.y }; });
check('deep water starts swimming', swim.state === 'swim' && swim.submerged > 1 && swim.submerged < 1.7, swim);
const cliff = await act(async () => { let c = null; for (let i = 0; i < 40000 && !c; i++) { const x = Math.sin(i * 12.9) * 700, z = Math.cos(i * 7.3) * 700; if (T.w.data.normal(x, z, 6)[1] < 0.42 && T.w.data.coarseHeight(x, z) > 60) { const [nx, , nz] = T.w.data.normal(x, z, 6), l = Math.hypot(nx, nz), fx = x + nx / l * 26, fz = z + nz / l * 26; if (T.w.data.normal(fx, fz, 4)[1] > 0.93 && T.w.data.coarseHeight(fx, fz) > T.w.data.waterLevel(fx, fz) + 1 && T.w.data.coarseHeight(x, z) - T.w.data.coarseHeight(fx, fz) > 14) c = [x, z, fx, fz]; } } if (!c) return null; await T.at(c[2], c[3]); const y = T.p.position.y; T.aim(c[0], c[1]); T.g.input.held.add('forward'); await T.run(6); T.release(); return { gained: T.p.position.y - y, wall: T.w.data.height(c[0], c[1]) - y }; });
check('cliffs cannot be walked up', !!cliff && cliff.gained < cliff.wall * 0.75, cliff);

const cam = await act(async () => { let low = 9, v = T.g.camera.position; for (const [x, z] of [[-18, 722], [55, 826], [-250, 240]]) { await T.at(x, z); for (let i = 0; i < 12; i++) { T.w.rig.yaw = i * 0.52; T.w.rig.pitch = i % 2 ? -0.7 : 0.4; await T.run(0.25, () => { low = Math.min(low, v.y - T.w.data.height(v.x, v.z)); }); } } return low; });
check('camera stays above the ground', cam > 0.2, { clearance: cam });
await act(() => { T.g.debug({ at: [-18, 105.5, 722] }); T.w.rig.yaw = 0; T.w.rig.pitch = 0.16; }); const yaw = await act(() => T.w.rig.yaw);
await page.mouse.move(200, 120); await page.mouse.down(); await page.mouse.move(300, 130, { steps: 4 }); await page.mouse.up(); await act(() => T.run(0.1)); const yaw2 = await act(() => T.w.rig.yaw);
check('mouse turns the camera', yaw2 !== yaw, { before: yaw, after: yaw2 });
const fall = await act(async () => { let hit = false; const old = T.p.onRespawn; T.p.onRespawn = () => { hit = true; old(); }; await T.at(-18, 722); await T.run(0.5); T.p.position.y = -80; T.p.position.x = 2030; T.p.position.z = 2030; await T.w.data.loadAround(2030, 2030, 200); await T.run(3); return { hit, x: T.p.position.x, z: T.p.position.z, state: T.p.state }; });
check('falling out of the world respawns', fall.hit && Math.abs(fall.x + 18) < 4, fall);
for (const [k, id] of [['Digit3', 'fenwillow'], ['Digit2', 'maiden'], ['Digit0', 'durnhelm'], ['Digit1', 'swordsman']]) { await page.keyboard.press(k); await page.waitForFunction((i) => window.__jade.character === i && !document.body.classList.contains('busy'), id, { timeout: 30000 }); }
check('characters switch with the number keys', true, {});
check('no runtime errors', errors.length === 0, errors.slice(0, 4));
await browser.close(); console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
