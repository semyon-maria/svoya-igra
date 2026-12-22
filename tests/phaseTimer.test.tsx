// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhaseTimer } from '../src/components/PhaseTimer';

describe('PhaseTimer', () => {
  afterEach(() => vi.useRealTimers());

  it('показывает остаток по серверным часам и обновляется после смены фазы', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { rerender } = render(<PhaseTimer endsAt={8_500} duration={1_500} clockOffset={-3_000} label="Чтение" />);
    expect(screen.getByRole('timer')).toHaveTextContent('1.5');

    act(() => vi.advanceTimersByTime(250));
    expect(screen.getByRole('timer')).toHaveTextContent('1.3');

    rerender(<PhaseTimer endsAt={12_250} duration={5_000} clockOffset={-3_000} label="Сигнал" />);
    expect(screen.getByRole('timer')).toHaveTextContent('5.0');
  });
});
