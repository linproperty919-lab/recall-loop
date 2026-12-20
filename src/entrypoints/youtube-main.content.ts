/**
 * Main-world script on YouTube: sees the player's caption requests and reads the transcript.
 * It only answers requests from our isolated content script (which acts on a side panel click).
 */
import { BRIDGE_REQ, BRIDGE_RES, type BridgeRequest, type BridgeResponse } from '@/lib/messages';
import { currentVideoId, getTranscript, installCapture, readMeta } from '@/lib/youtube';

export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installCapture();
    window.addEventListener('message', async (e) => {
      if (e.source !== window) return;
      const req = e.data as BridgeRequest;
      if (req?.kind !== BRIDGE_REQ || typeof req.id !== 'string') return;
      let result: unknown;
      if (req.op === 'transcript') result = await getTranscript();
      else {
        const id = currentVideoId();
        result = { videoId: id, meta: id ? readMeta(id) : undefined };
      }
      const res: BridgeResponse = { kind: BRIDGE_RES, id: req.id, result };
      window.postMessage(res, location.origin);
    });
  },
});
