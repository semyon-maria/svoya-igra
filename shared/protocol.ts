import { z } from 'zod';
import { validatePack } from './pack';
import type { GameState } from './game';
import { defaultRoomSettings, type FeatureSettings, type RoomSettings } from './types';

const commandTypes = [
  'start', 'select', 'openBuzz', 'buzz', 'verdict', 'submitAnswer', 'finalVerdict', 'reveal', 'next', 'pause', 'resume', 'skip', 'skipRound',
  'adjustScore', 'scoreAll', 'undoVerdict', 'duel', 'placeStake', 'passCat', 'submitWritten', 'features', 'settings', 'resolveBuzz', 'appeal', 'soundPrank', 'setPrankCost', 'setAvatar', 'addBot', 'removeBot', 'bot', 'ping',
] as const;

const featuresSchema = z.object({
  streak: z.boolean(),
  duel: z.boolean(),
  blitz: z.boolean(),
  missions: z.boolean(),
  jackpot: z.boolean(),
});

export const roomSettingsSchema = z.object({
  oralGame: z.boolean(),
  allowPlayerSelection: z.boolean(),
  manualAdvance: z.boolean(),
  revealSeconds: z.number().int().min(1).max(60).default(10),
  playAllFinal: z.boolean(),
  readingSpeed: z.number().int().min(5).max(60),
  buzzSeconds: z.number().int().min(5).max(30),
  falseStarts: z.boolean(),
  partialText: z.boolean(),
  partialImages: z.boolean(),
  buzzMode: z.enum(['first', 'randomEarly']),
  normalPenalty: z.boolean(),
  catPenalty: z.boolean(),
  auctionPenalty: z.boolean(),
  catMultiplier: z.number().int().min(1).max(5),
  separateBlitzVerdicts: z.boolean(),
  allPlayersFinal: z.boolean(),
  showHostAnswers: z.boolean(),
  appeals: z.boolean(),
  prankCost: z.number().int().min(0).max(100_000).default(50),
});

const clientCommandSchema = z.object({
  roomId: z.string().min(1).max(100),
  sessionToken: z.string().min(16).max(200),
  actionId: z.string().min(1).max(100),
  expectedRevision: z.number().int().nonnegative(),
  type: z.enum(commandTypes),
  payload: z.record(z.string(), z.unknown()).optional(),
});

const roomCreateSchema = z.object({
  name: z.string().trim().min(1).max(24),
  pack: z.unknown(),
  features: featuresSchema,
  settings: roomSettingsSchema.default(defaultRoomSettings),
  bots: z.number().int().min(0).max(8).default(0),
});

const joinSchema = z.object({
  name: z.string().trim().min(1).max(24).optional(),
  token: z.string().min(16).max(200).optional(),
  avatar: z.string().max(30_000).optional(),
});

export type ClientCommand = z.infer<typeof clientCommandSchema>;
export type RoomCreateInput = z.infer<typeof roomCreateSchema>;
export type JoinInput = z.infer<typeof joinSchema>;

export type ServerEvent =
  | { type: 'snapshot'; revision: number; serverNow: number; state: GameState }
  | { type: 'event'; revision: number; name: string; payload?: Record<string, unknown> }
  | { type: 'commandAck'; actionId: string }
  | { type: 'pong'; sentAt: number; serverNow?: number }
  | { type: 'error'; actionId?: string; code: string; message: string };

export function parseClientCommand(value: unknown): ClientCommand {
  return clientCommandSchema.parse(value);
}

export function parseRoomCreate(value: unknown): RoomCreateInput {
  const input = roomCreateSchema.parse(value);
  return { ...input, pack: validatePack(input.pack) };
}

export function parseJoin(value: unknown): JoinInput {
  return joinSchema.parse(value);
}

export function parseFeatures(value: unknown): FeatureSettings {
  return featuresSchema.parse(value);
}

export function parseRoomSettings(value: unknown): RoomSettings {
  return roomSettingsSchema.parse(value);
}
