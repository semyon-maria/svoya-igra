import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceByTime, applyCommand, buzz, createGame, nextGameDeadline, selectPublicState } from '../shared/game';
import { demoPack } from '../shared/demoPack';
import { defaultFeatures, defaultRoomSettings } from '../shared/types';

function normalQuestion(settings = defaultRoomSettings) {
  let state = createGame(demoPack, ['alice', 'bob'], defaultFeatures, 7, 'host', settings);
  state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 'start' });
  state = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'intro-next' });
  state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'select', questionId: 'n-1-1-1' });
  return state;
}

describe('Настройки классической игры', () => {
  beforeEach(() => vi.useFakeTimers().setSystemTime(10_000));
  afterEach(() => vi.useRealTimers());

  it('ведущий отделён от игроков и не может отвечать', () => {
    const state = createGame(demoPack, ['alice'], defaultFeatures, 7, 'host');
    expect(state.hostId).toBe('host');
    expect(state.players.map((player) => player.id)).toEqual(['alice']);
    expect(state.settings).toEqual(defaultRoomSettings);
    expect(buzz({ ...state, phase: 'buzzOpen' }, 'host', 'host-buzz', 10_100).accepted).toBe(false);
  });

  it('сначала читает вопрос, затем открывает ограниченное окно сигналов', () => {
    const state = normalQuestion();
    expect(state.phase).toBe('reading');
    expect(state.readingEndsAt).toBeGreaterThan(10_000);
    expect(applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'early-open' })).toBe(state);
    expect(buzz(state, 'alice', 'early-buzz', 10_100).accepted).toBe(false);

    vi.setSystemTime(state.readingEndsAt!);
    const open = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open' });
    expect(open.phase).toBe('buzzOpen');
    expect(open.buzzEndsAt).toBe(10_000 + (state.readingEndsAt! - 10_000) + 10_000);
    expect(buzz(open, 'alice', 'buzz', 11_000).accepted).toBe(true);
  });

  it('разрешает фальстарт только при выключенном запрете', () => {
    const state = normalQuestion({ ...defaultRoomSettings, falseStarts: false });
    expect(buzz(state, 'alice', 'false-start', 10_100).accepted).toBe(true);
    expect(state.phase).toBe('reading');
  });

  it('показывает ответ ведущему заранее только при разрешении', () => {
    const state = normalQuestion();
    const hostQuestion = selectPublicState(state, 'host').pack.rounds[0]!.themes[0]!.questions[0]!;
    const playerQuestion = selectPublicState(state, 'alice').pack.rounds[0]!.themes[0]!.questions[0]!;
    expect(hostQuestion.answerText).toBe('Турция');
    expect(playerQuestion.answerText).toBe('');
    const hidden = normalQuestion({ ...defaultRoomSettings, showHostAnswers: false });
    expect(selectPublicState(hidden, 'host').pack.rounds[0]!.themes[0]!.questions[0]!.answerText).toBe('');
  });

  it('применяет настройку штрафа и множитель кота', () => {
    const noPenalty = normalQuestion({ ...defaultRoomSettings, normalPenalty: false });
    vi.setSystemTime(noPenalty.readingEndsAt!);
    let state = applyCommand(noPenalty, { type: 'openBuzz', actorId: 'host', actionId: 'open' });
    state = buzz(state, 'alice', 'buzz', 20_000).state;
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'wrong', correct: false });
    expect(state.players.find((player) => player.id === 'alice')?.score).toBe(0);

    let cat = createGame(demoPack, ['alice', 'bob'], defaultFeatures, 7, 'host', { ...defaultRoomSettings, catMultiplier: 3 });
    cat = applyCommand(cat, { type: 'start', actorId: 'host', actionId: 'start-cat' });
    cat = applyCommand(cat, { type: 'next', actorId: 'host', actionId: 'intro-next-cat' });
    cat = applyCommand(cat, { type: 'select', actorId: 'host', actionId: 'select-cat', questionId: 'n-1-4-5' });
    cat.forcedPlayerId = 'alice';
    cat = applyCommand(cat, { type: 'openBuzz', actorId: 'host', actionId: 'open-cat' });
    cat = applyCommand(cat, { type: 'verdict', actorId: 'host', actionId: 'cat-wrong', correct: false });
    expect(cat.players.find((player) => player.id === 'alice')?.score).toBe(-1500);
  });

  it('засчитывает устный финал по вердиктам ведущего и сохраняет ставки', () => {
    let state = createGame(demoPack, ['alice', 'bob'], defaultFeatures, 7, 'host', { ...defaultRoomSettings, oralGame: true });
    state.players[0]!.score = 500;
    state.players[1]!.score = 300;
    state.phase = 'final';
    state.currentQuestionId = 'final-1';
    state = applyCommand(state, { type: 'placeStake', actorId: 'alice', actionId: 'stake-alice', stake: 200 });
    state = applyCommand(state, { type: 'placeStake', actorId: 'bob', actionId: 'stake-bob', stake: 100 });
    state = applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'verdict-alice', playerId: 'alice', correct: true });
    state = applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'verdict-bob', playerId: 'bob', correct: false });
    expect(state.oralFinalVerdicts).toEqual({ alice: true, bob: false });
    expect(selectPublicState(state, 'host').answerCounts?.final).toBe(2);

    state = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'finish' });
    expect(state.phase).toBe('results');
    expect(state.players.find((player) => player.id === 'alice')?.score).toBe(700);
    expect(state.players.find((player) => player.id === 'bob')?.score).toBe(200);
    expect(state.oralFinalVerdicts).toEqual({});
  });

  it('не принимает письменный ответ и чужой вердикт в устном финале', () => {
    let state = createGame(demoPack, ['alice', 'bob'], defaultFeatures, 7, 'host', { ...defaultRoomSettings, oralGame: true, allPlayersFinal: false });
    state.players[0]!.score = -100;
    state.players[1]!.score = 500;
    state.phase = 'final';
    state.currentQuestionId = 'final-1';
    expect(applyCommand(state, { type: 'submitWritten', actorId: 'bob', actionId: 'written', value: 'Ответ', receivedAt: 10_100 })).toBe(state);
    expect(applyCommand(state, { type: 'finalVerdict', actorId: 'alice', actionId: 'not-host', playerId: 'bob', correct: true })).toBe(state);
    expect(applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'ineligible', playerId: 'alice', correct: true })).toBe(state);
    state = applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'eligible', playerId: 'bob', correct: true });
    expect(state.oralFinalVerdicts.bob).toBe(true);
  });

  it('не пропускает игрока с отрицательным счётом в финал при строгой настройке', () => {
    const state = createGame(demoPack, ['alice', 'bob'], defaultFeatures, 7, 'host', { ...defaultRoomSettings, oralGame: false, allPlayersFinal: false });
    state.players[0]!.score = -100;
    state.players[1]!.score = 500;
    state.phase = 'final';
    state.currentQuestionId = 'final-1';
    const allowed = applyCommand(state, { type: 'submitWritten', actorId: 'alice', actionId: 'negative', value: 'Ответ', receivedAt: 10_100 });
    expect(allowed).toBe(state);
    const accepted = applyCommand(state, { type: 'submitWritten', actorId: 'bob', actionId: 'positive', value: 'Ответ', receivedAt: 10_100 });
    expect(accepted.finalAnswers.bob?.value).toBe('Ответ');
  });

  it('включает обратный отсчёт 10 секунд по умолчанию после правильного ответа и отсутствия ответа', () => {
    expect(defaultRoomSettings.manualAdvance).toBe(false);
    expect(defaultRoomSettings.revealSeconds).toBe(10);

    // Правильный ответ
    let state = normalQuestion();
    vi.setSystemTime(state.readingEndsAt!);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open-correct' });
    state = buzz(state, 'alice', 'buzz-correct', Date.now()).state;
    const verdictAt = Date.now();
    state = applyCommand(state, { type: 'verdict', actorId: 'host', actionId: 'verdict-correct', correct: true });
    expect(state.phase).toBe('answerReveal');
    expect(state.revealEndsAt).toBe(verdictAt + 10_000);
    expect(nextGameDeadline(state)).toBe(verdictAt + 10_000);
    expect(advanceByTime(state, verdictAt + 9_999)).toBe(state);
    expect(advanceByTime(state, verdictAt + 10_000).phase).toBe('board');

    // Отсутствие ответа (таймер сигнала истёк) с пользовательским значением 5 секунд
    let custom = normalQuestion({ ...defaultRoomSettings, revealSeconds: 5 });
    vi.setSystemTime(custom.readingEndsAt!);
    custom = applyCommand(custom, { type: 'openBuzz', actorId: 'host', actionId: 'open-timeout' });
    vi.setSystemTime(custom.buzzEndsAt!);
    const revealAt = Date.now();
    custom = advanceByTime(custom, revealAt);
    expect(custom.phase).toBe('answerReveal');
    expect(custom.revealEndsAt).toBe(revealAt + 5_000);
    expect(advanceByTime(custom, revealAt + 4_999)).toBe(custom);
    expect(advanceByTime(custom, revealAt + 5_000).phase).toBe('board');
  });

  it('сохраняет оставшееся время обратного отсчёта при паузе и возобновлении', () => {
    let state = normalQuestion();
    vi.setSystemTime(state.readingEndsAt!);
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open-pause' });
    state = applyCommand(state, { type: 'reveal', actorId: 'host', actionId: 'reveal-pause' });
    const startReveal = Date.now();
    expect(state.revealEndsAt).toBe(startReveal + 10_000);

    vi.setSystemTime(startReveal + 3_000);
    state = applyCommand(state, { type: 'pause', actorId: 'host', actionId: 'pause-reveal' });
    expect(state.phase).toBe('paused');
    expect(state.pausedTiming?.revealRemaining).toBe(7_000);

    vi.setSystemTime(startReveal + 20_000);
    state = applyCommand(state, { type: 'resume', actorId: 'host', actionId: 'resume-reveal' });
    expect(state.phase).toBe('answerReveal');
    expect(state.revealEndsAt).toBe(Date.now() + 7_000);
  });
});
