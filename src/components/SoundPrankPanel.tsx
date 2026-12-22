import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../shared/game';
import { Bird, SpeakerHigh, SpeakerSimpleSlash, Wind } from '../icons';
import { playPrankSound, primeGameAudio, type PrankSound } from '../lib/gameAudio';

interface SoundPrankPanelProps {
  state: GameState;
  onPlay: (sound: PrankSound) => void;
}

function storedMutePreference(): boolean {
  try { return localStorage.getItem('svoya-igra-muted') === 'true'; } catch { return false; }
}

export function SoundPrankPanel({ state, onPlay }: SoundPrankPanelProps) {
  const [muted, setMuted] = useState(storedMutePreference);
  const [now, setNow] = useState(() => Date.now());
  const pendingSound = useRef<PrankSound | null>(null);
  const lastPrank = state.lastSoundPrank;
  const prankId = lastPrank?.id;
  const prankSound = lastPrank?.sound;
  const cooldown = lastPrank ? Math.max(0, 8000 - (now - lastPrank.createdAt)) : 0;

  useEffect(() => {
    try { localStorage.setItem('svoya-igra-muted', String(muted)); } catch { /* Storage may be unavailable. */ }
  }, [muted]);

  useEffect(() => {
    if (!lastPrank) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [prankId, lastPrank]);

  useEffect(() => {
    const unlock = () => {
      void primeGameAudio();
      if (pendingSound.current && !muted) {
        const sound = pendingSound.current;
        void playPrankSound(sound).then((played) => { if (played) pendingSound.current = null; });
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [muted]);

  useEffect(() => {
    if (!prankSound || !prankId || muted || Date.now() - (lastPrank?.createdAt ?? 0) > 5000) return;
    pendingSound.current = prankSound;
    void playPrankSound(prankSound).then((played) => {
      if (played && pendingSound.current === prankSound) pendingSound.current = null;
    });
  }, [prankId, prankSound, muted, lastPrank?.createdAt]);

  const initiator = state.players.find((player) => player.id === lastPrank?.initiatedBy)?.name;
  const activate = (sound: PrankSound) => {
    void primeGameAudio();
    onPlay(sound);
  };

  return <section className="prank-dock" aria-label="Звуковые розыгрыши">
    <div className="prank-copy"><span>ЗАЛ СМЕХА</span><b>50 очков на всех</b><small>Списание поровну между игроками</small></div>
    <div className="prank-actions">
      <button className="prank-button fart" disabled={cooldown > 0} onClick={() => activate('fart')} aria-label="Издать смешной пердёж для всех за 50 очков"><Wind /><span>Пустить звук</span></button>
      <button className="prank-button duck" disabled={cooldown > 0} onClick={() => activate('duck')} aria-label="Прокрякать уткой для всех за 50 очков"><Bird /><span>Крякнуть</span></button>
      <button className="sound-mute" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Включить звуки' : 'Выключить звуки'} title={muted ? 'Включить звуки' : 'Выключить звуки'}>{muted ? <SpeakerSimpleSlash /> : <SpeakerHigh />}</button>
    </div>
    {cooldown > 0 && <span className="prank-cooldown">Перерыв {Math.ceil(cooldown / 1000)} с</span>}
    <div className="sr-only" aria-live="polite">{lastPrank && cooldown > 5000 ? `${initiator ?? 'Игрок'} запустил звуковой розыгрыш. Всего списано 50 очков.` : ''}</div>
  </section>;
}
