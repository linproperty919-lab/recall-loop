/**
 * Build report.md + summary.json for one eval run folder.
 *   npx tsx eval/report.ts eval/results/2026-12-20-2140
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EvalRecord } from './page-entry';
import { addExtras, scoreExtras, scoreRubric, scoreVideo, summarize, type ExtrasScore, type RubricEntry } from './score';

const dir = process.argv[2];
if (!dir) throw new Error('usage: tsx eval/report.ts <run folder>');
const records: EvalRecord[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && f !== 'summary.json' && f !== 'rubric.json')
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

const scores = records.map(scoreVideo);
const sum = summarize(scores);
const extras = records.map((r) => scoreExtras(r.extras, r.quiz?.questions));
const ex = extras.reduce(addExtras, scoreExtras(undefined));
const rubricPath = join(dir, 'rubric.json');
const rubric = existsSync(rubricPath) ? scoreRubric(JSON.parse(readFileSync(rubricPath, 'utf8')) as Record<string, RubricEntry>) : undefined;
writeFileSync(join(dir, 'summary.json'), JSON.stringify({ summary: sum, extras: ex, rubric, videos: scores }, null, 2) + '\n');

const pct = (x: number) => `${Math.round(x * 100)}%`;
function extrasLines(e: ExtrasScore): string[] {
  if (!e.fresh && !e.graded) return [];
  const r = (a: number, b: number) => (b ? `${a}/${b} (${pct(a / b)})` : 'n/a');
  return [
    `- Fresh review questions: right format ${r(e.freshOk, e.fresh)}; mention "the video" ${e.freshMentionsSource}; too close to the original ${e.freshRepeats}; length giveaways ${e.freshGiveaways}.`,
    `- Grader: agrees ${r(e.graderAgree, e.graded)}; passed a wrong answer ${e.graderFalsePass}; failed a right answer ${e.graderFalseFail}; cut-off answers marked fully right ${r(e.partialPassed, e.partial)}.`,
    `- Feynman: explained ideas seen ${r(e.feynmanHits, e.feynmanExpected)}; ideas wrongly marked covered ${e.feynmanFalseCovers} (in ${e.feynman} videos).`,
  ];
}
const lines: string[] = [];
lines.push(`# Eval run ${dir.split('/').pop()}`, '');
lines.push(
  `- Videos: ${sum.videos}. Transcripts: ${sum.transcriptOk} ok, ${sum.transcriptNone} none, ${sum.transcriptError} failed (sources: ${Object.entries(sum.sources).map(([k, v]) => `${k} ${v}`).join(', ') || 'n/a'}).`,
  `- Quizzes: ${sum.quizzed}, full length ${sum.fullQuizzes}. Questions kept ${sum.totalKept} of ${sum.totalGenerated} generated (${pct(sum.keepRate)}).`,
  `- Right answer is the longest option: ${pct(sum.longestIsAnswer)} of questions (25% would be chance). Length gives it away (much shorter or longer than all wrong ones): ${pct(sum.lengthGiveaway)}; wrong answers rewritten to fix that: ${sum.fixedDistractors}. Any cheap tell (length, only number, echoes the question, twin wrong answers): ${pct(sum.anyGiveaway)}.`,
  `- Time per video: median ${sum.medianSeconds}s, max ${sum.maxSeconds}s.`,
  `- Dropped: ${Object.entries(sum.dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}.`,
  ...extrasLines(ex),
  ...(rubric
    ? [`- Claude's rubric (${rubric.questions} questions): tests a key idea ${pct(rubric.idea)}, right answer key ${pct(rubric.key)}, believable wrong answers ${pct(rubric.distractors)}, stands alone ${pct(rubric.standalone)}; all four ${pct(rubric.allFour)}.`]
    : []),
  '',
  '| Video | Min | Transcript | Tokens | Chunks | Kept/target | Keep rate | Secs |',
  '|---|---|---|---|---|---|---|---|',
);
for (const s of scores) {
  lines.push(
    `| ${s.title.replace(/\|/g, '/')} | ${s.minutes} | ${s.transcript}${s.source ? ` (${s.source})` : ''} | ${s.estTokens ?? ''} | ${s.chunks ?? ''} | ${s.kept ?? ''}/${s.target ?? ''} | ${s.keepRate !== undefined ? pct(s.keepRate) : ''} | ${s.seconds ?? ''} |`,
  );
}
for (const r of records) {
  lines.push('', `## ${r.meta?.title ?? r.videoId}`, '', `https://www.youtube.com/watch?v=${r.videoId}`);
  const s = scoreVideo(r);
  if (s.errors.length) lines.push('', ...s.errors.map((e) => `- ⚠️ ${e}`));
  if (!r.quiz) continue;
  lines.push('', `**Summary:** ${r.quiz.summary || '(none)'}  `, `**Topics:** ${r.quiz.topics.join(', ')}`);
  r.quiz.questions.forEach((q, i) => {
    lines.push('', `${i + 1}. ${q.question}`);
    q.options.forEach((o, j) => lines.push(`   - ${j === q.answerIndex ? '✅' : '▫️'} ${o}`));
    lines.push(`   - _Idea:_ ${q.idea}`, `   - _Why:_ ${q.explanation}`, `   - _Quote:_ "${q.quote}"`);
  });
  if (r.extras) {
    lines.push('', '### Fresh review questions');
    for (const f of r.extras.fresh) {
      const it = f.item;
      lines.push('', `- **box ${f.box} · ${it.format}${it.kind === 'choice' && !it.fresh ? ' (fallback)' : ''}** ${it.question}`);
      if (it.kind === 'choice') it.options.forEach((o, j) => lines.push(`   - ${j === it.answerIndex ? '✅' : '▫️'} ${o}`));
      else lines.push(`   - _Model answer:_ ${it.reference}`);
    }
    lines.push('', '### Grader', '', '| Answer kind | Verdict | Answer | Feedback |', '|---|---|---|---|');
    for (const g of r.extras.grader) lines.push(`| ${g.kind} | ${g.verdict} | ${g.answer.replace(/\|/g, '/')} | ${(g.feedback ?? "").replace(/\|/g, '/')} |`);
    if (r.extras.feynman) {
      const f = r.extras.feynman;
      lines.push('', '### Feynman', '', `Explained ideas ${f.expected.map((i) => i + 1).join(', ')}. Nano: covered ${f.covered.map((i) => i + 1).join(', ') || 'none'}, partly ${f.partly.map((i) => i + 1).join(', ') || 'none'}. Follow-up: ${f.followUp}`);
    }
    if (r.extras.errors.length) lines.push('', ...r.extras.errors.map((e) => `- ⚠️ ${e}`));
  }
}
writeFileSync(join(dir, 'report.md'), lines.join('\n') + '\n');
console.log(join(dir, 'report.md'));
