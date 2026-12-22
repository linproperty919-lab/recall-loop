# Nano eval

Checks the risky core on real YouTube videos in real Chrome with Gemini Nano: can we get the
transcript, and does Nano write good quiz questions from it?

## How a run works
1. `npx tsx eval/build.ts` bundles `eval/page-entry.ts` (the same `src/lib` transcript + quiz
   code the extension uses) into `eval/.build/page.js`.
2. A driver opens each video in `videos.json` in Chrome, injects the bundle into the page,
   calls `window.__recallLoop.start()` and polls `window.__recallLoop.state` until `done`.
   Today the driver is Claude using Claude in Chrome on Norman's Mac (his everyday Chrome
   already has the model downloaded).
3. Each video's record is saved as `eval/results/<run>/<videoId>.json`.
4. `npx tsx eval/report.ts eval/results/<run>` writes `summary.json` and `report.md`
   (auto scores + every question, for a human or Claude read-through).

## What gets scored automatically
- Transcript: ok / none / error, and which route worked (capture, baseurl, panel).
- Questions kept vs. target, keep rate, and why others were dropped
  (malformed, quote-not-found, duplicate-options, duplicate-question, banned-option, bad-length).
- Time per video and any errors.

Quality (main ideas vs. trivia, believable wrong answers, wrong answer keys) is judged by
reading `report.md`; notes go in `eval/results/<run>/review.md`.

`eval/dist/page.js` is the minified bundle, committed so the driver can load it into a
YouTube tab from `raw.githubusercontent.com/<repo>/<commit>/eval/dist/page.js`. Rebuild it with
`npm run eval:build` whenever `src/lib` changes.
