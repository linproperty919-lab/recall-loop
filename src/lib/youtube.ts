/**
 * Runs in the YouTube page's MAIN world (the extension's main-world content script and the eval
 * both load it). Gets the transcript of the video that is open.
 *
 * Why it is shaped like this: since 2025 YouTube's caption URLs return an empty body unless they
 * carry a `pot` token that only the player mints. So we watch for the player's own
 * /api/timedtext request (turning captions on if needed), then re-fetch that URL as json3.
 * Fallbacks: the plain caption URL, then the "Show transcript" panel in the page.
 */
import { looksLikeMusic, parseJson3, type Segment, type Transcript, type TranscriptResult, type VideoMeta } from './transcript';

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
  vssId?: string;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
type Player = any;

const captured = new Map<string, string>(); // videoId -> last timedtext URL the player fetched
let origFetch: typeof fetch | undefined;

function noteUrl(raw: unknown): void {
  try {
    const href = typeof raw === 'string' ? raw : raw instanceof URL ? raw.href : (raw as Request)?.url;
    if (!href) return;
    const u = new URL(href, location.href);
    if (u.pathname !== '/api/timedtext' || !/(^|\.)youtube\.com$/.test(u.hostname) || u.protocol !== 'https:') return;
    const v = u.searchParams.get('v');
    if (v) captured.set(v, u.href);
  } catch {
    /* not a URL we care about */
  }
}

/** Wrap fetch + XHR once so we see the player's caption requests. Safe to call repeatedly. */
export function installCapture(): void {
  const w = window as any;
  if (w.__recallLoopCapture) return;
  w.__recallLoopCapture = true;
  origFetch = window.fetch.bind(window);
  const f = window.fetch;
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    noteUrl(input);
    return f.call(this ?? window, input, init);
  } as typeof fetch;
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: any[]) {
    noteUrl(args[1]);
    return (open as any).apply(this, args);
  } as typeof open;
}

export function currentVideoId(): string | null {
  return new URL(location.href).searchParams.get('v');
}

function player(): Player | null {
  return (document.getElementById('movie_player') as Player) ?? null;
}

function playerResponse(videoId: string): any {
  const pr = player()?.getPlayerResponse?.() ?? (window as any).ytInitialPlayerResponse;
  return pr?.videoDetails?.videoId === videoId ? pr : null;
}

export function readMeta(videoId: string): VideoMeta {
  const pr = playerResponse(videoId);
  const d = pr?.videoDetails ?? {};
  const vd = player()?.getVideoData?.() ?? {};
  return {
    videoId,
    title: d.title ?? vd.title ?? document.title.replace(/ - YouTube$/, ''),
    channel: d.author ?? vd.author ?? '',
    lengthSeconds: Number(d.lengthSeconds) || Math.round(player()?.getDuration?.() ?? 0),
    captions: pr ? (pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []).length > 0 : undefined,
  };
}

/** Prefer English creator captions, then English auto captions, then anything. */
export function pickTrack(tracks: CaptionTrack[]): CaptionTrack | undefined {
  const en = (t: CaptionTrack) => (t.languageCode ?? '').startsWith('en');
  const asr = (t: CaptionTrack) => t.kind === 'asr';
  return (
    tracks.find((t) => en(t) && !asr(t)) ??
    tracks.find((t) => en(t)) ??
    tracks.find((t) => !asr(t)) ??
    tracks[0]
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined, timeoutMs: number, stepMs = 250): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(stepMs);
  }
  return fn() ?? null;
}

async function fetchJson3(url: string): Promise<Segment[] | null> {
  const u = new URL(url);
  u.searchParams.set('fmt', 'json3');
  u.searchParams.delete('tlang');
  try {
    const res = await (origFetch ?? fetch)(u.href, { credentials: 'include' });
    const body = await res.text();
    if (!res.ok || !body.trim()) return null;
    const segs = parseJson3(body);
    return segs.length ? segs : null;
  } catch {
    return null;
  }
}

/** Turn captions on so the player requests them, then restore the user's setting. */
async function captureViaPlayer(videoId: string, track: CaptionTrack, timeoutMs: number): Promise<string | null> {
  const p = player();
  if (!p?.setOption) return null;
  let before: unknown;
  try {
    before = p.getOption?.('captions', 'track');
  } catch {
    /* ignore */
  }
  try {
    p.loadModule?.('captions');
    p.setOption('captions', 'track', { languageCode: track.languageCode, kind: track.kind, vss_id: track.vssId });
  } catch {
    return null;
  }
  const end = Date.now() + timeoutMs;
  let url: string | null = null;
  while (!url && Date.now() < end) {
    url = captured.get(videoId) ?? null;
    // A pre-roll ad holds the caption request back. We never touch the ad; we just wait.
    if (!url) await sleep(300);
  }
  const hadCaptions = before && typeof before === 'object' && Object.keys(before as object).length > 0;
  if (!hadCaptions) {
    try {
      p.setOption('captions', 'track', {});
      p.unloadModule?.('captions');
    } catch {
      /* ignore */
    }
  }
  return url;
}

function adPlaying(): boolean {
  return !!document.querySelector('.html5-video-player.ad-showing, #movie_player.ad-showing');
}

function parseTimestamp(s: string): number {
  return s
    .trim()
    .split(':')
    .map(Number)
    .reduce((acc, n) => acc * 60 + (Number.isFinite(n) ? n : 0), 0);
}

/** Last resort: open "Show transcript" and read the panel. */
async function scrapePanel(timeoutMs: number): Promise<Segment[] | null> {
  const selector = 'ytd-transcript-segment-renderer, transcript-segment-view-model';
  if (!document.querySelector(selector)) {
    const btn = document.querySelector(
      'ytd-video-description-transcript-section-renderer button, button[aria-label="Show transcript"]',
    ) as HTMLElement | null;
    if (!btn) return null;
    btn.click();
  }
  const found = await waitFor(() => (document.querySelectorAll(selector).length ? true : null), timeoutMs);
  if (!found) return null;
  const segs: Segment[] = [];
  document.querySelectorAll(selector).forEach((el) => {
    const ts = el.querySelector('.segment-timestamp, .ytwTranscriptSegmentViewModelTimestamp')?.textContent ?? '0';
    const text = (el.querySelector('.segment-text, span.yt-core-attributed-string')?.textContent ?? '').trim();
    if (text) segs.push({ start: parseTimestamp(ts), text });
  });
  return segs.length ? segs : null;
}

export async function getTranscript(timeoutMs = 30_000): Promise<TranscriptResult> {
  installCapture();
  const videoId = currentVideoId();
  if (!videoId) return { status: 'error', reason: 'Open a YouTube video first.' };
  const pr = await waitFor(() => playerResponse(videoId), 10_000);
  const meta = readMeta(videoId);
  if (!pr) return { status: 'error', reason: 'The video player has not loaded yet. Try again in a moment.', meta };

  const tracks: CaptionTrack[] = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const track = pickTrack(tracks);
  if (!track) return { status: 'none', reason: "This video has no captions or transcript, so Recall Loop can't review it.", meta };

  const done = (segments: Segment[], source: Transcript['source']): TranscriptResult => {
    if (looksLikeMusic(segments))
      return { status: 'none', reason: 'This looks like a music video. Recall Loop works best on videos that explain or teach something.', meta };
    return {
      status: 'ok',
      meta,
      transcript: {
        videoId,
        lang: track.languageCode ?? 'unknown',
        kind: track.kind === 'asr' ? 'asr' : track.kind === undefined ? 'manual' : 'unknown',
        source,
        segments,
      },
    };
  };

  const url = captured.get(videoId) ?? (await captureViaPlayer(videoId, track, timeoutMs));
  if (url) {
    const segs = await fetchJson3(url);
    if (segs) return done(segs, 'capture');
  }
  if (track.baseUrl) {
    const segs = await fetchJson3(new URL(track.baseUrl, location.href).href);
    if (segs) return done(segs, 'baseurl');
  }
  const segs = await scrapePanel(10_000);
  if (segs) return done(segs, 'panel');
  if (adPlaying()) return { status: 'error', reason: 'An ad is playing. Let it finish, then click "Review this video" again.', meta };
  return { status: 'error', reason: "Couldn't load this video's transcript. Try reloading the page.", meta };
}
