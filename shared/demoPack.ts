import type { GamePack, Question, Theme } from './types';

interface QuestionInput {
  text: string;
  answer: string;
  kind?: Question['kind'];
  options?: string[];
  accepted?: string[];
  questionMedia?: Question['questionMedia'];
  answerMedia?: Question['answerMedia'];
}

function question(round: number, theme: number, index: number, input: QuestionInput): Question {
  return {
    id: `n-${round}-${theme}-${index}`,
    kind: input.kind ?? 'normal',
    ...(input.options ? { options: input.options } : {}),
    price: index * 100,
    questionText: input.text,
    answerText: input.answer,
    acceptedAnswers: input.accepted ?? [],
    played: false,
    ...(input.questionMedia ? { questionMedia: input.questionMedia } : {}),
    ...(input.answerMedia ? { answerMedia: input.answerMedia } : {}),
  };
}

function theme(round: number, index: number, title: string, inputs: QuestionInput[]): Theme {
  return {
    id: `theme-${round}-${index}`,
    title,
    questions: inputs.map((input, questionIndex) => question(round, index, questionIndex + 1, input)),
  };
}

export const demoPack: GamePack = {
  id: 'demo-neon-studio',
  title: 'Неоновая студия',
  description: 'Демо-пакет для знакомства: география, наука, культура, технологии и медиа.',
  rounds: [
    {
      id: 'round-1',
      title: 'Первый раунд',
      kind: 'standard',
      themes: [
        theme(1, 1, 'Вокруг света', [
          { text: 'Какая страна одновременно находится в Европе и Азии и имеет столицу Анкару?', answer: 'Турция', accepted: ['турция'] },
          { text: 'Какое озеро считается самым глубоким на Земле?', answer: 'Байкал', accepted: ['озеро байкал'] },
          { text: 'Столица Австралии?', answer: 'Канберра' },
          {
            text: 'Какая река протекает через Париж?',
            answer: 'Сена',
            kind: 'choice',
            options: ['Темза', 'Дунай', 'Рейн', 'Сена', 'Висла', 'Эльба'],
          },
          { text: 'Какая страна занимает самую большую площадь в Южной Америке?', answer: 'Бразилия' },
        ]),
        theme(1, 2, 'Наука и природа', [
          { text: 'Какая планета Солнечной системы ближе всего к Солнцу?', answer: 'Меркурий' },
          { text: 'Какой химический элемент обозначается символом O?', answer: 'Кислород' },
          {
            text: 'Посмотрите на табло: какое число находится на центральном экране?',
            answer: '300',
            accepted: ['триста'],
            questionMedia: { id: 'demo-visual', kind: 'image', src: '/media/demo-visual.svg', mime: 'image/svg+xml', title: 'Три игровых табло' },
            answerMedia: { id: 'demo-answer-tone', kind: 'audio', src: '/media/demo-tone.wav', mime: 'audio/wav', title: 'Сигнал правильного ответа' },
          },
          { text: 'Как называется процесс превращения жидкости в пар?', answer: 'Испарение', accepted: ['парообразование'] },
          { text: 'Какое животное является самым крупным из ныне живущих?', answer: 'Синий кит', accepted: ['синий кит', 'голубой кит'] },
        ]),
        theme(1, 3, 'Кино и музыка', [
          { text: 'Сколько струн у классической скрипки?', answer: '4', accepted: ['четыре'] },
          { text: 'Кто написал музыку к балету «Лебединое озеро»?', answer: 'Пётр Чайковский', accepted: ['чайковский'] },
          {
            text: 'Прослушайте звук. Сколько коротких сигналов вы услышали?',
            answer: '3',
            accepted: ['три'],
            questionMedia: { id: 'demo-tone', kind: 'audio', src: '/media/demo-tone.wav', mime: 'audio/wav', title: 'Три коротких сигнала' },
          },
          { text: 'Какая студия создала мультфильмы «Тачки» и «Коко»?', answer: 'Pixar', accepted: ['пиксар'] },
          { text: 'Какой инструмент имеет 88 клавиш?', answer: 'Фортепиано', accepted: ['пианино'] },
        ]),
        theme(1, 4, 'Просто разное', [
          { text: 'Сколько граней у обычного игрального кубика?', answer: '6', accepted: ['шесть'] },
          { text: 'Как называется список блюд в ресторане?', answer: 'Меню' },
          { text: 'Какой цвет получается при смешении синего и жёлтого?', answer: 'Зелёный', accepted: ['зеленый'] },
          { text: 'Сколько дней в високосном году?', answer: '366', kind: 'noRisk' },
          { text: 'Как называется фигура с тремя сторонами?', answer: 'Треугольник', kind: 'cat' },
        ]),
      ],
    },
    {
      id: 'round-2',
      title: 'Второй раунд',
      kind: 'standard',
      themes: [
        theme(2, 1, 'Технологии', [
          { text: 'Что означает аббревиатура WWW?', answer: 'World Wide Web', accepted: ['world wide web', 'всемирная паутина'] },
          { text: 'Как называется двоичная единица из нуля или единицы?', answer: 'Бит' },
          { text: 'Какой протокол передаёт веб-страницы с шифрованием?', answer: 'HTTPS', accepted: ['https'] },
          {
            text: 'Посмотрите короткое видео и назовите главный природный объект в кадре.',
            answer: 'Цветок',
            accepted: ['цветок', 'цветы'],
            questionMedia: { id: 'demo-flower-video', kind: 'video', src: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', mime: 'video/mp4', title: 'Цветок в движении' },
            answerMedia: { id: 'demo-flower-answer', kind: 'video', src: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', mime: 'video/mp4', title: 'Правильный ответ в видео' },
          },
          { text: 'Как называется программа для просмотра сайтов?', answer: 'Браузер' },
        ]),
        theme(2, 2, 'История', [
          { text: 'В каком году человек впервые полетел в космос?', answer: '1961', accepted: ['1961'] },
          { text: 'Кто был первым человеком в космосе?', answer: 'Юрий Гагарин', accepted: ['гагарин'] },
          { text: 'Как назывался древнеримский центр общественной жизни?', answer: 'Форум' },
          { text: 'Какая империя построила Мачу-Пикчу?', answer: 'Инки', accepted: ['империя инков'] },
          { text: 'Как называлась письменность Древнего Египта?', answer: 'Иероглифы', accepted: ['иероглифическая письменность'] },
        ]),
        theme(2, 3, 'Слова и книги', [
          { text: 'Кто написал роман «Преступление и наказание»?', answer: 'Фёдор Достоевский', accepted: ['достоевский'] },
          { text: 'Как называется слово, противоположное по значению другому слову?', answer: 'Антоним' },
          { text: 'Сколько актов обычно в классической пьесе Шекспира?', answer: '5', accepted: ['пять'] },
          { text: 'Какой роман начинается с истории семьи Буэндиа?', answer: 'Сто лет одиночества' },
          { text: 'Как называется краткое поучительное произведение с моралью?', answer: 'Басня' },
        ]),
        theme(2, 4, 'Спорт и игры', [
          { text: 'Сколько очков даёт попадание в корзину из-за дуги в баскетболе?', answer: '3', accepted: ['три'] },
          { text: 'Какая фигура в шахматах ходит по диагонали?', answer: 'Слон', accepted: ['офицер'] },
          { text: 'Сколько периодов в классическом хоккейном матче?', answer: '3', accepted: ['три'] },
          { text: 'В какой игре используются карточки «+4» и «пропусти ход»?', answer: 'UNO', accepted: ['уно'] },
          { text: 'Как называется спортивная дисциплина с последовательным плаванием, велосипедом и бегом?', answer: 'Триатлон', kind: 'auction' },
        ]),
      ],
    },
    {
      id: 'round-final',
      title: 'Финал',
      kind: 'final',
      themes: [
        {
          id: 'final-science',
          title: 'Вселенная',
          questions: [{
            id: 'final-1', kind: 'normal', price: 100, played: false,
            questionText: 'Какая галактика содержит Солнечную систему?',
            answerText: 'Млечный Путь', acceptedAnswers: ['млечный путь'],
          }],
        },
        {
          id: 'final-culture',
          title: 'Культура',
          questions: [{
            id: 'final-2', kind: 'normal', price: 100, played: false,
            questionText: 'Какой художник отрезал себе часть уха?',
            answerText: 'Винсент Ван Гог', acceptedAnswers: ['ван гог'],
          }],
        },
        {
          id: 'final-geography',
          title: 'Земля',
          questions: [{
            id: 'final-3', kind: 'normal', price: 100, played: false,
            questionText: 'Какая страна имеет наибольшее число действующих вулканов?',
            answerText: 'Индонезия', acceptedAnswers: ['индонезия'],
          }],
        },
      ],
    },
  ],
};
