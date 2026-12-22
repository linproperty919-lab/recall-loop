/**
 * The ONLY file that touches Chrome's Prompt API (Gemini Nano).
 * Docs: https://developer.chrome.com/docs/ai/prompt-api
 *
 * The API is still moving. Names we handle:
 *  - context size: `contextWindow` (current) / `inputQuota` (older) / `maxTokens` (oldest)
 *  - used so far:  `contextUsage` / `inputUsage` / `tokensSoFar`
 *  - measuring:    `measureContextUsage()` / `measureInputUsage()` / `countPromptTokens()`
 * Extensions accept temperature/topK; web pages ignore them (unknown dictionary keys are dropped).
 */

export type AiAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available' | 'unsupported';

/* eslint-disable @typescript-eslint/no-explicit-any */
type RawSession = any;
interface LMStatic {
  availability(options?: unknown): Promise<Exclude<AiAvailability, 'unsupported'>>;
  create(options?: unknown): Promise<RawSession>;
}
declare global {
  // eslint-disable-next-line no-var
  var LanguageModel: LMStatic | undefined;
}

const LANG_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

function api(): LMStatic | undefined {
  return typeof globalThis.LanguageModel === 'undefined' ? undefined : globalThis.LanguageModel;
}

export async function aiAvailability(): Promise<AiAvailability> {
  const lm = api();
  if (!lm) return 'unsupported';
  try {
    return await lm.availability(LANG_OPTIONS);
  } catch {
    return 'unavailable';
  }
}

/** The small surface the rest of the code uses. Tests pass a fake that implements it. */
export interface Model {
  /** Total tokens the session can hold, if the browser says. */
  readonly contextWindow: number | undefined;
  /** Tokens `text` would use, if the browser can measure; undefined otherwise. */
  measure(text: string): Promise<number | undefined>;
  /** One independent prompt (fresh clone of the base session, so prompts never share context). */
  ask(text: string, schema?: object, signal?: AbortSignal): Promise<string>;
  destroy(): void;
}

export interface CreateOptions {
  system: string;
  temperature?: number;
  /** 1 = always the most likely word (used for grading). Extensions only; web pages ignore it. */
  topK?: number;
  onDownloadProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Create a model session. The first call may start the model download (needs a user click). */
export async function createModel(opts: CreateOptions): Promise<Model> {
  const lm = api();
  if (!lm) throw new Error('The Prompt API is not available in this browser');
  const base: RawSession = await lm.create({
    ...LANG_OPTIONS,
    initialPrompts: [{ role: 'system', content: opts.system }],
    temperature: opts.temperature ?? 0.4,
    topK: opts.topK ?? 3,
    signal: opts.signal,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => opts.onDownloadProgress?.((e as ProgressEvent).loaded));
    },
  });
  return wrap(base);
}

function wrap(base: RawSession): Model {
  const contextWindow: number | undefined = base.contextWindow ?? base.inputQuota ?? base.maxTokens ?? undefined;
  const measureFn = base.measureContextUsage ?? base.measureInputUsage ?? base.countPromptTokens;
  return {
    contextWindow: Number.isFinite(contextWindow) ? contextWindow : undefined,
    async measure(text) {
      if (!measureFn) return undefined;
      try {
        return await measureFn.call(base, text);
      } catch {
        return undefined;
      }
    },
    async ask(text, schema, signal) {
      // One retry: Nano occasionally fails a constrained generation with a generic error.
      let lastError: unknown;
      for (let attempt = 0; attempt < 2; attempt++) {
        const s: RawSession = await base.clone({ signal });
        try {
          return await s.prompt(text, schema ? { responseConstraint: schema, signal } : { signal });
        } catch (e) {
          const name = (e as Error)?.name;
          if (name === 'AbortError' || name === 'QuotaExceededError') throw e;
          lastError = e;
        } finally {
          s.destroy();
        }
      }
      throw lastError;
    },
    destroy() {
      base.destroy();
    },
  };
}

const AUDIO_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'audio' }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

/** Can Nano take audio here? (Needs a GPU; not every device can.) */
export async function audioAvailability(): Promise<AiAvailability> {
  const lm = api();
  if (!lm) return 'unsupported';
  try {
    return await lm.availability(AUDIO_OPTIONS);
  } catch {
    return 'unavailable';
  }
}

/** Speech to text on-device: the recording never leaves the computer. */
export async function transcribe(audio: Blob, instruction: string, signal?: AbortSignal): Promise<string> {
  const lm = api();
  if (!lm) throw new Error('The Prompt API is not available in this browser');
  const s: RawSession = await lm.create({ ...AUDIO_OPTIONS, signal });
  try {
    const out: string = await s.prompt(
      [{ role: 'user', content: [{ type: 'text', value: instruction }, { type: 'audio', value: audio }] }],
      { signal },
    );
    return out.trim();
  } finally {
    s.destroy();
  }
}
