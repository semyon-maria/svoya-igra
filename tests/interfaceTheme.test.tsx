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

  it('использует авторскую снежинку в логотипе', () => {
    const { container } = render(<MemoryRouter><Brand /></MemoryRouter>);
    expect(container.querySelector('[data-brand-snowflake]')).toBeInTheDocument();
  });

  it('не накладывает игровую панель на зимнюю гирлянду', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const shellRule = css.match(/^\.game-shell\s*\{([^}]+)\}/m);
    const panelRule = css.match(/\[data-theme='winter'\] \.game-shell > \.game-topbar\s*\{([^}]+)\}/);

    const garlandRule = css.match(/^\.winter-garland\s*\{([^}]+)\}/m);

    expect(shellRule?.[1]).toContain('display: flow-root');
    expect(garlandRule?.[1]).toContain('max-width: none');
    expect(panelRule).not.toBeNull();
    expect(panelRule?.[1]).toContain('margin-top: calc(max(180px, 15vw) + 16px)');
    expect(panelRule?.[1]).toContain('background: #24292b');
    expect(panelRule?.[1]).toContain('border-color: #54717c');
    expect(panelRule?.[1]).toContain('box-shadow: 0 12px 32px rgba(0, 0, 0, .36)');
    expect(panelRule?.[1]).toContain('backdrop-filter: none');
    expect(css).toContain("[data-theme='winter'] .game-shell > .game-topbar { margin-top: calc(144px + 16px); }");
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
