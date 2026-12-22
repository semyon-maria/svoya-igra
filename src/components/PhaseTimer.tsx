import { useEffect, useState } from 'react';
import { Radio, TimerReset } from '../icons';

export function PhaseTimer({ endsAt, duration, clockOffset = 0, label, signal = false }: { endsAt: number; duration: number; clockOffset?: number; label: string; signal?: boolean }) {
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  useEffect(() => {
    const update = () => setNow(Date.now() + clockOffset);
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [clockOffset, endsAt, duration]);
  const remaining = Math.max(0, endsAt - now);
  return <div className={`phase-timer ${signal ? 'is-signal' : ''}`} role="timer" aria-label={`${label}: ${Math.ceil(remaining / 1000)} секунд`}>
    {signal ? <Radio /> : <TimerReset />}
    <span>{label}</span>
    <strong>{(remaining / 1000).toFixed(1)}</strong>
    <i><b style={{ transform: `scaleX(${Math.max(0, Math.min(1, remaining / duration))})` }} /></i>
  </div>;
}
