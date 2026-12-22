/**
 * chrome.storage wrapper. Everything stays on this device (storage.local); settings in storage.sync.
 *  - videos: library entries with their questions
 *  - cards: spaced review state per question
 *  - sessions: one row per finished quiz/review (for streaks and progress)
 */
import type { Question } from './quiz';
import { MASTERED_BOX, dueCards, newCard, review, startOfDay, type Card, type Grade } from './srs';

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
  kind: 'first' | 'review' | 'feynman';
  total: number;
  correct: number;
  /** Ideas that moved up a box in this session. */
  up?: number;
}

export interface Settings {
  notifications: boolean;
  /** Local hour (0-23) for the daily "reviews due" reminder. */
  notifyHour: number;
  /** Reviews per day to keep the streak going. */
  dailyGoal: number;
  /** Items per review session ("a small bowl"): about 10, with a keep-going option. */
  sessionSize: number;
}

export const DEFAULT_SETTINGS: Settings = { notifications: true, notifyHour: 9, dailyGoal: 10, sessionSize: 10 };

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

export interface GradedAnswer {
  ideaId: string;
  grade: Grade;
  /** The question text, remembered so the next fresh question is different. */
  asked?: string;
  confidentMiss?: boolean;
}

/** Apply review answers (first answer per idea counts; relearning repeats don't move it twice). */
export async function saveReview(answers: GradedAnswer[], now = Date.now(), kind: SessionLog['kind'] = 'review'): Promise<Array<{ before: Card; after: Card }>> {
  const [cards, sessions] = await Promise.all([getCards(), getSessions()]);
  const seen = new Set<string>();
  const updated: Array<{ before: Card; after: Card }> = [];
  for (const a of answers) {
    const c = cards[a.ideaId];
    if (!c || seen.has(a.ideaId)) continue;
    seen.add(a.ideaId);
    cards[a.ideaId] = review(c, a.grade, now, { asked: a.asked, confidentMiss: a.confidentMiss });
    updated.push({ before: c, after: cards[a.ideaId]! });
  }
  sessions.push({
    at: now,
    kind,
    total: updated.length,
    correct: updated.filter((u) => u.after.lastCorrect).length,
    up: updated.filter((u) => u.after.box > u.before.box).length,
  });
  await browser.storage.local.set({ cards, sessions });
  return updated;
}

/** Bring ideas back tomorrow (used when Feynman mode shows they were missed). */
export async function bringForward(ideaIds: string[], now = Date.now()): Promise<void> {
  const cards = await getCards();
  const tomorrow = startOfDay(now) + 86_400_000;
  for (const id of ideaIds) if (cards[id] && cards[id]!.due > tomorrow) cards[id] = { ...cards[id]!, due: tomorrow };
  await browser.storage.local.set({ cards });
}

export async function logSession(entry: SessionLog): Promise<void> {
  const sessions = await getSessions();
  sessions.push(entry);
  await browser.storage.local.set({ sessions });
}

// Transcripts are kept on this device so later reviews can ask new questions from the video.
export async function saveTranscript(videoId: string, text: string): Promise<void> {
  await browser.storage.local.set({ [`t:${videoId}`]: text });
}

export async function getTranscript(videoId: string): Promise<string | undefined> {
  return getLocal<string | undefined>(`t:${videoId}`, undefined);
}

/** Reviews answered today (for the daily goal). */
export function answeredToday(sessions: SessionLog[], now = Date.now()): number {
  const start = startOfDay(now);
  return sessions.filter((s) => s.at >= start).reduce((a, s) => a + s.total, 0);
}

export async function deleteVideo(videoId: string): Promise<void> {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  delete videos[videoId];
  for (const id of Object.keys(cards)) if (cards[id]!.videoId === videoId) delete cards[id];
  await browser.storage.local.set({ videos, cards });
  await browser.storage.local.remove(`t:${videoId}`);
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
