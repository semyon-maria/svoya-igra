import type { GamePack, MediaRef } from '../../shared/types';
import type { RoomSession } from '../client/roomClient';
import { apiUrl } from './api';

function mediaItems(pack: GamePack): MediaRef[] {
  return pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
    .flatMap((question) => [question.questionMedia, question.answerMedia].filter((media): media is MediaRef => Boolean(media)));
}

export async function uploadPackToRoom(pack: GamePack, session: RoomSession): Promise<void> {
  const prepared = structuredClone(pack);
  for (const media of mediaItems(prepared)) {
    if (!media.src.startsWith('blob:')) continue;
    const blob = await (await fetch(media.src)).blob();
    const response = await fetch(apiUrl(`/api/rooms/${session.code}/media`), {
      method: 'POST',
      headers: { 'content-type': media.mime, 'x-media-kind': media.kind, 'x-session-token': session.token },
      body: blob,
    });
    const result = await response.json() as { id?: string; src?: string; error?: string };
    if (!response.ok || !result.id || !result.src) throw new Error(result.error ?? `Не удалось загрузить ${media.title ?? 'медиа'}`);
    media.id = result.id;
    media.src = apiUrl(result.src);
  }
  const response = await fetch(apiUrl(`/api/rooms/${session.code}/pack`), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-session-token': session.token },
    body: JSON.stringify({ pack: prepared }),
  });
  if (!response.ok) {
    const result = await response.json() as { error?: string };
    throw new Error(result.error ?? 'Не удалось обновить пакет комнаты');
  }
}
