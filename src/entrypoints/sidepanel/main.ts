/**
 * Side panel: review the current video, run due reviews, browse the library.
 * Gemini Nano runs here (an extension page), not in the YouTube tab.
 */
import { aiAvailability, createModel, type AiAvailability, type Model } from '@/lib/ai';
import { clear, dueLabel, h } from '@/lib/dom';
import type { GetTranscriptReply, GetVideoReply } from '@/lib/messages';
import { generateQuiz, type Question } from '@/lib/quiz';
import { SYSTEM_PROMPT } from '@/lib/schema';
import { INTERVAL_DAYS, mastery, nextDue, streak, type Card } from '@/lib/srs';
import {
  allTopics,
  deleteVideo,
  dueQuestions,
  getCards,
  getSessions,
  getVideo,
  getVideos,
  saveFirstQuiz,
  saveReview,
  type Answer,
  type VideoEntry,
} from '@/lib/storage';
import { fullText } from '@/lib/transcript';

const app = document.getElementById('app')!;
const navHome = document.getElementById('nav-home')!;
const navLibrary = document.getElementById('nav-library')!;

type View = 'home' | 'library';
let view: View = 'home';
let busy = false; // true while generating, quizzing or showing results: don't re-render under the user
let onResults = false;
let model: Model | null = null;
let modelPromise: Promise<Model> | null = null;

function setNav(v: View) {
  view = v;
  navHome.toggleAttribute('aria-current', v === 'home');
  navLibrary.toggleAttribute('aria-current', v === 'library');
  if (v === 'home') navHome.setAttribute('aria-current', 'page');
  if (v === 'library') navLibrary.setAttribute('aria-current', 'page');
}

navHome.addEventListener('click', () => {
  if (busy && !onResults && !confirmLeave()) return;
  busy = false;
  setNav('home');
  renderHome();
});
navLibrary.addEventListener('click', () => {
  if (busy && !onResults && !confirmLeave()) return;
  busy = false;
  setNav('library');
  renderLibrary();
});

function confirmLeave(): boolean {
  return window.confirm('Leave this quiz? Answers so far are kept for questions you finished.');
}

// ---------- model ----------

async function getModel(onProgress?: (f: number) => void): Promise<Model> {
  if (model) return model;
  modelPromise ??= createModel({ system: SYSTEM_PROMPT, onDownloadProgress: onProgress }).then((m) => (model = m));
  try {
    return await modelPromise;
  } catch (e) {
    modelPromise = null;
    throw e;
  }
}

function aiNotice(av: AiAvailability): HTMLElement | null {
  if (av === 'available') return null;
  if (av === 'unsupported')
    return h('div', { class: 'notice error' }, "Recall Loop needs Chrome's built-in AI (Gemini Nano), which this browser doesn't have. It needs desktop Chrome 138 or newer.");
  if (av === 'unavailable')
    return h('div', { class: 'notice error' }, "Gemini Nano can't run on this device. It needs 22 GB of free disk space and 16 GB of RAM or a GPU with more than 4 GB of memory.");
  const bar = h('div', { style: 'width:0%' });
  const btn = h('button', { class: 'primary' }, av === 'downloading' ? 'Downloading…' : 'Download Gemini Nano');
  const box = h(
    'div',
    { class: 'notice' },
    h('div', {}, 'Recall Loop writes your quizzes on this device with Gemini Nano. Chrome downloads it once (a few GB); after that nothing leaves your computer.'),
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

async function renderHome() {
  if (busy) return;
  const [av, tab, due, videos, cards, sessions] = await Promise.all([
    aiAvailability(),
    activeTab(),
    dueQuestions(),
    getVideos(),
    getCards(),
    getSessions(),
  ]);
  if (busy || view !== 'home') return;
  clear(app);
  const notice = aiNotice(av);
  if (notice) app.append(notice);

  // Due reviews
  const allCards = Object.values(cards);
  const next = nextDue(allCards);
  const dueBox = h('div', { class: 'card' });
  if (due.length) {
    dueBox.append(
      h('div', { class: 'big' }, String(due.length)),
      h('div', { class: 'muted' }, `question${due.length === 1 ? '' : 's'} ready to review from ${new Set(due.map((d) => d.video.videoId)).size} video(s)`),
      h('div', { style: 'margin-top:10px' }, h('button', { class: 'primary', onclick: () => startReview(due.map((d) => ({ question: d.question, video: d.video })), 'review') }, 'Start review')),
    );
  } else {
    dueBox.append(
      h('h2', {}, 'Nothing to review right now'),
      h('div', { class: 'muted' }, next ? `Next review ${dueLabel(next)}.` : 'Review a video and its questions come back here on a schedule.'),
    );
  }
  app.append(dueBox);

  // This video
  const vid = watchId(tab?.url);
  const here = h('div', { class: 'card' });
  if (!vid || !tab?.id) {
    here.append(h('h2', {}, 'Review a video'), h('div', { class: 'muted' }, 'Open a YouTube video, then come back here and click "Review this video".'));
  } else {
    const entry = videos[vid];
    const info = await sendToTab<GetVideoReply>(tab.id, { type: 'getVideo' });
    const title = entry?.title ?? info?.meta?.title ?? tab.title?.replace(/ - YouTube$/, '') ?? 'This video';
    here.append(h('div', { class: 'small muted' }, 'This video'), h('h2', {}, title));
    if (entry) {
      const vc = allCards.filter((c) => c.videoId === vid);
      here.append(
        h('div', { class: 'muted small' }, `In your library · ${Math.round(mastery(vc) * 100)}% mastered · next review ${dueLabel(nextDue(vc) ?? Date.now())}`),
        h('div', { class: 'row', style: 'margin-top:10px' },
          h('button', { class: 'primary', onclick: () => startReview(entry.questions.map((q) => ({ question: q, video: entry })), 'review') }, 'Quiz me again'),
          h('button', { class: 'secondary', onclick: () => showDetail(entry.videoId) }, 'See questions'),
        ),
      );
    } else if (!info) {
      here.append(h('div', { class: 'muted' }, 'Reload the YouTube tab so Recall Loop can read it (only needed once after installing).'));
    } else {
      const btn = h('button', { class: 'primary', disabled: av !== 'available' && av !== 'downloadable' && av !== 'downloading' }, 'Review this video');
      btn.addEventListener('click', () => reviewThisVideo(tab.id!));
      here.append(h('div', { class: 'muted small' }, 'Writes a short quiz from the transcript, then brings the questions back over the next weeks.'), h('div', { style: 'margin-top:10px' }, btn));
    }
  }
  app.append(here);

  // Progress
  const days = sessions.filter((s) => s.total > 0).map((s) => s.at);
  const mastered = allCards.filter((c) => c.box >= 3).length;
  app.append(
    h('div', { class: 'card stats' },
      h('div', {}, h('div', { class: 'big' }, String(streak(days))), h('div', { class: 'small muted' }, 'day streak')),
      h('div', {}, h('div', { class: 'big' }, String(Object.keys(videos).length)), h('div', { class: 'small muted' }, 'videos')),
      h('div', {}, h('div', { class: 'big' }, `${mastered}/${allCards.length}`), h('div', { class: 'small muted' }, 'mastered')),
    ),
  );
}

// ---------- generate ----------

async function reviewThisVideo(tabId: number) {
  busy = true;
  clear(app);
  const label = h('div', { class: 'muted' }, 'Reading the transcript…');
  const bar = h('div', { style: 'width:5%' });
  const cancel = h('button', { class: 'secondary' }, 'Cancel');
  const controller = new AbortController();
  cancel.addEventListener('click', () => controller.abort());
  app.append(h('div', { class: 'card' }, h('h2', {}, 'Making your quiz'), label, h('div', { class: 'progress' }, bar), cancel));

  const fail = (msg: string) => {
    busy = false;
    clear(app);
    app.append(h('div', { class: 'notice error' }, msg), h('button', { class: 'secondary', onclick: () => renderHome() }, 'Back'));
  };

  try {
    const tr = await sendToTab<GetTranscriptReply>(tabId, { type: 'getTranscript' });
    if (controller.signal.aborted) return void (busy = false, renderHome());
    if (!tr) return fail('Could not reach the YouTube tab. Reload it and try again.');
    if (tr.status !== 'ok') return fail(tr.reason);

    label.textContent = 'Starting Gemini Nano…';
    bar.style.width = '10%';
    const m = await getModel((f) => (label.textContent = `Downloading Gemini Nano… ${Math.round(f * 100)}%`));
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
    await saveFirstQuiz(entry, []); // keep it even if the quiz is abandoned
    startReview(entry.questions.map((q) => ({ question: q, video: entry })), 'first', entry);
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      busy = false;
      return void renderHome();
    }
    fail(`Something went wrong: ${(e as Error)?.message ?? e}`);
  }
}

// ---------- quiz ----------

interface Item {
  question: Question;
  video: VideoEntry;
}

function startReview(items: Item[], kind: 'first' | 'review', entry?: VideoEntry) {
  busy = true;
  onResults = false;
  const queue = items.slice();
  const answers: Answer[] = [];
  const missed = new Set<string>();
  let i = 0;
  let relearn = false;

  const show = () => {
    if (i >= queue.length) {
      // Relearning: missed questions come back once at the end (the first answer is what counts).
      if (!relearn && missed.size) {
        relearn = true;
        queue.push(...items.filter((it) => missed.has(it.question.id)));
      } else return void finish();
    }
    const it = queue[i]!;
    const q = it.question;
    clear(app);
    const pct = Math.round((i / queue.length) * 100);
    const opts = h('div', { class: 'options' });
    const card = h(
      'div',
      { class: 'card' },
      h('div', { class: 'small muted' }, `${relearn && i >= items.length ? 'Try again · ' : ''}${Math.min(i + 1, queue.length)} of ${queue.length} · ${it.video.title}`),
      h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'question' }, q.question),
      opts,
    );
    const buttons = q.options.map((o, j) =>
      h('button', {
        class: 'option',
        onclick: () => {
          const correct = j === q.answerIndex;
          if (i < items.length) answers.push({ questionId: q.id, correct });
          if (!correct) missed.add(q.id);
          buttons.forEach((b, k) => {
            b.disabled = true;
            if (k === q.answerIndex) b.classList.add('correct');
            else if (k === j) b.classList.add('wrong');
          });
          card.append(
            h('div', { class: 'feedback' },
              h('strong', {}, correct ? 'Right. ' : 'Not quite. '),
              q.explanation,
              q.quote ? h('blockquote', {}, `“${q.quote}”`) : null,
            ),
            h('div', { style: 'margin-top:12px' }, h('button', { class: 'primary', onclick: () => { i++; show(); } }, i + 1 < queue.length ? 'Next' : 'Finish')),
          );
        },
      }, `${'ABCD'[j]}. ${o}`),
    );
    opts.append(...buttons);
    app.append(card);
  };

  const finish = async () => {
    const right = answers.filter((a) => a.correct).length;
    let detail: HTMLElement;
    if (kind === 'first' && entry) {
      await saveFirstQuiz(entry, answers);
      detail = h('div', { class: 'muted' }, `Saved to your library under ${entry.topics.join(' and ')}. These ${entry.questions.length} questions come back tomorrow, then less often each time you get them right.`);
    } else {
      const updated = await saveReview(answers);
      const up = updated.filter((c) => c.lastCorrect);
      const down = updated.length - up.length;
      const furthest = Math.max(0, ...up.map((c) => INTERVAL_DAYS[c.box]!));
      detail = h('div', { class: 'muted' },
        up.length ? `${up.length} moved up${furthest ? `, the longest now waits ${furthest} days` : ''}. ` : '',
        down ? `${down} missed, back tomorrow.` : 'Nothing missed.',
      );
    }
    const sessions = await getSessions();
    const st = streak(sessions.filter((s) => s.total > 0).map((s) => s.at));
    onResults = true;
    // Stay "busy" on the results screen so storage updates don't re-render over it.
    clear(app);
    app.append(
      h('div', { class: 'card' },
        h('div', { class: 'big' }, `${right} / ${answers.length}`),
        h('div', {}, scoreLine(right, answers.length)),
        h('div', { style: 'margin-top:8px' }, detail),
        h('div', { class: 'small muted', style: 'margin-top:8px' }, `Streak: ${st} day${st === 1 ? '' : 's'}.`),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('button', { class: 'primary', onclick: () => { busy = false; setNav('home'); renderHome(); } }, 'Done'),
          h('button', { class: 'secondary', onclick: () => { busy = false; setNav('library'); renderLibrary(); } }, 'Library'),
        ),
      ),
    );
  };

  show();
}

function scoreLine(right: number, total: number): string {
  if (!total) return 'No questions answered.';
  const r = right / total;
  if (r === 1) return 'Perfect. That one is sticking.';
  if (r >= 0.7) return 'Solid. The misses come back sooner so they catch up.';
  if (r >= 0.4) return 'Halfway there. Short reviews over the next few days will make the difference.';
  return "Tough one. That's normal right after a video; the spaced reviews are where it sticks.";
}

// ---------- library ----------

async function renderLibrary() {
  const [videos, cards] = await Promise.all([getVideos(), getCards()]);
  if (view !== 'library' || busy) return;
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
        h('summary', {}, `${t} `, h('span', { class: 'muted small' }, `${vids.length} video${vids.length === 1 ? '' : 's'} · ${Math.round(mastery(tc) * 100)}% mastered`)),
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
    h('div', { class: 'small muted' }, `${v.channel} · ${cards.length} questions · ${m}% mastered${nd ? ` · next ${dueLabel(nd)}` : ''}`),
    h('div', { class: 'bar' }, h('div', { style: `width:${m}%` })),
  );
}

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
      h('div', { class: 'small muted', style: 'margin-top:8px' }, `${Math.round(mastery(vc) * 100)}% mastered · next review ${dueLabel(nextDue(vc) ?? Date.now())}`),
      h('div', { class: 'row', style: 'margin-top:12px' },
        h('button', { class: 'primary', onclick: () => startReview(v.questions.map((q) => ({ question: q, video: v })), 'review') }, 'Quiz me now'),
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
      h('h2', {}, 'Questions'),
      h('ol', { class: 'qlist' }, ...v.questions.map((q) => {
        const c = vc.find((x) => x.id === q.id);
        return h('li', {}, h('div', {}, q.question), h('div', { class: 'small muted' }, `${q.options[q.answerIndex]}${c ? ` · next ${dueLabel(c.due)}` : ''}`));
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
  if (!busy) (view === 'home' ? renderHome() : renderLibrary());
});

const params = new URLSearchParams(location.search);
if (params.get('view') === 'review') {
  dueQuestions().then((due) => {
    if (due.length) startReview(due.map((d) => ({ question: d.question, video: d.video })), 'review');
    else renderHome();
  });
} else {
  renderHome();
}
