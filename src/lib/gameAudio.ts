export type PrankSound = 'fart' | 'duck';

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

function envelope(audio: AudioContext, start: number, duration: number, volume: number): GainNode {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.018);
  gain.gain.setValueAtTime(volume, start + Math.max(0.02, duration - 0.045));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  gain.connect(audio.destination);
  return gain;
}

function playDuck(audio: AudioContext): void {
  const start = audio.currentTime + 0.025;
  [0, 0.23, 0.43].forEach((offset, index) => {
    const duration = index === 2 ? 0.24 : 0.17;
    const gain = envelope(audio, start + offset, duration, 0.17);
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 980;
    filter.Q.value = 1.6;
    filter.connect(gain);
    const oscillator = audio.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(410 - index * 35, start + offset);
    oscillator.frequency.exponentialRampToValueAtTime(245 - index * 20, start + offset + duration);
    oscillator.connect(filter);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + duration);
  });
}

function playFart(audio: AudioContext): void {
  const start = audio.currentTime + 0.025;
  const duration = 0.85;
  const gain = envelope(audio, start, duration, 0.22);
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(380, start);
  filter.frequency.exponentialRampToValueAtTime(130, start + duration);
  filter.connect(gain);

  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  const noise = audio.createBufferSource();
  noise.buffer = buffer;
  noise.connect(filter);
  noise.start(start);
  noise.stop(start + duration);

  const oscillator = audio.createOscillator();
  oscillator.type = 'square';
  oscillator.frequency.setValueAtTime(82, start);
  oscillator.frequency.exponentialRampToValueAtTime(43, start + duration);
  const oscillatorGain = audio.createGain();
  oscillatorGain.gain.value = 0.32;
  oscillator.connect(oscillatorGain);
  oscillatorGain.connect(filter);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export async function playPrankSound(sound: PrankSound): Promise<boolean> {
  const audio = context();
  if (!audio) return false;
  if (audio.state !== 'running') {
    try { await audio.resume(); } catch { return false; }
  }
  if (audio.state !== 'running') return false;
  if (sound === 'duck') playDuck(audio); else playFart(audio);
  return true;
}
