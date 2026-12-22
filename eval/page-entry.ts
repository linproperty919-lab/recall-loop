/**
 * Eval bundle: injected into a YouTube watch page (main world) by the eval driver.
 * Uses the exact same transcript + quiz code as the extension.
 *
 *   window.__recallLoop.start()  -> kicks off transcript + quiz in the background
 *   window.__recallLoop.state    -> { phase, progress, result? }
 */
import { aiAvailability, createModel } from '../src/lib/ai';
import { generateQuiz } from '../src/lib/quiz';
import { SYSTEM_PROMPT } from '../src/lib/schema';
import { estimateTokens, fullText } from '../src/lib/transcript';
import { getTranscript, installCapture } from '../src/lib/youtube';
import { runExtras, type Extras } from './extras';

export interface EvalRecord {
  videoId: string;
  url: string;
  startedAt: string;
  availability: string;
  transcript:
    | { status: 'ok'; source: string; lang: string; kind: string; segments: number; chars: number; estTokens: number; ms: number; text: string }
    | { status: 'none' | 'error'; reason: string; ms: number };
  meta?: { title: string; channel: string; lengthSeconds: number };
  quiz?: Awaited<ReturnType<typeof generateQuiz>>;
  /** v2 checks: fresh questions per level, grader accuracy, Feynman coverage. */
  extras?: Extras;
  error?: string;
  totalMs: number;
}

const state: { phase: string; progress: string; result?: EvalRecord } = { phase: 'idle', progress: '' };

async function run(opts: { extras?: boolean }): Promise<EvalRecord> {
  const t0 = Date.now();
  const rec: EvalRecord = {
    videoId: new URL(location.href).searchParams.get('v') ?? '',
    url: location.href,
    startedAt: new Date().toISOString(),
    availability: await aiAvailability(),
    transcript: { status: 'error', reason: 'not started', ms: 0 },
    totalMs: 0,
  };
  state.phase = 'transcript';
  const tt = Date.now();
  const tr = await getTranscript(45_000);
  if (tr.meta) rec.meta = { title: tr.meta.title, channel: tr.meta.channel, lengthSeconds: tr.meta.lengthSeconds };
  if (tr.status !== 'ok') {
    rec.transcript = { status: tr.status, reason: tr.reason, ms: Date.now() - tt };
    return rec;
  }
  const text = fullText(tr.transcript.segments);
  rec.transcript = {
    status: 'ok',
    source: tr.transcript.source,
    lang: tr.transcript.lang,
    kind: tr.transcript.kind,
    segments: tr.transcript.segments.length,
    chars: text.length,
    estTokens: estimateTokens(text),
    ms: Date.now() - tt,
    text,
  };
  if (rec.availability !== 'available') return rec;
  state.phase = 'quiz';
  const model = await createModel({ system: SYSTEM_PROMPT });
  try {
    rec.quiz = await generateQuiz(
      model,
      { videoId: rec.videoId, title: tr.meta.title, channel: tr.meta.channel, lengthSeconds: tr.meta.lengthSeconds, text },
      { onProgress: (d, t, label) => (state.progress = `${d}/${t} ${label}`) },
    );
    if (opts.extras !== false && rec.quiz.questions.length) {
      state.phase = 'extras';
      const judge = await createModel({ system: SYSTEM_PROMPT, temperature: 0.1, topK: 1 });
      try {
        rec.extras = await runExtras(model, judge, { videoId: rec.videoId, title: tr.meta.title, questions: rec.quiz.questions }, text, (s) => (state.progress = s));
      } finally {
        judge.destroy();
      }
    }
  } finally {
    model.destroy();
  }
  return rec;
}

const api = {
  state,
  start(opts: { extras?: boolean } = {}) {
    if (state.phase !== 'idle' && state.phase !== 'done') return 'already running';
    state.phase = 'starting';
    state.result = undefined;
    const t0 = Date.now();
    run(opts)
      .then((r) => (state.result = r))
      .catch((e) => {
        state.result = {
          videoId: new URL(location.href).searchParams.get('v') ?? '',
          url: location.href,
          startedAt: new Date(t0).toISOString(),
          availability: 'unknown',
          transcript: { status: 'error', reason: 'crashed', ms: 0 },
          error: `${(e as Error)?.name}: ${(e as Error)?.message ?? String(e)}`,
          totalMs: 0,
        };
      })
      .finally(() => {
        if (state.result) state.result.totalMs = Date.now() - t0;
        state.phase = 'done';
      });
    return 'started';
  },
};

installCapture();
(window as unknown as { __recallLoop: typeof api }).__recallLoop = api;
