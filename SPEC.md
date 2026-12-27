# Recall Loop: spec (v0.3)

## Problem
People watch hours of educational YouTube and forget most of it within days. Quizzing right after
a video feels good but does little; spaced retrieval (recalling again after 1 day, 3 days, a week)
is what makes it stick.

## Who it's for
Self-learners who use YouTube to learn (decided 2026-12-20). English videos with captions, desktop
Chrome with Gemini Nano (22 GB free disk; 16 GB RAM and 4+ cores, or a GPU with more than 4 GB).

## What it does now
1. **Review this video** (side panel, only when clicked): reads the transcript, Gemini Nano
   writes 3 to 10 multiple-choice questions (about one per 3 minutes, spread across the video),
   each with an explanation and a quote. Videos without captions, in other languages, Shorts and
   live streams get a plain message before any work starts. The first quiz is the "first recall".
2. **Ideas, not cards**: each question's key idea and the transcript are kept, so every review
   asks a **fresh question** on the idea. Difficulty climbs with the level: multiple choice, then
   typed answer, then explain why, then apply it or connect it to another video. Nano grades typed
   answers; "I was right" overrides it.
3. **Spaced review**: levels wait 1, 3, 7, 16, 35, 90 days. Right: up a level. Partly right or
   unsure-but-right: same level, shorter wait. Wrong or sure-and-wrong: back to tomorrow, and asked
   again once at the end of the session. Sessions are about 10 ideas (setting), mixed across
   videos, with "keep going". Answers are saved one by one, so leaving halfway keeps them.
4. **Practice** on ideas that aren't due doesn't move their schedule (a miss brings them to tomorrow).
5. **Dispute**: "This question is wrong or unclear" isn't scored and gets a new question next time.
6. **Watch this part**: every quote has a button that seeks the video to where it was said.
7. **Explain it back** (Feynman mode), typed or spoken (speech turned into text on the device):
   which key ideas you covered, what's off, jargon, and one follow-up question.
8. **Feedback**: score, ideas to look at again, the next review date, confident mistakes, a daily
   goal, a streak, and this week vs last week. "Strong" = an idea at level 3 or above (waits 16+ days).
9. **Reminders**: toolbar badge with the number due and an optional daily notification (Settings).
10. **Library**: videos grouped by AI topics (1-2 per video, reusing existing topic names).
11. **Settings**: reminder on/off and time, daily goal, session size, export and import a backup.
12. **Welcome page** on install: how to pin and open it, privacy, and a live Gemini Nano check.
13. **Accessibility**: keys 1-4 to answer and Enter for next, focus moves to each new question,
    results announced to screen readers, right/wrong marked in words as well as colour.
14. **On-device only**: chrome.storage.local, no account, no server, no analytics. See PRIVACY.md.

## Later
- Full-page hub as an option next to the side panel.
- Other review modes: flashcards, pause-and-recall during the video.
- Library search and sort; undo instead of confirm when removing a video.
- Sync across devices.

## Key risks and how we test them
- **Transcript access**: YouTube gates caption URLs behind a player token. We capture the
  player's own request. The eval measures success rate and route per video.
- **Nano question quality**: code checks drop malformed, unquoted and duplicate questions and
  rewrite wrong answers that give the answer away (length, the only number, echoing the question,
  near-duplicate wrong answers). The weekly 30-video eval scores keep rate, giveaways, speed and a
  rubric read of every question (main idea, right key, believable wrong answers, standalone).
- **Context window**: long transcripts are chunked; questions are spread across chunks.
- **UI behaviour**: `npm run e2e:ext` drives the built extension with a fake YouTube page and a
  fake Nano (quiz, dispute, keyboard, watch link, practice, leaving mid-review, settings, export).
