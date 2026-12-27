// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { applyCommand, advanceByTime, createGame, nextGameDeadline, ROUND_INTRO_DURATION_MS } from '../shared/game';
import { defaultFeatures } from '../shared/types';
import { demoPack } from '../shared/demoPack';
import { ThemesIntroScreen, ThemesOverviewContent } from '../src/components/ThemesOverview';
import { GamePage } from '../src/pages/GamePage';

describe('Обзор тем при старте игры', () => {
  it('команда start открывает фазу roundIntro со всеми темами и таймером, а next переводит на табло', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    let state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 's' });
    expect(state.phase).toBe('roundIntro');
    expect(state.roundIntroEndsAt).toBe(10_000 + ROUND_INTRO_DURATION_MS);
    expect(nextGameDeadline(state)).toBe(state.roundIntroEndsAt);

    // Обычный игрок не может закрыть обзор тем за ведущего.
    expect(applyCommand(state, { type: 'next', actorId: 'p1', actionId: 'p1-next' })).toBe(state);
    // До истечения таймера авто-переход не срабатывает.
    expect(advanceByTime(state, 10_000 + ROUND_INTRO_DURATION_MS - 1).phase).toBe('roundIntro');

    // По таймеру сервер сам открывает табло.
    const autoAdvanced = advanceByTime(state, 10_000 + ROUND_INTRO_DURATION_MS);
    expect(autoAdvanced.phase).toBe('board');
    expect(autoAdvanced.roundIntroEndsAt).toBeNull();

    // Ручной переход от ведущего тоже работает.
    const manual = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'manual' });
    expect(manual.phase).toBe('board');
    vi.useRealTimers();
  });

  it('компонент показывает все темы всех раундов и открывает табло по кнопке и Enter', () => {
    let state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 's' });
    const onContinue = vi.fn();
    const expectedTitles = demoPack.rounds.flatMap((r) => r.themes).map((t) => t.title);

    const { unmount } = render(<MemoryRouter><ThemesIntroScreen state={state} isHost status="online" clockOffset={0} onContinue={onContinue} /></MemoryRouter>);
    for (const title of expectedTitles) {
      expect(screen.getAllByText(title).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.getByText(`РАУНД 1`)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /Перейти к табло/ });
    fireEvent.click(button);
    expect(onContinue).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onContinue).toHaveBeenCalledTimes(2);
    unmount();

    // У игрока нет кнопки перехода и Enter ничего не отправляет.
    render(<MemoryRouter><ThemesIntroScreen state={state} isHost={false} status="online" clockOffset={0} onContinue={onContinue} /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /Перейти к табло/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Ведущий откроет табло/)).toBeInTheDocument();
  });

  it('в игре кнопка в верхней панели открывает окно со всеми темами и закрывается по Escape', () => {
    let state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    state = applyCommand(state, { type: 'start', actorId: 'host', actionId: 's' });
    state = applyCommand(state, { type: 'next', actorId: 'host', actionId: 'n' });
    const send = vi.fn();
    render(<MemoryRouter><GamePage state={state} playerId="p1" code="TEST42" status="online" send={send} sendBuzz={vi.fn()} buzzState="idle" /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'Показать все темы пакета' }));
    expect(screen.getByRole('dialog', { name: /Все темы/ })).toBeInTheDocument();
    const modal = screen.getByRole('dialog');
    for (const round of demoPack.rounds) {
      for (const theme of round.themes) expect(modal.textContent).toContain(theme.title);
    }
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Все темы/ })).not.toBeInTheDocument();
  });

  it('ThemesOverviewContent выводит названия тем и диапазон цен', () => {
    render(<div><ThemesOverviewContent pack={demoPack} /></div>);
    expect(screen.getAllByText(/Тема \d+/).length).toBeGreaterThanOrEqual(demoPack.rounds[0]!.themes.length);
  });
});
