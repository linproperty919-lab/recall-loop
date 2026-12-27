import { describe, expect, it } from 'vitest';
import type { Model } from './ai';
import { chunkCharsFor, generateQuiz, mergeTopics, pickSpread, shuffle } from './quiz';

const TEXT =
  'Compound interest means you earn interest on your interest. Over long periods this makes savings grow faster than simple interest. ' +
  'Inflation slowly reduces what money can buy, so cash under a mattress loses value every year. ' +
  'Diversification spreads money across many investments so one failure does not sink the whole portfolio.';

function fakeModel(replies: Array<string | Error>, contextWindow = 6000): Model & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    contextWindow,
    async measure(t) {
      return Math.ceil(t.length / 4);
    },
    async ask(t) {
      prompts.push(t);
      const r = replies.shift();
      if (r instanceof Error) throw r;
      return r ?? '{}';
    },
    destroy() {},
  };
}

const q = (question: string, answer: string, quote: string) => ({
  question,
  answer,
  wrong: ['Interest set by the central bank', 'Taxes taken out at home each year', 'Fees charged on value and failure'],
  explanation: 'Because the video says so.',
  quote,
});

describe('generateQuiz', () => {
  it('keeps grounded questions, drops bad ones, and tags topics', async () => {
    const model = fakeModel([
      JSON.stringify({
        questions: [
          q('What is compound interest in simple terms?', 'Interest earned on interest', 'compound interest means you earn interest on your interest'),
          q('Why does cash kept at home lose value over time?', 'Inflation reduces buying power', 'inflation slowly reduces what money can buy'),
          q('What does diversification protect you from?', 'One failure sinking everything', 'spreads money across many investments so one failure does not sink'),
          q('Which bank pays the best rates today?', 'First National', 'the best savings account is at first national bank'),
          q('What is compound interest, simply put?', 'Interest on interest', 'compound interest means you earn interest on your interest'),
        ],
      }),
      JSON.stringify({ summary: 'Basics of growing savings.', topics: ['personal finance'] }),
    ]);
    const quiz = await generateQuiz(model, { videoId: 'v1', title: 'Money basics', channel: 'Ch', lengthSeconds: 300, text: TEXT }, { existingTopics: ['Personal Finance'], random: () => 0.5 });
    expect(quiz.questions.map((x) => x.question)).toEqual([
      'What is compound interest in simple terms?',
      'Why does cash kept at home lose value over time?',
      'What does diversification protect you from?',
    ]);
    expect(quiz.stats.dropped).toEqual({ 'quote-not-found': 1, 'duplicate-question': 1 });
    expect(quiz.topics).toEqual(['Personal Finance']);
    expect(quiz.summary).toBe('Basics of growing savings.');
    for (const x of quiz.questions) {
      expect(x.options).toHaveLength(4);
      expect(x.options[x.answerIndex]).not.toMatch(/^not /);
    }
    expect(quiz.questions.map((x) => x.id)).toEqual(['v1:0', 'v1:1', 'v1:2']);
  });

  it('survives a failed chunk and reports it', async () => {
    const model = fakeModel([new Error('boom'), new Error('boom again')]);
    const quiz = await generateQuiz(model, { videoId: 'v', title: 't', channel: 'c', lengthSeconds: 60, text: TEXT });
    expect(quiz.questions).toEqual([]);
    expect(quiz.stats.dropped['chunk-failed']).toBe(1);
    expect(quiz.stats.errors[0]).toMatch(/boom/);
    expect(quiz.topics).toEqual(['Uncategorized']);
  });

  it('splits long transcripts into chunks that fit the context window', async () => {
    const long = Array.from({ length: 400 }, (_, i) => `Sentence number ${i} explains an idea.`).join(' ');
    const model = fakeModel([]);
    const quiz = await generateQuiz(model, { videoId: 'v', title: 't', channel: 'c', lengthSeconds: 1800, text: long }, {});
    expect(quiz.stats.chunks).toBeGreaterThan(1);
    expect(model.prompts.filter((p) => p.includes('Part 1 of') && !p.includes('word for word')).length).toBe(1);
  });
});

describe('helpers', () => {
  it('chunk size follows the context window, within bounds', () => {
    expect(chunkCharsFor(undefined)).toBe(12800);
    expect(chunkCharsFor(9216)).toBe(Math.floor((9216 - 2000) * 0.8 * 4));
    expect(chunkCharsFor(1024)).toBe(4000);
  });
  it('pickSpread covers all parts before taking seconds', () => {
    const items = [{ part: 0, n: 1 }, { part: 0, n: 2 }, { part: 0, n: 3 }, { part: 1, n: 4 }, { part: 2, n: 5 }];
    expect(pickSpread(items, 3).map((x) => x.n)).toEqual([1, 4, 5]);
  });
  it('shuffle keeps all items', () => {
    expect(shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
  });
  it('mergeTopics reuses existing names and caps at 2', () => {
    expect(mergeTopics(['machine learning', 'AI', 'Math'], ['Machine Learning'])).toEqual(['Machine Learning', 'AI']);
  });
});

describe('chunk planning', () => {
  it('balances chunks so no tiny tail chunk', async () => {
    const { balancedChunks } = await import('./quiz');
    const text = Array.from({ length: 300 }, (_, i) => `Sentence ${i} is here.`).join(' ');
    const max = Math.ceil(text.length * 0.55);
    const chunks = balancedChunks(text, max);
    expect(chunks).toHaveLength(2);
    const [a, b] = chunks.map((c) => c.length);
    expect(Math.min(a!, b!) / Math.max(a!, b!)).toBeGreaterThan(0.8);
  });
  it('allocates questions by chunk length', async () => {
    const { allocate } = await import('./quiz');
    expect(allocate(['x'.repeat(9000), 'x'.repeat(1000)], 9)).toEqual([8, 2]);
    expect(allocate(['x'.repeat(5000), 'x'.repeat(5000)], 6)).toEqual([4, 4]);
  });
});

describe('length giveaways', () => {
  it('spots a right answer much shorter or longer than every wrong one', async () => {
    const { lengthGiveaway } = await import('./verify');
    expect(lengthGiveaway('Maintaining regular sleep and wake times.', ['Consistency hinders sleep quality by creating an unstable circadian rhythm.', 'Varied schedules allow for a better understanding of individual sleep cycles.', 'It is unnecessary to have a strictly fixed sleep plan, as sleep adapts naturally.'])).toBe(true);
    expect(lengthGiveaway('Ownership and borrowing.', ['Dynamic memory allocation with a heap.', "Manual memory management using 'malloc' and 'free'.", 'Referential counting to track object usage.'])).toBe(true);
    expect(lengthGiveaway('Variables are immutable by default.', ['Rust variables can only be immutable.', 'Variables can be mutable by default.', 'Rust variables are automatically mutable.'])).toBe(false);
  });
  it('asks Nano for wrong answers of matching length, and keeps the old ones if the new ones are no better', async () => {
    const { fixDistractors } = await import('./quiz');
    const raw = { question: 'What anchors sleep?', answer: 'Regular sleep and wake times.', wrong: ['Consistency hinders sleep quality by creating an unstable circadian rhythm.', 'Varied schedules allow for a better understanding of individual sleep cycles.', 'It is unnecessary to have a strictly fixed sleep plan, as sleep adapts naturally.'] };
    const good = fakeModel([JSON.stringify({ wrong: ['Sleeping in on weekends.', 'A warm room at night.', 'Long naps after lunch.'] })]);
    expect(await fixDistractors(good, raw)).toEqual(['Sleeping in on weekends.', 'A warm room at night.', 'Long naps after lunch.']);
    expect(good.prompts[0]).toContain('Regular sleep and wake times.');
    const bad = fakeModel([JSON.stringify({ wrong: ['Still a very long wrong answer that goes on and on about circadian things.', 'x', 'Regular sleep and wake times.'] })]);
    expect(await fixDistractors(bad, raw)).toBeNull();
    const fine = fakeModel([]);
    expect(await fixDistractors(fine, { ...raw, answer: 'Consistency anchors sleep, improving both quantity and quality of sleep.' })).toBeNull();
    expect(fine.prompts).toHaveLength(0);
  });
});

describe('stripEnumerator (real-Nano eval: rewritten wrong answers came back numbered)', () => {
  it('drops list markers but keeps real numbers', async () => {
    const { stripEnumerator } = await import('./quiz');
    expect(stripEnumerator('3. To increase company profits.')).toBe('To increase company profits.');
    expect(stripEnumerator('B) To fund voyages')).toBe('To fund voyages');
    expect(stripEnumerator('3 days after watching')).toBe('3 days after watching');
    expect(stripEnumerator('1.5 times faster')).toBe('1.5 times faster');
  });
});

describe('output limit (real-Nano eval: a long chunk lost every question)', () => {
  it('retries a chunk once with half as many questions', async () => {
    const quota = Object.assign(new Error('The response exceeded output limits and was truncated.'), { name: 'QuotaExceededError' });
    const good = JSON.stringify({ questions: [q('What is compound interest in simple terms?', 'Interest earned on interest', 'compound interest means you earn interest on your interest')] });
    const model = fakeModel([quota, good, JSON.stringify({ summary: 's', topics: ['money'] })]);
    const quiz = await generateQuiz(model, { videoId: 'v1', title: 'Money basics', channel: 'Ch', lengthSeconds: 600, text: TEXT }, { random: () => 0.5 });
    expect(quiz.questions).toHaveLength(1);
    expect(model.prompts).toHaveLength(3);
  });
});

describe('thin chunk (real-Nano eval: every quote in a chunk failed, then a rerun kept 6 of 6)', () => {
  it('asks once more when a chunk keeps fewer than half its questions', async () => {
    const bad = JSON.stringify({ questions: [q('What does the speaker say about bonds?', 'They are safe', 'bonds are always perfectly safe for everyone forever')] });
    const good = JSON.stringify({
      questions: [
        q('What is compound interest in simple terms?', 'Interest earned on interest', 'compound interest means you earn interest on your interest'),
        q('What does inflation do to cash over time?', 'It buys less each year', 'Inflation slowly reduces what money can buy'),
      ],
    });
    const model = fakeModel([bad, good, JSON.stringify({ summary: 's', topics: ['money'] })]);
    const quiz = await generateQuiz(model, { videoId: 'v1', title: 'Money basics', channel: 'Ch', lengthSeconds: 600, text: TEXT }, { random: () => 0.5 });
    expect(quiz.questions).toHaveLength(2);
    expect(model.prompts).toHaveLength(3);
    expect(model.prompts[1]).toContain('word for word');
    expect(quiz.stats.errors.join(' ')).toMatch(/kept 0 of \d+, asked again/);
  });
  it('does not ask again when the chunk kept enough', async () => {
    const good = JSON.stringify({
      questions: [
        q('What is compound interest in simple terms?', 'Interest earned on interest', 'compound interest means you earn interest on your interest'),
        q('What does inflation do to cash over time?', 'It buys less each year', 'Inflation slowly reduces what money can buy'),
        q('Why spread money across investments?', 'One failure will not sink it all', 'Diversification spreads money across many investments'),
      ],
    });
    const model = fakeModel([good, JSON.stringify({ summary: 's', topics: ['money'] })]);
    await generateQuiz(model, { videoId: 'v1', title: 'Money basics', channel: 'Ch', lengthSeconds: 600, text: TEXT }, { random: () => 0.5 });
    expect(model.prompts).toHaveLength(2);
  });
});

describe('foreign script (real-Nano eval: rewritten wrong answers came back in Chinese)', () => {
  it('rejects rewritten wrong answers in a script the question does not use', async () => {
    const { fixDistractors } = await import('./quiz');
    const { foreignScript } = await import('./verify');
    expect(foreignScript('所有学科分配相等 (All subjects are equal)', 'How do schools rank subjects?')).toBe(true);
    expect(foreignScript('Привет world', 'Hello world')).toBe(true);
    expect(foreignScript('Café crème, naïve résumé', 'Plain English')).toBe(false);
    expect(foreignScript('東京 is big', 'Why is 東京 big?')).toBe(false);
    const raw = { question: 'How do schools rank subjects?', answer: 'Maths and languages first, arts last.', wrong: ['All subjects are given exactly the same amount of weekly time.', 'History and philosophy are placed above every other subject.', 'Humanities come first in nearly every education system.'] };
    const model = fakeModel([JSON.stringify({ wrong: ['所有学科分配相等', '历史和哲学备受青睐', 'Humanities are prioritized.'] })]);
    expect(await fixDistractors(model, raw)).toBeNull();
  });
});

describe('foreign script in a first-pass question', () => {
  it('drops a question whose text slips into another writing system', async () => {
    const { checkQuestion, QuoteIndex } = await import('./verify');
    const index = new QuoteIndex(TEXT);
    const base = q('What is compound interest in simple terms?', 'Interest earned on interest', 'compound interest means you earn interest on your interest');
    expect(checkQuestion(base, index)).toBeNull();
    expect(checkQuestion({ ...base, explanation: 'Because it grows на interest.' }, index)).toBe('foreign-script');
  });
});

describe('source-leaning questions (real-Nano eval: "the speaker" in 4 of 7 questions)', () => {
  it('drops a "the speaker" question first when there is a spare', async () => {
    const reply = JSON.stringify({
      questions: [
        q('What does the speaker say compound interest is?', 'Interest earned on interest', 'compound interest means you earn interest on your interest'),
        q('What does inflation do to cash over time?', 'It buys less each year', 'Inflation slowly reduces what money can buy'),
        q('Why spread money across investments?', 'One failure will not sink it all', 'Diversification spreads money across many investments'),
        q('What makes savings grow faster than simple interest?', 'Compounding over long periods', 'Over long periods this makes savings grow faster than simple interest'),
      ],
    });
    const model = fakeModel([reply, JSON.stringify({ summary: 's', topics: ['money'] })]);
    const quiz = await generateQuiz(model, { videoId: 'v1', title: 'Money basics', channel: 'Ch', lengthSeconds: 120, text: TEXT }, { random: () => 0.5 });
    expect(quiz.questions).toHaveLength(3);
    expect(quiz.questions.map((x) => x.question)).not.toContain('What does the speaker say compound interest is?');
    expect(quiz.questions[0]!.question).toBe('What does inflation do to cash over time?');
  });
});
