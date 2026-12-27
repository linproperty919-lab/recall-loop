# Eval runs (real YouTube videos, Gemini Nano on Norman's Mac, Chrome 159)

| Run | Videos | Transcripts | Kept / generated | Longest option is the answer | Median time | What changed |
|---|---|---|---|---|---|---|
| [baseline](2026-12-22-baseline/review.md) | 10 | 10/10 | 60/77 (78%) | 48% | 36 s | first prompts |
| [v2](2026-12-22-v2/report.md) | 5 | 4 ok + music video refused | 22/32 (69%) | 59% | 46 s | sponsor filter, balanced chunks, quote-first prompt, music check, broad topics |
| [v3-repair](2026-12-22-v3-repair/report.md) | 1 | 1/1 | 7/8 (88%) | 71% | 40 s | paraphrased quotes swapped for the real transcript words |
| [v4-distractors](2026-12-22-v4-distractors/report.md) | 1 | 1/1 | 4/5 (80%) | 25% | 29 s | model writes 4 wrong answers, we keep the 3 closest in length |
| [v5-review](2026-12-22-v5-review/report.md) | 2 | 2/2 | 6/8 (75%) | 33% | 21 s | v2: fresh review questions, grader and Feynman checks added |
| [v6-grader](2026-12-22-v6-grader/report.md) | 2 | 2/2 | 9/11 (82%) | 11% | 36 s | stricter grader, strip "according to the text" |
| [v7-giveaways](2026-12-22-v7-giveaways/report.md) | 1 | 1/1 | 6/7 (86%) | 17% | 34 s | rewrite wrong answers when length gives the answer away; exact-match grading |
| [v8-judge](2026-12-22-v8-judge/review.md) | 2 | 2/2 | 9/12 (75%) | 33% | 32 s | judge session for grading + Feynman, stricter prompts; first Claude rubric |
| [pr1](2026-12-25-pr1/review.md) | 30 | 23/29 | 135/185 (73%) | 38% | 38 s | first 30-video run in the real extension build; rubric 68% all-four on 40 sampled; fixes rechecked in [pr1-fixes](2026-12-26-pr1-fixes/report.md) |

Read-through notes (v5-v8 details in [v8 review](2026-12-22-v8-judge/review.md)):
- Baseline: ~73% of questions good as-is. Main faults: quizzing the sponsor read, quotes that don't support
  the answer, "according to the transcript", longest option = answer, narrow topics.
- v2: no sponsor questions, every quote now supports its answer, topics are shelves ("Physics",
  "Programming", "Psychology"). Cost: more quotes failed the strict check (fixed in v3).
- v3/v4: quiz length back to target; wrong answers are now plausible and the same length
  (Functionalism / Humanism / Structuralism vs Behaviorism). Remaining: some right answers echo the
  question's words; a few quotes are cut mid-sentence after repair.
