import { describe, expect, it } from 'vitest';
import { demoPack } from '../shared/demoPack';
import { validatePack } from '../shared/pack';

describe('GamePack', () => {
  it('принимает демо-пакет и медиа обеих сторон вопроса', () => {
    const pack = validatePack(demoPack);
    expect(pack.rounds.length).toBeGreaterThan(0);
    const questions = pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions);
    const mediaQuestion = questions.find((question) => question.questionMedia && question.answerMedia);
    expect(mediaQuestion?.questionMedia?.kind).toBe('image');
    expect(mediaQuestion?.answerMedia?.kind).toBe('audio');
    expect(questions.some((question) => question.questionMedia?.kind === 'video')).toBe(true);
  });

  it('отклоняет вопрос без корректного ответа', () => {
    const broken = structuredClone(demoPack);
    broken.rounds[0]!.themes[0]!.questions[0]!.answerText = '';
    expect(() => validatePack(broken)).toThrow(/answerText/);
  });

  it('отклоняет более 500 вопросов', () => {
    const broken = structuredClone(demoPack);
    const sourceTheme = broken.rounds[0]!.themes[0]!;
    const source = sourceTheme.questions[0]!;
    broken.rounds[0]!.themes = Array.from({ length: 26 }, (_, themeIndex) => ({
      ...sourceTheme,
      id: `copy-theme-${themeIndex}`,
      questions: Array.from({ length: 20 }, (_, questionIndex) => ({
        ...source,
        id: `copy-${themeIndex}-${questionIndex}`,
      })),
    }));
    expect(() => validatePack(broken)).toThrow(/500/);
  });
});
