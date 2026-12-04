/** @module-tag engine */
import { describe, it, expect } from 'vitest';
import { pixiAttr, parsePixiModel, parseCost, frameKeyOf, typeLineOf, faceSignature } from '../model';
import { makeSpring, stepSpring, springSettled, nearestAngle, snapSpring } from '../spring';

describe('@engine Pixi board model', () => {
  it('round-trips a model through the data-pixi attribute', () => {
    const m = { k: 'abc', kind: 'card' as const, n: 'Grizzly Bears', pt: '2/2', hl: ['selected' as const] };
    const attr = pixiAttr(m)['data-pixi'];
    expect(parsePixiModel(attr)).toEqual(m);
  });

  it('rejects garbage and models without a key or kind', () => {
    expect(parsePixiModel(null)).toBeNull();
    expect(parsePixiModel('not json')).toBeNull();
    expect(parsePixiModel('{"kind":"card"}')).toBeNull();
    expect(parsePixiModel('{"k":"x"}')).toBeNull();
  });

  it('parses costs the same way the Cost component does, plus X', () => {
    expect(parseCost('1G')).toEqual([{ kind: 'num', n: '1' }, { kind: 'sym', sym: 'G' }]);
    expect(parseCost('{10}{U}{U}')).toEqual([{ kind: 'num', n: '10' }, { kind: 'sym', sym: 'U' }, { kind: 'sym', sym: 'U' }]);
    expect(parseCost('XR')).toEqual([{ kind: 'num', n: 'X' }, { kind: 'sym', sym: 'R' }]);
    expect(parseCost('')).toEqual([]);
    expect(parseCost(undefined)).toEqual([]);
  });

  it('picks frame keys like frameOf()', () => {
    expect(frameKeyOf({ type: 'Artifact', color: 'U' })).toBe('A');
    expect(frameKeyOf({ type: 'Artifact Creature' })).toBe('A');
    expect(frameKeyOf({ type: 'Creature', color: 'G' })).toBe('G');
    expect(frameKeyOf({ type: 'Land' })).toBe('A');
  });

  it('builds an ASCII-only type line', () => {
    expect(typeLineOf({ type: 'Creature', subtype: 'Bear' })).toBe('Creature -- Bear');
    expect(typeLineOf({ type: 'Instant' })).toBe('Instant');
  });

  it('face signature changes with content and size but not with motion-only fields', () => {
    const base = { k: 'a', kind: 'card' as const, n: 'X', pt: '1/1' };
    const s1 = faceSignature(base, 96, 134, null);
    expect(faceSignature({ ...base, tap: true, rot: 4, s: 1.08 }, 96, 134, null)).toBe(s1);
    expect(faceSignature({ ...base, pt: '2/2' }, 96, 134, null)).not.toBe(s1);
    expect(faceSignature(base, 64, 90, null)).not.toBe(s1);
    expect(faceSignature(base, 96, 134, 'http://art')).not.toBe(s1);
  });
});

describe('@engine Pixi board spring', () => {
  it('converges on its target and settles exactly', () => {
    const s = makeSpring(0);
    s.t = 100;
    for (let i = 0; i < 120; i++) stepSpring(s, 1 / 60);
    expect(s.v).toBe(100);
    expect(springSettled(s)).toBe(true);
  });

  it('is deterministic for the same frame sequence', () => {
    const run = () => {
      const s = makeSpring(10);
      s.t = -40;
      const out: number[] = [];
      for (let i = 0; i < 20; i++) { stepSpring(s, i % 3 === 0 ? 1 / 30 : 1 / 60); out.push(s.v); }
      return out;
    };
    expect(run()).toEqual(run());
  });

  it('stays stable on a long frame', () => {
    const s = makeSpring(0);
    s.t = 500;
    stepSpring(s, 0.5);
    expect(Number.isFinite(s.v)).toBe(true);
    expect(Math.abs(s.v)).toBeLessThan(1000);
  });

  it('snap sets value and target and kills velocity', () => {
    const s = makeSpring(0);
    s.vel = 50;
    snapSpring(s, 7);
    expect(s).toEqual({ v: 7, t: 7, vel: 0 });
  });

  it('turns the short way round', () => {
    const cur = Math.PI * 0.9;
    const t = nearestAngle(cur, -Math.PI * 0.9);
    expect(Math.abs(t - cur)).toBeLessThan(Math.PI);
  });
});
