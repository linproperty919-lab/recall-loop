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
          idea: { type: 'string' },
          question: { type: 'string' },
          answer: { type: 'string' },
          wrong: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
          explanation: { type: 'string' },
        },
        required: ['quote', 'idea', 'question', 'answer', 'wrong', 'explanation'],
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

export function questionsPrompt(p: { title: string; part: number; parts: number; text: string; count: number; retry?: boolean }): string {
  const where = p.parts > 1 ? `Part ${p.part} of ${p.parts} of the transcript` : 'Transcript';
  return `Video title: ${p.title}

${where}:
"""
${p.text}
"""

Write ${p.count} multiple-choice questions that check whether a learner understood and remembers the most important ideas in this transcript.
For each question:
- "quote": first copy 8 to 25 words exactly from the transcript that state one important idea.
- "idea": the key idea in that quote, as one plain sentence a learner should remember.
- "question": then ask a question that this idea answers. Ask about key concepts, explanations, causes and effects, and how ideas connect. Skip trivia: names mentioned in passing, exact numbers, jokes, sponsors, ads, and requests to like or subscribe. The question must make sense on its own: never write "according to the video", "the transcript", "the speaker" or "this part".
- "answer": the correct answer, under 15 words, supported by the quote.
- "wrong": 4 believable but clearly wrong answers. Make all 4 options about the same length and style, so the longest option is not a giveaway. Avoid words like "only", "always" or "solely" that give wrong answers away.
- "explanation": one sentence on why the answer is right. Do not mention "the transcript".
- Each question covers a different idea.${
    p.retry ? '\nCopy every quote word for word from the transcript above. A question whose quote is not in the transcript is thrown away.' : ''
  }`;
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

// ---------- review time: fresh questions about one key idea ----------

export type Format = 'mcq' | 'short' | 'explain' | 'apply' | 'connect';

/** Different angles so the same idea is asked differently each time. */
export const ANGLES = [
  'what the idea means',
  'why the idea is true or what causes it',
  'a concrete example of the idea',
  'how the idea differs from a related idea people confuse it with',
  'what would happen if the idea were ignored',
] as const;

export const MCQ_SCHEMA = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    answer: { type: 'string' },
    wrong: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
    explanation: { type: 'string' },
  },
  required: ['question', 'answer', 'wrong', 'explanation'],
} as const;

export const OPEN_SCHEMA = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    answer: { type: 'string' },
  },
  required: ['question', 'answer'],
} as const;

interface IdeaPromptInput {
  title: string;
  idea: string;
  quote: string;
  context: string;
  previous: string[];
  angle: string;
  other?: { title: string; idea: string };
}

function ideaHeader(p: IdeaPromptInput): string {
  const prev = p.previous.length ? `\nQuestions already asked about this idea (ask something different):\n${p.previous.map((q) => `- ${q}`).join('\n')}\n` : '';
  return `Video title: ${p.title}
Key idea: ${p.idea}
From the transcript: "${p.quote}"
Nearby transcript:
"""
${p.context}
"""
${prev}`;
}

export function freshPrompt(format: Format, p: IdeaPromptInput): string {
  const head = ideaHeader(p);
  const standalone = 'The question must make sense on its own: never mention "the video", "the transcript", "the text", "the information" or "the speaker".';
  switch (format) {
    case 'mcq':
      return `${head}
Write one multiple-choice question that tests ${p.angle}. ${standalone}
- "answer": correct, under 15 words.
- "wrong": 4 believable but wrong answers, about the same length and style as the answer. No "only", "always" or "solely" giveaways.
- "explanation": one sentence on why the answer is right.`;
    case 'apply':
      return `${head}
Write one multiple-choice question that describes a short new situation (2 sentences, not from the video) and asks the learner to apply the key idea to it. ${standalone}
- "answer": correct, under 15 words.
- "wrong": 4 believable but wrong answers, about the same length and style as the answer.
- "explanation": one sentence on why the answer is right.`;
    case 'short':
      return `${head}
Write one short-answer question about ${p.angle} that the learner answers in a few words. ${standalone}
- "answer": the correct answer to exactly this question, in under 12 words, supported by the source.`;
    case 'explain':
      return `${head}
Write one question asking the learner to explain, in their own words, why or how the key idea works. Start with "Explain" or "Why". ${standalone}
- "answer": a model answer in 1 or 2 sentences.`;
    case 'connect':
      return `${head}
Another idea the learner studied, from "${p.other?.title}": ${p.other?.idea}
Write one question asking the learner how these two ideas connect, are similar, or differ. ${standalone}
- "answer": a model answer in 1 or 2 sentences.`;
  }
}

// ---------- fixing giveaway wrong answers ----------

export const DISTRACTORS_SCHEMA = {
  type: 'object',
  properties: { wrong: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 4 } },
  required: ['wrong'],
} as const;

export function distractorsPrompt(p: { question: string; answer: string; wrong: string[] }): string {
  const words = p.answer.trim().split(/\s+/).length;
  return `This multiple-choice question gives the answer away, because the wrong answers look different from the right one.
Question: ${p.question}
Right answer: ${p.answer}
Current wrong answers: ${p.wrong.map((w) => `"${w}"`).join('; ')}

Write 4 new wrong answers. Each must be about ${words} words long (between ${Math.max(1, words - 3)} and ${words + 3} words), written in the same style and grammar as the right answer, believable to someone who half-remembers the topic, and clearly wrong. If the right answer has a number, every wrong answer has a different number. Reuse the question's key words in the wrong answers as often as in the right one. Each wrong answer makes a different claim. Never write a wrong answer that just denies the topic, like "has no effect" or "is unrelated".`;
}

// ---------- grading typed answers ----------

export const GRADE_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['correct', 'partly', 'incorrect'] },
    feedback: { type: 'string' },
  },
  required: ['verdict', 'feedback'],
} as const;

export function gradePrompt(p: { idea: string; quote: string; question: string; reference: string; answer: string }): string {
  return `You are grading a learner's typed answer to one question. Judge only whether it answers THIS question.
Key idea: ${p.idea}
Source: "${p.quote}"
Question: ${p.question}
Model answer: ${p.reference}
Learner's answer: ${p.answer}

"verdict":
- "correct": the answer states the key point of the model answer. Different wording, synonyms and spelling mistakes are fine.
- "partly": on the right track but vague, missing an important part, or cut off before the point is made.
- "incorrect": wrong, contradicts the model answer, or talks about something else, even if that other thing is true. If the question asks for a specific thing (a name, a number, a part, a cause), an answer that doesn't give it is incorrect.
"feedback": one friendly sentence to the learner that says what was right or what was missing.`;
}

export const SAME_SCHEMA = {
  type: 'object',
  properties: { same: { type: 'boolean' } },
  required: ['same'],
} as const;

/** A second, narrower look at a pass: does the learner make the same point as the model answer? */
export function samePointPrompt(p: { question: string; reference: string; answer: string }): string {
  return `Question: ${p.question}
Answer A: ${p.reference}
Answer B: ${p.answer}

Does answer B make the same main point as answer A, as an answer to this question? Shorter wording is fine. A different claim that merely uses some of the same words is not the same point.
"same": true or false.`;
}

// ---------- Feynman mode ----------

export const FEYNMAN_SCHEMA = {
  type: 'object',
  properties: {
    covered: { type: 'array', items: { type: 'integer' } },
    partly: { type: 'array', items: { type: 'integer' } },
    mistakes: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    jargon: { type: 'array', items: { type: 'string' }, maxItems: 3 },
    followUp: { type: 'string' },
    praise: { type: 'string' },
  },
  required: ['covered', 'partly', 'mistakes', 'jargon', 'followUp', 'praise'],
} as const;

export function feynmanPrompt(p: { title: string; ideas: string[]; explanation: string }): string {
  return `A learner watched "${p.title}" and is explaining it in their own words, as if teaching a friend.
Key ideas of the video:
${p.ideas.map((x, i) => `${i + 1}. ${x}`).join('\n')}

Learner's explanation:
"""
${p.explanation}
"""

"covered": numbers of the key ideas the learner actually states in the explanation, correctly. Judge only the words written above: do not count an idea because it is related to something the learner said or because it is in the video.
"partly": numbers of the key ideas the learner touches on but explains vaguely or incompletely.
Most explanations cover only some ideas; an idea the learner never mentions goes in neither list.
"mistakes": statements by the learner that are wrong (quote them briefly). Empty if none.
"jargon": technical words the learner used without explaining them. Empty if none.
"followUp": one probing question that would make the learner think deeper about a weak or missing idea.
"praise": one short sentence on what the learner explained well.`;
}

export const TRANSCRIBE_PROMPT = 'Transcribe this recording of a person speaking English. Reply with only the words they said.';
