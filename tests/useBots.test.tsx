import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBots } from '../src/client/useBots';
import { createGame, selectPublicState, type GameState } from '../shared/game';
import { trialPack } from '../shared/trialPack';
import type { FeatureSettings } from '../shared/types';

const features: FeatureSettings = { streak: true, duel: true, blitz: true, missions: true, jackpot: true };

function botState(phase: GameState['phase'], questionId: string | null = 'trial-normal'): GameState {
  const state = createGame(trialPack, ['bot'], features, 42, 'host');
  state.phase = phase;
  state.currentQuestionId = questionId;
  state.players[0] = { ...state.players[0]!, name: 'Мия', isBot: true, botSkill: 1 };
  if (phase === 'blitz') state.blitz!.startedAt = Date.now();
  return state;
}

describe('Планировщик ботов', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('отправляет сигнал бота только от имени ведущего', () => {
    const send = vi.fn(() => null);
    const { rerender } = renderHook(({ playerId }) => useBots(botState('buzzOpen'), playerId, send), { initialProps: { playerId: 'host' } });
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'buzz' });

    send.mockClear();
    rerender({ playerId: 'friend' });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(send).not.toHaveBeenCalled();
  });

  it('гарантирует участие хотя бы одного бота в пробной игре', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const send = vi.fn(() => null);
    const state = botState('buzzOpen');
    state.players[0]!.botSkill = 0;
    renderHook(() => useBots(state, 'host', send));
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'buzz' });
  });

  it('отменяет запланированный сигнал при смене фазы', () => {
    const send = vi.fn(() => null);
    const { rerender } = renderHook(({ state }) => useBots(state, 'host', send), { initialProps: { state: botState('buzzOpen') } });
    rerender({ state: botState('answering') });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(send).not.toHaveBeenCalled();
  });

  it('делает ставку в аукционе и письменно отвечает в блице', () => {
    const send = vi.fn(() => null);
    const { rerender } = renderHook(({ state }) => useBots(state, 'host', send), { initialProps: { state: botState('questionPreview', 'trial-auction') } });
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'placeStake' });

    send.mockClear();
    rerender({ state: botState('blitz', null) });
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'submitWritten' });
  });

  it.each(['blitz', 'final'] as const)('не повторяет ответ бота в публичном состоянии: %s', (phase) => {
    const send = vi.fn(() => null);
    const state = botState(phase, phase === 'final' ? 'trial-final' : null);
    if (phase === 'blitz') state.blitz!.answers.bot = { value: 'Готово', receivedAt: Date.now() };
    else state.finalAnswers.bot = { value: 'Готово', receivedAt: Date.now() };
    const publicState = selectPublicState(state, 'host');

    renderHook(() => useBots(publicState, 'host', send));
    act(() => { vi.advanceTimersByTime(3000); });

    expect(send).not.toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'submitWritten' });
  });

  it('в устном финале делает ставку, но ждёт вердикта ведущего', () => {
    const send = vi.fn(() => null);
    const state = botState('final', 'trial-final');
    state.settings = { ...state.settings, oralGame: true };
    renderHook(() => useBots(state, 'host', send));
    act(() => { vi.advanceTimersByTime(3000); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'placeStake' });
    expect(send).not.toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'submitWritten' });
  });

  it('не отправляет повторный письменный ответ и делает ставку в финале', () => {
    const send = vi.fn(() => null);
    const state = botState('blitz', null);
    state.blitz!.answers.bot = { value: 'Готово', receivedAt: Date.now() };
    const { rerender } = renderHook(({ current }) => useBots(current, 'host', send), { initialProps: { current: state } });
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).not.toHaveBeenCalled();

    const writtenFinal = botState('final', 'trial-final');
    writtenFinal.settings = { ...writtenFinal.settings, oralGame: false };
    rerender({ current: writtenFinal });
    act(() => { vi.advanceTimersByTime(2600); });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'placeStake' });
    expect(send).toHaveBeenCalledWith('bot', { playerId: 'bot', action: 'submitWritten' });
  });
});
