import { describe, expect, it } from 'vitest';
import { chunkText, cleanText, fullText, parseJson3, questionTarget } from './transcript';

describe('parseJson3', () => {
  it('reads segments and skips empty events', () => {
    const body = JSON.stringify({
      events: [
        { tStartMs: 0, dDurationMs: 1000 },
        { tStartMs: 1200, segs: [{ utf8: 'hello ' }, { utf8: 'world' }] },
        { tStartMs: 2500, segs: [{ utf8: '\n' }] },
        { tStartMs: 3000, segs: [{ utf8: '[Music]' }] },
        { tStartMs: 4000, segs: [{ utf8: 'it&#39;s fine' }] },
      ],
    });
    expect(parseJson3(body)).toEqual([
      { start: 1.2, text: 'hello world' },
      { start: 4, text: "it's fine" },
    ]);
  });
  it('throws on an empty body', () => {
    expect(() => parseJson3('')).toThrow();
  });
});

describe('text helpers', () => {
  it('cleans noise and whitespace', () => {
    expect(cleanText('  a\n [Applause]  b ')).toBe('a b');
  });
  it('joins segments', () => {
    expect(fullText([{ start: 0, text: 'a' }, { start: 1, text: 'b' }])).toBe('a b');
  });
});

describe('chunkText', () => {
  it('keeps short text whole', () => {
    expect(chunkText('one two three', 100)).toEqual(['one two three']);
  });
  it('splits at sentence ends when it can', () => {
    const text = 'First sentence here. Second sentence here. Third sentence here.';
    const chunks = chunkText(text, 45);
    expect(chunks[0]).toBe('First sentence here. Second sentence here.');
    expect(chunks.join(' ')).toBe(text);
  });
  it('falls back to spaces for unpunctuated auto captions', () => {
    const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const chunks = chunkText(text, 100);
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
    expect(chunks.join(' ')).toBe(text);
  });
});

describe('questionTarget', () => {
  it('scales with length between 3 and 10', () => {
    expect(questionTarget(120, 0)).toBe(3);
    expect(questionTarget(15 * 60, 0)).toBe(5);
    expect(questionTarget(3600, 0)).toBe(10);
  });
  it('estimates from text when length is unknown', () => {
    expect(questionTarget(0, 900 * 30)).toBe(10);
  });
});

describe('looksLikeMusic', () => {
  it('spots lyric captions', async () => {
    const { looksLikeMusic } = await import('./transcript');
    const lyric = Array.from({ length: 10 }, (_, i) => ({ start: i, text: `♪ line ${i} ♪` }));
    const talk = Array.from({ length: 10 }, (_, i) => ({ start: i, text: `sentence ${i}` }));
    expect(looksLikeMusic(lyric)).toBe(true);
    expect(looksLikeMusic([...talk, lyric[0]!])).toBe(false);
  });
});

import { timeAtOffset, timeMarks } from './transcript';
describe('time marks', () => {
  it('maps a place in the saved text back to the segment start', () => {
    const segs = [{ start: 0, text: 'Hello there.' }, { start: 4.6, text: 'Spacing works.' }, { start: 9.2, text: 'Sleep helps too.' }];
    const text = fullText(segs);
    const marks = timeMarks(segs);
    expect(timeAtOffset(marks, text.indexOf('Spacing'))).toBe(4);
    expect(timeAtOffset(marks, text.indexOf('helps'))).toBe(9);
    expect(timeAtOffset(marks, 0)).toBe(0);
  });
});
