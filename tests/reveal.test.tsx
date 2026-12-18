import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reveal } from '../src/components/Reveal';
import { TaglineReveal } from '../src/components/TaglineReveal';

let intersectionCallback: IntersectionObserverCallback;
const disconnect = vi.fn();

beforeEach(() => {
  intersectionCallback = () => {};
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { intersectionCallback = callback; }
    observe() {}
    disconnect() { disconnect(); }
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('Появление контента', () => {
  it('показывает секцию один раз при входе в viewport', () => {
    const { container } = render(<Reveal><span>Содержимое</span></Reveal>);
    const section = container.querySelector('.reveal')!;
    expect(section).not.toHaveClass('is-visible');
    act(() => intersectionCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(section).toHaveClass('is-visible');
    expect(disconnect).toHaveBeenCalled();
  });

  it('раскрывает ключевую фразу по словам', () => {
    const { container } = render(<TaglineReveal lines={['Один открывает вопрос', 'Остальные отвечают первыми']} />);
    const words = container.querySelectorAll('.tagline-word');
    expect(words).toHaveLength(6);
    expect(screen.getByText('Один')).toBeInTheDocument();
    act(() => intersectionCallback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(container.querySelector('.tagline-reveal')).toHaveClass('is-visible');
  });
});
