export interface BotAnswerSource {
  answerText: string;
}

const wrongAnswers = ['Не знаю', 'Пас', 'Кажется, Лондон', 'У меня другой вариант'];

export const botNames = ['Мия', 'Макс', 'Роби', 'Софи', 'Лев', 'Ника', 'Тима'] as const;

export function chooseBotAnswer(question: BotAnswerSource, skill: number, random: () => number = Math.random): string {
  if (random() < Math.max(0, Math.min(1, skill))) return question.answerText;
  return wrongAnswers[Math.floor(random() * wrongAnswers.length)] ?? wrongAnswers[0]!;
}

export function chooseBlitzAnswer(question: BotAnswerSource, skill: number, random: () => number = Math.random): string {
  return chooseBotAnswer(question, skill, random);
}
