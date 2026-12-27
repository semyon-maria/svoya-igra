import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceByTime, applyCommand, buzz, createGame, nextGameDeadline } from '../shared/game';
import { validatePack } from '../shared/pack';
import { defaultFeatures, defaultRoomSettings, type GamePack, type Question } from '../shared/types';

function question(kind: Question['kind'], timerSeconds?: number): Question {
  return {
    id: `timer-${kind}`, kind, timerSeconds, price: 200,
    questionText: 'Вопрос с индивидуальным временем', answerText: kind === 'choice' ? 'Первый' : 'Ответ',
    options: kind === 'choice' ? ['Первый', 'Второй', 'Третий', 'Четвёртый'] : undefined,
    acceptedAnswers: [], played: false,
  };
}

function packWith(item: Question, final = false): GamePack {
  return {
    id: 'timer-pack', title: 'Таймеры', description: '',
    rounds: [{ id: 'timer-round', title: final ? 'Финал' : 'Раунд', kind: final ? 'final' : 'standard', themes: [{ id: 'timer-theme', title: 'Тема', questions: [item] }] }],
  };
}

function gameOn(item: Question, final = false) {
  let state = createGame(packWith(item, final), ['p1', 'p2'], defaultFeatures, 1, 'host', { ...defaultRoomSettings, buzzSeconds: 30 });
  state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 'start' });
  state = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'intro-next' });
  state = applyCommand(state, { type: 'select', actorId: 'host', actionId: `select-${item.kind}`, questionId: item.id });
  return state;
}

describe('Индивидуальный таймер вопроса', () => {
  beforeEach(() => vi.useFakeTimers().setSystemTime(100_000));
  afterEach(() => vi.useRealTimers());

  it('проверяет допустимый диапазон в секундах', () => {
    expect(() => validatePack(packWith(question('normal', 1)))).not.toThrow();
    expect(() => validatePack(packWith(question('normal', 3600)))).not.toThrow();
    expect(() => validatePack(packWith(question('normal')))).not.toThrow();
    for (const value of [0, -5, 1.5, 3601]) expect(() => validatePack(packWith(question('normal', value)))).toThrow();
  });

  it('заменяет общее время сигнала и даёт такой же таймер самому ответу', () => {
    let state = gameOn(question('normal', 12));
    expect(state.phase).toBe('reading');
    expect(state.readingEndsAt! - Date.now()).toBeLessThan(12_000);

    vi.setSystemTime(state.readingEndsAt!);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open' });
    expect(state.phase).toBe('buzzOpen');
    expect(state.buzzEndsAt).toBe(Date.now() + 12_000);

    state = buzz(state, 'p1', 'buzz', Date.now()).state;
    expect(state.phase).toBe('answering');
    expect(state.answerEndsAt).toBe(Date.now() + 12_000);
    expect(nextGameDeadline(state)).toBe(Date.now() + 12_000);
    expect(advanceByTime(state, Date.now() + 11_999)).toBe(state);

    vi.setSystemTime(Date.now() + 12_000);
    expect(advanceByTime(state, Date.now()).phase).toBe('answerReveal');
  });

  it('заменяет стандартные 15 и 25 секунд для особых типов вопросов', () => {
    let noRisk = gameOn(question('noRisk', 18));
    vi.setSystemTime(noRisk.readingEndsAt!);
    noRisk = applyCommand(noRisk, { type: 'openBuzz', actorId: 'host', actionId: 'open-nr' });
    expect(noRisk.buzzEndsAt).toBeNull();
    expect(noRisk.answerEndsAt).toBe(Date.now() + 18_000);

    let choice = gameOn(question('choice', 18));
    vi.setSystemTime(choice.readingEndsAt!);
    choice = applyCommand(choice, { type: 'openBuzz', actorId: 'host', actionId: 'open-choice' });
    choice = buzz(choice, 'p1', 'buzz-choice', Date.now()).state;
    expect(choice.answerEndsAt).toBe(Date.now() + 18_000);

    const cat = gameOn(question('cat', 18));
    const catOpen = applyCommand(cat, { type: 'openBuzz', actorId: 'host', actionId: 'open-cat' });
    expect(catOpen.answerEndsAt).toBe(Date.now() + 18_000);

    const auction = gameOn(question('auction', 18));
    const auctionOpen = applyCommand(auction, { type: 'openBuzz', actorId: 'host', actionId: 'open-auction' });
    expect(auctionOpen.answerEndsAt).toBe(Date.now() + 18_000);
  });

  it('ограничивает обсуждение общего вопроса и время финала', () => {
    const all = gameOn(question('all', 20));
    expect(all.phase).toBe('questionPreview');
    expect(nextGameDeadline(all)).toBe(Date.now() + 20_000);
    vi.setSystemTime(nextGameDeadline(all)!);
    expect(advanceByTime(all, Date.now()).phase).toBe('groupScoring');

    let final = gameOn(question('normal', 45), true);
    expect(final.phase).toBe('final');
    expect(nextGameDeadline(final)).toBe(Date.now() + 45_000);
    vi.setSystemTime(nextGameDeadline(final)!);
    final = advanceByTime(final, Date.now());
    expect(final.phase).toBe('results');
  });
});
