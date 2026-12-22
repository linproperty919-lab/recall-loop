import { describe, expect, it } from 'vitest';
import { addDays, dueCards, mastery, newCard, review, startOfDay, streak } from './srs';

const now = new Date(2026, 11, 20, 16, 25).getTime();

describe('spaced review', () => {
  it('new cards are due tomorrow at midnight', () => {
    const c = newCard('v:0', 'v', true, now);
    expect(c.box).toBe(0);
    expect(c.due).toBe(addDays(now, 1));
    expect(new Date(c.due).getHours()).toBe(0);
  });
  it('right answers climb 1 -> 3 -> 7 -> 16 -> 35 -> 90 days', () => {
    let c = newCard('v:0', 'v', true, now);
    const gaps: number[] = [];
    let t = now;
    for (let i = 0; i < 6; i++) {
      t = c.due;
      c = review(c, true, t);
      gaps.push(Math.round((c.due - startOfDay(t)) / 86_400_000));
    }
    expect(gaps).toEqual([3, 7, 16, 35, 90, 90]);
  });
  it('a miss sends the card back to tomorrow', () => {
    let c = newCard('v:0', 'v', true, now);
    c = review(review(c, true, now), true, now);
    c = review(c, false, now);
    expect(c.box).toBe(0);
    expect(c.due).toBe(addDays(now, 1));
    expect(c.lapses).toBe(1);
  });
  it('lists due cards and measures mastery', () => {
    const a = newCard('a', 'v', true, now);
    const b = { ...newCard('b', 'v', true, now), box: 4 };
    expect(dueCards([a, b], now)).toEqual([]);
    expect(dueCards([a, b], addDays(now, 1)).map((c) => c.id)).toEqual(['a', 'b']);
    expect(mastery([a, b])).toBe(0.5);
  });
  it('counts a streak ending today or yesterday', () => {
    const d = (n: number) => addDays(now, -n) + 3600_000;
    expect(streak([d(0), d(1), d(2), d(4)], now)).toBe(3);
    expect(streak([d(1), d(2)], now)).toBe(2);
    expect(streak([d(3)], now)).toBe(0);
  });
});

describe('grades', () => {
  it('maps answers and confidence to grades', async () => {
    const { gradeFrom } = await import('./srs');
    expect(gradeFrom('correct', true)).toBe('up');
    expect(gradeFrom('correct', undefined)).toBe('up');
    expect(gradeFrom('correct', false)).toBe('hold');
    expect(gradeFrom('partly', true)).toBe('hold');
    expect(gradeFrom('incorrect', true)).toBe('reset');
  });
  it('hold keeps the box and halves the gap', () => {
    let c = { ...newCard('a', 'v', true, now), box: 3 };
    c = review(c, 'hold', now);
    expect(c.box).toBe(3);
    expect(Math.round((c.due - startOfDay(now)) / 86_400_000)).toBe(8);
  });
  it('remembers recent questions and confident misses', () => {
    let c = newCard('a', 'v', true, now);
    c = review(c, 'reset', now, { asked: 'Q1', confidentMiss: true });
    c = review(c, 'up', now, { asked: 'Q2' });
    expect(c.asked).toEqual(['Q1', 'Q2']);
    expect(c.confidentMisses).toBe(1);
  });
  it('interleaves videos', async () => {
    const { interleave } = await import('./srs');
    const items = ['a', 'a', 'a', 'b', 'b', 'c'].map((videoId, i) => ({ videoId, i }));
    const order = interleave(items).map((x) => x.videoId);
    expect(order).toHaveLength(6);
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1]);
  });
});
