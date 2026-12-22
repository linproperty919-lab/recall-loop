# Weekly eval run

A scheduled Claude session runs this every Sunday evening (ET) on Norman's Mac, through Claude
in Chrome in his everyday Chrome (it has Gemini Nano). The Mac must be awake with Chrome open.

## Steps
1. `git pull`, `npm ci`, `npm run eval:build`, commit `eval/dist/page.js` if it changed, push.
   Note the commit SHA: the driver loads the bundle from
   `https://raw.githubusercontent.com/linproperty919-lab/recall-loop/<SHA>/eval/dist/page.js`.
2. Run folder: `eval/results/<YYYY-MM-DD>-weekly`.
3. For each video in `videos.json` (open a new tab, reuse it for all videos):
   - navigate to `https://www.youtube.com/watch?v=<id>`
   - with `javascript_tool`: fetch the bundle, `trustedTypes.createPolicy('rl', {createScript: s => s})`,
     `(0, eval)(policy.createScript(src))`, then `__recallLoop.start()`
   - poll `__recallLoop.state.phase` every call (each call under 40 s) until `done`
   - read `state.result` back in pieces as objects, not strings (the tool cuts strings at 1000
     chars). Leave out `url`; rename keys containing "token" (estTokens -> estTok,
     promptTokens -> promptTok) because the tool hides them. Drop `transcript.text`.
   - save with `python3 eval/save.py eval/results/<run> < record.json`
   - if a video takes more than 4 minutes, record it as an error and move on.
4. `npx tsx eval/report.ts eval/results/<run>`.
5. Read `report.md` and write `rubric.json`: for every first-quiz question, keyed
   `<videoId>:<n>`, score 1/0 for
   - `idea`: tests a main idea of the video, not trivia
   - `key`: the marked answer is right and the others are wrong
   - `distractors`: wrong answers are believable (not silly, not giveaways)
   - `standalone`: makes sense without the video ("according to the speaker" fails)
   plus a short `note` for any 0. Never copy song lyrics into any file.
6. Run `report.ts` again (it folds in the rubric), write `review.md` (what got better or worse
   than the last run, top 3 problems with examples), and add a row to `results/README.md`.
7. If one problem is clear and fixable in the prompts or filters, make the change on a branch
   with its tests, rerun only the affected videos, and keep the change only if the numbers
   improve. Commit results and any fix to main.
8. Post a 3-line summary to Norman in the Recall Loop thread.
