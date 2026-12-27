import { useEffect, useRef } from 'react';
import type { GameState, PlayerState } from '../../shared/game';
import type { ConnectionStatus } from './roomClient';

type Send = (type: string, payload?: Record<string, unknown>) => string | null;

interface BotTask {
  botId: string;
  action: 'buzz' | 'placeStake' | 'submitWritten';
  delayMs: number;
  stillValid: (state: GameState) => boolean;
}

function delay(index: number): number {
  return 900 + Math.random() * 1200 + index * 120;
}

export function useBots(state: GameState | null, playerId: string, send: Send, status: ConnectionStatus = 'online'): void {
  const isHost = state?.hostId === playerId;
  const phase = state?.phase;
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const prevWindowKeyRef = useRef('');
  const latestRef = useRef({ state, playerId, send, status, isHost });
  useEffect(() => {
    latestRef.current = { state, playerId, send, status, isHost };
  }, [state, playerId, send, status, isHost]);

  const windowKey = `${phase ?? 'none'}:${state?.currentQuestionId ?? ''}:${state?.blitz?.index ?? 0}:${state?.blitz?.startedAt ?? 0}:${playerId}:${isHost}:${status === 'online'}`;

  const clearAllTimers = () => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
  };

  useEffect(() => () => clearAllTimers(), []);

  useEffect(() => {
    if (prevWindowKeyRef.current !== windowKey) {
      clearAllTimers();
      prevWindowKeyRef.current = windowKey;
    }
    if (!state || !isHost || status !== 'online' || !phase || ['lobby', 'roundIntro', 'results', 'paused'].includes(phase)) {
      clearAllTimers();
      return;
    }

    const tasks = new Map<string, BotTask>();
    const bots = state.players.filter((player): player is PlayerState & { isBot: true } => player.isBot === true);
    const findQuestion = (target: GameState) => target.pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
      .find((item) => item.id === target.currentQuestionId);

    if (phase === 'buzzOpen' || (phase === 'reading' && !state.settings.falseStarts)) {
      bots.filter((bot, index) => !state.excludedPlayerIds.includes(bot.id)
        && (!state.duel || [state.duel.challengerId, state.duel.opponentId].includes(bot.id))
        && (index === 0 || Math.random() <= (bot.botSkill ?? 0.65)))
        .forEach((bot, index) => {
          tasks.set(`${windowKey}:${bot.id}:buzz`, {
            botId: bot.id, action: 'buzz', delayMs: delay(index),
            stillValid: (target) => (target.phase === 'buzzOpen' || (target.phase === 'reading' && !target.settings.falseStarts))
              && findQuestion(target)?.kind !== 'noRisk'
              && !target.excludedPlayerIds.includes(bot.id)
              && (!target.duel || [target.duel.challengerId, target.duel.opponentId].includes(bot.id)),
          });
        });
    }

    if (phase === 'questionPreview') {
      bots.filter((bot) => !state.stakes[bot.id]).forEach((bot, index) => {
        tasks.set(`${windowKey}:${bot.id}:placeStake`, {
          botId: bot.id, action: 'placeStake', delayMs: delay(index),
          stillValid: (target) => target.phase === 'questionPreview'
            && findQuestion(target)?.kind === 'auction' && !target.stakes[bot.id],
        });
      });
    }

    if (phase === 'blitz') {
      const submitted = state.submittedPlayerIds?.blitz ?? Object.keys(state.blitz?.answers ?? {});
      bots.filter((bot) => !submitted.includes(bot.id)).forEach((bot, index) => {
        tasks.set(`${windowKey}:${bot.id}:submitWritten`, {
          botId: bot.id, action: 'submitWritten', delayMs: delay(index),
          stillValid: (target) => target.phase === 'blitz'
            && !(target.submittedPlayerIds?.blitz ?? Object.keys(target.blitz?.answers ?? {})).includes(bot.id),
        });
      });
    }

    if (phase === 'final') {
      const submitted = state.submittedPlayerIds?.final ?? Object.keys(state.finalAnswers);
      bots.filter((bot) => state.settings.allPlayersFinal || bot.score > 0).forEach((bot, index) => {
        if (!state.stakes[bot.id]) {
          tasks.set(`${windowKey}:${bot.id}:placeStake`, {
            botId: bot.id, action: 'placeStake', delayMs: delay(index),
            stillValid: (target) => target.phase === 'final' && !target.stakes[bot.id]
              && (target.settings.allPlayersFinal || (target.players.find((p) => p.id === bot.id)?.score ?? 0) > 0),
          });
        }
        if (!state.settings.oralGame && !submitted.includes(bot.id)) {
          tasks.set(`${windowKey}:${bot.id}:submitWritten`, {
            botId: bot.id, action: 'submitWritten', delayMs: delay(index + 1),
            stillValid: (target) => target.phase === 'final' && !target.settings.oralGame
              && !(target.submittedPlayerIds?.final ?? Object.keys(target.finalAnswers)).includes(bot.id),
          });
        }
      });
    }

    // Отменяем только задачи, которые перестали быть актуальными — остальные таймеры живут своё время.
    for (const [key, timer] of timersRef.current) {
      if (!tasks.has(key)) {
        clearTimeout(timer);
        timersRef.current.delete(key);
      }
    }
    for (const [key, task] of tasks) {
      if (timersRef.current.has(key)) continue;
      const timer = setTimeout(() => {
        timersRef.current.delete(key);
        const current = latestRef.current;
        if (!current.isHost || current.status !== 'online' || !current.state || current.state.hostId !== current.playerId) return;
        if (task.stillValid(current.state)) current.send('bot', { playerId: task.botId, action: task.action });
      }, task.delayMs);
      timersRef.current.set(key, timer);
    }
  }, [state, isHost, phase, send, status, windowKey]);
}
