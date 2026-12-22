export interface BotAnswerSource {
  answerText: string;
  options?: string[];
}

const wrongAnswers = ['Не знаю', 'Пас', 'Кажется, Лондон', 'У меня другой вариант'];

export const botNames = ['Мия', 'Макс', 'Роби', 'Софи', 'Лев', 'Ника', 'Тима'] as const;

export function chooseBotAnswer(question: BotAnswerSource, skill: number, random: () => number = Math.random): string {
  const options = question.options ?? [];
  if (options.length > 0) {
    const wrongOptions = options.filter((option) => option !== question.answerText);
    if (random() < Math.max(0, Math.min(1, skill)) || wrongOptions.length === 0) return question.answerText;
    return wrongOptions[Math.floor(random() * wrongOptions.length)] ?? wrongOptions[0]!;
  }
  if (random() < Math.max(0, Math.min(1, skill))) return question.answerText;
  return wrongAnswers[Math.floor(random() * wrongAnswers.length)] ?? wrongAnswers[0]!;
}

export function chooseBlitzAnswer(question: BotAnswerSource, skill: number, random: () => number = Math.random): string {
  return chooseBotAnswer(question, skill, random);
}
