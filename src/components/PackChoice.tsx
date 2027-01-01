import { useId } from 'react';
import { Check, FileUp } from '../icons';
import { demoPack } from '../../shared/demoPack';
import type { GamePack } from '../../shared/types';

interface PackChoiceProps {
  selectedId: string;
  customPack: GamePack | null;
  loading?: boolean;
  importing?: boolean;
  disabled?: boolean;
  error?: string;
  onSelect: (pack: GamePack) => void;
  onImport: (file?: File) => void;
}

function plural(value: number, one: string, few: string, many: string): string {
  const mod100 = value % 100;
  const mod10 = value % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function packStats(pack: GamePack): string {
  const rounds = pack.rounds.length;
  const questions = pack.rounds.reduce((sum, round) => sum + round.themes.reduce((count, theme) => count + theme.questions.length, 0), 0);
  return `${rounds} ${plural(rounds, 'раунд', 'раунда', 'раундов')} · ${questions} ${plural(questions, 'вопрос', 'вопроса', 'вопросов')}`;
}

export function PackChoice({ selectedId, customPack, loading = false, importing = false, disabled = false, error = '', onSelect, onImport }: PackChoiceProps) {
  const groupName = useId();
  const packs = customPack ? [demoPack, customPack] : [demoPack];

  return <div className="pack-picker">
    <div className="pack-picker-heading"><span>ПАКЕТ ВОПРОСОВ</span><small>{loading ? 'Ищем сохранённый пакет…' : 'Выберите, что будете играть'}</small></div>
    <div className={`pack-choice-grid ${packs.length === 1 ? 'is-single' : ''}`} role="radiogroup" aria-label="Пакет вопросов">
      {packs.map((pack) => <label className={`pack-choice-option ${selectedId === pack.id ? 'is-selected' : ''}`} key={pack.id}>
        <input
          type="radio"
          name={groupName}
          value={pack.id}
          aria-label={pack.title}
          checked={selectedId === pack.id}
          disabled={disabled || importing}
          onChange={() => onSelect(pack)}
        />
        <span className="pack-choice-copy"><b>{pack.title}</b><small>{packStats(pack)}</small><span>{pack.id === demoPack.id ? 'Готовый демо-пакет' : 'Ваши вопросы'}</span></span>
        <span className="pack-choice-check" aria-hidden="true"><Check /></span>
      </label>)}
    </div>
    <label className={`pack-import-button ${importing ? 'is-busy' : ''}`}>
      <FileUp />
      <span>{importing ? 'Читаем пакет…' : 'Загрузить свой .siq или .json'}</span>
      <input
        type="file"
        aria-label="Загрузить пакет .siq или .json"
        accept=".siq,.json,application/json,application/x-siq"
        disabled={disabled || importing}
        onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; onImport(file); }}
      />
    </label>
    {error && <p className="pack-import-error" role="alert">{error}</p>}
  </div>;
}
