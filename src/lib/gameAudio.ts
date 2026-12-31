import { prankSoundFile, type PrankSound } from '../../shared/pranks';

export type { PrankSound } from '../../shared/pranks';

const audioCache = new Map<PrankSound, HTMLAudioElement>();
let audioContext: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  audioContext ??= new AudioContext();
  return audioContext;
}

export async function primeGameAudio(): Promise<void> {
  const audio = context();
  if (audio && audio.state !== 'running') {
    try { await audio.resume(); } catch { /* The next user gesture will retry. */ }
  }
}

function soundUrl(sound: PrankSound): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sounds/${prankSoundFile(sound)}`;
}

export async function playPrankSound(sound: PrankSound): Promise<boolean> {
  if (typeof Audio === 'undefined') return false;
  let player = audioCache.get(sound);
  if (!player) {
    player = new Audio(soundUrl(sound));
    player.preload = 'auto';
    audioCache.set(sound, player);
  }
  try {
    player.pause();
    player.currentTime = 0;
    player.volume = 1;
    await player.play();
    return true;
  } catch {
    return false;
  }
}
