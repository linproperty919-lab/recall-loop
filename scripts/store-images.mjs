// Renders Chrome Web Store images from the built extension with a sample library:
//   npm run build && node scripts/store-images.mjs  ->  store/images/*.png
// Screenshots are 1280x800 (the side panel shown beside a caption); the promo tile is 440x280.
import { chromium } from 'playwright';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ext = resolve(import.meta.dirname, '../.output/chrome-mv3');
const out = (f) => resolve(import.meta.dirname, '../store/images', f);
const DAY = 86_400_000;
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const now = Date.now();

const sample = [
  { id: 'vid_sleep', title: 'How sleep turns practice into memory', channel: 'Brain Basics', len: 1140, topics: ['learning science', 'sleep'],
    ideas: [
      ['What happens to a new skill while you sleep after practicing it?', 'The brain replays and strengthens it', ['It is erased to make room', 'Nothing until you practice again', 'It moves to muscle memory only']],
      ['Why does an all-nighter before an exam backfire?', 'Without sleep, the day\u2019s learning isn\u2019t consolidated', ['Caffeine blocks recall', 'Reading at night is slower', 'Memory only works in the morning']],
      ['Which stage of sleep does the video link to fact memory?', 'Deep, slow-wave sleep', ['Dreaming (REM) only', 'The first five minutes', 'Napping after noon']],
    ] },
  { id: 'vid_compound', title: 'Compound interest, explained with coffee', channel: 'Money Plainly', len: 780, topics: ['personal finance'],
    ideas: [
      ['Why does starting to save ten years earlier matter so much?', 'Earnings start earning too, so growth speeds up', ['Banks pay more to older accounts', 'Taxes are lower for early savers', 'Inflation stops after ten years']],
      ['What does the "rule of 72" estimate?', 'How many years money takes to double', ['The best savings rate', 'Retirement age', 'Monthly coffee spending']],
    ] },
  { id: 'vid_deadlift', title: 'Deadlift form: the 5 cues that matter', channel: 'Lift Smart', len: 960, topics: ['strength training'],
    ideas: [
      ['Where should the bar stay during the whole lift?', 'Close to the body, over mid-foot', ['A foot in front of the toes', 'Above the knees at the start', 'Wherever feels light']],
      ['What is the first cue before the bar leaves the floor?', 'Brace the core and take up the slack', ['Jerk the bar up fast', 'Round the upper back', 'Look straight up']],
    ] },
];
const videos = {}, cards = {}, sessions = [];
sample.forEach((v, vi) => {
  const questions = v.ideas.map(([q, a, wrong], i) => ({ id: `${v.id}:${i}`, question: q, options: [a, ...wrong], answerIndex: 0, explanation: '', quote: '', idea: q, part: i }));
  videos[v.id] = { videoId: v.id, title: v.title, channel: v.channel, lengthSeconds: v.len, summary: '', topics: v.topics, addedAt: now - (12 - vi * 4) * DAY, questions };
  questions.forEach((q, i) => {
    const box = (vi + i) % 4;
    cards[q.id] = { id: q.id, videoId: v.id, box, due: vi === 0 || i === 0 ? midnight(now) : midnight(now + (box + 2) * DAY), reps: box + 1, lapses: 0, lastReviewed: now - DAY, lastCorrect: true };
  });
});
for (let d = 9; d >= 1; d--) sessions.push({ at: now - d * DAY, kind: 'review', total: 10, correct: 7 + (d % 3), up: 5 });

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'rl-store-')), {
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chromium' }),
  headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const extId = new URL(sw.url()).host;
await sw.evaluate(async (d) => { await chrome.storage.local.set(d); }, { videos, cards, sessions });

const panelShot = async (setup) => {
  const p = await ctx.newPage();
  await p.addInitScript(() => { globalThis.LanguageModel = { availability: async () => 'available', create: async () => ({ destroy() {}, prompt: async () => '{}', contextWindow: 9216 }) }; });
  await p.setViewportSize({ width: 400, height: 720 });
  await p.goto(`chrome-extension://${extId}/sidepanel.html`);
  await p.waitForTimeout(600);
  if (setup) await setup(p);
  await p.waitForTimeout(400);
  const png = await p.screenshot();
  await p.close();
  return png.toString('base64');
};

const home = await panelShot();
const library = await panelShot(async (p) => p.locator('#nav-library').click());
const review = await panelShot(async (p) => {
  await p.getByRole('button', { name: /Start review/ }).click();
  await p.locator('.option').first().waitFor();
  await p.locator('.option').first().click();
  const sure = p.getByRole('button', { name: 'Sure', exact: true });
  if (await sure.count()) await sure.click();
});
const settings = await panelShot(async (p) => p.locator('#nav-settings').click());

const VIOLET = '#6d4aff';
const icon = `data:image/png;base64,${readFileSync(resolve(import.meta.dirname, '../public/icon/128.png')).toString('base64')}`;
const frame = (img, title, sub) => `<!doctype html><style>
  body{margin:0;width:1280px;height:800px;display:flex;align-items:center;gap:64px;padding:0 80px;box-sizing:border-box;
    font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(135deg,#f4f1ff,#ffffff 60%);color:#1d1b29}
  .txt{flex:1}.txt img{width:56px;height:56px}h1{font-size:46px;line-height:1.1;margin:20px 0 16px;letter-spacing:-.5px}
  p{font-size:22px;line-height:1.45;color:#4a4760;margin:0}.shot{width:400px;height:720px;border-radius:16px;overflow:hidden;
    box-shadow:0 20px 60px rgba(60,40,140,.22),0 0 0 1px rgba(0,0,0,.06)}.shot img{display:block}
  </style><div class="txt"><img src="${icon}"><h1>${title}</h1><p>${sub}</p></div><div class="shot"><img src="data:image/png;base64,${img}"></div>`;

const page = await ctx.newPage();
const shots = [
  ['1-home.png', home, 'Remember what you watch', 'Recall Loop brings back the ideas from YouTube videos you learned from, right when you\u2019re about to forget them.'],
  ['2-review.png', review, 'A fresh question every review', 'Each idea comes back on a spaced schedule (1, 3, 7, 16, 35 days) with a new question, so you recall it instead of recognizing it.'],
  ['3-library.png', library, 'Your learning library', 'Videos sorted into topics automatically, with how much of each you\u2019ve mastered.'],
  ['4-private.png', settings, 'Private by design', 'Questions are written on your computer by Chrome\u2019s built-in Gemini Nano. No account, no servers, nothing uploaded.'],
];
await page.setViewportSize({ width: 1280, height: 800 });
for (const [f, img, t, s] of shots) {
  await page.setContent(frame(img, t, s));
  await page.screenshot({ path: out(f) });
}
await page.setViewportSize({ width: 440, height: 280 });
await page.setContent(`<!doctype html><style>body{margin:0;width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;
  padding:0 36px;box-sizing:border-box;background:${VIOLET};color:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  .r{display:flex;align-items:center;gap:14px}img{width:56px;height:56px;border-radius:14px;box-shadow:0 0 0 2px rgba(255,255,255,.5)}
  h1{font-size:34px;margin:0}p{font-size:19px;line-height:1.35;margin:16px 0 0;opacity:.95}</style>
  <div class="r"><img src="${icon}"><h1>Recall Loop</h1></div><p>Remember what you watch on YouTube. Spaced reviews, written on your device.</p>`);
await page.screenshot({ path: out('promo-440x280.png') });
await ctx.close();
console.log('store images written');
