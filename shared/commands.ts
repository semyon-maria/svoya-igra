interface CommandBase {
  actorId: string;
  actionId: string;
}

export type GameCommand =
  | (CommandBase & { type: 'start' })
  | (CommandBase & { type: 'select'; questionId: string })
  | (CommandBase & { type: 'openBuzz'; force?: boolean })
  | (CommandBase & { type: 'buzz'; receivedAt: number })
  | (CommandBase & { type: 'verdict'; correct: boolean })
  | (CommandBase & { type: 'submitAnswer'; value: string })
  | (CommandBase & { type: 'finalVerdict'; playerId: string; correct: boolean })
  | (CommandBase & { type: 'reveal' })
  | (CommandBase & { type: 'next' })
  | (CommandBase & { type: 'pause' })
  | (CommandBase & { type: 'resume' })
  | (CommandBase & { type: 'skip' })
  | (CommandBase & { type: 'skipRound' })
  | (CommandBase & { type: 'adjustScore'; playerId: string; delta: number })
  | (CommandBase & { type: 'setAvatar'; avatar: string })
  | (CommandBase & { type: 'scoreAll'; deltas: Record<string, number> })
  | (CommandBase & { type: 'undoVerdict' })
  | (CommandBase & { type: 'duel'; opponentId: string; stake: 100 | 200 | 300 })
  | (CommandBase & { type: 'placeStake'; stake: number })
  | (CommandBase & { type: 'passCat'; targetId: string })
  | (CommandBase & { type: 'submitWritten'; value: string; receivedAt: number })
  | (CommandBase & { type: 'resolveBuzz' })
  | (CommandBase & { type: 'appeal'; choice: 'for' | 'against' })
  | (CommandBase & { type: 'soundPrank'; sound: import('./pranks').PrankSound })
  | (CommandBase & { type: 'setPrankCost'; cost: number });
