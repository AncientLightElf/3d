// Plays the cultivation layer in headless Chromium: story, mining, flight, skills, demons, bosses, death and saving.
// usage: node tools/check/adventure.mjs [url] [story|fight|boss]   (needs a running dev or preview server and Playwright)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/', only = process.argv[3];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
await page.addInitScript(() => localStorage.setItem('jade.quality', 'low'));
await page.goto(`${url}?debug`); await page.waitForFunction(() => ['title', 'error'].includes(document.body.dataset.mode), null, { timeout: 120000 });
await page.evaluate(() => window.__jade.gl.setAnimationLoop(null)); // software rendering is too slow to keep drawing
await page.click('#start');
await page.waitForFunction(() => window.__jade.world.adventure.ready, null, { timeout: 120000 });
await page.evaluate(() => {
  const g = window.__jade, w = g.world, a = w.adventure, p = w.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = window.T = { g, w, a, p, held: g.input.held, soul: a.soul,
    run: async (s, each) => { for (let t = 0, i = 0; t < s; t += 1 / 60, i++) { g.step(1 / 60); if (each?.() === true) return t; if (i % 30 === 0) await wait(0); } return s; },
    at: async (x, z, y) => { await w.data.loadAround(x, z, 200); T.held.clear(); p.teleport(p.position.clone().set(x, y ?? w.data.height(x, z) + 0.2, z)); w.rig.snap(); await T.run(0.4); },
    face: (q) => { w.rig.yaw = Math.atan2(p.position.x - q.x, p.position.z - q.z); w.rig.pitch = 0.12; }, foe: (k) => a.arena.foes.find((f) => f.type.kind === k && f.alive),
    beside: async (q, d) => { await T.at(q.x + d * 0.7, q.z + d * 0.7); T.face(q); await T.run(0.3); },
    character: async (id) => { await g.choose(id); T.soul.revive(); a.cooldowns.fill(0); },
  };
});
const results = []; const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const act = (fn, arg) => page.evaluate(fn, arg);

if (!only || only === 'story') {
  const cast = await act(() => ({ elders: T.a.elders.length, kinds: Object.entries(Object.groupBy(T.a.arena.foes, (f) => f.type.kind)).map(([k, v]) => `${k}:${v.length}`), high: T.a.arena.foes.filter((f) => Math.abs(f.home.y - T.w.data.coarseHeight(f.home.x, f.home.z)) > 1).length }));
  check('the whole cast is in the world', cast.elders === 2 && cast.kinds.length === 4 && cast.high === 0, cast);
  const talk = await act(async () => { const e = T.a.elders.find((x) => x.id === 'paladin'); await T.beside(e.position, 2); T.a.press('KeyE'); await T.run(0.3); const quest = T.soul.state.quest; T.a.press('KeyE'); await T.run(0.3); return { quest, sect: T.soul.state.sect, line: document.getElementById('line').textContent }; });
  check('talking to the guardian starts the story and joins the sect', talk.quest === 1 && talk.sect === 'sword' && talk.line.length > 5, talk);
  const mine = await act(async () => { let mined = 0; for (const o of T.w.mine.ores) { if (mined >= 4) break; await T.at(o.position.x + 1.5, o.position.z + 1.1); const before = o.left; T.held.add('use'); await T.run(5, () => o.left <= 0); T.held.clear(); if (before > 0 && o.left <= 0) mined++; } await T.run(3); return { mined, stones: T.soul.state.stones, quest: T.soul.state.quest }; });
  check('holding E mines crystals into spirit stones', mine.mined >= 4 && mine.stones >= 8 && mine.quest === 2, mine);
  const up = await act(async () => { await T.at(-18, 722); T.a.press('KeyC'); const sit = T.p.sitting, t = await T.run(60, () => T.soul.full); T.a.press('KeyC'); await T.run(6.5, () => T.a.press('KeyB') && T.soul.state.level > 0); await T.run(1); return { sit, seconds: Math.round(t), level: T.soul.state.level, quest: T.soul.state.quest, frozen: T.p.frozen }; });
  check('meditation fills cultivation and B breaks through', up.sit && up.seconds < 40 && up.level === 1 && up.quest === 3 && !up.frozen, up);
  const fly = await act(async () => { await T.at(-18, 722); const y = T.p.position.y; T.a.press('KeyV'); T.held.add('jump'); await T.run(2); const high = T.p.position.y - y; T.held.clear(); T.held.add('forward'); T.held.add('sprint'); await T.run(3); const speed = T.p.velocity.length(); T.held.clear(); await T.run(1.5); const hover = Math.abs(T.p.velocity.y); const flying = T.p.flying; T.a.press('KeyV'); await T.run(8, () => T.p.state === 'ground'); return { high, speed, hover, flying, after: T.p.state }; });
  check('the sword flies, hovers and lands', fly.high > 8 && fly.speed > 25 && fly.hover < 0.6 && fly.flying && ['ground', 'swim'].includes(fly.after), fly);
  const saved = await act(() => { T.a.save(); return JSON.parse(localStorage.getItem('jade.save')); }); check('progress is saved', saved.level === 1 && saved.quest === 3 && saved.sect === 'sword', saved);
  const voice = await act(async () => { const n = []; for (const l of ['id', 'ja']) { const r = await fetch(`./assets/voice/${l}/maiden_skill1.mp3`), c = new AudioContext(), b = await c.decodeAudioData(await r.arrayBuffer()); n.push(+b.duration.toFixed(2)); } return { seconds: n, ...T.a.audio.debug }; });
  check('both voice languages decode and audio runs', voice.seconds.every((s) => s > 0.4) && voice.state === 'running', voice);
}

if (!only || only === 'fight') {
  for (const id of ['maiden', 'swordsman', 'fenwillow']) {
    const r = await act(async (id) => {
      await T.character(id); const out = {}; const camp = T.a.arena.foes.filter((f) => f.type.kind === 'iblis' && f.alive).slice(0, 1)[0]; T.p.invulnerable = 1e6; let dealt = 0; const A = T.a.arena, strike = A.strike; A.strike = function (f, ...r) { const h = f.hp; strike.call(this, f, ...r); dealt += h - f.hp; };
      for (const [k, code] of [['attack', null], ['skill1', 'KeyQ'], ['skill2', 'KeyR'], ['ultimate', 'KeyF']]) { dealt = 0; camp.revive(); camp.hp = 1e5; await T.beside(camp.position, id === 'swordsman' ? 2.6 : 9); T.soul.revive(); T.p.invulnerable = 1e6; if (code) { T.a.press(code); await T.run(4, () => T.face(camp.position)); } else { T.held.add('attack'); await T.run(2, () => T.face(camp.position)); T.held.clear(); } out[k] = Math.round(dealt); await T.run(0.6); }
      camp.hp = camp.type.hp; A.strike = strike; return out;
    }, id);
    check(`${id}: attack and three skills hit`, Object.values(r).every((d) => d > 0), r);
  }
  const demon = await act(async () => { await T.character('swordsman'); T.p.invulnerable = 0; const f = T.a.arena.foes.findLast((x) => x.type.kind === 'iblis' && x.alive); T.soul.revive(); await T.beside(f.position, 7); const hp = T.soul.hp; await T.run(9, () => T.soul.hp < hp - 0.5); return { before: hp, after: T.soul.hp, state: f.state, away: +f.position.distanceTo(T.p.position).toFixed(1), strayed: Math.round(f.position.distanceTo(f.home)), climb: +(T.p.position.y - f.position.y).toFixed(1), guard: T.p.invulnerable, slow: f.slow }; });
  check('demons attack the player', demon.after < demon.before, demon);
  const kill = await act(async () => { T.soul.state.quest = 3; T.soul.state.count = 0; T.soul.state.xp = 0; const xp = 0; for (const f of T.a.arena.foes.filter((x) => x.type.kind === 'iblis' && x.alive).slice(0, 6)) { T.p.invulnerable = 1e6; await T.beside(f.position, 4); T.held.add('attack'); await T.run(14, () => { T.face(f.position); T.held[f.position.distanceTo(T.p.position) > 2.4 ? 'add' : 'delete']('forward'); return !f.alive; }); T.held.clear(); } await T.run(3); return { quest: T.soul.state.quest, xp: T.soul.state.xp - xp, stones: T.soul.state.stones }; });
  check('killing six demons finishes the quest', kill.quest === 4 && kill.xp > 0 && kill.stones > 0, kill);
  const dead = await act(async () => { T.p.invulnerable = 0; const f = T.foe('iblis') ?? T.foe('wyrm'); T.a.arena.hurtPlayer(1e6, f.position); await T.run(0.5); const down = !T.a.arena.alive; await T.run(4.5); const s = T.w.data.meta.landmarks.pavilion; return { down, alive: T.a.arena.alive, hp: T.soul.hp === T.soul.maxHp, near: Math.hypot(T.p.position.x - s[0], T.p.position.z - s[2]), frozen: T.p.frozen }; });
  check('death returns the player to the pavilion', dead.down && dead.alive && dead.hp && dead.near < 25 && !dead.frozen, dead);
}

if (!only || only === 'boss') for (const kind of ['wyrm', 'krovath', 'nyxarion']) {
  const b = await act(async (kind) => {
    const f = T.foe(kind), used = new Set(); if (T.g.character !== 'maiden') await T.character('maiden'); T.soul.state.level = { wyrm: 5, krovath: 8, nyxarion: 11 }[kind]; T.soul.revive(); await T.at(f.position.x + 10, f.position.z + 6); let took = 0, last = T.soul.hp, bad = 0, enraged = false;
    const step = (hit) => () => { T.face(f.position); if (T.soul.hp < last) took += last - T.soul.hp; if (T.soul.hp < T.soul.maxHp * 0.5) T.soul.revive(); last = T.soul.hp; if (f.move) used.add(f.move.name); enraged ||= f.phase === 2; if (![f.position.x, f.position.y, f.position.z].every(Number.isFinite) || Math.abs(f.position.y - T.w.data.height(f.position.x, f.position.z)) > 8) bad++; return hit && !f.alive; };
    await T.run(11, step(false)); f.hp = Math.min(f.hp, f.type.hp * 0.42); T.held.add('attack'); let c = 0; const t = await T.run(90, () => { const r = step(true)(); if (c++ % 90 === 0) T.a.press(['KeyQ', 'KeyR', 'KeyF'][(c / 90 | 0) % 3]); return r; }); T.held.clear(); const shown = document.getElementById('boss').classList.contains('show'); await T.run(2); return { moves: [...used], took: Math.round(took), enraged, dead: !f.alive, seconds: Math.round(t), bad, shown };
  }, kind);
  check(`${kind}: fights, enrages and falls`, b.moves.length >= 2 && b.took > 0 && b.enraged && b.dead && b.bad === 0, b);
}
check('no runtime errors', errors.length === 0, errors.slice(0, 4));
await browser.close(); console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
