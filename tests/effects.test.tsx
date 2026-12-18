import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AmbientEffects } from '../src/components/AmbientEffects';

describe('Световые эффекты', () => {
  it('декоративны для скринридера и отвечают на указатель без React-рендера', () => {
    const { container } = render(<AmbientEffects />);
    expect(container.querySelector('.ambient-effects')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.ambient-orb')).toHaveLength(2);
    fireEvent.pointerMove(window, { clientX: 320, clientY: 240 });
    return new Promise<void>((resolve) => requestAnimationFrame(() => {
      expect(document.documentElement.style.getPropertyValue('--pointer-x')).toBe('320px');
      expect(document.documentElement.style.getPropertyValue('--pointer-y')).toBe('240px');
      resolve();
    }));
  });
});
