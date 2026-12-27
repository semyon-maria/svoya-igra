import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseBotAnswer } from '../shared/bots';
import { applyCommand, buzz, createGame, nextGameDeadline, selectPublicState } from '../shared/game';
import { validatePack } from '../shared/pack';
import type { GamePack, Question } from '../shared/types';
import { defaultFeatures, defaultRoomSettings } from '../shared/types';

function choiceQuestion(): Question {
  return {
    id: 'choice-1', kind: 'choice', price: 300,
    questionText: 'Какой город является столицей Японии?',
    answerText: 'Токио',
    options: ['Пекин', 'Токио', 'Сеул', 'Бангкок', 'Сингапур', 'Дели'],
    acceptedAnswers: [], played: false,
  };
}

function noRiskQuestion(): Question {
  return {
    id: 'norisk-1', kind: 'noRisk', price: 200,
    questionText: 'Какого цвета море в песне?',
    answerText: 'Синее', acceptedAnswers: [], played: false,
  };
}

function allQuestion(): Question {
  return {
    id: 'all-1', kind: 'all', price: 400,
    questionText: 'Назовите как можно больше столиц Европы',
    answerText: 'Париж, Берлин, Рим, Мадрид и другие', acceptedAnswers: [], played: false,
  };
}

function packWith(questions: Question[]): GamePack {
  return {
    id: 'types-pack', title: 'Новые типы', description: '',
    rounds: [{ id: 'round-1', title: 'Раунд', kind: 'standard', themes: [{ id: 'theme-1', title: 'Тема', questions }] }],
  };
}

function gameOn(question: Question) {
  let state = createGame(packWith([question]), ['p1', 'p2'], defaultFeatures, 1, 'host', defaultRoomSettings);
  state.players[0]!.score = 500;
  state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 'start' });
  state = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'intro-next' });
  state = applyCommand(state, { type: 'select', actorId: 'p1', actionId: 'select', questionId: question.id });
  return state;
}

describe('Варианты ответа и вопросы без риска', () => {
  beforeEach(() => vi.useFakeTimers().setSystemTime(10_000));
  afterEach(() => vi.useRealTimers());

  it('валидирует количество, уникальность вариантов и правильный ответ', () => {
    expect(() => validatePack(packWith([choiceQuestion(), noRiskQuestion()]))).not.toThrow();
    const tooFew = choiceQuestion();
    tooFew.options = tooFew.options!.slice(0, 3);
    expect(() => validatePack(packWith([tooFew]))).toThrow(/4|вариант/i);

    const duplicate = choiceQuestion();
    duplicate.options![2] = duplicate.options![0]!;
    expect(() => validatePack(packWith([duplicate]))).toThrow(/уникаль|повтор|разн/i);

    const missingCorrect = choiceQuestion();
    missingCorrect.answerText = 'Стамбул';
    expect(() => validatePack(packWith([missingCorrect]))).toThrow(/правильн.*списк|одним из вариант/i);
  });

  it('сразу выдаёт вопрос без риска выбравшему игроку после чтения', () => {
    let state = gameOn(noRiskQuestion());
    expect(state.phase).toBe('reading');
    expect(state.forcedPlayerId).toBe('p1');
    state.settings.falseStarts = false;
    expect(applyCommand(state, { type: 'buzz', actorId: 'p2', actionId: 'early-buzz', receivedAt: Date.now() }).buzz).toBeNull();

    vi.setSystemTime(state.readingEndsAt! + 1);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open' });
    expect(state.phase).toBe('answering');
    expect(state.buzz?.playerId).toBe('p1');
    expect(state.buzzEndsAt).toBe(Date.now() + 15_000);
    expect(applyCommand(state, { type: 'buzz', actorId: 'p2', actionId: 'other-buzz', receivedAt: Date.now() }).buzz?.playerId).toBe('p1');
  });

  it('даёт номинал за правильный ответ без риска и ноль за ошибку или пропуск', () => {
    let wrong = gameOn(noRiskQuestion());
    vi.setSystemTime(wrong.readingEndsAt! + 1);
    wrong = applyCommand(wrong, { type: 'openBuzz', actorId: 'host', actionId: 'open-wrong' });
    wrong = applyCommand(wrong, { type: 'verdict', actorId: 'host', actionId: 'wrong', correct: false });
    expect(wrong.players[0]!.score).toBe(500);
    expect(wrong.phase).toBe('answerReveal');
    expect(wrong.pack.rounds[0]!.themes[0]!.questions[0]!.played).toBe(true);

    let skipped = gameOn(noRiskQuestion());
    vi.setSystemTime(skipped.readingEndsAt! + 1);
    skipped = applyCommand(skipped, { type: 'openBuzz', actorId: 'host', actionId: 'open-skip' });
    skipped = applyCommand(skipped, { type: 'reveal', actorId: 'host', actionId: 'skip' });
    expect(skipped.players[0]!.score).toBe(500);

    let correct = gameOn(noRiskQuestion());
    vi.setSystemTime(correct.readingEndsAt! + 1);
    correct = applyCommand(correct, { type: 'openBuzz', actorId: 'host', actionId: 'open-correct' });
    correct = applyCommand(correct, { type: 'verdict', actorId: 'host', actionId: 'correct', correct: true });
    expect(correct.players[0]!.score).toBe(700);
  });

  it('позволяет нажать на один из вариантов только отвечающему игроку и только один раз', () => {
    let state = gameOn(choiceQuestion());
    vi.setSystemTime(state.readingEndsAt! + 1);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open-choice' });
    state = buzz(state, 'p2', 'buzz-p2', Date.now()).state;
    expect(state.phase).toBe('answering');
    expect(state.buzz?.playerId).toBe('p2');

    expect(applyCommand(state, { type: 'submitAnswer', actorId: 'p1', actionId: 'not-responder', value: 'Токио' })).toBe(state);
    expect(applyCommand(state, { type: 'submitAnswer', actorId: 'p2', actionId: 'not-option', value: 'Стамбул' })).toBe(state);
    state = applyCommand(state, { type: 'submitAnswer', actorId: 'p2', actionId: 'answer', value: 'Сеул' });
    expect(state.buzz?.answer).toBe('Сеул');
    expect(applyCommand(state, { type: 'submitAnswer', actorId: 'p2', actionId: 'answer-again', value: 'Токио' })).toBe(state);

    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'choice-wrong', correct: false });
    expect(state.players[1]!.score).toBe(-300);
    expect(state.phase).toBe('buzzOpen');
    expect(buzz(state, 'p1', 'buzz-p1', Date.now()).accepted).toBe(true);
  });

  it('показывает варианты до ответа, но не раскрывает правильный', () => {
    const state = gameOn(choiceQuestion());
    const publicState = selectPublicState(state, 'p2');
    const question = publicState.pack.rounds[0]!.themes[0]!.questions[0]!;
    expect(question.options).toHaveLength(6);
    expect(question.answerText).toBe('');
  });

  it('заставляет бота выбирать из вариантов вопроса', () => {
    const question = choiceQuestion();
    expect(chooseBotAnswer(question, 1, () => 0)).toBe('Токио');
    const wrong = chooseBotAnswer(question, 0, () => 0.01);
    expect(question.options).toContain(wrong);
    expect(wrong).not.toBe('Токио');
  });
});


describe('Вопрос для всех с ручным начислением', () => {
  it('валидируется в обычном раунде и не запускает сигналы игроков', () => {
    expect(() => validatePack(packWith([allQuestion()]))).not.toThrow();
    let state = gameOn(allQuestion());
    expect(state.phase).toBe('questionPreview');
    expect(applyCommand(state, { type: 'buzz', actorId: 'p1', actionId: 'all-buzz', receivedAt: Date.now() })).toBe(state);

    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'all-open' });
    expect(state.phase).toBe('groupScoring');
    expect(state.players.map((player) => player.score)).toEqual([500, 0]);
    expect(state.pack.rounds[0]!.themes[0]!.questions[0]!.played).toBe(true);
    expect(selectPublicState(state, 'p2').pack.rounds[0]!.themes[0]!.questions[0]!.answerText).toBe('Париж, Берлин, Рим, Мадрид и другие');
  });

  it('применяет разные баллы один раз и только по команде ведущего', () => {
    let state = gameOn(allQuestion());
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'all-open-score' });
    const command = { type: 'scoreAll' as const, actorId: 'host', actionId: 'all-score', deltas: { p1: 250, p2: -100 } };

    expect(applyCommand(state, { ...command, actorId: 'p1' })).toBe(state);
    expect(applyCommand(state, { ...command, deltas: { p1: 250 } })).toBe(state);
    expect(applyCommand(state, { ...command, deltas: { p1: 250.5, p2: -100 } })).toBe(state);

    state = applyCommand(state, command);
    expect(state.phase).toBe('answerReveal');
    expect(state.players.map((player) => player.score)).toEqual([750, -100]);
    expect(applyCommand(state, command)).toBe(state);
    expect(state.players.map((player) => player.score)).toEqual([750, -100]);
  });

  it('ждёт ручного начисления даже при автоматическом переходе', () => {
    let state = gameOn(allQuestion());
    state.settings.manualAdvance = false;
    state = applyCommand(state, { type: 'reveal', actorId: 'host', actionId: 'all-reveal' });
    expect(state.phase).toBe('groupScoring');
    expect(state.revealEndsAt).toBeNull();
    expect(nextGameDeadline(state)).toBeNull();
  });
});
