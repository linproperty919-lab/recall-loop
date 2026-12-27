/**
 * Side panel: review the current video, run due reviews, browse the library.
 * Gemini Nano runs here (an extension page), not in the YouTube tab.
 */
import { aiAvailability, type AiAvailability } from '@/lib/ai';
import { clear, dueLabel, h } from '@/lib/dom';
import type { GetTranscriptReply, GetVideoReply } from '@/lib/messages';
import { planSession, recapLine, weekRecap } from '@/lib/plan';
import { generateQuiz } from '@/lib/quiz';
import { ideasOf } from '@/lib/review';
import { mastery, nextDue, streak, type Card } from '@/lib/srs';
import {
  allTopics,
  answeredToday,
  deleteVideo,
  dueQuestions,
  getCards,
  getSessions,
  getSettings,
  getVideo,
  getVideos,
  saveFirstQuiz,
  saveTranscript,
  type VideoEntry,
} from '@/lib/storage';
import { fullText, timeMarks } from '@/lib/transcript';
import { showFeynman } from './feynman-view';
import { renderSettings } from './settings-view';
import { startSession } from './session';
import { app, getModel, nav, ui } from './ui';
const navHome = document.getElementById('nav-home')!;
const navLibrary = document.getElementById('nav-library')!;
const navSettings = document.getElementById('nav-settings')!;

type View = 'home' | 'library' | 'settings';
let view: View = 'home';

function setNav(v: View) {
  view = v;
  navHome.toggleAttribute('aria-current', v === 'home');
  navLibrary.toggleAttribute('aria-current', v === 'library');
  navSettings.toggleAttribute('aria-current', v === 'settings');
  if (v === 'home') navHome.setAttribute('aria-current', 'page');
  if (v === 'library') navLibrary.setAttribute('aria-current', 'page');
  if (v === 'settings') navSettings.setAttribute('aria-current', 'page');
}

navHome.addEventListener('click', () => {
  if (ui.busy && !ui.onResults && !confirmLeave()) return;
  ui.busy = false;
  setNav('home');
  renderHome();
});
navLibrary.addEventListener('click', () => {
  if (ui.busy && !ui.onResults && !confirmLeave()) return;
  ui.busy = false;
  setNav('library');
  renderLibrary();
});

navSettings.addEventListener('click', () => {
  if (ui.busy && !ui.onResults && !confirmLeave()) return;
  ui.busy = false;
  setNav('settings');
  renderSettings();
});

function confirmLeave(): boolean {
  if (!window.confirm('Leave this quiz? Answers so far are kept for questions you finished.')) return false;
  ui.pending?.();
  return true;
}
// Closing the panel mid-question keeps an answer that was already shown.
addEventListener('pagehide', () => ui.pending?.());

// ---------- model ----------

function aiNotice(av: AiAvailability): HTMLElement | null {
  if (av === 'available') return null;
  if (av === 'unsupported')
    return h('div', { class: 'notice error' }, "Recall Loop needs Chrome's built-in AI (Gemini Nano), which this browser doesn't have. It needs desktop Chrome 138 or newer on Windows, Mac, Linux or a Chromebook Plus. If you have that, open chrome://on-device-internals to see why the model is off.");
  if (av === 'unavailable')
    return h('div', { class: 'notice error' }, "Gemini Nano can't run on this device. It needs 22 GB of free disk space and 16 GB of RAM or a GPU with more than 4 GB of memory.");
  const bar = h('div', { style: 'width:0%' });
  const btn = h('button', { class: 'primary' }, av === 'downloading' ? 'Downloading…' : 'Download Gemini Nano');
  const box = h(
    'div',
    { class: 'notice' },
    h('div', {}, 'Recall Loop writes your quizzes on this device with Gemini Nano. Chrome downloads the model once (about 4 GB, and it needs 22 GB of free disk space); after that nothing leaves your computer.'),
    h('div', { class: 'progress' }, bar),
    btn,
  );
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Downloading…';
    try {
      await getModel((f) => (bar.style.width = `${Math.round(f * 100)}%`));
      renderHome();
    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Try again';
      box.append(h('div', { class: 'small' }, `Download failed: ${(e as Error).message}`));
    }
  });
  return box;
}

// ---------- tabs ----------

// ?tab=<id> pins the panel to one tab (used by the smoke test, which opens the panel as a page).
const pinnedTab = Number(new URLSearchParams(location.search).get('tab')) || undefined;

async function activeTab() {
  if (pinnedTab) return browser.tabs.get(pinnedTab);
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function isShorts(url?: string): boolean {
  try {
    const u = new URL(url ?? '');
    return u.hostname === 'www.youtube.com' && (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/live/'));
  } catch {
    return false;
  }
}

function watchId(url?: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.hostname === 'www.youtube.com' && u.pathname === '/watch' ? u.searchParams.get('v') : null;
  } catch {
    return null;
  }
}

async function sendToTab<T>(tabId: number, msg: unknown): Promise<T | undefined> {
  try {
    return (await browser.tabs.sendMessage(tabId, msg)) as T;
  } catch {
    return undefined;
  }
}

// ---------- home ----------

// Several events (tab switch, URL change, storage change) can ask for a render at once. Each render
// builds off-screen and only the newest one is shown, and never over a running quiz.
let homeToken = 0;

async function renderHome() {
  if (ui.busy) return;
  const token = ++homeToken;
  const stale = () => ui.busy || view !== 'home' || token !== homeToken;
  const [av, tab, due, videos, cards, sessions, settings] = await Promise.all([
    aiAvailability(),
    activeTab(),
    dueQuestions(),
    getVideos(),
    getCards(),
    getSessions(),
    getSettings(),
  ]);
  if (stale()) return;
  const out = document.createDocumentFragment();
  const notice = aiNotice(av);
  if (notice) out.append(notice);
  const allCards = Object.values(cards);
  const empty = !Object.keys(videos).length;

  // Due reviews
  const next = nextDue(allCards);
  const dueBox = h('div', { class: 'card' });
  if (due.length) {
    dueBox.append(
      h('div', { class: 'big' }, String(due.length)),
      h('div', { class: 'muted' }, `idea${due.length === 1 ? '' : 's'} ready to review from ${new Set(due.map((d) => d.video.videoId)).size} video${new Set(due.map((d) => d.video.videoId)).size === 1 ? '' : 's'}. Each gets a new question.`),
      h('div', { style: 'margin-top:10px' }, h('button', { class: 'primary', onclick: () => startDueReview() }, due.length > settings.sessionSize ? `Start review (${settings.sessionSize} at a time)` : 'Start review')),
    );
  } else {
    dueBox.append(
      h('h2', {}, 'Nothing to review right now'),
      h('div', { class: 'muted' }, next ? `Next review ${dueLabel(next)}.` : 'Review a video and its questions come back here on a schedule.'),
    );
  }

  // This video
  const vid = watchId(tab?.url);
  const here = h('div', { class: 'card' });
  if (isShorts(tab?.url)) {
    here.append(h('h2', {}, 'Shorts and live streams aren’t supported'), h('div', { class: 'muted' }, 'Open a regular YouTube video with captions, then click "Review this video".'));
  } else if (!vid || !tab?.id) {
    here.append(
      h('h2', {}, 'Review a video'),
      h('div', { class: 'muted' }, empty
        ? 'Open a YouTube video that teaches something (English, with captions). Click "Review this video" here for a short quiz, and the ideas come back over the next weeks with a new question each time.'
        : 'Open a YouTube video, then come back here and click "Review this video".'),
    );
  } else {
    const entry = videos[vid];
    const info = await sendToTab<GetVideoReply>(tab.id, { type: 'getVideo' });
    if (stale()) return;
    const title = entry?.title ?? info?.meta?.title ?? tab.title?.replace(/ - YouTube$/, '') ?? 'This video';
    here.append(h('div', { class: 'small muted' }, 'This video'), h('h2', {}, title));
    if (entry) {
      const vc = allCards.filter((c) => c.videoId === vid);
      const vidDue = vc.some((c) => c.due <= Date.now());
      here.append(
        h('div', { class: 'muted small' }, `In your library · ${Math.round(mastery(vc) * 100)}% strong · next review ${dueLabel(nextDue(vc) ?? Date.now())}`),
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: due.length ? 'secondary' : 'primary', onclick: () => startDueReview(entry.videoId) }, vidDue ? 'Review this video now' : 'Practice this video'),
          h('button', { class: 'secondary', onclick: () => showFeynman(entry.videoId) }, 'Explain it back'),
          h('button', { class: 'secondary', onclick: () => showDetail(entry.videoId) }, 'Details'),
        ),
      );
      if (!vidDue) here.append(h('div', { class: 'small muted', style: 'margin-top:6px' }, "Practice doesn't change your review schedule."));
    } else if (!info) {
      here.append(h('div', { class: 'muted' }, 'Reload the YouTube tab so Recall Loop can read it (only needed once after installing).'));
    } else if (info.meta?.captions === false) {
      here.append(h('div', { class: 'muted' }, "This video has no captions, so there's no transcript to make a quiz from. Try a video with a CC button."));
    } else {
      const btn = h('button', { class: 'primary', disabled: av !== 'available' && av !== 'downloadable' && av !== 'downloading' }, 'Review this video');
      btn.addEventListener('click', () => reviewThisVideo(tab.id!));
      const mins = Math.ceil((info.meta?.lengthSeconds ?? 0) / 600);
      here.append(
        h('div', { class: 'muted small' }, `Writes a short quiz from the transcript, then brings the questions back over the next weeks.${mins >= 2 ? ` For a video this long it takes about ${mins} minutes.` : ''}`),
        h('div', { style: 'margin-top:10px' }, btn),
      );
    }
  }

  // A new user sees what to do first; the scoreboard only appears once there's something on it.
  if (empty) {
    out.append(here);
    if (due.length) out.append(dueBox);
  } else {
    out.append(dueBox, here);
    const days = sessions.filter((s) => s.total > 0).map((s) => s.at);
    const mastered = allCards.filter((c) => c.box >= 3).length;
    const today = answeredToday(sessions);
    const goalMet = today >= settings.dailyGoal;
    // One small scoreboard: streak, today's goal, and strong ideas; the weekly line sits under it.
    out.append(
      h('div', { class: 'card' },
        h('div', { class: 'stats' },
          h('div', {}, h('div', { class: 'big' }, String(streak(days))), h('div', { class: 'small muted' }, 'day streak')),
          h('div', {}, h('div', { class: 'big' }, `${today}/${settings.dailyGoal}${goalMet ? ' ✓' : ''}`), h('div', { class: 'small muted' }, 'reviews today')),
          h('div', {}, h('div', { class: 'big' }, `${mastered}/${allCards.length}`), h('div', { class: 'small muted' }, 'ideas strong')),
        ),
        h('div', { class: 'small muted', style: 'margin-top:8px;text-align:center' }, recapLine(weekRecap(sessions, allCards))),
      ),
    );
  }
  if (stale()) return;
  app.replaceChildren(out);
}

// ---------- generate ----------

async function reviewThisVideo(tabId: number) {
  ui.busy = true;
  clear(app);
  const label = h('div', { class: 'muted' }, 'Reading the transcript…');
  const bar = h('div', { style: 'width:5%' });
  const cancel = h('button', { class: 'secondary' }, 'Cancel');
  const controller = new AbortController();
  // Cancel goes back right away; the work in flight stops at its next step.
  cancel.addEventListener('click', () => {
    controller.abort();
    ui.busy = false;
    renderHome();
  });
  app.append(h('div', { class: 'card' }, h('h2', {}, 'Making your quiz'), label, h('div', { class: 'progress' }, bar), cancel));
  // Start Gemini Nano straight from the click: a first-time model download needs a recent user
  // click, and reading the transcript first can take long enough for that to expire.
  let downloading = false;
  const modelReady = getModel((f) => {
    downloading = true;
    label.textContent = `Downloading Gemini Nano… ${Math.round(f * 100)}%`;
  });
  modelReady.catch(() => {});

  const fail = (msg: string) => {
    ui.busy = false;
    clear(app);
    app.append(h('div', { class: 'notice error' }, msg), h('button', { class: 'secondary', onclick: () => renderHome() }, 'Back'));
  };

  try {
    const tr = await sendToTab<GetTranscriptReply>(tabId, { type: 'getTranscript' });
    if (controller.signal.aborted) return void ((ui.busy = false), renderHome());
    if (!tr) return fail('Could not reach the YouTube tab. Reload it and try again.');
    if (tr.status !== 'ok') return fail(tr.reason);
    const lang = tr.transcript.lang.toLowerCase();
    if (lang !== 'unknown' && !lang.startsWith('en'))
      return fail("Recall Loop works with English videos for now, and this video's captions are in another language.");

    if (!downloading) label.textContent = 'Starting Gemini Nano…';
    bar.style.width = '10%';
    const m = await modelReady;
    const existingTopics = await allTopics();
    const quiz = await generateQuiz(
      m,
      {
        videoId: tr.meta.videoId,
        title: tr.meta.title,
        channel: tr.meta.channel,
        lengthSeconds: tr.meta.lengthSeconds,
        text: fullText(tr.transcript.segments),
      },
      {
        existingTopics,
        signal: controller.signal,
        onProgress: (d, t, l) => {
          label.textContent = `${l}…`;
          bar.style.width = `${10 + Math.round((d / t) * 90)}%`;
        },
      },
    );
    if (controller.signal.aborted) return void ((ui.busy = false), renderHome());
    if (!quiz.questions.length) return fail("Gemini Nano couldn't write good questions for this video. It works best on videos that explain or teach something.");
    const entry: VideoEntry = {
      videoId: tr.meta.videoId,
      title: tr.meta.title,
      channel: tr.meta.channel,
      lengthSeconds: tr.meta.lengthSeconds,
      summary: quiz.summary,
      topics: quiz.topics,
      addedAt: Date.now(),
      questions: quiz.questions,
    };
    await saveFirstQuiz(entry, [], Date.now(), { log: false }); // keep it even if the quiz is abandoned; answers are saved one by one
    await saveTranscript(entry.videoId, fullText(tr.transcript.segments), timeMarks(tr.transcript.segments)); // for fresh questions later
    startSession({ kind: 'first', video: entry, entries: ideasOf(entry).map((idea) => ({ idea })) });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      ui.busy = false;
      return void renderHome();
    }
    fail(`Something went wrong: ${(e as Error)?.message ?? e}`);
  }
}

// ---------- sessions ----------

/** Due ideas, interleaved, in sessions of about `sessionSize`, with "keep going" for the rest. */
async function startDueReview(videoId?: string) {
  const [due, videos, settings] = await Promise.all([dueQuestions(Date.now(), videoId), getVideos(), getSettings()]);
  if (!due.length) return renderHome();
  const library = Object.values(videos);
  const plan = (items: typeof due) => planSession(items, library, videoId ? items.length : settings.sessionSize);
  const first = plan(due);
  let later = first.later;
  startSession({
    kind: 'review',
    entries: first.now,
    remaining: async () => {
      const next = { now: later.slice(0, settings.sessionSize), rest: later.slice(settings.sessionSize) };
      later = next.rest;
      return next.now;
    },
  });
}

// ---------- library ----------

async function renderLibrary() {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  if (view !== 'library' || ui.busy) return;
  clear(app);
  const list = Object.values(videos).sort((a, b) => b.addedAt - a.addedAt);
  if (!list.length) {
    app.append(h('div', { class: 'card' }, h('h2', {}, 'Your library is empty'), h('div', { class: 'muted' }, 'Videos you review show up here, sorted by topic.')));
    return;
  }
  const byTopic = new Map<string, VideoEntry[]>();
  for (const v of list) for (const t of v.topics.length ? v.topics : ['Uncategorized']) byTopic.set(t, [...(byTopic.get(t) ?? []), v]);
  const topics = [...byTopic.keys()].sort((a, b) => byTopic.get(b)!.length - byTopic.get(a)!.length || a.localeCompare(b));
  const all = Object.values(cards);
  for (const t of topics) {
    const vids = byTopic.get(t)!;
    const tc = all.filter((c) => vids.some((v) => v.videoId === c.videoId));
    app.append(
      h('details', { class: 'topic', open: true },
        h('summary', {}, `${t} `, h('span', { class: 'muted small' }, `${vids.length} video${vids.length === 1 ? '' : 's'} · ${Math.round(mastery(tc) * 100)}% strong`)),
        ...vids.map((v) => videoRow(v, all.filter((c) => c.videoId === v.videoId))),
      ),
    );
  }
}

function videoRow(v: VideoEntry, cards: Card[]): HTMLElement {
  const m = Math.round(mastery(cards) * 100);
  const nd = nextDue(cards);
  return h('button', { class: 'video', onclick: () => showDetail(v.videoId) },
    h('div', {}, h('strong', {}, v.title)),
    h('div', { class: 'small muted' }, `${v.channel} · ${cards.length} questions · ${m}% strong${nd ? ` · next ${dueLabel(nd)}` : ''}`),
    h('div', { class: 'bar' }, h('div', { style: `width:${m}%` })),
  );
}

const LEVEL = ['Level 1: pick the answer', 'Level 2: pick the answer', 'Level 3: type it', 'Level 4: explain it', 'Level 5: apply and connect', 'Level 6: apply and connect'];

async function showDetail(videoId: string) {
  const [v, cards] = await Promise.all([getVideo(videoId), getCards()]);
  if (!v) return renderLibrary();
  setNav('library');
  const vc = Object.values(cards).filter((c) => c.videoId === videoId);
  clear(app);
  app.append(
    h('button', { class: 'tab', onclick: () => renderLibrary() }, '← Library'),
    h('div', { class: 'card' },
      h('h2', {}, v.title),
      h('div', { class: 'small muted' }, v.channel),
      h('div', { style: 'margin:8px 0' }, ...v.topics.map((t) => h('span', { class: 'chip' }, t))),
      v.summary ? h('div', {}, v.summary) : null,
      h('div', { class: 'small muted', style: 'margin-top:8px' }, `${Math.round(mastery(vc) * 100)}% strong · next review ${dueLabel(nextDue(vc) ?? Date.now())}`),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'primary', onclick: () => startDueReview(v.videoId) }, 'Quiz me now'),
        h('button', { class: 'secondary', onclick: () => showFeynman(v.videoId) }, 'Explain it back'),
        h('a', { class: 'secondary', href: `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}`, target: '_blank', rel: 'noopener' }, 'Open video'),
        h('button', {
          class: 'secondary',
          onclick: async () => {
            if (!window.confirm(`Remove "${v.title}" and its questions from your library?`)) return;
            await deleteVideo(videoId);
            renderLibrary();
          },
        }, 'Remove'),
      ),
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'Key ideas'),
      h('ol', { class: 'qlist' }, ...ideasOf(v).map((idea) => {
        const c = vc.find((x) => x.id === idea.id);
        return h('li', {}, h('div', {}, idea.statement), h('div', { class: 'small muted' }, c ? `${LEVEL[Math.min(c.box, LEVEL.length - 1)]} · next ${dueLabel(c.due)}` : ''));
      })),
    ),
  );
}

// ---------- wiring ----------

browser.tabs.onActivated.addListener(() => view === 'home' && renderHome());
browser.tabs.onUpdated.addListener((_id, change) => change.url && view === 'home' && renderHome());
browser.runtime.onMessage.addListener((msg: { type?: string }) => {
  if (msg?.type === 'videoChanged' && view === 'home') renderHome();
});
browser.storage.onChanged.addListener(() => {
  if (ui.busy) return;
  if (view === 'home') renderHome();
  else if (view === 'library') renderLibrary();
});

nav.home = () => {
  setNav('home');
  renderHome();
};
nav.library = () => {
  setNav('library');
  renderLibrary();
};
nav.detail = (id) => showDetail(id);

const params = new URLSearchParams(location.search);
if (params.get('view') === 'review') startDueReview();
else renderHome();
