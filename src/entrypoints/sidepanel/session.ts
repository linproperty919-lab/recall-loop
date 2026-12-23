/**
 * One quiz or review session. For reviews every idea gets a fresh question at its level
 * (prepared one step ahead so there's little waiting), a confidence tap, and missed ideas
 * come back once at the end.
 */
import { aiAvailability } from '@/lib/ai';
import { clear, h } from '@/lib/dom';
import { FORMAT_LABEL, fallbackItem, freshItem, gradeAnswer, type Idea, type ReviewItem, type Verdict } from '@/lib/review';
import { INTERVAL_DAYS, gradeFrom, streak, type Card, type Grade } from '@/lib/srs';
import { answeredToday, applyAnswer, getSessions, getSettings, getTranscript, type AnswerResult, type SessionLog, type VideoEntry } from '@/lib/storage';
import { app, getJudge, getModel, nav, ui } from './ui';
import { voiceButton } from './voice';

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
    head.textContent = `${!first ? 'Try again · ' : ''}${Math.min(i + 1, queue.length)} of ${queue.length} · ${FORMAT_LABEL[item.format]} · ${entry.idea.title}`;
    card.append(h('div', { class: 'question' }, item.question));

    const record = (grade: Grade, confidentMiss = false) => {
      if (!first) return;
      outcomes.push({ ideaId: entry.idea.id, grade, question: item.question, confidentMiss, statement: entry.idea.statement });
      if (grade === 'reset') missed.push(entry);
      const answer = { ideaId: entry.idea.id, grade, asked: item.question, confidentMiss };
      saving = saving
        .then(() => applyAnswer(answer, log, { dueBy: started, first: spec.kind === 'first' }))
        .then((r) => r && results.push(r))
        .catch(() => {});
    };
    const next = (before?: () => void) =>
      h('div', { style: 'margin-top:12px' }, h('button', { class: 'primary', onclick: () => { before?.(); i++; show(); } }, i + 1 < queue.length || (!relearn && missed.length) || item.kind === 'open' ? 'Next' : 'Finish'));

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
              record(gradeFrom(correct ? 'correct' : 'incorrect', sure), !correct && sure === true);
              card.append(feedback(correct ? 'Right.' : sure ? 'Not quite, and you were sure. Worth a close look:' : 'Not quite.', choice.explanation, choice.quote), next());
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
      card.append(opts);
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
        const fb = feedback(title, result.feedback, open.quote, open.reference);
        card.append(fb);
        if (verdict !== 'correct' && answer.trim()) {
          const override = h('button', { class: 'tab small' }, 'I was right');
          override.addEventListener('click', () => {
            verdict = 'correct';
            override.replaceWith(h('span', { class: 'small muted' }, 'Marked as right.'));
          });
          fb.append(h('div', { style: 'margin-top:6px' }, override));
        }
        // Record on Next, so an override counts.
        card.append(next(() => record(gradeFrom(verdict, undefined))));
      };
      check.addEventListener('click', () => submit(box.value));
      idk.addEventListener('click', () => submit(''));
    }
  };

  const finish = async () => {
    await saving;
    const right = outcomes.filter((o) => o.grade !== 'reset').length;
    let detail: HTMLElement;
    if (spec.kind === 'first' && spec.video) {
      detail = h('div', { class: 'muted' }, `Saved under ${spec.video.topics.join(' and ')}. Tomorrow you'll get new questions on these ${spec.video.questions.length} ideas, and they get harder as you master them.`);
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
    clear(app);
    app.append(
      h('div', { class: 'card' },
        h('div', { class: 'big' }, `${right} / ${outcomes.length}`),
        h('div', {}, scoreLine(right, outcomes.length)),
        h('div', { style: 'margin-top:8px' }, detail),
        confident.length
          ? h('div', { class: 'notice', style: 'margin-top:10px' }, h('strong', {}, 'You were sure, but these slipped: '), h('ul', {}, ...confident.map((c) => h('li', {}, c.statement))), h('div', { class: 'small muted' }, 'Confident mistakes are the ones you fix fastest when you look at them now.'))
          : null,
        h('div', { class: 'small muted', style: 'margin-top:8px' }, `Today: ${today} / ${settings.dailyGoal} reviews${today >= settings.dailyGoal ? ' ✓' : ''} · streak ${st} day${st === 1 ? '' : 's'}`),
        h('div', { class: 'row', style: 'margin-top:12px' },
          spec.kind === 'first' && spec.video
            ? h('button', { class: 'primary', onclick: () => { ui.busy = false; import('./feynman-view').then((m) => m.showFeynman(spec.video!.videoId)); } }, 'Explain it back (2 min)')
            : null,
          more.length
            ? h('button', { class: spec.kind === 'first' ? 'secondary' : 'primary', onclick: () => startSession({ ...spec, entries: more }) }, `Keep going (${more.length} more)`)
            : null,
          h('button', { class: 'secondary', onclick: () => { ui.busy = false; nav.home(); } }, 'Done'),
        ),
      ),
    );
  };

  await show();
}

function feedback(title: string, body: string, quote: string, reference?: string): HTMLElement {
  return h('div', { class: 'feedback' },
    h('strong', {}, `${title} `),
    body,
    reference ? h('div', { style: 'margin-top:6px' }, h('span', { class: 'small muted' }, 'Answer: '), reference) : null,
    quote ? h('blockquote', {}, `“${quote}”`) : null,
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
