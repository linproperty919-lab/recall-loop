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
let watched = false;
for (let i = 0; i < 30; i++) {
  if (await panel.getByText(/^\d+ \/ \d+$/).count()) break;
  if (i === 0) await panel.keyboard.press('1'); // keyboard answer
  else await panel.locator('.option').first().click();
  if (i === 0) {
    // The quote links back to the moment in the video (no <video> on the fake page, so it opens one at &t=).
    const watch = panel.locator('.watch');
    await watch.waitFor({ timeout: 3000 }).catch(() => fail('no "Watch this part" button'));
    const [opened] = await Promise.all([ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null), watch.click()]);
    watched = !!opened && (await opened.waitForURL(/[?&]t=\d+s/, { timeout: 5000 }).then(() => true, () => false));
    await opened?.close();
    await panel.bringToFront();
  }
  if (i === 1) await panel.getByRole('button', { name: 'This question is wrong or unclear' }).click();
  if (i <= 1) await panel.getByRole('button', { name: /Next|Finish/ }).click();
  else await panel.keyboard.press('Enter'); // Next has focus after answering
}
if (!watched) await fail('Watch this part did not open the video at the quote');
const score = await panel.locator('.big').first().textContent();
if (!/^\d+ \/ \d+$/.test(score ?? '')) await fail('no results screen');
if (!(await panel.getByText(/1 question you flagged didn't count/).count())) await fail('disputed question was scored');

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

// --- launch checks ---
const getCardsNow = async () => (await sw.evaluate(() => chrome.storage.local.get('cards'))).cards;
const answerOne = async () => {
  await panel.locator('.question').first().waitFor({ timeout: 10_000 });
  if (await panel.locator('textarea').count()) {
    await panel.locator('textarea').fill('the interval');
    await panel.getByRole('button', { name: 'Check' }).click();
    await panel.locator('.feedback').waitFor();
  } else {
    await panel.locator('.option').first().click();
    const sureBtn = panel.getByRole('button', { name: 'Sure', exact: true });
    if (await sureBtn.count()) await sureBtn.click();
  }
};
// Welcome page opens on install.
if (!ctx.pages().some((p) => p.url().endsWith('/welcome.html'))) await fail('no welcome page on install');
// Answered options stay readable and say which one was right.
await panel.getByRole('button', { name: 'Done' }).click();
// Practice: nothing is due, so "Practice this video" must not move any card up.
const beforePractice = await getCardsNow();
await panel.getByRole('button', { name: 'Practice this video' }).click({ timeout: 5000 }).catch(() => fail('no practice button'));
for (let i = 0; i < 30; i++) {
  await panel.locator('.question, .big').first().waitFor({ timeout: 10_000 });
  if (await panel.getByText(/^\d+ \/ \d+$/).count()) break;
  await answerOne();
  await panel.getByRole('button', { name: /Next|Finish/ }).click();
}
const afterPractice = await getCardsNow();
if (Object.values(afterPractice).some((c) => c.box !== beforePractice[c.id].box || c.due > beforePractice[c.id].due)) await fail('practice moved the schedule');
if (!(await panel.getByText(/this was practice/).count())) await fail('practice not explained on results');
await panel.getByRole('button', { name: 'Done' }).click();
// Leaving a review halfway keeps the answers given so far.
await sw.evaluate(async () => {
  const { cards } = await chrome.storage.local.get('cards');
  Object.values(cards).forEach((c) => { c.due = Date.now() - 1000; c.box = 1; });
  await chrome.storage.local.set({ cards });
});
const sessionsBefore = (await sw.evaluate(() => chrome.storage.local.get('sessions'))).sessions.length;
await panel.locator('#nav-home').click();
await panel.getByRole('button', { name: /Start review/ }).click({ timeout: 5000 }).catch(() => fail('no due reviews (2)'));
await answerOne();
panel.once('dialog', (d) => d.accept());
await panel.locator('#nav-library').click();
await panel.waitForTimeout(300);
const kept = Object.values(await getCardsNow()).filter((c) => c.due > Date.now()).length;
const sessionsAfter = (await sw.evaluate(() => chrome.storage.local.get('sessions'))).sessions.length;
if (kept !== 1 || sessionsAfter !== sessionsBefore + 1) await fail(`answers lost when leaving (kept ${kept}, sessions ${sessionsBefore}->${sessionsAfter})`);
// Settings: turning the reminder off clears the daily alarm; export writes a backup file.
await panel.locator('#nav-settings').click();
await panel.locator('#set-notify').uncheck();
await panel.waitForTimeout(500);
if (await sw.evaluate(() => chrome.alarms.get('daily'))) await fail('daily alarm still set after turning reminders off');
const [dl] = await Promise.all([panel.waitForEvent('download'), panel.getByRole('button', { name: 'Export backup' }).click()]);
const backup = JSON.parse(await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8'));
if (backup.app !== 'recall-loop' || !backup.data.videos.abc123) await fail('export missing the library');
console.log('ok: welcome page, practice keeps schedule, answers kept on leave, reminder switch, export');
console.log(`ok: quiz of ${total}, results ${score}, Feynman ok, library topic "${topic?.trim()}", review ${review} (${fresh} fresh, ${typed} typed, ${sure} sure taps), badge "${badge}"`);
await ctx.close();
