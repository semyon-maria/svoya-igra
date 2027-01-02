export type MediaKind = 'image' | 'audio' | 'video';

export interface MediaRef {
  id: string;
  kind: MediaKind;
  src: string;
  mime: string;
  title?: string;
}

export type QuestionKind = 'normal' | 'auction' | 'cat' | 'choice' | 'noRisk' | 'all';

export interface Question {
  id: string;
  kind: QuestionKind;
  options?: string[];
  price: number;
  timerSeconds?: number;
  questionText: string;
  questionMedia?: MediaRef;
  answerText: string;
  answerMedia?: MediaRef;
  acceptedAnswers: string[];
  played: boolean;
}

export interface Theme {
  id: string;
  title: string;
  questions: Question[];
}

export interface Round {
  id: string;
  title: string;
  kind: 'standard' | 'final';
  themes: Theme[];
}

export interface PackMetadata {
  author: string;
  createdAt: string;
  language: string;
  difficulty: number;
  restriction: string;
  tags: string[];
  reviewed: boolean;
}

export interface GamePack {
  id: string;
  title: string;
  description: string;
  rounds: Round[];
  metadata?: PackMetadata;
}

export interface FeatureSettings {
  streak: boolean;
  duel: boolean;
  blitz: boolean;
  missions: boolean;
  jackpot: boolean;
}

export interface RoomSettings {
  oralGame: boolean;
  allowPlayerSelection: boolean;
  manualAdvance: boolean;
  revealSeconds: number;
  playAllFinal: boolean;
  readingSpeed: number;
  buzzSeconds: number;
  falseStarts: boolean;
  partialText: boolean;
  partialImages: boolean;
  buzzMode: 'first' | 'randomEarly';
  normalPenalty: boolean;
  catPenalty: boolean;
  auctionPenalty: boolean;
  catMultiplier: number;
  separateBlitzVerdicts: boolean;
  allPlayersFinal: boolean;
  showHostAnswers: boolean;
  appeals: boolean;
  prankCost: number;
}

export const defaultRoomSettings: RoomSettings = {
  oralGame: true,
  allowPlayerSelection: true,
  manualAdvance: false,
  revealSeconds: 10,
  playAllFinal: false,
  readingSpeed: 20,
  buzzSeconds: 10,
  falseStarts: true,
  partialText: false,
  partialImages: false,
  buzzMode: 'first',
  normalPenalty: true,
  catPenalty: true,
  auctionPenalty: true,
  catMultiplier: 2,
  separateBlitzVerdicts: true,
  allPlayersFinal: true,
  showHostAnswers: true,
  appeals: true,
  prankCost: 50,
};

export const defaultFeatures: FeatureSettings = {
  streak: false,
  duel: false,
  blitz: false,
  missions: false,
  jackpot: false,
};
