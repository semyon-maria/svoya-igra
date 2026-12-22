import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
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

  it('показывает явную кнопку сохранения пакета', async () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: /Сохранить пакет/ })).toBeEnabled();
  });

  it('скачивает полный SIQ и открывает импорт SIQ или старого JSON', () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Скачать \.siq/ })).toBeEnabled();
    expect(screen.getByLabelText('Импорт пака')).toHaveAttribute('accept', '.siq,.json');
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
  });
});
