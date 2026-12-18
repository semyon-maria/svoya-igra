import { useState, type KeyboardEvent } from 'react';

interface ScoreValueProps {
  name: string;
  score: number;
  onChange: (delta: number) => void;
}

export function ScoreValue({ name, score, onChange }: ScoreValueProps) {
  const [value, setValue] = useState(String(score));
  const [previousScore, setPreviousScore] = useState(score);
  if (score !== previousScore) {
    setPreviousScore(score);
    setValue(String(score));
  }

  const commit = () => {
    const next = Number(value);
    if (!Number.isInteger(next)) return setValue(String(score));
    if (next !== score) onChange(next - score);
    setValue(String(next));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); commit(); }
    if (event.key === 'Escape') { setValue(String(score)); event.currentTarget.blur(); }
  };

  return <input
    className={`score-value ${score < 0 ? 'negative' : ''}`}
    aria-label={`Счёт: ${name}`}
    inputMode="numeric"
    value={value}
    onChange={(event) => { if (/^-?\d*$/.test(event.target.value)) setValue(event.target.value); }}
    onBlur={commit}
    onKeyDown={onKeyDown}
  />;
}
