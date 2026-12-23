# Chrome Web Store listing: Recall Loop

## Name
Recall Loop

## Summary (manifest description, max 132 characters)
Remember what you watch on YouTube: spaced reviews with a fresh question each time, written on your device by Gemini Nano.

## Category
Education

## Description

**Needs Chrome's built-in AI (Gemini Nano): desktop Chrome 138+ on Windows 10/11, macOS 13+, Linux or Chromebook Plus, with 22 GB of free disk space and either 16 GB of RAM (4+ CPU cores) or a GPU with more than 4 GB of memory. English videos with captions.** The welcome page checks your computer as soon as you install.

You watched a great video last week. How much of it can you still explain? Recall Loop helps you keep what you learn from YouTube.

**How it works**
1. Watch a YouTube video that teaches something, then click "Review this video" in the Recall Loop side panel. You get a short quiz on its key ideas.
2. Each idea comes back on a spaced schedule (1, 3, 7, 16, 35 days). Every review asks a new question about it, so you recall the idea instead of memorizing an answer.
3. Mix in typed answers, "explain it like a teacher" mode, and a sure/unsure tap that brings back the ideas you were confidently wrong about. A badge on the icon tells you when reviews are due.

**Private by design**
Questions are written and answers are graded on your computer by Chrome's built-in Gemini Nano. Recall Loop has no servers, no account and no analytics. It reads a video's transcript only when you click, and your library stays in your browser. Export a backup any time from Settings.

**Limits for now:** English videos with captions; no Shorts or live streams; desktop Chrome only.

Privacy policy: https://github.com/linproperty919-lab/recall-loop/blob/main/PRIVACY.md
Open source: https://github.com/linproperty919-lab/recall-loop

## Images (store/images, made by `node scripts/store-images.mjs` after `npm run build`)
- Screenshots, 1280x800: 1-home.png, 2-review.png, 3-library.png, 4-private.png
- Small promo tile, 440x280: promo-440x280.png
- Icon, 128x128: public/icon/128.png

## Privacy tab answers
- Single purpose: Turns YouTube videos the user chooses into spaced-repetition quizzes and schedules reviews.
- storage / unlimitedStorage: keeps the library, transcripts and review history on the device (transcripts can be large).
- sidePanel: the app's interface, next to the video.
- alarms: updates the due-count badge and the optional daily reminder.
- notifications: the optional daily "reviews are due" reminder (can be turned off in Settings).
- Host permission www.youtube.com: reads the open video's captions when the user clicks "Review this video".
- Remote code: No.
- Data collected: none. (Website content is processed on the device only and never transmitted.)
- Certify: not sold, not used for unrelated purposes, not used for creditworthiness.
