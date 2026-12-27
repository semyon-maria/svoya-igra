import type { GamePack, Question } from '../../shared/types';

export interface QuestionPos {
  roundIndex: number;
  themeIndex: number;
  questionIndex: number;
}

export interface SwapQuestionsResult {
  pack: GamePack;
  /** Позиция, где оказался перетащенный вопрос (чтобы карточка следовала за ним). */
  selected: QuestionPos;
  priceFrom: number;
  priceTo: number;
}

/**
 * Меняет два вопроса местами, оставляя цены на прежних позициях слотов.
 * Пример: слот 1 = 300 (вопрос A), слот 2 = 600 (вопрос B).
 * После переноса A на B: слот 1 = B за 300, слот 2 = A за 600 — A стоит 600, B стоит 300.
 */
export function swapQuestionsWithSlotPrices(pack: GamePack, from: QuestionPos, to: QuestionPos): SwapQuestionsResult | null {
  if (from.roundIndex === to.roundIndex && from.themeIndex === to.themeIndex && from.questionIndex === to.questionIndex) return null;

  const sourceTheme = pack.rounds[from.roundIndex]?.themes[from.themeIndex];
  const targetTheme = pack.rounds[to.roundIndex]?.themes[to.themeIndex];
  const qFrom = sourceTheme?.questions[from.questionIndex];
  const qTo = targetTheme?.questions[to.questionIndex];
  if (!qFrom || !qTo) return null;

  const priceFrom = qFrom.price;
  const priceTo = qTo.price;
  const draft = structuredClone(pack);
  const draftFromTheme = draft.rounds[from.roundIndex]!.themes[from.themeIndex]!;
  const draftToTheme = draft.rounds[to.roundIndex]!.themes[to.themeIndex]!;
  const draftFrom = draftFromTheme.questions[from.questionIndex]!;
  const draftTo = draftToTheme.questions[to.questionIndex]!;

  const forFinalRound = (question: Question, roundIndex: number): Question => {
    const target = draft.rounds[roundIndex]!;
    if (target.kind !== 'final' || question.kind === 'normal') return question;
    const normalized: Question = { ...question, kind: 'normal' };
    delete normalized.options;
    return normalized;
  };

  draftToTheme.questions[to.questionIndex] = forFinalRound({ ...draftFrom, price: priceTo }, to.roundIndex);
  draftFromTheme.questions[from.questionIndex] = forFinalRound({ ...draftTo, price: priceFrom }, from.roundIndex);

  return { pack: draft, selected: { ...to }, priceFrom, priceTo };
}
