import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'Recall Loop',
    description:
      'Quiz yourself on YouTube videos you watched, then review them on a spaced schedule. Runs on-device with Gemini Nano.',
    // storage: library + review schedule (local only). sidePanel: the review UI.
    // alarms + notifications: daily "reviews due" reminder and the badge count.
    // unlimitedStorage: transcripts are kept locally so reviews can ask fresh questions (no install warning).
    permissions: ['storage', 'unlimitedStorage', 'sidePanel', 'alarms', 'notifications'],
    // Content scripts on youtube.com read the transcript of the video you are watching,
    // only when you click "Review this video".
    host_permissions: ['https://www.youtube.com/*'],
    action: { default_title: 'Open Recall Loop' },
  },
});
