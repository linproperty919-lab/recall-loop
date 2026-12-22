/**
 * Voice answers, transcribed on-device by Gemini Nano (audio input). Nothing is uploaded.
 * Side panels can't show the microphone prompt, so the first time we open a small tab to ask.
 */
import { audioAvailability, transcribe } from '@/lib/ai';
import { h } from '@/lib/dom';
import { TRANSCRIBE_PROMPT } from '@/lib/schema';

const MAX_MS = 90_000;

/** A record button that appends the transcript to `target`. Null if this device can't do audio. */
export async function voiceButton(target: HTMLTextAreaElement): Promise<HTMLElement | null> {
  const av = await audioAvailability();
  if (av !== 'available' && av !== 'downloadable' && av !== 'downloading') return null;
  const btn = h('button', { class: 'secondary', type: 'button' }, '🎙 Speak');
  const status = h('span', { class: 'small muted' });
  let recorder: MediaRecorder | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    if (recorder?.state === 'recording') recorder.stop();
  };

  btn.addEventListener('click', async () => {
    if (recorder?.state === 'recording') return stop();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      status.textContent = 'Allow the microphone in the tab that just opened, then press Speak again.';
      browser.tabs.create({ url: browser.runtime.getURL('/mic.html') });
      return;
    }
    const chunks: Blob[] = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      btn.textContent = '🎙 Speak';
      btn.setAttribute('disabled', '');
      status.textContent = 'Turning your words into text on this device…';
      try {
        const text = await transcribe(new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' }), TRANSCRIBE_PROMPT);
        target.value = [target.value.trim(), text].filter(Boolean).join(' ');
        target.dispatchEvent(new Event('input'));
        status.textContent = '';
      } catch (e) {
        status.textContent = `Couldn't transcribe that: ${(e as Error).message}. You can type instead.`;
      } finally {
        btn.removeAttribute('disabled');
      }
    };
    recorder.start();
    btn.textContent = '⏹ Stop';
    status.textContent = 'Listening… (up to 90 seconds)';
    timer = setTimeout(stop, MAX_MS);
  });

  return h('span', { class: 'row' }, btn, status);
}
