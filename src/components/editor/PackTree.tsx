import { Cat, ChevronRight, CirclePlus, Gavel, ListBullets, Plus, ShieldCheck, Trash2, UsersRound } from '../../icons';
import type { GamePack } from '../../../shared/types';

interface PackTreeProps {
  pack: GamePack;
  roundIndex: number;
  themeIndex: number;
  questionIndex: number;
  onSelect: (round: number, theme: number, question: number) => void;
  onAddRound: () => void;
  onAddTheme: () => void;
  onAddQuestion: () => void;
  onDeleteRound: (index: number) => void;
  onDeleteTheme: (index: number) => void;
}

export function PackTree(props: PackTreeProps) {
  const { pack, roundIndex, themeIndex, questionIndex, onSelect } = props;
  return <nav className="pack-tree" aria-label="Структура пакета">
    <div className="pack-tree-root"><span>СТРУКТУРА ПАКЕТА</span><button onClick={props.onAddRound} aria-label="Добавить раунд" title="Добавить раунд"><Plus /></button></div>
    <div className="pack-tree-scroll">
      {pack.rounds.map((round, ri) => <section className={`tree-round ${ri === roundIndex ? 'is-selected' : ''}`} key={round.id}>
        <div className="tree-round-heading">
          <button className="tree-node-main" onClick={() => onSelect(ri, 0, 0)}><ChevronRight /><span><b>{round.title}</b><small>{round.kind === 'final' ? 'Финал' : `Раунд ${ri + 1}`} · {round.themes.length} тем</small></span></button>
          <button className="tree-icon" disabled={pack.rounds.length <= 1} onClick={() => props.onDeleteRound(ri)} aria-label={`Удалить раунд: ${round.title}`} title="Удалить раунд"><Trash2 /></button>
        </div>
        <div className="tree-children">
          {round.themes.map((theme, ti) => <div className={`tree-theme ${ri === roundIndex && ti === themeIndex ? 'is-selected' : ''}`} key={theme.id}>
            <div className="tree-theme-heading">
              <button className="tree-node-main" onClick={() => onSelect(ri, ti, 0)}><span>{theme.title}</span><small>{theme.questions.length}</small></button>
              {ri === roundIndex && <button className="tree-icon" disabled={round.themes.length <= 1} onClick={() => props.onDeleteTheme(ti)} aria-label={`Удалить тему: ${theme.title}`} title="Удалить тему"><Trash2 /></button>}
            </div>
            <div className="tree-questions">
              {theme.questions.map((question, qi) => <button key={question.id} className={ri === roundIndex && ti === themeIndex && qi === questionIndex ? 'is-active' : ''} onClick={() => onSelect(ri, ti, qi)}>
                <b>{question.price}</b><span>{question.questionText}</span>{question.kind === 'cat' && <Cat aria-label="Кот в мешке" />}{question.kind === 'auction' && <Gavel aria-label="Аукцион" />}{question.kind === 'choice' && <ListBullets aria-label="Варианты ответа" />}{question.kind === 'noRisk' && <ShieldCheck aria-label="Без риска" />}{question.kind === 'all' && <UsersRound aria-label="Вопрос для всех" />}
              </button>)}
            </div>
          </div>)}
        </div>
      </section>)}
    </div>
    <div className="tree-add-actions">
      <button onClick={props.onAddTheme}><CirclePlus /> Тема в «{pack.rounds[roundIndex]?.title}»</button>
      <button onClick={props.onAddQuestion}><Plus /> Вопрос в «{pack.rounds[roundIndex]?.themes[themeIndex]?.title}»</button>
    </div>
  </nav>;
}
