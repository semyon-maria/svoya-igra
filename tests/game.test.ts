import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCommand, buzz, createGame, selectPublicState } from '../shared/game';
import { demoPack } from '../shared/demoPack';
import { defaultFeatures } from '../shared/types';

function startedGame() {
  let state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
  state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 's1' });
  state = applyCommand(state, { type: 'select', actorId: 'p1', actionId: 'q1', questionId: 'n-1-1-1' });
  vi.setSystemTime(state.readingEndsAt!);
  state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'o1' });
  return state;
}

describe('игровой движок', () => {
  beforeEach(() => vi.useFakeTimers().setSystemTime(1000));
  afterEach(() => vi.useRealTimers());

  it('допускает только первого игрока и игнорирует повтор actionId', () => {
    const state = startedGame();
    const first = buzz(state, 'p1', 'b1', 1000);
    const second = buzz(first.state, 'p2', 'b2', 1001);
    expect(first.accepted).toBe(true);
    expect(second.accepted).toBe(false);
    expect(second.state.buzz?.playerId).toBe('p1');
    expect(buzz(first.state, 'p1', 'b1', 1002).state.revision).toBe(first.state.revision);
  });

  it('начисляет стоимость и раскрывает вопрос после правильного ответа', () => {
    let state = startedGame();
    state = buzz(state, 'p1', 'b1', 1000).state;
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'v1', correct: true });
    expect(state.players.find((player) => player.id === 'p1')?.score).toBe(100);
    expect(state.phase).toBe('answerReveal');
    expect(state.pack.rounds[0]?.themes[0]?.questions[0]?.played).toBe(true);
  });

  it('после ошибки исключает только текущего игрока и открывает конкурс остальным', () => {
    let state = startedGame();
    state = buzz(state, 'p1', 'b1', 1000).state;
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'v1', correct: false });
    expect(state.players.find((player) => player.id === 'p1')?.score).toBe(-100);
    expect(state.phase).toBe('buzzOpen');
    expect(state.excludedPlayerIds).toEqual(['p1']);
    expect(buzz(state, 'p1', 'b2', 1001).accepted).toBe(false);
    expect(buzz(state, 'p2', 'b3', 1002).accepted).toBe(true);
  });

  it('не отправляет правильный ответ и его медиа игроку до раскрытия', () => {
    let state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 's1' });
    state = applyCommand(state, { type: 'select', actorId: 'p1', actionId: 'q2', questionId: 'n-1-2-3' });
    const hidden = selectPublicState(state, 'p2');
    const hiddenQuestion = hidden.pack.rounds[0]?.themes[1]?.questions[2];
    expect(hiddenQuestion?.answerText).toBe('');
    expect(hiddenQuestion?.answerMedia).toBeUndefined();
    expect(JSON.stringify(hidden)).not.toContain('триста');
    const revealed = selectPublicState({ ...state, phase: 'answerReveal' }, 'p2');
    expect(revealed.pack.rounds[0]?.themes[1]?.questions[2]?.answerText).toBe('300');
    expect(revealed.pack.rounds[0]?.themes[1]?.questions[2]?.answerMedia?.kind).toBe('audio');
  });

  it('поддерживает паузу и продолжение без потери фазы', () => {
    let state = startedGame();
    state = applyCommand(state, { type: 'pause', actorId: 'host', actionId: 'pause-1' });
    expect(state.phase).toBe('paused');
    state = applyCommand(state, { type: 'resume', actorId: 'host', actionId: 'resume-1' });
    expect(state.phase).toBe('buzzOpen');
  });

  it('отклоняет команды из недопустимого состояния без изменения ревизии', () => {
    const state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    const next = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'bad', correct: true });
    expect(next).toBe(state);
    expect(next.revision).toBe(0);
  });
});
