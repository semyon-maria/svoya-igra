import { Cat, Gavel, ListBullets, ShieldCheck, UsersRound } from '../icons';
import type { GameState } from '../../shared/game';

export function GameBoard({ state, playerId, onSelect }: { state: GameState; playerId: string; onSelect: (id: string) => void }) {
  const round = state.pack.rounds[state.currentRoundIndex];
  if (!round) return null;
  const canSelect = state.hostId === playerId || (state.settings.allowPlayerSelection && state.activePlayerId === playerId);
  const questions = round.themes.flatMap((theme) => theme.questions);
  const left = questions.filter((question) => !question.played).length;
  const progress = questions.length ? Math.round((questions.length - left) / questions.length * 100) : 0;
  return (
    <section className={`game-board ${round.kind === 'final' ? 'final-board' : ''}`} aria-label={round.title}>
      <div className="board-round-heading"><span>{round.kind === 'final' ? 'ФИНАЛЬНЫЙ РАУНД' : `РАУНД ${state.currentRoundIndex + 1}`}</span><h1>{round.title}</h1><p>{canSelect ? 'Выберите следующий вопрос' : `Выбирает ${state.players.find((player) => player.id === state.activePlayerId)?.name ?? 'ведущий'}`}</p></div>
      <div className="round-progress"><span>Осталось вопросов: <b>{left}</b></span><div role="progressbar" aria-label="Прогресс раунда" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong></div>
      <div className="board-themes">
        {round.themes.map((theme) => <div className="board-theme" key={theme.id}>
          <h2>{theme.title}</h2>
          <div className="board-questions">{theme.questions.map((question) => <button key={question.id} disabled={question.played || !canSelect} className={question.played ? 'played' : ''} onClick={() => onSelect(question.id)} aria-label={`${theme.title}, ${question.price}`}>
            {question.played ? <span /> : <>{question.kind === 'auction' && <Gavel aria-label="Аукцион" />}{question.kind === 'cat' && <Cat aria-label="Кот в мешке" />}{question.kind === 'choice' && <ListBullets aria-label="Варианты ответа" />}{question.kind === 'noRisk' && <ShieldCheck aria-label="Без риска" />}{question.kind === 'all' && <UsersRound aria-label="Вопрос для всех" />}{question.price}</>}
          </button>)}</div>
        </div>)}
      </div>
    </section>
  );
}
