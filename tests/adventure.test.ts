/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAudio } from '../src/audio/Audio';
import { LINES } from '../src/audio/lines';
import { FOES } from '../src/combat/moves';
import { PEOPLE } from '../src/npc/Cast';
import { CHARACTERS } from '../src/player/CharacterModel';
import { Cultivation, MAX_LEVEL, NEW_SAVE, parseSave, stonesFor } from '../src/progress/Cultivation';
import { CROPS, DROPS, FISH, isItem, PIECES, RECIPES, roll } from '../src/progress/Items';
import { advance, QUESTS } from '../src/progress/Quests';

const at = (p: string) => new URL(`../public/assets/${p}`, import.meta.url);

describe('cultivation', () => {
  it('needs both cultivation and stones to break through', () => {
    const s = new Cultivation({ ...NEW_SAVE }); s.gain(1e6);
    expect(s.full).toBe(true); expect(s.breakthrough()).toBe(false);
    s.state.stones = s.cost; const before = [s.maxHp, s.power];
    expect(s.breakthrough()).toBeTruthy(); expect(s.state).toMatchObject({ level: 1, xp: 0, stones: 0 });
    expect(s.maxHp).toBeGreaterThan(before[0]); expect(s.power).toBeGreaterThan(before[1]);
  });
  it('stops at the last level', () => { const s = new Cultivation({ ...NEW_SAVE, level: MAX_LEVEL, stones: 1e5 }); s.gain(1e9); expect(s.ready).toBe(false); });
  it('dies once and revives', () => { const s = new Cultivation({ ...NEW_SAVE }); expect(s.hurt(1e6)).toBe(true); expect(s.hurt(1)).toBe(false); s.revive(); expect(s.hp).toBe(s.maxHp); });
  it('survives broken saves', () => {
    for (const t of [null, '', '{', '[]', '5', 'null']) expect(parseSave(t)).toEqual(NEW_SAVE);
    expect(parseSave('{"level":999,"xp":"x","stones":-4,"sect":"__proto__","quest":2}')).toEqual({ ...NEW_SAVE, level: MAX_LEVEL, quest: 2 });
    expect(parseAudio('{"language":"xx","music":9}')).toEqual({ ...parseAudio(null), music: 1 });
  });
  it('can be finished with the stones the story hands out', () => { expect(QUESTS.reduce((n, q) => n + q.stones, 0)).toBeGreaterThan(stonesFor(0) + stonesFor(1) + stonesFor(2)); });
});

describe('items', () => {
  it('only names items that exist', () => {
    const ids = [...Object.values(DROPS).flatMap((d) => d.map(([id]) => id)), ...FISH.map(([id]) => id), ...CROPS.flatMap((c) => [c.seed, c.out]), ...RECIPES.flatMap((r) => [r.out, ...Object.keys(r.need)]), ...PIECES.flatMap((p) => Object.keys(p.cost))];
    for (const id of ids) expect(isItem(id), id).toBe(true);
  });
  it('gives every creature a drop with a fair chance', () => { for (const k of Object.keys(FOES) as (keyof typeof FOES)[]) { expect(DROPS[k].length, k).toBeGreaterThan(0); for (const [, p] of DROPS[k]) { expect(p).toBeGreaterThan(0); expect(p).toBeLessThanOrEqual(1); } } });
  it('drops at the advertised rate', () => { const [id, p] = DROPS.wyrm.find(([, c]) => c > 0.2 && c < 0.6)!; let n = 0; for (let i = 0; i < 6000; i++) if (roll('wyrm', 1).some(([k]) => k === id)) n++; expect(n / 6000).toBeGreaterThan(p - 0.05); expect(n / 6000).toBeLessThan(p + 0.05); });
});

describe('story', () => {
  it('advances only on the right event', () => {
    const s = { quest: 0, count: 0 }; expect(advance(s, 'mine')).toBeNull(); expect(s).toEqual({ quest: 0, count: 0 });
    for (const q of QUESTS) for (let i = 1; i <= q.need; i++) expect(advance(s, q.on)).toBe(i === q.need ? q : null);
    expect(s.quest).toBe(QUESTS.length); expect(advance(s, 'mine')).toBeNull();
  });
});

describe('shipped assets', () => {
  it('has a model for every character and foe', () => { for (const id of [...CHARACTERS.map((c) => c.id), ...Object.entries(FOES).map(([k, f]) => f.model ?? k), ...PEOPLE.map((p) => p.model ?? p.id), 'props']) expect(existsSync(at(`models/${id}.glb`)), id).toBe(true); });
  it('has both voices for every line and no Han characters in the subtitles', () => {
    for (const l of ['id', 'ja']) expect(readdirSync(at(`voice/${l}/`)).sort()).toEqual(Object.keys(LINES).map((k) => `${k}.mp3`).sort());
    expect(Object.values(LINES).join('')).not.toMatch(/\p{Script=Han}/u);
  });
  it('credits every attributed model', () => { const t = readFileSync(new URL('../public/THIRD_PARTY_LICENSES.txt', import.meta.url), 'utf8'); for (const n of ['FENWILLOW', 'KROVATH', 'DRAGON NEMESIS', 'NYXARION NEMESIS', 'THE SAVIOR', 'SHIRAYUME']) expect(t).toContain(n); });
});
