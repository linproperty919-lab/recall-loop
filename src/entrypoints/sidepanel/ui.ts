/** Shared side panel state: the app root, the "don't re-render under me" flag, and the model. */
import { createModel, type Model } from '@/lib/ai';
import { SYSTEM_PROMPT } from '@/lib/schema';

export const app = document.getElementById('app')!;

export const ui = {
  /** True while generating, quizzing or showing results: storage changes must not re-render. */
  busy: false,
  /** True on a results screen (leaving needs no confirmation). */
  onResults: false,
  /** Saves an answer that's shown but not yet confirmed with Next (called when leaving mid-quiz). */
  pending: null as null | (() => void),
};

let model: Model | null = null;
let modelPromise: Promise<Model> | null = null;

export async function getModel(onProgress?: (f: number) => void): Promise<Model> {
  if (model) return model;
  modelPromise ??= createModel({ system: SYSTEM_PROMPT, onDownloadProgress: onProgress }).then((m) => (model = m));
  try {
    return await modelPromise;
  } catch (e) {
    modelPromise = null;
    throw e;
  }
}

let judge: Promise<Model> | null = null;

/** A low-randomness session for grading answers and explanations, so verdicts are consistent. */
export function getJudge(): Promise<Model> {
  judge ??= getModel().then(() => createModel({ system: SYSTEM_PROMPT, temperature: 0.1, topK: 1 }));
  judge.catch(() => (judge = null));
  return judge;
}

/** Navigation callbacks, set by main.ts (avoids circular imports). */
export const nav = {
  home: () => {},
  library: () => {},
  detail: (_videoId: string) => {},
};
