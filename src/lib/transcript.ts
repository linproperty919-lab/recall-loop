/**
 * Transcript model + pure helpers (parsing YouTube's json3 caption format, cleaning, chunking).
 * No DOM, no chrome.* — safe to unit test and to bundle into the eval harness.
 */

export interface Segment {
  /** Start time in seconds. */
  start: number;
  text: string;
}

export interface Transcript {
  videoId: string;
  lang: string;
  /** 'asr' = auto-generated captions, 'manual' = uploaded by the creator. */
  kind: 'asr' | 'manual' | 'unknown';
  /** How we got it, for debugging and the eval report. */
  source: 'capture' | 'baseurl' | 'panel';
  segments: Segment[];
}

export interface VideoMeta {
  videoId: string;
  title: string;
  channel: string;
  /** Length in seconds (0 if unknown). */
  lengthSeconds: number;
  /** Whether the player lists any caption track (undefined if we couldn't tell). */
  captions?: boolean;
}

export type TranscriptResult =
  | { status: 'ok'; transcript: Transcript; meta: VideoMeta }
  | { status: 'none'; reason: string; meta?: VideoMeta }
  | { status: 'error'; reason: string; meta?: VideoMeta };

interface Json3 {
  events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
}

/** Parse YouTube's `fmt=json3` caption body into segments. Throws on non-JSON. */
export function parseJson3(body: string): Segment[] {
  const data = JSON.parse(body) as Json3;
  const out: Segment[] = [];
  for (const ev of data.events ?? []) {
    if (!ev.segs) continue;
    const text = cleanText(ev.segs.map((s) => s.utf8 ?? '').join(''));
    if (!text) continue;
    out.push({ start: (ev.tStartMs ?? 0) / 1000, text });
  }
  return out;
}

const NOISE = /\[(?:music|applause|laughter|inaudible|silence|__)\]/gi;

export function cleanText(s: string): string {
  return s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whole transcript as one string. */
export function fullText(segments: Segment[]): string {
  return cleanText(segments.map((s) => s.text).join(' '));
}

/**
 * Where each segment starts in `fullText(segments)`: [character offset, seconds] pairs, so a quote
 * found in the saved text can be turned back into a moment in the video.
 */
export function timeMarks(segments: Segment[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let at = 0;
  for (const s of segments) {
    const t = cleanText(s.text);
    if (!t) continue;
    out.push([at, Math.floor(s.start)]);
    at += t.length + 1;
  }
  return out;
}

/** Seconds into the video for a character offset (the last segment that starts before it). */
export function timeAtOffset(marks: Array<[number, number]>, offset: number): number {
  let lo = 0;
  let hi = marks.length - 1;
  let best = marks[0]?.[1] ?? 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid]![0] <= offset) (best = marks[mid]![1]), (lo = mid + 1);
    else hi = mid - 1;
  }
  return best;
}

/** Rough token estimate for English (~4 chars per token). Used when the API cannot count. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Split text into chunks of at most `maxChars`, breaking at sentence ends where possible,
 * otherwise at spaces. Auto captions often have no punctuation, so the space fallback matters.
 */
export function chunkText(text: string, maxChars: number): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars);
    let cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '));
    if (cut < maxChars * 0.5) cut = window.lastIndexOf(' ');
    if (cut <= 0) cut = maxChars - 1;
    chunks.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** How many questions to ask for a video: about one per 3 minutes, 3 to 10. */
export function questionTarget(lengthSeconds: number, textChars: number): number {
  const minutes = lengthSeconds > 0 ? lengthSeconds / 60 : textChars / 900; // ~150 wpm ≈ 900 chars/min
  return Math.max(3, Math.min(10, Math.round(minutes / 3)));
}

/** Music videos: most caption lines are lyrics wrapped in ♪. Not worth quizzing. */
export function looksLikeMusic(segments: Segment[]): boolean {
  if (segments.length < 5) return false;
  return segments.filter((s) => s.text.includes('♪')).length / segments.length > 0.3;
}
