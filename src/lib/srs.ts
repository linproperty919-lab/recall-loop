/**
 * Spaced review (a Leitner-style schedule).
 * Each question is a card in a box 0..5. Right answer: move up a box. Wrong: back to box 0.
 * The box sets how many days until it comes back: 1, 3, 7, 16, 35, 90.
 * Due dates snap to local midnight so a card is "due today", not "due at 4:25 PM".
 */

export const INTERVAL_DAYS = [1, 3, 7, 16, 35, 90] as const;
export const MAX_BOX = INTERVAL_DAYS.length - 1;
/** A card in this box or above counts as "mastered" for progress. */
export const MASTERED_BOX = 3;

export interface Card {
  /** Same as the question id: `${videoId}:${n}`. */
  id: string;
  videoId: string;
  box: number;
  /** Epoch ms of local midnight on the day it is due. */
  due: number;
  reps: number;
  lapses: number;
  lastReviewed?: number;
  lastCorrect?: boolean;
  /** Last few questions asked about this idea, so fresh questions don't repeat. */
  asked?: string[];
  /** Times the learner was sure and still wrong (the strongest "review this" signal). */
  confidentMisses?: number;
}

/**
 * How an answer moves a card:
 *  up    = right and sure: next box
 *  hold  = right but unsure, or partly right: same box, back in half the usual gap
 *  reset = wrong: box 0, back tomorrow
 */
export type Grade = 'up' | 'hold' | 'reset';

export function gradeFrom(result: 'correct' | 'partly' | 'incorrect', sure: boolean | undefined): Grade {
  if (result === 'incorrect') return 'reset';
  if (result === 'partly' || sure === false) return 'hold';
  return 'up';
}

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function addDays(ms: number, days: number): number {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** New card after the first quiz right after watching. Everything starts at box 0, due tomorrow. */
export function newCard(id: string, videoId: string, correct: boolean, now = Date.now()): Card {
  return { id, videoId, box: 0, due: addDays(now, INTERVAL_DAYS[0]), reps: 1, lapses: correct ? 0 : 1, lastReviewed: now, lastCorrect: correct };
}

/** Apply one review answer (`true`/`false` = up/reset, for the first quiz and old callers). */
export function review(card: Card, grade: Grade | boolean, now = Date.now(), extra: { asked?: string; confidentMiss?: boolean } = {}): Card {
  const g: Grade = grade === true ? 'up' : grade === false ? 'reset' : grade;
  const box = g === 'up' ? Math.min(card.box + 1, MAX_BOX) : g === 'reset' ? 0 : card.box;
  const days = g === 'hold' ? Math.max(1, Math.ceil(INTERVAL_DAYS[box]! / 2)) : INTERVAL_DAYS[box]!;
  const asked = extra.asked ? [...(card.asked ?? []), extra.asked].slice(-6) : card.asked;
  return {
    ...card,
    box,
    due: addDays(now, days),
    reps: card.reps + 1,
    lapses: card.lapses + (g === 'reset' ? 1 : 0),
    lastReviewed: now,
    lastCorrect: g !== 'reset',
    asked,
    confidentMisses: (card.confidentMisses ?? 0) + (extra.confidentMiss ? 1 : 0),
  };
}

/** Interleave: order due cards so the same video rarely appears twice in a row. */
export function interleave<T extends { videoId: string }>(items: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const it of items) groups.set(it.videoId, [...(groups.get(it.videoId) ?? []), it]);
  const out: T[] = [];
  let last = '';
  while (out.length < items.length) {
    const pick = [...groups.entries()].filter(([, g]) => g.length).sort((a, b) => (a[0] === last ? 1 : 0) - (b[0] === last ? 1 : 0) || b[1].length - a[1].length)[0]!;
    out.push(pick[1].shift()!);
    last = pick[0];
  }
  return out;
}

export function isDue(card: Card, now = Date.now()): boolean {
  return card.due <= now;
}

export function dueCards(cards: Card[], now = Date.now()): Card[] {
  return cards.filter((c) => isDue(c, now)).sort((a, b) => a.due - b.due || a.box - b.box);
}

/** Share of a video's cards in the mastered boxes, 0..1. */
export function mastery(cards: Card[]): number {
  if (!cards.length) return 0;
  return cards.filter((c) => c.box >= MASTERED_BOX).length / cards.length;
}

/** Days in a row (ending today or yesterday) with at least one review. */
export function streak(reviewDays: number[], now = Date.now()): number {
  const days = new Set(reviewDays.map(startOfDay));
  let day = startOfDay(now);
  if (!days.has(day)) day = addDays(day, -1);
  let n = 0;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function nextDue(cards: Card[]): number | undefined {
  return cards.length ? Math.min(...cards.map((c) => c.due)) : undefined;
}
