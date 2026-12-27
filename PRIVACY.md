# Recall Loop privacy policy

_Last updated: December 23, 2026_

Recall Loop is a Chrome extension that turns YouTube videos you have watched into spaced review quizzes. It is built to keep everything on your computer.

## The short version

- Recall Loop has **no servers, no account and no analytics**. It sends nothing to its developer or anyone else.
- Questions are written and answers are graded by **Gemini Nano, the AI model built into Chrome**, which runs on your computer.
- Your library lives **only in this browser** (`chrome.storage`). Uninstalling the extension deletes it.

## What Recall Loop stores, on your computer only

| What | Why |
| --- | --- |
| Videos you chose to review: ID, title, channel, length, topic tags | To build your library |
| The video's transcript, and the key ideas taken from it | To write a fresh question at each review |
| Questions, your answers, confidence taps and review dates | To schedule reviews (spaced repetition) |
| Settings (reminder time, daily goal, session size) | Synced by Chrome across your own signed-in browsers, if you use Chrome sync |

Nothing on this list leaves your computer, except settings through your own Chrome sync.

## What Recall Loop reads from YouTube, and when

Recall Loop only runs on `www.youtube.com`. It reads a video's transcript **only when you click "Review this video"**. To get it, a small script in the page watches for the caption request that YouTube's own player makes, and reads the same captions again. If that does not work, it reads YouTube's transcript panel. The transcript stays on your computer. Recall Loop does not read your YouTube account, history, comments or any other site.

The only network requests Recall Loop causes go to YouTube itself, for that video's captions.

## Microphone (optional)

In "Explain it" mode you can speak your explanation instead of typing it. The microphone is used only while you hold the record button, after Chrome asks for your permission. The audio is turned into text by Gemini Nano on your computer and is **never saved or sent anywhere**. Only the text is kept, with your explanation.

## Notifications

If you turn on the daily reminder, Chrome shows a notification when reviews are due. You can turn it off in Recall Loop's Settings.

## Deleting or keeping your data

- **Delete everything:** remove the extension (right-click its icon, then "Remove from Chrome").
- **Keep a copy or move to another computer:** Settings, then "Export backup". The file is saved to your Downloads folder and stays under your control. "Import backup" reads it back.

## Children

Recall Loop is not directed at children under 13 and collects no personal information from anyone.

## Changes

If this policy changes, the new version will be posted at this address with a new date. Recall Loop is open source: you can read exactly what it does at https://github.com/linproperty919-lab/recall-loop.

## Contact

Questions or concerns: open an issue at https://github.com/linproperty919-lab/recall-loop/issues.
