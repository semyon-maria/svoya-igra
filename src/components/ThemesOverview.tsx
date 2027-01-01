import { useEffect } from 'react';
import { ArrowRight, BookOpen, X } from '../icons';
import type { GamePack } from '../../shared/types';
import { ROUND_INTRO_DURATION_MS, type GameState } from '../../shared/game';
import type { ConnectionStatus } from '../client/roomClient';
import { Brand } from './Brand';
import { ConnectionBadge } from './ConnectionBadge';
import { InterfaceThemeToggle } from './InterfaceThemeToggle';
import { PhaseTimer } from './PhaseTimer';

function pluralQuestions(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'вопрос';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'вопроса';
  return 'вопросов';
}

export function ThemesOverviewContent({ pack, currentRoundIndex }: { pack: GamePack; currentRoundIndex?: number }) {
  return <div className="themes-overview-content">
    {pack.rounds.map((round, ri) => {
      const isFinal = round.kind === 'final';
      const isCurrent = currentRoundIndex === ri;
      return <section className={`themes-round-section${isCurrent ? ' is-current' : ''}`} key={round.id} aria-label={`Раунд: ${round.title}`}>
        <div className="themes-round-heading">
          <span className={`themes-round-badge${isFinal ? ' is-final' : ''}`}>{isFinal ? 'ФИНАЛ' : `РАУНД ${ri + 1}`}</span>
          <h2>{round.title}</h2>
          <small>{round.themes.length} {round.themes.length % 10 === 1 && round.themes.length % 100 !== 11 ? 'тема' : round.themes.length % 10 >= 2 && round.themes.length % 10 <= 4 && (round.themes.length % 100 < 12 || round.themes.length % 100 > 14) ? 'темы' : 'тем'}</small>
        </div>
        <div className="themes-grid">
          {round.themes.map((theme, ti) => {
            const prices = theme.questions.map((question) => question.price);
            const minPrice = Math.min(...prices);
            const maxPrice = Math.max(...prices);
            return <article className="theme-intro-card" key={theme.id}>
              <div className="theme-intro-meta"><span>Тема {ti + 1}</span><b>{minPrice === maxPrice ? minPrice : `${minPrice}–${maxPrice}`}</b></div>
              <h3>{theme.title}</h3>
              <small>{theme.questions.length} {pluralQuestions(theme.questions.length)}</small>
            </article>;
          })}
        </div>
      </section>;
    })}
  </div>;
}

interface ThemesIntroScreenProps {
  state: GameState;
  isHost: boolean;
  status: ConnectionStatus;
  clockOffset: number;
  onContinue: () => void;
}

export function ThemesIntroScreen({ state, isHost, status, clockOffset, onContinue }: ThemesIntroScreenProps) {
  const themesCount = state.pack.rounds.reduce((sum, round) => sum + round.themes.length, 0);
  const roundsCount = state.pack.rounds.length;

  useEffect(() => {
    if (!isHost) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.tagName === 'BUTTON' || target.isContentEditable)) return;
      if (event.key === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        onContinue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isHost, onContinue]);

  return <div className="themes-intro-shell">
    <header className="themes-intro-top">
      <Brand compact />
      <div className="themes-intro-pack-label"><span>ПАКЕТ ВОПРОСОВ</span><b>{state.pack.title}</b></div>
      <div className="topbar-actions"><InterfaceThemeToggle compact /><ConnectionBadge status={status} /></div>
    </header>

    <main className="themes-intro-main">
      <div className="themes-intro-hero">
        <span className="eyebrow"><BookOpen /> ЗНАКОМИМСЯ С ИГРОЙ</span>
        <h1>Все темы сегодняшней игры</h1>
        <p>{roundsCount} {roundsCount % 10 === 1 && roundsCount % 100 !== 11 ? 'раунд' : roundsCount % 10 >= 2 && roundsCount % 10 <= 4 && (roundsCount % 100 < 12 || roundsCount % 100 > 14) ? 'раунда' : 'раундов'} · {themesCount} {themesCount % 10 === 1 && themesCount % 100 !== 11 ? 'тема' : themesCount % 10 >= 2 && themesCount % 10 <= 4 && (themesCount % 100 < 12 || themesCount % 100 > 14) ? 'темы' : 'тем'} — посмотрите, какие темы вам предстоит отгадывать.</p>
      </div>
      <ThemesOverviewContent pack={state.pack} currentRoundIndex={state.currentRoundIndex} />
    </main>

    <footer className="themes-intro-bar">
      {state.roundIntroEndsAt ? <div className="themes-intro-timer"><PhaseTimer endsAt={state.roundIntroEndsAt} duration={ROUND_INTRO_DURATION_MS} clockOffset={clockOffset} label="Табло откроется через" /></div> : <span />}
      {isHost
        ? <button className="primary-button themes-continue-button" type="button" onClick={onContinue}><span>Перейти к табло</span><ArrowRight /><kbd>Enter</kbd></button>
        : <div className="themes-waiting"><span className="waiting-pulse" /><span>Ведущий откроет табло — можно спокойно посмотреть темы</span></div>}
    </footer>
  </div>;
}

export function ThemesModal({ pack, currentRoundIndex, onClose }: { pack: GamePack; currentRoundIndex: number; onClose: () => void }) {
  return <div className="themes-modal-backdrop" onClick={onClose}>
    <section className="themes-modal" role="dialog" aria-modal="true" aria-labelledby="themes-modal-title" onClick={(event) => event.stopPropagation()}>
      <div className="themes-modal-head">
        <div><span className="eyebrow"><BookOpen /> СТРУКТУРА ПАКЕТА</span><h2 id="themes-modal-title">Все темы всех раундов</h2></div>
        <button className="icon-control" type="button" autoFocus onClick={onClose} aria-label="Закрыть список тем"><X /></button>
      </div>
      <div className="themes-modal-scroll"><ThemesOverviewContent pack={pack} currentRoundIndex={currentRoundIndex} /></div>
    </section>
  </div>;
}
