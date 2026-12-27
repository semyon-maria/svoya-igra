import type { MediaKind, MediaRef } from '../../shared/types';

const MAX_MEDIA_BYTES = 6 * 1024 * 1024;

export function createMediaFromFile(file: File): { media?: MediaRef; error?: string } {
  const kind: MediaKind | null = file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'audio' : file.type.startsWith('video/') ? 'video' : null;
  if (!kind) return { error: 'Поддерживаются только изображения, аудио и видео файлы.' };
  if (file.size > MAX_MEDIA_BYTES) return { error: `Файл «${file.name || 'без названия'}» больше 6 МБ — сожмите его перед загрузкой.` };
  return { media: { id: crypto.randomUUID(), kind, src: URL.createObjectURL(file), mime: file.type, title: file.name || 'Вставленное изображение' } };
}
