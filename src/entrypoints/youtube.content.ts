/** Isolated-world script on YouTube: relays side panel requests to the main-world script. */
import { BRIDGE_REQ, BRIDGE_RES, type BridgeRequest, type BridgeResponse, type PanelToTab } from '@/lib/messages';

function ask(op: BridgeRequest['op'], timeoutMs: number): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve(op === 'transcript' ? { status: 'error', reason: 'Timed out reading the transcript. Try reloading the page.' } : { videoId: null });
    }, timeoutMs);
    function onMessage(e: MessageEvent) {
      const res = e.data as BridgeResponse;
      if (e.source !== window || res?.kind !== BRIDGE_RES || res.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(res.result);
    }
    window.addEventListener('message', onMessage);
    const req: BridgeRequest = { kind: BRIDGE_REQ, id, op };
    window.postMessage(req, location.origin);
  });
}

export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    browser.runtime.onMessage.addListener((msg: PanelToTab, _sender, sendResponse) => {
      if (msg?.type === 'getTranscript') {
        ask('transcript', 75_000).then(sendResponse);
        return true;
      }
      if (msg?.type === 'getVideo') {
        ask('meta', 5_000).then(sendResponse);
        return true;
      }
      if (msg?.type === 'seek' && Number.isFinite(msg.seconds)) {
        // The <video> element is shared with the page, so the isolated world can move it.
        const v = document.querySelector<HTMLVideoElement>('#movie_player video, video');
        if (v) v.currentTime = Math.max(0, msg.seconds);
        sendResponse(!!v);
        return false;
      }
      return false;
    });
    // YouTube is a single-page app: tell the panel when the video changes.
    document.addEventListener('yt-navigate-finish', () => {
      const videoId = new URL(location.href).searchParams.get('v');
      browser.runtime.sendMessage({ type: 'videoChanged', videoId }).catch(() => {});
    });
  },
});
