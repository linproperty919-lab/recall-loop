/**
 * Transcript -> quiz pipeline. Talks to the model only through the `Model` interface,
 * so tests and the eval can swap in a fake.
 *
 * 1. Split the transcript into chunks that fit Nano's context window.
 * 2. Ask for questions per chunk (each with a supporting quote from that chunk).
 * 3. Drop anything malformed, unquoted or duplicated.
 * 4. Pick the target number, spread across the video; shuffle options locally
 *    (small models put the right answer first far too often).
 * 5. One more prompt for a one-line summary and 1-2 library topics.
 */
import type { Model } from './ai';
import { QUESTIONS_SCHEMA, TOPICS_SCHEMA, questionsPrompt, topicsPrompt, DISTRACTORS_SCHEMA, distractorsPrompt } from './schema';
import { chunkText, questionTarget } from './transcript';
import { QuoteIndex, checkQuestion, checkShape, foreignScript, giveaway, isRawQuestion, normalize, parseJson, pickDistractors, similarity, tidyExplanation, tidyQuestion, type DropReason, type RawQuestion } from './verify';

export interface Question {
  id: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  quote: string;
  /** The key idea this question tests; reviews ask fresh questions about it. */
  idea: string;
  /** Which transcript chunk it came from (0-based), roughly where in the video. */
  part: number;
}

export interface QuizInput {
  videoId: string;
  title: string;
  channel: string;
  lengthSeconds: number;
  text: string;
}

export interface QuizStats {
  chunks: number;
  chunkChars: number;
  target: number;
  generated: number;
  /** Quotes the model paraphrased that we swapped for the real transcript words. */
  repairedQuotes: number;
  /** Questions whose wrong answers were rewritten because of a length giveaway. */
  fixedDistractors?: number;
  dropped: Partial<Record<DropReason | 'chunk-failed', number>>;
  /** Prompt-size measurements per chunk (tokens), when the browser can count. */
  promptTokens: Array<number | undefined>;
  contextWindow: number | undefined;
  ms: { questions: number; topics: number; total: number };
  errors: string[];
}

export interface Quiz {
  questions: Question[];
  summary: string;
  topics: string[];
  stats: QuizStats;
}

export interface QuizOptions {
  existingTopics?: string[];
  onProgress?: (done: number, total: number, label: string) => void;
  signal?: AbortSignal;
  /** Deterministic shuffling for tests. */
  random?: () => number;
}

/** Characters per chunk for a given context window (tokens). Leaves room for instructions + output. */
export function chunkCharsFor(contextWindow: number | undefined): number {
  const cw = contextWindow ?? 6000;
  const tokens = Math.max(1000, Math.min(6000, (cw - 2000) * 0.8));
  return Math.floor(tokens * 4);
}

/**
 * Split into the fewest chunks that fit, all about the same size (so a sponsor read at the end
 * never ends up as its own tiny chunk with a full share of questions).
 */
export function balancedChunks(text: string, maxChars: number): string[] {
  const n = Math.max(1, Math.ceil(text.length / maxChars));
  if (n === 1) return [text];
  const chunks = chunkText(text, Math.min(maxChars, Math.ceil((text.length / n) * 1.08)));
  const last = chunks[chunks.length - 1]!;
  const prev = chunks[chunks.length - 2];
  if (prev !== undefined && last.length < (text.length / n) * 0.3 && prev.length + last.length + 1 <= maxChars) {
    chunks.splice(-2, 2, `${prev} ${last}`);
  }
  return chunks;
}

/** Questions to ask per chunk, in proportion to its length, plus one spare for drops. */
export function allocate(chunks: string[], target: number): number[] {
  const total = chunks.reduce((a, c) => a + c.length, 0) || 1;
  return chunks.map((c) => Math.min(8, Math.max(1, Math.ceil((target * c.length) / total)) + 1));
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function toQuestion(raw: RawQuestion, id: string, part: number, random: () => number): Question {
  const correct = stripEnumerator(raw.answer.trim());
  const options = shuffle([correct, ...pickDistractors(correct, raw.wrong).map((w) => stripEnumerator(w.trim()))], random);
  return {
    id,
    question: tidyQuestion(raw.question),
    options,
    answerIndex: options.indexOf(correct),
    explanation: tidyExplanation(raw.explanation),
    quote: raw.quote.trim(),
    idea: (typeof raw.idea === 'string' && raw.idea.trim()) || raw.explanation.trim(),
    part,
  };
}

/** "3. To fund…" / "B) To fund…" -> "To fund…" (list markers the model adds to options). */
export function stripEnumerator(s: string): string {
  return s.replace(/^\s*(?:\d{1,2}|[A-Da-d])[.)]\s+(?=\S)/, '');
}

/**
 * If the options give the answer away (length, the only number, echoing the question, twin wrong
 * answers), ask Nano once for better wrong answers.
 * Returns the new wrong answers, or null to keep the old ones (no giveaway, or no better).
 */
export async function fixDistractors(model: Model, raw: { question: string; answer: string; wrong: string[] }, signal?: AbortSignal): Promise<string[] | null> {
  if (!giveaway(raw.question, raw.answer, pickDistractors(raw.answer, raw.wrong))) return null;
  try {
    const reply = parseJson(await model.ask(distractorsPrompt(raw), DISTRACTORS_SCHEMA, signal)) as { wrong?: unknown };
    // Nano sometimes numbers the new wrong answers ("3. To ..."), which marks the unnumbered right one.
    const wrong = Array.isArray(reply?.wrong) ? reply.wrong.filter((w): w is string => typeof w === 'string' && !!w.trim()).map((w) => stripEnumerator(w.trim())) : [];
    if (wrong.length < 3) return null;
    if (wrong.some((w) => foreignScript(w, `${raw.question} ${raw.answer}`))) return null;
    if (wrong.some((w) => normalize(w) === normalize(raw.answer))) return null;
    if (giveaway(raw.question, raw.answer, pickDistractors(raw.answer, wrong))) return null;
    if (checkShape({ ...raw, wrong })) return null;
    return wrong;
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    return null;
  }
}

/** Questions that lean on the source ("the speaker", "this video") instead of standing alone. */
export function mentionsSource(question: string): boolean {
  return /\b(the|this) (speaker|presenter|narrator|video|talk|lecture|transcript|clip|passage)\b/i.test(question);
}

/** Round-robin across chunks so the quiz covers the whole video, not just the start. */
export function pickSpread<T extends { part: number }>(items: T[], n: number): T[] {
  const byPart = new Map<number, T[]>();
  for (const it of items) byPart.set(it.part, [...(byPart.get(it.part) ?? []), it]);
  const parts = [...byPart.keys()].sort((a, b) => a - b);
  const out: T[] = [];
  while (out.length < n && parts.some((p) => byPart.get(p)!.length)) {
    for (const p of parts) {
      const next = byPart.get(p)!.shift();
      if (next && out.length < n) out.push(next);
    }
  }
  return out.sort((a, b) => a.part - b.part);
}

export function normalizeTopic(t: string): string {
  const s = t.trim().replace(/[.#"]/g, '').replace(/\s+/g, ' ');
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** Map AI topics onto existing library topics (case-insensitive), so categories don't fragment. */
export function mergeTopics(topics: string[], existing: string[]): string[] {
  const out: string[] = [];
  for (const t of topics.map(normalizeTopic).filter(Boolean)) {
    const match = existing.find((e) => e.toLowerCase() === t.toLowerCase());
    const pick = match ?? t;
    if (!out.some((o) => o.toLowerCase() === pick.toLowerCase())) out.push(pick);
  }
  return out.slice(0, 2);
}

export async function generateQuiz(model: Model, input: QuizInput, opts: QuizOptions = {}): Promise<Quiz> {
  const t0 = Date.now();
  const random = opts.random ?? Math.random;
  const chunkChars = chunkCharsFor(model.contextWindow);
  const chunks = balancedChunks(input.text, chunkChars);
  const target = questionTarget(input.lengthSeconds, input.text.length);
  const counts = allocate(chunks, target);
  const stats: QuizStats = {
    chunks: chunks.length,
    chunkChars,
    target,
    generated: 0,
    repairedQuotes: 0,
    fixedDistractors: 0,
    dropped: {},
    promptTokens: [],
    contextWindow: model.contextWindow,
    ms: { questions: 0, topics: 0, total: 0 },
    errors: [],
  };
  const drop = (r: DropReason | 'chunk-failed') => (stats.dropped[r] = (stats.dropped[r] ?? 0) + 1);
  const total = chunks.length + 1;

  const kept: Question[] = [];
  /** Verify, de-duplicate and polish one chunk's questions; returns how many were kept. */
  const take = async (items: unknown[], index: QuoteIndex, part: number): Promise<number> => {
    let n = 0;
    for (const item of items) {
      stats.generated++;
      // Small models paraphrase their quotes; show the real transcript words instead.
      if (isRawQuestion(item)) {
        const fixed = index.repair(item.quote);
        if (fixed && fixed !== item.quote) {
          item.quote = fixed;
          stats.repairedQuotes++;
        }
      }
      const reason = checkQuestion(item, index);
      if (reason) {
        drop(reason);
        continue;
      }
      const raw = item as RawQuestion;
      if (kept.some((k) => similarity(k.question, raw.question) > 0.7 || normalize(k.quote) === normalize(raw.quote))) {
        drop('duplicate-question');
        continue;
      }
      const better = await fixDistractors(model, raw, opts.signal);
      if (better) {
        raw.wrong = better;
        stats.fixedDistractors = (stats.fixedDistractors ?? 0) + 1;
      }
      kept.push(toQuestion(raw, `${input.videoId}:${kept.length}`, part, random));
      n++;
    }
    return n;
  };
  for (let i = 0; i < chunks.length; i++) {
    opts.onProgress?.(i, total, `Writing questions (${i + 1}/${chunks.length})`);
    const text = chunks[i]!;
    const prompt = questionsPrompt({ title: input.title, part: i + 1, parts: chunks.length, text, count: counts[i]! });
    stats.promptTokens.push(await model.measure(prompt));
    let items: unknown[] = [];
    let hitLimit = false;
    const ask = async (p: string) => {
      const reply = parseJson(await model.ask(p, QUESTIONS_SCHEMA, opts.signal)) as { questions?: unknown[] };
      return Array.isArray(reply?.questions) ? reply.questions : [];
    };
    try {
      try {
        items = await ask(prompt);
      } catch (e) {
        // Nano's reply can run past its output limit on long, dense chunks (real-Nano eval: "The
        // essence of calculus" lost every question). Ask once more for half as many.
        if ((e as Error)?.name !== 'QuotaExceededError' || counts[i]! < 2) throw e;
        hitLimit = true;
        stats.errors.push(`chunk ${i + 1}: output limit, retried with ${Math.ceil(counts[i]! / 2)} questions`);
        items = await ask(questionsPrompt({ title: input.title, part: i + 1, parts: chunks.length, text, count: Math.ceil(counts[i]! / 2) }));
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      drop('chunk-failed');
      stats.errors.push(`chunk ${i + 1}: ${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? String(e)}`.trim());
      continue;
    }
    const index = new QuoteIndex(text);
    let keptHere = await take(items, index, i);
    // Nano sometimes misquotes a whole chunk (real-Nano eval: 7 of 7 quotes not found, and an
    // immediate rerun kept 6 of 6), or writes far fewer questions than asked. Ask once more.
    const want = counts[i]!;
    if (!hitLimit && keptHere < Math.ceil(want / 2)) {
      const more = want - keptHere;
      stats.errors.push(`chunk ${i + 1}: kept ${keptHere} of ${want}, asked again`);
      try {
        const again = await ask(questionsPrompt({ title: input.title, part: i + 1, parts: chunks.length, text, count: more, retry: true }));
        keptHere += await take(again, index, i);
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') throw e;
        stats.errors.push(`chunk ${i + 1} retry: ${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? String(e)}`.trim());
      }
    }
  }
  stats.ms.questions = Date.now() - t0;
  // Nano often writes "the speaker" or "the video" despite the prompt; when there are spares, leave
  // those out first (real-Nano eval: 4 of 7 questions on one talk). Keep the transcript order.
  const preferred = [...kept].sort((a, b) => Number(mentionsSource(a.question)) - Number(mentionsSource(b.question)));
  const picked = new Set(pickSpread(preferred, target));
  const questions = kept.filter((q) => picked.has(q)).map((q, i) => ({ ...q, id: `${input.videoId}:${i}` }));

  opts.onProgress?.(chunks.length, total, 'Sorting into topics');
  const t1 = Date.now();
  let summary = '';
  let topics: string[] = [];
  if (questions.length) {
    try {
      const points = questions.map((q) => `${q.question} ${q.options[q.answerIndex]}`);
      const reply = parseJson(
        await model.ask(
          topicsPrompt({ title: input.title, channel: input.channel, points, existing: opts.existingTopics ?? [] }),
          TOPICS_SCHEMA,
          opts.signal,
        ),
      ) as { summary?: unknown; topics?: unknown };
      summary = typeof reply.summary === 'string' ? reply.summary.trim() : '';
      topics = Array.isArray(reply.topics) ? mergeTopics(reply.topics.filter((t): t is string => typeof t === 'string'), opts.existingTopics ?? []) : [];
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      stats.errors.push(`topics: ${(e as Error)?.message ?? String(e)}`);
    }
  }
  stats.ms.topics = Date.now() - t1;
  stats.ms.total = Date.now() - t0;
  opts.onProgress?.(total, total, 'Done');
  return { questions, summary, topics: topics.length ? topics : ['Uncategorized'], stats };
}
