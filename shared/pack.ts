import { z } from 'zod';
import type { GamePack } from './types';

const mediaSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['image', 'audio', 'video']),
  src: z.string().min(1),
  mime: z.string().regex(/^(image|audio|video)\//),
  title: z.string().max(200).optional(),
});

const questionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['normal', 'auction', 'cat']),
  price: z.number().int().positive().max(1_000_000),
  questionText: z.string().trim().min(1).max(20_000),
  questionMedia: mediaSchema.optional(),
  answerText: z.string().trim().min(1, 'answerText не должен быть пустым').max(20_000),
  answerMedia: mediaSchema.optional(),
  acceptedAnswers: z.array(z.string().trim().min(1).max(500)).max(30).default([]),
  played: z.boolean().default(false),
});

const themeSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  questions: z.array(questionSchema).min(1).max(20),
});

const roundSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  kind: z.enum(['standard', 'final']),
  themes: z.array(themeSchema).min(1).max(30),
});

const packSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000),
  rounds: z.array(roundSchema).min(1).max(20),
  metadata: z.object({
    author: z.string().max(200),
    createdAt: z.string().max(40),
    language: z.string().max(40),
    difficulty: z.number().int().min(1).max(10),
    restriction: z.string().max(20),
    tags: z.array(z.string().max(40)).max(20),
    reviewed: z.boolean(),
  }).optional(),
});

export function validatePack(value: unknown): GamePack {
  const pack = packSchema.parse(value);
  const questions = pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions);
  if (questions.length > 500) {
    throw new Error('Пакет может содержать не более 500 вопросов');
  }
  const ids = new Set<string>();
  for (const question of questions) {
    if (ids.has(question.id)) throw new Error(`Повторяющийся id вопроса: ${question.id}`);
    ids.add(question.id);
  }
  return pack;
}
