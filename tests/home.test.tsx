import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoPack } from '../shared/demoPack';
import { HomePage } from '../src/pages/HomePage';
import { loadLocalPack } from '../src/lib/localPack';

vi.mock('../src/lib/localPack', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/localPack')>();
  return { ...actual, loadLocalPack: vi.fn(), saveLocalPack: vi.fn().mockResolvedValue(true) };
});

describe('Главная страница', () => {
  beforeEach(() => vi.mocked(loadLocalPack).mockReset().mockResolvedValue(null));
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

  it('позволяет явно выбрать демо вместо сохранённого пакета', async () => {
    vi.mocked(loadLocalPack).mockResolvedValue({ ...demoPack, id: 'saved-pack', title: 'Мой пакет' });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 'TEST42', roomId: 'room', token: 'token-token-token-token', playerId: 'host', state: {} }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><HomePage /></MemoryRouter>);

    expect(await screen.findByRole('radio', { name: 'Мой пакет' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: demoPack.title }));
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Ведущий');
    await userEvent.click(screen.getByRole('button', { name: 'Создать комнату' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.pack.id).toBe(demoPack.id);
  });

  it('загружает выбранный файл пакета до создания комнаты', async () => {
    render(<MemoryRouter><HomePage /></MemoryRouter>);
    const firstTheme = demoPack.rounds[0]!.themes[0]!;
    const customPack = { ...demoPack, id: 'uploaded-pack', title: 'Загруженный пакет', rounds: [{ ...demoPack.rounds[0]!, themes: [{ ...firstTheme, questions: firstTheme.questions.slice(0, 1) }] }] };
    const file = new File([JSON.stringify(customPack)], 'custom.json', { type: 'application/json' });

    await userEvent.upload(screen.getByLabelText('Загрузить пакет .siq или .json'), file);

    expect(await screen.findByRole('radio', { name: 'Загруженный пакет' })).toBeChecked();
    expect(screen.getByText('1 раунд · 1 вопрос')).toBeInTheDocument();
  });
});
