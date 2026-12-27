/**
 * Checks on what Nano returns. Every question must be well-formed and quote the transcript;
 * anything that fails is dropped (and counted, so the eval can show why).
 */

export interface RawQuestion {
  /** The key idea, one sentence (newer prompts). */
  idea?: string;
  question: string;
  answer: string;
  wrong: string[];
  explanation: string;
  quote: string;
}

export type DropReason =
  | 'malformed'
  | 'quote-not-found'
  | 'duplicate-options'
  | 'banned-option'
  | 'duplicate-question'
  | 'bad-length'
  | 'sponsor'
  | 'foreign-script';

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigrams(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 2 < words.length; i++) out.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  return out;
}

/** Index of a transcript for repeated quote lookups. */
export class QuoteIndex {
  private readonly norm: string;
  private readonly tokens: string[]; // original words, as shown to the user
  private readonly normTokens: string[]; // same positions, normalized ('' for punctuation)
  private readonly keep: number[]; // positions with a non-empty normalized token
  private readonly gramPos = new Map<string, number[]>(); // trigram -> index into `keep`

  constructor(text: string) {
    this.norm = normalize(text);
    this.tokens = text.split(/\s+/).filter(Boolean);
    this.normTokens = this.tokens.map((t) => normalize(t).replace(/ /g, ''));
    this.keep = this.normTokens.flatMap((t, i) => (t ? [i] : []));
    const w = this.keep.map((i) => this.normTokens[i]!);
    trigrams(w).forEach((g, i) => this.gramPos.set(g, [...(this.gramPos.get(g) ?? []), i]));
  }

  /**
   * The transcript passage that best matches a (possibly paraphrased) quote, and how well:
   * score = share of the quote's word trigrams found in that passage (1 = verbatim).
   */
  match(quote: string): { score: number; text: string } {
    const q = quote.split(/\s+/).map((t) => normalize(t).replace(/ /g, '')).filter(Boolean);
    if (q.length < 4) return { score: 0, text: '' };
    const grams = trigrams(q);
    const starts = new Set<number>();
    grams.forEach((g, o) => this.gramPos.get(g)?.forEach((p) => starts.add(Math.max(0, p - o))));
    let best = { score: 0, text: '' };
    const w = this.keep.map((i) => this.normTokens[i]!);
    for (const st of starts) {
      const span = w.slice(st, st + q.length + 3); // a little slack for inserted words
      const have = new Set(trigrams(span));
      const score = grams.filter((g) => have.has(g)).length / grams.length;
      if (score > best.score) {
        const from = this.keep[st]!;
        const to = this.keep[Math.min(st + q.length, this.keep.length) - 1]!;
        best = { score, text: this.tokens.slice(from, to + 1).join(' ') };
      }
    }
    return best;
  }

  /**
   * True if the quote is on the page: an exact (normalized) match, or at least 60% of its
   * word trigrams appear together (auto captions and a small model's copying both blur wording).
   */
  has(quote: string): boolean {
    const q = normalize(quote);
    if (q.split(' ').filter(Boolean).length < 4) return false;
    if (this.norm.includes(q)) return true;
    return this.match(quote).score >= 0.6;
  }

  /**
   * Swap a loosely copied quote for the real transcript words, so what we show is verbatim.
   * Returns null if nothing in the transcript is close enough (under 40% trigram overlap).
   */
  repair(quote: string): string | null {
    if (this.norm.includes(normalize(quote)) && normalize(quote).split(' ').length >= 4) return quote;
    const m = this.match(quote);
    return m.score >= 0.4 ? m.text : null;
  }
}

/** Shape check for one item of the model's reply. */
export function isRawQuestion(x: unknown): x is RawQuestion {
  const q = x as RawQuestion;
  return (
    !!q &&
    typeof q.question === 'string' &&
    typeof q.answer === 'string' &&
    typeof q.explanation === 'string' &&
    typeof q.quote === 'string' &&
    Array.isArray(q.wrong) &&
    q.wrong.length >= 3 &&
    q.wrong.every((w) => typeof w === 'string')
  );
}

const BANNED = /\b(all|none|both) of the above\b/i;
/** Ad reads and channel plugs: never quiz people on these. */
const SPONSOR = /\b(sponsor(ed|s)?|promo code|discount|free trial|sign up|signing up|subscription|subscribe|patreon|merch|link in the description|\w+\.(com|org|io)\b)/i;

/** Structure checks shared by first-quiz and review-time questions (no quote check). */
export function checkShape(q: { question: string; answer: string; wrong: string[] }): DropReason | null {
  const options = [q.answer, ...pickDistractors(q.answer, q.wrong)].map((o) => o.trim());
  if (q.question.trim().length < 10 || q.question.length > 400) return 'bad-length';
  if (options.some((o) => o.length === 0 || o.length > 200)) return 'bad-length';
  if (options.some((o) => BANNED.test(o))) return 'banned-option';
  // Same words in a different order ("A and B" vs "B and A") count as duplicates too.
  if (new Set(options.map((o) => normalize(o).split(' ').sort().join(' '))).size !== options.length) return 'duplicate-options';
  return null;
}

/** Why a question should be dropped, or null if it is fine. */
export function checkQuestion(q: unknown, index: QuoteIndex): DropReason | null {
  if (!isRawQuestion(q)) return 'malformed';
  const shape = checkShape(q);
  if (shape) return shape;
  if (SPONSOR.test(`${q.question} ${q.answer} ${q.quote}`)) return 'sponsor';
  if (!index.has(q.quote)) return 'quote-not-found';
  if ([q.question, q.answer, q.explanation, ...q.wrong].some((t) => foreignScript(t, q.quote))) return 'foreign-script';
  return null;
}

function wordSet(s: string): Set<string> {
  return new Set(normalize(s).split(' ').filter((w) => w.length > 2));
}

/** Jaccard similarity of content words; above ~0.7 two questions ask the same thing. */
export function similarity(a: string, b: string): number {
  const A = wordSet(a);
  const B = wordSet(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Pull JSON out of a reply even if the model wrapped it in a code fence. */
export function parseJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  return JSON.parse(trimmed);
}

/** Remove "according to the video/speaker/transcript" style phrasing the prompt asks the model to avoid. */
export function tidyQuestion(q: string): string {
  return q
    .replace(/,?\s*(according to|based on|as (described|explained|mentioned|stated|discussed) (in|by)|in the context of) (the |this )?(provided information|provided text|presented information|information presented|what was (discussed|said|explained)|information|video|speaker|transcript|text|passage|excerpt|talk|lecture|part|narrator|presenter|author|evidence presented)('s [a-z]+)?,?/gi, '')
    .replace(/,?\s*(as )?(presented|shown|described|explained|mentioned|discussed|covered|outlined|highlighted) in (the |this )(video|talk|lecture|transcript|clip)/gi, '')
    .replace(/,(['"’”])(?=\s*[?.!])/g, '$1')
    .replace(/\s+([?.!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

/** "The text says" -> "The video says": explanations are shown next to the video. */
export function tidyExplanation(e: string): string {
  return e
    .trim()
    .replace(/\b(the|this) (transcript|passage|text|provided information|information presented|information)\b/gi, (m) => (m[0] === m[0]!.toUpperCase() ? 'The video' : 'the video'));
}

/**
 * The right answer is much shorter or longer than every wrong one: a giveaway, even when the
 * longest option isn't the answer. (Nano sometimes writes full-sentence wrong answers for a
 * short right one.)
 */
export function lengthGiveaway(answer: string, wrong: string[]): boolean {
  const lens = wrong.map((w) => w.trim().length).filter((n) => n > 0);
  if (!lens.length) return false;
  const a = answer.trim().length;
  // 1.25: on 153 real-Nano questions the answer was the longest option 41% of the time (chance is 25%).
  return a < 0.65 * Math.min(...lens) || a > 1.25 * Math.max(...lens);
}

const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been being it its this that these those as into than then so such can will would should could may might do does did not no you your they their them we our he she his her what which who whom whose why how when where there here about over under more most less very just also only some any each other'.split(' '));

/** Content words, cut to a 5-letter stem so "sleep" and "sleeping" match. */
export function contentWords(s: string): string[] {
  return normalize(s).split(' ').filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.slice(0, 5));
}

export type Giveaway = 'length' | 'only-number' | 'echoes-question' | 'twin-distractors' | 'dismissive-distractor';

/** Wrong answers that just deny the topic ("has no impact", "unrelated"): nobody half-remembering would pick them. */
const DISMISSIVE = /\b(no (real |significant )?(impact|effect|role|influence|relationship|connection|importance|bearing)|unrelated|irrelevant|unimportant|not important|nothing to do with|does(n't| not) matter|minimal importance)\b/i;

/**
 * Cheap tells that let someone pick the right answer without knowing it:
 *  - length: much shorter or longer than every wrong answer
 *  - only-number: the only option with a number in it
 *  - echoes-question: repeats a content word from the question that no wrong answer uses
 *  - twin-distractors: two wrong answers say nearly the same thing (so both must be wrong)
 */
export function giveaway(question: string, answer: string, wrong: string[]): Giveaway | null {
  if (lengthGiveaway(answer, wrong)) return 'length';
  const num = /\d/;
  if (num.test(answer) && !wrong.some((w) => num.test(w))) return 'only-number';
  const qWords = new Set(contentWords(question));
  const shared = (o: string) => contentWords(o).filter((w) => qWords.has(w));
  if (shared(answer).length && wrong.every((w) => !shared(w).length)) return 'echoes-question';
  for (let i = 0; i < wrong.length; i++)
    for (let j = i + 1; j < wrong.length; j++) if (similarity(wrong[i]!, wrong[j]!) >= 0.7) return 'twin-distractors';
  if (!DISMISSIVE.test(answer) && wrong.some((w) => DISMISSIVE.test(w))) return 'dismissive-distractor';
  return null;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

/** A typed answer that is the model answer, give or take an article, punctuation or a typo. */
export function sameAnswer(answer: string, reference: string): boolean {
  const clean = (x: string) => normalize(x).replace(/^(the|a|an) /, '');
  const a = clean(answer);
  const r = clean(reference);
  if (!a || !r) return false;
  if (a === r) return true;
  return r.length >= 5 && editDistance(a, r) <= Math.floor(r.length / 8);
}

/**
 * Keep the 3 wrong answers closest in length to the right one, so "pick the longest option"
 * stops working as a trick. The model writes 4 to choose from.
 */
export function pickDistractors(answer: string, wrong: string[]): string[] {
  const len = answer.trim().length;
  return wrong
    .map((w, i) => ({ w, i, d: Math.abs(w.trim().length - len) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.w);
}

/** Writing systems Nano sometimes slips into English output (real-Nano eval: Chinese options, a Cyrillic word). */
const SCRIPTS: Array<[string, RegExp]> = [
  ['cyrillic', /[\u0400-\u04FF]/],
  ['greek', /[\u0370-\u03FF]/],
  ['cjk', /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/],
  ['hangul', /[\uAC00-\uD7AF]/],
  ['arabic', /[\u0600-\u06FF]/],
  ['hebrew', /[\u0590-\u05FF]/],
  ['devanagari', /[\u0900-\u097F]/],
  ['thai', /[\u0E00-\u0E7F]/],
];

/** True if `text` uses a writing system that `reference` does not (accented Latin is fine). */
export function foreignScript(text: string, reference: string): boolean {
  return SCRIPTS.some(([, re]) => re.test(text) && !re.test(reference));
}
