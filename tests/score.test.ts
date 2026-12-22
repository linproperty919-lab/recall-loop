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

describe('extras scoring', () => {
  it('scores fresh questions, grader and Feynman', async () => {
    const { scoreExtras, scoreRubric } = await import('../eval/score');
    const s = scoreExtras(
      {
        fresh: [
          { ideaId: 'a', box: 0, ms: 1, item: { kind: 'choice', format: 'mcq', ideaId: 'a', question: 'What does spacing improve?', options: [], answerIndex: 0, explanation: '', quote: '', fresh: true } },
          { ideaId: 'a', box: 2, ms: 1, item: { kind: 'open', format: 'short', ideaId: 'a', question: 'What does the video say spacing does?', reference: 'x', quote: '' } },
          { ideaId: 'a', box: 3, ms: 1, item: { kind: 'choice', format: 'mcq', ideaId: 'a', question: 'orig question here', options: [], answerIndex: 0, explanation: '', quote: '', fresh: false } },
        ],
        grader: [
          { ideaId: 'a', question: '', reference: '', kind: 'correct', answer: '', verdict: 'correct', feedback: '', ms: 1 },
          { ideaId: 'a', question: '', reference: '', kind: 'partly', answer: '', verdict: 'incorrect', feedback: '', ms: 1 },
          { ideaId: 'a', question: '', reference: '', kind: 'wrong', answer: '', verdict: 'correct', feedback: '', ms: 1 },
          { ideaId: 'a', question: '', reference: '', kind: 'correct', answer: '', verdict: 'partly', feedback: '', ms: 1 },
        ],
        feynman: { explanation: '', expected: [0, 2], covered: [0, 1], partly: [2], mistakes: [], followUp: '', ms: 1 },
        errors: [],
      },
      [{ id: 'a', question: 'orig question here' }],
    );
    expect(s).toMatchObject({ fresh: 3, freshOk: 2, freshMentionsSource: 1, freshRepeats: 0, freshGiveaways: 0, graded: 3, graderAgree: 1, partial: 1, partialPassed: 0, graderFalsePass: 1, graderFalseFail: 1, feynmanHits: 2, feynmanExpected: 2, feynmanFalseCovers: 1 });
    expect(scoreRubric({ x: { idea: 1, key: 1, distractors: 0, standalone: 1 }, y: { idea: 1, key: 1, distractors: 1, standalone: 1 } })).toMatchObject({ questions: 2, distractors: 0.5, allFour: 0.5 });
  });
});
