// Loads the built extension in Chromium with a fake YouTube page and a fake Gemini Nano, then
// drives the side panel: Review this video -> quiz -> results -> Feynman -> library -> due review
// with fresh questions, the confidence tap and typed answers graded by (fake) Nano.
//   npm run build && node e2e/extension-smoke.mjs
import { chromium } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ext = resolve(import.meta.dirname, '../.output/chrome-mv3');
const sentences = Array.from({ length: 60 }, (_, i) => `Fact ${i}: spaced practice over several days beats cramming the night before an exam number ${i}.`);
const json3 = JSON.stringify({ events: sentences.map((s, i) => ({ tStartMs: i * 4000, segs: [{ utf8: s }] })) });
const page = `<!doctype html><title>Spacing - YouTube</title><div id="movie_player"></div><script>
  const pr = { videoDetails: { videoId: 'abc123', title: 'Why spacing works', author: 'Fake Channel', lengthSeconds: '600' },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: '/api/timedtext?v=abc123&lang=en', languageCode: 'en' }] } } };
  const p = document.getElementById('movie_player');
  p.getPlayerResponse = () => pr; p.getOption = () => ({}); p.loadModule = () => {}; p.unloadModule = () => {};
  p.setOption = (m, k, v) => { if (v && v.languageCode) setTimeout(() => fetch('/api/timedtext?v=abc123&lang=en&pot=T'), 100); };
</script>`;
// Fake Nano for extension pages.
const fakeNano = () => {
  const q = (i) => ({ quote: `Fact ${i}: spaced practice over several days beats cramming the night before an exam number ${i}.`,
    idea: `Idea ${i}: spacing beats cramming in case ${i}.`,
    question: ['Why does memory fade', 'What makes reviews stick', 'How often should learners revisit', 'Which habit beats cramming', 'When should the first review happen', 'Who benefits from retrieval'][i % 6] + ` (${i})?`, answer: `Right answer ${i}`,
    wrong: [`Wrong one ${i}`, `Wrong two ${i}`, `Wrong three ${i}`, `Wrong four ${i}`], explanation: 'Because spacing works.' });
  globalThis.LanguageModel = {
    availability: async () => 'available',
    create: async () => { const s = { contextWindow: 9216, measureContextUsage: async (t) => t.length / 4, clone: async () => s, destroy() {},
      prompt: async (t, o) => {
        const props = Object.keys(o?.responseConstraint?.properties ?? {}).join(',');
        if (props.includes('topics')) return JSON.stringify({ summary: 'Spacing beats cramming.', topics: ['learning science'] });
        if (props.includes('questions')) return JSON.stringify({ questions: [0, 1, 2, 3, 4].map((i) => q(i)) });
        if (props.includes('verdict')) return JSON.stringify({ verdict: /interval/i.test(t.split("Learner's answer:")[1] ?? '') ? 'correct' : 'incorrect', feedback: 'Fake grader feedback.' });
        if (props.includes('covered')) return JSON.stringify({ covered: [1, 2], partly: [3], mistakes: [], jargon: ['retrieval'], followUp: 'Why does a gap help?', praise: 'Clear start.' });
        if (props.includes('wrong')) { globalThis.__fresh = (globalThis.__fresh ?? 0) + 1; return JSON.stringify({ question: `Fresh angle question number ${globalThis.__fresh}?`, answer: 'The fresh right answer', wrong: ['A fresh wrong answer', 'Another wrong answer', 'Third wrong answer', 'Fourth wrong one'], explanation: 'Fresh because.' }); }
        return JSON.stringify({ question: 'Type the idea: what should grow between reviews?', answer: 'The interval between reviews' });
      } }; return s; },
  };
};

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'rl-')), {
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' }),
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await ctx.route('https://www.youtube.com/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/watch') return route.fulfill({ contentType: 'text/html', body: page });
  if (u.pathname === '/api/timedtext') return route.fulfill({ contentType: 'application/json', body: u.searchParams.get('pot') ? json3 : '' });
  return route.fulfill({ status: 404, body: '' });
});
let sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
const yt = await ctx.newPage();
await yt.goto('https://www.youtube.com/watch?v=abc123');
await yt.waitForTimeout(500);
const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://www.youtube.com/*' }))[0].id);

const panel = await ctx.newPage();
await panel.addInitScript(fakeNano);
await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);
const fail = async (m) => { console.error('FAIL:', m, '\n', (await panel.textContent('main'))?.slice(0, 500)); await ctx.close(); process.exit(1); };

await panel.getByRole('button', { name: 'Review this video' }).click({ timeout: 10_000 }).catch(() => fail('no Review button'));
await panel.locator('.question').first().waitFor({ timeout: 20_000 }).catch(() => fail('quiz did not start'));
const total = Number((await panel.locator('.small.muted').first().textContent()).match(/of (\d+)/)?.[1]);
// Answer every question: first option each time (some right, some wrong), then the relearn round.
for (let i = 0; i < 30; i++) {
  if (await panel.getByText(/^\d+ \/ \d+$/).count()) break;
  await panel.locator('.option').first().click();
  await panel.getByRole('button', { name: /Next|Finish/ }).click();
}
const score = await panel.locator('.big').first().textContent();
if (!/^\d+ \/ \d+$/.test(score ?? '')) await fail('no results screen');

// Feynman: explain it back, get coverage feedback.
await panel.getByRole('button', { name: /Explain it back/ }).click();
await panel.locator('textarea').fill('Spacing means you review after a gap, and the gap grows each time you remember, which beats cramming.');
await panel.getByRole('button', { name: 'Check my explanation' }).click();
await panel.getByText(/You covered 2 of \d+ key ideas/).waitFor({ timeout: 5000 }).catch(() => fail('no Feynman result'));
await panel.getByRole('button', { name: 'Done' }).click();

await panel.locator('#nav-library').click();
await panel.getByText('Why spacing works').waitFor({ timeout: 5000 }).catch(() => fail('video not in library'));
const topic = await panel.locator('details.topic summary').first().textContent();
// Jump a day ahead: every card due; one card at level 3 (typed answer).
await sw.evaluate(async () => {
  const { cards } = await chrome.storage.local.get('cards');
  Object.values(cards).forEach((c, i) => { c.due = Date.now() - 1000; c.box = i === 0 ? 2 : 1; });
  await chrome.storage.local.set({ cards });
});
await panel.locator('#nav-home').click();
await panel.getByRole('button', { name: /Start review/ }).click({ timeout: 5000 }).catch(() => fail('no due reviews'));
let fresh = 0, typed = 0, sure = 0;
for (let i = 0; i < 30; i++) {
  await panel.locator('.question, .big').first().waitFor({ timeout: 10_000 });
  if (await panel.getByText(/^\d+ \/ \d+$/).count()) break;
  const q = await panel.locator('.question').textContent();
  if (/^Fresh angle/.test(q)) fresh++;
  if (await panel.locator('textarea').count()) {
    typed++;
    await panel.locator('textarea').fill('the interval');
    await panel.getByRole('button', { name: 'Check' }).click();
    await panel.locator('.feedback').waitFor();
  } else {
    await panel.locator('.option').first().click();
    if (await panel.getByRole('button', { name: 'Sure', exact: true }).count()) { sure++; await panel.getByRole('button', { name: 'Sure', exact: true }).click(); }
  }
  await panel.getByRole('button', { name: /Next|Finish/ }).click();
}
const review = await panel.locator('.big').first().textContent();
if (!fresh) await fail('review did not use fresh questions');
if (!typed) await fail('no typed-answer question at level 3');
if (!sure) await fail('no confidence tap');
const { cards } = await sw.evaluate(() => chrome.storage.local.get('cards'));
if (!Object.values(cards).some((c) => c.asked?.length)) await fail('asked questions not remembered');
const badge = await sw.evaluate(() => chrome.action.getBadgeText({}));
console.log(`ok: quiz of ${total}, results ${score}, Feynman ok, library topic "${topic?.trim()}", review ${review} (${fresh} fresh, ${typed} typed, ${sure} sure taps), badge "${badge}"`);
await ctx.close();
