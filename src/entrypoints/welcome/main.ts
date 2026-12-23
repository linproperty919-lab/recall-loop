/** First-run page: what Recall Loop does, how to open it, privacy, and a Gemini Nano check. */
import { aiAvailability, createModel, type AiAvailability } from '@/lib/ai';
import { h } from '@/lib/dom';
import { SYSTEM_PROMPT } from '@/lib/schema';
import { PRIVACY_URL } from '../sidepanel/settings-view';

const app = document.getElementById('app')!;

function checkBox(av: AiAvailability): HTMLElement {
  const box = h('div', { class: 'card check', role: 'status' }, h('h2', {}, 'Can this computer run it?'));
  if (av === 'available') {
    box.classList.add('ok');
    box.append(h('div', {}, '✓ Yes. Gemini Nano is ready on this computer.'));
  } else if (av === 'downloadable' || av === 'downloading') {
    const bar = h('div', { style: 'width:0%' });
    const btn = h('button', { class: 'primary' }, av === 'downloading' ? 'Downloading…' : 'Download Gemini Nano now');
    const note = h('div', { class: 'small muted' });
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Downloading…';
      try {
        const m = await createModel({ system: SYSTEM_PROMPT, onDownloadProgress: (f) => (bar.style.width = `${Math.round(f * 100)}%`) });
        m.destroy();
        box.replaceWith(checkBox('available'));
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'Try again';
        note.textContent = `Download failed: ${(e as Error).message}`;
      }
    });
    box.append(
      h('div', {}, 'Almost. Chrome needs to download Gemini Nano once (about 4 GB; keep at least 22 GB of disk space free). After that it works offline and nothing leaves your computer.'),
      h('div', { class: 'progress' }, bar),
      btn,
      note,
    );
  } else {
    box.classList.add('error');
    box.append(
      h('div', {}, av === 'unsupported'
        ? "Not in this browser. Recall Loop needs Chrome's built-in AI (Gemini Nano): desktop Chrome 138 or newer on Windows, Mac, Linux or a Chromebook Plus."
        : "Not right now. Gemini Nano needs 22 GB of free disk space and either 16 GB of RAM with 4 or more CPU cores, or a graphics card with more than 4 GB of memory."),
      h('div', { class: 'small muted', style: 'margin-top:6px' }, 'You can check the details at chrome://on-device-internals (paste it into the address bar).'),
    );
  }
  return box;
}

async function render() {
  const av = await aiAvailability();
  app.append(
    h('h1', {}, 'Remember what you learn on YouTube'),
    h('div', { class: 'muted' }, 'Recall Loop turns a video you just watched into a short quiz, then brings the ideas back over the next weeks with a new question each time. Spacing reviews out like this is what makes things stick.'),
    checkBox(av),
    h('div', { class: 'card' },
      h('h2', {}, 'How to use it'),
      h('ol', {},
        h('li', {}, 'Pin Recall Loop: click the puzzle-piece icon next to the address bar, then the pin next to Recall Loop.'),
        h('li', {}, 'Watch a YouTube video that teaches something (in English, with captions).'),
        h('li', {}, 'Click the Recall Loop icon to open its side panel, then "Review this video".'),
        h('li', {}, 'Come back when the icon shows a number. Reviews take a few minutes.'),
      ),
    ),
    h('div', { class: 'card' },
      h('h2', {}, 'Private by design'),
      h('div', { class: 'muted' }, 'Everything happens on this computer. Recall Loop has no servers and no account, and sends nothing anywhere. It reads a video\u2019s transcript only when you click "Review this video", and keeps your library in this browser. You can export a backup from Settings.'),
      h('div', { style: 'margin-top:8px' }, h('a', { class: 'secondary', href: PRIVACY_URL, target: '_blank', rel: 'noopener' }, 'Read the privacy policy')),
    ),
  );
}

render();
