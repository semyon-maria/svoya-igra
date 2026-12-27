import type { GamePack, MediaRef } from '../../shared/types';
import { describePackError, validatePack } from '../../shared/pack';
import type { RoomSession } from '../client/roomClient';
import { apiUrl } from './api';

function mediaItems(pack: GamePack): MediaRef[] {
  return pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
    .flatMap((question) => [question.questionMedia, question.answerMedia].filter((media): media is MediaRef => Boolean(media)));
}

async function readJson(response: Response): Promise<{ id?: string; src?: string; error?: string }> {
  try {
    return await response.json() as { id?: string; src?: string; error?: string };
  } catch {
    return {};
  }
}

export async function uploadPackToRoom(pack: GamePack, session: RoomSession): Promise<void> {
  // Проверяем пакет целиком до загрузки медиа, чтобы не оставлять лишние файлы на сервере.
  try {
    validatePack(pack);
  } catch (reason) {
    throw new Error(describePackError(pack, reason).message);
  }
  const prepared = structuredClone(pack);
  for (const media of mediaItems(prepared)) {
    if (!media.src.startsWith('blob:')) continue;
    const blob = await (await fetch(media.src)).blob();
    if (blob.size > 6 * 1024 * 1024) {
      throw new Error(`Медиафайл «${media.title ?? media.kind}» больше 6 МБ — сожмите его перед загрузкой`);
    }
    const response = await fetch(apiUrl(`/api/rooms/${session.code}/media`), {
      method: 'POST',
      headers: { 'content-type': media.mime, 'x-media-kind': media.kind, 'x-session-token': session.token },
      body: blob,
    });
    const result = await readJson(response);
    if (!response.ok || !result.id || !result.src) {
      throw new Error(result.error ?? `Не удалось загрузить ${media.title ?? 'медиа'} (код ${response.status})`);
    }
    media.id = result.id;
    media.src = apiUrl(result.src);
  }
  // При холодном старте Durable Object редко возвращает временный 502/503 — повторяем прозрачно для пользователя.
  const body = JSON.stringify({ pack: prepared });
  let response: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      response = await fetch(apiUrl(`/api/rooms/${session.code}/pack`), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-session-token': session.token },
        body,
      });
      if (![502, 503, 504].includes(response.status) || attempt === 2) break;
    } catch (reason) {
      if (attempt === 2) throw reason;
    }
    await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
  }
  if (!response) throw new Error('Не удалось обновить пакет комнаты — проверьте соединение');
  if (!response.ok) {
    const result = await readJson(response);
    throw new Error(result.error ?? `Не удалось обновить пакет комнаты (код ${response.status})`);
  }
}
