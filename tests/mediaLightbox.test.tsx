// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MediaContent } from '../src/components/MediaContent';
import type { MediaRef } from '../shared/types';

const media: MediaRef = { id: 'm1', kind: 'image', src: 'https://example.com/photo.jpg', mime: 'image/jpeg', title: 'Кот на телеке' };

describe('Медиа вопроса и полноэкранный режим', () => {
  it('открывает изображение по кнопке и закрывает по Escape', () => {
    render(<MediaContent media={media} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Развернуть изображение «Кот на телеке» на весь экран' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('открывает лайтбокс по клику на картинку и закрывает по кнопке «Свернуть»', () => {
    render(<MediaContent media={media} />);
    fireEvent.click(screen.getByRole('img', { name: 'Медиа вопроса' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть изображение' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
