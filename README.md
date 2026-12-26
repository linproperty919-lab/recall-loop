# Recall Loop

Remember what you learn on YouTube. Click **Review this video** in the side panel and Recall Loop
writes a short quiz from the transcript with Chrome's on-device Gemini Nano, then brings the
ideas back on a spaced schedule so they stick. Nothing leaves your computer.

## How reviews work (research-based)
- **Retrieval practice with a new question each time.** Recall Loop keeps the key ideas and the
  transcript, so every review asks about the same idea from a new angle instead of repeating a card.
- **Desirable difficulty.** Questions get harder as an idea gets stronger: multiple choice, then type
  the answer, then explain why, then apply it to a new situation or connect it to another video.
  Gemini Nano grades typed answers (and you can say "I was right").
- **Confidence.** After each multiple-choice answer you say Sure or Not sure. Sure-and-wrong
  mistakes are shown again at the end; a lucky guess doesn't move the idea up.
- **Spacing.** Ideas return after 1, 3, 7, 16, 35 and 90 days, about 10 at a time with a "keep
  going" option. Practicing an idea before it's due doesn't move its schedule.
- **Back to the source.** Every quote has a "Watch this part" button that jumps the video there,
  and "This question is wrong or unclear" takes a bad question out of the score.
- **Explain it back (Feynman mode).** Explain the video in your own words, typed or spoken (speech
  is turned into text on your computer by Gemini Nano). It shows which key ideas you covered,
  what may be off, jargon to simplify, and asks one follow-up. Missed ideas come back tomorrow.
- **Compete with yesterday's you.** A daily goal, a streak, and this week vs last week.

## Try it
1. `npm install && npm run build`
2. Open `chrome://extensions`, turn on Developer mode, **Load unpacked** -> `.output/chrome-mv3`
3. Open a YouTube video, click the Recall Loop icon, then **Review this video**.

Question quality is checked with real Gemini Nano on real videos (a weekly run on up to 30
videos): see [eval/results](eval/results/README.md).

Needs desktop Chrome 138+ with Gemini Nano available: 22 GB of free disk space and either 16 GB of
RAM with 4+ CPU cores or a GPU with more than 4 GB (see `chrome://on-device-internals`). English
videos with captions; no Shorts or live streams yet.

Your library stays in your browser; export a backup from Settings. Privacy policy: [PRIVACY.md](PRIVACY.md).

MIT licensed.
