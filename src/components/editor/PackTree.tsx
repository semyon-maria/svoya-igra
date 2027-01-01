import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { Cat, ChevronRight, CirclePlus, Gavel, GripVertical, ListBullets, Plus, ShieldCheck, Trash2, UsersRound } from '../../icons';
import type { GamePack } from '../../../shared/types';
import type { QuestionPos } from '../../lib/packEdit';

interface PackTreeProps {
  pack: GamePack;
  roundIndex: number;
  themeIndex: number;
  questionIndex: number;
  onSelect: (round: number, theme: number, question: number) => void;
  onSwapQuestions: (from: QuestionPos, to: QuestionPos) => void;
  onAddRound: () => void;
  onAddTheme: () => void;
  onAddQuestion: () => void;
  onDeleteRound: (index: number) => void;
  onDeleteTheme: (index: number) => void;
}

function plural(n: number, one: string, few: string, many: string): string {
  const m100 = n % 100;
  const m10 = n % 10;
  if (m100 >= 11 && m100 <= 19) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

function samePos(a: QuestionPos, b: QuestionPos): boolean {
  return a.roundIndex === b.roundIndex && a.themeIndex === b.themeIndex && a.questionIndex === b.questionIndex;
}

function parsePos(value: string): QuestionPos | null {
  try {
    const parsed = JSON.parse(value) as Partial<QuestionPos>;
    if (Number.isInteger(parsed.roundIndex) && Number.isInteger(parsed.themeIndex) && Number.isInteger(parsed.questionIndex)) {
      return { roundIndex: parsed.roundIndex!, themeIndex: parsed.themeIndex!, questionIndex: parsed.questionIndex! };
    }
  } catch { /* Не JSON — игнорируем. */ }
  return null;
}

export function PackTree(props: PackTreeProps) {
  const { pack, roundIndex, themeIndex, questionIndex, onSelect, onSwapQuestions } = props;
  const [dragSource, setDragSource] = useState<QuestionPos | null>(null);
  const [dropTarget, setDropTarget] = useState<QuestionPos | null>(null);

  const resetDrag = () => { setDragSource(null); setDropTarget(null); };

  const handleDragStart = (event: DragEvent<HTMLButtonElement>, pos: QuestionPos) => {
    setDragSource(pos);
    setDropTarget(null);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', JSON.stringify(pos));
    }
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>, pos: QuestionPos) => {
    if (!dragSource && !event.dataTransfer?.types.includes('text/plain')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    if (!dropTarget || !samePos(dropTarget, pos)) setDropTarget(pos);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>, target: QuestionPos) => {
    event.preventDefault();
    const from = dragSource ?? parsePos(event.dataTransfer?.getData('text/plain') ?? '');
    resetDrag();
    if (from && !samePos(from, target)) onSwapQuestions(from, target);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, ri: number, ti: number, qi: number, count: number) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    const next = event.key === 'ArrowUp' ? qi - 1 : qi + 1;
    if (next < 0 || next >= count) return;
    event.preventDefault();
    onSwapQuestions({ roundIndex: ri, themeIndex: ti, questionIndex: qi }, { roundIndex: ri, themeIndex: ti, questionIndex: next });
  };

  return <nav className="pack-tree" aria-label="Структура пакета">
    <div className="pack-tree-root"><span>СТРУКТУРА ПАКЕТА</span><button onClick={props.onAddRound} aria-label="Добавить раунд" title="Добавить раунд"><Plus /></button></div>
    <div className="pack-tree-scroll">
      {pack.rounds.map((round, ri) => <section className={`tree-round ${ri === roundIndex ? 'is-selected' : ''}`} key={round.id}>
        <div className="tree-round-heading">
          <button className="tree-node-main" onClick={() => onSelect(ri, 0, 0)}><ChevronRight /><span><b>{round.title}</b><small>{round.kind === 'final' ? 'Финал' : `Раунд ${ri + 1}`} · {round.themes.length} {plural(round.themes.length, 'тема', 'темы', 'тем')}</small></span></button>
          <button className="tree-icon" disabled={pack.rounds.length <= 1} onClick={() => props.onDeleteRound(ri)} aria-label={`Удалить раунд: ${round.title}`} title="Удалить раунд"><Trash2 /></button>
        </div>
        <div className="tree-children">
          {round.themes.map((theme, ti) => <div className={`tree-theme ${ri === roundIndex && ti === themeIndex ? 'is-selected' : ''}`} key={theme.id}>
            <div className="tree-theme-heading">
              <button className="tree-node-main" onClick={() => onSelect(ri, ti, 0)}><span>{theme.title}</span><small>{theme.questions.length}</small></button>
              {ri === roundIndex && <button className="tree-icon" disabled={round.themes.length <= 1} onClick={() => props.onDeleteTheme(ti)} aria-label={`Удалить тему: ${theme.title}`} title="Удалить тему"><Trash2 /></button>}
            </div>
            <div className="tree-questions">
              {theme.questions.map((question, qi) => {
                const pos = { roundIndex: ri, themeIndex: ti, questionIndex: qi };
                const active = ri === roundIndex && ti === themeIndex && qi === questionIndex;
                const classes = [
                  active ? 'is-active' : '',
                  dragSource && samePos(dragSource, pos) ? 'is-dragging' : '',
                  dropTarget && dragSource && !samePos(dragSource, pos) && samePos(dropTarget, pos) ? 'is-drop-target' : '',
                ].filter(Boolean).join(' ');
                return <button
                  key={question.id}
                  type="button"
                  draggable
                  className={classes}
                  aria-label={`Вопрос ${question.price}: ${question.questionText}`}
                  title="Перетащите на другой вопрос, чтобы поменять местами (цена останется у позиции). С клавиатуры: Alt + ↑ / ↓"
                  onClick={() => onSelect(ri, ti, qi)}
                  onKeyDown={(event) => handleKeyDown(event, ri, ti, qi, theme.questions.length)}
                  onDragStart={(event) => handleDragStart(event, pos)}
                  onDragOver={(event) => handleDragOver(event, pos)}
                  onDragLeave={() => { if (dropTarget && samePos(dropTarget, pos)) setDropTarget(null); }}
                  onDrop={(event) => handleDrop(event, pos)}
                  onDragEnd={resetDrag}
                >
                  <GripVertical className="tree-grip" aria-hidden="true" /><b>{question.price}</b><span>{question.questionText}</span>{question.kind === 'cat' && <Cat aria-label="Кот в мешке" />}{question.kind === 'auction' && <Gavel aria-label="Аукцион" />}{question.kind === 'choice' && <ListBullets aria-label="Варианты ответа" />}{question.kind === 'noRisk' && <ShieldCheck aria-label="Без риска" />}{question.kind === 'all' && <UsersRound aria-label="Вопрос для всех" />}
                </button>;
              })}
            </div>
          </div>)}
        </div>
      </section>)}
    </div>
    <p className="tree-drag-hint">Перетащите вопрос на другой — они поменяются местами, а цены останутся у позиций.</p>
    <div className="tree-add-actions">
      <button onClick={props.onAddTheme}><CirclePlus /> Тема в «{pack.rounds[roundIndex]?.title}»</button>
      <button onClick={props.onAddQuestion}><Plus /> Вопрос в «{pack.rounds[roundIndex]?.themes[themeIndex]?.title}»</button>
    </div>
  </nav>;
}
