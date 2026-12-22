import type { GamePack, MediaRef } from '../../shared/types';

const databaseName = 'svoya-igra-editor';
const storeName = 'packs';

interface StoredPack {
  key: string;
  pack: GamePack;
  media: Record<string, { blob: Blob; kind: MediaRef['kind']; mime: string; title?: string }>;
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return resolve(null);
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function allMedia(pack: GamePack): MediaRef[] {
  return pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
    .flatMap((question) => [question.questionMedia, question.answerMedia].filter((media): media is MediaRef => Boolean(media)));
}

async function savePackByKey(key: string, pack: GamePack): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  try {
    const media: StoredPack['media'] = {};
    for (const item of allMedia(pack)) {
      if (!item.src.startsWith('blob:')) continue;
      const response = await fetch(item.src);
      media[item.id] = { blob: await response.blob(), kind: item.kind, mime: item.mime, ...(item.title ? { title: item.title } : {}) };
    }
    const storedPack = structuredClone(pack);
    for (const item of allMedia(storedPack)) if (item.src.startsWith('blob:')) item.src = `indexeddb:${item.id}`;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      transaction.objectStore(storeName).put({ key, pack: storedPack, media } satisfies StoredPack);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } finally {
    db.close();
  }
}

async function loadPackByKey(key: string): Promise<GamePack | null> {
  const db = await openDatabase();
  if (!db) return null;
  try {
    const record = await new Promise<StoredPack | undefined>((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result as StoredPack | undefined);
      request.onerror = () => reject(request.error);
    });
    if (!record) return null;
    const pack = structuredClone(record.pack);
    for (const item of allMedia(pack)) {
      const saved = record.media?.[item.id];
      if (saved) item.src = URL.createObjectURL(saved.blob);
    }
    return pack;
  } finally {
    db.close();
  }
}

// Библиотека на главной странице — отдельно от автосохраняемого черновика редактора.
export async function saveLocalPack(pack: GamePack): Promise<boolean> {
  return savePackByKey('current', pack);
}

export async function loadLocalPack(): Promise<GamePack | null> {
  return loadPackByKey('current');
}

export async function saveEditorDraft(pack: GamePack): Promise<boolean> {
  return savePackByKey('editor-draft', pack);
}

export async function loadEditorDraft(): Promise<GamePack | null> {
  return (await loadPackByKey('editor-draft')) ?? loadPackByKey('current');
}

export async function exportLocalPack(pack: GamePack): Promise<void> {
  const exported = structuredClone(pack);
  for (const item of allMedia(exported)) {
    if (item.src.startsWith('blob:')) {
      const blob = await (await fetch(item.src)).blob();
      item.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }
  }
  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${pack.title.replace(/[^a-zа-я0-9]+/gi, '-').toLowerCase() || 'svoya-igra'}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
