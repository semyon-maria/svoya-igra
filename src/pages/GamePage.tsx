import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, Cat, Check, Copy, Crown, Flame, Gavel, ListBullets, Pause, Play, Question, Radio, RotateCcw, Send, ShieldCheck, SkipForward, Sparkles, Swords, Target, Trophy, UsersRound, Vault, Warning, X } from '../icons';
import { Link } from 'react-router';
import type { GameState } from '../../shared/game';
import type { Question as PackQuestion } from '../../shared/types';
import type { BuzzState, ConnectionStatus } from '../client/roomClient';
import { Brand } from '../components/Brand';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { InterfaceThemeToggle } from '../components/InterfaceThemeToggle';
import { GameBoard } from '../components/GameBoard';
import { MediaContent } from '../components/MediaContent';
import { PhaseTimer } from '../components/PhaseTimer';
import { Scoreboard } from '../components/Scoreboard';
import { SoundPrankPanel } from '../components/SoundPrankPanel';
import { ThemesModal } from '../components/ThemesOverview';
import { AvatarView } from '../components/AvatarView';

interface GamePageProps {
  state: GameState;
  playerId: string;
  code: string;
  status: ConnectionStatus;
  clockOffset?: number;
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

interface GroupScoreDialogProps {
  players: GameState['players'];
  nominal: number;
  values: Record<string, string>;
  error: string;
  disabled: boolean;
  onChange: (playerId: string, value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

function GroupScoreDialog({ players, nominal, values, error, disabled, onChange, onClose, onSubmit }: GroupScoreDialogProps) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return <div className="group-score-backdrop" onClick={onClose}>
    <form className="group-score-dialog" role="dialog" aria-modal="true" aria-labelledby="group-score-title" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
      <button type="button" className="group-score-close icon-control" autoFocus onClick={onClose} aria-label="Закрыть начисление баллов"><X /></button>
      <span className="eyebrow"><UsersRound /> ВОПРОС ДЛЯ ВСЕХ</span>
      <h2 id="group-score-title">Кому сколько баллов?</h2>
      <p>Впишите изменение счёта для каждого игрока. Можно использовать отрицательные значения и 0. Номинал вопроса: {nominal}.</p>
      <div className="group-score-players">
        {players.map((player) => {
          const delta = Number(values[player.id] ?? 0);
          return <label className="group-score-player" key={player.id}>
            <span><b>{player.name}</b><small>Сейчас: {player.score.toLocaleString('ru-RU')} · Станет: {(player.score + (Number.isInteger(delta) ? delta : 0)).toLocaleString('ru-RU')}</small></span>
            <input aria-label={`Баллы: ${player.name}`} type="number" inputMode="numeric" step={1} value={values[player.id] ?? '0'} onChange={(event) => onChange(player.id, event.target.value)} />
          </label>;
        })}
      </div>
      {error && <p className="group-score-error" role="alert">{error}</p>}
      <div className="group-score-actions"><button type="button" className="secondary-button" onClick={onClose}>Вернуться к ответу</button><button type="submit" className="primary-button" disabled={disabled}><Check /> Применить баллы</button></div>
    </form>
  </div>;
}

export function GamePage({ state, playerId, code, status, clockOffset = 0, buzzState, send, sendBuzz }: GamePageProps) {
  const [stake, setStake] = useState(100);
  const [opponentId, setOpponentId] = useState('');
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  const [showHelp, setShowHelp] = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const [skipRoundStep, setSkipRoundStep] = useState<0 | 1 | 2>(0);
  const [copied, setCopied] = useState(false);
  const [confirmFinishKey, setConfirmFinishKey] = useState<string | null>(null);
  const [groupScoreDraft, setGroupScoreDraft] = useState<{ questionId: string | null; deltas: Record<string, string> }>({ questionId: null, deltas: {} });
  const [groupScoreError, setGroupScoreError] = useState('');
  const [closedGroupDialogFor, setClosedGroupDialogFor] = useState<string | null>(null);
  const isHost = state.hostId === playerId;
  const question = getQuestion(state);
  const me = state.players.find((player) => player.id === playerId);
  const answeringPlayer = state.players.find((player) => player.id === state.buzz?.playerId);
  const mission = me ? state.missions[playerId] : undefined;
  const phase = state.phase;
  const groupDialogOpen = phase === 'groupScoring' && isHost && closedGroupDialogFor !== state.currentQuestionId;
  const defaultGroupDeltas = Object.fromEntries(state.players.map((player) => [player.id, '0']));
  const groupDeltas = groupScoreDraft.questionId === state.currentQuestionId ? groupScoreDraft.deltas : defaultGroupDeltas;
  const canBuzz = Boolean(me) && question?.kind !== 'noRisk' && question?.kind !== 'all' && (phase === 'buzzOpen' || (phase === 'reading' && !state.settings.falseStarts)) && !state.excludedPlayerIds.includes(playerId) && (!state.duel || [state.duel.challengerId, state.duel.opponentId].includes(playerId));
  const canSubmitOption = phase === 'answering' && question?.kind === 'choice' && state.buzz?.playerId === playerId && !state.buzz?.answer && status === 'online';
  const awaitingChoice = phase === 'answering' && question?.kind === 'choice' && !state.buzz?.answer;
  const clockOffsetRef = useRef(clockOffset);
  useEffect(() => {
    clockOffsetRef.current = clockOffset;
  }, [clockOffset]);
  const revealEnteredAtRef = useRef(0);
  const revealFallbackRef = useRef({ key: '', at: 0 });
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current);
  }, []);
  const finishScopeKey = `${phase}:${state.currentQuestionId ?? ''}`;
  const confirmFinish = confirmFinishKey === finishScopeKey;

  useEffect(() => {
    if (phase === 'answerReveal') revealEnteredAtRef.current = performance.now();
  }, [phase, state.currentQuestionId]);

  useEffect(() => {
    if (phase !== 'reading') return;
    const update = () => setNow(Date.now() + clockOffsetRef.current);
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [phase, state.currentQuestionId]);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key === 'Escape') { setShowHelp(false); setShowThemes(false); setSkipRoundStep(0); return; }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || showHelp || showThemes || skipRoundStep > 0) return;
      const tag = target?.tagName ?? '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || target?.isContentEditable) return;
      if (tag === 'BUTTON' && (event.code === 'Space' || event.key === 'Enter')) return;
      if (event.code === 'Space') {
        if (canBuzz && status === 'online') { event.preventDefault(); sendBuzz(); }
        return;
      }
      if (!isHost || status !== 'online') return;
      if (event.key === 'Enter' && phase === 'answerReveal' && performance.now() - revealEnteredAtRef.current > 800) { event.preventDefault(); send('next'); }
      if (event.key === '1' && phase === 'answering' && !awaitingChoice) { event.preventDefault(); send('verdict', { correct: false }); }
      if (event.key === '2' && phase === 'answering' && !awaitingChoice) { event.preventDefault(); send('verdict', { correct: true }); }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [awaitingChoice, canBuzz, isHost, phase, send, sendBuzz, showHelp, showThemes, skipRoundStep, status]);

  useEffect(() => {
    if (!isHost || status !== 'online') return;
    const timers: number[] = [];
    const serverNow = () => Date.now() + clockOffsetRef.current;
    if (phase === 'reading' && state.readingEndsAt) {
      timers.push(window.setTimeout(() => send('openBuzz'), Math.max(0, state.readingEndsAt - serverNow() + 30)));
    }
    if (phase === 'buzzOpen') {
      if (state.settings.buzzMode === 'randomEarly' && state.earlyBuzzPlayerIds.length > 0) {
        timers.push(window.setTimeout(() => send('resolveBuzz'), Math.max(0, 330 - (serverNow() - (state.buzzStartedAt ?? serverNow())))));
      }
      if (state.buzzEndsAt) {
        timers.push(window.setTimeout(() => send('reveal'), Math.max(0, state.buzzEndsAt - serverNow() + 30)));
      }
    }
    if (phase === 'questionPreview' && question?.kind === 'all' && state.buzzEndsAt) {
      timers.push(window.setTimeout(() => send('openBuzz'), Math.max(0, state.buzzEndsAt - serverNow() + 30)));
    }
    if (phase === 'answering') {
      const answerDeadline = state.buzzEndsAt ?? state.answerEndsAt;
      if (answerDeadline) timers.push(window.setTimeout(() => send('reveal'), Math.max(0, answerDeadline - serverNow() + 30)));
    }
    if (phase === 'final' && state.answerEndsAt) {
      timers.push(window.setTimeout(() => send('next'), Math.max(0, state.answerEndsAt - serverNow() + 30)));
    }
    if (phase === 'answerReveal' && !state.settings.manualAdvance) {
      const key = `${state.currentQuestionId ?? ''}:${state.revision}`;
      if (revealFallbackRef.current.key !== key) revealFallbackRef.current = { key, at: serverNow() + (state.settings.revealSeconds ?? 10) * 1000 };
      const deadline = state.revealEndsAt ?? revealFallbackRef.current.at;
      timers.push(window.setTimeout(() => send('next'), Math.max(0, deadline - serverNow() + 30)));
    }
    if (phase === 'blitz' && state.blitz?.startedAt) {
      timers.push(window.setTimeout(() => send('next'), Math.max(0, state.blitz.startedAt + 15000 - serverNow() + 30)));
    }
    return () => timers.forEach(window.clearTimeout);
  }, [isHost, status, phase, state.revision, state.currentQuestionId, state.readingEndsAt, state.answerEndsAt, state.revealEndsAt, state.buzzStartedAt, state.buzzEndsAt, question?.kind, state.settings.buzzMode, state.settings.manualAdvance, state.settings.revealSeconds, state.earlyBuzzPlayerIds.length, state.blitz?.startedAt, send]);

  if (phase === 'results') {
    const winners = [...state.players].sort((a, b) => b.score - a.score);
    return <div className="app-shell results-shell"><header className="topbar"><Brand /><div className="topbar-actions"><InterfaceThemeToggle compact /><span className="room-chip">КОМНАТА {code}</span></div></header><main className="results-main"><div className="eyebrow"><Sparkles /> ИГРА ЗАВЕРШЕНА</div><Trophy className="results-trophy" /><h1>{winners[0]?.name}<br /><em>забирает победу!</em></h1><p>Спасибо за игру. Главный приз — ещё один отличный вечер вместе.</p><div className="results-table">{winners.map((player, index) => <div key={player.id}><span>{index + 1}</span><b className="results-player-name"><AvatarView avatar={player.avatar} name={player.name} size={32} />{player.name}</b>{index === 0 && <Crown />}<strong>{player.score.toLocaleString('ru-RU')}</strong></div>)}</div><Link className="primary-button" to="/"><RotateCcw /> Сыграть ещё раз</Link></main></div>;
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
  const optionLetters = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З'];
  const finalEligible = state.players.filter((player) => state.settings.allPlayersFinal || player.score > 0);
  const canPlayFinal = phase !== 'final' || state.settings.allPlayersFinal || (me?.score ?? 0) > 0;
  const myAppeal = state.appeals.find((appeal) => appeal.playerId === playerId);
  const copyRoomCode = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  };
  const closeGroupDialog = () => setClosedGroupDialogFor(state.currentQuestionId);
  const submitGroupScores = () => {
    const deltas: Record<string, number> = {};
    for (const player of state.players) {
      const raw = groupDeltas[player.id] ?? '';
      const value = Number(raw);
      if (!raw.trim() || !Number.isInteger(value)) {
        setGroupScoreError('Для каждого игрока укажите целое число. Если счёт не меняется, впишите 0.');
        return;
      }
      deltas[player.id] = value;
    }
    setGroupScoreError('');
    if (send('scoreAll', { deltas })) closeGroupDialog();
  };

  const currentRound = state.pack.rounds[state.currentRoundIndex];
  const currentRoundLabel = phase === 'blitz' ? 'Блиц-раунд' : currentRound?.title ?? 'Текущий раунд';
  const nextRoundLabel = (() => {
    if (phase === 'blitz') {
      const finalRound = state.pack.rounds.find((round) => round.kind === 'final');
      return finalRound ? `«${finalRound.title}»` : 'итогам игры';
    }
    if (phase === 'final' || currentRound?.kind === 'final') return 'итогам игры';
    const nextStandard = state.pack.rounds.find((round, index) => index > state.currentRoundIndex && round.kind === 'standard');
    if (nextStandard) return `«${nextStandard.title}»`;
    if (state.features.blitz && state.blitz && state.blitz.index === 0 && state.blitz.startedAt === 0) return 'блиц-раунду';
    const finalRound = state.pack.rounds.find((round) => round.kind === 'final');
    return finalRound ? `«${finalRound.title}»` : 'итогам игры';
  })();

  return <div className="game-shell">
    <header className="topbar game-topbar"><Brand compact /><div className="game-round-label"><span>{state.pack.title}</span><b>{phase === 'blitz' ? 'Блиц-раунд' : state.pack.rounds[state.currentRoundIndex]?.title}</b></div><div className="topbar-actions"><InterfaceThemeToggle compact /><button className="room-code-button" onClick={copyRoomCode} aria-label="Скопировать код комнаты"><span>{code}</span><Copy />{copied && <small>Скопировано</small>}</button>{isHost && <span className="host-role-chip"><Crown /> Ведущий</span>}{state.features.jackpot && <span className="jackpot-chip"><Vault /> {state.jackpot}</span>}<ConnectionBadge status={status} /><button className="icon-control" onClick={() => setShowThemes(true)} aria-label="Показать все темы пакета" title="Показать все темы пакета"><BookOpen /></button><button className="icon-control" onClick={() => setShowHelp(true)} aria-label="Управление и правила"><Question /></button>{isHost && phase !== 'paused' && <button className="icon-control skip-round-trigger" onClick={() => setSkipRoundStep(1)} aria-label="Пропустить раунд" title="Пропустить раунд"><SkipForward /></button>}{isHost && <button className="icon-control" onClick={() => send('pause')} aria-label="Пауза"><Pause /></button>}</div></header>
    <Scoreboard state={state} playerId={playerId} onAdjust={(id, delta) => send('adjustScore', { playerId: id, delta })} />
    {phase !== 'paused' && <SoundPrankPanel state={state} clockOffset={clockOffset} canSetCost={state.hostId === playerId} onSetCost={(cost) => send('setPrankCost', { cost })} onPlay={(sound) => send('soundPrank', { sound })} />}
    <main className="game-main">
      {phase === 'board' && <GameBoard state={state} playerId={playerId} onSelect={(questionId) => send('select', { questionId })} />}

      {phase !== 'board' && questionTitle && <section className={`question-stage phase-${phase}`}>
        <div className="question-topline"><span>{phase === 'blitz' ? `БЛИЦ · ${Number(state.blitz?.index ?? 0) + 1} / ${state.blitz?.questions.length}` : question?.kind === 'auction' ? <><Gavel /> АУКЦИОН</> : question?.kind === 'cat' ? <><Cat /> КОТ В МЕШКЕ</> : question?.kind === 'choice' ? <><ListBullets /> ВАРИАНТЫ ОТВЕТА</> : question?.kind === 'noRisk' ? <><ShieldCheck /> БЕЗ РИСКА</> : question?.kind === 'all' ? <><UsersRound /> ВОПРОС ДЛЯ ВСЕХ</> : 'ВОПРОС'}</span>{question && <b>{question.price}</b>}</div>
        {state.duel && <div className="duel-banner"><Swords /> Дуэль: {state.players.find((p) => p.id === state.duel?.challengerId)?.name} против {state.players.find((p) => p.id === state.duel?.opponentId)?.name}<b>ставка {state.duel.stake}</b></div>}
        {phase === 'reading' && state.readingEndsAt && <PhaseTimer endsAt={state.readingEndsAt} duration={Math.max(1500, Math.min(30000, Math.ceil(questionTitle.length / state.settings.readingSpeed * 1000)))} clockOffset={clockOffset} label="Ведущий зачитывает вопрос" />}
        {phase === 'buzzOpen' && state.buzzEndsAt && <PhaseTimer endsAt={state.buzzEndsAt} duration={(question?.timerSeconds ?? state.settings.buzzSeconds) * 1000} clockOffset={clockOffset} label="Время на сигнал" signal />}
        {phase === 'blitz' && state.blitz?.startedAt && <PhaseTimer endsAt={state.blitz.startedAt + 15000} duration={15000} clockOffset={clockOffset} label="Время на письменный ответ" signal />}
        {phase === 'answering' && question?.kind === 'noRisk' && state.buzzEndsAt && <PhaseTimer endsAt={state.buzzEndsAt} duration={15000} clockOffset={clockOffset} label="Время на ответ · без риска" signal />}
        {phase === 'answering' && state.answerEndsAt && !(question?.kind === 'choice' && state.buzz?.answer) && <PhaseTimer endsAt={state.answerEndsAt} duration={(question?.timerSeconds ?? 25) * 1000} clockOffset={clockOffset} label={question?.kind === 'choice' ? 'Время на выбор варианта' : 'Время на ответ'} signal />}
        {phase === 'questionPreview' && question?.kind === 'all' && state.buzzEndsAt && <PhaseTimer endsAt={state.buzzEndsAt} duration={(question.timerSeconds ?? state.settings.buzzSeconds) * 1000} clockOffset={clockOffset} label="Время на ответы игроков" signal />}
        {phase === 'final' && state.answerEndsAt && <PhaseTimer endsAt={state.answerEndsAt} duration={(question?.timerSeconds ?? state.settings.buzzSeconds) * 1000} clockOffset={clockOffset} label="Время на финальный ответ" signal />}
        <h1 className="question-text">{visibleQuestionTitle}</h1>

        {phase === 'reading' && Boolean(me) && !state.settings.falseStarts && question?.kind !== 'noRisk' && <div className="buzz-zone reading-buzz"><p>Можно нажать раньше, если вы уже знаете ответ</p><button className={`buzz-button is-${buzzState}`} disabled={!canBuzz || buzzState === 'pending'} onClick={sendBuzz}><Radio /><strong>Я ЗНАЮ!</strong><small>ПРОБЕЛ</small></button></div>}
        {phase === 'buzzOpen' && <div className="buzz-zone"><p>{!me ? 'Ожидайте сигнал игрока' : state.duel && !canBuzz ? 'Сигнал доступен только участникам дуэли' : 'Кто знает ответ?'}</p>{Boolean(me) && <button className={`buzz-button is-${buzzState}`} disabled={!canBuzz || buzzState === 'pending'} onClick={sendBuzz}><span className="buzz-rings" /><Radio /><strong>{buzzState === 'pending' ? 'СИГНАЛ…' : buzzState === 'locked' ? 'ПРИНЯТО' : 'Я ЗНАЮ!'}</strong><small>{state.excludedPlayerIds.includes(playerId) ? 'Вы уже ответили' : 'НАЖМИТЕ ИЛИ ПРОБЕЛ'}</small></button>}</div>}

        {questionMedia && (!state.settings.partialImages || phase !== 'reading') && <MediaContent media={questionMedia} />}
        {questionMedia && state.settings.partialImages && phase === 'reading' && <div className="partial-media" style={{ clipPath: `inset(0 ${100 - readingProgress * 100}% 0 0)` }}><MediaContent media={questionMedia} /></div>}

        {isHost && question?.answerText && state.settings.showHostAnswers && !['answerReveal', 'groupScoring', 'blitz'].includes(phase) && (phase !== 'final' || state.settings.oralGame) && <div className="host-answer"><span>ОТВЕТ ДЛЯ ВЕДУЩЕГО</span><strong>{question.answerText}</strong></div>}

        {question?.kind === 'noRisk' && ['reading', 'buzzOpen', 'answering'].includes(phase) && <div className="no-risk-notice"><ShieldCheck /><div><strong>Вопрос без риска</strong><span>Верный ответ: +{question.price} · ошибка или пропуск:{'\u00A0'}0</span></div></div>}
        {question?.kind === 'all' && phase === 'questionPreview' && <div className="no-risk-notice all-question-notice"><UsersRound /><div><strong>Отвечают все игроки</strong><span>Ведущий выслушает ответы, покажет правильный и начислит каждому свои баллы.</span></div></div>}

        {question?.kind === 'choice' && question.options && ['reading', 'buzzOpen', 'answering'].includes(phase) && <div className="answer-options-wrap">
          <div className="answer-options" role="group" aria-label="Варианты ответа">
            {question.options.map((option, index) => {
              const selected = state.buzz?.answer === option;
              return <button type="button" key={`${option}-${index}`} className={`answer-option${selected ? ' is-selected' : ''}`} disabled={!canSubmitOption} onClick={() => send('submitAnswer', { value: option })}>
                <span className="option-letter">{optionLetters[index] ?? index + 1}</span><span className="option-label">{option}</span>{selected && <Check className="option-check" />}
              </button>;
            })}
          </div>
          {phase === 'answering' && <p className="options-hint">{state.buzz?.answer ? 'Вариант выбран. Ждём вердикт ведущего.' : canSubmitOption ? 'Выберите один из вариантов' : 'Отвечающий выбирает один из вариантов'}</p>}
        </div>}

        {['questionPreview', 'reading'].includes(phase) && question?.kind === 'normal' && Boolean(me) && state.features.duel && state.activePlayerId === playerId && !state.usedDuels.includes(playerId) && !state.duel && <div className="special-control"><div><Swords /><span><b>Вызвать на дуэль?</b><small>Только вы и соперник сможете отвечать.</small></span></div><select aria-label="Соперник для дуэли" value={opponentId} onChange={(event) => setOpponentId(event.target.value)}><option value="">Выберите соперника</option>{state.players.filter((player) => player.id !== playerId).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select><select aria-label="Ставка дуэли" value={stake} onChange={(event) => setStake(Number(event.target.value))}><option value={100}>100</option><option value={200}>200</option><option value={300}>300</option></select><button disabled={!opponentId} onClick={() => send('duel', { opponentId, stake })}>Вызвать</button></div>}

        {phase === 'questionPreview' && question && <>
          {question.kind === 'cat' && Boolean(me) && state.activePlayerId === playerId && <div className="special-control"><div><Cat /><span><b>Кому достанется вопрос?</b><small>Оставьте себе или передайте сопернику.</small></span></div><select aria-label="Передать кота" value={opponentId} onChange={(event) => setOpponentId(event.target.value)}><option value="">Оставить себе</option>{state.players.filter((player) => player.id !== playerId).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select><button disabled={!opponentId} onClick={() => send('passCat', { targetId: opponentId })}>Передать</button></div>}
          {question.kind === 'auction' && Boolean(me) && <div className="stake-control"><label>Ваша ставка<input type="number" min={1} max={Math.max(100, me?.score ?? 0)} value={stake} onChange={(event) => setStake(Number(event.target.value))} /></label><button onClick={() => send('placeStake', { stake })}>Принять ставку <span>{state.stakes[playerId] ? `Принято: ${state.stakes[playerId]}` : ''}</span></button></div>}
          {isHost && <button className="primary-button open-buzz" onClick={() => send('openBuzz')}><Radio /> {question.kind === 'normal' ? 'Открыть сигналы' : question.kind === 'all' ? 'Показать ответ и начислить баллы' : 'Открыть ответ'} {question.kind !== 'all' && <span>ПРОБЕЛ У ИГРОКОВ</span>}</button>}
          {!isHost && <div className="waiting-host"><span className="waiting-pulse" /> Ведущий открывает ответ</div>}
        </>}

        {phase === 'reading' && question?.kind === 'noRisk' && <div className="waiting-host"><span className="waiting-pulse" /> Вопрос без риска — ответит выбравший игрок</div>}
        {phase === 'reading' && question?.kind !== 'noRisk' && state.settings.falseStarts && <div className="waiting-host"><span className="waiting-pulse" /> Сигнал откроется после чтения</div>}
        {phase === 'reading' && isHost && question?.kind !== 'noRisk' && <div className="reading-host-controls"><button className="primary-button open-buzz" onClick={() => send('openBuzz', { force: true })}><Radio /> Открыть сигналы</button></div>}

        {phase === 'answering' && <div className="answering-panel"><div className="answering-player"><div className="answering-who">{answeringPlayer && <AvatarView avatar={answeringPlayer.avatar} name={answeringPlayer.name} size={58} />}<div><span className="live-dot" /><span>Отвечает</span><h2>{answeringPlayer?.name}</h2></div></div>{answeringPlayer?.id === playerId && <p>{question?.kind === 'choice' ? 'Ваш ответ! Выберите вариант выше.' : 'Ваш ответ! Скажите его вслух.'}{question?.kind === 'noRisk' && ' Ошибка не уменьшит счёт.'}</p>}{answeringPlayer?.isBot && state.buzz?.answer && <p className="bot-answer"><span>Ответ бота</span><strong>«{state.buzz.answer}»</strong></p>}{!answeringPlayer?.isBot && question?.kind === 'choice' && state.buzz?.answer && <p className="bot-answer"><span>Выбранный вариант</span><strong>«{state.buzz.answer}»</strong></p>}</div>{isHost ? <div className="verdict-controls"><span>{awaitingChoice ? 'Ждём выбора варианта' : 'Вердикт ведущего'}</span><div><button className="wrong" disabled={awaitingChoice} onClick={() => send('verdict', { correct: false })}><X /> Неверно <kbd>1</kbd></button><button className="correct" disabled={awaitingChoice} onClick={() => send('verdict', { correct: true })}><Check /> Верно <kbd>2</kbd></button></div></div> : <span className="host-thinking">Ведущий оценивает ответ…</span>}</div>}

        {['answerReveal', 'groupScoring'].includes(phase) && question && <div className="answer-reveal">
          <span><Check /> ПРАВИЛЬНЫЙ ОТВЕТ</span><h2 className="answer-text">{question.answerText}</h2>{question.answerMedia && <MediaContent media={question.answerMedia} answer />}
          {phase === 'answerReveal' && !state.settings.manualAdvance && state.revealEndsAt && <PhaseTimer endsAt={state.revealEndsAt} duration={(state.settings.revealSeconds ?? 10) * 1000} clockOffset={clockOffset} label="Возврат к табло" />}
          {phase === 'answerReveal' && (isHost ? <><button className="primary-button" onClick={() => send('next')}>К табло <ArrowRight /></button>{state.canUndoVerdict && <button className="undo-button" onClick={() => send('undoVerdict')}><RotateCcw /> Отменить последний вердикт</button>}</> : <p>{!state.settings.manualAdvance && state.revealEndsAt ? 'Возврат к табло по таймеру…' : 'Ведущий возвращается к табло…'}</p>)}
          {phase === 'groupScoring' && (isHost ? <button className="primary-button" onClick={() => setClosedGroupDialogFor(null)}><UsersRound /> Начислить баллы игрокам</button> : <p>Ведущий начисляет баллы за общий вопрос…</p>)}
        </div>}

        {phase === 'answerReveal' && state.settings.appeals && <div className="appeals-panel">{isHost ? <><span>Апелляции игроков</span>{state.appeals.length ? state.appeals.map((appeal) => <b key={appeal.playerId}>{state.players.find((player) => player.id === appeal.playerId)?.name}: {appeal.choice === 'for' ? 'за ответ' : 'против'}</b>) : <small>Пока нет апелляций</small>}</> : <><span>Не согласны с вердиктом?</span><button className={myAppeal?.choice === 'for' ? 'selected' : ''} onClick={() => send('appeal', { choice: 'for' })}>Засчитать ответ</button><button className={myAppeal?.choice === 'against' ? 'selected' : ''} onClick={() => send('appeal', { choice: 'against' })}>Ответ неверный</button></>}</div>}

        {(isWritten || phase === 'final') && <>
          {phase === 'final' && Boolean(me) && canPlayFinal && <div className="stake-control final-stake"><label>Ваша ставка<input type="number" min={1} max={Math.max(100, me?.score ?? 0)} value={stake} onChange={(event) => setStake(Number(event.target.value))} /></label><button onClick={() => send('placeStake', { stake })}>Принять <span>{state.stakes[playerId] ? `Ставка: ${state.stakes[playerId]}` : ''}</span></button></div>}
          {isWritten && Boolean(me) && canPlayFinal && <WrittenAnswerForm onSubmit={(value) => send('submitWritten', { value })} disabled={hasWritten} />}
          {phase === 'final' && state.settings.oralGame && Boolean(me) && canPlayFinal && <div className="oral-answer-hint"><Radio /><div><b>Скажите ответ вслух</b><span>Ведущий оценит ответ и применит вашу ставку.</span></div>{state.oralFinalVerdicts[playerId] !== undefined && <strong className={state.oralFinalVerdicts[playerId] ? 'is-correct' : 'is-wrong'}>{state.oralFinalVerdicts[playerId] ? 'Засчитано' : 'Не засчитано'}</strong>}</div>}
          {Boolean(me) && !canPlayFinal && <p className="waiting-host">В финал проходят игроки с положительным счётом.</p>}
          {isHost && phase === 'final' && state.settings.oralGame && <div className="oral-final-verdicts"><span>Вердикты ведущего</span>{finalEligible.map((player) => <div className="oral-final-player" key={player.id}><span><b>{player.name}</b><small>Ставка: {state.stakes[player.id] ?? (player.score > 0 ? player.score : 100)}</small></span><div><button className={`wrong ${state.oralFinalVerdicts[player.id] === false ? 'selected' : ''}`} onClick={() => send('finalVerdict', { playerId: player.id, correct: false })}><X /> Неверно</button><button className={`correct ${state.oralFinalVerdicts[player.id] === true ? 'selected' : ''}`} onClick={() => send('finalVerdict', { playerId: player.id, correct: true })}><Check /> Верно</button></div></div>)}</div>}
          {isHost && <div className="host-written-controls"><span>Ответили: {phase === 'blitz' ? state.answerCounts?.blitz ?? Object.keys(state.blitz?.answers ?? {}).length : state.answerCounts?.final ?? (state.settings.oralGame ? Object.keys(state.oralFinalVerdicts).length : Object.keys(state.finalAnswers).length)} / {phase === 'final' ? finalEligible.length : state.players.length}</span><button className="primary-button" onClick={() => { if (phase !== 'final' || confirmFinish) { setConfirmFinishKey(null); send('next'); } else { setConfirmFinishKey(finishScopeKey); if (finishTimerRef.current) window.clearTimeout(finishTimerRef.current); finishTimerRef.current = window.setTimeout(() => setConfirmFinishKey(null), 3000); } }}>{phase === 'final' ? (confirmFinish ? 'Подтвердить итоги?' : 'Подвести итоги') : 'Следующий вопрос'} <ArrowRight /></button></div>}
        </>}

        {isHost && ['questionPreview', 'reading', 'buzzOpen', 'answering'].includes(phase) && <button className="reveal-link" onClick={() => send('reveal')}>{question?.kind === 'noRisk' ? 'Показать ответ без потери очков' : question?.kind === 'all' ? 'Показать ответ и начислить баллы' : 'Пропустить и показать ответ'}</button>}
      </section>}

      {mission && <aside className={`mission-card ${mission.completed ? 'completed' : ''}`}><Target /><div><span>ВАША ТАЙНАЯ МИССИЯ</span><b>{mission.title}</b><p>{mission.description}</p></div><strong>{mission.completed ? '+300' : `${mission.progress} / ${mission.id === 'two-themes' ? 2 : 1}`}</strong></aside>}
      {me && state.features.streak && (state.streaks[playerId] ?? 0) > 1 && <aside className="streak-chip"><Flame /> Серия: {state.streaks[playerId]}</aside>}
    </main>

    {groupDialogOpen && question?.kind === 'all' && <GroupScoreDialog
      players={state.players}
      nominal={question.price}
      values={groupDeltas}
      error={groupScoreError}
      disabled={status !== 'online'}
      onChange={(id, value) => setGroupScoreDraft((current) => ({
        questionId: state.currentQuestionId,
        deltas: { ...(current.questionId === state.currentQuestionId ? current.deltas : defaultGroupDeltas), [id]: value },
      }))}
      onClose={closeGroupDialog}
      onSubmit={submitGroupScores}
    />}
    {showHelp && (
      <div className="game-help-backdrop" onClick={() => setShowHelp(false)}>
        <section className="game-help" role="dialog" aria-modal="true" aria-labelledby="game-help-title" onClick={(event) => event.stopPropagation()}>
          <button className="help-close icon-control" autoFocus onClick={() => setShowHelp(false)} aria-label="Закрыть справку"><X /></button>
          <span className="eyebrow"><Question /> БЫСТРАЯ СПРАВКА</span>
          <h2 id="game-help-title">Играйте, не отвлекаясь</h2>
          <div className="help-shortcuts">
            <div><kbd>Пробел</kbd><span><b>Сигнал «Я знаю»</b><small>Работает, когда ответы открыты</small></span></div>
            {isHost && <>
              <div><kbd>1</kbd><span><b>Ответ неверный</b><small>Во время оценки ответа</small></span></div>
              <div><kbd>2</kbd><span><b>Ответ верный</b><small>Во время оценки ответа</small></span></div>
              <div><kbd>Enter</kbd><span><b>Вернуться к табло</b><small>После показа ответа</small></span></div>
            </>}
          </div>
          <div className="help-prank-note"><Sparkles /><p><b>Звуковой розыгрыш</b>Мемные звуки слышат все. Общая цена задаётся ведущим (по умолчанию 50 очков) и делится между всеми игроками. Перезарядка каждой кнопки — 300 секунд.</p></div>
          <button className="primary-button" onClick={() => setShowHelp(false)}>Понятно, к игре <ArrowRight /></button>
        </section>
      </div>
    )}
    {isHost && skipRoundStep > 0 && (
      <div className="game-help-backdrop" onClick={() => setSkipRoundStep(0)}>
        <section className="skip-round-dialog" role="dialog" aria-modal="true" aria-labelledby="skip-round-title" onClick={(event) => event.stopPropagation()}>
          <button className="help-close icon-control" autoFocus onClick={() => setSkipRoundStep(0)} aria-label="Закрыть предупреждение"><X /></button>
          <span className="eyebrow skip-round-eyebrow"><Warning /> {skipRoundStep === 1 ? 'ПРЕДУПРЕЖДЕНИЕ' : 'ПОВТОРНОЕ ПОДТВЕРЖДЕНИЕ'}</span>
          <h2 id="skip-round-title">{skipRoundStep === 1 ? 'Пропустить текущий раунд?' : 'Точно пропустить раунд?'}</h2>
          {skipRoundStep === 1 ? (
            <p>Все оставшиеся вопросы раунда <strong>«{currentRoundLabel}»</strong> будут пропущены без начисления очков. Игра сразу перейдёт к {nextRoundLabel}. Это действие нельзя отменить.</p>
          ) : (
            <p>Подтвердите ещё раз: раунд <strong>«{currentRoundLabel}»</strong> завершится немедленно, и игра перейдёт к {nextRoundLabel}.</p>
          )}
          <div className="skip-round-actions">
            <button type="button" className="secondary-button" onClick={() => setSkipRoundStep(0)}>Отмена</button>
            {skipRoundStep === 1 ? (
              <button type="button" className="danger-button" onClick={() => setSkipRoundStep(2)}><Warning /> Да, продолжить</button>
            ) : (
              <button type="button" className="danger-button" onClick={() => { send('skipRound'); setSkipRoundStep(0); }}><SkipForward /> Подтвердить пропуск</button>
            )}
          </div>
        </section>
      </div>
    )}
    {showThemes && <ThemesModal pack={state.pack} currentRoundIndex={state.currentRoundIndex} onClose={() => setShowThemes(false)} />}
    {phase === 'paused' && <div className="pause-overlay"><Pause /><h1>Пауза</h1><p>Игра остановлена ведущим.</p>{isHost && <button className="primary-button" onClick={() => send('resume')}><Play /> Продолжить</button>}</div>}
    <div className="game-trust"><ShieldCheck /> Первый сигнал фиксируется на сервере</div>
  </div>;
}
