# Recall Loop: v1 spec

## Problem
People watch hours of educational YouTube and forget most of it within days. Quizzing right after
a video feels good but does little; spaced retrieval (recalling again after 1 day, 3 days, a week)
is what makes it stick.

## Who it's for
Self-learners who use YouTube to learn (decided 2026-12-20).

## v1 scope
1. **Review this video** (side panel, only when clicked): reads the transcript, Gemini Nano
   writes 3 to 10 multiple-choice questions (about one per 3 minutes), each with an explanation
   and a quote from the video. No transcript: say so plainly.
2. **Spaced review**: every question becomes a card. Right: next box (1, 3, 7, 16, 35, 90 days).
   Wrong: back to tomorrow, and asked again once at the end of the session.
3. **Reminders**: toolbar badge with the number due + one daily notification (9 AM, can turn off).
4. **Feedback**: score, what moved up or comes back tomorrow, streak, mastery per video and topic.
5. **Library**: videos grouped by AI topics (1-2 per video, reusing existing topic names).
6. **On-device only**: chrome.storage.local, no account, no sync, no server.

## Later
- Feynman mode: explain it back, typed and by voice, with Nano feedback.
- Full-page hub as an option next to the side panel.
- Other review modes: flashcards, pause-and-recall during the video.
- Export/backup; sync across devices.

## Key risks and how we test them
- **Transcript access**: YouTube gates caption URLs behind a player token. We capture the
  player's own request. The eval measures success rate and route per video.
- **Nano question quality**: the eval scores keep rate, drop reasons, speed, and a read-through
  of every question for main ideas vs trivia, believable wrong answers and wrong keys.
- **Context window**: long transcripts are chunked; questions are spread across chunks.
