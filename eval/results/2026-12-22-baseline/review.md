# Review: baseline run (Claude read every question)

**Verdict: Nano is good enough to build on.** About 44 of 60 questions (73%) were ones I'd
keep as-is: they test a real idea, the key is right, and the wrong answers are plausible.

## What worked
- Transcripts: 10/10 via the captured player request, ~0.35 s each. No fallbacks needed.
- Speed: 16 s (2-min video) to 92 s (1-hour lecture); median 36 s.
- Mostly main ideas, not trivia (e.g. Dalio: "debt rising faster than income", "lost decade").

## Problems found (and the fix in the next run)
| Problem | Count | Fix |
|---|---|---|
| Quiz on the sponsor read (Veritasium: 4 questions about Brilliant) | 4 | sponsor filter + balanced chunks (the ad was alone in a tiny 2nd chunk that still got 6 questions) |
| Quote doesn't support the answer (e.g. neural net "bias" question quoting an unrelated line) | ~7 | quote-first generation: pick the line, then ask what it answers |
| "according to the transcript/speaker" phrasing | 8 | prompt + `tidyQuestion` cleanup |
| Right answer is the longest option | 48% (chance 25%) | prompt: same length, no "only/always/solely" tells |
| Obviously silly wrong answers (psychology = "astronomical phenomena") | ~4 | prompt: believable wrong answers (watch next run) |
| Two options that are the same words reordered (Tim Urban) | 1 | duplicate-options check ignores word order |
| Ambiguous or odd keys (Brené Brown "bravery is not mentioned"; music video where all 4 are true) | 2 | music videos now refused; watch keys next run |
| Topics too narrow ("Rust Basics", "Vectors", "Entropy") | most | topics prompt asks for library shelves ("Programming", "Physics") |

Song lyrics were redacted from the stored music-video record.
