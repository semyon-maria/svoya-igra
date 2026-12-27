import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { PackEditorPage } from '../src/pages/PackEditorPage';

describe('Редактор пакета', () => {
  it('добавляет медиа независимо в вопрос и правильный ответ', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const questionInput = screen.getByLabelText('Медиа вопроса') as HTMLInputElement;
    const answerInput = screen.getByLabelText('Медиа правильного ответа') as HTMLInputElement;
    const image = new File(['image'], 'picture.png', { type: 'image/png' });
    const audio = new File(['audio'], 'answer.mp3', { type: 'audio/mpeg' });
    fireEvent.change(questionInput, { target: { files: [image] } });
    fireEvent.change(answerInput, { target: { files: [audio] } });
    expect(screen.getByAltText('Медиа вопроса')).toBeInTheDocument();
    expect(screen.getByText('answer.mp3')).toBeInTheDocument();
    expect(questionInput.files?.[0]).toBe(image);
    expect(answerInput.files?.[0]).toBe(audio);
  });

  it('объясняет простой порядок работы и прячет настройки пакета', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    expect(screen.getByText(/Раунды, темы и вопросы собраны в одном дереве/)).toBeInTheDocument();
    expect(screen.getByText('Параметры пакета')).toBeInTheDocument();
    expect(screen.getByText('КАРТОЧКА ВОПРОСА')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Структура пакета' })).toBeInTheDocument();
  });

  it('настраивает и очищает индивидуальный таймер вопроса', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const input = screen.getByLabelText('Индивидуальный таймер в секундах') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.getByText(/заменит общее время на сигнал и стандартный таймер ответа/)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: '42' } });
    expect(input.value).toBe('42');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
  });

  it('показывает явную кнопку сохранения пакета', async () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /Сохранить пакет/ })).toBeEnabled();
  });

  it('скачивает полный SIQ и открывает импорт SIQ или старого JSON', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Скачать \.siq/ })).toBeEnabled();
    expect(screen.getByLabelText('Импорт пака')).toHaveAttribute('accept', '.siq,.json');
  });

  it('вставляет изображение в вопрос через Ctrl+V и проверяет размер', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const textarea = screen.getByLabelText('Текст вопроса');
    const image = new File(['clipboard-image'], 'screen.png', { type: 'image/png' });

    fireEvent.paste(textarea, { clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => image }], files: [image] } });
    expect(screen.getByAltText('Медиа вопроса')).toBeInTheDocument();
    expect(screen.getByText('screen.png')).toBeInTheDocument();
    expect(textarea).toHaveValue('Новый вопрос');

    const huge = new File([new Uint8Array(6 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' });
    fireEvent.paste(textarea, { clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => huge }], files: [huge] } });
    expect(screen.getByRole('alert')).toHaveTextContent('больше 6 МБ');
    expect(screen.getByAltText('Медиа вопроса')).toBeInTheDocument();
  });

  it('не перехватывает обычную вставку текста', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const textarea = screen.getByLabelText('Текст вопроса');
    fireEvent.paste(textarea, { clipboardData: { items: [{ kind: 'string', type: 'text/plain' }], files: [] } });
    expect(screen.queryByAltText('Медиа вопроса')).not.toBeInTheDocument();
    expect(textarea).toHaveValue('Новый вопрос');
  });

  it('редактирует от 4 до 8 вариантов и выбирает правильный из списка', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Тип вопроса'), { target: { value: 'choice' } });
    expect(screen.getByLabelText('Вариант 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Вариант 4')).toBeInTheDocument();
    expect(screen.queryByLabelText('Вариант 5')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Добавить вариант' }));
    fireEvent.change(screen.getByLabelText('Вариант 5'), { target: { value: 'Пятый ответ' } });
    fireEvent.change(screen.getByLabelText('Правильный вариант'), { target: { value: 'Пятый ответ' } });
    expect(screen.getByLabelText('Правильный вариант')).toHaveValue('Пятый ответ');

    fireEvent.change(screen.getByLabelText('Тип вопроса'), { target: { value: 'noRisk' } });
    expect(screen.getByText(/Верный ответ приносит номинал/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Тип вопроса'), { target: { value: 'all' } });
    expect(screen.getByText(/Отвечают все игроки, баллы начисляет ведущий/)).toBeInTheDocument();
    expect(screen.getByText(/Номинал вопроса остаётся ориентиром/)).toBeInTheDocument();
  });

  it('перетаскивает вопросы местами в дереве с сохранением цен позиций (300 ↔ 600)', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const textInput = screen.getByLabelText('Текст вопроса');
    const priceInput = screen.getByLabelText('Стоимость');

    // Первый вопрос делаем за 300 («Альфа»).
    fireEvent.change(textInput, { target: { value: 'Вопрос Альфа' } });
    fireEvent.change(priceInput, { target: { value: '300' } });

    // Добавляем второй вопрос и делаем его за 600 («Бета»).
    fireEvent.click(screen.getByRole('button', { name: /Вопрос в «/ }));
    fireEvent.change(textInput, { target: { value: 'Вопрос Бета' } });
    fireEvent.change(priceInput, { target: { value: '600' } });

    const rowA = screen.getByRole('button', { name: 'Вопрос 300: Вопрос Альфа' });
    const rowB = screen.getByRole('button', { name: 'Вопрос 600: Вопрос Бета' });
    expect(rowA).toHaveAttribute('draggable', 'true');

    const dataTransfer = { effectAllowed: '', dropEffect: '', types: ['text/plain'], setData: vi.fn(), getData: () => '' };
    fireEvent.dragStart(rowA, { dataTransfer });
    fireEvent.dragOver(rowB, { dataTransfer });
    expect(rowB.className).toContain('is-drop-target');
    fireEvent.drop(rowB, { dataTransfer });
    fireEvent.dragEnd(rowA, { dataTransfer });

    // Цены у позиций остались [300, 600], содержимое поменялось: Альфа стоит 600, Бета стоит 300.
    expect(screen.getByRole('button', { name: 'Вопрос 300: Вопрос Бета' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вопрос 600: Вопрос Альфа' })).toBeInTheDocument();
    // Карточка редактора перешла к перетащенному вопросу Альфа с новой ценой 600.
    expect(screen.getByLabelText('Текст вопроса')).toHaveValue('Вопрос Альфа');
    expect(screen.getByLabelText('Стоимость')).toHaveValue(600);
    expect(screen.getByRole('heading', { name: 'Вопрос за 600' })).toBeInTheDocument();
  });

  it('переставляет вопрос с соседом клавишами Alt + стрелка вниз/вверх', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const textInput = screen.getByLabelText('Текст вопроса');
    fireEvent.change(textInput, { target: { value: 'Первый текст' } });
    fireEvent.change(screen.getByLabelText('Стоимость'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: /Вопрос в «/ }));
    fireEvent.change(textInput, { target: { value: 'Второй текст' } });
    fireEvent.change(screen.getByLabelText('Стоимость'), { target: { value: '200' } });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Вопрос 200: Второй текст' }), { key: 'ArrowUp', altKey: true });

    expect(screen.getByRole('button', { name: 'Вопрос 100: Второй текст' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вопрос 200: Первый текст' })).toBeInTheDocument();
  });
});
