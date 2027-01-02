import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { GamePage } from '../src/pages/GamePage';
import { applyCommand, selectPublicState } from '../shared/game';
import { makeLobby } from './fixtures/lobby';

function started() {
  const started = applyCommand(makeLobby(), { type: 'start', actorId: 'host', actionId: 'start' });
  return applyCommand(started, { type: 'next', actorId: 'host', actionId: 'intro-next' });
}

function renderGame(state = started(), playerId = 'friend', send = vi.fn(), sendBuzz = vi.fn()) {
  return render(<MemoryRouter><GamePage state={state} playerId={playerId} code="TEST42" status="online" send={send} sendBuzz={sendBuzz} buzzState="idle" /></MemoryRouter>);
}

describe('Игровой экран', () => {
  it('открывает вопрос с табло и отправляет сигнал пробелом', () => {
    const send = vi.fn();
    const sendBuzz = vi.fn();
    const state = applyCommand(started(), { type: 'select', actorId: 'host', actionId: 'select', questionId: 'n-1-1-1' });
    state.readingEndsAt = Date.now();
    const open = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'open' });
    renderGame(open, 'friend', send, sendBuzz);
    expect(screen.getByText(/Какая страна одновременно/)).toBeInTheDocument();
    fireEvent.keyDown(window, { code: 'Space' });
    expect(sendBuzz).toHaveBeenCalledOnce();
  });

  it('не показывает медиа ответа до раскрытия', () => {
    const selected = applyCommand(started(), { type: 'select', actorId: 'host', actionId: 'select-media', questionId: 'n-1-2-3' });
    const { unmount } = renderGame(selected, 'friend');
    expect(screen.queryByLabelText('Медиа правильного ответа')).not.toBeInTheDocument();
    expect(screen.queryByText('300', { selector: '.answer-text' })).not.toBeInTheDocument();
    unmount();
    const revealed = applyCommand(selected, { type: 'reveal', actorId: 'host', actionId: 'reveal-media' });
    revealed.pack.rounds[0]!.themes[1]!.questions[2]!.answerText = '300';
    revealed.pack.rounds[0]!.themes[1]!.questions[2]!.answerMedia = { id: 'answer', kind: 'audio', src: '/answer.mp3', mime: 'audio/mpeg' };
    renderGame(revealed, 'friend');
    expect(screen.getByLabelText('Медиа правильного ответа')).toBeInTheDocument();
  });

  it('не открывает сигналы раньше серверного окончания чтения', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const send = vi.fn();
    const selected = applyCommand(started(), { type: 'select', actorId: 'host', actionId: 'clock-select', questionId: 'n-1-1-1' });
    selected.readingEndsAt = 9_000;
    render(<MemoryRouter><GamePage state={selected} playerId="host" code="TEST42" status="online" clockOffset={-3_000} send={send} sendBuzz={vi.fn()} buzzState="idle" /></MemoryRouter>);

    vi.advanceTimersByTime(100);
    expect(send).not.toHaveBeenCalledWith('openBuzz');
    vi.advanceTimersByTime(2_000);
    expect(send).toHaveBeenCalledWith('openBuzz');
    vi.useRealTimers();
  });

  it('показывает ведущему реплику отвечающего бота', () => {
    const selected = applyCommand(started(), { type: 'select', actorId: 'host', actionId: 'select-bot', questionId: 'n-1-1-1' });
    selected.readingEndsAt = Date.now();
    const open = applyCommand(selected, { type: 'openBuzz', actorId: 'host', actionId: 'open-bot' });
    const answering = applyCommand(open, { type: 'buzz', actorId: 'friend', actionId: 'buzz-bot', receivedAt: Date.now() });
    answering.players[0] = { ...answering.players[0]!, isBot: true };
    answering.buzz = { ...answering.buzz!, answer: 'Турция' };
    renderGame(answering, 'host');
    expect(screen.getByText('Ответ бота')).toBeInTheDocument();
    expect(screen.getByText('«Турция»')).toBeInTheDocument();
  });

  it('позволяет ведущему вписать точный счёт и не даёт ему отвечать', () => {
    const send = vi.fn();
    const sendBuzz = vi.fn();
    renderGame(started(), 'host', send, sendBuzz);
    const score = screen.getByRole('textbox', { name: 'Счёт: Алекс' });
    fireEvent.change(score, { target: { value: '750' } });
    fireEvent.keyDown(score, { key: 'Enter' });
    expect(send).toHaveBeenCalledWith('adjustScore', { playerId: 'friend', delta: 750 });
    fireEvent.keyDown(window, { code: 'Space' });
    expect(sendBuzz).not.toHaveBeenCalled();
  });

  it('убирает ручной ввод в устном финале и даёт ведущему оценить игроков', () => {
    const send = vi.fn();
    const state = started();
    state.settings = { ...state.settings, oralGame: true };
    state.phase = 'final';
    state.currentRoundIndex = 1;
    state.currentQuestionId = 'final-1';
    state.players[0]!.score = 500;
    const playerState = selectPublicState(state, 'friend');
    const { unmount } = renderGame(playerState, 'friend');
    expect(screen.queryByLabelText('Ваш письменный ответ')).not.toBeInTheDocument();
    expect(screen.getByText(/Скажите ответ вслух/)).toBeInTheDocument();
    unmount();

    const hostState = selectPublicState(applyCommand(state, { type: 'finalVerdict', actorId: 'host', actionId: 'oral-ui', playerId: 'friend', correct: true }), 'host');
    renderGame(hostState, 'host', send);
    expect(screen.getByText('Ответили: 1 / 2')).toBeInTheDocument();
    expect(screen.getByText('ОТВЕТ ДЛЯ ВЕДУЩЕГО')).toBeInTheDocument();
    const wrong = screen.getAllByRole('button', { name: 'Неверно' })[0]!;
    fireEvent.click(wrong);
    expect(send).toHaveBeenCalledWith('finalVerdict', { playerId: 'friend', correct: false });
  });

  it('сохраняет письменный финал при выключенном устном режиме', () => {
    const state = started();
    state.settings = { ...state.settings, oralGame: false };
    state.phase = 'final';
    state.currentRoundIndex = 1;
    state.currentQuestionId = 'final-1';
    state.players[0]!.score = 500;
    renderGame(selectPublicState(state, 'friend'), 'friend');
    expect(screen.getByLabelText('Ваш письменный ответ')).toBeInTheDocument();
  });

  it('оставляет текстовый ответ в блице при включённой устной игре', () => {
    const state = started();
    state.settings = { ...state.settings, oralGame: true };
    state.features.blitz = true;
    state.phase = 'blitz';
    state.blitz = { questions: [{ id: 'oral-blitz', questionText: 'Столица Франции?', answerText: 'Париж', acceptedAnswers: [] }], index: 0, startedAt: 100, answers: {} };
    renderGame(selectPublicState(state, 'friend'), 'friend');
    expect(screen.getByLabelText('Ваш письменный ответ')).toBeInTheDocument();
  });

  it('показывает ведущему число письменных ответов без раскрытия чужого текста', () => {
    const state = started();
    state.features.blitz = true;
    state.phase = 'blitz';
    state.blitz = { questions: [{ id: 'test-blitz', questionText: 'Столица Франции?', answerText: 'Париж', acceptedAnswers: [] }], index: 0, startedAt: 100, answers: { friend: { value: 'Париж', receivedAt: 200 } } };
    const publicState = selectPublicState(state, 'host');
    expect(publicState.answerCounts?.blitz).toBe(1);
    expect(publicState.blitz?.answers.friend).toBeUndefined();
    renderGame(publicState, 'host');
    expect(screen.getByText('Ответили: 1 / 2')).toBeInTheDocument();
  });
});


describe('Варианты ответа и вопросы без риска на экране', () => {
  it('отправляет выбранный игроком вариант из расширенного списка', () => {
    const send = vi.fn();
    let state = started();
    const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    target.kind = 'choice';
    target.options = ['Пекин', 'Токио', 'Сеул', 'Бангкок', 'Сингапур', 'Дели'];
    target.answerText = 'Токио';
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'choice-select', questionId: target.id });
    state.readingEndsAt = Date.now() - 1;
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'choice-open' });
    state = applyCommand(state, { type: 'buzz', actorId: 'friend', actionId: 'choice-buzz', receivedAt: Date.now() });

    renderGame(state, 'friend', send);
    fireEvent.click(screen.getByRole('button', { name: /Дели/ }));
    expect(send).toHaveBeenCalledWith('submitAnswer', { value: 'Дели' });
  });

  it('показывает выбранный вариант ведущему и правила без риска', () => {
    let state = started();
    const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    target.kind = 'choice';
    target.options = ['Пекин', 'Токио', 'Сеул', 'Бангкок'];
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'choice-select-2', questionId: target.id });
    state.readingEndsAt = Date.now() - 1;
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'choice-open-2' });
    state = applyCommand(state, { type: 'buzz', actorId: 'friend', actionId: 'choice-buzz-2', receivedAt: Date.now() });
    state.buzz!.answer = 'Токио';
    renderGame(state, 'host');
    expect(screen.getByText('Выбранный вариант')).toBeInTheDocument();
    expect(screen.getByText('«Токио»')).toBeInTheDocument();

    target.kind = 'noRisk';
    target.options = undefined;
    state.phase = 'answering';
    state.buzzEndsAt = Date.now() + 15_000;
    renderGame(state, 'host');
    expect(screen.getByText('Вопрос без риска')).toBeInTheDocument();
    expect(screen.getByText(/Верный ответ: \+100/)).toBeInTheDocument();
  });

  it('не даёт сигналить на чтении без риска и сам раскрывает ответ по истечении таймера', () => {
    vi.useFakeTimers();
    try {
      const send = vi.fn();
      const sendBuzz = vi.fn();
      let state = started();
      const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
      target.kind = 'noRisk';
      state.settings.falseStarts = false;
      state = applyCommand(state, { type: 'select', actorId: 'friend', actionId: 'nr-select', questionId: target.id });
      const reading = renderGame(state, 'friend', send, sendBuzz);
      expect(screen.queryByRole('button', { name: /Я ЗНАЮ!/ })).not.toBeInTheDocument();
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(sendBuzz).not.toHaveBeenCalled();
      reading.unmount();

      state.phase = 'answering';
      state.buzz = { playerId: 'friend', receivedAt: Date.now() };
      state.buzzEndsAt = Date.now() + 15_000;
      renderGame(state, 'host', send);
      act(() => { vi.advanceTimersByTime(14_900); });
      expect(send).not.toHaveBeenCalledWith('reveal');
      act(() => { vi.advanceTimersByTime(200); });
      expect(send).toHaveBeenCalledWith('reveal');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Звуковой розыгрыш и справка', () => {
  it('запускает выбранный звук и открывает клавиатурную справку', () => {
    const send = vi.fn();
    renderGame(started(), 'friend', send);
    fireEvent.click(screen.getByRole('button', { name: 'Включить «Vine Boom» для всех за 50 очков' }));
    expect(send).toHaveBeenCalledWith('soundPrank', { sound: 'vineBoom' });
    fireEvent.click(screen.getByRole('button', { name: 'Управление и правила' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Звуковой розыгрыш')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('показывает ведущему клавиши вердикта и отправляет их', () => {
    const send = vi.fn();
    let state = started();
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'key-select', questionId: 'n-1-1-1' });
    state.readingEndsAt = Date.now();
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'key-open' });
    state = applyCommand(state, { type: 'buzz', actorId: 'friend', actionId: 'key-buzz', receivedAt: Date.now() });
    renderGame(state, 'host', send);
    fireEvent.keyDown(window, { key: '2' });
    expect(send).toHaveBeenCalledWith('verdict', { correct: true });
  });

  it('не даёт ведущему закрыть choice клавишами 1 и 2 до выбора варианта, но работает после выбора и с кнопки', () => {
    const send = vi.fn();
    let state = started();
    const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    target.kind = 'choice';
    target.options = ['Раз', 'Два', 'Три', 'Четыре'];
    target.answerText = 'Два';
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'k-ch-select', questionId: target.id });
    state.readingEndsAt = Date.now() - 1;
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'k-ch-open' });
    state = applyCommand(state, { type: 'buzz', actorId: 'friend', actionId: 'k-ch-buzz', receivedAt: Date.now() });

    const view = renderGame(state, 'host', send);
    fireEvent.keyDown(window, { key: '2' });
    fireEvent.keyDown(window, { key: '1' });
    expect(send).not.toHaveBeenCalledWith('verdict', expect.anything());
    expect(screen.getByRole('button', { name: /Верно/ })).toBeDisabled();

    state.buzz!.answer = 'Два';
    view.rerender(<MemoryRouter><GamePage state={state} playerId="host" code="TEST42" status="online" send={send} sendBuzz={vi.fn()} buzzState="idle" /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Верно/ })).toBeEnabled();
    const wrongButton = screen.getByRole('button', { name: /Неверно/ });
    wrongButton.focus();
    fireEvent.keyDown(wrongButton, { key: '2' });
    expect(send).toHaveBeenCalledWith('verdict', { correct: true });
  });

  it('даёт ведущему вручную открыть сигналы во время чтения', () => {
    const send = vi.fn();
    let state = started();
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'manual-open-select', questionId: 'n-1-1-1' });
    renderGame(state, 'host', send);
    expect(state.phase).toBe('reading');
    fireEvent.click(screen.getByRole('button', { name: /Открыть сигналы/ }));
    expect(send).toHaveBeenCalledWith('openBuzz', { force: true });
  });
});


describe('Окно баллов для общего вопроса', () => {
  it('позволяет ведущему вписать разные баллы каждому игроку', () => {
    const send = vi.fn(() => 'score-action');
    let state = started();
    const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    target.kind = 'all';
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'all-ui-select', questionId: target.id });
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'all-ui-open' });

    renderGame(state, 'host', send);
    expect(screen.getByRole('dialog', { name: 'Кому сколько баллов?' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Баллы: Алекс'), { target: { value: '350' } });
    fireEvent.change(screen.getByLabelText('Баллы: Мария'), { target: { value: '-50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить баллы' }));

    expect(send).toHaveBeenCalledWith('scoreAll', { deltas: { friend: 350, second: -50 } });
    expect(screen.queryByRole('dialog', { name: 'Кому сколько баллов?' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Начислить баллы игрокам' })).toBeInTheDocument();
  });

  it('не отправляет нецелые или пустые значения', () => {
    const send = vi.fn();
    let state = started();
    const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
    target.kind = 'all';
    state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'all-invalid-select', questionId: target.id });
    state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'all-invalid-open' });

    renderGame(state, 'host', send);
    fireEvent.change(screen.getByLabelText('Баллы: Алекс'), { target: { value: '10.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить баллы' }));
    expect(send).not.toHaveBeenCalledWith('scoreAll', expect.anything());
    expect(screen.getByRole('alert')).toHaveTextContent(/целое число/);
  });
});


it('показывает индивидуальный таймер вопроса вместо общего', () => {
  let state = started();
  const target = state.pack.rounds[0]!.themes[0]!.questions[0]!;
  target.timerSeconds = 12;
  state.settings.buzzSeconds = 30;
  state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'timer-ui-select', questionId: target.id });
  state.readingEndsAt = Date.now() - 1;
  state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'timer-ui-open' });
  expect(state.buzzEndsAt).toBe(Date.now() + 12_000);
  state = applyCommand(state, { type: 'buzz', actorId: 'friend', actionId: 'timer-ui-buzz', receivedAt: Date.now() });
  state.buzz = { ...state.buzz!, answer: target.answerText };
  renderGame(state, 'host');
  expect(screen.getByRole('timer')).toHaveAttribute('aria-label', 'Время на ответ: 12 секунд');
});

it('показывает каунтдаун возврата к табло после ответа и автоматически отправляет next', () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const send = vi.fn();
  let state = started();
  state = applyCommand(state, { type: 'select', actorId: 'host', actionId: 'reveal-countdown-select', questionId: 'n-1-1-1' });
  state.readingEndsAt = 10_000;
  state = applyCommand(state, { type: 'openBuzz', actorId: 'host', actionId: 'reveal-countdown-open' });
  state = applyCommand(state, { type: 'reveal', actorId: 'host', actionId: 'reveal-countdown-reveal' });
  expect(state.phase).toBe('answerReveal');
  expect(state.revealEndsAt).toBe(20_000);

  renderGame(state, 'host', send);
  expect(screen.getByRole('timer')).toHaveAttribute('aria-label', 'Возврат к табло: 10 секунд');
  vi.advanceTimersByTime(9_900);
  expect(send).not.toHaveBeenCalledWith('next');
  vi.advanceTimersByTime(200);
  expect(send).toHaveBeenCalledWith('next');
  vi.useRealTimers();
});

it('показывает кнопку пропуска раунда только ведущему и требует двойного подтверждения', () => {
  const send = vi.fn();
  const state = started();
  const { unmount } = renderGame(state, 'friend', send);
  expect(screen.queryByRole('button', { name: 'Пропустить раунд' })).not.toBeInTheDocument();
  unmount();

  renderGame(state, 'host', send);
  fireEvent.click(screen.getByRole('button', { name: 'Пропустить раунд' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Пропустить текущий раунд?');
  expect(send).not.toHaveBeenCalledWith('skipRound');

  fireEvent.click(screen.getByRole('button', { name: 'Да, продолжить' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Точно пропустить раунд?');
  expect(send).not.toHaveBeenCalledWith('skipRound');

  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить пропуск' }));
  expect(send).toHaveBeenCalledWith('skipRound');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
