/** Prompts and JSON schemas for Gemini Nano. Passed as `responseConstraint`. */

export const SYSTEM_PROMPT = `You help a learner remember what they learned from a video.
You write clear quiz questions about the most important ideas, never trivia.
You only use information from the transcript you are given.
You always reply with JSON that matches the requested schema.`;

export const QUESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          answer: { type: 'string' },
          wrong: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 },
          explanation: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['question', 'answer', 'wrong', 'explanation', 'quote'],
      },
    },
  },
  required: ['questions'],
} as const;

export const TOPICS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    topics: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 },
  },
  required: ['summary', 'topics'],
} as const;

export function questionsPrompt(p: { title: string; part: number; parts: number; text: string; count: number }): string {
  const where = p.parts > 1 ? `Part ${p.part} of ${p.parts} of the transcript` : 'Transcript';
  return `Video title: ${p.title}

${where}:
"""
${p.text}
"""

Write ${p.count} multiple-choice questions that check whether a learner understood and remembers the most important ideas in this transcript.
Rules:
- Ask about key concepts, explanations, causes and effects, and how ideas connect. Skip trivia: names mentioned in passing, exact numbers, jokes, sponsors, ads, and requests to like or subscribe.
- Each question must make sense on its own. Never write "according to the video", "the speaker" or "this part".
- "answer" is the correct answer, under 15 words.
- "wrong" is 3 believable but clearly wrong answers, similar in length and style to the answer.
- "explanation" says in one sentence why the answer is right.
- "quote" copies 8 to 25 words exactly from the transcript that support the answer.`;
}

export function topicsPrompt(p: { title: string; channel: string; points: string[]; existing: string[] }): string {
  const existing = p.existing.length
    ? `\nTopics already in the learner's library (reuse one if it fits): ${p.existing.join(', ')}`
    : '';
  return `Video title: ${p.title}
Channel: ${p.channel}
Main ideas:
${p.points.map((x) => `- ${x}`).join('\n')}
${existing}
Write "summary": one sentence (under 25 words) on what the video teaches.
Write "topics": 1 or 2 broad subjects of 1 to 3 words each, like "Machine learning", "Personal finance" or "World history".`;
}
