import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../shared/game';
import { PRANK_COOLDOWN_MS, PRANK_SOUNDS, type PrankSound } from '../../shared/pranks';
import { SpeakerHigh, SpeakerSimpleSlash } from '../icons';
import { playPrankSound, primeGameAudio } from '../lib/gameAudio';

interface SoundPrankPanelProps {
  state: GameState;
  onPlay: (sound: PrankSound) => void;
  onSetCost?: (cost: number) => void;
  canSetCost?: boolean;
  clockOffset?: number;
}

function storedMutePreference(): boolean {
  try { return localStorage.getItem('svoya-igra-muted') === 'true'; } catch { return false; }
}

function formatCooldown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return mins > 0 ? `${mins}:${String(rest).padStart(2, '0')}` : `${rest} с`;
}

export function SoundPrankPanel({ state, onPlay, onSetCost, canSetCost = false, clockOffset = 0 }: SoundPrankPanelProps) {
  const [muted, setMuted] = useState(storedMutePreference);
  const [pendingPrank, setPendingPrank] = useState(false);
  const [costDraft, setCostDraft] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const lastPrank = state.lastSoundPrank;
  const prankId = lastPrank?.id;
  const prankSound = lastPrank?.sound;
  const prankCreatedAt = lastPrank?.createdAt ?? 0;
  const cost = state.settings.prankCost ?? 50;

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

  const cooldowns = state.prankCooldowns ?? (lastPrank ? { [lastPrank.sound]: lastPrank.createdAt } : {});
  const remainingFor = (sound: PrankSound) => {
    const startedAt = cooldowns[sound];
    return startedAt ? Math.max(0, PRANK_COOLDOWN_MS - (Date.now() + clockOffset - startedAt)) : 0;
  };
  const anyCoolingDown = PRANK_SOUNDS.some((item) => remainingFor(item.id) > 0);

  useEffect(() => {
    try { localStorage.setItem('svoya-igra-muted', String(muted)); } catch { /* Storage may be unavailable. */ }
  }, [muted]);

  useEffect(() => {
    if (!anyCoolingDown) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 500);
    return () => window.clearInterval(timer);
  }, [anyCoolingDown, prankId, JSON.stringify(cooldowns)]);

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

  const activate = (sound: PrankSound) => {
    if (remainingFor(sound) > 0 || pendingPrank) return;
    void primeGameAudio();
    setPendingPrank(true);
    if (pendingPrankTimer.current) clearTimeout(pendingPrankTimer.current);
    pendingPrankTimer.current = setTimeout(() => { setPendingPrank(false); pendingPrankTimer.current = null; }, 1500);
    onPlay(sound);
  };

  return <section className="prank-dock" aria-label="Звуковые розыгрыши">
    <div className="prank-copy">
      <span>ЗАЛ СМЕХА</span>
      <b>{cost} очк. на всех</b>
      <small>Перезарядка каждой кнопки — 300 с</small>
    </div>
    <div className="prank-actions">
      {PRANK_SOUNDS.map((item) => {
        const remaining = remainingFor(item.id);
        return <button
          key={item.id}
          type="button"
          className="prank-button meme-sound"
          style={{ ['--prank-color' as string]: item.color }}
          disabled={remaining > 0 || pendingPrank}
          onClick={() => activate(item.id)}
          aria-label={`Включить «${item.label}» для всех за ${cost} очков`}
          title={`Перезарядка: 300 с. Списание поровну между игроками.`}
        >
          <SpeakerHigh />
          <span>{item.label}</span>
          {remaining > 0 && <small className="prank-button-timer">{formatCooldown(remaining)}</small>}
        </button>;
      })}
      <button className="sound-mute" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Включить звуки' : 'Выключить звуки'} title={muted ? 'Включить звуки' : 'Выключить звуки'}>{muted ? <SpeakerSimpleSlash /> : <SpeakerHigh />}</button>
    </div>
    {canSetCost && onSetCost && <form className="prank-cost-editor" onSubmit={(event) => {
      event.preventDefault();
      const next = Math.max(0, Math.min(100_000, Math.round(Number(costDraft ?? cost) || 0)));
      onSetCost(next);
      setCostDraft(null);
    }}>
      <label htmlFor="prank-cost-input">Цена:</label>
      <input
        id="prank-cost-input"
        type="number"
        min={0}
        max={100000}
        step={1}
        value={costDraft ?? String(cost)}
        onChange={(event) => setCostDraft(event.target.value)}
        aria-label="Стоимость звукового розыгрыша"
      />
      <button type="submit" disabled={costDraft === null || Number(costDraft) === cost}>ОК</button>
    </form>}
    <div className="sr-only" aria-live="polite">{lastPrank ? `Запущен звуковой розыгрыш. Всего списано ${cost} очков.` : ''}</div>
  </section>;
}
