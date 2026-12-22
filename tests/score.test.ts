import { describe, expect, it } from 'vitest';
import type { EvalRecord } from '../eval/page-entry';
import { scoreVideo, summarize } from '../eval/score';

const ok = (id: string, kept: number, generated: number, ms: number): EvalRecord => ({
  videoId: id,
  url: '',
  startedAt: '',
  availability: 'available',
  meta: { title: id, channel: 'c', lengthSeconds: 600 },
  transcript: { status: 'ok', source: 'capture', lang: 'en', kind: 'asr', segments: 10, chars: 4000, estTokens: 1000, ms: 100, text: '' },
  quiz: {
    questions: Array.from({ length: kept }, (_, i) => ({ id: `${id}:${i}`, question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: '', quote: '', idea: '', part: 0 })),
    summary: '',
    topics: ['X'],
    stats: { chunks: 1, chunkChars: 1, target: 3, generated, repairedQuotes: 0, dropped: { 'quote-not-found': generated - kept }, promptTokens: [], contextWindow: 9000, ms: { questions: ms, topics: 0, total: ms }, errors: [] },
  },
  totalMs: ms,
});

describe('eval scoring', () => {
  it('summarizes a run', () => {
    const none: EvalRecord = { videoId: 'n', url: '', startedAt: '', availability: 'available', transcript: { status: 'none', reason: 'no captions', ms: 5 }, totalMs: 5 };
    const scores = [ok('a', 3, 4, 10_000), ok('b', 2, 4, 20_000), none].map(scoreVideo);
    const s = summarize(scores);
    expect(s).toMatchObject({ videos: 3, transcriptOk: 2, transcriptNone: 1, quizzed: 2, fullQuizzes: 1, totalKept: 5, totalGenerated: 8, medianSeconds: 15, maxSeconds: 20 });
    expect(s.dropped).toEqual({ 'quote-not-found': 3 });
    expect(scores[2]!.errors).toEqual(['no captions']);
  });
});
