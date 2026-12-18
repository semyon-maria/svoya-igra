import { useEffect, useState } from 'react';
import { Radio, TimerReset } from '../icons';

export function PhaseTimer({ endsAt, duration, label, signal = false }: { endsAt: number; duration: number; label: string; signal?: boolean }) {
  const [now, setNow] = useState(endsAt - duration);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, endsAt - now);
  return <div className={`phase-timer ${signal ? 'is-signal' : ''}`} role="timer" aria-label={`${label}: ${Math.ceil(remaining / 1000)} секунд`}>
    {signal ? <Radio /> : <TimerReset />}
    <span>{label}</span>
    <strong>{(remaining / 1000).toFixed(1)}</strong>
    <i><b style={{ transform: `scaleX(${Math.max(0, Math.min(1, remaining / duration))})` }} /></i>
  </div>;
}
