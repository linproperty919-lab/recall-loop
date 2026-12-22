import { describe, expect, it } from 'vitest';
import { planSession, recapLine, weekRecap, type DueItem } from '../src/lib/plan';
import type { Question } from '../src/lib/quiz';
import { addDays, newCard, startOfDay, type Card } from '../src/lib/srs';

const q = (id: string, idea = `idea ${id}`): Question => ({ id, question: `Q ${id}?`, options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', quote: 'q', idea, part: 0 });
const video = (videoId: string, topics: string[], ids: string[]) => ({ videoId, title: `T ${videoId}`, topics, questions: ids.map((i) => q(i)) });
const card = (id: string, videoId: string, box = 0, reps = 0): Card => ({ ...newCard(id, videoId, true, 0), box, reps, due: 0 });

describe('planSession', () => {
  const a = video('A', ['Science'], ['a1', 'a2', 'a3']);
  const b = video('B', ['Science'], ['b1']);
  const c = video('C', ['Cooking'], ['c1']);
  const due: DueItem[] = [
    { card: card('a1', 'A'), question: a.questions[0]!, video: a },
    { card: card('a2', 'A'), question: a.questions[1]!, video: a },
    { card: card('a3', 'A', 4, 2), question: a.questions[2]!, video: a },
    { card: card('b1', 'B'), question: b.questions[0]!, video: b },
  ];
  it('caps the session and keeps the rest for "keep going"', () => {
    const p = planSession(due, [a, b, c], 3);
    expect(p.now).toHaveLength(3);
    expect(p.later).toHaveLength(1);
  });
  it('interleaves videos', () => {
    const p = planSession(due, [a, b, c], 10);
    expect(p.now.map((e) => e.idea.videoId).slice(0, 2)).toEqual(['A', 'B']);
  });
  it('pairs advanced ideas with another video on the same topic only', () => {
    const p = planSession(due, [a, b, c], 10);
    const adv = p.now.find((e) => e.card.id === 'a3')!;
    expect(adv.other?.videoId).toBe('B');
    expect(p.now.find((e) => e.card.id === 'a1')!.other).toBeUndefined();
  });
  it('uses the stored idea statement', () => {
    expect(planSession(due, [a, b], 10).now[0]!.idea.statement).toBe('idea a1');
  });
});

describe('weekRecap', () => {
  const now = new Date(2026, 11, 22, 15).getTime();
  const day = (n: number) => addDays(startOfDay(now), n) + 3600_000;
  const sessions = [
    { at: day(0), kind: 'review', total: 8, correct: 6, up: 5 },
    { at: day(-2), kind: 'feynman', total: 4, correct: 3 },
    { at: day(-6), kind: 'review', total: 4, correct: 4, up: 4 },
    { at: day(-8), kind: 'review', total: 10, correct: 7, up: 6 },
  ];
  it('splits this week and last week', () => {
    const r = weekRecap(sessions, [card('x', 'A', 3)], now);
    expect(r.thisWeek).toEqual({ reviews: 12, correct: 10, up: 9, days: 3, feynman: 1 });
    expect(r.lastWeek.reviews).toBe(10);
    expect(r.mastered).toBe(1);
    expect(recapLine(r)).toBe('This week: 12 reviews on 3 days, 9 ideas moved up, 1 explained back. Ahead of last week (10).');
  });
  it('nudges an empty week', () => {
    expect(recapLine(weekRecap([], [], now))).toBe('Your week starts with one review.');
  });
});
