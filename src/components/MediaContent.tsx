import { FileAudio, FileImage, FileVideo } from '../icons';
import type { MediaRef } from '../../shared/types';
import { mediaUrl } from '../lib/api';

export function MediaContent({ media, answer = false }: { media: MediaRef; answer?: boolean }) {
  const label = answer ? 'Медиа правильного ответа' : 'Медиа вопроса';
  const source = mediaUrl(media.src);
  return (
    <figure className={`game-media media-${media.kind}`}>
      <figcaption>{media.kind === 'image' ? <FileImage /> : media.kind === 'audio' ? <FileAudio /> : <FileVideo />}{media.title || label}</figcaption>
      {media.kind === 'image' && <img src={source} alt={media.title || label} aria-label={label} />}
      {media.kind === 'audio' && <audio src={source} controls preload="metadata" aria-label={label}>Ваш браузер не поддерживает аудио.</audio>}
      {media.kind === 'video' && <video src={source} controls playsInline preload="metadata" aria-label={label}>Ваш браузер не поддерживает видео.</video>}
    </figure>
  );
}
