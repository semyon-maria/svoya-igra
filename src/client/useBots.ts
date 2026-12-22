import { useEffect } from 'react';
import type { GameState, PlayerState } from '../../shared/game';
import type { ConnectionStatus } from './roomClient';

type Send = (type: string, payload?: Record<string, unknown>) => string | null;

function delay(index: number): number {
  return 900 + Math.random() * 1200 + index * 120;
}

export function useBots(state: GameState | null, playerId: string, send: Send, status: ConnectionStatus = 'online'): void {
  const isHost = state?.hostId === playerId;
  const phase = state?.phase;

  useEffect(() => {
    if (!state || !isHost || status !== 'online' || !phase || ['lobby', 'results', 'paused'].includes(phase)) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const bots = state.players.filter((player): player is PlayerState & { isBot: true } => player.isBot === true);
    const schedule = (bot: PlayerState, index: number, action: 'buzz' | 'placeStake' | 'submitWritten') => {
      timers.push(setTimeout(() => send('bot', { playerId: bot.id, action }), delay(index)));
    };

    const currentKind = state.pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
      .find((item) => item.id === state.currentQuestionId)?.kind;
    if (currentKind !== 'noRisk' && (phase === 'buzzOpen' || (phase === 'reading' && !state.settings.falseStarts))) {
      bots.filter((bot, index) => !state.excludedPlayerIds.includes(bot.id)
        && (!state.duel || [state.duel.challengerId, state.duel.opponentId].includes(bot.id))
        && (index === 0 || Math.random() <= (bot.botSkill ?? 0.65)))
        .forEach((bot, index) => schedule(bot, index, 'buzz'));
    }

    if (phase === 'questionPreview') {
      const question = state.pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
        .find((item) => item.id === state.currentQuestionId);
      if (question?.kind === 'auction') bots.filter((bot) => !state.stakes[bot.id])
        .forEach((bot, index) => schedule(bot, index, 'placeStake'));
    }

    if (phase === 'blitz') {
      const submitted = state.submittedPlayerIds?.blitz ?? Object.keys(state.blitz?.answers ?? {});
      bots.filter((bot) => !submitted.includes(bot.id))
        .forEach((bot, index) => schedule(bot, index, 'submitWritten'));
    }

    if (phase === 'final') {
      const submitted = state.submittedPlayerIds?.final ?? Object.keys(state.finalAnswers);
      bots.filter((bot) => state.settings.allPlayersFinal || bot.score > 0).forEach((bot, index) => {
        if (!state.stakes[bot.id]) schedule(bot, index, 'placeStake');
        if (!state.settings.oralGame && !submitted.includes(bot.id)) schedule(bot, index + 1, 'submitWritten');
      });
    }

    return () => timers.forEach(clearTimeout);
  }, [state, isHost, phase, send, status]);
}
