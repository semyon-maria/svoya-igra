import { Crown, Robot, Trash2, UserRound } from '../icons';
import type { PlayerState } from '../../shared/game';

interface PlayerCardProps {
  player: PlayerState;
  isHost: boolean;
  index: number;
  onRemove?: () => void;
}

export function PlayerCard({ player, isHost, index, onRemove }: PlayerCardProps) {
  return (
    <article className={`player-card ${player.connected ? '' : 'is-offline'} ${player.isBot ? 'is-bot' : ''}`}>
      <div className={`player-avatar avatar-${index % 6}`}>{player.isBot ? <Robot /> : <UserRound />}</div>
      <div>
        <strong>{player.name}</strong>
        <span>{isHost ? <><Crown /> Ведущий</> : player.isBot ? <><Robot /> Бот</> : player.connected ? 'Готов к игре' : 'Подключается'}</span>
      </div>
      {onRemove
        ? <button className="bot-remove" aria-label={`Удалить бота: ${player.name}`} onClick={onRemove}><Trash2 /></button>
        : <span className={`presence-dot ${player.connected ? 'is-online' : ''}`} aria-label={player.connected ? 'В сети' : 'Не в сети'} />}
    </article>
  );
}
