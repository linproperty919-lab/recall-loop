# v2 eval rounds (v5 to v8), 2026-12-22

New in v2: each video also gets fresh review questions at every level (multiple choice, typed,
explain, apply), a grader test (Nano grades answers whose right verdict we know), and a Feynman
test (an explanation that states ideas 1 and 3; did Nano see exactly those?).

| Run | Fresh questions in the right format | Mention "the text"/"the video" | Grader agrees (right vs wrong/off-topic) | Cut-off answers passed as fully right | Feynman: explained ideas seen / wrongly credited |
|---|---|---|---|---|---|
| v5 (2 videos) | 16/16 | 2 | 8/12 | 4/4 | 4/4 / 0 |
| v6 stricter grader (2) | 16/16 | 4 | 11/12 | 1/4 | 3/4 / 1 |
| v7 giveaway fix (1) | 8/8 | 0 | 4/6 | 1/2 | 2/2 / 4 |
| v8 judge + stricter Feynman (2) | 16/16 | 0 | 10/12 | 2/4 | 3/4 / 1 |

## What changed and why
- v5: Nano wrote "According to the text, ..." in fresh questions, and graded cut-off answers
  ("Living life like a") as fully right. Fix: strip more source phrases; stricter grader prompt.
- v6: Sleep talk had the right answer much shorter than every wrong one in 5 of 6 questions
  (long full-sentence distractors). Fix: detect the length giveaway and ask Nano once for wrong
  answers of matching length (first quiz and fresh questions). Typed answers that match the model
  answer skip Nano (it once failed "Hippocampus" for "Hippocampus").
- v7: Feynman credited all 6 ideas when the explanation stated 2; the grader passed "Sleep
  organizes existing memories" for "which brain structure...". Fix: grading and Feynman run on a
  low-randomness judge session; prompts say judge only what the learner wrote, and an answer that
  doesn't name the asked-for thing is wrong.
- v8: grader and Feynman settled. Both remaining off-topic "passes" are on the Grit talk, where
  the "off-topic" idea (talent vs grit) really does answer "what predicts success" - a flaw in the
  test, not the grader.

Caveat: these are 1-2 videos per round and Nano varies run to run (web pages ignore temperature),
so treat single numbers as noisy. The weekly 30-video run gives real rates.

## Claude's rubric on v8 first-quiz questions (9)
Key idea 89%, right answer 100%, believable wrong answers 44%, stands alone 89%.

## Next to fix (first job for the weekly run)
1. Specificity giveaway: the right answer is the only option with a number (711 genes, 24%, 70%).
   Prompt change to try: when the answer has a number, wrong answers use other numbers.
2. Echo giveaway: the right answer repeats a key word from the question ("marathon").
3. Near-duplicate wrong answers ("Increased testicle size" / "Larger testicles").
4. The cut-off-answer test is too easy to pass when the first 40% already holds the point;
   use a model answer with two parts and drop one.
