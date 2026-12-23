import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { addDays, newCard, startOfDay } from './srs';
import { applyAnswer, buildBackup, getCards, getSessions, mergeBackup, nextCardState, parseBackup, type SessionLog } from './storage';

const now = new Date(2026, 11, 22, 15, 0).getTime();
const tomorrow = startOfDay(now) + 86_400_000;

describe('nextCardState', () => {
  it('a due card moves on the normal schedule', () => {
    const c = { ...newCard('v:0', 'v', true, now - 86_400_000), due: startOfDay(now) };
    const r = nextCardState(c, { ideaId: 'v:0', grade: 'up' }, { dueBy: now, now });
    expect(r.practice).toBe(false);
    expect(r.after.box).toBe(1);
  });
  it('practice on a card that is not due does not move it up', () => {
    const c = newCard('v:0', 'v', true, now); // due tomorrow
    const r = nextCardState(c, { ideaId: 'v:0', grade: 'up', asked: 'Q?' }, { dueBy: now, now });
    expect(r.practice).toBe(true);
    expect(r.after.box).toBe(0);
    expect(r.after.due).toBe(c.due);
    expect(r.after.asked).toEqual(['Q?']);
  });
  it('a practice miss brings a far-off card back tomorrow', () => {
    const c = { ...newCard('v:0', 'v', true, now), box: 3, due: addDays(now, 16) };
    const r = nextCardState(c, { ideaId: 'v:0', grade: 'reset' }, { dueBy: now, now });
    expect(r.after.box).toBe(3);
    expect(r.after.due).toBe(tomorrow);
  });
  it('first-quiz answers keep the card at box 0, due tomorrow', () => {
    const c = newCard('v:0', 'v', false, now);
    const r = nextCardState(c, { ideaId: 'v:0', grade: 'up' }, { dueBy: now, first: true, now });
    expect(r.after).toMatchObject({ box: 0, due: c.due, lastCorrect: true, lapses: 0 });
  });
});

describe('applyAnswer', () => {
  beforeEach(() => fakeBrowser.reset());
  it('saves each answer right away and keeps one session row up to date', async () => {
    const due = startOfDay(now);
    await browser.storage.local.set({ cards: { a: { ...newCard('a', 'v', true, now - 2 * 86_400_000), due }, b: { ...newCard('b', 'v', true, now - 2 * 86_400_000), due } } });
    const s: SessionLog = { at: now, kind: 'review', total: 0, correct: 0, up: 0 };
    await applyAnswer({ ideaId: 'a', grade: 'up' }, s, { dueBy: now }, now);
    expect((await getCards()).a!.box).toBe(1);
    expect(await getSessions()).toEqual([{ at: now, kind: 'review', total: 1, correct: 1, up: 1 }]);
    await applyAnswer({ ideaId: 'b', grade: 'reset' }, s, { dueBy: now }, now);
    expect(await getSessions()).toEqual([{ at: now, kind: 'review', total: 2, correct: 1, up: 1 }]);
  });
});

describe('backup', () => {
  it('round-trips and rejects other files', () => {
    const b = buildBackup({ videos: { v: { videoId: 'v' } }, cards: {}, sessions: [], 't:v': 'text' }, now);
    expect(parseBackup(JSON.stringify(b)).data['t:v']).toBe('text');
    expect(() => parseBackup('{"hello":1}')).toThrow(/isn't a Recall Loop backup/);
    expect(() => parseBackup('not json')).toThrow(/isn't a Recall Loop backup/);
    expect(() => parseBackup(JSON.stringify({ ...b, schemaVersion: 99 }))).toThrow(/newer version/);
  });
  it('merges videos and sessions without duplicates', () => {
    const current = { videos: { a: { videoId: 'a' } }, cards: { 'a:0': { id: 'a:0' } }, sessions: [{ at: 1, kind: 'first', total: 1, correct: 1 }] };
    const b = buildBackup({ videos: { b: { videoId: 'b' } }, cards: { 'b:0': { id: 'b:0' } }, sessions: [{ at: 1, kind: 'first', total: 1, correct: 1 }, { at: 2, kind: 'review', total: 3, correct: 2 }], 't:b': 'tb' });
    const m = mergeBackup(current, b);
    expect(Object.keys(m.videos as object)).toEqual(['a', 'b']);
    expect(Object.keys(m.cards as object)).toEqual(['a:0', 'b:0']);
    expect((m.sessions as unknown[]).length).toBe(2);
    expect(m['t:b']).toBe('tb');
  });
});

describe('answeredToday', () => {
  it('counts reviews, not explain-it-back sessions (same as the weekly recap)', async () => {
    const { answeredToday } = await import('./storage');
    const now = Date.now();
    expect(answeredToday([{ at: now, kind: 'review', total: 5, correct: 4 }, { at: now, kind: 'feynman', total: 4, correct: 2 }], now)).toBe(5);
  });
});
