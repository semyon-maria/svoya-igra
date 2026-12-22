import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../shared/game';
import { Bird, SpeakerHigh, SpeakerSimpleSlash, Wind } from '../icons';
import { playPrankSound, primeGameAudio, type PrankSound } from '../lib/gameAudio';

interface SoundPrankPanelProps {
  state: GameState;
  onPlay: (sound: PrankSound) => void;
  clockOffset?: number;
}

function storedMutePreference(): boolean {
  try { return localStorage.getItem('svoya-igra-muted') === 'true'; } catch { return false; }
}

export function SoundPrankPanel({ state, onPlay, clockOffset = 0 }: SoundPrankPanelProps) {
  const [muted, setMuted] = useState(storedMutePreference);
  const [pendingPrank, setPendingPrank] = useState(false);
  const [, setTick] = useState(0);
  const lastPrank = state.lastSoundPrank;
  const prankId = lastPrank?.id;
  const prankSound = lastPrank?.sound;
  const prankCreatedAt = lastPrank?.createdAt ?? 0;

  const clockOffsetRef = useRef(clockOffset);
  const mutedRef = useRef(muted);
  useEffect(() => {
    clockOffsetRef.current = clockOffset;
  }, [clockOffset]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  const lastHandledPrankId = useRef<string | null>(null);
  const playingRef = useRef(false);
  const pendingSound = useRef<{ sound: PrankSound; expiresAt: number } | null>(null);
  const pendingPrankTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cooldown = prankCreatedAt ? Math.max(0, 8000 - (Date.now() + clockOffset - prankCreatedAt)) : 0;
  const coolingDown = cooldown > 0;

  useEffect(() => {
    try { localStorage.setItem('svoya-igra-muted', String(muted)); } catch { /* Storage may be unavailable. */ }
  }, [muted]);

  useEffect(() => {
    if (!coolingDown) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 200);
    return () => window.clearInterval(timer);
  }, [coolingDown, prankId]);

  const tryPlayPending = async () => {
    const pending = pendingSound.current;
    if (!pending || playingRef.current) return;
    if (pending.expiresAt <= Date.now() || mutedRef.current) {
      if (pending.expiresAt <= Date.now()) pendingSound.current = null;
      return;
    }
    playingRef.current = true;
    try {
      const played = await playPrankSound(pending.sound);
      if (played && pendingSound.current === pending) pendingSound.current = null;
    } finally {
      playingRef.current = false;
    }
  };
  const tryPlayRef = useRef(tryPlayPending);
  useEffect(() => {
    tryPlayRef.current = tryPlayPending;
  });

  // Слушатели разблокировки аудио вешаются один раз — размьюз и повторные рендеры не переигрывают звук.
  useEffect(() => {
    const unlock = () => {
      void primeGameAudio();
      void tryPlayRef.current();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!prankId || !prankSound || lastHandledPrankId.current === prankId) return;
    lastHandledPrankId.current = prankId;
    if (mutedRef.current || Date.now() + clockOffsetRef.current - prankCreatedAt > 10_000) return;
    pendingSound.current = { sound: prankSound, expiresAt: Date.now() + 15_000 };
    void tryPlayRef.current();
  }, [prankId, prankSound, prankCreatedAt]);

  useEffect(() => () => {
    if (pendingPrankTimer.current) clearTimeout(pendingPrankTimer.current);
  }, []);

  const initiator = state.players.find((player) => player.id === lastPrank?.initiatedBy)?.name;
  const activate = (sound: PrankSound) => {
    if (coolingDown || pendingPrank) return;
    void primeGameAudio();
    setPendingPrank(true);
    if (pendingPrankTimer.current) clearTimeout(pendingPrankTimer.current);
    pendingPrankTimer.current = setTimeout(() => { setPendingPrank(false); pendingPrankTimer.current = null; }, 1500);
    onPlay(sound);
  };

  return <section className="prank-dock" aria-label="Звуковые розыгрыши">
    <div className="prank-copy"><span>ЗАЛ СМЕХА</span><b>50 очков на всех</b><small>Списание поровну между игроками</small></div>
    <div className="prank-actions">
      <button className="prank-button fart" disabled={coolingDown || pendingPrank} onClick={() => activate('fart')} aria-label="Издать смешной пердёж для всех за 50 очков"><Wind /><span>Пустить звук</span></button>
      <button className="prank-button duck" disabled={coolingDown || pendingPrank} onClick={() => activate('duck')} aria-label="Прокрякать уткой для всех за 50 очков"><Bird /><span>Крякнуть</span></button>
      <button className="sound-mute" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Включить звуки' : 'Выключить звуки'} title={muted ? 'Включить звуки' : 'Выключить звуки'}>{muted ? <SpeakerSimpleSlash /> : <SpeakerHigh />}</button>
    </div>
    {coolingDown && <span className="prank-cooldown">Перерыв {Math.ceil(cooldown / 1000)} с</span>}
    <div className="sr-only" aria-live="polite">{lastPrank && cooldown > 5000 ? `${initiator ?? 'Игрок'} запустил звуковой розыгрыш. Всего списано 50 очков.` : ''}</div>
  </section>;
}
