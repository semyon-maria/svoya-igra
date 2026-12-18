import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { LobbyPage } from '../src/pages/LobbyPage';
import { makeLobby } from './fixtures/lobby';

function props(overrides = {}) {
  return { onFeatures: vi.fn(), onSettings: vi.fn(), onStart: vi.fn(), onAddBot: vi.fn(), onRemoveBot: vi.fn(), ...overrides };
}

describe('Лобби', () => {
  it('показывает пять независимых выключенных механик', () => {
    render(<MemoryRouter><LobbyPage state={makeLobby()} playerId="host" code="TEST42" {...props()} /></MemoryRouter>);
    const toggles = within(document.querySelector('.feature-list')!).getAllByRole('switch');
    expect(toggles).toHaveLength(5);
    toggles.forEach((toggle) => expect(toggle).toHaveAttribute('aria-checked', 'false'));
  });

  it('меняет только выбранную механику и скрывает настройки от гостя', async () => {
    const user = userEvent.setup();
    const onFeatures = vi.fn();
    const { rerender } = render(<MemoryRouter><LobbyPage state={makeLobby()} playerId="host" code="TEST42" {...props({ onFeatures })} /></MemoryRouter>);
    await user.click(screen.getByRole('switch', { name: /Серия/ }));
    expect(onFeatures).toHaveBeenCalledWith(expect.objectContaining({ streak: true, duel: false, blitz: false, missions: false, jackpot: false }));
    rerender(<MemoryRouter><LobbyPage state={makeLobby()} playerId="friend" code="TEST42" {...props({ onFeatures })} /></MemoryRouter>);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByText(/Настройки задаёт ведущий/)).toBeInTheDocument();
  });

  it('меняет классические настройки комнаты', async () => {
    const onSettings = vi.fn();
    render(<MemoryRouter><LobbyPage state={makeLobby()} playerId="host" code="TEST42" {...props({ onSettings })} /></MemoryRouter>);
    await userEvent.selectOptions(screen.getByLabelText('Время на сигнал'), '15');
    expect(onSettings).toHaveBeenCalledWith(expect.objectContaining({ buzzSeconds: 15 }));
  });

  it('включает устную игру с письменными ответами только в блице', async () => {
    const onSettings = vi.fn();
    render(<MemoryRouter><LobbyPage state={makeLobby()} playerId="host" code="TEST42" {...props({ onSettings })} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('switch', { name: 'Устная игра' }));
    expect(onSettings).toHaveBeenCalledWith(expect.objectContaining({ oralGame: false }));
  });

  it('позволяет ведущему добавить и удалить бота, а гостю скрывает управление', async () => {
    const user = userEvent.setup();
    const onAddBot = vi.fn();
    const onRemoveBot = vi.fn();
    const state = makeLobby();
    state.players[0] = { ...state.players[0]!, isBot: true, botSkill: 0.7 };
    const { rerender } = render(<MemoryRouter><LobbyPage state={state} playerId="host" code="TEST42" {...props({ onAddBot, onRemoveBot })} /></MemoryRouter>);
    expect(screen.getByText('Бот', { exact: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Добавить бота' }));
    expect(onAddBot).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Удалить бота: Алекс' }));
    expect(onRemoveBot).toHaveBeenCalledWith('friend');

    rerender(<MemoryRouter><LobbyPage state={state} playerId="friend" code="TEST42" {...props({ onAddBot, onRemoveBot })} /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Добавить бота' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Удалить бота/ })).not.toBeInTheDocument();
  });
});
