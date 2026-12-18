import { Cat, Gavel } from '../icons';
import type { GameState } from '../../shared/game';

export function GameBoard({ state, playerId, onSelect }: { state: GameState; playerId: string; onSelect: (id: string) => void }) {
  const round = state.pack.rounds[state.currentRoundIndex];
  if (!round) return null;
  const canSelect = state.hostId === playerId || (state.settings.allowPlayerSelection && state.activePlayerId === playerId);
  return (
    <section className={`game-board ${round.kind === 'final' ? 'final-board' : ''}`} aria-label={round.title}>
      <div className="board-round-heading"><span>{round.kind === 'final' ? 'ФИНАЛЬНЫЙ РАУНД' : `РАУНД ${state.currentRoundIndex + 1}`}</span><h1>{round.title}</h1><p>{canSelect ? 'Выберите следующий вопрос' : `Выбирает ${state.players.find((player) => player.id === state.activePlayerId)?.name ?? 'ведущий'}`}</p></div>
      <div className="board-themes">
        {round.themes.map((theme) => <div className="board-theme" key={theme.id}>
          <h2>{theme.title}</h2>
          <div className="board-questions">{theme.questions.map((question) => <button key={question.id} disabled={question.played || !canSelect} className={question.played ? 'played' : ''} onClick={() => onSelect(question.id)} aria-label={`${theme.title}, ${question.price}`}>
            {question.played ? <span /> : <>{question.kind === 'auction' && <Gavel aria-label="Аукцион" />}{question.kind === 'cat' && <Cat aria-label="Кот в мешке" />}{question.price}</>}
          </button>)}</div>
        </div>)}
      </div>
    </section>
  );
}
