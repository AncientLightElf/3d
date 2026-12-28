import { describe, expect, it } from 'vitest';
import { clamp, damp, dampAngle, fbm2, rng, smoothstep, wrapAngle } from '../src/core/math';
import { AdaptiveResolution, QUALITY } from '../src/core/Quality';

describe('math', () => {
  it('clamps and eases', () => {
    expect(clamp(3)).toBe(1);
    expect(clamp(-3)).toBe(0);
    expect(smoothstep(2, 4, 3)).toBeCloseTo(0.5);
  });
  it('damps independently of the frame rate', () => {
    let a = 0; for (let i = 0; i < 120; i++) a = damp(a, 10, 3, 1 / 120);
    let b = 0; for (let i = 0; i < 30; i++) b = damp(b, 10, 3, 1 / 30);
    expect(a).toBeCloseTo(b, 6);
  });
  it('turns the short way round', () => {
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(dampAngle(3, -3, 5, 0.1)).toBeGreaterThan(3);
  });
  it('is deterministic and bounded', () => {
    const a = rng(7), b = rng(7);
    for (let i = 0; i < 50; i++) { const v = a(); expect(v).toBe(b()); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    for (let i = 0; i < 200; i++) { const v = fbm2(i * 0.37, -i * 0.21); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});

describe('quality', () => {
  it('gets more detailed with every preset', () => {
    const q = [QUALITY.low, QUALITY.medium, QUALITY.high, QUALITY.ultra];
    for (let i = 1; i < q.length; i++) { expect(q[i].grassRadius).toBeGreaterThan(q[i - 1].grassRadius); expect(q[i].shadowDistance).toBeGreaterThan(q[i - 1].shadowDistance); }
  });
  it('lowers the render scale when slow, recovers when fast, and ignores hitches', () => {
    const a = new AdaptiveResolution(16.7);
    expect(a.update(900)).toBe(false);
    for (let i = 0; i < 400; i++) a.update(40);
    expect(a.scale).toBeCloseTo(0.55);
    for (let i = 0; i < 2000; i++) a.update(12);
    expect(a.scale).toBe(1);
  });
});
