/**
 * One quiz or review session. For reviews every idea gets a fresh question at its level
 * (prepared one step ahead so there's little waiting), a confidence tap, and missed ideas
 * come back once at the end.
 */
import { aiAvailability } from '@/lib/ai';
import { clear, dueLabel, h } from '@/lib/dom';
import { FORMAT_LABEL, fallbackItem, freshItem, gradeAnswer, type Idea, type ReviewItem, type Verdict } from '@/lib/review';
import { INTERVAL_DAYS, gradeFrom, streak, type Card, type Grade } from '@/lib/srs';
import { answeredToday, applyAnswer, getSessions, getSettings, getTranscript, type AnswerResult, type SessionLog, type VideoEntry } from '@/lib/storage';
import { app, getJudge, getModel, nav, ui } from './ui';
import { voiceButton } from './voice';
import { watchButton } from './jump';

export interface SessionEntry {
  idea: Idea;
  card?: Card;
  /** Another idea from the same topic, for "connect" questions. */
  other?: Idea;
}

export interface SessionSpec {
  kind: 'first' | 'review';
  entries: SessionEntry[];
  /** The new video, for the first quiz. */
  video?: VideoEntry;
  /** Due ideas left after this session ("keep going"). */
  remaining?: () => Promise<SessionEntry[]>;
}

interface Outcome {
  ideaId: string;
  grade: Grade;
  question: string;
  confidentMiss: boolean;
  statement: string;
  /** The learner flagged the question as wrong or unclear: it isn't scored. */
  disputed?: boolean;
}

export async function startSession(spec: SessionSpec): Promise<void> {
  ui.busy = true;
  ui.onResults = false;
  const useAi = spec.kind === 'review' && (await aiAvailability()) === 'available';
  const transcripts = new Map<string, Promise<string | undefined>>();
  const transcriptOf = (videoId: string) => {
    if (!transcripts.has(videoId)) transcripts.set(videoId, getTranscript(videoId));
    return transcripts.get(videoId)!;
  };

  const queue: SessionEntry[] = spec.entries.slice();
  const items = new Map<number, Promise<ReviewItem>>();
  const prep = (i: number): Promise<ReviewItem> | undefined => {
    const e = queue[i];
    if (!e) return undefined;
    if (!items.has(i)) {
      items.set(
        i,
        !useAi || !e.card
          ? Promise.resolve(fallbackItem(e.idea))
          : (async () => freshItem(await getModel(), { card: e.card!, idea: e.idea, other: e.other, transcript: await transcriptOf(e.idea.videoId) }))(),
      );
    }
    return items.get(i);
  };

  const outcomes: Outcome[] = [];
  const missed: SessionEntry[] = [];
  // Each answer is saved as soon as it's given (in order), so leaving halfway keeps it.
  const started = Date.now();
  const log: SessionLog = { at: started, kind: spec.kind, total: 0, correct: 0, up: 0 };
  const results: AnswerResult[] = [];
  let saving: Promise<unknown> = Promise.resolve();
  let relearn = false;
  let i = 0;

  const show = async () => {
    if (!ui.busy) return;
    if (i >= queue.length) {
      if (!relearn && missed.length) {
        relearn = true;
        const start = queue.length;
        queue.push(...missed);
        // Relearning reuses the item they just saw, so it's a real second look, not a new puzzle.
        missed.forEach((m, k) => items.set(start + k, items.get(queue.indexOf(m))!));
      } else return void finish();
    }
    const entry = queue[i]!;
    const first = i < spec.entries.length;
    clear(app);
    const pct = Math.round((i / queue.length) * 100);
    const head = h('div', { class: 'small muted' });
    const card = h('div', { class: 'card' }, head, h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })));
    app.append(card);
    let item: ReviewItem;
    if (!items.has(i)) {
      card.append(h('div', { class: 'muted' }, 'Writing a fresh question…'));
    }
    try {
      item = await prep(i)!;
    } catch {
      item = fallbackItem(entry.idea);
    }
    prep(i + 1); // get the next one ready while they answer this one
    if (!ui.busy) return;
    clear(card).append(head, h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })));
    const mainCount = spec.entries.length;
    head.textContent = first
      ? `${i + 1} of ${mainCount} · ${FORMAT_LABEL[item.format]} · ${entry.idea.title}`
      : `Try again · ${i - mainCount + 1} of ${queue.length - mainCount} · ${entry.idea.title}`;
    const qEl = h('div', { class: 'question', tabindex: '-1' }, item.question);
    card.append(qEl);
    qEl.focus({ preventScroll: true }); // keep keyboard and screen-reader users on the new question
    window.scrollTo(0, 0);

    const record = (grade: Grade, confidentMiss = false, disputed = false) => {
      if (!first) return;
      // A disputed question holds the idea where it is (no penalty) and gets a fresh question next time.
      if (disputed) grade = 'hold';
      outcomes.push({ ideaId: entry.idea.id, grade, question: item.question, confidentMiss: confidentMiss && !disputed, statement: entry.idea.statement, disputed });
      if (grade === 'reset') missed.push(entry);
      const answer = { ideaId: entry.idea.id, grade, asked: item.question, confidentMiss };
      saving = saving
        .then(() => applyAnswer(answer, log, { dueBy: started, first: spec.kind === 'first' }))
        .then((r) => r && results.push(r))
        .catch(() => {});
    };
    let advanced = false;
    const next = (before?: () => void) => {
      let saved = false;
      const commit = () => { if (saved) return; saved = true; ui.pending = null; before?.(); };
      ui.pending = commit;
      const btn = h('button', { class: 'primary next', onclick: () => { if (advanced) return; advanced = true; commit(); i++; show(); } }, i + 1 < queue.length || (!relearn && missed.length) || item.kind === 'open' ? 'Next' : 'Finish');
      setTimeout(() => btn.focus({ preventScroll: true }));
      return h('div', { style: 'margin-top:12px' }, btn);
    };
    // "This question is wrong or unclear": not scored, and the retry round skips it.
    const disputeLink = (onDispute: () => void) => {
      const b = h('button', { class: 'tab small dispute', type: 'button' }, 'This question is wrong or unclear');
      b.addEventListener('click', () => { onDispute(); b.replaceWith(h('div', { class: 'small muted dispute' }, "Thanks. It won't count, and you'll get a different question on this idea next time.")); });
      return b;
    };

    if (item.kind === 'choice') {
      const choice = item;
      const opts = h('div', { class: 'options' });
      const buttons = choice.options.map((o, j) =>
        h('button', {
          class: 'option',
          onclick: () => {
            buttons.forEach((b) => (b.disabled = true));
            buttons[j]!.classList.add('picked');
            const correct = j === choice.answerIndex;
            const reveal = (sure: boolean | undefined) => {
              // Mark right/wrong in words too, not only by colour.
              buttons.forEach((b, k) => {
                if (k === choice.answerIndex) b.classList.add('correct'), b.append(h('span', { class: 'mark' }, k === j ? ' ✓ Your answer' : ' ✓ Correct answer'));
                else if (k === j) b.classList.add('wrong'), b.append(h('span', { class: 'mark' }, ' ✗ Your answer'));
              });
              let disputed = false;
              const fb = feedback(correct ? 'Right.' : sure ? 'Not quite, and you were sure. Worth a close look:' : 'Not quite.', choice.explanation, choice.quote, entry.idea.videoId, undefined, correct ? undefined : choice.options[choice.answerIndex]);
              card.append(fb, h('div', {}, disputeLink(() => (disputed = true))), next(() => record(gradeFrom(correct ? 'correct' : 'incorrect', sure), !correct && sure === true, disputed)));
            };
            // Confidence tap (reviews only): being sure and wrong is the strongest signal to review.
            if (spec.kind === 'review' && first) {
              const row = h('div', { class: 'row confidence' }, h('span', { class: 'small muted' }, 'How sure were you?'));
              const pick = (sure: boolean) => () => { row.remove(); reveal(sure); };
              row.append(h('button', { class: 'secondary', onclick: pick(true) }, 'Sure'), h('button', { class: 'secondary', onclick: pick(false) }, 'Not sure'));
              card.append(row);
            } else reveal(undefined);
          },
        }, `${'ABCD'[j]}. ${o}`),
      );
      opts.append(...buttons);
      card.append(opts, h('div', { class: 'small muted kbd-hint' }, `Keys: 1–${buttons.length} to answer, Enter for next.`));
      const onKey = (e: KeyboardEvent) => {
        if (!card.isConnected) return void document.removeEventListener('keydown', onKey);
        if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
        const t = e.target as HTMLElement | null;
        // Enter goes to Next unless another control has focus (an answered option doesn't count).
        if (e.key === 'Enter' && !(t?.closest?.('button:not(.option), a'))) {
          const nx = card.querySelector<HTMLButtonElement>('button.next');
          if (nx) { e.preventDefault(); nx.click(); }
          return;
        }
        const n = Number(e.key);
        if (n >= 1 && n <= buttons.length && !buttons[n - 1]!.disabled) { e.preventDefault(); buttons[n - 1]!.click(); }
      };
      document.addEventListener('keydown', onKey);
    } else {
      const open = item;
      const box = h('textarea', { rows: open.format === 'short' ? '2' : '4', placeholder: open.format === 'short' ? 'Type your answer' : 'Explain it in your own words' }) as HTMLTextAreaElement;
      const check = h('button', { class: 'primary' }, 'Check');
      const idk = h('button', { class: 'secondary' }, "I don't know");
      const row = h('div', { class: 'row', style: 'margin-top:8px' }, check, idk);
      card.append(box, row);
      if (open.format !== 'short') voiceButton(box).then((v) => v && row.append(v));
      box.focus();
      const submit = async (answer: string) => {
        check.disabled = idk.disabled = true;
        box.readOnly = true;
        const wait = h('div', { class: 'muted small' }, 'Checking your answer…');
        card.append(wait);
        let result: { verdict: Verdict; feedback: string };
        try {
          result = await gradeAnswer(await getJudge(), { idea: entry.idea.statement, quote: open.quote, question: open.question, reference: open.reference, answer });
        } catch {
          result = { verdict: 'partly', feedback: "I couldn't check this one. Compare with the answer below." };
        }
        wait.remove();
        row.remove();
        let verdict = result.verdict;
        const title = { correct: 'Right.', partly: 'Partly right.', incorrect: 'Not quite.' }[verdict];
        const fb = feedback(title, result.feedback, open.quote, entry.idea.videoId, open.reference);
        card.append(fb);
        let disputed = false;
        if (verdict !== 'correct' && answer.trim()) {
          const override = h('button', { class: 'secondary' }, 'I was right');
          override.addEventListener('click', () => {
            verdict = 'correct';
            override.replaceWith(h('span', { class: 'small muted' }, 'Marked as right.'));
          });
          fb.append(h('div', { style: 'margin-top:6px' }, override));
        }
        card.append(h('div', {}, disputeLink(() => (disputed = true))));
        // Record on Next, so an override or a dispute counts.
        card.append(next(() => record(gradeFrom(verdict, undefined), false, disputed)));
      };
      check.addEventListener('click', () => submit(box.value));
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !check.disabled) { e.preventDefault(); check.click(); } });
      idk.addEventListener('click', () => submit(''));
    }
  };

  const finish = async () => {
    await saving;
    const scored = outcomes.filter((o) => !o.disputed);
    const right = scored.filter((o) => o.grade !== 'reset').length;
    const flagged = outcomes.length - scored.length;
    let detail: HTMLElement;
    if (spec.kind === 'first' && spec.video) {
      detail = h('div', { class: 'muted' }, `That was your first recall. Saved under ${spec.video.topics.join(' and ')}. The review tomorrow is what makes it stick: you'll get new questions on these ${spec.video.questions.length} ideas, and they get harder as they settle in.`);
    } else {
      const scheduled = results.filter((r) => !r.practice);
      const practice = results.filter((r) => r.practice);
      const up = scheduled.filter((u) => u.after.box > u.before.box);
      const held = scheduled.filter((u) => u.after.lastCorrect && u.after.box === u.before.box);
      const reset = scheduled.filter((u) => !u.after.lastCorrect);
      const furthest = Math.max(0, ...up.map((u) => INTERVAL_DAYS[u.after.box]!));
      detail = h('div', { class: 'muted' },
        up.length ? `${up.length} moved up${furthest ? ` (the longest now waits ${furthest} days)` : ''}. ` : '',
        held.length ? `${held.length} stay at their level. ` : '',
        scheduled.length ? (reset.length ? `${reset.length} back tomorrow. ` : 'Nothing missed. ') : '',
        practice.length ? `${practice.length} weren't due yet, so this was practice: their schedule didn't change${practice.some((p) => p.after.due < p.before.due) ? ', except misses come back tomorrow' : ''}.` : '',
      );
    }
    ui.onResults = true; // stay "busy" so storage updates don't re-render over the results
    const [sessions, settings] = await Promise.all([getSessions(), getSettings()]);
    const st = streak(sessions.filter((s) => s.total > 0).map((s) => s.at));
    const today = answeredToday(sessions);
    const confident = outcomes.filter((o) => o.confidentMiss);
    const more = spec.remaining ? await spec.remaining() : [];
    const missedOnes = scored.filter((o) => o.grade === 'reset' && !o.confidentMiss);
    const missedList = () =>
      missedOnes.length
        ? h('div', { style: 'margin-top:10px' }, h('strong', {}, 'To look at again:'), h('ul', { class: 'missed' }, ...missedOnes.map((o) => h('li', {}, o.statement))))
        : null;
    const nextReview = () => {
      const dues = results.map((r) => r.after.due);
      if (!dues.length) return null;
      return h('div', { class: 'small', style: 'margin-top:8px' }, `Next review: ${dueLabel(Math.min(...dues))}.`);
    };
    clear(app);
    app.append(
      h('div', { class: 'card' },
        h('div', { class: 'big' }, `${right} / ${scored.length}`),
        h('div', {}, scoreLine(right, scored.length)),
        h('div', { style: 'margin-top:8px' }, detail),
        flagged ? h('div', { class: 'small muted', style: 'margin-top:4px' }, `${flagged} question${flagged === 1 ? '' : 's'} you flagged didn't count.`) : null,
        missedList(),
        nextReview(),
        confident.length
          ? h('div', { class: 'notice', style: 'margin-top:10px' }, h('strong', {}, 'You were sure, but these slipped: '), h('ul', {}, ...confident.map((c) => h('li', {}, c.statement))), h('div', { class: 'small muted' }, 'Confident mistakes are the ones you fix fastest when you look at them now.'))
          : null,
        h('div', { class: 'small muted', style: 'margin-top:8px' }, `Today: ${today} / ${settings.dailyGoal} reviews${today >= settings.dailyGoal ? ' ✓' : ''} · streak ${st} day${st === 1 ? '' : 's'}`),
        h('div', { class: 'row', style: 'margin-top:12px' },
          spec.kind === 'first' && spec.video
            ? h('button', { class: 'secondary', onclick: () => { ui.busy = false; import('./feynman-view').then((m) => m.showFeynman(spec.video!.videoId)); } }, 'Explain it back (2 min)')
            : null,
          more.length
            ? h('button', { class: spec.kind === 'first' ? 'secondary' : 'primary', onclick: () => startSession({ ...spec, entries: more }) }, `Keep going (${more.length} more)`)
            : null,
          h('button', { class: spec.kind === 'first' || !more.length ? 'primary' : 'secondary', onclick: () => { ui.busy = false; nav.home(); } }, 'Done'),
        ),
      ),
    );
  };

  await show();
}

function feedback(title: string, body: string, quote: string, videoId: string, reference?: string, rightAnswer?: string): HTMLElement {
  // role=status: screen readers announce "Right." / "Not quite." as soon as it appears.
  return h('div', { class: 'feedback', role: 'status' },
    h('strong', {}, `${title} `),
    rightAnswer ? h('span', { class: 'sr-only' }, `The right answer is: ${rightAnswer}. `) : null,
    body,
    reference ? h('div', { style: 'margin-top:6px' }, h('span', { class: 'small muted' }, 'Answer: '), reference) : null,
    quote ? h('blockquote', {}, `“${quote}”`) : null,
    quote ? watchButton(videoId, quote) : null,
  );
}

function scoreLine(right: number, total: number): string {
  if (!total) return 'No questions answered.';
  const r = right / total;
  if (r === 1) return 'Perfect. That is sticking.';
  if (r >= 0.7) return 'Solid. The misses come back sooner so they catch up.';
  if (r >= 0.4) return 'Halfway there. Short reviews over the next few days make the difference.';
  return "Tough one. That's normal; struggling to recall is what makes it stick.";
}
