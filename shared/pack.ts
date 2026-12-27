import { z } from 'zod';
import type { GamePack } from './types';

const mediaSchema = z.object({
  id: z.string().min(1).max(100),
  kind: z.enum(['image', 'audio', 'video']),
  src: z.string().min(1),
  mime: z.string().regex(/^(image|audio|video)\//),
  title: z.string().max(200).optional(),
});

const questionSchema = z.object({
  id: z.string().min(1).max(100),
  kind: z.enum(['normal', 'auction', 'cat', 'choice', 'noRisk', 'all']),
  options: z.array(z.string().trim().min(1).max(500)).min(4).max(8).optional(),
  price: z.number().int().positive().max(1_000_000),
  timerSeconds: z.number().int().min(1).max(3600).optional(),
  questionText: z.string().trim().min(1).max(20_000),
  questionMedia: mediaSchema.optional(),
  answerText: z.string().trim().min(1, 'answerText не должен быть пустым').max(20_000),
  answerMedia: mediaSchema.optional(),
  acceptedAnswers: z.array(z.string().trim().min(1).max(500)).max(30).default([]),
  played: z.boolean().default(false),
});

const themeSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  questions: z.array(questionSchema).min(1).max(20),
});

const roundSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  kind: z.enum(['standard', 'final']),
  themes: z.array(themeSchema).min(1).max(30),
});

const packSchema = z.object({
  id: z.string().min(1).max(100),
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
  const roundIds = new Set<string>();
  const themeIds = new Set<string>();
  for (const round of pack.rounds) {
    if (roundIds.has(round.id)) throw new Error(`Повторяющийся id раунда: ${round.id}`);
    roundIds.add(round.id);
    for (const theme of round.themes) {
      if (themeIds.has(theme.id)) throw new Error(`Повторяющийся id темы: ${theme.id}`);
      themeIds.add(theme.id);
      if (round.kind === 'final' && theme.questions.some((question) => question.kind !== 'normal')) {
        throw new Error(`В финальном раунде «${round.title}» поддерживаются только вопросы обычного типа`);
      }
    }
  }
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

export interface PackIssueItem extends PackIssue {
  field?: string;
  roundLabel?: string;
  themeLabel?: string;
  price?: number;
}

interface RawIssue {
  path?: Array<string | number>;
  code?: string;
  message?: string;
}

// Достаём список ошибок даже из Error, внутрь которого уже упаковали JSON от Zod (.message).
function extractIssues(reason: unknown): RawIssue[] | null {
  if (reason instanceof z.ZodError) return reason.issues as RawIssue[];
  if (reason && typeof reason === 'object' && Array.isArray((reason as { issues?: unknown }).issues)) {
    return (reason as { issues: RawIssue[] }).issues;
  }
  const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
  const trimmed = message.trim();
  if (trimmed.startsWith('[') && trimmed.includes('"path"')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed) && parsed.some((item) => item && typeof item === 'object' && 'path' in item)) return parsed as RawIssue[];
    } catch { /* Обычный текст ошибки — не JSON. */ }
  }
  return null;
}

function formatIssue(pack: GamePack | null | undefined, issue: RawIssue): PackIssueItem {
  const path = issue.path ?? [];
  const at = (key: string) => {
    const index = path.indexOf(key);
    return index >= 0 && typeof path[index + 1] === 'number' ? path[index + 1] as number : undefined;
  };
  const roundIndex = at('rounds');
  const themeIndex = at('themes');
  const questionIndex = at('questions');
  const field = String(path[path.length - 1] ?? '');
  const round = roundIndex !== undefined ? pack?.rounds?.[roundIndex] : undefined;
  const theme = round && themeIndex !== undefined ? round.themes?.[themeIndex] : undefined;
  const question = theme && questionIndex !== undefined ? theme.questions?.[questionIndex] : undefined;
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
    acceptedAnswers: 'допустимые ответы (до 30 штук, каждый до 500 символов)',
    price: 'стоимость (целое число от 1 до 1 000 000)',
    timerSeconds: 'индивидуальный таймер (целое число от 1 до 3600 секунд или пустое поле)',
    options: 'варианты ответа (от 4 до 8)',
    tags: 'теги (до 20 штук, каждый до 40 символов)',
    themes: 'темы (от 1 до 30)',
    questions: 'вопросы (от 1 до 20 в теме)',
  };
  const pathText = path.join('.');
  const action = issue?.code === 'too_big'
    ? pathText.includes('tags') ? labels.tags! : `слишком длинное значение — сократите: ${labels[field] ?? field}`
    : field === 'questionText' || field === 'answerText'
      ? `заполните ${labels[field]}`
      : field === 'title'
        ? 'укажите название'
        : pathText.includes('tags') || field === 'acceptedAnswers'
          ? pathText.includes('tags') ? `проверьте ${labels.tags}` : `проверьте ${labels[field]}`
          : labels[field]
            ? `проверьте: ${labels[field]}`
            : 'проверьте значение';
  return {
    message: `${place ? `${place}: ` : ''}${action}`,
    ...(roundIndex !== undefined ? { roundIndex } : {}),
    ...(themeIndex !== undefined ? { themeIndex } : {}),
    ...(questionIndex !== undefined ? { questionIndex } : {}),
    ...(field ? { field } : {}),
    ...(round ? { roundLabel: round.title } : {}),
    ...(theme ? { themeLabel: theme.title } : {}),
    ...(question ? { price: question.price } : {}),
  };
}

export function collectPackIssues(pack: GamePack | null | undefined, reason: unknown): PackIssueItem[] {
  const raw = extractIssues(reason);
  if (!raw) return [];
  const seen = new Set<string>();
  const items: PackIssueItem[] = [];
  for (const issue of raw) {
    const item = formatIssue(pack, issue);
    const key = `${item.roundIndex ?? '-'}:${item.themeIndex ?? '-'}:${item.questionIndex ?? '-'}:${item.field ?? item.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

export function describePackError(pack: GamePack, reason: unknown): PackIssue {
  const items = collectPackIssues(pack, reason);
  if (!items.length) {
    if (reason instanceof Error) return { message: reason.message };
    return { message: typeof reason === 'string' && reason.trim() ? reason : 'Пакет заполнен с ошибками' };
  }
  const first = items[0]!;
  const base: PackIssue = { message: first.message };
  if (first.roundIndex !== undefined) base.roundIndex = first.roundIndex;
  if (first.themeIndex !== undefined) base.themeIndex = first.themeIndex;
  if (first.questionIndex !== undefined) base.questionIndex = first.questionIndex;
  if (items.length === 1) return base;

  const shown = items.slice(0, 8).map((item, index) => `${index + 1}. ${item.message}`);
  const rest = items.length > shown.length ? `\n…и ещё ${items.length - shown.length}.` : '';
  return {
    ...base,
    message: `Пакет пока нельзя запустить. Ошибок: ${items.length}:\n${shown.join('\n')}${rest}\nОткройте пакет в редакторе и заполните отмеченные поля.`,
  };
}

/**
 * Проверяет, что ошибка касается ТОЛЬКО пустых текстов вопросов/ответов:
 * такой JSON можно открыть в редакторе для доработки, но не запускать в игру.
 */
export function isOnlyEmptyTextIssues(reason: unknown): boolean {
  const raw = extractIssues(reason);
  return Boolean(raw && raw.length > 0 && raw.every((issue) => {
    const last = issue.path?.[issue.path.length - 1];
    return issue.code === 'too_small' && (last === 'questionText' || last === 'answerText');
  }));
}
