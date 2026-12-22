/**
 * Session planning and progress summaries (pure, tested).
 *  - planSession: interleave due ideas across videos, cap the session ("a small bowl"),
 *    and pair advanced ideas with one from another video on the same topic (connect).
 *  - weekRecap: this week vs last week, so you compete with yesterday's you.
 */
import type { Question } from './quiz';
import { ideasOf, type Idea } from './review';
import { MASTERED_BOX, addDays, interleave, startOfDay, type Card } from './srs';

export interface DueItem {
  card: Card;
  question: Question;
  video: { videoId: string; title: string; topics: string[]; questions: Question[] };
}

export interface PlannedEntry {
  idea: Idea;
  card: Card;
  other?: Idea;
}

export function planSession(
  due: DueItem[],
  library: Array<{ videoId: string; title: string; topics: string[]; questions: Question[] }>,
  size: number,
): { now: PlannedEntry[]; later: PlannedEntry[] } {
  const ideaById = new Map<string, Idea>();
  for (const v of library) for (const idea of ideasOf(v)) ideaById.set(idea.id, idea);
  const entries = interleave(
    due.map((d) => ({ videoId: d.video.videoId, card: d.card, topics: d.video.topics, idea: ideaById.get(d.card.id) ?? ideasOf(d.video).find((i) => i.id === d.card.id)! })),
  ).map(({ card, idea, topics }) => {
    let other: Idea | undefined;
    if (card.box >= 4) {
      const pool = library.filter((v) => v.videoId !== card.videoId && v.topics.some((t) => topics.includes(t))).flatMap(ideasOf);
      if (pool.length) other = pool[card.reps % pool.length];
    }
    return { idea, card, other };
  });
  const n = Math.max(1, size);
  return { now: entries.slice(0, n), later: entries.slice(n) };
}

export interface Recap {
  thisWeek: { reviews: number; correct: number; up: number; days: number; feynman: number };
  lastWeek: { reviews: number; correct: number; up: number; days: number; feynman: number };
  mastered: number;
}

/** Last 7 days (including today) vs the 7 before. */
export function weekRecap(sessions: Array<{ at: number; kind: string; total: number; correct: number; up?: number }>, cards: Card[], now = Date.now()): Recap {
  const today = startOfDay(now);
  const start = addDays(today, -6);
  const prev = addDays(start, -7);
  const sum = (from: number, to: number) => {
    const s = sessions.filter((x) => x.at >= from && x.at < to);
    return {
      reviews: s.filter((x) => x.kind !== 'feynman').reduce((a, x) => a + x.total, 0),
      correct: s.filter((x) => x.kind !== 'feynman').reduce((a, x) => a + x.correct, 0),
      up: s.reduce((a, x) => a + (x.up ?? 0), 0),
      days: new Set(s.map((x) => startOfDay(x.at))).size,
      feynman: s.filter((x) => x.kind === 'feynman').length,
    };
  };
  return { thisWeek: sum(start, addDays(today, 1)), lastWeek: sum(prev, start), mastered: cards.filter((c) => c.box >= MASTERED_BOX).length };
}

/** One friendly line comparing this week with last week. */
export function recapLine(r: Recap): string {
  const t = r.thisWeek;
  const l = r.lastWeek;
  if (!t.reviews && !t.feynman) return l.reviews ? `Last week you did ${l.reviews} reviews. One short session gets this week going.` : 'Your week starts with one review.';
  const parts = [`${t.reviews} review${t.reviews === 1 ? '' : 's'} on ${t.days} day${t.days === 1 ? '' : 's'}`];
  if (t.up) parts.push(`${t.up} idea${t.up === 1 ? '' : 's'} moved up`);
  if (t.feynman) parts.push(`${t.feynman} explained back`);
  let vs = '';
  if (l.reviews) vs = t.reviews > l.reviews ? ` Ahead of last week (${l.reviews}).` : t.reviews === l.reviews ? ' Same as last week.' : ` Last week: ${l.reviews}.`;
  return `This week: ${parts.join(', ')}.${vs}`;
}
