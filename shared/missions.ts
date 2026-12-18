export type MissionId = 'two-themes' | 'after-error' | 'high-value';

export interface Mission {
  id: MissionId;
  title: string;
  description: string;
  progress: number;
  completed: boolean;
  bonusPaid: boolean;
  themeIds: string[];
}

export interface MissionEvent {
  type: 'correct';
  themeId: string;
  price: number;
  afterError: boolean;
}

export function createMission(id: MissionId): Mission {
  const copy = {
    'two-themes': ['Разведка', 'Выиграйте два обычных вопроса из разных тем'],
    'after-error': ['Второй шанс', 'Дайте правильный ответ после ошибки соперника'],
    'high-value': ['Высокая ставка', 'Выиграйте обычный вопрос стоимостью не ниже 400'],
  } as const;
  return {
    id,
    title: copy[id][0],
    description: copy[id][1],
    progress: 0,
    completed: false,
    bonusPaid: false,
    themeIds: [],
  };
}

export function advanceMission(mission: Mission, event: MissionEvent): Mission {
  if (mission.completed || event.type !== 'correct') return mission;
  if (mission.id === 'two-themes') {
    const themeIds = mission.themeIds.includes(event.themeId)
      ? mission.themeIds
      : [...mission.themeIds, event.themeId];
    return { ...mission, themeIds, progress: themeIds.length, completed: themeIds.length >= 2 };
  }
  if (mission.id === 'after-error') {
    return { ...mission, progress: event.afterError ? 1 : 0, completed: event.afterError };
  }
  return { ...mission, progress: event.price >= 400 ? 1 : 0, completed: event.price >= 400 };
}
