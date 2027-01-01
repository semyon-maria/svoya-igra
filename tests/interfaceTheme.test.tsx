import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  it('использует авторскую снежинку в логотипе и ведёт на главную', () => {
    const { container } = render(<MemoryRouter><Brand /></MemoryRouter>);
    const link = screen.getByRole('link', { name: /Своя игра — на главную/ });
    expect(link).toHaveAttribute('href', '/');
    expect(container.querySelector('[data-brand-snowflake]')).toBeInTheDocument();
  });

  it('размещает зимнюю гирлянду позади интерфейса без наложения на текст и панель', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const shellRule = css.match(/^\.game-shell\s*\{([^}]+)\}/m);
    const garlandRule = css.match(/^\.winter-garland\s*\{([^}]+)\}/m);
    const decorRule = css.match(/^\.winter-decorations\s*\{([^}]+)\}/m);

    expect(shellRule?.[1]).toContain('display: flow-root');
    expect(garlandRule?.[1]).toContain('max-width: none');
    expect(decorRule?.[1]).toContain('pointer-events: none');
    expect(decorRule?.[1]).toContain('z-index: 1');
    expect(css).toContain("[data-theme='winter'] .topbar");
  });

  it('включает зимнее оформление и сохраняет выбор на устройстве', () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: /Зимняя тема/ });
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('winter');
    expect(window.localStorage.getItem('svoya-interface-theme')).toBe('winter');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('.winter-decorations')).toBeInTheDocument();
    expect(document.querySelector('.winter-garland')).toHaveAttribute('src', '/assets/christmas/pine-garland.webp?v=2');
    expect(document.querySelector('.winter-footer')).toHaveAttribute('src', '/assets/christmas/pine-footer.webp?v=2');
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
