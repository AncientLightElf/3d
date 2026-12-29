// Plays the cultivation layer in headless Chromium: story, mining, flight, skills, creatures, bosses, daily life, death and saving.
// usage: node tools/check/adventure.mjs [url] [story|fight|fight:<character,...>|ride|life|lands|boss|boss:<kind>]   (needs a running dev or preview server and Playwright)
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
await page.evaluate(() => { const w = window.__jade.world; return w.adventure.realm.around(w.player.position); });
await page.evaluate(() => {
  const g = window.__jade, w = g.world, a = w.adventure, p = w.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = window.T = { g, w, a, p, wait, held: g.input.held, soul: a.soul,
    run: async (s, each) => { for (let t = 0, i = 0; t < s; t += 1 / 60, i++) { g.step(1 / 60); if (each?.() === true) return t; if (i % 30 === 0) await wait(0); } return s; },
    at: async (x, z, y) => { await w.data.loadAround(x, z, 200); T.held.clear(); p.teleport(p.position.clone().set(x, y ?? w.data.height(x, z) + 0.2, z)); w.rig.snap(); await T.run(0.4); },
    face: (q) => { w.rig.yaw = Math.atan2(p.position.x - q.x, p.position.z - q.z); w.rig.pitch = 0.12; }, foe: (k) => a.arena.foes.find((f) => f.type.kind === k && f.alive),
    camp: async (k) => { const [x, , z] = w.data.meta.landmarks[k]; await T.at(x + 6, z + 6); await a.realm.around(p.position); await T.run(0.4); },
    use: async (s = 0.3) => { g.input.press('use'); await T.run(0.1); g.input.lift('use'); await T.run(s); }, prompt: () => document.getElementById('prompt').textContent,
    pick: (t) => { const b = [...document.querySelectorAll('#talk button')].find((x) => x.textContent.includes(t)); if (!b) throw new Error(`no answer "${t}" in "${document.getElementById('talk').textContent}"`); b.click(); },
    beside: async (q, d) => { await T.at(q.x + d * 0.7, q.z + d * 0.7); T.face(q); await T.run(0.3); },
    character: async (id) => { await g.choose(id); T.soul.revive(); a.cooldowns.fill(0); },
  };
});
const CAST = ['swordsman', 'maiden', 'fenwillow', 'shirayume', 'exorcist', 'assassin', 'morvessa', 'paladin', 'thragmor', 'durnhelm', 'wyrm', 'nyxarion'];
const results = []; const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(info)}`); };
const act = (fn, arg) => page.evaluate(fn, arg);

if (!only || only === 'story') {
  const cast = await act(() => ({ elders: T.a.elders.length, kinds: Object.entries(Object.groupBy(T.a.arena.foes, (f) => f.type.kind)).map(([k, v]) => `${k}:${v.length}`), high: T.a.arena.foes.filter((f) => Math.abs(f.home.y - T.w.data.coarseHeight(f.home.x, f.home.z)) > 1).length }));
  check('people and creatures are in the world', cast.elders >= 1 && cast.kinds.length >= 3 && cast.high === 0, cast);
  const talk = await act(async () => { const e = T.a.elders.find((x) => x.id === 'paladin'); await T.beside(e.position, 2); await T.use(); const quest = T.soul.state.quest; await T.use(); T.pick('Gabung'); await T.run(0.3); return { quest, sect: T.soul.state.sect, line: document.getElementById('line').textContent }; });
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

if (!only || only.startsWith('fight:')) {
  await act(() => T.camp('demonCamp'));
  for (const id of CAST.filter((x) => !only?.startsWith('fight:') || only.slice(6).split(',').includes(x))) {
    const r = await act(async (id) => {
      await T.character(id); const out = {}, missing = new Set(), m = T.p.model, act = m.act, play = m.play; m.act = function (n, ...r) { if (!this.has(n)) missing.add(n); return act.call(this, n, ...r); }; m.play = function (n, ...r) { if (!this.has(n)) missing.add(n); return play.call(this, n, ...r); };
      const camp = T.a.arena.foes.filter((f) => f.type.kind === 'iblis' && f.alive)[0]; let dealt = 0; const A = T.a.arena, strike = A.strike; A.strike = function (f, ...r) { const h = f.hp; strike.call(this, f, ...r); dealt += h - f.hp; };
      for (const [k, code] of [['attack', null], ['Q', 'KeyQ'], ['R', 'KeyR'], ['F', 'KeyF'], ['G', 'KeyG']]) { dealt = 0; camp.revive(); camp.hp = 1e5; await T.beside(camp.position, 3.4); T.soul.revive(); A.boon = A.ward = null; let aid = false; T.p.invulnerable = 1e6; if (code) { T.a.press(code); await T.run(4, () => { aid ||= !!(A.boon || A.ward); T.face(camp.position); }); } else { T.held.add('attack'); await T.run(4.5, () => T.face(camp.position)); T.held.clear(); } out[k] = Math.round(dealt) || (aid ? 'aid' : 0); await T.run(0.5); }
      camp.hp = camp.type.hp; A.strike = strike; A.boon = A.ward = null; m.act = act; m.play = play; return { ...out, missing: [...missing] };
    }, id);
    check(`${id}: attack and four skills work, no clip is missing`, r.missing.length === 0 && ['attack', 'Q', 'R', 'F', 'G'].every((k) => r[k]), r);
  }
}

if (!only || only === 'fight') {
  await act(() => T.camp('demonCamp'));
  const demon = await act(async () => { await T.character('swordsman'); T.p.invulnerable = 0; const f = T.a.arena.foes.findLast((x) => x.type.kind === 'iblis' && x.alive); T.soul.revive(); await T.beside(f.position, 7); const hp = T.soul.hp; await T.run(9, () => T.soul.hp < hp - 0.5); return { before: hp, after: T.soul.hp, state: f.state, away: +f.position.distanceTo(T.p.position).toFixed(1), strayed: Math.round(f.position.distanceTo(f.home)), climb: +(T.p.position.y - f.position.y).toFixed(1), guard: T.p.invulnerable, slow: f.slow }; });
  check('demons attack the player', demon.after < demon.before, demon);
  const kill = await act(async () => { T.soul.state.quest = 3; T.soul.state.count = 0; T.soul.state.xp = 0; const xp = 0; for (const f of T.a.arena.foes) if (f.type.kind === 'iblis' && !f.alive) f.revive(); for (const f of T.a.arena.foes.filter((x) => x.type.kind === 'iblis' && x.alive).slice(0, 6)) { T.p.invulnerable = 1e6; await T.beside(f.position, 4); T.held.add('attack'); await T.run(14, () => { T.face(f.position); T.held[f.position.distanceTo(T.p.position) > 2.4 ? 'add' : 'delete']('forward'); return !f.alive; }); T.held.clear(); } await T.run(3); return { quest: T.soul.state.quest, xp: T.soul.state.xp - xp, stones: T.soul.state.stones }; });
  check('killing six demons finishes the quest', kill.quest === 4 && kill.xp > 0 && kill.stones > 0, kill);
  const dead = await act(async () => { T.p.invulnerable = 0; const f = T.a.arena.foes[0]; T.a.arena.hurtPlayer(1e6, f.position); await T.run(0.5); const down = !T.a.arena.alive; await T.run(4.5); const s = T.w.data.meta.landmarks.pavilion; return { down, alive: T.a.arena.alive, hp: T.soul.hp === T.soul.maxHp, near: Math.hypot(T.p.position.x - s[0], T.p.position.z - s[2]), frozen: T.p.frozen }; });
  check('death returns the player to the pavilion', dead.down && dead.alive && dead.hp && dead.near < 25 && !dead.frozen, dead);
}

if (!only || only === 'ride') {
  const none = await act(async () => { await T.character('maiden'); T.soul.state.pets = []; T.soul.state.pet = ''; await T.at(-18, 722); T.a.press('KeyV'); await T.wait(300); await T.run(0.5); return { flying: T.p.flying, told: document.getElementById('toast').textContent }; });
  check('only the swordsman rides a sword', !none.flying && none.told.includes('Rusa Awan'), none);
  const tame = await act(async () => { await T.camp('spiritSpring'); const f = T.foe('cloudmoose'), random = Math.random; Math.random = () => 0.1; await T.at(f.position.x + 1.6, f.position.z); await T.run(0.1); const said = T.prompt(); T.a.press('KeyT'); Math.random = random; await T.run(0.3); return { said, pets: T.soul.state.pets }; });
  check('a cloud deer can be tamed', tame.pets.join() === 'cloudmoose', tame);
  const ride = await act(async () => { const out = []; for (const pet of ['cloudmoose', 'wyvern']) { T.soul.state.pets = [pet]; T.soul.state.pet = ''; await T.at(-18, 722); T.a.press('KeyV'); for (let i = 0; i < 100 && !T.p.flying; i++) await T.wait(50); const y = T.p.position.y; T.held.add('jump'); await T.run(1.5); T.held.clear(); T.held.add('forward'); await T.run(1.5); T.held.clear(); const high = T.p.position.y - y, clip = T.p.model.clip, steed = !!T.p.steed; T.a.press('KeyV'); await T.run(8, () => T.p.state === 'ground'); out.push({ pet, steed, high: +high.toFixed(1), clip, after: T.p.state, seen: !!T.a.steed.body.root.parent }); } return out; });
  check('tamed flyers carry their rider and land', ride.every((r) => r.steed && r.high > 5 && r.clip === 'ride' && ['ground', 'swim'].includes(r.after) && !r.seen), ride);
  const blade = await act(async () => { await T.character('swordsman'); await T.at(-18, 722); T.a.arena.foes.forEach((f) => { if (f.position.distanceTo(T.p.position) < 60) f.bury(99); }); const s = T.p.model.stow, before = s.drawn; T.held.add('attack'); await T.run(0.5); T.held.clear(); const out = s.drawn, t = await T.run(12, () => !s.drawn); return { before, out, sheathed: !s.drawn, seconds: +t.toFixed(1) }; });
  check('the sword is drawn to fight and sheathed afterwards', !blade.before && blade.out && blade.sheathed, blade);
  const dodge = await act(async () => { await T.character('maiden'); T.p.invulnerable = 0; T.a.dodge(); await T.run(0.05); const hp = T.soul.hp; T.a.arena.hurtPlayer(50, T.p.position); return { same: T.soul.hp === hp, power: T.a.arena.boon?.power }; });
  check('a perfect dodge empowers the archer', dodge.same && dodge.power > 1, dodge);
}

if (!only || only === 'life') {
  await act(() => { for (const [k, n] of Object.entries({ kayu: 200, batu: 200, giok: 9, bpadi: 2, bunga: 14, cincin: 1, padi: 5 })) T.soul.add(k, n); T.soul.state.stones = 90; });
  const chop = await act(async () => { const [x, , z] = T.w.data.meta.landmarks.herbTerrace, wood = T.soul.state.bag.kayu; await T.at(x, z); let it = null; for (const t of T.w.forest.trees.items) if (!t.hidden && t.type < 13 && Math.hypot(t.x - x, t.z - z) < 90 && T.w.data.normal(t.x, t.z, 4)[1] > 0.93) { it = t; break; } await T.at(it.x + 1.4, it.z); T.held.add('use'); const seconds = await T.run(9, () => it.hidden); T.held.clear(); await T.run(2.5); return { fell: it.hidden, seconds, wood: T.soul.state.bag.kayu - wood }; });
  check('holding E fells a tree for wood', chop.fell && chop.wood > 0, chop);
  const farm = await act(async () => { const q = T.a.life.plots[0], n = T.soul.state.bag.padi; await T.at(q.at.x + 0.4, q.at.z); const said = []; said.push(T.prompt()); await T.use(0.9); said.push(T.prompt()); await T.use(0.9); T.soul.state.farm[q.key].t -= 1e7; await T.run(1.2); said.push(T.prompt()); await T.use(0.9); return { said, rice: T.soul.state.bag.padi - n }; });
  check('a field is sown, watered and harvested', farm.rice > 0 && farm.said[0].includes('Tanam') && farm.said[1].includes('Siram') && farm.said[2].includes('Panen'), farm);
  const fish = await act(async () => { const d = T.w.data, [ix, , iz] = d.meta.landmarks.islet; let at = null; for (let i = 0; i < 500 && !at; i++) { const x = ix + Math.sin(i * 0.7) * i * 0.4, z = iz + Math.cos(i * 0.7) * i * 0.4; if (d.waterLevel(x, z) > d.coarseHeight(x, z)) continue; for (let k = 0; k < 8 && !at; k++) { const X = x + Math.sin(k * 0.785) * 5, Z = z + Math.cos(k * 0.785) * 5, l = d.waterLevel(X, Z); if (l - d.coarseHeight(X, Z) > 1.4 && l > d.coarseHeight(x, z) - 3) at = [x, z, X, Z]; } } await T.at(at[0], at[1]); T.face({ x: at[2], z: at[3] }); await T.run(0.5); const n = Object.values(T.soul.state.bag).reduce((a, b) => a + b, 0); await T.use(); const c = T.a.life.cast; await T.run(9, () => c.t > c.bite + 0.3); await T.use(); return { caught: Object.values(T.soul.state.bag).reduce((a, b) => a + b, 0) - n }; });
  check('fishing lands a catch', fish.caught === 1, fish);
  const home = await act(async () => { const c = T.a.realm.open(T.p.position.clone().set(80, 0, 400), 4, 30, 10); await T.at(c.x, c.z); T.a.panel.show('bangun'); [...document.querySelectorAll('#panel .card')].find((x) => x.textContent.startsWith('Rumah')).querySelector('button').click(); T.w.rig.yaw = 0; await T.run(8, () => { if (T.a.life.placing.ok) return true; T.w.rig.yaw += 0.03; }); T.g.input.press('attack'); await T.run(0.4); T.g.input.lift('attack'); return { built: T.soul.state.built.map((b) => b.k), home: !!T.a.life.home, wood: T.soul.state.bag.kayu }; });
  check('a house can be built', home.built.join() === 'rumah' && home.home, home);
  const wed = await act(async () => { await T.camp('hehuan'); const e = T.a.elders.find((x) => x.id === 'exorcist'); await T.beside(e.position, 2); for (let i = 0; i < 14 && (T.soul.state.favour.exorcist ?? 0) < 100; i++) { await T.use(); T.pick('Beri hadiah'); T.pick('Buket'); await T.run(0.1); } await T.use(); T.pick('Lamar'); await T.run(9); const h = T.a.life.home.at; await T.at(h.x + 10, h.z + 10); await T.a.realm.around(T.p.position); const w = T.a.elders.find((x) => x.id === 'exorcist'); return { wives: T.soul.state.wives, atHome: w ? Math.round(w.position.distanceTo(h)) : -1 }; });
  check('gifts lead to marriage and a shared home', wed.wives.join() === 'exorcist' && wed.atHome > 0 && wed.atHome < 20, wed);
  const pet = await act(async () => { await T.camp('boarHill'); const random = Math.random; Math.random = () => 0.1; const f = T.foe('boar'); f.hp = f.type.hp * 0.2; await T.at(f.position.x + 1.5, f.position.z); T.p.invulnerable = 1e6; await T.run(0.1); const said = T.prompt(); T.a.press('KeyT'); Math.random = random; for (let i = 0; i < 20 && !T.a.life.pet; i++) { await T.wait(50); await T.run(0.1); } await T.run(2); return { said, pet: T.a.life.pet?.kind, near: T.a.life.pet && Math.round(T.a.life.pet.at.distanceTo(T.p.position)) }; });
  check('a weakened beast can be tamed and follows', pet.pet === 'boar' && pet.near < 12, pet);
  const craft = await act(async () => { T.a.panel.show('rakit'); const b = [...document.querySelectorAll('#panel .card')].find((x) => x.textContent.includes('Jimat giok')).querySelector('button'); b.click(); T.a.panel.show('tas'); [...document.querySelectorAll('#panel .card')].find((x) => x.textContent.includes('Jimat giok')).querySelector('button').click(); T.a.panel.close(); return { gear: T.soul.state.gear, input: T.g.input.enabled }; });
  check('crafted gear can be worn', !!craft.gear.jimat && craft.input, craft);
  const kept = await act(() => { T.a.save(); const s = JSON.parse(localStorage.getItem('jade.save')); return { built: s.built.length, wives: s.wives, pet: s.pet }; }); check('daily life is saved', kept.built === 1 && kept.wives.length === 1 && kept.pet === 'boar', kept);
}

if (!only || only === 'lands') {
  const seen = await act(async () => {
    const all = {}; for (const k of ['spiritSpring', 'farPavilion', 'tigerRidge', 'demonCamp', 'dwarfCave', 'ogreCamp', 'dinoValley', 'savanna', 'bearWood', 'mooseMeadow', 'boarHill', 'wolfPeak', 'thornGrove', 'nagaMarsh', 'islet', 'lavaHeart', 'worldTree', 'celestial', 'lizardGorge', 'titanShore', 'stormPeak', 'kongWood']) { await T.camp(k); T.p.invulnerable = 1e6; await T.run(1.2); for (const f of T.a.arena.foes) { const d = T.w.data, o = f.position, water = d.waterLevel(o.x, o.z) - d.coarseHeight(o.x, o.z), e = all[f.type.kind] ??= { n: 0, bad: 0 }; e.n++; const floor = T.a.d.lands.floor(o.x, o.z, o.y + 1); if (f.type.swim === 'fish' ? water < 1 : Math.abs(o.y - floor) > 4 && !f.type.swim) e.bad++; if (['iblis', 'krovath', 'wyrm'].includes(f.type.kind) && k === 'lavaHeart' && T.a.d.lands.molten(o.x, o.z, o.y)) e.bad++; if (['dwarf', 'durnhelm'].includes(f.type.kind) && d.caveDepth(o.x, o.z) < 0) e.bad++; } } return all;
  });
  check('every creature lives in its habitat', Object.keys(seen).length >= 28 && Object.values(seen).every((e) => e.bad === 0), seen);
  const gate = await act(async () => { const g = T.a.d.lands.portals[0]; await T.at(g.at.x, g.at.z, g.at.y + 0.5); await T.use(); for (let i = 0; i < 60 && T.a.voyage; i++) { await T.wait(80); await T.run(0.05); } return { hell: +T.w.data.hell(T.p.position.x, T.p.position.z).toFixed(2), frozen: T.p.frozen }; });
  check('the red gate leads to the demon realm', gate.hell > 0.2 && !gate.frozen, gate);
  const burn = await act(async () => { const [x, z, , y] = T.w.data.meta.lava; let at = null; for (let i = 0; i < 400 && !at; i++) { const a = i * 2.4, r = Math.sqrt(i) * 11, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (r < T.w.data.meta.lava[2] - 10 && T.w.data.coarseHeight(X, Z) < y - 1.5) at = [X, Z]; } T.soul.revive(); T.p.invulnerable = 0; await T.at(at[0], at[1], y + 2); await T.run(2); return { hp: T.soul.hp, max: T.soul.maxHp }; }); check('lava burns', burn.hp < burn.max, burn);
}

const BOSSES = { wyrm: ['wyrmPit', 5], krovath: ['krovathPit', 8], nyxarion: ['celestial', 11], durnhelm: ['dwarfCave', 7], thragmor: ['ogreCamp', 9], morvessa: ['thornGrove', 10], naga: ['nagaMarsh', 7], tylosaurus: ['islet', 8], kong: ['kongWood', 11], ghidorah: ['stormPeak', 12], godzilla: ['titanShore', 12] };
for (const kind of Object.keys(BOSSES).filter((k) => !only || only === 'boss' || only === `boss:${k}`)) {
  const b = await act(async ([kind, place, level]) => {
    await T.camp(place); const f = T.foe(kind), used = new Set(); const lake = f.type.swim === 'fish', hero = lake ? 'swordsman' : 'maiden'; if (T.g.character !== hero) await T.character(hero); T.soul.state.level = level; T.soul.revive(); await T.at(f.position.x + 10, f.position.z + 6, lake ? T.w.data.waterLevel(f.position.x, f.position.z) + 3 : undefined); if (lake) T.p.mount(); let took = 0, last = T.soul.hp, bad = 0, enraged = false;
    const step = (hit) => () => { T.face(f.position); if (T.soul.hp < last) took += last - T.soul.hp; if (T.soul.hp < T.soul.maxHp * 0.5) T.soul.revive(); last = T.soul.hp; if (f.move) used.add(f.move.name); enraged ||= f.phase === 2; if (![f.position.x, f.position.y, f.position.z].every(Number.isFinite) || Math.abs(f.position.y - T.a.d.lands.floor(f.position.x, f.position.z, f.position.y + 1)) > 8) bad++; return hit && !f.alive; };
    await T.run(11, step(false)); f.hp = Math.min(f.hp, f.type.hp * 0.42); T.held.add('attack'); let c = 0; const t = await T.run(90, () => { const r = step(true)(); if (c++ % 90 === 0) T.a.press(['KeyQ', 'KeyR', 'KeyF', 'KeyG'][(c / 90 | 0) % 4]); return r; }); T.held.clear(); const shown = document.getElementById('boss').classList.contains('show'); await T.run(2); return { moves: [...used], took: Math.round(took), enraged, dead: !f.alive, seconds: Math.round(t), bad, shown };
  }, [kind, ...BOSSES[kind]]);
  check(`${kind}: fights, enrages and falls`, b.moves.length >= 2 && b.took > 0 && b.enraged && b.dead && b.bad === 0, b);
}
check('no runtime errors', errors.length === 0, errors.slice(0, 4));
await browser.close(); console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
