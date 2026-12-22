/**
 * Checks on what Nano returns. Every question must be well-formed and quote the transcript;
 * anything that fails is dropped (and counted, so the eval can show why).
 */

export interface RawQuestion {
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
  | 'sponsor';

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
  private readonly grams: Set<string>;
  constructor(text: string) {
    this.norm = normalize(text);
    this.grams = new Set(trigrams(this.norm.split(' ')));
  }
  /**
   * True if the quote is on the page: an exact (normalized) match, or at least 60% of its
   * word trigrams appear (auto captions and a small model's copying both blur exact wording).
   */
  has(quote: string): boolean {
    const q = normalize(quote);
    const words = q.split(' ').filter(Boolean);
    if (words.length < 4) return false;
    if (this.norm.includes(q)) return true;
    const grams = trigrams(words);
    const hit = grams.filter((g) => this.grams.has(g)).length;
    return hit / grams.length >= 0.6;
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
    q.wrong.length === 3 &&
    q.wrong.every((w) => typeof w === 'string')
  );
}

const BANNED = /\b(all|none|both) of the above\b/i;
/** Ad reads and channel plugs: never quiz people on these. */
const SPONSOR = /\b(sponsor(ed|s)?|promo code|discount|free trial|sign up|signing up|subscription|subscribe|patreon|merch|link in the description|\w+\.(com|org|io)\b)/i;

/** Why a question should be dropped, or null if it is fine. */
export function checkQuestion(q: unknown, index: QuoteIndex): DropReason | null {
  if (!isRawQuestion(q)) return 'malformed';
  const options = [q.answer, ...q.wrong].map((o) => o.trim());
  if (q.question.trim().length < 10 || q.question.length > 300) return 'bad-length';
  if (options.some((o) => o.length === 0 || o.length > 200)) return 'bad-length';
  if (options.some((o) => BANNED.test(o))) return 'banned-option';
  // Same words in a different order ("A and B" vs "B and A") count as duplicates too.
  if (new Set(options.map((o) => normalize(o).split(' ').sort().join(' '))).size !== 4) return 'duplicate-options';
  if (SPONSOR.test(`${q.question} ${q.answer} ${q.quote}`)) return 'sponsor';
  if (!index.has(q.quote)) return 'quote-not-found';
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
    .replace(/,?\s*(according to|as (described|explained|mentioned|stated) (in|by)|in the context of) (the )?(video|speaker|transcript|this part|narrator|presenter)('s [a-z]+)?,?/gi, '')
    .replace(/\s+([?.!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}
