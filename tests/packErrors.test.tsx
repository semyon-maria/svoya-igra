import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { demoPack } from '../shared/demoPack';
import { collectPackIssues, describePackError, validatePack } from '../shared/pack';
import { importPackFile } from '../src/lib/siq';
import { uploadPackToRoom } from '../src/lib/roomPack';
import { PackEditorPage } from '../src/pages/PackEditorPage';

function makeUserBrokenPack() {
  // Повторяем точную картину из сообщения пользователя: 8 ошибок too_small по паку.
  const base = structuredClone(demoPack);
  const sampleRound = base.rounds[0]!;
  const sampleTheme = sampleRound.themes[0]!;
  const sampleQuestion = { ...sampleTheme.questions[0]!, questionMedia: undefined, answerMedia: undefined };
  base.rounds.splice(2);
  base.rounds.push({
    ...sampleRound,
    id: crypto.randomUUID(),
    title: 'Финальный раунд теста',
    kind: 'standard',
    themes: Array.from({ length: 5 }, (_, index) => ({
      ...sampleTheme,
      id: crypto.randomUUID(),
      title: `Тема ${index + 1}`,
      questions: Array.from({ length: 5 }, (_, q) => ({ ...sampleQuestion, id: crypto.randomUUID(), price: (q + 1) * 100, questionText: `Вопрос ${q + 1}`, answerText: `Ответ ${q + 1}` })),
    })),
  });
  const broken = base;
  for (const round of broken.rounds) for (const theme of round.themes) for (const q of theme.questions) {
    q.questionMedia = undefined;
    q.answerMedia = undefined;
  }
  broken.rounds[0]!.themes[0]!.questions[0]!.answerText = '';
  broken.rounds[0]!.themes[1]!.questions[0]!.questionText = '';
  broken.rounds[0]!.themes[1]!.questions[0]!.answerText = '';
  for (let q = 0; q < 5; q += 1) broken.rounds[2]!.themes[4]!.questions[q]!.answerText = '';
  return broken;
}

describe('Читаемые ошибки пакета вместо сырого JSON Zod', () => {
  it('форматирует все 8 пустых полей одним списком на русском без JSON', () => {
    const broken = makeUserBrokenPack();
    let reason: unknown;
    try { validatePack(broken); } catch (error) { reason = error; }
    const issue = describePackError(broken, reason);
    expect(issue.message).not.toMatch(/"origin"|"too_small"|Too small|^\[/);
    expect(issue.message).toContain('Ошибок: 8');
    expect(issue.message).toContain('заполните правильный ответ');
    expect(issue.message).toContain('заполните текст вопроса');
    const items = collectPackIssues(broken, reason);
    expect(items).toHaveLength(8);
  });

  it('разбирает ошибку, внутри которой уже лежит JSON-строка issues', () => {
    const rawIssues = [
      { origin: 'string', code: 'too_small', minimum: 1, inclusive: true, path: ['rounds', 0, 'themes', 0, 'questions', 0, 'answerText'], message: 'Too small' },
    ];
    const issue = describePackError(demoPack, new Error(JSON.stringify(rawIssues)));
    expect(issue.message).not.toContain('origin');
    expect(issue.message).toContain('заполните правильный ответ');
  });

  it('uploadPackToRoom отклоняет битый пакет русским текстом до любых сетевых запросов', async () => {
    await expect(uploadPackToRoom(makeUserBrokenPack(), {} as never)).rejects.toThrow(/заполните правильный ответ/);
    await uploadPackToRoom(makeUserBrokenPack(), {} as never).catch((reason: unknown) => {
      const message = (reason as Error).message;
      expect(message).not.toContain('"origin"');
      expect(message).not.toContain('too_small');
    });
  });

  it('позволяет открыть .json с пустыми ответами в редакторе, но не пропускает сломанную структуру', async () => {
    const broken = makeUserBrokenPack();
    const bytes = new TextEncoder().encode(JSON.stringify(broken));
    await expect(importPackFile(bytes)).rejects.toThrow(/заполните/);

    const imported = await importPackFile(bytes, { allowIncomplete: true });
    expect(imported.rounds[0]!.themes[0]!.questions[0]!.answerText).toBe('');
    expect(imported.rounds[2]!.themes[4]!.questions[4]!.answerText).toBe('');

    const badStructure = structuredClone(broken) as unknown as Record<string, unknown>;
    (badStructure.rounds as Array<{ themes: Array<{ questions: Array<Record<string, unknown>> }> }>)[0]!.themes[0]!.questions[1]!.price = -50;
    await expect(importPackFile(new TextEncoder().encode(JSON.stringify(badStructure)), { allowIncomplete: true })).rejects.toThrow();
  });

  it('в редакторе показывает кликабельный чек-лист ошибок и убирает пункты по мере заполнения', async () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    await screen.findByLabelText('Текст вопроса');
    fireEvent.change(screen.getByLabelText('Текст ответа'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));

    const panel = await screen.findByRole('alert');
    expect(panel.className).toContain('pack-issues-panel');
    expect(panel.textContent).toContain('Что нужно поправить (1)');
    expect(panel.textContent).not.toContain('too_small');
    expect(screen.getByRole('status').textContent).toContain('заполните правильный ответ');

    const itemButton = panel.querySelector('button')!;
    fireEvent.click(itemButton);
    await waitFor(() => expect(screen.getByLabelText('Текст ответа')).toHaveFocus());

    fireEvent.change(screen.getByLabelText('Текст ответа'), { target: { value: 'Париж' } });
    await waitFor(() => expect(screen.queryByText(/Что нужно поправить/)).not.toBeInTheDocument());
  });

  it('импорт незаполненного .json в редактор сразу открывает чек-лист всех проблем', async () => {
    render(<MemoryRouter><PackEditorPage /></MemoryRouter>);
    const input = await screen.findByLabelText('Импорт пака');
    const file = new File([JSON.stringify(makeUserBrokenPack())], 'pack.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText(/Что нужно поправить \(8\)/)).toBeInTheDocument());
    expect(document.querySelector('.pack-issues-panel')?.textContent).not.toContain('too_small');
  });
});
