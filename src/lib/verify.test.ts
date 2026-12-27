import { describe, expect, it } from 'vitest';
import { QuoteIndex, checkQuestion, parseJson, similarity, tidyQuestion } from './verify';

const text = 'A neural network is a function that takes in pixel values and outputs ten numbers. Each layer picks up more abstract patterns like edges then loops then digits.';
const idx = new QuoteIndex(text);
const good = {
  question: 'What does each successive layer of the network pick up?',
  answer: 'More abstract patterns',
  wrong: ['Random noise', 'The same pixels again', 'Only colors'],
  explanation: 'Layers build from edges to loops to digits.',
  quote: 'Each layer picks up more abstract patterns like edges then loops',
};

describe('QuoteIndex', () => {
  it('finds exact quotes ignoring case and punctuation', () => {
    expect(idx.has('a NEURAL network is a function, that takes in pixel values')).toBe(true);
  });
  it('tolerates a small copying slip', () => {
    expect(idx.has('each layer picks up more abstract patterns such as edges then loops then digits')).toBe(true);
  });
  it('rejects made-up quotes and very short ones', () => {
    expect(idx.has('the network is trained with backpropagation and gradient descent')).toBe(false);
    expect(idx.has('neural network')).toBe(false);
  });
});

describe('checkQuestion', () => {
  it('accepts a good question', () => {
    expect(checkQuestion(good, idx)).toBeNull();
  });
  it('flags each problem', () => {
    expect(checkQuestion({ ...good, wrong: ['x', 'y'] }, idx)).toBe('malformed');
    expect(checkQuestion({ ...good, quote: 'something the video never said at all here' }, idx)).toBe('quote-not-found');
    expect(checkQuestion({ ...good, wrong: ['More abstract patterns!', 'b', 'c'] }, idx)).toBe('duplicate-options');
    expect(checkQuestion({ ...good, wrong: ['All of the above', 'b', 'c'] }, idx)).toBe('banned-option');
    expect(checkQuestion({ ...good, question: 'Why?' }, idx)).toBe('bad-length');
    expect(checkQuestion(null, idx)).toBe('malformed');
    expect(checkQuestion({ ...good, wrong: ['Panic Monster and Monkey', 'Monkey and Panic Monster', 'c'] }, idx)).toBe('duplicate-options');
  });
});

describe('helpers', () => {
  it('similarity spots near-duplicate questions', () => {
    expect(similarity('What does each layer of the network detect?', 'What does each network layer detect?')).toBeGreaterThan(0.7);
    expect(similarity('What is entropy?', 'Why do banks lend money?')).toBeLessThan(0.2);
  });
  it('parseJson strips code fences', () => {
    expect(parseJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});

describe('tidyQuestion', () => {
  it('drops references to the video or speaker', () => {
    expect(tidyQuestion('What is the fundamental building block of linear algebra, according to the transcript?')).toBe('What is the fundamental building block of linear algebra?');
    expect(tidyQuestion("According to the speaker, what is the basis for a meaningful life?")).toBe('What is the basis for a meaningful life?');
    expect(tidyQuestion('How does Rust handle mutability?')).toBe('How does Rust handle mutability?');
    expect(tidyQuestion('According to the text, what is the defining characteristic of grit?')).toBe('What is the defining characteristic of grit?');
    expect(tidyQuestion('What does grit involve, as described in the passage?')).toBe('What does grit involve?');
    expect(tidyQuestion('Based on the talk, why does sleep matter?')).toBe('Why does sleep matter?');
    expect(tidyQuestion('According to the information presented, what does sleep affect?')).toBe('What does sleep affect?');
    expect(tidyQuestion('Why are macrophages first responders, according to the provided information?')).toBe('Why are macrophages first responders?');
    expect(tidyQuestion('What links talent and grit, according to the presented information?')).toBe('What links talent and grit?');
    expect(tidyQuestion('According to what was discussed, how might this affect her?')).toBe('How might this affect her?');
  });
});

describe('sponsor filter', () => {
  it('drops questions about the ad read', () => {
    const t = 'the first 200 of you to sign up will get 20% off the annual premium subscription at brilliant.org';
    const i = new QuoteIndex(t);
    expect(checkQuestion({ question: 'What do the first 200 viewers get?', answer: '20% off', wrong: ['a', 'b', 'c'], explanation: 'x', quote: 'the first 200 of you to sign up will get 20% off' }, i)).toBe('sponsor');
  });
});

describe('quote repair', () => {
  const t = 'We pretend that what we do does not have an effect on people. We do that in our personal lives. We do that corporate.';
  const i = new QuoteIndex(t);
  it('swaps a paraphrased quote for the real words', () => {
    expect(i.repair('We pretend that what we do doesn\'t have an impact on other people. We do that in our personal lives.')).toBe(
      'We pretend that what we do does not have an effect on people. We do that in our personal lives.',
    );
  });
  it('keeps verbatim quotes and rejects invented ones', () => {
    expect(i.repair('We do that in our personal lives.')).toBe('We do that in our personal lives.');
    expect(i.repair('Courage comes from the Latin word for heart, cor.')).toBeNull();
  });
});

describe('pickDistractors', () => {
  it('keeps the 3 wrong answers closest in length to the answer', async () => {
    const { pickDistractors } = await import('./verify');
    expect(pickDistractors('twelve chars', ['a', 'eleven char', 'thirteen char', 'a much much longer wrong answer here', 'ten chars!'])).toEqual(['eleven char', 'thirteen char', 'ten chars!']);
  });
});

import { giveaway } from './verify';
describe('giveaway', () => {
  it('flags the only option with a number', () => {
    expect(giveaway('How long should the first gap be?', 'About 1 day later', ['Right after watching', 'Never again later', 'Whenever it feels right'])).toBe('only-number');
  });
  it('flags an answer that echoes the question when no wrong answer does', () => {
    expect(giveaway('What does compound interest reward?', 'Compound growth over time', ['Spending every month', 'Buying lottery tickets', 'Paying off loans early'])).toBe('echoes-question');
  });
  it('flags near-duplicate wrong answers', () => {
    expect(giveaway('Why do reviews work?', 'Recall strengthens memory traces', ['Reading notes makes memory stronger', 'Reading notes makes memory much stronger', 'Sleep erases weak memories'])).toBe('twin-distractors');
  });
  it('passes a fair question', () => {
    expect(giveaway('Why do spaced reviews beat cramming?', 'Effortful recall after a gap', ['Seeing more pages per hour', 'Reviewing while fully rested', 'Hearing the material twice'])).toBeNull();
  });
});

describe('more giveaways and wording (real-Nano eval)', () => {
  it('flags a wrong answer that just denies the topic', async () => {
    const { giveaway } = await import('./verify');
    expect(giveaway('Why is sleep important?', 'It is a biological necessity for health.', ['Sleep is mainly for dreaming vividly.', 'Sleep has no impact on metabolism.', 'Sleep mostly helps muscle growth.'])).toBe('dismissive-distractor');
    expect(giveaway('Do vectors matter in linear algebra?', 'They are the basic building block.', ['They are unrelated to linear algebra.', 'They are just complex numbers.', 'They are a minor detail.'])).toBe('dismissive-distractor');
    expect(giveaway('What limits growth?', 'Scarce credit slows the economy.', ['Interest rates set by banks.', 'Rising wages for workers.', 'Higher taxes on imports.'])).toBeNull();
  });
  it('strips more "in the video" phrasing from questions', async () => {
    const { tidyQuestion } = await import('./verify');
    expect(tidyQuestion("What characteristics define someone with 'grit,' as presented in the video?")).toBe("What characteristics define someone with 'grit'?");
    expect(tidyQuestion('What is the main idea shown in the video?')).toBe('What is the main idea?');
  });
});

describe('length tell, tighter (real-Nano eval: answer longest 41% of the time)', () => {
  it('flags an answer a quarter longer than every wrong one', async () => {
    const { lengthGiveaway } = await import('./verify');
    expect(lengthGiveaway('Passion for one\'s work is essential for greatness.', ['Money should come first.', 'Skill beats enjoyment.', 'Praise matters most.'])).toBe(true);
    expect(lengthGiveaway('Rewards should improve performance.', ['Rewards are ineffective for some tasks.', 'Rewards only apply to some jobs.', 'Performance ignores rewards.'])).toBe(false);
  });
});
