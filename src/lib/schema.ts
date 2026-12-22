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
        // Quote first: the model picks a real line from the transcript, then writes a question that
        // line answers. Generation order matters for a small model.
        properties: {
          quote: { type: 'string' },
          question: { type: 'string' },
          answer: { type: 'string' },
          wrong: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
          explanation: { type: 'string' },
        },
        required: ['quote', 'question', 'answer', 'wrong', 'explanation'],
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
For each question:
- "quote": first copy 8 to 25 words exactly from the transcript that state one important idea.
- "question": then ask a question that this quote answers. Ask about key concepts, explanations, causes and effects, and how ideas connect. Skip trivia: names mentioned in passing, exact numbers, jokes, sponsors, ads, and requests to like or subscribe. The question must make sense on its own: never write "according to the video", "the transcript", "the speaker" or "this part".
- "answer": the correct answer, under 15 words, supported by the quote.
- "wrong": 4 believable but clearly wrong answers. Make all 4 options about the same length and style, so the longest option is not a giveaway. Avoid words like "only", "always" or "solely" that give wrong answers away.
- "explanation": one sentence on why the answer is right. Do not mention "the transcript".
- Each question covers a different idea.`;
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
Write "topics": 1 or 2 broad subjects of 1 to 3 words each, the kind of shelf a library would file this under, like "Programming", "Machine learning", "Psychology", "Physics", "Personal finance" or "World history". Not the video's narrow subject.`;
}
