/// <reference types="node" />
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Assets } from '../src/core/Assets';
import { QUESTS } from '../src/progress/Quests';
import { WorldData } from '../src/world/WorldData';

const file = (p: string) => readFile(new URL(`../public/${p}`, import.meta.url));
const assets = {
  track: <T>(p: Promise<T>) => p,
  json: async (p: string) => JSON.parse(String(await file(p))),
  buffer: async (p: string) => { const b = await file(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
  pixels: async (p: string) => { const { data, info } = await sharp(await file(p)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; },
} as unknown as Assets;

describe('Jade Spirit Valley terrain', () => {
  it('has every place the story sends the player to', () => {
    const npcs = ['', 'paladin', 'shirayume'];
    for (const q of QUESTS) if (!npcs.includes(q.place)) expect(world.meta.landmarks[q.place], q.place).toBeDefined();
    for (const k of ['mine', 'demonCamp']) { const [x, , z] = world.meta.landmarks[k]; expect(world.coarseHeight(x, z)).toBeGreaterThan(world.waterLevel(x, z)); }
  });
  let world: WorldData;
  beforeAll(async () => { world = await WorldData.load(assets); }, 30000);

  it('spawns on dry, level ground', async () => {
    const [x, , z] = world.meta.landmarks.spawn;
    await world.loadAround(x, z, 64);
    expect(world.height(x, z)).toBeGreaterThan(world.waterLevel(x, z));
    expect(world.normal(x, z)[1]).toBeGreaterThan(0.9);
  });
  it('has no cracks between streamed tiles', async () => {
    const e = world.meta.tileSize - world.half + world.meta.tileSize * 4;
    await world.loadAround(e, e, 64);
    for (let k = -50; k <= 50; k += 5) expect(Math.abs(world.height(e - 1e-3, e + k) - world.height(e + 1e-3, e + k))).toBeLessThan(0.05);
  });
  it('lets the river run downhill', () => {
    const levels = world.meta.river.map((p) => p[2]);
    const drop = levels[0] - levels[levels.length - 1];
    for (let i = 1; i < levels.length; i++) expect((levels[i - 1] - levels[i]) * Math.sign(drop)).toBeGreaterThanOrEqual(-0.01);
  });
  it('keeps bridges above the water', () => {
    for (const [x0, z0, x1, z1, y] of world.meta.bridges) expect(y).toBeGreaterThan(world.waterLevel((x0 + x1) / 2, (z0 + z1) / 2));
  });
});
