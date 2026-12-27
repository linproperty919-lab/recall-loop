/**
 * Review time: a fresh question about each due idea, harder as the idea is mastered.
 *   box 0-1  multiple choice (recognition, a new angle each time)
 *   box 2    short typed answer (recall: the generation effect)
 *   box 3    explain why/how in your own words (elaboration)
 *   box 4+   apply it to a new situation, or connect it to an idea from another video
 * Falls back to the question saved at the first quiz if Nano is unavailable or misbehaves.
 */
import type { Model } from './ai';
import type { Question } from './quiz';
import { ANGLES, GRADE_SCHEMA, MCQ_SCHEMA, OPEN_SCHEMA, SAME_SCHEMA, freshPrompt, gradePrompt, samePointPrompt, type Format } from './schema';
import type { Card } from './srs';
import { QuoteIndex, checkShape, contentWords, parseJson, pickDistractors, sameAnswer, similarity, tidyExplanation, tidyQuestion } from './verify';
import { fixDistractors, shuffle, stripEnumerator } from './quiz';

export interface Idea {
  id: string;
  videoId: string;
  title: string;
  statement: string;
  quote: string;
  /** The first-quiz question for this idea: the fallback. */
  original: Question;
}

export type ReviewItem =
  | {
      kind: 'choice';
      format: 'mcq' | 'apply';
      ideaId: string;
      question: string;
      options: string[];
      answerIndex: number;
      explanation: string;
      quote: string;
      fresh: boolean;
    }
  | {
      kind: 'open';
      format: 'short' | 'explain' | 'connect';
      ideaId: string;
      question: string;
      reference: string;
      quote: string;
    };

export type Verdict = 'correct' | 'partly' | 'incorrect';

export const FORMAT_LABEL: Record<Format, string> = {
  mcq: 'Multiple choice',
  apply: 'Apply it',
  short: 'Type the answer',
  explain: 'Explain it',
  connect: 'Connect ideas',
};

export function formatFor(card: Card, canConnect: boolean): Format {
  if (card.box <= 1) return 'mcq';
  if (card.box === 2) return 'short';
  if (card.box === 3) return 'explain';
  return canConnect && card.reps % 2 === 0 ? 'connect' : 'apply';
}

export function angleFor(card: Card): string {
  return ANGLES[card.reps % ANGLES.length]!;
}

/** ~`chars` of transcript around the quote, so Nano has context for a new angle. */
export function contextAround(transcript: string | undefined, quote: string, chars = 1600): string {
  if (!transcript) return quote;
  const m = new QuoteIndex(transcript).match(quote);
  const at = m.text ? transcript.indexOf(m.text) : -1;
  if (at < 0) return quote;
  const start = Math.max(0, at - Math.floor((chars - m.text.length) / 2));
  return transcript.slice(start, start + chars);
}

export function fallbackItem(idea: Idea): ReviewItem {
  const q = idea.original;
  return { kind: 'choice', format: 'mcq', ideaId: idea.id, question: q.question, options: q.options, answerIndex: q.answerIndex, explanation: q.explanation, quote: q.quote, fresh: false };
}

export interface FreshInput {
  card: Card;
  idea: Idea;
  transcript?: string;
  other?: Idea;
  random?: () => number;
  signal?: AbortSignal;
}

export async function freshItem(model: Model, input: FreshInput): Promise<ReviewItem> {
  const { card, idea } = input;
  const format = formatFor(card, !!input.other);
  const prompt = freshPrompt(format, {
    title: idea.title,
    idea: idea.statement,
    quote: idea.quote,
    context: contextAround(input.transcript, idea.quote),
    previous: card.asked ?? [idea.original.question],
    angle: angleFor(card),
    other: input.other ? { title: input.other.title, idea: input.other.statement } : undefined,
  });
  try {
    if (format === 'mcq' || format === 'apply') {
      const raw = parseJson(await model.ask(prompt, MCQ_SCHEMA, input.signal)) as { question: string; answer: string; wrong: string[]; explanation: string };
      if (!raw || typeof raw.question !== 'string' || typeof raw.answer !== 'string' || !Array.isArray(raw.wrong) || raw.wrong.length < 3 || checkShape(raw)) return fallbackItem(idea);
      const correct = stripEnumerator(raw.answer.trim());
      const better = await fixDistractors(model, raw, input.signal);
      const options = shuffle([correct, ...pickDistractors(correct, better ?? raw.wrong).map((w) => stripEnumerator(String(w).trim()))], input.random);
      return {
        kind: 'choice',
        format,
        ideaId: idea.id,
        question: tidyQuestion(raw.question),
        options,
        answerIndex: options.indexOf(correct),
        explanation: tidyExplanation(String(raw.explanation ?? '')),
        quote: idea.quote,
        fresh: true,
      };
    }
    const raw = parseJson(await model.ask(prompt, OPEN_SCHEMA, input.signal)) as { question: string; answer: string };
    if (!raw || typeof raw.question !== 'string' || typeof raw.answer !== 'string' || raw.question.trim().length < 10) return fallbackItem(idea);
    return { kind: 'open', format, ideaId: idea.id, question: tidyQuestion(raw.question), reference: raw.answer.trim(), quote: idea.quote };
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    return fallbackItem(idea);
  }
}

/** Grade a typed answer. Empty or "I don't know" never calls the model. */
export async function gradeAnswer(
  model: Model,
  p: { idea: string; quote: string; question: string; reference: string; answer: string },
  signal?: AbortSignal,
): Promise<{ verdict: Verdict; feedback: string }> {
  const answer = p.answer.trim();
  if (!answer || /^(i )?(don'?t|do not) know\.?$|^idk$|^\?+$/i.test(answer)) {
    return { verdict: 'incorrect', feedback: 'No worries. Read the answer below; it comes back tomorrow.' };
  }
  if (sameAnswer(answer, p.reference)) return { verdict: 'correct', feedback: 'Exactly right.' };
  try {
    const raw = parseJson(await model.ask(gradePrompt({ ...p, answer }), GRADE_SCHEMA, signal)) as { verdict?: string; feedback?: string };
    let verdict: Verdict = raw.verdict === 'correct' || raw.verdict === 'partly' ? raw.verdict : 'incorrect';
    let feedback = typeof raw.feedback === 'string' ? raw.feedback.trim() : '';
    // Nano is lenient: in the real-Nano eval it passed answers that share nothing with the model
    // answer (a different idea from the same video). Without a single shared word, call it partly
    // right and let the learner overrule with "I was right".
    if (verdict === 'correct' && !sharesWords(answer, `${p.reference} ${p.idea}`)) {
      verdict = 'partly';
      feedback = MISMATCH;
    } else if (verdict === 'correct' && similarity(answer, p.reference) < 0.6) {
      // Shared words aren't enough (real-Nano eval: "He skipped college entirely" passed for "dropped
      // out of college"). Ask a narrower yes/no question before calling it right.
      try {
        const check = parseJson(await model.ask(samePointPrompt({ question: p.question, reference: p.reference, answer }), SAME_SCHEMA, signal)) as { same?: unknown };
        if (check?.same === false) {
          verdict = 'partly';
          feedback = MISMATCH;
        }
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') throw e;
      }
    }
    return { verdict, feedback };
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    return { verdict: 'partly', feedback: "I couldn't check this one automatically. Compare with the answer below and mark it yourself." };
  }
}

const MISMATCH = "This may be true, but it doesn't match the answer below. If it says the same thing, tap \"I was right\".";

function sharesWords(answer: string, reference: string): boolean {
  const ref = new Set(contentWords(reference));
  return contentWords(answer).some((w) => ref.has(w));
}

/** Ideas for a saved video (older entries derive them from their questions). */
export function ideasOf(video: { videoId: string; title: string; questions: Question[] }): Idea[] {
  return video.questions.map((q) => ({
    id: q.id,
    videoId: video.videoId,
    title: video.title,
    statement: q.idea || q.explanation,
    quote: q.quote,
    original: q,
  }));
}
