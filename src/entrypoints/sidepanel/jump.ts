/** "Watch this part": turn a quote back into a moment in the video and go there. */
import { h } from '@/lib/dom';
import { QuoteIndex } from '@/lib/verify';
import { timeAtOffset } from '@/lib/transcript';
import { getTimeMarks, getTranscript } from '@/lib/storage';

/** Seconds into the video where the quote starts, or null if we can't tell. */
export async function quoteTime(videoId: string, quote: string): Promise<number | null> {
  const [text, marks] = await Promise.all([getTranscript(videoId), getTimeMarks(videoId)]);
  if (!text || !marks?.length || !quote) return null;
  const first = quote.split(' … ')[0]!;
  let at = text.indexOf(first);
  if (at < 0) {
    const m = new QuoteIndex(text).match(first);
    at = m.text ? text.indexOf(m.text) : -1;
  }
  return at < 0 ? null : timeAtOffset(marks, at);
}

function clock(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

/** Seek the open YouTube tab for this video, or open the video at that moment. */
export async function jumpTo(videoId: string, seconds: number): Promise<void> {
  const at = Math.max(0, seconds - 2); // a moment of lead-in
  const tabs = await browser.tabs.query({ url: 'https://www.youtube.com/watch*' });
  const tab = tabs.find((t) => t.url && new URL(t.url).searchParams.get('v') === videoId);
  if (tab?.id != null) {
    const ok = await browser.tabs.sendMessage(tab.id, { type: 'seek', seconds: at }).catch(() => false);
    await browser.tabs.update(tab.id, { active: true });
    if (ok) return;
  }
  await browser.tabs.create({ url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(at)}s` });
}

/** A "▶ Watch this part (3:12)" button under a quote, added once the time is known. */
export function watchButton(videoId: string, quote: string): HTMLElement {
  const slot = h('span', {});
  quoteTime(videoId, quote).then((t) => {
    if (t == null) return;
    const b = h('button', { class: 'tab small watch', type: 'button' }, `▶ Watch this part (${clock(t)})`);
    b.addEventListener('click', () => jumpTo(videoId, t));
    slot.append(b);
  });
  return slot;
}
