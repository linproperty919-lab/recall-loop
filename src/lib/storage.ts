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

/**
 * Save a new video + the answers from its first quiz; creates its review cards.
 * Pass `log: false` to save the video before the quiz starts (answers are then applied one by one).
 */
export async function saveFirstQuiz(entry: VideoEntry, answers: Answer[], now = Date.now(), opts: { log?: boolean } = {}): Promise<void> {
  const [videos, cards, sessions] = await Promise.all([getVideos(), getCards(), getSessions()]);
  videos[entry.videoId] = entry;
  for (const q of entry.questions) {
    const a = answers.find((x) => x.questionId === q.id);
    cards[q.id] = newCard(q.id, entry.videoId, a?.correct ?? false, now);
  }
  if (opts.log !== false) sessions.push({ at: now, kind: 'first', total: answers.length, correct: answers.filter((a) => a.correct).length });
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

export interface AnswerResult {
  before: Card;
  after: Card;
  /** The card wasn't due yet: a practice answer that doesn't move the schedule (a miss brings it to tomorrow). */
  practice: boolean;
}

/**
 * Where one answer leaves a card (pure).
 *  - first quiz: the card stays at box 0, due tomorrow; only whether it was right is recorded.
 *  - due card (due by `dueBy`, the session start): normal spaced review.
 *  - not due yet ("Quiz me again"): practice. The schedule doesn't move, so cramming can't skip the gaps;
 *    a miss brings the idea back tomorrow at the latest.
 */
export function nextCardState(card: Card, a: GradedAnswer, o: { dueBy: number; first?: boolean; now?: number }): AnswerResult {
  const now = o.now ?? Date.now();
  if (o.first) return { before: card, after: newCard(card.id, card.videoId, a.grade !== 'reset', card.lastReviewed ?? now), practice: false };
  if (card.due <= o.dueBy) return { before: card, after: review(card, a.grade, now, { asked: a.asked, confidentMiss: a.confidentMiss }), practice: false };
  const asked = a.asked ? [...(card.asked ?? []), a.asked].slice(-6) : card.asked;
  const tomorrow = startOfDay(now) + 86_400_000;
  const due = a.grade === 'reset' ? Math.min(card.due, tomorrow) : card.due;
  return { before: card, after: { ...card, asked, due }, practice: true };
}

/**
 * Save one answer as soon as it's given, and keep the session's log row up to date, so leaving a
 * review halfway keeps everything answered so far. `session` is updated in place (one row per session, by `at`).
 */
export async function applyAnswer(a: GradedAnswer, session: SessionLog, o: { dueBy: number; first?: boolean }, now = Date.now()): Promise<AnswerResult | undefined> {
  const [cards, sessions] = await Promise.all([getCards(), getSessions()]);
  const c = cards[a.ideaId];
  if (!c) return undefined;
  const r = nextCardState(c, a, { ...o, now });
  cards[a.ideaId] = r.after;
  session.total += 1;
  if (a.grade !== 'reset') session.correct += 1;
  if (r.after.box > r.before.box) session.up = (session.up ?? 0) + 1;
  const i = sessions.findIndex((s) => s.at === session.at && s.kind === session.kind);
  if (i >= 0) sessions[i] = { ...session };
  else sessions.push({ ...session });
  await browser.storage.local.set({ cards, sessions });
  return r;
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
export async function saveTranscript(videoId: string, text: string, marks?: Array<[number, number]>): Promise<void> {
  await browser.storage.local.set({ [`t:${videoId}`]: text, ...(marks ? { [`tm:${videoId}`]: marks } : {}) });
}

/** Segment start times for a saved transcript (see `timeMarks`); missing for videos saved before v0.3. */
export async function getTimeMarks(videoId: string): Promise<Array<[number, number]> | undefined> {
  return getLocal<Array<[number, number]> | undefined>(`tm:${videoId}`, undefined);
}

export async function getTranscript(videoId: string): Promise<string | undefined> {
  return getLocal<string | undefined>(`t:${videoId}`, undefined);
}

/** Reviews answered today (for the daily goal). Explain-it-back sessions count separately, as in the weekly recap. */
export function answeredToday(sessions: SessionLog[], now = Date.now()): number {
  const start = startOfDay(now);
  return sessions.filter((s) => s.at >= start && s.kind !== 'feynman').reduce((a, s) => a + s.total, 0);
}

export async function deleteVideo(videoId: string): Promise<void> {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  delete videos[videoId];
  for (const id of Object.keys(cards)) if (cards[id]!.videoId === videoId) delete cards[id];
  await browser.storage.local.set({ videos, cards });
  await browser.storage.local.remove([`t:${videoId}`, `tm:${videoId}`]);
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

// ---------- backup ----------

export const BACKUP_APP = 'recall-loop';
export const SCHEMA_VERSION = 1;

export interface Backup {
  app: typeof BACKUP_APP;
  schemaVersion: number;
  exportedAt: number;
  /** Everything in storage.local: videos, cards, sessions and transcripts (`t:<videoId>`). */
  data: Record<string, unknown>;
}

export function buildBackup(data: Record<string, unknown>, now = Date.now()): Backup {
  return { app: BACKUP_APP, schemaVersion: SCHEMA_VERSION, exportedAt: now, data };
}

/** Parse a backup file; throws an Error with a message for the user if it isn't one. */
export function parseBackup(text: string): Backup {
  let b: Partial<Backup>;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Recall Loop backup.");
  }
  if (!b || b.app !== BACKUP_APP || typeof b.data !== 'object' || !b.data) throw new Error("That file isn't a Recall Loop backup.");
  if ((b.schemaVersion ?? 0) > SCHEMA_VERSION) throw new Error('This backup is from a newer version of Recall Loop. Update the extension, then try again.');
  const d = b.data as Record<string, unknown>;
  const isObj = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && !Array.isArray(v));
  if (!isObj(d.videos) || !isObj(d.cards) || !(d.sessions === undefined || Array.isArray(d.sessions))) throw new Error('This backup file is damaged.');
  return b as Backup;
}

/**
 * Merge a backup into what's stored now. Videos and their progress from the backup are added
 * (a video in both keeps the backup's copy); session history is combined without duplicates.
 */
export function mergeBackup(current: Record<string, unknown>, backup: Backup): Record<string, unknown> {
  const d = backup.data;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (k.startsWith('t:') && typeof v === 'string') out[k] = v;
    if (k.startsWith('tm:') && Array.isArray(v)) out[k] = v;
  }
  out.videos = { ...((current.videos as Videos) ?? {}), ...((d.videos as Videos) ?? {}) };
  out.cards = { ...((current.cards as Cards) ?? {}), ...((d.cards as Cards) ?? {}) };
  const seen = new Set<string>();
  out.sessions = [...((current.sessions as SessionLog[]) ?? []), ...((d.sessions as SessionLog[]) ?? [])]
    .filter((s) => {
      const key = `${s.at}:${s.kind}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.at - b.at);
  return out;
}

export async function exportBackup(): Promise<Backup> {
  return buildBackup(await browser.storage.local.get(null));
}

/** Import a backup file's text; returns how many videos it brought in. */
export async function importBackup(text: string): Promise<number> {
  const b = parseBackup(text);
  const current = await browser.storage.local.get(['videos', 'cards', 'sessions']);
  await browser.storage.local.set(mergeBackup(current, b));
  return Object.keys((b.data.videos as Videos) ?? {}).length;
}
