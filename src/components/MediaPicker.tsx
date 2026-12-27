import { useState } from 'react';
import { FileAudio, FileImage, FileVideo, Trash2, Upload } from '../icons';
import type { MediaRef } from '../../shared/types';
import { createMediaFromFile } from '../lib/mediaFile';

interface MediaPickerProps {
  label: string;
  value?: MediaRef;
  onChange: (media: MediaRef | undefined) => void;
}

export function MediaPicker({ label, value, onChange }: MediaPickerProps) {
  const [error, setError] = useState('');
  const select = (file?: File) => {
    setError('');
    if (!file) return;
    const result = createMediaFromFile(file);
    if (!result.media) {
      setError(result.error ?? 'Не удалось добавить файл.');
      return;
    }
    onChange(result.media);
  };
  return (
    <div className="media-picker">
      <span className="field-label">{label}</span>
      {value ? <div className="media-preview">
        {value.kind === 'image' && <img src={value.src} alt={label} />}
        {value.kind === 'audio' && <><FileAudio /><audio src={value.src} controls aria-label={label} /></>}
        {value.kind === 'video' && <video src={value.src} controls aria-label={label} />}
        <div className="media-file-row"><span>{value.title || value.kind}</span><button type="button" onClick={() => { setError(''); onChange(undefined); }} aria-label={`Удалить: ${label}`}><Trash2 /></button></div>
      </div> : <label className="media-drop">
        {label.includes('ответ') ? <FileAudio /> : <FileImage />}
        <span><Upload /> Выбрать файл</span>
        <small>Изображение, аудио или видео · до 6 МБ</small>
        <input type="file" aria-label={label} accept="image/*,audio/*,video/*" onChange={(event) => select(event.target.files?.[0])} />
      </label>}
      {value?.kind === 'video' && <FileVideo className="sr-only" />}
      {error && <p className="form-error media-error" role="alert">{error}</p>}
    </div>
  );
}
