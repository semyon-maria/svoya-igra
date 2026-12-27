import { Minus, Plus } from '../icons';
import type { GameState } from '../../shared/game';
import { ScoreValue } from './ScoreValue';
import { AvatarView } from './AvatarView';

interface ScoreboardProps {
  state: GameState;
  playerId: string;
  onAdjust: (playerId: string, delta: number) => void;
}

export function Scoreboard({ state, playerId, onAdjust }: ScoreboardProps) {
  const isHost = state.hostId === playerId;
  return <div className="scoreboard" aria-label="Счёт игроков">{state.players.map((player, index) => <article key={player.id} className={`${player.id === state.activePlayerId ? 'is-active' : ''} ${player.connected ? '' : 'is-disconnected'}`}>
    <div className={`score-avatar ${player.avatar ? 'has-avatar' : `avatar-${index % 6}`}`}><AvatarView avatar={player.avatar} name={player.name} /></div>
    <div className="score-player">
      <span>{player.name}</span>
      {isHost
        ? <ScoreValue name={player.name} score={player.score} onChange={(delta) => onAdjust(player.id, delta)} />
        : <strong className={player.score < 0 ? 'negative' : ''}>{player.score.toLocaleString('ru-RU')}</strong>}
    </div>
    {isHost && state.phase !== 'results' && <div className="score-adjust"><button aria-label={`Уменьшить счёт: ${player.name}`} onClick={() => onAdjust(player.id, -100)}><Minus /></button><button aria-label={`Увеличить счёт: ${player.name}`} onClick={() => onAdjust(player.id, 100)}><Plus /></button></div>}
  </article>)}</div>;
}
