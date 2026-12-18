import { useState } from 'react';
import { Check, Copy, Crown, Flame, Play, Plus, Robot, Swords, Target, TimerReset, UsersRound, Vault } from '../icons';
import type { GameState } from '../../shared/game';
import type { FeatureSettings, RoomSettings } from '../../shared/types';
import { Brand } from '../components/Brand';
import { ConnectionBadge } from '../components/ConnectionBadge';
import type { ConnectionStatus } from '../client/roomClient';
import { FeatureToggle } from '../components/FeatureToggle';
import { PlayerCard } from '../components/PlayerCard';
import { RoomSettingsPanel } from '../components/RoomSettingsPanel';
import { inviteUrl } from '../lib/api';

const features = [
  { id: 'streak', title: 'Серия', description: 'Награда растёт за верные ответы подряд.', detail: 'до +50% к стоимости', icon: Flame },
  { id: 'duel', title: 'Дуэль', description: 'Вызовите соперника на вопрос один на один.', detail: 'один раз за игру', icon: Swords },
  { id: 'blitz', title: 'Блиц-раунд', description: 'Пять коротких вопросов на скорость.', detail: 'между раундами и финалом', icon: TimerReset },
  { id: 'missions', title: 'Тайные миссии', description: 'Личная цель и бонус за её выполнение.', detail: '+300 очков', icon: Target },
  { id: 'jackpot', title: 'Общий джекпот', description: 'Штрафы накапливаются в особом вопросе.', detail: 'забирает победитель', icon: Vault },
] as const;

interface LobbyPageProps {
  state: GameState;
  playerId: string;
  code: string;
  status?: ConnectionStatus;
  onFeatures: (features: FeatureSettings) => void;
  onSettings: (settings: RoomSettings) => void;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: (playerId: string) => void;
}

export function LobbyPage({ state, playerId, code, status = 'online', onFeatures, onSettings, onStart, onAddBot, onRemoveBot }: LobbyPageProps) {
  const [copied, setCopied] = useState(false);
  const isHost = state.hostId === playerId;
  const copyInvite = async () => {
    await navigator.clipboard.writeText(inviteUrl(code));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="app-shell lobby-shell">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          <ConnectionBadge status={status} />
          <span className="pack-label">ПАКЕТ <b>{state.pack.title}</b></span>
        </div>
      </header>
      <main className="lobby-layout">
        <section className="lobby-intro">
          <div className="eyebrow"><span className="live-dot" /> КОМНАТА ОТКРЫТА</div>
          <h1>Соберите<br /><em>свою команду.</em></h1>
          <p>Позовите друзей или добавьте ботов. Когда все будут здесь, ведущий запустит игру.</p>
          <button className="invite-code" onClick={copyInvite} aria-label="Скопировать ссылку-приглашение">
            <span><small>КОД КОМНАТЫ</small><strong>{code}</strong></span>
            <span className="copy-icon">{copied ? <Check /> : <Copy />}</span>
          </button>
          <div className="copy-hint" aria-live="polite">{copied ? 'Ссылка скопирована' : 'Нажмите, чтобы скопировать ссылку'}</div>
          <div className="lobby-host-card"><Crown /><span><small>ВЕДУЩИЙ</small><b>{isHost ? 'Вы управляете игрой' : 'Ведущий управляет игрой'}</b></span><em>не отвечает</em></div>
          <div className="lobby-primary-actions">
            {isHost
              ? <button className="primary-button start-button" disabled={state.players.length < 2} onClick={onStart}><Play fill="currentColor" /> Начать игру <span>{state.players.length < 2 ? 'Нужен ещё 1 игрок' : `${state.players.length} игрока`}</span></button>
              : <div className="waiting-host"><span className="waiting-pulse" /> Ждём, когда ведущий начнёт игру</div>}
            {isHost && <button className="bot-add-button" disabled={state.players.length >= 8} onClick={onAddBot}><Plus /><Robot /> Добавить бота</button>}
          </div>
          <div className="lobby-players-heading">
            <span><UsersRound /> Игроки</span><b>{state.players.length} / 8</b>
          </div>
          <div className="players-grid">
            {state.players.map((player, index) => <PlayerCard key={player.id} player={player} isHost={false} index={index} onRemove={isHost && player.isBot ? () => onRemoveBot(player.id) : undefined} />)}
            {state.players.length < 2 && <div className="empty-player"><span>+</span> Здесь появится друг</div>}
          </div>
        </section>
        <div className="lobby-settings-column">
        <section className="rules-panel" aria-labelledby="rules-title">
          <div className="section-number">01 — ПЕРЕД НАЧАЛОМ</div>
          <div className="rules-title-row">
            <div><h2 id="rules-title">Правила игры</h2><p>Добавьте азарта. Или оставьте классику.</p></div>
            <span className="rules-count">{Object.values(state.features).filter(Boolean).length} / 5</span>
          </div>
          {isHost ? <div className="feature-list">
            {features.map((feature) => <FeatureToggle key={feature.id} {...feature} checked={state.features[feature.id]} onChange={(checked) => onFeatures({ ...state.features, [feature.id]: checked })} />)}
          </div> : <>
            <p className="host-settings-note">Настройки задаёт ведущий. Вы видите выбранные правила.</p>
            <div className="feature-list readonly">
              {features.map((feature) => <div className={`feature-toggle ${state.features[feature.id] ? 'is-enabled' : ''}`} key={feature.id}><span className="feature-icon"><feature.icon /></span><div className="feature-copy"><strong>{feature.title}</strong><p>{feature.description}</p><span>{state.features[feature.id] ? 'Включено' : 'Выключено'}</span></div></div>)}
            </div>
          </>}
          <p className="settings-footnote">Изменения мгновенно сохраняются для всех участников.</p>
        </section>
        {isHost ? <RoomSettingsPanel settings={state.settings} onChange={onSettings} /> : <div className="guest-rules-summary"><b>Темп игры</b><span>{state.settings.readingSpeed} зн./с · сигнал {state.settings.buzzSeconds} с</span><span>{state.settings.falseStarts ? 'Без фальстартов' : 'Фальстарты разрешены'} · {state.settings.normalPenalty ? 'Со штрафами' : 'Без штрафов'}</span></div>}
        </div>
      </main>
    </div>
  );
}
