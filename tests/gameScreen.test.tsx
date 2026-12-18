import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { GamePage } from '../src/pages/GamePage';
import { applyCommand, selectPublicState } from '../shared/game';
import { makeLobby } from './fixtures/lobby';

function started() {
  return applyCommand(makeLobby(), { type: 'start', actorId: 'host', actionId: 'start' });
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
