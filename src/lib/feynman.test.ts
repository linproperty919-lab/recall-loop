import { describe, expect, it } from 'vitest';
import type { Model } from './ai';
import { checkExplanation, feynmanScore, normalizeFeynman } from './feynman';
import type { Idea } from './review';

const idea = (i: number): Idea => ({ id: `v:${i}`, videoId: 'v', title: 'T', statement: `Idea ${i}`, quote: 'q', original: {} as Idea['original'] });

describe('Feynman mode', () => {
  it('normalizes the model reply', () => {
    const r = normalizeFeynman({ covered: [1, 3, 3, 9], partly: [3, 2], mistakes: ['x', '', 4], jargon: [], followUp: ' Why? ', praise: 'Nice.' }, 4);
    expect(r.covered).toEqual([0, 2]);
    expect(r.partly).toEqual([1]);
    expect(r.missed).toEqual([3]);
    expect(r.mistakes).toEqual(['x']);
    expect(r.followUp).toBe('Why?');
    expect(feynmanScore(r, 4)).toBe(63);
  });
  it('does not call the model for a too-short explanation', async () => {
    let called = false;
    const m = { contextWindow: 1, measure: async () => 1, ask: async () => { called = true; return '{}'; }, destroy() {} } satisfies Model;
    const r = await checkExplanation(m, { title: 'T', ideas: [idea(0), idea(1)], explanation: 'it is about stuff' });
    expect(called).toBe(false);
    expect(r.missed).toEqual([0, 1]);
  });
});
