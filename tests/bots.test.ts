import { describe, expect, it } from 'vitest';
import { chooseBlitzAnswer, chooseBotAnswer } from '../shared/bots';
import { demoPack } from '../shared/demoPack';
import { validatePack } from '../shared/pack';
import { trialPack } from '../shared/trialPack';

const allQuestions = trialPack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions);

describe('Пробный пак и ответы ботов', () => {
  it('содержит короткую игру со всеми типами медиа и специальных вопросов', () => {
    expect(() => validatePack(trialPack)).not.toThrow();
    expect(trialPack.rounds).toHaveLength(2);
    expect(trialPack.rounds[0]?.themes.flatMap((theme) => theme.questions)).toHaveLength(8);
    expect(trialPack.rounds[1]?.kind).toBe('final');
    expect(new Set(allQuestions.map((question) => question.questionMedia?.kind))).toEqual(new Set(['image', 'audio', 'video', undefined]));
    expect(new Set(allQuestions.map((question) => question.kind))).toEqual(new Set(['normal', 'cat', 'auction', 'choice', 'noRisk']));
  });

  it('не меняет основной демонстрационный пакет', () => {
    expect(trialPack).not.toBe(demoPack);
    expect(demoPack.id).toBe('demo-neon-studio');
    expect(demoPack.rounds).toHaveLength(3);
  });

  it('знающий бот выбирает канонический ответ, а ошибающийся — неправильную реплику', () => {
    const question = allQuestions[0]!;
    expect(chooseBotAnswer(question, 1, () => 0)).toBe(question.answerText);
    expect(chooseBotAnswer(question, 0, () => 0)).not.toBe(question.answerText);
    expect(chooseBotAnswer(question, 0, () => 0).length).toBeGreaterThan(0);
  });

  it('использует тот же выбор для письменного блиц-ответа', () => {
    const question = { questionText: 'Столица Франции?', answerText: 'Париж', acceptedAnswers: [] };
    expect(chooseBlitzAnswer(question, 1, () => 0)).toBe('Париж');
    expect(chooseBlitzAnswer(question, 0, () => 0)).not.toBe('Париж');
  });
});
