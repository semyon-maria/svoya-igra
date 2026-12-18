export interface BlitzQuestion {
  id: string;
  questionText: string;
  answerText: string;
  acceptedAnswers: string[];
}

export const blitzBank: BlitzQuestion[] = [
  { id: 'b-01', questionText: 'Сколько цветов в радуге по традиционному делению?', answerText: '7', acceptedAnswers: ['семь'] },
  { id: 'b-02', questionText: 'Столица Италии?', answerText: 'Рим', acceptedAnswers: [] },
  { id: 'b-03', questionText: 'Как называется прибор для измерения температуры?', answerText: 'Термометр', acceptedAnswers: ['градусник'] },
  { id: 'b-04', questionText: 'Сколько минут в двух часах?', answerText: '120', acceptedAnswers: ['сто двадцать'] },
  { id: 'b-05', questionText: 'Кто написал «Войну и мир»?', answerText: 'Лев Толстой', acceptedAnswers: ['толстой', 'л н толстой'] },
  { id: 'b-06', questionText: 'Какой газ преобладает в атмосфере Земли?', answerText: 'Азот', acceptedAnswers: [] },
  { id: 'b-07', questionText: 'Сколько сторон у шестиугольника?', answerText: '6', acceptedAnswers: ['шесть'] },
  { id: 'b-08', questionText: 'Столица Японии?', answerText: 'Токио', acceptedAnswers: [] },
  { id: 'b-09', questionText: 'Как называется самая маленькая единица цифровой информации?', answerText: 'Бит', acceptedAnswers: [] },
  { id: 'b-10', questionText: 'Какой металл обозначается Au?', answerText: 'Золото', acceptedAnswers: [] },
  { id: 'b-11', questionText: 'Сколько игроков команды выходит на футбольное поле?', answerText: '11', acceptedAnswers: ['одиннадцать'] },
  { id: 'b-12', questionText: 'Как называется результат умножения?', answerText: 'Произведение', acceptedAnswers: [] },
  { id: 'b-13', questionText: 'Какой океан самый большой по площади?', answerText: 'Тихий', acceptedAnswers: ['тихий океан'] },
  { id: 'b-14', questionText: 'Кто нарисовал «Мону Лизу»?', answerText: 'Леонардо да Винчи', acceptedAnswers: ['да винчи'] },
  { id: 'b-15', questionText: 'Как называется звезда в центре Солнечной системы?', answerText: 'Солнце', acceptedAnswers: [] },
  { id: 'b-16', questionText: 'Сколько секунд в минуте?', answerText: '60', acceptedAnswers: ['шестьдесят'] },
  { id: 'b-17', questionText: 'Какой язык программирования выполняется браузером?', answerText: 'JavaScript', acceptedAnswers: ['js', 'джаваскрипт'] },
  { id: 'b-18', questionText: 'Столица Канады?', answerText: 'Оттава', acceptedAnswers: [] },
];
