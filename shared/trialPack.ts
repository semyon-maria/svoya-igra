import type { GamePack, Question } from './types';

function question(id: string, price: number, questionText: string, answerText: string, extra: Partial<Question> = {}): Question {
  return { id, kind: 'normal', price, questionText, answerText, acceptedAnswers: [], played: false, ...extra };
}

export const trialPack: GamePack = {
  id: 'quick-trial-with-bots',
  title: 'Быстрый пробный раунд',
  description: 'Восемь вопросов для проверки медиа, специальных правил и дополнительных механик, затем блиц и финал.',
  rounds: [
    {
      id: 'trial-round',
      title: 'Пробный раунд',
      kind: 'standard',
      themes: [
        {
          id: 'trial-media',
          title: 'Медиа',
          questions: [
            question('trial-image', 100, 'Посмотрите на изображение: какое число находится на центральном экране?', '300', {
              acceptedAnswers: ['триста'],
              questionMedia: { id: 'demo-visual', kind: 'image', src: '/media/demo-visual.svg', mime: 'image/svg+xml', title: 'Три игровых табло' },
              answerMedia: { id: 'demo-answer-tone', kind: 'audio', src: '/media/demo-tone.wav', mime: 'audio/wav', title: 'Сигнал правильного ответа' },
            }),
            question('trial-audio', 200, 'Прослушайте звук. Сколько коротких сигналов вы услышали?', '3', {
              acceptedAnswers: ['три'],
              questionMedia: { id: 'demo-tone', kind: 'audio', src: '/media/demo-tone.wav', mime: 'audio/wav', title: 'Три коротких сигнала' },
            }),
            question('trial-video', 300, 'Посмотрите короткое видео и назовите главный природный объект в кадре.', 'Цветок', {
              acceptedAnswers: ['цветок', 'цветы'],
              questionMedia: { id: 'demo-flower-video', kind: 'video', src: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', mime: 'video/mp4', title: 'Цветок в движении' },
            }),
          ],
        },
        {
          id: 'trial-special',
          title: 'Особые правила',
          questions: [
            question('trial-normal', 100, 'Какая планета Солнечной системы ближе всего к Солнцу?', 'Меркурий'),
            question('trial-cat', 200, 'Как называется фигура с тремя сторонами?', 'Треугольник', { kind: 'cat' }),
            question('trial-auction', 300, 'Как называется спортивная дисциплина с последовательным плаванием, велосипедом и бегом?', 'Триатлон', { kind: 'auction' }),
            question('trial-choice', 400, 'Какой газ составляет большую часть атмосферы Земли?', 'Азот', {
              kind: 'choice',
              options: ['Кислород', 'Углекислый газ', 'Азот', 'Аргон', 'Водород', 'Неон'],
            }),
            question('trial-norisk', 500, 'Сколько минут в одном часе?', '60', {
              kind: 'noRisk',
              acceptedAnswers: ['60 минут', 'шестьдесят'],
            }),
          ],
        },
      ],
    },
    {
      id: 'trial-final-round',
      title: 'Финал',
      kind: 'final',
      themes: [{
        id: 'trial-final-theme',
        title: 'Вселенная',
        questions: [question('trial-final', 100, 'Какая галактика содержит Солнечную систему?', 'Млечный Путь', { acceptedAnswers: ['млечный путь'] })],
      }],
    },
  ],
};
