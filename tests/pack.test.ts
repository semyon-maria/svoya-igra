import { describe, expect, it } from 'vitest';
import { demoPack } from '../shared/demoPack';
import { describePackError, validatePack } from '../shared/pack';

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

  it('указывает точное место ошибки: раунд, тему и вопрос', () => {
    const broken = structuredClone(demoPack);
    broken.rounds[1]!.themes[2]!.questions[3]!.answerText = '   ';
    let reason: unknown;
    try { validatePack(broken); } catch (error) { reason = error; }
    const issue = describePackError(broken, reason);
    expect(issue.roundIndex).toBe(1);
    expect(issue.themeIndex).toBe(2);
    expect(issue.questionIndex).toBe(3);
    expect(issue.message).toContain('заполните правильный ответ');
    expect(issue.message).toContain(broken.rounds[1]!.themes[2]!.title);
  });

  it('объясняет ошибку пустого названия пакета без индексов', () => {
    const broken = structuredClone(demoPack);
    broken.title = '';
    let reason: unknown;
    try { validatePack(broken); } catch (error) { reason = error; }
    const issue = describePackError(broken, reason);
    expect(issue.roundIndex).toBeUndefined();
    expect(issue.message).toContain('название');
  });

  it('пробрасывает текстовые ошибки без изменений', () => {
    const issue = describePackError(demoPack, new Error('Пакет может содержать не более 500 вопросов'));
    expect(issue.message).toContain('500 вопросов');
    expect(issue.roundIndex).toBeUndefined();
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
