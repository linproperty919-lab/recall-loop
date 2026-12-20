/**
 * chrome.storage wrapper. Everything stays on this device (storage.local); settings in storage.sync.
 *  - videos: library entries with their questions
 *  - cards: spaced review state per question
 *  - sessions: one row per finished quiz/review (for streaks and progress)
 */
import type { Question } from './quiz';
import { MASTERED_BOX, dueCards, newCard, review, type Card } from './srs';

export interface VideoEntry {
  videoId: string;
  title: string;
  channel: string;
  lengthSeconds: number;
  summary: string;
  topics: string[];
  addedAt: number;
  questions: Question[];
}

export interface SessionLog {
  at: number;
  kind: 'first' | 'review';
  total: number;
  correct: number;
}

export interface Settings {
  notifications: boolean;
  /** Local hour (0-23) for the daily "reviews due" reminder. */
  notifyHour: number;
}

export const DEFAULT_SETTINGS: Settings = { notifications: true, notifyHour: 9 };

export interface Answer {
  questionId: string;
  correct: boolean;
}

type Videos = Record<string, VideoEntry>;
type Cards = Record<string, Card>;

async function getLocal<T>(key: string, fallback: T): Promise<T> {
  const got = await browser.storage.local.get(key);
  return (got[key] as T | undefined) ?? fallback;
}

export const getVideos = () => getLocal<Videos>('videos', {});
export const getCards = () => getLocal<Cards>('cards', {});
export const getSessions = () => getLocal<SessionLog[]>('sessions', []);

export async function getVideo(videoId: string): Promise<VideoEntry | undefined> {
  return (await getVideos())[videoId];
}

export async function allTopics(): Promise<string[]> {
  const counts = new Map<string, number>();
  for (const v of Object.values(await getVideos())) for (const t of v.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

/** Save a new video + the answers from its first quiz; creates its review cards. */
export async function saveFirstQuiz(entry: VideoEntry, answers: Answer[], now = Date.now()): Promise<void> {
  const [videos, cards, sessions] = await Promise.all([getVideos(), getCards(), getSessions()]);
  videos[entry.videoId] = entry;
  for (const q of entry.questions) {
    const a = answers.find((x) => x.questionId === q.id);
    cards[q.id] = newCard(q.id, entry.videoId, a?.correct ?? false, now);
  }
  sessions.push({ at: now, kind: 'first', total: answers.length, correct: answers.filter((a) => a.correct).length });
  await browser.storage.local.set({ videos, cards, sessions });
}

/** Apply review answers (first answer per card counts; relearning repeats don't move it twice). */
export async function saveReview(answers: Answer[], now = Date.now()): Promise<Card[]> {
  const [cards, sessions] = await Promise.all([getCards(), getSessions()]);
  const seen = new Set<string>();
  const updated: Card[] = [];
  for (const a of answers) {
    const c = cards[a.questionId];
    if (!c || seen.has(a.questionId)) continue;
    seen.add(a.questionId);
    cards[a.questionId] = review(c, a.correct, now);
    updated.push(cards[a.questionId]!);
  }
  sessions.push({ at: now, kind: 'review', total: updated.length, correct: updated.filter((c) => c.lastCorrect).length });
  await browser.storage.local.set({ cards, sessions });
  return updated;
}

export async function deleteVideo(videoId: string): Promise<void> {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  delete videos[videoId];
  for (const id of Object.keys(cards)) if (cards[id]!.videoId === videoId) delete cards[id];
  await browser.storage.local.set({ videos, cards });
}

/** Due questions across the library (oldest first), with the question text attached. */
export async function dueQuestions(now = Date.now(), videoId?: string): Promise<Array<{ card: Card; question: Question; video: VideoEntry }>> {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  const pool = videoId ? Object.values(cards).filter((c) => c.videoId === videoId) : dueCards(Object.values(cards), now);
  const out: Array<{ card: Card; question: Question; video: VideoEntry }> = [];
  for (const card of pool) {
    const video = videos[card.videoId];
    const question = video?.questions.find((q) => q.id === card.id);
    if (video && question) out.push({ card, question, video });
  }
  return out;
}

export async function dueCount(now = Date.now()): Promise<number> {
  return dueCards(Object.values(await getCards()), now).length;
}

export function masteredCount(cards: Card[]): number {
  return cards.filter((c) => c.box >= MASTERED_BOX).length;
}

export async function getSettings(): Promise<Settings> {
  const got = await browser.storage.sync.get('settings');
  return { ...DEFAULT_SETTINGS, ...((got.settings as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings): Promise<void> {
  await browser.storage.sync.set({ settings: s });
}
