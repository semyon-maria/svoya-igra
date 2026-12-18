import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { Brand } from '../src/components/Brand';

describe('Фирменный знак и оформление интерфейса', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('использует авторскую снежинку в логотипе', () => {
    const { container } = render(<MemoryRouter><Brand /></MemoryRouter>);
    expect(container.querySelector('[data-brand-snowflake]')).toBeInTheDocument();
  });

  it('включает зимнее оформление и сохраняет выбор на устройстве', () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: /Зимняя тема/ });
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('winter');
    expect(window.localStorage.getItem('svoya-interface-theme')).toBe('winter');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.winter-decorations')).toBeInTheDocument();
    expect(document.querySelector('.winter-garland')).toHaveAttribute('src', '/assets/christmas/pine-garland.webp');
    expect(document.querySelector('.winter-footer')).toHaveAttribute('src', '/assets/christmas/pine-footer.webp');
    expect(document.querySelectorAll('.winter-snowflake')).toHaveLength(14);
    expect(document.querySelector('.winter-snowflake img')).toHaveAttribute('src', '/assets/christmas/snow-crystal-fine.svg');
    expect(document.querySelector('.winter-ornament')).not.toBeInTheDocument();
    expect(document.querySelector('.winter-holly')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('classic');
    expect(window.localStorage.getItem('svoya-interface-theme')).toBe('classic');
    expect(document.querySelector('.winter-decorations')).not.toBeInTheDocument();
  });
});
