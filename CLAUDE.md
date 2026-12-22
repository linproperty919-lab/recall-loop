# Recall Loop

Chrome extension (Manifest V3) that turns a YouTube video you just watched into a short quiz,
then brings the questions back on a spaced schedule (1, 3, 7, 16, 35, 90 days). Quizzes are
written on-device by Chrome's built-in Gemini Nano (Prompt API). Full spec: `SPEC.md`.

## Stack
- TypeScript, WXT (builds the MV3 manifest), Vite
- Vitest (happy-dom) for unit tests
- No backend, no database, no analytics, no network calls of our own

## Commands
- `npm run dev`: WXT dev build with hot reload (load `.output/chrome-mv3-dev` unpacked)
- `npm test` / `npm run compile`: Vitest / TypeScript check. Run both after each change.
- `npm run build` / `npm run zip`: store build and zip
- `npm run eval:build`: bundle the Nano eval (see `eval/README.md`)
- `npm run e2e:ext`: built extension + fake YouTube + fake Nano: review, quiz, library, due review (CI)
- `npm run e2e:fake`: eval bundle against a fake YouTube page + fake Nano (CI; set PW_CHROMIUM=/opt/pw-browsers/chromium in Claude sessions)
- `npx tsx eval/report.ts eval/results/<run>`: score a run and write `report.md`
- `PW_CHROMIUM=/opt/pw-browsers/chromium node scripts/make-icons.mjs`: render icons

## Layout
- `src/lib/youtube.ts`: MAIN-world transcript capture (player's own /api/timedtext request; fallbacks: caption baseUrl, transcript panel)
- `src/lib/transcript.ts`: json3 parsing, cleaning, chunking, question count (pure)
- `src/lib/ai.ts`: the ONLY file that touches the Prompt API (`LanguageModel`); handles old + new names
- `src/lib/schema.ts`: prompts + JSON schemas (`responseConstraint`)
- `src/lib/quiz.ts`: transcript -> questions pipeline (chunk, generate, verify, spread, shuffle, topics)
- `src/lib/verify.ts`: drops malformed / unquoted / duplicate questions
- `src/lib/srs.ts`: spaced review schedule (Leitner boxes), streaks, mastery
- `src/lib/storage.ts`: chrome.storage.local (videos, cards, sessions) + sync (settings)
- `src/entrypoints/youtube-main.content.ts` / `youtube.content.ts`: main-world reader + isolated relay
- `src/entrypoints/sidepanel/`: the whole UI (review this video, due reviews, library)
- `src/entrypoints/background.ts`: side panel on icon click, badge count, daily reminder
- `eval/`: real-video Nano eval: bundle, video list, scoring, reports in `eval/results/<run>/`

## Hard rules
- Everything stays on the device. No network requests except YouTube's own caption fetch in the page.
- Read a transcript only when the user clicks "Review this video". Nothing runs in the background on YouTube except the capture hook.
- Every question must quote the transcript; drop questions whose quote isn't found.
- Shuffle answer options locally; never trust the model's answer position.
- Degrade gracefully: no Prompt API, model not downloaded, no captions, transcript fetch blocked.
- Text from YouTube or the model goes into the DOM with textContent only.
- Keep `ai.ts` thin so Prompt API changes touch one file.

## Working conventions
- Small vertical slices: one feature + its tests per change.
- Write or update a test before fixing a bug.
- Prompt changes: run the eval and compare `summary.json` against the previous run before merging.
