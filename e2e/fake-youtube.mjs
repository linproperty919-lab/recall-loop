// Smoke test of the eval bundle against a fake YouTube page + fake Gemini Nano, in Chromium.
// Checks the capture route end to end: the caption URL only answers when it carries `pot`,
// like real YouTube, so the test fails if we stop capturing the player's own request.
//   npx tsx eval/build.ts && node e2e/fake-youtube.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const bundle = readFileSync(new URL('../eval/.build/page.js', import.meta.url), 'utf8');
const sentences = Array.from({ length: 40 }, (_, i) => `Idea number ${i} says that practice spaced over days beats cramming in one night.`);
const json3 = JSON.stringify({ events: sentences.map((s, i) => ({ tStartMs: i * 4000, segs: [{ utf8: s }] })) });

const page = `<!doctype html><title>Fake - YouTube</title><div id="movie_player"></div><script>
  const pr = { videoDetails: { videoId: 'abc123', title: 'Spacing effect explained', author: 'Fake Channel', lengthSeconds: '600' },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: '/api/timedtext?v=abc123&lang=en&kind=asr', languageCode: 'en', kind: 'asr' }] } } };
  const p = document.getElementById('movie_player');
  p.getPlayerResponse = () => pr;
  p.getOption = () => ({});
  p.loadModule = () => {};
  p.unloadModule = () => {};
  p.setOption = (m, k, v) => { if (v && v.languageCode) setTimeout(() => fetch('/api/timedtext?v=abc123&lang=en&kind=asr&pot=TOKEN&fmt=srv3'), 200); };
  // Fake Nano: returns grounded questions for each chunk, then topics.
  const qs = (n) => JSON.stringify({ questions: Array.from({ length: n }, (_, i) => ({
    question: 'Why does spacing practice over days help, idea ' + i + '?', answer: 'It beats cramming in one night ' + i,
    wrong: ['It is slower ' + i, 'It needs no effort ' + i, 'It only works for kids ' + i], explanation: 'The video says so.',
    quote: 'practice spaced over days beats cramming in one night' })) });
  window.LanguageModel = {
    availability: async () => 'available',
    create: async () => { const s = { contextWindow: 9216, measureContextUsage: async (t) => Math.ceil(t.length / 4),
      clone: async () => s, destroy() {}, prompt: async (t) => t.includes('"topics"') ? JSON.stringify({ summary: 'Spacing beats cramming.', topics: ['Learning'] }) : qs(4) }; return s; },
  };
</script>`;

const exe = process.env.PW_CHROMIUM;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await browser.newContext();
await ctx.route('https://www.youtube.com/**', (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/watch') return route.fulfill({ contentType: 'text/html', body: page });
  if (u.pathname === '/api/timedtext') return route.fulfill({ contentType: 'application/json', body: u.searchParams.get('pot') ? json3 : '' });
  return route.fulfill({ status: 404, body: '' });
});
const tab = await ctx.newPage();
await tab.goto('https://www.youtube.com/watch?v=abc123');
await tab.evaluate(bundle);
await tab.evaluate(() => window.__recallLoop.start());
await tab.waitForFunction(() => window.__recallLoop.state.phase === 'done', null, { timeout: 30_000 });
const r = await tab.evaluate(() => window.__recallLoop.state.result);
await browser.close();

const fail = (m) => { console.error('FAIL:', m, JSON.stringify(r, null, 1).slice(0, 1500)); process.exit(1); };
if (r.transcript.status !== 'ok') fail('transcript not ok');
if (r.transcript.source !== 'capture') fail(`expected capture route, got ${r.transcript.source}`);
if (!r.quiz || r.quiz.questions.length < 1) fail('no questions');
console.log(`ok: transcript via ${r.transcript.source}, ${r.transcript.segments} segments, ${r.quiz.questions.length} questions, topics ${r.quiz.topics.join(', ')}`);
