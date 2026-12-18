export function applyStreak(base: number, previousStreak: number): number {
  if (base <= 0) return base;
  const multiplier = previousStreak >= 3 ? 1.5 : previousStreak === 2 ? 1.25 : 1;
  return Math.round(base * multiplier);
}

export function resolveDuel(
  firstScore: number,
  secondScore: number,
  stake: number,
  winner: 'a' | 'b' | null,
): { a: number; b: number } {
  if (winner === 'a') return { a: firstScore + stake, b: secondScore - stake };
  if (winner === 'b') return { a: firstScore - stake, b: secondScore + stake };
  return { a: firstScore, b: secondScore };
}

export function scoreBlitzAnswer(correct: boolean, elapsedMs: number, durationMs: number): number {
  if (!correct) return 0;
  const ratio = Math.max(0, Math.min(1, elapsedMs / durationMs));
  return 200 + Math.round(100 * (1 - ratio));
}

export function addJackpotPenalty(bank: number, penalty: number): number {
  return Math.min(1500, bank + Math.floor(Math.abs(penalty) / 2));
}
