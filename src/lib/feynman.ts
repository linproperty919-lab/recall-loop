/** Feynman mode: explain the video in your own words; Nano checks it against the key ideas. */
import type { Model } from './ai';
import type { Idea } from './review';
import { FEYNMAN_SCHEMA, feynmanPrompt } from './schema';
import { parseJson } from './verify';

export interface FeynmanResult {
  /** Indexes into the ideas array (0-based). */
  covered: number[];
  partly: number[];
  missed: number[];
  mistakes: string[];
  jargon: string[];
  followUp: string;
  praise: string;
}

const strings = (x: unknown, max: number) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()).slice(0, max) : []);

/** Clean the model's reply: 1-based numbers -> 0-based, in range, no overlaps. */
export function normalizeFeynman(raw: unknown, n: number): FeynmanResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const nums = (x: unknown) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter((v) => Number.isInteger(v) && v >= 1 && v <= n).map((v) => v - 1))].sort((a, b) => a - b);
  const covered = nums(r.covered);
  const partly = nums(r.partly).filter((i) => !covered.includes(i));
  const missed = Array.from({ length: n }, (_, i) => i).filter((i) => !covered.includes(i) && !partly.includes(i));
  return {
    covered,
    partly,
    missed,
    mistakes: strings(r.mistakes, 3),
    jargon: strings(r.jargon, 3),
    followUp: typeof r.followUp === 'string' ? r.followUp.trim() : '',
    praise: typeof r.praise === 'string' ? r.praise.trim() : '',
  };
}

export async function checkExplanation(model: Model, p: { title: string; ideas: Idea[]; explanation: string }, signal?: AbortSignal): Promise<FeynmanResult> {
  const n = p.ideas.length;
  if (p.explanation.trim().split(/\s+/).length < 8) {
    return { covered: [], partly: [], missed: p.ideas.map((_, i) => i), mistakes: [], jargon: [], followUp: 'Try a few full sentences: what is the main idea, and why does it matter?', praise: '' };
  }
  const raw = parseJson(await model.ask(feynmanPrompt({ title: p.title, ideas: p.ideas.map((i) => i.statement), explanation: p.explanation.trim() }), FEYNMAN_SCHEMA, signal));
  return normalizeFeynman(raw, n);
}

/** 0..100: covered counts fully, partly counts half. */
export function feynmanScore(r: FeynmanResult, n: number): number {
  return n ? Math.round(((r.covered.length + r.partly.length / 2) / n) * 100) : 0;
}
