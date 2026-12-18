import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Cat, Check, Crown, Flame, Gavel, Pause, Play, Radio, RotateCcw, Send, ShieldCheck, Sparkles, Swords, Target, Trophy, Vault, X } from '../icons';
import { Link } from 'react-router';
import type { GameState } from '../../shared/game';
import type { Question as PackQuestion } from '../../shared/types';
import type { BuzzState, ConnectionStatus } from '../client/roomClient';
import { Brand } from '../components/Brand';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { GameBoard } from '../components/GameBoard';
import { MediaContent } from '../components/MediaContent';
import { PhaseTimer } from '../components/PhaseTimer';
import { Scoreboard } from '../components/Scoreboard';

interface GamePageProps {
  state: GameState;
  playerId: string;
  code: string;
  status: ConnectionStatus;
  buzzState: BuzzState;
  send: (type: string, payload?: Record<string, unknown>) => string | null;
  sendBuzz: () => void;
}

function getQuestion(state: GameState): PackQuestion | null {
  if (!state.currentQuestionId) return null;
  for (const round of state.pack.rounds) for (const theme of round.themes) {
    const question = theme.questions.find((item) => item.id === state.currentQuestionId);
    if (question) return question;
  }
  return null;
}

function WrittenAnswerForm({ onSubmit, disabled }: { onSubmit: (value: string) => void; disabled: boolean }) {
  const [value, setValue] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); if (value.trim()) onSubmit(value.trim()); };
  return <form className="written-answer" onSubmit={submit}><label htmlFor="written-answer">Ваш письменный ответ</label><div><input id="written-answer" value={value} disabled={disabled} maxLength={1000} placeholder="Введите ответ…" onChange={(event) => setValue(event.target.value)} /><button className="primary-button" disabled={disabled || !value.trim()} type="submit"><Send /> Отправить</button></div>{disabled && <span><Check /> Ответ принят. Ждём остальных.</span>}</form>;
}

export function GamePage({ state, playerId, code, status, buzzState, send, sendBuzz }: GamePageProps) {
  const [stake, setStake] = useState(100);
  const [opponentId, setOpponentId] = useState('');
  const [now, setNow] = useState(0);
  const isHost = state.hostId === playerId;
  const question = getQuestion(state);
  const me = state.players.find((player) => player.id === playerId);
  const answeringPlayer = state.players.find((player) => player.id === state.buzz?.playerId);
  const mission = me ? state.missions[playerId] : undefined;
  const phase = state.phase;

  useEffect(() => {
    if (phase !== 'reading' || (!state.settings.partialText && !state.settings.partialImages)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [phase, state.settings.partialImages, state.settings.partialText]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.code !== 'Space' || event.repeat || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target?.tagName ?? '')) return;
      const maySignal = phase === 'buzzOpen' || (phase === 'reading' && !state.settings.falseStarts);
      if (me && maySignal && !state.excludedPlayerIds.includes(playerId)) { event.preventDefault(); sendBuzz(); }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [me, phase, playerId, sendBuzz, state.excludedPlayerIds, state.settings.falseStarts]);

  useEffect(() => {
    if (!isHost || status !== 'online') return;
    const timers: number[] = [];
    if (phase === 'reading' && state.readingEndsAt) {
      timers.push(window.setTimeout(() => send('openBuzz'), Math.max(0, state.readingEndsAt - Date.now() + 30)));
    }
    if (phase === 'buzzOpen') {
      if (state.settings.buzzMode === 'randomEarly' && state.earlyBuzzPlayerIds.length > 0) {
        timers.push(window.setTimeout(() => send('resolveBuzz'), Math.max(0, 330 - (Date.now() - (state.buzzStartedAt ?? Date.now())))));
      }
      if (state.buzzEndsAt) {
        timers.push(window.setTimeout(() => send('reveal'), Math.max(0, state.buzzEndsAt - Date.now() + 30)));
      }
    }
    if (phase === 'answerReveal' && !state.settings.manualAdvance) {
      timers.push(window.setTimeout(() => send('next'), 4500));
    }
    return () => timers.forEach(window.clearTimeout);
  }, [isHost, status, phase, state.revision, state.readingEndsAt, state.buzzStartedAt, state.buzzEndsAt, state.settings.buzzMode, state.settings.manualAdvance, state.earlyBuzzPlayerIds.length, send]);

  if (phase === 'results') {
    const winners = [...state.players].sort((a, b) => b.score - a.score);
    return <div className="app-shell results-shell"><header className="topbar"><Brand /><span className="room-chip">КОМНАТА {code}</span></header><main className="results-main"><div className="eyebrow"><Sparkles /> ИГРА ЗАВЕРШЕНА</div><Trophy className="results-trophy" /><h1>{winners[0]?.name}<br /><em>забирает победу!</em></h1><p>Спасибо за игру. Главный приз — ещё один отличный вечер вместе.</p><div className="results-table">{winners.map((player, index) => <div key={player.id}><span>{index + 1}</span><b>{player.name}</b>{index === 0 && <Crown />}<strong>{player.score.toLocaleString('ru-RU')}</strong></div>)}</div><Link className="primary-button" to="/"><RotateCcw /> Сыграть ещё раз</Link></main></div>;
  }

  const isWritten = phase === 'blitz' || (phase === 'final' && !state.settings.oralGame);
  const blitzQuestion = phase === 'blitz' ? state.blitz?.questions[state.blitz.index] : null;
  const hasWritten = phase === 'blitz' ? Boolean(state.blitz?.answers[playerId]) : Boolean(state.finalAnswers[playerId]);
  const questionTitle = blitzQuestion?.questionText ?? question?.questionText ?? '';
  const readingDuration = Math.max(1500, Math.min(30000, Math.ceil(questionTitle.length / state.settings.readingSpeed * 1000)));
  const readingProgress = phase === 'reading' && state.readingEndsAt
    ? Math.max(0.04, Math.min(1, 1 - (state.readingEndsAt - now) / readingDuration)) : 1;
  const visibleQuestionTitle = phase === 'reading' && state.settings.partialText
    ? questionTitle.slice(0, Math.ceil(questionTitle.length * readingProgress)) : questionTitle;
  const questionMedia = question?.questionMedia;
  const canBuzz = Boolean(me) && (phase === 'buzzOpen' || (phase === 'reading' && !state.settings.falseStarts)) && !state.excludedPlayerIds.includes(playerId) && (!state.duel || [state.duel.challengerId, state.duel.opponentId].includes(playerId));
  const finalEligible = state.players.filter((player) => state.settings.allPlayersFinal || player.score > 0);
  const canPlayFinal = phase !== 'final' || state.settings.allPlayersFinal || (me?.score ?? 0) > 0;
  const myAppeal = state.appeals.find((appeal) => appeal.playerId === playerId);

  return <div className="game-shell">
    <header className="topbar game-topbar"><Brand compact /><div className="game-round-label"><span>{state.pack.title}</span><b>{phase === 'blitz' ? 'Блиц-раунд' : state.pack.rounds[state.currentRoundIndex]?.title}</b></div><div className="topbar-actions">{isHost && <span className="host-role-chip"><Crown /> Ведущий</span>}{state.features.jackpot && <span className="jackpot-chip"><Vault /> {state.jackpot}</span>}<ConnectionBadge status={status} />{isHost && <button className="icon-control" onClick={() => send('pause')} aria-label="Пауза"><Pause /></button>}</div></header>
    <Scoreboard state={state} playerId={playerId} onAdjust={(id, delta) => send('adjustScore', { playerId: id, delta })} />
    <main className="game-main">
      {phase === 'board' && <GameBoard state={state} playerId={playerId} onSelect={(questionId) => send('select', { questionId })} />}

      {phase !== 'board' && questionTitle && <section className={`question-stage phase-${phase}`}>
        <div className="question-topline"><span>{phase === 'blitz' ? `БЛИЦ · ${Number(state.blitz?.index ?? 0) + 1} / ${state.blitz?.questions.length}` : question?.kind === 'auction' ? <><Gavel /> АУКЦИОН</> : question?.kind === 'cat' ? <><Cat /> КОТ В МЕШКЕ</> : 'ВОПРОС'}</span>{question && <b>{question.price}</b>}</div>
        {state.duel && <div className="duel-banner"><Swords /> Дуэль: {state.players.find((p) => p.id === state.duel?.challengerId)?.name} против {state.players.find((p) => p.id === state.duel?.opponentId)?.name}<b>ставка {state.duel.stake}</b></div>}
        {phase === 'reading' && state.readingEndsAt && <PhaseTimer endsAt={state.readingEndsAt} duration={Math.max(1500, Math.min(30000, Math.ceil(questionTitle.length / state.settings.readingSpeed * 1000)))} label="Ведущий зачитывает вопрос" />}
        {phase === 'buzzOpen' && state.buzzEndsAt && <PhaseTimer endsAt={state.buzzEndsAt} duration={state.settings.buzzSeconds * 1000} label="Время на сигнал" signal />}
        <h1 className="question-text">{visibleQuestionTitle}</h1>
        {questionMedia && (!state.settings.partialImages || phase !== 'reading') && <MediaContent media={questionMedia} />}
        {questionMedia && state.settings.partialImages && phase === 'reading' && <div className="partial-media" style={{ clipPath: `inset(0 ${100 - readingProgress * 100}% 0 0)` }}><MediaContent media={questionMedia} /></div>}

        {isHost && question?.answerText && state.settings.showHostAnswers && !['answerReveal', 'blitz'].includes(phase) && (phase !== 'final' || state.settings.oralGame) && <div className="host-answer"><span>ОТВЕТ ДЛЯ ВЕДУЩЕГО</span><strong>{question.answerText}</strong></div>}

        {phase === 'questionPreview' && question && <>
          {question.kind === 'normal' && !isHost && state.features.duel && state.activePlayerId === playerId && !state.usedDuels.includes(playerId) && <div className="special-control"><div><Swords /><span><b>Вызвать на дуэль?</b><small>Только вы и соперник сможете отвечать.</small></span></div><select aria-label="Соперник для дуэли" value={opponentId} onChange={(event) => setOpponentId(event.target.value)}><option value="">Выберите соперника</option>{state.players.filter((player) => player.id !== playerId).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select><select aria-label="Ставка дуэли" value={stake} onChange={(event) => setStake(Number(event.target.value))}><option value={100}>100</option><option value={200}>200</option><option value={300}>300</option></select><button disabled={!opponentId} onClick={() => send('duel', { opponentId, stake })}>Вызвать</button></div>}
          {question.kind === 'cat' && !isHost && state.activePlayerId === playerId && <div className="special-control"><div><Cat /><span><b>Кому достанется вопрос?</b><small>Оставьте себе или передайте сопернику.</small></span></div><select aria-label="Передать кота" value={opponentId} onChange={(event) => setOpponentId(event.target.value)}><option value="">Оставить себе</option>{state.players.filter((player) => player.id !== playerId).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select><button disabled={!opponentId} onClick={() => send('passCat', { targetId: opponentId })}>Передать</button></div>}
          {question.kind === 'auction' && !isHost && <div className="stake-control"><label>Ваша ставка<input type="number" min={1} max={Math.max(100, me?.score ?? 0)} value={stake} onChange={(event) => setStake(Number(event.target.value))} /></label><button onClick={() => send('placeStake', { stake })}>Принять ставку <span>{state.stakes[playerId] ? `Принято: ${state.stakes[playerId]}` : ''}</span></button></div>}
          {isHost && <button className="primary-button open-buzz" onClick={() => send('openBuzz')}><Radio /> {question.kind === 'normal' ? 'Открыть сигналы' : 'Открыть ответ'} <span>ПРОБЕЛ У ИГРОКОВ</span></button>}
          {!isHost && <div className="waiting-host"><span className="waiting-pulse" /> Ведущий открывает ответ</div>}
        </>}

        {phase === 'reading' && !isHost && !state.settings.falseStarts && <div className="buzz-zone reading-buzz"><p>Можно нажать раньше, если вы уже знаете ответ</p><button className={`buzz-button is-${buzzState}`} disabled={!canBuzz || buzzState === 'pending'} onClick={sendBuzz}><Radio /><strong>Я ЗНАЮ!</strong><small>ПРОБЕЛ</small></button></div>}
        {phase === 'reading' && !isHost && state.settings.falseStarts && <div className="waiting-host"><span className="waiting-pulse" /> Сигнал откроется после чтения</div>}

        {phase === 'buzzOpen' && <div className="buzz-zone"><p>{isHost ? 'Ожидайте сигнал игрока' : state.duel ? 'Сигнал доступен только участникам дуэли' : 'Кто знает ответ?'}</p>{!isHost && <button className={`buzz-button is-${buzzState}`} disabled={!canBuzz || buzzState === 'pending'} onClick={sendBuzz}><span className="buzz-rings" /><Radio /><strong>{buzzState === 'pending' ? 'СИГНАЛ…' : buzzState === 'locked' ? 'ПРИНЯТО' : 'Я ЗНАЮ!'}</strong><small>{state.excludedPlayerIds.includes(playerId) ? 'Вы уже ответили' : 'НАЖМИТЕ ИЛИ ПРОБЕЛ'}</small></button>}</div>}

        {phase === 'answering' && <div className="answering-panel"><div className="answering-player"><span className="live-dot" /><span>Отвечает</span><h2>{answeringPlayer?.name}</h2>{answeringPlayer?.id === playerId && <p>Ваш ответ! Скажите его вслух.</p>}{answeringPlayer?.isBot && state.buzz?.answer && <p className="bot-answer"><span>Ответ бота</span><strong>«{state.buzz.answer}»</strong></p>}</div>{isHost ? <div className="verdict-controls"><span>Вердикт ведущего</span><div><button className="wrong" onClick={() => send('verdict', { correct: false })}><X /> Неверно</button><button className="correct" onClick={() => send('verdict', { correct: true })}><Check /> Верно</button></div></div> : <span className="host-thinking">Ведущий оценивает ответ…</span>}</div>}

        {phase === 'answerReveal' && question && <div className="answer-reveal"><span><Check /> ПРАВИЛЬНЫЙ ОТВЕТ</span><h2 className="answer-text">{question.answerText}</h2>{question.answerMedia && <MediaContent media={question.answerMedia} answer />}{isHost ? <><button className="primary-button" onClick={() => send('next')}>К табло <ArrowRight /></button>{state.canUndoVerdict && <button className="undo-button" onClick={() => send('undoVerdict')}><RotateCcw /> Отменить последний вердикт</button>}</> : <p>Ведущий возвращается к табло…</p>}</div>}

        {phase === 'answerReveal' && state.settings.appeals && <div className="appeals-panel">{isHost ? <><span>Апелляции игроков</span>{state.appeals.length ? state.appeals.map((appeal) => <b key={appeal.playerId}>{state.players.find((player) => player.id === appeal.playerId)?.name}: {appeal.choice === 'for' ? 'за ответ' : 'против'}</b>) : <small>Пока нет апелляций</small>}</> : <><span>Не согласны с вердиктом?</span><button className={myAppeal?.choice === 'for' ? 'selected' : ''} onClick={() => send('appeal', { choice: 'for' })}>Засчитать ответ</button><button className={myAppeal?.choice === 'against' ? 'selected' : ''} onClick={() => send('appeal', { choice: 'against' })}>Ответ неверный</button></>}</div>}

        {(isWritten || phase === 'final') && <>
          {phase === 'final' && !isHost && canPlayFinal && <div className="stake-control final-stake"><label>Ваша ставка<input type="number" min={1} max={Math.max(100, me?.score ?? 0)} value={stake} onChange={(event) => setStake(Number(event.target.value))} /></label><button onClick={() => send('placeStake', { stake })}>Принять <span>{state.stakes[playerId] ? `Ставка: ${state.stakes[playerId]}` : ''}</span></button></div>}
          {isWritten && !isHost && canPlayFinal && <WrittenAnswerForm onSubmit={(value) => send('submitWritten', { value })} disabled={hasWritten} />}
          {phase === 'final' && state.settings.oralGame && !isHost && canPlayFinal && <div className="oral-answer-hint"><Radio /><div><b>Скажите ответ вслух</b><span>Ведущий оценит ответ и применит вашу ставку.</span></div>{state.oralFinalVerdicts[playerId] !== undefined && <strong className={state.oralFinalVerdicts[playerId] ? 'is-correct' : 'is-wrong'}>{state.oralFinalVerdicts[playerId] ? 'Засчитано' : 'Не засчитано'}</strong>}</div>}
          {!isHost && !canPlayFinal && <p className="waiting-host">В финал проходят игроки с положительным счётом.</p>}
          {isHost && phase === 'final' && state.settings.oralGame && <div className="oral-final-verdicts"><span>Вердикты ведущего</span>{finalEligible.map((player) => <div className="oral-final-player" key={player.id}><span><b>{player.name}</b><small>Ставка: {state.stakes[player.id] ?? (player.score > 0 ? player.score : 100)}</small></span><div><button className={`wrong ${state.oralFinalVerdicts[player.id] === false ? 'selected' : ''}`} onClick={() => send('finalVerdict', { playerId: player.id, correct: false })}><X /> Неверно</button><button className={`correct ${state.oralFinalVerdicts[player.id] === true ? 'selected' : ''}`} onClick={() => send('finalVerdict', { playerId: player.id, correct: true })}><Check /> Верно</button></div></div>)}</div>}
          {isHost && <div className="host-written-controls"><span>Ответили: {phase === 'blitz' ? state.answerCounts?.blitz ?? Object.keys(state.blitz?.answers ?? {}).length : state.answerCounts?.final ?? (state.settings.oralGame ? Object.keys(state.oralFinalVerdicts).length : Object.keys(state.finalAnswers).length)} / {phase === 'final' ? finalEligible.length : state.players.length}</span><button className="primary-button" onClick={() => send('next')}>{phase === 'final' ? 'Подвести итоги' : 'Следующий вопрос'} <ArrowRight /></button></div>}
        </>}

        {isHost && ['questionPreview', 'reading', 'buzzOpen', 'answering'].includes(phase) && <button className="reveal-link" onClick={() => send('reveal')}>Пропустить и показать ответ</button>}
      </section>}

      {mission && <aside className={`mission-card ${mission.completed ? 'completed' : ''}`}><Target /><div><span>ВАША ТАЙНАЯ МИССИЯ</span><b>{mission.title}</b><p>{mission.description}</p></div><strong>{mission.completed ? '+300' : `${mission.progress} / ${mission.id === 'two-themes' ? 2 : 1}`}</strong></aside>}
      {me && state.features.streak && (state.streaks[playerId] ?? 0) > 1 && <aside className="streak-chip"><Flame /> Серия: {state.streaks[playerId]}</aside>}
    </main>

    {phase === 'paused' && <div className="pause-overlay"><Pause /><h1>Пауза</h1><p>Игра остановлена ведущим.</p>{isHost && <button className="primary-button" onClick={() => send('resume')}><Play /> Продолжить</button>}</div>}
    <div className="game-trust"><ShieldCheck /> Первый сигнал фиксируется на сервере</div>
  </div>;
}
