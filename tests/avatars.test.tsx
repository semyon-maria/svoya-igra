// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { applyCommand, createGame } from '../shared/game';
import { AVATAR_PRESETS, isValidAvatar, MAX_AVATAR_DATA_URL_LENGTH, randomAvatarPreset } from '../shared/avatars';
import { defaultFeatures } from '../shared/types';
import { demoPack } from '../shared/demoPack';
import { AvatarPicker } from '../src/components/AvatarPicker';
import { AvatarView } from '../src/components/AvatarView';

describe('Аватарки игроков', () => {
  it('принимает готовые пресеты и небольшие data:image, но отклоняет посторонние строки и слишком большие картинки', () => {
    expect(AVATAR_PRESETS.length).toBe(24);
    for (const preset of AVATAR_PRESETS) expect(isValidAvatar(preset.id)).toBe(true);

    const smallJpeg = `data:image/jpeg;base64,${'A'.repeat(8000)}`;
    expect(isValidAvatar(smallJpeg)).toBe(true);
    expect(isValidAvatar(`data:image/webp;base64,${'B'.repeat(500)}`)).toBe(true);

    expect(isValidAvatar(`data:image/png;base64,${'A'.repeat(MAX_AVATAR_DATA_URL_LENGTH)}`)).toBe(false);
    expect(isValidAvatar('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isValidAvatar('https://example.com/avatar.png')).toBe(false);
    expect(isValidAvatar('javascript:alert(1)')).toBe(false);
    expect(isValidAvatar('unknown-preset')).toBe(false);
    expect(isValidAvatar(undefined)).toBe(false);
  });

  it('setAvatar меняет аватар только у игрока-команды и игнорирует ботов и невалидные строки', () => {
    const state = createGame(demoPack, ['p1', 'p2'], defaultFeatures, 1, 'host');
    state.players[0]!.avatar = 'fox';
    state.players[1]!.avatar = 'panda';
    const botsBefore = applyCommand(state, { type: 'setAvatar', actorId: 'p1', avatar: 'fox', actionId: 'same' });
    expect(botsBefore).toBe(state);

    const changed = applyCommand(state, { type: 'setAvatar', actorId: 'p1', avatar: 'robot', actionId: 'change-1' });
    expect(changed.players[0]!.avatar).toBe('robot');
    expect(changed.players[1]!.avatar).toBe('panda');

    // Команда с фальшивым avatar пытается записать не-фото/слишком длинную строку — не применяется.
    expect(applyCommand(changed, { type: 'setAvatar', actorId: 'p1', avatar: 'evil-url', actionId: 'bad-1' })).toBe(changed);
  });

  it('randomAvatarPreset возвращает только известные пресеты и умеет не повторять текущий', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(isValidAvatar(randomAvatarPreset('fox'))).toBe(true);
      expect(randomAvatarPreset('fox')).not.toBe('fox');
    }
  });

  it('AvatarPicker выбирает готовый персонаж и случайный аватар', () => {
    const onChange = vi.fn();
    render(<AvatarPicker value="fox" onChange={onChange} />);
    expect(screen.getAllByRole('button', { name: /Выбрать аватар:/ })).toHaveLength(24);
    expect(screen.getByRole('button', { name: 'Выбрать аватар: Лиса' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать аватар: Робот' }));
    expect(onChange).toHaveBeenCalledWith('robot');

    onChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Случайный/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(isValidAvatar(onChange.mock.calls[0]![0])).toBe(true);
  });

  it('AvatarView рисует svg для пресета, img для фото и букву как запасной вариант', () => {
    const { container, rerender } = render(<AvatarView avatar="fox" name="Аня" />);
    expect(container.querySelector('svg.avatar-view-svg')).not.toBeNull();

    rerender(<AvatarView avatar="data:image/jpeg;base64,AAAA" name="Аня" />);
    expect(container.querySelector('img.avatar-view-img')).toHaveAttribute('src', 'data:image/jpeg;base64,AAAA');

    rerender(<AvatarView name="Боря" />);
    expect(container.querySelector('.avatar-view-fallback')).toHaveTextContent('Б');
  });
});
