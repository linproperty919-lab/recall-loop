/** Messages between the side panel, the YouTube content scripts and the background. */
import type { TranscriptResult, VideoMeta } from './transcript';

export type PanelToTab = { type: 'getTranscript' } | { type: 'getVideo' } | { type: 'seek'; seconds: number };
export type TabToPanel = { type: 'videoChanged'; videoId: string | null };

export type GetVideoReply = { videoId: string | null; meta?: VideoMeta };
export type GetTranscriptReply = TranscriptResult;

/** window.postMessage bridge between the isolated and main-world content scripts. */
export const BRIDGE_REQ = 'recall-loop:req';
export const BRIDGE_RES = 'recall-loop:res';
export interface BridgeRequest {
  kind: typeof BRIDGE_REQ;
  id: string;
  op: 'transcript' | 'meta';
}
export interface BridgeResponse {
  kind: typeof BRIDGE_RES;
  id: string;
  result: unknown;
}
