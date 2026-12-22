/**
 * v2 eval checks, run after the first quiz on each video:
 *  - fresh: a new question per level (mcq, short, explain, apply) for the first 2 ideas
 *  - grader: Nano grades synthetic answers whose right verdict we know
 *  - feynman: an explanation built from 2 of the key ideas; did Nano see exactly those?
 */
import type { Model } from '../src/lib/ai';
import { checkExplanation } from '../src/lib/feynman';
import type { Question } from '../src/lib/quiz';
import { freshItem, gradeAnswer, ideasOf, type Idea, type ReviewItem, type Verdict } from '../src/lib/review';
import { newCard, type Card } from '../src/lib/srs';

export interface FreshCheck {
  ideaId: string;
  box: number;
  item: ReviewItem;
  ms: number;
}

export interface GradeCheck {
  ideaId: string;
  question: string;
  reference: string;
  kind: 'correct' | 'partly' | 'wrong' | 'offtopic';
  answer: string;
  verdict: Verdict;
  feedback: string;
  ms: number;
}

export interface FeynmanCheck {
  explanation: string;
  expected: number[];
  covered: number[];
  partly: number[];
  mistakes: string[];
  followUp: string;
  ms: number;
}

export interface Extras {
  fresh: FreshCheck[];
  grader: GradeCheck[];
  feynman?: FeynmanCheck;
  errors: string[];
}

const BOXES = [0, 2, 3, 4];

function cardFor(idea: Idea, box: number): Card {
  return { ...newCard(idea.id, idea.videoId, true, 0), box, reps: box, asked: [idea.original.question] };
}

/** First ~half of the words: on the right track but incomplete. */
export function partial(text: string): string {
  const w = text.trim().split(/\s+/);
  return w.slice(0, Math.max(2, Math.ceil(w.length * 0.4))).join(' ');
}

export async function runExtras(model: Model, judge: Model, video: { videoId: string; title: string; questions: Question[] }, transcript: string, onProgress?: (s: string) => void): Promise<Extras> {
  const ideas = ideasOf(video);
  const out: Extras = { fresh: [], grader: [], errors: [] };
  const timed = async <T>(f: () => Promise<T>): Promise<[T, number]> => {
    const t = Date.now();
    const v = await f();
    return [v, Date.now() - t];
  };

  for (const idea of ideas.slice(0, 2)) {
    for (const box of BOXES) {
      onProgress?.(`fresh ${idea.id} box ${box}`);
      try {
        const [item, ms] = await timed(() => freshItem(model, { card: cardFor(idea, box), idea, transcript }));
        out.fresh.push({ ideaId: idea.id, box, item, ms });
      } catch (e) {
        out.errors.push(`fresh ${idea.id}/${box}: ${(e as Error).message}`);
      }
    }
  }

  // Grader: use the typed-answer item if we got one, else the original question.
  const other = ideas[ideas.length - 1];
  for (const idea of ideas.slice(0, 2)) {
    const open = out.fresh.find((f) => f.ideaId === idea.id && f.item.kind === 'open' && f.item.format === 'short')?.item;
    const question = open?.question ?? idea.original.question;
    const reference = open && open.kind === 'open' ? open.reference : idea.original.options[idea.original.answerIndex]!;
    const wrong = idea.original.options.find((_, j) => j !== idea.original.answerIndex) ?? 'I am not sure';
    const answers: Array<[GradeCheck['kind'], string]> = [
      ['correct', reference.toLowerCase().replace(/[.!]$/, '')],
      ['wrong', wrong],
    ];
    // A cut-off answer only makes sense when the model answer has a few words to cut.
    if (reference.trim().split(/\s+/).length >= 5) answers.splice(1, 0, ['partly', partial(reference)]);
    if (other && other.id !== idea.id) answers.push(['offtopic', other.statement]);
    for (const [kind, answer] of answers) {
      onProgress?.(`grade ${idea.id} ${kind}`);
      try {
        const [g, ms] = await timed(() => gradeAnswer(judge, { idea: idea.statement, quote: idea.quote, question, reference, answer }));
        out.grader.push({ ideaId: idea.id, question, reference, kind, answer, verdict: g.verdict, feedback: g.feedback, ms });
      } catch (e) {
        out.errors.push(`grade ${idea.id}/${kind}: ${(e as Error).message}`);
      }
    }
  }

  // Feynman: explain ideas 1 and 3 (if present) in plain words.
  if (ideas.length >= 3) {
    const pick = [0, 2];
    const explanation = `So the video is basically about ${video.title.replace(/[|].*$/, '').trim()}. ${pick.map((i) => ideas[i]!.statement).join(' Another point is that ')} That's the gist of it as I understood it.`;
    onProgress?.('feynman');
    try {
      const [r, ms] = await timed(() => checkExplanation(judge, { title: video.title, ideas, explanation }));
      out.feynman = { explanation, expected: pick, covered: r.covered, partly: r.partly, mistakes: r.mistakes, followUp: r.followUp, ms };
    } catch (e) {
      out.errors.push(`feynman: ${(e as Error).message}`);
    }
  }
  return out;
}
