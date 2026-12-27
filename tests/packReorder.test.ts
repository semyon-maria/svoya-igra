import { describe, expect, it } from 'vitest';
import { swapQuestionsWithSlotPrices } from '../src/lib/packEdit';
import type { GamePack, Question } from '../shared/types';

function q(id: string, price: number, text = `Текст ${id}`): Question {
  return { id, kind: 'normal', price, questionText: text, answerText: `Ответ ${id}`, acceptedAnswers: [], played: false };
}

function packWith(prices: number[]): GamePack {
  return {
    id: 'p1', title: 'Пак', description: '',
    rounds: [{
      id: 'r1', title: 'Раунд 1', kind: 'standard',
      themes: [{ id: 't1', title: 'Тема 1', questions: prices.map((price, i) => q(`q${i}`, price, `Вопрос ${String.fromCharCode(65 + i)}`)) }],
    }],
  };
}

describe('swapQuestionsWithSlotPrices: перетаскивание вопросов со сменой стоимости', () => {
  it('при обмене вопроса за 300 и вопроса за 600 первый получает 600, а второй 300, цены позиций неизменны', () => {
    const pack = packWith([100, 300, 600]);
    const result = swapQuestionsWithSlotPrices(
      pack,
      { roundIndex: 0, themeIndex: 0, questionIndex: 1 }, // вопрос B за 300
      { roundIndex: 0, themeIndex: 0, questionIndex: 2 }, // вопрос C за 600
    )!;

    expect(result.priceFrom).toBe(300);
    expect(result.priceTo).toBe(600);
    const questions = result.pack.rounds[0]!.themes[0]!.questions;
    // Цены по позициям в теме остались прежними:
    expect(questions.map((item) => item.price)).toEqual([100, 300, 600]);
    // Вопрос B теперь стоит 600 (на второй позиции), вопрос C теперь стоит 300 (на первой позиции):
    expect(questions[1]).toMatchObject({ id: 'q2', questionText: 'Вопрос C', answerText: 'Ответ q2', price: 300 });
    expect(questions[2]).toMatchObject({ id: 'q1', questionText: 'Вопрос B', answerText: 'Ответ q1', price: 600 });
    expect(result.selected).toEqual({ roundIndex: 0, themeIndex: 0, questionIndex: 2 });
  });

  it('не мутирует исходный пакет и переносит поля вопроса вместе с содержимым (таймер, варианты, ответы)', () => {
    const pack = packWith([200, 500]);
    pack.rounds[0]!.themes[0]!.questions[0]!.timerSeconds = 45;
    pack.rounds[0]!.themes[0]!.questions[0]!.kind = 'choice';
    pack.rounds[0]!.themes[0]!.questions[0]!.options = ['Вариант A', 'B', 'C', 'D'];

    const result = swapQuestionsWithSlotPrices(pack, { roundIndex: 0, themeIndex: 0, questionIndex: 0 }, { roundIndex: 0, themeIndex: 0, questionIndex: 1 })!;
    expect(pack.rounds[0]!.themes[0]!.questions[0]).toMatchObject({ price: 200, timerSeconds: 45 });
    const moved = result.pack.rounds[0]!.themes[0]!.questions[1]!;
    expect(moved).toMatchObject({ price: 500, timerSeconds: 45, kind: 'choice' });
    expect(moved.options).toEqual(['Вариант A', 'B', 'C', 'D']);
    expect(result.pack.rounds[0]!.themes[0]!.questions[0]!.options).toBeUndefined();
  });

  it('при переносе между темами и в финальный раунд цены слотов сохраняются, а спецтип в финале переводится в обычный', () => {
    const pack = packWith([100, 200]);
    pack.rounds.push({ id: 'r2', title: 'Финал', kind: 'final', themes: [{ id: 't2', title: 'Финальная тема', questions: [q('fq', 1000)] }] });
    pack.rounds[0]!.themes[0]!.questions[0]!.kind = 'auction';

    const result = swapQuestionsWithSlotPrices(pack, { roundIndex: 0, themeIndex: 0, questionIndex: 0 }, { roundIndex: 1, themeIndex: 0, questionIndex: 0 })!;
    expect(result.pack.rounds[1]!.themes[0]!.questions[0]).toMatchObject({ id: 'q0', price: 1000, kind: 'normal' });
    expect(result.pack.rounds[0]!.themes[0]!.questions[0]).toMatchObject({ id: 'fq', price: 100 });
  });

  it('возвращает null для той же позиции или выхода за границы', () => {
    const pack = packWith([100, 200]);
    expect(swapQuestionsWithSlotPrices(pack, { roundIndex: 0, themeIndex: 0, questionIndex: 0 }, { roundIndex: 0, themeIndex: 0, questionIndex: 0 })).toBeNull();
    expect(swapQuestionsWithSlotPrices(pack, { roundIndex: 0, themeIndex: 0, questionIndex: 0 }, { roundIndex: 0, themeIndex: 5, questionIndex: 0 })).toBeNull();
  });
});
