/**
 * Build report.md + summary.json for one eval run folder.
 *   npx tsx eval/report.ts eval/results/2026-12-20-2140
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EvalRecord } from './page-entry';
import { scoreVideo, summarize } from './score';

const dir = process.argv[2];
if (!dir) throw new Error('usage: tsx eval/report.ts <run folder>');
const records: EvalRecord[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && f !== 'summary.json')
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

const scores = records.map(scoreVideo);
const sum = summarize(scores);
writeFileSync(join(dir, 'summary.json'), JSON.stringify({ summary: sum, videos: scores }, null, 2) + '\n');

const pct = (x: number) => `${Math.round(x * 100)}%`;
const lines: string[] = [];
lines.push(`# Eval run ${dir.split('/').pop()}`, '');
lines.push(
  `- Videos: ${sum.videos}. Transcripts: ${sum.transcriptOk} ok, ${sum.transcriptNone} none, ${sum.transcriptError} failed (sources: ${Object.entries(sum.sources).map(([k, v]) => `${k} ${v}`).join(', ') || 'n/a'}).`,
  `- Quizzes: ${sum.quizzed}, full length ${sum.fullQuizzes}. Questions kept ${sum.totalKept} of ${sum.totalGenerated} generated (${pct(sum.keepRate)}).`,
  `- Right answer is the longest option: ${pct(sum.longestIsAnswer)} of questions (25% would be chance).`,
  `- Time per video: median ${sum.medianSeconds}s, max ${sum.maxSeconds}s.`,
  `- Dropped: ${Object.entries(sum.dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}.`,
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
    lines.push(`   - _Why:_ ${q.explanation}`, `   - _Quote:_ "${q.quote}"`);
  });
}
writeFileSync(join(dir, 'report.md'), lines.join('\n') + '\n');
console.log(join(dir, 'report.md'));
