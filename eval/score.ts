/** Pure scoring for eval records. Used by report.ts and unit-tested. */
import type { EvalRecord } from './page-entry';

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
    medianSeconds: median(secs),
    maxSeconds: secs.length ? Math.max(...secs) : 0,
    dropped,
    sources,
  };
}
