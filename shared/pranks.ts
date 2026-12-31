export const PRANK_COOLDOWN_MS = 300_000;
export const DEFAULT_PRANK_COST = 50;

export const PRANK_SOUNDS = [
  { id: 'vineBoom', label: 'Vine Boom', file: 'vine-boom.mp3', color: '#ee8b70' },
  { id: 'spongeSad', label: 'Грустный Спанч Боб', file: 'sponge-bob-sad.mp3', color: '#e4c967' },
  { id: 'fahhh', label: 'Fahhhh', file: 'fahhhh-loud.mp3', color: '#8fd3ff' },
  { id: 'sonic', label: 'Sonic: You Are Gay', file: 'sonic-you-are-gay.mp3', color: '#7aa2ff' },
  { id: 'laughing', label: 'Смех мема', file: 'laughing-meme.mp3', color: '#9be38f' },
] as const;

export type PrankSound = (typeof PRANK_SOUNDS)[number]['id'];

export function isPrankSound(value: unknown): value is PrankSound {
  return typeof value === 'string' && PRANK_SOUNDS.some((sound) => sound.id === value);
}

export function prankSoundFile(sound: PrankSound): string {
  return PRANK_SOUNDS.find((item) => item.id === sound)?.file ?? PRANK_SOUNDS[0].file;
}
