import { Crown, Robot, Sparkles, Trash2 } from '../icons';
import type { PlayerState } from '../../shared/game';
import { AvatarView } from './AvatarView';

interface PlayerCardProps {
  player: PlayerState;
  isHost: boolean;
  isCurrent?: boolean;
  index: number;
  onRemove?: () => void;
  onEditAvatar?: () => void;
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('ru-RU') ?? '').join('') || 'И';
}

export function PlayerCard({ player, isHost, isCurrent = false, index, onRemove, onEditAvatar }: PlayerCardProps) {
  return (
    <article className={`player-card ${player.connected ? '' : 'is-offline'} ${player.isBot ? 'is-bot' : ''}`}>
      <span className="player-seat" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <div className={`player-avatar ${player.avatar ? 'has-avatar' : `avatar-${index % 6}`}`}>
        <AvatarView avatar={player.avatar} name={player.name} fallback={player.isBot ? <Robot /> : initials(player.name)} />
        {onEditAvatar && <button type="button" className="player-avatar-edit" onClick={onEditAvatar} aria-label="Сменить свой аватар" title="Сменить свой аватар"><Sparkles /></button>}
      </div>
      <div className="player-info">
        <strong>{player.name}{isCurrent && <span className="current-player-badge">Вы</span>}</strong>
        <span>{isHost ? <><Crown /> Ведущий</> : player.isBot ? <><Robot /> Бот</> : player.connected ? 'Готов к игре' : 'Подключается'}</span>
      </div>
      {onRemove
        ? <button className="bot-remove" aria-label={`Удалить бота: ${player.name}`} onClick={onRemove}><Trash2 /></button>
        : <span className={`presence-dot ${player.connected ? 'is-online' : ''}`} aria-label={player.connected ? 'В сети' : 'Не в сети'} />}
    </article>
  );
}
