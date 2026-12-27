# Real Gemini Nano check on PR 1 (v0.3.0), Dec 25-26 2026

30 videos in Norman's Chrome (Gemini Nano, context window 9216), driven by Claude in Chrome.
Videos 1-7 used bundle e16da56; videos 8-30 used 14a1448 (adds the grader guard). Fixes found
during the run were re-checked on 5 videos with bundle 1c9c0e5 in
[2026-12-26-pr1-fixes](../2026-12-26-pr1-fixes/report.md).

## Headline
- Transcripts: 29 of 29 captioned videos captured from the player's own request, about 0.4 s each.
  The music video was refused before any model call, as designed.
- Quizzes: 23 of 29 hit their target length; 135 questions kept of 185 written (73%).
- Speed: median 38 s per video, slowest normal run 99 s (a 60-minute talk), one 184 s outlier
  (the output-limit failure below).
- Read-through of 40 random questions (rubric.json): key idea 98%, right answer 95%, believable
  wrong answers 78%, stands alone 85%, all four 68%. Most failures are the numbered wrong answers
  and "the speaker" wording, both of which have code fixes or known causes listed below.
- Cheap tells: any giveaway 4%, length giveaway 2%. Longest option is the answer 38% of the time
  (25% is chance), so length still leaks a little.

## Failures and what changed
| Problem seen | Videos | Fix |
|---|---|---|
| Nano's reply ran past its output limit and the whole quiz was lost | WUvTyaaNkzM (184 s, 0 questions) | a0cb66c: retry the chunk once with half as many questions |
| Every quote in a chunk failed the transcript check | O96fE1E-rf8 (0 of 6), zjkBMFhNj_g part 1 | ef87733: ask once more when a chunk keeps under half its questions. An immediate rerun of O96fE1E-rf8 kept 6 of 6 (notes/O96fE1E-rf8-rerun.md), so it is random, not the transcript |
| Nano wrote 1 question when asked for 5 | arj7oStGLkU | same retry. Rerun on the fixed build: 5 of 5 (the retry was not needed that time) |
| Rewritten wrong answers came back numbered ("3. ...") so the unnumbered one is the answer | p7HKvqRI_Bo, rStL7niR7gs, iCvmsMzlF7o, rrkrvAUbU9Y, iG9CE55wbtY, UF8uR6Z6KLc | a079121: strip list markers from all options |
| Rewritten wrong answers in Chinese; a Cyrillic word in an explanation | iG9CE55wbtY, spUNpyF58BY | ef87733: reject rewrites and drop questions that use a writing system the quote does not |
| Grader passed wrong or off-topic typed answers | 3 of 12 on videos 1-7 (old grader) | 5800ea4 guard: 4 of 28 on videos 8-30, 1 of 12 when the same 3 videos were rerun |

## Still open (not fixed in this PR)
- The grader marks cut-off answers ("Stack memory;") fully right about half the time. The user can
  still tap "I was right" / "I was wrong", so this errs toward kindness, but it inflates scores.
- The guard only checks for shared words, so a wrong answer that reuses a key word still passes
  (UF8uR6Z6KLc: "He skipped college entirely..." passed because of "college").
- Questions sometimes say "the speaker" or "the video" despite the prompt (4 of 40 sampled).
- Near-duplicate questions within one quiz (spUNpyF58BY Q1/Q4, qp0HIF3SfI4 Q0/Q2 and Q1/Q3).
- Some quotes are thin support for the answer (hVimVzgtD6w: "We have a completely new world").
- Feynman marks unexplained ideas as covered in 5 of 10 runs.
- An explanation was cut off mid-sentence once (PHe0bXAIuk0).

## Comparability
The first 7 videos ran before the grader guard. The 3 of them that test grading were rerun on the
fixed build (2026-12-26-pr1-fixes) rather than re-running all 7. Quiz numbers for videos 1-7 are
comparable; only the grader rows differ.
