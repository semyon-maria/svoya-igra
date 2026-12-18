import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomePage } from '../src/pages/HomePage';

describe('Главная страница', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('ведёт к созданию комнаты и отвечает на вопросы перед игрой', () => {
    const { container } = render(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /Сыграйте в свою викторину/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Создать комнату' })).toBeEnabled();
    expect(container.querySelectorAll('.faq-list details')).toHaveLength(6);
    expect(screen.getByRole('link', { name: 'Создать комнату' })).toHaveAttribute('href', '#create-game');
  });

  it('запускает короткую пробную игру с тремя ботами и всеми механиками', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 'TEST42', roomId: 'room', token: 'token-token-token-token', playerId: 'host', state: {} }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><HomePage /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: /Пробная игра с ботами/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.name).toBe('Ведущий');
    expect(body.bots).toBe(3);
    expect(body.pack.id).toBe('quick-trial-with-bots');
    expect(body.features).toEqual({ streak: true, duel: true, blitz: true, missions: true, jackpot: true });
    expect(body.settings).toEqual(expect.objectContaining({ readingSpeed: 60, buzzSeconds: 5 }));
  });
});
