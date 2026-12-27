import { useState } from 'react';
import { Image as ImageIcon, Sparkles } from '../icons';
import { AVATAR_PRESETS, isValidAvatar, randomAvatarPreset } from '../../shared/avatars';
import { fileToAvatarDataUrl } from '../lib/avatarImage';
import { AvatarView } from './AvatarView';

interface AvatarPickerProps {
  value: string;
  onChange: (avatar: string) => void;
  compact?: boolean;
}

export function AvatarPicker({ value, onChange, compact = false }: AvatarPickerProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const uploadFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      if (isValidAvatar(dataUrl)) onChange(dataUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось загрузить фото');
    } finally {
      setBusy(false);
    }
  };

  return <div className={`avatar-picker${compact ? ' is-compact' : ''}`}>
    <div className="avatar-picker-top">
      <div className="avatar-picker-preview"><AvatarView avatar={value} name="Аватар" size={64} /></div>
      <div className="avatar-picker-actions">
        <button type="button" className="avatar-tool-button" onClick={() => { setError(''); onChange(randomAvatarPreset(value)); }}><Sparkles /> Случайный</button>
        <label className="avatar-tool-button avatar-upload-label">
          <ImageIcon /> {busy ? 'Сжимаем фото…' : 'Своё фото'}
          <input type="file" aria-label="Загрузить своё фото для аватара" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; void uploadFile(file); }} />
        </label>
      </div>
    </div>
    {error && <p className="form-error avatar-picker-error" role="alert">{error}</p>}
    <div className="avatar-preset-grid" role="group" aria-label="Готовые аватарки">
      {AVATAR_PRESETS.map((preset) => <button
        key={preset.id}
        type="button"
        className={value === preset.id ? 'is-selected' : ''}
        aria-pressed={value === preset.id}
        aria-label={`Выбрать аватар: ${preset.label}`}
        title={preset.label}
        onClick={() => { setError(''); onChange(preset.id); }}
      ><AvatarView avatar={preset.id} name={preset.label} /></button>)}
    </div>
  </div>;
}
