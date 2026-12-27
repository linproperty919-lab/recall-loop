import { describe, expect, it } from 'vitest';
import type { Model } from './ai';
import { contextAround, formatFor, freshItem, gradeAnswer, ideasOf, type Idea } from './review';
import { newCard } from './srs';

const original = { id: 'v:0', question: 'What does spacing do?', options: ['a', 'b', 'c', 'd'], answerIndex: 1, explanation: 'Spacing helps memory.', quote: 'spacing reviews over days helps memory last', idea: 'Spaced reviews make memories last longer.', part: 0 };
const idea: Idea = ideasOf({ videoId: 'v', title: 'Memory', questions: [original] })[0]!;
const fake = (reply: string | Error): Model & { prompts: string[] } => {
  const prompts: string[] = [];
  return { prompts, contextWindow: 9000, measure: async () => 1, ask: async (t) => { prompts.push(t); if (reply instanceof Error) throw reply; return reply; }, destroy() {} };
};
const card = (box: number, reps = 1) => ({ ...newCard('v:0', 'v', true), box, reps });

describe('formatFor', () => {
  it('climbs the difficulty ladder', () => {
    expect(formatFor(card(0), true)).toBe('mcq');
    expect(formatFor(card(1), true)).toBe('mcq');
    expect(formatFor(card(2), true)).toBe('short');
    expect(formatFor(card(3), true)).toBe('explain');
    expect(formatFor(card(4, 2), true)).toBe('connect');
    expect(formatFor(card(4, 3), true)).toBe('apply');
    expect(formatFor(card(5, 2), false)).toBe('apply');
  });
});

describe('freshItem', () => {
  it('writes a new multiple-choice question and shuffles it', async () => {
    const m = fake(JSON.stringify({ question: 'Why do spaced reviews beat cramming?', answer: 'Memories consolidate between them', wrong: ['They take less time overall', 'They need no effort at all', 'They work only for kids', 'Cramming is always better'], explanation: 'Gaps let memory settle.' }));
    const item = await freshItem(m, { card: card(0), idea, random: () => 0 });
    expect(item.kind).toBe('choice');
    if (item.kind !== 'choice') return;
    expect(item.fresh).toBe(true);
    expect(item.options).toHaveLength(4);
    expect(item.options[item.answerIndex]).toBe('Memories consolidate between them');
    expect(m.prompts[0]).toContain('What does spacing do?'); // avoids repeating the original
  });
  it('asks a typed question at box 2', async () => {
    const item = await freshItem(fake(JSON.stringify({ question: 'What makes memories last longer?', answer: 'Spaced reviews' })), { card: card(2), idea });
    expect(item).toMatchObject({ kind: 'open', format: 'short', reference: 'Spaced reviews' });
  });
  it('falls back to the saved question when Nano fails or misbehaves', async () => {
    expect(await freshItem(fake(new Error('x')), { card: card(0), idea })).toMatchObject({ fresh: false, question: 'What does spacing do?' });
    expect(await freshItem(fake('{"question":"short"}'), { card: card(0), idea })).toMatchObject({ fresh: false });
  });
});

describe('gradeAnswer', () => {
  const p = { idea: 'x', quote: 'q', question: 'Q?', reference: 'Spaced reviews' };
  it('uses the model verdict', async () => {
    expect(await gradeAnswer(fake('{"verdict":"partly","feedback":"Close."}'), { ...p, answer: 'reviews' })).toEqual({ verdict: 'partly', feedback: 'Close.' });
  });
  it('treats empty and "I don\'t know" as incorrect without the model', async () => {
    const m = fake(new Error('should not be called'));
    expect((await gradeAnswer(m, { ...p, answer: ' ' })).verdict).toBe('incorrect');
    expect((await gradeAnswer(m, { ...p, answer: "I don't know" })).verdict).toBe('incorrect');
    expect(m.prompts).toHaveLength(0);
  });
});

describe('contextAround', () => {
  it('centers on the quote', () => {
    const t = `${'filler '.repeat(500)}spacing reviews over days helps memory last ${'more '.repeat(500)}`;
    const c = contextAround(t, 'spacing reviews over days helps memory last', 200);
    expect(c).toContain('spacing reviews over days helps memory last');
    expect(c.length).toBeLessThanOrEqual(200);
  });
});

describe('grading shortcuts', () => {
  it('accepts an answer that matches the model answer without asking Nano', async () => {
    const { gradeAnswer } = await import('./review');
    let calls = 0;
    const m = { contextWindow: 1, measure: async () => 1, destroy() {}, ask: async () => { calls++; return JSON.stringify({ verdict: 'incorrect', feedback: '' }); } };
    const p = { idea: 'i', quote: 'q', question: 'Which structure stores new memories?', reference: 'Hippocampus' };
    expect((await gradeAnswer(m, { ...p, answer: 'the hippocampus.' })).verdict).toBe('correct');
    expect((await gradeAnswer(m, { ...p, answer: 'Hipocampus' })).verdict).toBe('correct');
    expect(calls).toBe(0);
    expect((await gradeAnswer(m, { ...p, answer: 'The amygdala' })).verdict).toBe('incorrect');
    expect(calls).toBe(1);
  });
});

describe('gradeAnswer guard (from the real-Nano eval)', () => {
  const model = (verdict: string) => ({ contextWindow: 9216, measure: async () => 1, destroy() {}, ask: async () => JSON.stringify({ verdict, feedback: 'ok' }) });
  const p = { idea: 'Psychology originally meant the study of the soul.', quote: 'study of the soul', question: "What did 'psychology' originally refer to?", reference: 'The study of the soul.' };
  it('downgrades a "correct" that shares no words with the model answer', async () => {
    const { gradeAnswer } = await import('./review');
    expect((await gradeAnswer(model('correct'), { ...p, answer: 'It developed from ancient philosophical concepts.' })).verdict).toBe('partly');
  });
  it('keeps a "correct" that uses the same key words', async () => {
    const { gradeAnswer } = await import('./review');
    expect((await gradeAnswer(model('correct'), { ...p, answer: 'It meant studying the soul' })).verdict).toBe('correct');
  });
});

describe('second check on a pass (real-Nano eval: a wrong answer passed because it shared "college")', () => {
  const seq = (replies: string[]) => {
    const prompts: string[] = [];
    return { prompts, contextWindow: 9000, measure: async () => 1, destroy() {}, ask: async (t: string) => { prompts.push(t); return replies.shift() ?? '{}'; } };
  };
  const p = { idea: "He didn't follow a traditional path through college.", quote: 'q', question: 'What detour did he take in his education?', reference: 'He dropped out of college but kept auditing classes.' };
  it('downgrades a pass when the second check says the point differs', async () => {
    const m = seq(['{"verdict":"correct","feedback":"Yes."}', '{"same":false}']);
    const r = await gradeAnswer(m, { ...p, answer: 'He skipped college entirely and did vocational training.' });
    expect(r.verdict).toBe('partly');
    expect(m.prompts).toHaveLength(2);
    expect(m.prompts[1]).toContain('He dropped out of college but kept auditing classes.');
  });
  it('keeps a pass the second check agrees with', async () => {
    const m = seq(['{"verdict":"correct","feedback":"Yes."}', '{"same":true}']);
    expect((await gradeAnswer(m, { ...p, answer: 'He left college early and sat in on classes.' })).verdict).toBe('correct');
  });
  it('skips the second check when the answer is nearly the model answer', async () => {
    const m = seq(['{"verdict":"correct","feedback":"Yes."}']);
    expect((await gradeAnswer(m, { ...p, answer: 'He dropped out of college, but he kept auditing some classes for free' })).verdict).toBe('correct');
    expect(m.prompts).toHaveLength(1);
  });
});
