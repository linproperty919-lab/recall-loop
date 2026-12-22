/**
 * Feynman mode: explain the video as if to a friend (type or speak). Nano checks which key
 * ideas you covered, flags mistakes and jargon, and asks one follow-up. Ideas you missed
 * come back in tomorrow's review.
 */
import { clear, h } from '@/lib/dom';
import { checkExplanation, feynmanScore, type FeynmanResult } from '@/lib/feynman';
import { gradeAnswer, ideasOf, type Idea } from '@/lib/review';
import { bringForward, getVideo, logSession } from '@/lib/storage';
import { app, getJudge, getModel, nav, ui } from './ui';
import { voiceButton } from './voice';

export async function showFeynman(videoId: string): Promise<void> {
  const video = await getVideo(videoId);
  if (!video) return nav.library();
  const ideas = ideasOf(video);
  ui.busy = true;
  ui.onResults = false;
  clear(app);
  const box = h('textarea', { rows: '8', placeholder: 'Explain it like you would to a friend who missed the video. What is it about, what are the key points, and why do they matter?' }) as HTMLTextAreaElement;
  const count = h('span', { class: 'small muted' }, '0 words');
  box.addEventListener('input', () => {
    const n = box.value.trim() ? box.value.trim().split(/\s+/).length : 0;
    count.textContent = `${n} word${n === 1 ? '' : 's'}`;
  });
  const check = h('button', { class: 'primary' }, 'Check my explanation');
  const row = h('div', { class: 'row', style: 'margin-top:8px' }, check, count);
  const card = h('div', { class: 'card' },
    h('div', { class: 'small muted' }, 'Explain it back'),
    h('h2', {}, video.title),
    h('div', { class: 'muted small', style: 'margin-bottom:8px' }, `Teaching is one of the fastest ways to learn. Aim for the ${Math.min(4, ideas.length)} ideas that matter most, in plain words.`),
    box,
    row,
  );
  app.append(card, h('button', { class: 'tab', onclick: () => { ui.busy = false; nav.detail(videoId); } }, '← Back'));
  voiceButton(box).then((v) => v && row.insertBefore(v, count));
  box.focus();

  check.addEventListener('click', async () => {
    check.disabled = true;
    box.readOnly = true;
    const wait = h('div', { class: 'muted small' }, 'Reading your explanation…');
    card.append(wait);
    let r: FeynmanResult;
    try {
      r = await checkExplanation(await getJudge(), { title: video.title, ideas, explanation: box.value });
    } catch (e) {
      wait.textContent = `Couldn't check it: ${(e as Error).message}`;
      check.disabled = false;
      box.readOnly = false;
      return;
    }
    wait.remove();
    await showResult(video.videoId, video.title, ideas, box.value, r);
  });
}

async function showResult(videoId: string, title: string, ideas: Idea[], explanation: string, r: FeynmanResult) {
  const score = feynmanScore(r, ideas.length);
  const missedIds = [...r.missed, ...r.partly].map((i) => ideas[i]!.id);
  const enough = explanation.trim().split(/\s+/).length >= 8;
  if (enough) {
    await logSession({ at: Date.now(), kind: 'feynman', total: ideas.length, correct: r.covered.length });
    if (missedIds.length) await bringForward(missedIds);
  }
  ui.onResults = true;
  clear(app);
  const ideaList = (idx: number[], cls: string, label: string) =>
    idx.length
      ? h('div', { class: `ideas ${cls}` }, h('div', { class: 'small muted' }, label), h('ul', {}, ...idx.map((i) => h('li', {}, ideas[i]!.statement, h('blockquote', {}, `“${ideas[i]!.quote}”`)))))
      : null;
  const follow = h('div', { class: 'card' });
  if (r.followUp && enough) {
    const ans = h('textarea', { rows: '3', placeholder: 'Your answer' }) as HTMLTextAreaElement;
    const go = h('button', { class: 'secondary' }, 'Answer');
    follow.append(h('div', { class: 'small muted' }, 'One follow-up question'), h('div', { class: 'question' }, r.followUp), ans, h('div', { style: 'margin-top:8px' }, go));
    go.addEventListener('click', async () => {
      go.disabled = true;
      ans.readOnly = true;
      const fb = h('div', { class: 'feedback' }, 'Checking…');
      follow.append(fb);
      try {
        const g = await gradeAnswer(await getJudge(), {
          idea: ideas.map((i) => i.statement).join(' '),
          quote: ideas.map((i) => i.quote).join(' … '),
          question: r.followUp,
          reference: 'Any answer consistent with the key ideas above and the quotes.',
          answer: ans.value,
        });
        fb.textContent = '';
        fb.append(h('strong', {}, { correct: 'Nice. ', partly: 'Partly. ', incorrect: 'Not quite. ' }[g.verdict]), g.feedback);
      } catch {
        fb.textContent = "Couldn't check that one.";
      }
    });
  } else if (r.followUp) {
    follow.append(h('div', {}, r.followUp));
  }
  app.append(
    h('div', { class: 'card' },
      h('div', { class: 'small muted' }, `Explain it back · ${title}`),
      h('div', { class: 'big' }, `${score}%`),
      h('div', {}, `You covered ${r.covered.length} of ${ideas.length} key ideas${r.partly.length ? `, and touched on ${r.partly.length} more` : ''}.`),
      r.praise ? h('div', { class: 'muted', style: 'margin-top:6px' }, r.praise) : null,
      ideaList(r.covered, 'good', 'Covered'),
      ideaList(r.partly, 'partly', 'Partly'),
      ideaList(r.missed, 'missed', 'Not mentioned'),
      r.mistakes.length ? h('div', { class: 'notice' }, h('strong', {}, 'May be off: '), h('ul', {}, ...r.mistakes.map((m) => h('li', {}, m)))) : null,
      r.jargon.length ? h('div', { class: 'small muted', style: 'margin-top:6px' }, `Could you say these more simply? ${r.jargon.join(', ')}`) : null,
      enough && missedIds.length ? h('div', { class: 'small muted', style: 'margin-top:8px' }, `The ${missedIds.length} you missed or half-covered come back in tomorrow's review.`) : null,
    ),
    follow.childNodes.length ? follow : '',
    h('div', { class: 'row' },
      h('button', { class: 'secondary', onclick: () => showFeynman(videoId) }, 'Try again'),
      h('button', { class: 'primary', onclick: () => { ui.busy = false; nav.home(); } }, 'Done'),
    ),
  );
}
