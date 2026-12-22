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
  kind: z.enum(['normal', 'auction', 'cat', 'choice', 'noRisk']),
  options: z.array(z.string().trim().min(1).max(500)).min(4).max(8).optional(),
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
    if (question.kind === 'choice') {
      const options = question.options ?? [];
      const unique = new Set(options.map((option) => option.toLocaleLowerCase('ru-RU')));
      if (options.length < 4 || options.length > 8 || unique.size !== options.length) {
        throw new Error(`Вопрос ${question.id}: нужно от 4 до 8 разных вариантов (уникальные значения)`);
      }
      if (!options.includes(question.answerText)) {
        throw new Error(`Вопрос ${question.id}: правильный ответ должен быть одним из вариантов списка`);
      }
    }
  }
  return pack;
}

export interface PackIssue {
  message: string;
  roundIndex?: number;
  themeIndex?: number;
  questionIndex?: number;
}

/**
 * Превращает ошибку валидации (zod или текстовую) в понятное указание:
 * где именно в паке проблема и что нужно заполнить. Индексы позволяют
 * редактору самому перейти к проблемному вопросу.
 */
export function describePackError(pack: GamePack, reason: unknown): PackIssue {
  if (!(reason instanceof z.ZodError)) {
    return { message: reason instanceof Error ? reason.message : 'Пакет заполнен с ошибками' };
  }
  const issue = reason.issues[0];
  const path = issue?.path ?? [];
  const at = (key: string) => {
    const index = path.indexOf(key);
    return index >= 0 && typeof path[index + 1] === 'number' ? path[index + 1] as number : undefined;
  };
  const roundIndex = at('rounds');
  const themeIndex = at('themes');
  const questionIndex = at('questions');
  const field = String(path[path.length - 1] ?? '');
  const round = roundIndex !== undefined ? pack.rounds[roundIndex] : undefined;
  const theme = round && themeIndex !== undefined ? round.themes[themeIndex] : undefined;
  const question = theme && questionIndex !== undefined ? theme.questions[questionIndex] : undefined;
  const place = question
    ? `Вопрос за ${question.price} · ${theme?.title || 'тема без названия'} · ${round?.title || 'раунд'}`
    : theme
      ? `Тема «${theme.title}» · ${round?.title || 'раунд'}`
      : round
        ? `Раунд «${round.title}»`
        : '';
  const labels: Record<string, string> = {
    title: 'название',
    questionText: 'текст вопроса',
    answerText: 'правильный ответ',
    price: 'стоимость',
    options: 'варианты ответа (от 4 до 8)',
    themes: 'темы',
    questions: 'вопросы',
  };
  const action = field === 'questionText' || field === 'answerText'
    ? `заполните ${labels[field]}`
    : field === 'title'
      ? 'укажите название'
      : labels[field]
        ? `проверьте: ${labels[field]}`
        : issue?.code === 'too_big'
          ? 'сократите слишком длинное значение'
          : 'проверьте значение';
  return { message: `${place ? `${place}: ` : ''}${action}`, roundIndex, themeIndex, questionIndex };
}
