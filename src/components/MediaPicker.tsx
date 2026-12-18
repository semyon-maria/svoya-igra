import { FileAudio, FileImage, FileVideo, Trash2, Upload } from '../icons';
import type { MediaKind, MediaRef } from '../../shared/types';

interface MediaPickerProps {
  label: string;
  value?: MediaRef;
  onChange: (media: MediaRef | undefined) => void;
}

export function MediaPicker({ label, value, onChange }: MediaPickerProps) {
  const select = (file?: File) => {
    if (!file) return;
    const kind: MediaKind | null = file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : file.type.startsWith('video/') ? 'video' : null;
    if (!kind || file.size > 25 * 1024 * 1024) return;
    onChange({ id: crypto.randomUUID(), kind, src: URL.createObjectURL(file), mime: file.type, title: file.name });
  };
  return (
    <div className="media-picker">
      <span className="field-label">{label}</span>
      {value ? <div className="media-preview">
        {value.kind === 'image' && <img src={value.src} alt={label} />}
        {value.kind === 'audio' && <><FileAudio /><audio src={value.src} controls aria-label={label} /></>}
        {value.kind === 'video' && <video src={value.src} controls aria-label={label} />}
        <div className="media-file-row"><span>{value.title || value.kind}</span><button type="button" onClick={() => onChange(undefined)} aria-label={`Удалить: ${label}`}><Trash2 /></button></div>
      </div> : <label className="media-drop">
        {label.includes('ответ') ? <FileAudio /> : <FileImage />}
        <span><Upload /> Выбрать файл</span>
        <small>Изображение, аудио или видео · до 25 МБ</small>
        <input type="file" aria-label={label} accept="image/*,audio/*,video/*" onChange={(event) => select(event.target.files?.[0])} />
      </label>}
      {value?.kind === 'video' && <FileVideo className="sr-only" />}
    </div>
  );
}
