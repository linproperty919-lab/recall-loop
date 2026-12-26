/** Pure scoring for eval records. Used by report.ts and unit-tested. */
import type { EvalRecord } from './page-entry';
import type { Extras } from './extras';
import { giveaway, lengthGiveaway, similarity } from '../src/lib/verify';

export interface VideoScore {
  videoId: string;
  title: string;
  minutes: number;
  transcript: string;
  source?: string;
  estTokens?: number;
  chunks?: number;
  target?: number;
  kept?: number;
  generated?: number;
  keepRate?: number;
  /** Share of questions whose right answer is the longest option (a giveaway if high; 25% is chance). */
  longestIsAnswer?: number;
  /** Share of questions whose right answer is much shorter/longer than every wrong one. */
  lengthGiveaway?: number;
  /** Share of kept questions with any cheap tell (length, only number, echoes question, twin wrong answers). */
  anyGiveaway?: number;
  fixedDistractors?: number;
  dropped?: Record<string, number>;
  seconds?: number;
  errors: string[];
}

export interface RunSummary {
  videos: number;
  transcriptOk: number;
  transcriptNone: number;
  transcriptError: number;
  quizzed: number;
  /** Videos that got at least the target number of questions. */
  fullQuizzes: number;
  totalKept: number;
  totalGenerated: number;
  keepRate: number;
  longestIsAnswer: number;
  lengthGiveaway: number;
  anyGiveaway: number;
  fixedDistractors: number;
  medianSeconds: number;
  maxSeconds: number;
  dropped: Record<string, number>;
  sources: Record<string, number>;
}

export function scoreVideo(r: EvalRecord): VideoScore {
  const s: VideoScore = {
    videoId: r.videoId,
    title: r.meta?.title ?? r.videoId,
    minutes: Math.round((r.meta?.lengthSeconds ?? 0) / 60),
    transcript: r.transcript.status,
    errors: [...(r.quiz?.stats.errors ?? []), ...(r.error ? [r.error] : [])],
  };
  if (r.transcript.status === 'ok') {
    s.source = r.transcript.source;
    s.estTokens = r.transcript.estTokens;
  } else {
    s.errors.unshift(r.transcript.reason);
  }
  if (r.quiz) {
    const st = r.quiz.stats;
    s.chunks = st.chunks;
    s.target = st.target;
    s.kept = r.quiz.questions.length;
    s.generated = st.generated;
    s.keepRate = st.generated ? r.quiz.questions.length / st.generated : 0;
    s.dropped = st.dropped as Record<string, number>;
    const qs = r.quiz.questions;
    s.longestIsAnswer = qs.length
      ? qs.filter((q) => q.options.every((o, j) => j === q.answerIndex || o.length < q.options[q.answerIndex]!.length)).length / qs.length
      : 0;
    s.anyGiveaway = qs.length ? qs.filter((q) => giveaway(q.question, q.options[q.answerIndex]!, q.options.filter((_, j) => j !== q.answerIndex))).length / qs.length : 0;
    s.lengthGiveaway = qs.length ? qs.filter((q) => lengthGiveaway(q.options[q.answerIndex]!, q.options.filter((_, j) => j !== q.answerIndex))).length / qs.length : 0;
    s.fixedDistractors = st.fixedDistractors ?? 0;
    s.seconds = Math.round(st.ms.total / 100) / 10;
  }
  return s;
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = xs.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

export function summarize(scores: VideoScore[]): RunSummary {
  const quizzed = scores.filter((s) => s.kept !== undefined);
  const dropped: Record<string, number> = {};
  const sources: Record<string, number> = {};
  for (const s of scores) {
    for (const [k, v] of Object.entries(s.dropped ?? {})) dropped[k] = (dropped[k] ?? 0) + v;
    if (s.source) sources[s.source] = (sources[s.source] ?? 0) + 1;
  }
  const totalKept = quizzed.reduce((a, s) => a + (s.kept ?? 0), 0);
  const totalGenerated = quizzed.reduce((a, s) => a + (s.generated ?? 0), 0);
  const secs = quizzed.map((s) => s.seconds ?? 0);
  return {
    videos: scores.length,
    transcriptOk: scores.filter((s) => s.transcript === 'ok').length,
    transcriptNone: scores.filter((s) => s.transcript === 'none').length,
    transcriptError: scores.filter((s) => s.transcript === 'error').length,
    quizzed: quizzed.length,
    fullQuizzes: quizzed.filter((s) => (s.kept ?? 0) >= (s.target ?? 1)).length,
    totalKept,
    totalGenerated,
    keepRate: totalGenerated ? totalKept / totalGenerated : 0,
    longestIsAnswer: totalKept ? quizzed.reduce((a, s) => a + (s.longestIsAnswer ?? 0) * (s.kept ?? 0), 0) / totalKept : 0,
    anyGiveaway: totalKept ? quizzed.reduce((a, s) => a + (s.anyGiveaway ?? 0) * (s.kept ?? 0), 0) / totalKept : 0,
    lengthGiveaway: totalKept ? quizzed.reduce((a, s) => a + (s.lengthGiveaway ?? 0) * (s.kept ?? 0), 0) / totalKept : 0,
    fixedDistractors: quizzed.reduce((a, s) => a + (s.fixedDistractors ?? 0), 0),
    medianSeconds: median(secs),
    maxSeconds: secs.length ? Math.max(...secs) : 0,
    dropped,
    sources,
  };
}

// ---------- v2 checks (extras) and Claude's rubric ----------


const EXPECTED_FORMAT: Record<number, string[]> = { 0: ['mcq'], 2: ['short'], 3: ['explain'], 4: ['apply', 'connect'] };
const MENTIONS_SOURCE = /\b(the|this) (video|transcript|speaker|talk|lecture|clip|text|passage|provided information|information presented|presented information)\b|according to (the information|what was)/i;

export interface ExtrasScore {
  fresh: number;
  /** Got a new question (not the saved fallback) in the format its level asks for. */
  freshOk: number;
  /** Fresh questions that mention "the video" etc. (should stand alone). */
  freshMentionsSource: number;
  /** Fresh questions too close to the original (word overlap >= 0.6). */
  freshRepeats: number;
  /** Fresh multiple-choice items whose right answer's length gives it away. */
  freshGiveaways: number;
  /** Answers with a clear right verdict: correct, wrong and off-topic. */
  graded: number;
  /** correct->correct, wrong/offtopic->incorrect. */
  graderAgree: number;
  /** Cut-off answers (first ~40% of the model answer) and how many were marked fully correct. */
  partial: number;
  partialPassed: number;
  /** A wrong or off-topic answer marked correct: the worst grader error. */
  graderFalsePass: number;
  /** A correct answer not marked correct (frustrating for the learner). */
  graderFalseFail: number;
  feynman: number;
  /** Explained ideas that Nano saw as covered or partly covered. */
  feynmanHits: number;
  feynmanExpected: number;
  /** Ideas Nano said were covered that the explanation never mentioned. */
  feynmanFalseCovers: number;
}

export function scoreExtras(x: Extras | undefined, questions: Array<{ id: string; question: string }> = []): ExtrasScore {
  const s: ExtrasScore = { fresh: 0, freshOk: 0, freshMentionsSource: 0, freshRepeats: 0, freshGiveaways: 0, graded: 0, graderAgree: 0, partial: 0, partialPassed: 0, graderFalsePass: 0, graderFalseFail: 0, feynman: 0, feynmanHits: 0, feynmanExpected: 0, feynmanFalseCovers: 0 };
  if (!x) return s;
  for (const f of x.fresh) {
    s.fresh++;
    const isFresh = f.item.kind === 'open' || f.item.fresh;
    if (isFresh && EXPECTED_FORMAT[f.box]?.includes(f.item.format)) s.freshOk++;
    if (isFresh && MENTIONS_SOURCE.test(f.item.question)) s.freshMentionsSource++;
    const orig = questions.find((q) => q.id === f.ideaId)?.question ?? '';
    if (isFresh && orig && similarity(orig, f.item.question) >= 0.6) s.freshRepeats++;
    if (f.item.kind === 'choice' && f.item.fresh && lengthGiveaway(f.item.options[f.item.answerIndex]!, f.item.options.filter((_, j) => j !== (f.item as { answerIndex: number }).answerIndex))) s.freshGiveaways++;
  }
  for (const g of x.grader) {
    if (g.kind === 'partly') {
      s.partial++;
      if (g.verdict === 'correct') s.partialPassed++;
      continue;
    }
    s.graded++;
    if (g.kind === 'correct' ? g.verdict === 'correct' : g.verdict === 'incorrect') s.graderAgree++;
    if ((g.kind === 'wrong' || g.kind === 'offtopic') && g.verdict === 'correct') s.graderFalsePass++;
    if (g.kind === 'correct' && g.verdict !== 'correct') s.graderFalseFail++;
  }
  if (x.feynman) {
    const f = x.feynman;
    s.feynman = 1;
    s.feynmanExpected = f.expected.length;
    s.feynmanHits = f.expected.filter((i) => f.covered.includes(i) || f.partly.includes(i)).length;
    s.feynmanFalseCovers = f.covered.filter((i) => !f.expected.includes(i)).length;
  }
  return s;
}

export function addExtras(a: ExtrasScore, b: ExtrasScore): ExtrasScore {
  const out = { ...a };
  for (const k of Object.keys(b) as Array<keyof ExtrasScore>) out[k] += b[k];
  return out;
}

/** Claude's read-through of each question (rubric.json in the run folder), 1 = pass. */
export interface RubricEntry {
  idea: 0 | 1;
  key: 0 | 1;
  distractors: 0 | 1;
  standalone: 0 | 1;
  note?: string;
}

export function scoreRubric(rubric: Record<string, RubricEntry>) {
  const rows = Object.values(rubric);
  const rate = (k: keyof Omit<RubricEntry, 'note'>) => (rows.length ? rows.filter((r) => r[k] === 1).length / rows.length : 0);
  return {
    questions: rows.length,
    idea: rate('idea'),
    key: rate('key'),
    distractors: rate('distractors'),
    standalone: rate('standalone'),
    allFour: rows.length ? rows.filter((r) => r.idea && r.key && r.distractors && r.standalone).length / rows.length : 0,
  };
}
