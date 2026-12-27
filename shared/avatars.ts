export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'fox', label: 'Лиса', bg: '#F7D6B8' },
  { id: 'panda', label: 'Панда', bg: '#DCEAD4' },
  { id: 'frog', label: 'Лягушка', bg: '#D2EEC5' },
  { id: 'penguin', label: 'Пингвин', bg: '#CBE4F5' },
  { id: 'cat', label: 'Котик', bg: '#F6E1B8' },
  { id: 'dog', label: 'Щенок', bg: '#EAD7C2' },
  { id: 'owl', label: 'Совушка', bg: '#DDD6F2' },
  { id: 'koala', label: 'Коала', bg: '#D8E4EA' },
  { id: 'lion', label: 'Лев', bg: '#F8DFB0' },
  { id: 'bunny', label: 'Зайчик', bg: '#F6D6E4' },
  { id: 'robot', label: 'Робот', bg: '#CFEBEE' },
  { id: 'astro', label: 'Космонавт', bg: '#D5D9F5' },
  { id: 'alien', label: 'Пришелец', bg: '#D4F2D8' },
  { id: 'dino', label: 'Динозавр', bg: '#D7EED1' },
  { id: 'ghost', label: 'Призрак', bg: '#E2E4F5' },
  { id: 'unicorn', label: 'Единорог', bg: '#F8DFF3' },
  { id: 'bear', label: 'Мишка', bg: '#EED8C4' },
  { id: 'chick', label: 'Цыплёнок', bg: '#F9EFC2' },
  { id: 'pig', label: 'Поросёнок', bg: '#F7D2DB' },
  { id: 'monkey', label: 'Обезьянка', bg: '#EAD4BD' },
  { id: 'tiger', label: 'Тигр', bg: '#F8DDB8' },
  { id: 'bee', label: 'Пчёлка', bg: '#F7EEBD' },
  { id: 'crab', label: 'Крабик', bg: '#F7D0C6' },
  { id: 'octopus', label: 'Осьминог', bg: '#DAD4F5' },
];

const PRESET_ID_SET = new Set(AVATAR_PRESETS.map((preset) => preset.id));

// Около 18 КБ бинарных данных (фото 128×128 в JPEG обычно весит 6–10 КБ).
export const MAX_AVATAR_DATA_URL_LENGTH = 24_000;
const AVATAR_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isPresetAvatar(value: string): boolean {
  return PRESET_ID_SET.has(value);
}

export function isValidAvatar(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  if (isPresetAvatar(value)) return true;
  return value.length <= MAX_AVATAR_DATA_URL_LENGTH && AVATAR_DATA_URL_PATTERN.test(value);
}

export const BOT_AVATAR_POOL = ['robot', 'alien', 'ghost', 'dino', 'owl', 'crab', 'bee', 'frog'] as const;

export function randomAvatarPreset(exclude?: string): string {
  const pool = exclude && AVATAR_PRESETS.length > 1 ? AVATAR_PRESETS.filter((preset) => preset.id !== exclude) : AVATAR_PRESETS;
  return pool[Math.floor(Math.random() * pool.length)]!.id;
}

export function getSavedAvatar(): string {
  try {
    const value = localStorage.getItem('svoya-igra:avatar') ?? '';
    return isValidAvatar(value) ? value : randomAvatarPreset();
  } catch {
    return randomAvatarPreset();
  }
}

export function saveAvatarPref(value: string): void {
  try {
    if (isValidAvatar(value)) localStorage.setItem('svoya-igra:avatar', value);
  } catch { /* Хранилище недоступно — аватар всё равно уйдёт на сервер. */ }
}
