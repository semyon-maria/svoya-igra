import { blitzBank, type BlitzQuestion } from './blitzBank';
import { chooseBlitzAnswer } from './bots';
import type { GameCommand } from './commands';
import { advanceMission, createMission, type Mission, type MissionId } from './missions';
import { validatePack } from './pack';
import { addJackpotPenalty, applyStreak, resolveDuel, scoreBlitzAnswer } from './scoring';
import { normalizeAnswer } from './text';
import { isValidAvatar } from './avatars';
import { defaultRoomSettings, type FeatureSettings, type GamePack, type Question, type RoomSettings } from './types';
import { DEFAULT_PRANK_COST, PRANK_COOLDOWN_MS, type PrankSound } from './pranks';

export type GamePhase =
  | 'lobby'
  | 'roundIntro'
  | 'board'
  | 'questionPreview'
  | 'reading'
  | 'buzzOpen'
  | 'answering'
  | 'answerReveal'
  | 'groupScoring'
  | 'blitz'
  | 'final'
  | 'results'
  | 'paused';

export const ROUND_INTRO_DURATION_MS = 30_000;

export interface PlayerState {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  isBot?: boolean;
  botSkill?: number;
  avatar?: string;
}

export interface WrittenAnswer {
  value: string;
  receivedAt: number;
}

export interface BlitzState {
  questions: BlitzQuestion[];
  index: number;
  startedAt: number;
  answers: Record<string, WrittenAnswer>;
}

export interface DuelState {
  challengerId: string;
  opponentId: string;
  stake: 100 | 200 | 300;
  attempts: number;
}

export interface SoundPrankState {
  id: string;
  sound: PrankSound;
  initiatedBy: string;
  createdAt: number;
  contributions: Record<string, number>;
}

interface VerdictSnapshot {
  players: PlayerState[];
  questionId: string;
  questionPlayed: boolean;
  missions: Record<string, Mission>;
  streaks: Record<string, number>;
  jackpot: number;
  activePlayerId: string;
  excludedPlayerIds: string[];
  buzz: GameState['buzz'];
  duel?: DuelState;
}

export interface GameState {
  revision: number;
  phase: GamePhase;
  pausedFrom?: Exclude<GamePhase, 'paused'>;
  hostId: string;
  activePlayerId: string;
  players: PlayerState[];
  pack: GamePack;
  features: FeatureSettings;
  settings: RoomSettings;
  currentRoundIndex: number;
  currentQuestionId: string | null;
  readingEndsAt: number | null;
  buzzStartedAt: number | null;
  buzzEndsAt: number | null;
  answerEndsAt: number | null;
  revealEndsAt: number | null;
  roundIntroEndsAt: number | null;
  earlyBuzzPlayerIds: string[];
  appeals: Array<{ playerId: string; choice: 'for' | 'against' }>;
  buzz: { playerId: string; receivedAt: number; answer?: string } | null;
  excludedPlayerIds: string[];
  forcedPlayerId: string | null;
  processedActionIds: string[];
  streaks: Record<string, number>;
  missions: Record<string, Mission>;
  usedDuels: string[];
  duel: DuelState | null;
  stakes: Record<string, number>;
  goldenQuestionId: string | null;
  jackpot: number;
  blitz: BlitzState | null;
  finalAnswers: Record<string, WrittenAnswer>;
  oralFinalVerdicts: Record<string, boolean>;
  lastSoundPrank: SoundPrankState | null;
  prankCooldowns?: Partial<Record<PrankSound, number>>;
  pausedTiming: {
    readingRemaining: number | null;
    buzzRemaining: number | null;
    answerRemaining: number | null;
    revealRemaining?: number | null;
    blitzRemaining: number | null;
  } | null;
  answerCounts?: { blitz: number; final: number };
  submittedPlayerIds?: { blitz: string[]; final: string[] };
  canUndoVerdict?: boolean;
  lastVerdict: VerdictSnapshot | null;
  log: string[];
}

export interface BuzzResult {
  state: GameState;
  accepted: boolean;
  receivedAt?: number;
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function chooseGoldenQuestion(pack: GamePack, seed: number, enabled: boolean): string | null {
  if (!enabled) return null;
  const standardRounds = pack.rounds.filter((round) => round.kind === 'standard');
  const lastRound = standardRounds.at(-1);
  if (!lastRound) return null;
  const questions = lastRound.themes.flatMap((theme) => theme.questions)
    .filter((question) => question.kind === 'normal');
  const secondHalf = questions.slice(Math.floor(questions.length / 2));
  if (!secondHalf.length) return null;
  const index = Math.floor(seededRandom(seed)() * secondHalf.length);
  return secondHalf[index]?.id ?? null;
}

function assignMissions(playerIds: string[], seed: number, enabled: boolean): Record<string, Mission> {
  if (!enabled) return {};
  const ids: MissionId[] = ['two-themes', 'after-error', 'high-value'];
  return Object.fromEntries(playerIds.map((playerId, index) => [
    playerId,
    createMission(ids[(index + seed) % ids.length] ?? 'two-themes'),
  ]));
}

function createBlitz(seed: number, enabled: boolean): BlitzState | null {
  if (!enabled) return null;
  const random = seededRandom(seed + 91);
  const questions = [...blitzBank];
  for (let index = questions.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [questions[index], questions[other]] = [questions[other]!, questions[index]!];
  }
  return { questions: questions.slice(0, 5), index: 0, startedAt: 0, answers: {} };
}

export function createGame(
  sourcePack: GamePack,
  playerIds: string[],
  features: FeatureSettings,
  seed: number,
  hostId = playerIds[0] ?? 'host',
  settings: RoomSettings = defaultRoomSettings,
): GameState {
  const pack = structuredClone(validatePack(sourcePack));
  const firstPlayer = playerIds[0] ?? hostId;
  return {
    revision: 0,
    phase: 'lobby',
    hostId,
    activePlayerId: firstPlayer,
    players: playerIds.map((id) => ({ id, name: id, score: 0, connected: true })),
    pack,
    features: { ...features },
    settings: { ...settings },
    currentRoundIndex: 0,
    currentQuestionId: null,
    readingEndsAt: null,
    buzzStartedAt: null,
    buzzEndsAt: null,
    answerEndsAt: null,
    revealEndsAt: null,
    roundIntroEndsAt: null,
    earlyBuzzPlayerIds: [],
    appeals: [],
    buzz: null,
    excludedPlayerIds: [],
    forcedPlayerId: null,
    processedActionIds: [],
    streaks: Object.fromEntries(playerIds.map((id) => [id, 0])),
    missions: assignMissions(playerIds, seed, features.missions),
    usedDuels: [],
    duel: null,
    stakes: {},
    goldenQuestionId: chooseGoldenQuestion(pack, seed, features.jackpot),
    jackpot: 0,
    blitz: createBlitz(seed, features.blitz),
    finalAnswers: {},
    oralFinalVerdicts: {},
    lastSoundPrank: null,
    prankCooldowns: {},
    pausedTiming: null,
    lastVerdict: null,
    log: [],
  };
}

function changed(state: GameState, actionId: string, changes: Partial<GameState>): GameState {
  return {
    ...state,
    ...changes,
    revision: state.revision + 1,
    processedActionIds: [...state.processedActionIds, actionId].slice(-500),
  };
}

function findQuestion(state: GameState, questionId: string): {
  question: Question;
  themeId: string;
  roundIndex: number;
} | null {
  for (let roundIndex = 0; roundIndex < state.pack.rounds.length; roundIndex += 1) {
    const round = state.pack.rounds[roundIndex]!;
    for (const theme of round.themes) {
      const question = theme.questions.find((item) => item.id === questionId);
      if (question) return { question, themeId: theme.id, roundIndex };
    }
  }
  return null;
}

function currentQuestion(state: GameState): Question | null {
  return state.currentQuestionId ? findQuestion(state, state.currentQuestionId)?.question ?? null : null;
}

function readingDuration(question: Question, settings: RoomSettings): number {
  const calculated = Math.ceil(question.questionText.length / settings.readingSpeed * 1000);
  return Math.max(1500, Math.min(30000, calculated));
}

type QuestionTimers = Pick<GameState, 'readingEndsAt' | 'buzzStartedAt' | 'buzzEndsAt' | 'earlyBuzzPlayerIds' | 'answerEndsAt' | 'revealEndsAt'>;

function clearQuestionTimers(): QuestionTimers {
  return { readingEndsAt: null, buzzStartedAt: null, buzzEndsAt: null, earlyBuzzPlayerIds: [], answerEndsAt: null, revealEndsAt: null };
}

function openQuestionTimers(settings: RoomSettings, timerSeconds?: number): QuestionTimers {
  const openedAt = Date.now();
  return {
    readingEndsAt: null,
    buzzStartedAt: openedAt,
    buzzEndsAt: openedAt + (timerSeconds ?? settings.buzzSeconds) * 1000,
    earlyBuzzPlayerIds: [],
    answerEndsAt: null,
    revealEndsAt: null,
  };
}

export function revealDuration(settings: RoomSettings): number {
  return (settings.revealSeconds ?? 10) * 1000;
}

function revealTimer(state: GameState): number | null {
  return state.settings.manualAdvance ? null : Date.now() + revealDuration(state.settings);
}

function answerTimer(state: GameState): number | null {
  const question = currentQuestion(state);
  if (question?.timerSeconds !== undefined) return Date.now() + question.timerSeconds * 1000;
  return question?.kind === 'choice' ? Date.now() + 25_000 : null;
}

export function normalizeGameState(state: GameState): GameState {
  return {
    ...state,
    settings: { ...defaultRoomSettings, ...state.settings },
    readingEndsAt: state.readingEndsAt ?? null,
    buzzStartedAt: state.buzzStartedAt ?? null,
    buzzEndsAt: state.buzzEndsAt ?? null,
    answerEndsAt: state.answerEndsAt ?? null,
    revealEndsAt: state.revealEndsAt ?? null,
    roundIntroEndsAt: state.roundIntroEndsAt ?? null,
    earlyBuzzPlayerIds: state.earlyBuzzPlayerIds ?? [],
    appeals: state.appeals ?? [],
    oralFinalVerdicts: state.oralFinalVerdicts ?? {},
    lastSoundPrank: state.lastSoundPrank ?? null,
    prankCooldowns: state.prankCooldowns ?? (state.lastSoundPrank ? { [state.lastSoundPrank.sound]: state.lastSoundPrank.createdAt } : {}),
    pausedTiming: state.pausedTiming ?? null,
  };
}

function setQuestionPlayed(pack: GamePack, questionId: string, played: boolean): GamePack {
  return {
    ...pack,
    rounds: pack.rounds.map((round) => ({
      ...round,
      themes: round.themes.map((theme) => ({
        ...theme,
        questions: theme.questions.map((question) => question.id === questionId ? { ...question, played } : question),
      })),
    })),
  };
}

function markPlayed(state: GameState, questionId: string): GamePack {
  return setQuestionPlayed(state.pack, questionId, true);
}

function setScore(players: PlayerState[], playerId: string, score: number): PlayerState[] {
  return players.map((player) => player.id === playerId ? { ...player, score } : player);
}

function snapshot(state: GameState): VerdictSnapshot {
  return {
    players: structuredClone(state.players),
    questionId: state.currentQuestionId ?? '',
    questionPlayed: currentQuestion(state)?.played ?? false,
    missions: structuredClone(state.missions),
    streaks: { ...state.streaks },
    jackpot: state.jackpot,
    activePlayerId: state.activePlayerId,
    excludedPlayerIds: [...state.excludedPlayerIds],
    buzz: state.buzz ? { ...state.buzz } : null,
    ...(state.duel ? { duel: { ...state.duel } } : {}),
  };
}

export function buzz(state: GameState, playerId: string, actionId: string, receivedAt: number): BuzzResult {
  if (state.processedActionIds.includes(actionId)) return { state, accepted: false };
  const playerExists = state.players.some((player) => player.id === playerId);
  const duelAllows = !state.duel || [state.duel.challengerId, state.duel.opponentId].includes(playerId);
  const questionKind = currentQuestion(state)?.kind;
  const readingAllowed = state.phase === 'reading' && questionKind !== 'noRisk' && (questionKind === 'normal' || questionKind === 'choice') && !state.settings.falseStarts;
  const windowOpen = state.phase === 'buzzOpen' && (!state.buzzEndsAt || receivedAt <= state.buzzEndsAt);
  if (
    (!readingAllowed && !windowOpen)
    || state.buzz
    || !playerExists
    || !duelAllows
    || state.excludedPlayerIds.includes(playerId)
    || state.earlyBuzzPlayerIds.includes(playerId)
  ) {
    return { state, accepted: false };
  }
  if (state.settings.buzzMode === 'randomEarly' && state.phase === 'buzzOpen') {
    const earlyWindowEnds = (state.buzzStartedAt ?? receivedAt) + 300;
    if (receivedAt <= earlyWindowEnds) {
      return {
        accepted: true,
        receivedAt,
        state: changed(state, actionId, { earlyBuzzPlayerIds: [...state.earlyBuzzPlayerIds, playerId] }),
      };
    }
    if (state.earlyBuzzPlayerIds.length > 0) return { state, accepted: false };
  }
  return {
    accepted: true,
    receivedAt,
    state: changed(state, actionId, {
      phase: 'answering',
      buzz: { playerId, receivedAt },
      ...clearQuestionTimers(),
      answerEndsAt: answerTimer(state),
    }),
  };
}

function reveal(state: GameState, actionId: string): GameState {
  if (!state.currentQuestionId || !['questionPreview', 'reading', 'buzzOpen', 'answering'].includes(state.phase)) return state;
  const isGroupQuestion = currentQuestion(state)?.kind === 'all';
  return changed(state, actionId, {
    phase: isGroupQuestion ? 'groupScoring' : 'answerReveal',
    pack: markPlayed(state, state.currentQuestionId),
    buzz: null,
    lastVerdict: null,
    ...clearQuestionTimers(),
    revealEndsAt: isGroupQuestion ? null : revealTimer(state),
  });
}

function resolveCorrect(state: GameState, actionId: string, playerId: string): GameState {
  const found = currentQuestion(state);
  if (!found || !state.currentQuestionId) return state;
  const before = snapshot(state);
  const player = state.players.find((item) => item.id === playerId);
  if (!player) return state;

  if (state.duel) {
    const firstScore = state.players.find((item) => item.id === state.duel?.challengerId)?.score ?? 0;
    const secondScore = state.players.find((item) => item.id === state.duel?.opponentId)?.score ?? 0;
    const winner = playerId === state.duel.challengerId ? 'a' : 'b';
    const scores = resolveDuel(firstScore, secondScore, state.duel.stake, winner);
    const players = setScore(setScore(state.players, state.duel.challengerId, scores.a), state.duel.opponentId, scores.b);
    return changed(state, actionId, {
      players,
      phase: 'answerReveal',
      pack: markPlayed(state, state.currentQuestionId),
      activePlayerId: playerId,
      buzz: null,
      duel: null,
      lastVerdict: before,
      appeals: [],
      ...clearQuestionTimers(),
      revealEndsAt: revealTimer(state),
    });
  }

  const stake = found.kind === 'auction'
    ? state.stakes[playerId] ?? found.price
    : found.price * (found.kind === 'cat' ? state.settings.catMultiplier : 1);
  const previousStreak = state.streaks[playerId] ?? 0;
  const canStreak = state.features.streak && found.kind === 'normal';
  const baseAward = canStreak ? applyStreak(stake, previousStreak) : stake;
  const isGolden = state.features.jackpot && state.goldenQuestionId === found.id;
  const goldenAward = isGolden ? state.jackpot : 0;
  let players = setScore(state.players, playerId, player.score + baseAward + goldenAward);
  let missions = state.missions;
  const mission = state.features.missions && found.kind === 'normal' ? state.missions[playerId] : undefined;
  if (mission) {
    const afterError = state.excludedPlayerIds.length > 0;
    const advanced = advanceMission(mission, {
      type: 'correct',
      themeId: findQuestion(state, found.id)?.themeId ?? '',
      price: found.price,
      afterError,
    });
    const bonus = advanced.completed && !advanced.bonusPaid ? 300 : 0;
    if (bonus) players = setScore(players, playerId, (players.find((item) => item.id === playerId)?.score ?? 0) + bonus);
    missions = { ...missions, [playerId]: { ...advanced, bonusPaid: advanced.bonusPaid || bonus > 0 } };
  }

  return changed(state, actionId, {
    players,
    missions,
    phase: 'answerReveal',
    pack: markPlayed(state, state.currentQuestionId),
    activePlayerId: playerId,
    buzz: null,
    jackpot: isGolden ? 0 : state.jackpot,
    streaks: canStreak ? { ...state.streaks, [playerId]: previousStreak + 1 } : state.streaks,
    lastVerdict: before,
    appeals: [],
    ...clearQuestionTimers(),
    revealEndsAt: revealTimer(state),
    log: [...state.log, `${playerId}: +${baseAward + goldenAward}`],
  });
}

function resolveWrong(state: GameState, actionId: string, playerId: string): GameState {
  const question = currentQuestion(state);
  if (!question || !state.currentQuestionId) return state;
  const before = snapshot(state);

  if (state.duel) {
    const attempts = state.duel.attempts + 1;
    const excluded = [...new Set([...state.excludedPlayerIds, playerId])];
    const finished = attempts >= 2;
    return changed(state, actionId, {
      phase: finished ? 'answerReveal' : 'buzzOpen',
      pack: finished ? markPlayed(state, state.currentQuestionId) : state.pack,
      duel: finished ? null : { ...state.duel, attempts },
      excludedPlayerIds: excluded,
      buzz: null,
      lastVerdict: before,
      appeals: [],
      ...(finished ? clearQuestionTimers() : openQuestionTimers(state.settings, question.timerSeconds)),
    });
  }

  const player = state.players.find((item) => item.id === playerId);
  if (!player) return state;
  const stake = question.kind === 'auction'
    ? state.stakes[playerId] ?? question.price
    : question.price * (question.kind === 'cat' ? state.settings.catMultiplier : 1);
  const penaltyEnabled = question.kind === 'auction'
    ? state.settings.auctionPenalty
    : question.kind === 'cat' ? state.settings.catPenalty : state.settings.normalPenalty;
  const penalty = question.kind === 'noRisk' ? 0 : penaltyEnabled ? stake : 0;
  const excluded = [...new Set([...state.excludedPlayerIds, playerId])];
  const singleResponder = !['normal', 'choice'].includes(question.kind) || state.forcedPlayerId !== null;
  const eligible = state.players.filter((item) => !excluded.includes(item.id));
  const finished = singleResponder || eligible.length === 0;
  const jackpot = state.features.jackpot && question.kind === 'normal'
    ? addJackpotPenalty(state.jackpot, penalty)
    : state.jackpot;
  return changed(state, actionId, {
    players: setScore(state.players, playerId, player.score - penalty),
    phase: finished ? 'answerReveal' : 'buzzOpen',
    pack: finished ? markPlayed(state, state.currentQuestionId) : state.pack,
    excludedPlayerIds: excluded,
    buzz: null,
    jackpot,
    streaks: question.kind === 'normal' ? { ...state.streaks, [playerId]: 0 } : state.streaks,
    lastVerdict: before,
    appeals: [],
    ...(finished ? clearQuestionTimers() : openQuestionTimers(state.settings, question.timerSeconds)),
    ...(finished ? { revealEndsAt: revealTimer(state) } : {}),
    log: [...state.log, `${playerId}: ${penalty > 0 ? `−${penalty}` : '0'}`],
  });
}

function startBlitz(state: GameState, actionId: string): GameState {
  if (!state.blitz) return state;
  return changed(state, actionId, {
    phase: 'blitz',
    currentQuestionId: null,
    blitz: { ...state.blitz, startedAt: Date.now(), answers: {} },
    lastVerdict: null,
    ...clearQuestionTimers(),
  });
}

function moveToFinalOrResults(state: GameState, actionId: string): GameState {
  const finalIndex = state.pack.rounds.findIndex((round) => round.kind === 'final');
  if (finalIndex >= 0) {
    return changed(state, actionId, { phase: 'board', currentRoundIndex: finalIndex, currentQuestionId: null, lastVerdict: null, ...clearQuestionTimers() });
  }
  return changed(state, actionId, { phase: 'results', currentQuestionId: null, lastVerdict: null, ...clearQuestionTimers() });
}

function advanceToNextRound(state: GameState, actionId: string): GameState {
  const nextStandard = state.pack.rounds.findIndex((item, index) => index > state.currentRoundIndex && item.kind === 'standard');
  if (nextStandard >= 0) {
    return changed(state, actionId, {
      phase: 'board',
      currentRoundIndex: nextStandard,
      currentQuestionId: null,
      buzz: null,
      excludedPlayerIds: [],
      forcedPlayerId: null,
      stakes: {},
      duel: null,
      appeals: [],
      lastVerdict: null,
      roundIntroEndsAt: null,
      ...clearQuestionTimers(),
    });
  }
  if (state.features.blitz && state.blitz && state.blitz.index === 0 && state.blitz.startedAt === 0) {
    return startBlitz(state, actionId);
  }
  return moveToFinalOrResults(state, actionId);
}

function advanceAfterReveal(state: GameState, actionId: string): GameState {
  const round = state.pack.rounds[state.currentRoundIndex];
  if (!round) return state;
  const allPlayed = round.themes.every((theme) => theme.questions.every((question) => question.played));
  if (!allPlayed) {
    return changed(state, actionId, {
      phase: 'board', currentQuestionId: null, buzz: null, excludedPlayerIds: [], forcedPlayerId: null, stakes: {}, duel: null,
      appeals: [], lastVerdict: null, ...clearQuestionTimers(),
    });
  }
  return advanceToNextRound(state, actionId);
}

function scoreCurrentBlitz(state: GameState): Pick<GameState, 'players' | 'blitz'> {
  if (!state.blitz) return { players: state.players, blitz: null };
  const question = state.blitz.questions[state.blitz.index];
  if (!question) return { players: state.players, blitz: state.blitz };
  const accepted = [question.answerText, ...question.acceptedAnswers].map(normalizeAnswer);
  let players = state.players;
  for (const player of state.players) {
    const answer = state.blitz.answers[player.id];
    if (!answer) continue;
    const correct = accepted.includes(normalizeAnswer(answer.value));
    const elapsed = answer.receivedAt - state.blitz.startedAt;
    const delta = state.settings.separateBlitzVerdicts ? scoreBlitzAnswer(correct, elapsed, 15000) : correct ? 200 : 0;
    players = setScore(players, player.id, player.score + delta);
  }
  return {
    players,
    blitz: { ...state.blitz, index: state.blitz.index + 1, answers: {}, startedAt: Date.now() },
  };
}

function finishFinal(state: GameState, actionId: string): GameState {
  const question = currentQuestion(state);
  if (!question) return state;
  const accepted = [question.answerText, ...question.acceptedAnswers].map(normalizeAnswer);
  let players = state.players;
  for (const player of state.players) {
    const answer = state.finalAnswers[player.id];
    const correct = state.settings.oralGame
      ? state.oralFinalVerdicts[player.id]
      : answer ? accepted.includes(normalizeAnswer(answer.value)) : undefined;
    if (correct === undefined) continue;
    const stake = state.stakes[player.id] ?? (player.score > 0 ? player.score : 100);
    players = setScore(players, player.id, player.score + (correct ? stake : -stake));
  }
  const pack = markPlayed(state, question.id);
  const round = pack.rounds[state.currentRoundIndex];
  const hasMore = state.settings.playAllFinal && round?.kind === 'final'
    && round.themes.some((theme) => theme.questions.some((item) => !item.played));
  return changed(state, actionId, {
    players,
    phase: hasMore ? 'board' : 'results',
    pack,
    currentQuestionId: hasMore ? null : state.currentQuestionId,
    finalAnswers: {},
    oralFinalVerdicts: {},
    stakes: {},
    appeals: [],
    lastVerdict: null,
  });
}

export function applyCommand(state: GameState, command: GameCommand): GameState {
  if (state.processedActionIds.includes(command.actionId)) return state;
  const isHost = command.actorId === state.hostId;

  if (command.type === 'buzz') {
    return buzz(state, command.actorId, command.actionId, command.receivedAt).state;
  }
  if (command.type === 'soundPrank') {
    if (state.players.length === 0 || ['lobby', 'paused', 'results'].includes(state.phase) || (command.actorId !== state.hostId && !state.players.some((player) => player.id === command.actorId))) return state;
    const now = Date.now();
    const cooldowns = state.prankCooldowns ?? (state.lastSoundPrank ? { [state.lastSoundPrank.sound]: state.lastSoundPrank.createdAt } : {});
    if (cooldowns[command.sound] && now - cooldowns[command.sound]! < PRANK_COOLDOWN_MS) return state;
    const cost = state.settings.prankCost ?? DEFAULT_PRANK_COST;
    const baseShare = Math.floor(cost / state.players.length);
    const remainder = cost - baseShare * state.players.length;
    const contributions = Object.fromEntries(state.players.map((player, index) => [player.id, baseShare + (index < remainder ? 1 : 0)]));
    const players = state.players.map((player) => ({ ...player, score: player.score - contributions[player.id]! }));
    return changed(state, command.actionId, {
      players,
      lastSoundPrank: { id: command.actionId, sound: command.sound, initiatedBy: command.actorId, createdAt: now, contributions },
      prankCooldowns: { ...cooldowns, [command.sound]: now },
      log: [...state.log, `${command.actorId}: звуковой розыгрыш, всего −${cost}`],
    });
  }
  if (command.type === 'setPrankCost') {
    if (!isHost || !Number.isInteger(command.cost) || command.cost < 0 || command.cost > 100_000) return state;
    if ((state.settings.prankCost ?? DEFAULT_PRANK_COST) === command.cost) return state;
    return changed(state, command.actionId, {
      settings: { ...state.settings, prankCost: command.cost },
    });
  }
  if (command.type === 'start') {
    if (!isHost || state.phase !== 'lobby' || state.players.length < 2) return state;
    return changed(state, command.actionId, {
      phase: 'roundIntro',
      activePlayerId: state.players[0]?.id ?? state.hostId,
      roundIntroEndsAt: Date.now() + ROUND_INTRO_DURATION_MS,
    });
  }
  if (command.type === 'select') {
    const found = findQuestion(state, command.questionId);
    if (state.phase !== 'board' || !found || found.roundIndex !== state.currentRoundIndex || found.question.played) return state;
    if (!isHost && (!state.settings.allowPlayerSelection || command.actorId !== state.activePlayerId)) return state;
    const isFinal = state.pack.rounds[state.currentRoundIndex]?.kind === 'final';
    const phase = isFinal ? 'final' : ['normal', 'choice', 'noRisk'].includes(found.question.kind) ? 'reading' : 'questionPreview';
    return changed(state, command.actionId, {
      phase,
      currentQuestionId: command.questionId,
      buzz: null,
      excludedPlayerIds: [],
      forcedPlayerId: found.question.kind === 'noRisk' && !isHost ? command.actorId : null,
      stakes: {},
      finalAnswers: {},
      oralFinalVerdicts: {},
      duel: null,
      appeals: [],
      lastVerdict: null,
      ...clearQuestionTimers(),
      readingEndsAt: phase === 'reading' ? Date.now() + readingDuration(found.question, state.settings) : null,
      answerEndsAt: phase === 'final' && found.question.timerSeconds !== undefined ? Date.now() + found.question.timerSeconds * 1000 : null,
      buzzEndsAt: found.question.kind === 'all' && found.question.timerSeconds !== undefined ? Date.now() + found.question.timerSeconds * 1000 : null,
    });
  }
  if (command.type === 'duel') {
    if (!state.features.duel || !['questionPreview', 'reading'].includes(state.phase) || command.actorId !== state.activePlayerId) return state;
    const question = currentQuestion(state);
    if (question?.kind !== 'normal' || state.buzz) return state;
    if (state.usedDuels.includes(command.actorId) || command.opponentId === command.actorId) return state;
    if (!state.players.some((player) => player.id === command.opponentId)) return state;
    return changed(state, command.actionId, {
      phase: 'questionPreview',
      duel: { challengerId: command.actorId, opponentId: command.opponentId, stake: command.stake, attempts: 0 },
      usedDuels: [...state.usedDuels, command.actorId],
      ...clearQuestionTimers(),
    });
  }
  if (command.type === 'placeStake') {
    if (!['questionPreview', 'final'].includes(state.phase) || !Number.isFinite(command.stake)) return state;
    const player = state.players.find((item) => item.id === command.actorId);
    if (!player) return state;
    if (state.phase === 'final' && !state.settings.allPlayersFinal && player.score <= 0) return state;
    const maximum = player.score > 0 ? player.score : 100;
    const stake = Math.max(1, Math.min(maximum, Math.round(command.stake)));
    if (state.stakes[player.id] === stake) return state;
    return changed(state, command.actionId, { stakes: { ...state.stakes, [player.id]: stake } });
  }
  if (command.type === 'passCat') {
    const question = currentQuestion(state);
    if (state.phase !== 'questionPreview' || question?.kind !== 'cat' || command.actorId !== state.activePlayerId) return state;
    if (!state.players.some((player) => player.id === command.targetId) || command.targetId === command.actorId) return state;
    return changed(state, command.actionId, { forcedPlayerId: command.targetId });
  }
  if (command.type === 'openBuzz') {
    const question = currentQuestion(state);
    if (!isHost || !['questionPreview', 'reading'].includes(state.phase) || !question) return state;
    if (!command.force && ['normal', 'choice'].includes(question.kind) && state.phase === 'reading' && state.settings.falseStarts && Date.now() < (state.readingEndsAt ?? 0)) return state;
    if (question.kind === 'all') {
      return changed(state, command.actionId, {
        phase: 'groupScoring',
        pack: markPlayed(state, state.currentQuestionId!),
        buzz: null,
        lastVerdict: null,
        ...clearQuestionTimers(),
      });
    }
    if (question.kind === 'noRisk') {
      const playerId = state.forcedPlayerId ?? state.activePlayerId;
      if (!state.players.some((player) => player.id === playerId)) return state;
      return changed(state, command.actionId, {
        phase: 'answering',
        buzz: { playerId, receivedAt: Date.now() },
        ...clearQuestionTimers(),
        ...(question.timerSeconds !== undefined
          ? { answerEndsAt: Date.now() + question.timerSeconds * 1000 }
          : { buzzEndsAt: Date.now() + 15_000 }),
      });
    }
    if (question.kind === 'cat') {
      const playerId = state.forcedPlayerId ?? state.activePlayerId;
      if (!state.players.some((player) => player.id === playerId)) return state;
      return changed(state, command.actionId, {
        phase: 'answering', buzz: { playerId, receivedAt: Date.now() }, ...clearQuestionTimers(), answerEndsAt: answerTimer(state),
      });
    }
    if (question.kind === 'auction') {
      const playerId = [...state.players].sort((a, b) => (state.stakes[b.id] ?? 0) - (state.stakes[a.id] ?? 0))[0]?.id ?? state.activePlayerId;
      return changed(state, command.actionId, {
        phase: 'answering', buzz: { playerId, receivedAt: Date.now() }, ...clearQuestionTimers(), answerEndsAt: answerTimer(state),
      });
    }
    return changed(state, command.actionId, {
      phase: 'buzzOpen',
      ...openQuestionTimers(state.settings, question.timerSeconds),
    });
  }
  if (command.type === 'resolveBuzz') {
    if (!isHost || state.phase !== 'buzzOpen' || state.settings.buzzMode !== 'randomEarly') return state;
    if (Date.now() - (state.buzzStartedAt ?? 0) < 300 || state.earlyBuzzPlayerIds.length === 0) return state;
    const playerId = state.earlyBuzzPlayerIds[Math.floor(Math.random() * state.earlyBuzzPlayerIds.length)];
    if (!playerId) return state;
    return changed(state, command.actionId, {
      phase: 'answering',
      buzz: { playerId, receivedAt: Date.now() },
      ...clearQuestionTimers(),
      answerEndsAt: answerTimer(state),
    });
  }
  if (command.type === 'appeal') {
    if (isHost || !state.settings.appeals || state.phase !== 'answerReveal' || !state.players.some((player) => player.id === command.actorId)) return state;
    if (state.appeals.some((appeal) => appeal.playerId === command.actorId && appeal.choice === command.choice)) return state;
    return changed(state, command.actionId, {
      appeals: [...state.appeals.filter((appeal) => appeal.playerId !== command.actorId), { playerId: command.actorId, choice: command.choice }],
    });
  }
  if (command.type === 'finalVerdict') {
    const player = state.players.find((item) => item.id === command.playerId);
    if (!isHost || state.phase !== 'final' || !state.settings.oralGame || !player) return state;
    if (!state.settings.allPlayersFinal && player.score <= 0) return state;
    if (state.oralFinalVerdicts[player.id] === command.correct) return state;
    return changed(state, command.actionId, {
      oralFinalVerdicts: { ...state.oralFinalVerdicts, [player.id]: command.correct },
    });
  }
  if (command.type === 'submitAnswer') {
    const question = currentQuestion(state);
    const value = command.value.trim();
    if (state.phase !== 'answering' || !state.buzz || state.buzz.answer || state.buzz.playerId !== command.actorId) return state;
    if (!question || !value || value.length > 500) return state;
    if (question.kind === 'choice' && !question.options?.includes(value)) return state;
    if (!['choice', 'noRisk'].includes(question.kind)) return state;
    return changed(state, command.actionId, { buzz: { ...state.buzz, answer: value }, answerEndsAt: null });
  }
  if (command.type === 'verdict') {
    if (!isHost || state.phase !== 'answering' || !state.buzz) return state;
    const question = currentQuestion(state);
    if (question?.kind === 'choice' && (!state.buzz.answer || !question.options?.includes(state.buzz.answer))) return state;
    return command.correct
      ? resolveCorrect(state, command.actionId, state.buzz.playerId)
      : resolveWrong(state, command.actionId, state.buzz.playerId);
  }
  if (command.type === 'reveal' || command.type === 'skip') {
    if (!isHost) return state;
    return reveal(state, command.actionId);
  }
  if (command.type === 'skipRound') {
    if (!isHost || ['lobby', 'paused', 'results', 'roundIntro'].includes(state.phase)) return state;
    const currentRound = state.pack.rounds[state.currentRoundIndex];
    const log = [...state.log, `Ведущий пропустил раунд: ${state.phase === 'blitz' ? 'Блиц-раунд' : currentRound?.title ?? ''}`];
    if (state.phase === 'blitz') {
      const next = moveToFinalOrResults(state, command.actionId);
      return { ...next, log };
    }
    if (state.phase === 'final' || currentRound?.kind === 'final') {
      return changed(state, command.actionId, {
        phase: 'results',
        currentQuestionId: null,
        buzz: null,
        excludedPlayerIds: [],
        forcedPlayerId: null,
        finalAnswers: {},
        oralFinalVerdicts: {},
        stakes: {},
        duel: null,
        appeals: [],
        lastVerdict: null,
        roundIntroEndsAt: null,
        ...clearQuestionTimers(),
        log,
      });
    }
    const next = advanceToNextRound(state, command.actionId);
    return { ...next, log };
  }
  if (command.type === 'pause') {
    if (!isHost || state.phase === 'paused' || state.phase === 'lobby' || state.phase === 'roundIntro' || state.phase === 'results') return state;
    const now = Date.now();
    return changed(state, command.actionId, {
      phase: 'paused',
      pausedFrom: state.phase,
      pausedTiming: {
        readingRemaining: state.readingEndsAt ? Math.max(0, state.readingEndsAt - now) : null,
        buzzRemaining: state.buzzEndsAt ? Math.max(0, state.buzzEndsAt - now) : null,
        answerRemaining: state.answerEndsAt ? Math.max(0, state.answerEndsAt - now) : null,
        revealRemaining: state.revealEndsAt ? Math.max(0, state.revealEndsAt - now) : null,
        blitzRemaining: state.blitz && state.phase === 'blitz'
          ? Math.max(0, state.blitz.startedAt + 15_000 - now) : null,
      },
      revealEndsAt: state.revealEndsAt ? Math.max(now, state.revealEndsAt) : null,
    });
  }
  if (command.type === 'resume') {
    if (!isHost || state.phase !== 'paused' || !state.pausedFrom) return state;
    const now = Date.now();
    return changed(state, command.actionId, {
      phase: state.pausedFrom,
      pausedFrom: undefined,
      readingEndsAt: state.pausedTiming?.readingRemaining != null ? now + state.pausedTiming.readingRemaining : state.readingEndsAt,
      buzzEndsAt: state.pausedTiming?.buzzRemaining != null ? now + state.pausedTiming.buzzRemaining : state.buzzEndsAt,
      answerEndsAt: state.pausedTiming?.answerRemaining != null ? now + state.pausedTiming.answerRemaining : state.answerEndsAt,
      revealEndsAt: state.pausedTiming?.revealRemaining != null ? now + state.pausedTiming.revealRemaining : state.revealEndsAt,
      buzzStartedAt: state.pausedTiming?.buzzRemaining != null && state.buzzStartedAt
        ? now - ((currentQuestion(state)?.timerSeconds ?? state.settings.buzzSeconds) * 1000 - state.pausedTiming.buzzRemaining) : state.buzzStartedAt,
      blitz: state.pausedFrom === 'blitz' && state.blitz && state.pausedTiming?.blitzRemaining != null
        ? { ...state.blitz, startedAt: now + state.pausedTiming.blitzRemaining - 15_000 }
        : state.blitz,
      pausedTiming: null,
    });
  }
  if (command.type === 'setAvatar') {
    if (!isValidAvatar(command.avatar)) return state;
    const player = state.players.find((item) => item.id === command.actorId);
    if (!player || player.isBot || player.avatar === command.avatar) return state;
    return changed(state, command.actionId, {
      players: state.players.map((item) => item.id === player.id ? { ...item, avatar: command.avatar } : item),
    });
  }
  if (command.type === 'adjustScore') {
    if (!isHost || !Number.isInteger(command.delta) || command.delta === 0) return state;
    const player = state.players.find((item) => item.id === command.playerId);
    if (!player) return state;
    return changed(state, command.actionId, { players: setScore(state.players, player.id, player.score + command.delta) });
  }
  if (command.type === 'scoreAll') {
    if (!isHost || state.phase !== 'groupScoring' || currentQuestion(state)?.kind !== 'all') return state;
    const playerIds = new Set(state.players.map((player) => player.id));
    const entries = Object.entries(command.deltas);
    if (entries.length !== state.players.length || entries.some(([playerId, delta]) => !playerIds.has(playerId) || !Number.isInteger(delta))) return state;
    const players = state.players.map((player) => ({ ...player, score: player.score + command.deltas[player.id]! }));
    const changes = entries.filter(([, delta]) => delta !== 0)
      .map(([playerId, delta]) => `${playerId}: ${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
    return changed(state, command.actionId, {
      players,
      phase: 'answerReveal',
      appeals: [],
      lastVerdict: null,
      ...clearQuestionTimers(),
      revealEndsAt: revealTimer(state),
      log: [...state.log, ...changes],
    });
  }
  if (command.type === 'undoVerdict') {
    if (!isHost || state.phase !== 'answerReveal' || !state.lastVerdict || !state.currentQuestionId || state.lastVerdict.questionId !== state.currentQuestionId) return state;
    const previous = state.lastVerdict;
    return changed(state, command.actionId, {
      players: previous.players,
      pack: setQuestionPlayed(state.pack, previous.questionId, previous.questionPlayed),
      missions: previous.missions,
      streaks: previous.streaks,
      jackpot: previous.jackpot,
      activePlayerId: previous.activePlayerId,
      excludedPlayerIds: previous.excludedPlayerIds,
      buzz: previous.buzz,
      duel: previous.duel ?? null,
      phase: 'answering',
      ...clearQuestionTimers(),
      answerEndsAt: !previous.buzz?.answer ? answerTimer(state) : null,
      lastVerdict: null,
    });
  }
  if (command.type === 'submitWritten') {
    const player = state.players.find((item) => item.id === command.actorId);
    if (!['blitz', 'final'].includes(state.phase) || !player) return state;
    if (state.phase === 'final' && (state.settings.oralGame || (!state.settings.allPlayersFinal && player.score <= 0))) return state;
    if (command.receivedAt < 0 || command.value.length > 1000) return state;
    if (command.type === 'submitWritten' && state.phase === 'blitz') {
      if (!state.blitz || state.blitz.answers[command.actorId]) return state;
      if (command.receivedAt - state.blitz.startedAt > 16_000) return state;
      return changed(state, command.actionId, {
        blitz: { ...state.blitz, answers: { ...state.blitz.answers, [command.actorId]: { value: command.value, receivedAt: command.receivedAt } } },
      });
    }
    if (state.finalAnswers[command.actorId]) return state;
    return changed(state, command.actionId, {
      finalAnswers: { ...state.finalAnswers, [command.actorId]: { value: command.value, receivedAt: command.receivedAt } },
    });
  }
  if (command.type === 'next') {
    if (!isHost) return state;
    if (state.phase === 'roundIntro') return changed(state, command.actionId, { phase: 'board', roundIntroEndsAt: null });
    if (state.phase === 'answerReveal') return advanceAfterReveal(state, command.actionId);
    if (state.phase === 'blitz' && state.blitz) {
      if (Date.now() - state.blitz.startedAt < 300) return state;
      const withBots = fillBotBlitzAnswers(state);
      const scored = scoreCurrentBlitz(withBots);
      const finished = scored.blitz && scored.blitz.index >= scored.blitz.questions.length;
      if (finished) {
        const withScores = { ...withBots, players: scored.players, blitz: scored.blitz };
        return moveToFinalOrResults(withScores, command.actionId);
      }
      return changed(state, command.actionId, { players: scored.players, blitz: scored.blitz });
    }
    if (state.phase === 'final') return finishFinal(state, command.actionId);
  }
  return state;
}

function fillBotBlitzAnswers(state: GameState): GameState {
  if (!state.blitz) return state;
  const question = state.blitz.questions[state.blitz.index];
  if (!question) return state;
  let answers = state.blitz.answers;
  for (const player of state.players) {
    if (!player.isBot || answers[player.id]) continue;
    answers = {
      ...answers,
      [player.id]: {
        value: chooseBlitzAnswer(question, player.botSkill ?? 0.65),
        receivedAt: Math.min(Date.now(), state.blitz.startedAt + 14_500),
      },
    };
  }
  return answers === state.blitz.answers ? state : { ...state, blitz: { ...state.blitz, answers } };
}

/**
 * Ближайший абсолютный серверный дедлайн текущей фазы (или null, если фаза ждёт действия человека).
 */
export function nextGameDeadline(state: GameState): number | null {
  if (state.phase === 'roundIntro') return state.roundIntroEndsAt ?? null;
  if (state.phase === 'questionPreview' && currentQuestion(state)?.kind === 'all') return state.buzzEndsAt ?? null;
  if (state.phase === 'reading') return state.readingEndsAt ?? null;
  if (state.phase === 'buzzOpen') {
    const candidates = [state.buzzEndsAt];
    if (state.settings.buzzMode === 'randomEarly' && state.earlyBuzzPlayerIds.length > 0) {
      candidates.push((state.buzzStartedAt ?? 0) + 330);
    }
    const finite = candidates.filter((value): value is number => typeof value === 'number');
    return finite.length ? Math.min(...finite) : null;
  }
  if (state.phase === 'answering') return state.buzzEndsAt ?? state.answerEndsAt;
  if (state.phase === 'answerReveal') return state.settings.manualAdvance ? null : state.revealEndsAt;
  if (state.phase === 'final') return state.answerEndsAt ?? null;
  if (state.phase === 'blitz' && state.blitz?.startedAt) return state.blitz.startedAt + 15_000;
  return null;
}

/**
 * Продвигает фазу по времени детерминированной командой от имени ведущего.
 * Повторный вызов на той же ревизии и фазе безопасно игнорируется через actionId.
 */
export function advanceByTime(state: GameState, now: number): GameState {
  const base = { actorId: state.hostId };
  const run = (type: 'openBuzz' | 'resolveBuzz' | 'reveal' | 'next') =>
    applyCommand(state, { ...base, type, actionId: `auto:${state.revision}:${type}` });

  if (state.phase === 'roundIntro' && state.roundIntroEndsAt !== null && now >= state.roundIntroEndsAt) {
    return run('next');
  }
  if (state.phase === 'reading' && state.readingEndsAt !== null && now >= state.readingEndsAt) {
    // Для noRisk openBuzz сразу переводит в ответ выбранного игрока.
    return run('openBuzz');
  }
  if (state.phase === 'questionPreview' && currentQuestion(state)?.kind === 'all' && state.buzzEndsAt !== null && now >= state.buzzEndsAt) {
    return run('openBuzz');
  }
  if (state.phase === 'buzzOpen') {
    if (state.settings.buzzMode === 'randomEarly' && state.earlyBuzzPlayerIds.length > 0
      && now >= (state.buzzStartedAt ?? 0) + 300) {
      const resolved = run('resolveBuzz');
      if (resolved !== state) return resolved;
    }
    if (state.buzzEndsAt !== null && now >= state.buzzEndsAt) return run('reveal');
  }
  if (state.phase === 'answering') {
    const deadline = state.buzzEndsAt ?? state.answerEndsAt;
    if (deadline !== null && now >= deadline) return run('reveal');
  }
  if (state.phase === 'answerReveal' && !state.settings.manualAdvance && state.revealEndsAt !== null && now >= state.revealEndsAt) {
    return run('next');
  }
  if (state.phase === 'final' && state.answerEndsAt !== null && now >= state.answerEndsAt) return run('next');
  if (state.phase === 'blitz' && state.blitz && now >= state.blitz.startedAt + 15_000) {
    return run('next');
  }
  return state;
}

export function selectPublicState(state: GameState, playerId: string): GameState {
  const publicState = structuredClone(normalizeGameState(state));
  publicState.canUndoVerdict = Boolean(
    publicState.lastVerdict
    && publicState.phase === 'answerReveal'
    && publicState.currentQuestionId
    && publicState.lastVerdict.questionId === publicState.currentQuestionId,
  );
  publicState.processedActionIds = [];
  publicState.submittedPlayerIds = {
    blitz: Object.keys(publicState.blitz?.answers ?? {}),
    final: Object.keys(publicState.finalAnswers),
  };
  publicState.answerCounts = {
    blitz: publicState.submittedPlayerIds.blitz.length,
    final: publicState.settings.oralGame
      ? Object.keys(publicState.oralFinalVerdicts).length
      : publicState.submittedPlayerIds.final.length,
  };
  publicState.pack.rounds = publicState.pack.rounds.map((round) => ({
    ...round,
    themes: round.themes.map((theme) => ({
      ...theme,
      questions: theme.questions.map((question) => {
        const canReveal = question.played
          || (question.id === publicState.currentQuestionId && ['answerReveal', 'results'].includes(publicState.phase))
          || (question.id === publicState.currentQuestionId && playerId === publicState.hostId && publicState.settings.showHostAnswers);
        return {
          ...question,
          answerText: canReveal ? question.answerText : '',
          answerMedia: canReveal ? question.answerMedia : undefined,
          acceptedAnswers: [],
        };
      }),
    })),
  }));
  publicState.missions = publicState.missions[playerId] ? { [playerId]: publicState.missions[playerId]! } : {};
  publicState.goldenQuestionId = publicState.currentQuestionId === publicState.goldenQuestionId
    ? publicState.goldenQuestionId
    : null;
  if (publicState.blitz) {
    publicState.blitz.questions = publicState.blitz.questions.map((question) => ({
      ...question,
      answerText: publicState.phase === 'results' ? question.answerText : '',
      acceptedAnswers: [],
    }));
    publicState.blitz.answers = Object.fromEntries(Object.entries(publicState.blitz.answers)
      .filter(([id]) => id === playerId));
  }
  publicState.finalAnswers = Object.fromEntries(Object.entries(publicState.finalAnswers)
    .filter(([id]) => id === playerId));
  publicState.lastVerdict = null;
  return publicState;
}
