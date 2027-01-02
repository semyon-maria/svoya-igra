import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceByTime, applyCommand, createGame, nextGameDeadline, selectPublicState, type GameState } from '../shared/game';
import { demoPack } from '../shared/demoPack';
import { validatePack, describePackError } from '../shared/pack';
import { defaultFeatures, defaultRoomSettings } from '../shared/types';
import { makeLobby } from './fixtures/lobby';

function startedLobby(settings = {}) {
  const state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 42, 'host');
  state.settings = { ...defaultRoomSettings, ...state.settings, ...settings };
  const started = applyCommand(state, { type: 'start', actorId: 'host', actionId: 'start' });
  return applyCommand(started, { type: 'next', actorId: 'host', actionId: 'intro-next' });
}

function toAnswering(kind: 'normal' | 'choice' | 'noRisk') {
  let state = startedLobby({ falseStarts: false });
  const question = state.pack.rounds[0]!.themes[0]!.questions[0]!;
  question.kind = kind;
  if (kind === 'choice') {
    question.options = ['Вариант один', 'Вариант два', 'Вариант три', 'Вариант четыре'];
    question.answerText = 'Вариант два';
  } else {
    question.options = undefined;
  }
  state.activePlayerId = 'p1';
  state = applyCommand(state, { type: 'select', actorId: 'p1', actionId: `sel-${kind}`, questionId: question.id });
  if (state.phase === 'reading') {
    vi.setSystemTime(state.readingEndsAt ?? Date.now() + 5_000);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: `open-${kind}` });
  }
  if (state.phase === 'buzzOpen') {
    state = applyCommand(state, { type: 'buzz', actorId: 'p2', actionId: `buzz-${kind}`, receivedAt: Date.now() });
  }
  return state;
}

describe('Аудит ядра игры: регрессия исправленных багов', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('запрещает вердикт в choice до выбора варианта, а после выбора засчитывает ответ', () => {
    const state = toAnswering('choice');
    expect(state.phase).toBe('answering');
    expect(state.answerEndsAt).toBe(Date.now() + 25_000);

    const earlyTrue = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'v1', correct: true });
    const earlyFalse = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'v2', correct: false });
    expect(earlyTrue).toBe(state);
    expect(earlyFalse).toBe(state);

    const chosen = applyCommand(state, { type: 'submitAnswer', actorId: 'p2', actionId: 'opt', value: 'Вариант два' });
    expect(chosen.buzz?.answer).toBe('Вариант два');
    expect(chosen.answerEndsAt).toBeNull();

    const scoreBefore = chosen.players.find((p) => p.id === 'p2')!.score;
    const judged = applyCommand(chosen, { type: 'verdict', actorId: 'host', actionId: 'v3', correct: true });
    expect(judged.phase).toBe('answerReveal');
    expect(judged.players.find((p) => p.id === 'p2')!.score).toBeGreaterThan(scoreBefore);
  });

  it('двигает фазы по времени на сервере и идемпотентен при повторе', () => {
    let state = startedLobby({ falseStarts: true, manualAdvance: false });
    const question = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    question.kind = 'normal';
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'sel', questionId: question.id });
    expect(state.phase).toBe('reading');
    const deadline = nextGameDeadline(state);
    expect(deadline).toBe(state.readingEndsAt);

    vi.setSystemTime(deadline! + 50);
    state = advanceByTime(state, Date.now());
    expect(state.phase).toBe('buzzOpen');
    const revAfterOpen = state.revision;
    expect(advanceByTime(state, Date.now())).toBe(state);
    expect(state.revision).toBe(revAfterOpen);

    vi.setSystemTime(nextGameDeadline(state)! + 50);
    state = advanceByTime(state, Date.now());
    expect(state.phase).toBe('answerReveal');
    expect(state.revealEndsAt).not.toBeNull();

    vi.setSystemTime(nextGameDeadline(state)! + 50);
    state = advanceByTime(state, Date.now());
    expect(state.phase).toBe('board');
  });

  it('при ручном переходе не закрывает показ ответа по таймеру', () => {
    let state = toAnswering('normal');
    state.settings.manualAdvance = true;
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'judge', correct: true });
    expect(state.phase).toBe('answerReveal');
    expect(nextGameDeadline(state)).toBeNull();
    vi.setSystemTime(Date.now() + 60_000);
    expect(advanceByTime(state, Date.now())).toBe(state);
  });

  it('в вопросе без риска ошибка и пропуск по таймеру не отнимают очки', () => {
    let state = toAnswering('noRisk');
    expect(state.phase).toBe('answering');
    expect(state.buzz?.playerId).toBe('p1');
    const before = state.players.map((p) => p.score);

    vi.setSystemTime(state.buzzEndsAt! + 10);
    state = advanceByTime(state, Date.now());
    expect(state.phase).toBe('answerReveal');
    expect(state.players.map((p) => p.score)).toEqual(before);

    // И неверный вердикт в noRisk тоже даёт 0 потерь.
    let wrongState = toAnswering('noRisk');
    wrongState = applyCommand(wrongState, { type: 'verdict', actorId: 'host', actionId: 'wrong-nr', correct: false });
    expect(wrongState.phase).toBe('answerReveal');
    expect(wrongState.players.map((p) => p.score)).toEqual(before);
  });

  it('даёт 25 секунд на выбор варианта и раскрывает ответ по истечении срока', () => {
    let state = toAnswering('choice');
    expect(state.answerEndsAt).not.toBeNull();
    vi.setSystemTime(state.answerEndsAt! + 10);
    state = advanceByTime(state, Date.now());
    expect(state.phase).toBe('answerReveal');
  });

  it('отмена вердикта работает только на показе ответа и не воскрешает сыгранные чужие вопросы', () => {
    let state = toAnswering('normal');
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'j1', correct: true });
    expect(state.phase).toBe('answerReveal');
    const undone = applyCommand(state, { type: 'undoVerdict', actorId: 'host', actionId: 'undo-1' });
    expect(undone.phase).toBe('answering');
    expect(selectPublicState(undone, 'host').canUndoVerdict).toBe(false);

    const board = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'to-board' });
    expect(board.phase).toBe('board');
    expect(applyCommand(board, { type: 'undoVerdict', actorId: 'host', actionId: 'undo-late' })).toBe(board);
    expect(selectPublicState(board, 'host').canUndoVerdict).toBe(false);
  });

  it('сохраняет остаток времени блица при паузе и возобновлении', () => {
    const state = startedLobby();
    state.features.blitz = true;
    state.phase = 'blitz';
    state.blitz = { questions: [{ id: 'b1', questionText: 'Вопрос?', answerText: 'Ответ', acceptedAnswers: [] }], index: 0, startedAt: Date.now(), answers: {} };
    vi.setSystemTime(Date.now() + 5_000);
    const paused = applyCommand(state, { type: 'pause', actorId: 'host', actionId: 'p' });
    expect(paused.phase).toBe('paused');
    vi.setSystemTime(Date.now() + 60_000);
    const resumed = applyCommand(paused, { type: 'resume', actorId: 'host', actionId: 'r' });
    expect(resumed.phase).toBe('blitz');
    expect(resumed.blitz!.startedAt + 15_000 - Date.now()).toBe(10_000);
  });

  it('принимает дуэль на чтении обычного вопроса, но не на спецвопросе', () => {
    const state = startedLobby({ falseStarts: true });
    state.features.duel = true;
    const question = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    question.kind = 'normal';
    question.options = undefined;
    const reading = applyCommand(state, { type: 'select', actorId: 'p1', actionId: 'sel' + question.id, questionId: question.id });
    reading.phase = 'reading';
    reading.activePlayerId = 'p1';
    const dueled = applyCommand(reading, { type: 'duel', actorId: 'p1', actionId: 'd1', opponentId: 'p2', stake: 100 });
    expect(dueled.phase).toBe('questionPreview');
    expect(dueled.duel?.opponentId).toBe('p2');

    const cat = startedLobby();
    cat.features.duel = true;
    cat.phase = 'questionPreview';
    cat.activePlayerId = 'p1';
    const q = cat.pack.rounds[0]!.themes[0]!.questions[0]!;
    q.kind = 'cat';
    cat.currentQuestionId = q.id;
    expect(applyCommand(cat, { type: 'duel', actorId: 'p1', actionId: 'd2', opponentId: 'p2', stake: 100 })).toBe(cat);
  });

  it('повторные однообразные команды не накручивают ревизию, а processedActionIds не утекает наружу', () => {
    const state = startedLobby();
    state.phase = 'questionPreview';
    const first = applyCommand(state, { type: 'placeStake', actorId: 'p1', actionId: 'st1', stake: 150 });
    const again = applyCommand(first, { type: 'placeStake', actorId: 'p1', actionId: 'st2', stake: 150 });
    expect(again).toBe(first);

    state.phase = 'final';
    state.settings.oralGame = true;
    state.players[0]!.score = 300;
    const fv = applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'fv1', playerId: 'p1', correct: true });
    const fvAgain = applyCommand(fv, { type: 'finalVerdict', actorId: 'host', actionId: 'fv2', playerId: 'p1', correct: true });
    expect(fvAgain).toBe(fv);

    const adjusted = applyCommand(state, { type: 'adjustScore', actorId: 'host', actionId: 'as1', playerId: 'p1', delta: 0 });
    expect(adjusted).toBe(state);
    expect(selectPublicState(state, 'host').processedActionIds).toEqual([]);
  });

  it('не допускает NaN при розыгрыше звука в комнате без игроков', () => {
    const state = startedLobby();
    state.players = [];
    const next = applyCommand(state, { type: 'soundPrank', actorId: 'host', actionId: 'sp0', sound: 'spongeSad' });
    expect(next).toBe(state);
    expect(next.players).toEqual([]);
  });
});

describe('Валидация пакетов: человекочитаемые ошибки', () => {
  it('отклоняет спецвопросы в финальном раунде и объясняет почему', () => {
    const pack = structuredClone(demoPack);
    const finalRound = pack.rounds.find((round) => round.kind === 'final')!;
    finalRound.themes[0]!.questions[0]!.kind = 'noRisk';
    const result = (() => { try { validatePack(pack); return null; } catch (e) { return describePackError(pack, e); } })();
    expect(result).not.toBeNull();
    expect(result!.message).toMatch(/финальном раунде/i);
  });

  it('отклоняет слишком длинное название пакета понятным текстом, а не «укажите название»', () => {
    const pack = structuredClone(demoPack) as unknown as Record<string, unknown>;
    pack.title = 'а'.repeat(300);
    const result = (() => { try { validatePack(pack); return null; } catch (e) { return describePackError(pack as never, e); } })();
    expect(result).not.toBeNull();
    expect(result!.message).not.toMatch(/укажите название/i);
  });
});

describe('Дополнительная проверка состояния', () => {
  it('проверяет работоспособность makeLobby после изменений ядра', () => {
    const lobby: GameState = makeLobby();
    expect(lobby.phase).toBe('lobby');
  });

  it('разрешает пропуск раунда только ведущему и корректно переводит к следующему этапу', () => {
    let state = startedLobby();
    expect(applyCommand(state, { type: 'skipRound', actorId: 'p1', actionId: 'skip-player' })).toBe(state);

    state = applyCommand(state, { type: 'skipRound', actorId: 'host', actionId: 'skip-r1' });
    expect(state.phase).toBe('board');
    expect(state.currentRoundIndex).toBe(1);

    const finalIndex = state.pack.rounds.findIndex((round) => round.kind === 'final');
    while (state.currentRoundIndex < finalIndex) {
      state = applyCommand(state, { type: 'skipRound', actorId: 'host', actionId: `skip-std-${state.currentRoundIndex}` });
    }
    expect(state.phase).toBe('board');
    expect(state.pack.rounds[state.currentRoundIndex]?.kind).toBe('final');

    state = applyCommand(state, { type: 'skipRound', actorId: 'host', actionId: 'skip-final' });
    expect(state.phase).toBe('results');
  });
});
