import { describe, expect, it } from 'vitest';
import { addJackpotPenalty, applyStreak, resolveDuel, scoreBlitzAnswer } from '../shared/scoring';
import { advanceMission, createMission } from '../shared/missions';

describe('пять дополнительных механик', () => {
  it('серия даёт ×1,25 после двух и ×1,5 после трёх ответов, не увеличивая штраф', () => {
    expect(applyStreak(400, 1)).toBe(400);
    expect(applyStreak(400, 2)).toBe(500);
    expect(applyStreak(400, 3)).toBe(600);
    expect(applyStreak(-400, 3)).toBe(-400);
  });

  it('дуэль передаёт ставку только при правильном ответе', () => {
    expect(resolveDuel(1000, 800, 300, 'a')).toEqual({ a: 1300, b: 500 });
    expect(resolveDuel(1000, 800, 300, 'b')).toEqual({ a: 700, b: 1100 });
    expect(resolveDuel(1000, 800, 300, null)).toEqual({ a: 1000, b: 800 });
  });

  it('блиц учитывает правильность и ограничивает скоростной бонус', () => {
    expect(scoreBlitzAnswer(true, 0, 15000)).toBe(300);
    expect(scoreBlitzAnswer(true, 7500, 15000)).toBe(250);
    expect(scoreBlitzAnswer(true, 20000, 15000)).toBe(200);
    expect(scoreBlitzAnswer(false, 0, 15000)).toBe(0);
  });

  it('миссия разных тем завершается только на двух разных темах', () => {
    const initial = createMission('two-themes');
    const once = advanceMission(initial, { type: 'correct', themeId: 'history', price: 100, afterError: false });
    const repeated = advanceMission(once, { type: 'correct', themeId: 'history', price: 100, afterError: false });
    const twice = advanceMission(repeated, { type: 'correct', themeId: 'science', price: 100, afterError: false });
    expect(once.completed).toBe(false);
    expect(repeated.progress).toBe(1);
    expect(twice.completed).toBe(true);
    expect(advanceMission({ ...twice, bonusPaid: true }, { type: 'correct', themeId: 'art', price: 100, afterError: false }).bonusPaid).toBe(true);
  });

  it('миссия ответа после ошибки срабатывает по событию', () => {
    const mission = createMission('after-error');
    expect(advanceMission(mission, { type: 'correct', themeId: 'x', price: 500, afterError: false }).completed).toBe(false);
    expect(advanceMission(mission, { type: 'correct', themeId: 'x', price: 500, afterError: true }).completed).toBe(true);
  });

  it('джекпот накапливает половину штрафа и ограничен 1500', () => {
    expect(addJackpotPenalty(0, 400)).toBe(200);
    expect(addJackpotPenalty(1400, 400)).toBe(1500);
  });
});
