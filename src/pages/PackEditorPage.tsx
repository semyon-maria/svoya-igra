import { useEffect, useRef, useState, type ClipboardEvent as ReactClipboardEvent } from 'react';
import { ArrowLeft, Check, Download, FileUp, Play, Plus, Save, ShieldCheck, Trash2, UsersRound } from '../icons';
import { Link, useNavigate } from 'react-router';
import type { GamePack, Question, Theme } from '../../shared/types';
import { collectPackIssues, describePackError, validatePack, type PackIssueItem } from '../../shared/pack';
import { Brand } from '../components/Brand';
import { InterfaceThemeToggle } from '../components/InterfaceThemeToggle';
import { MediaPicker } from '../components/MediaPicker';
import { createMediaFromFile } from '../lib/mediaFile';
import { PackTree } from '../components/editor/PackTree';
import { PackMetadataForm } from '../components/editor/PackMetadataForm';
import { emptyMetadata } from '../lib/packMetadata';
import { createSiqPackage, importPackFile } from '../lib/siq';
import { loadEditorDraft, saveEditorDraft, saveLocalPack } from '../lib/localPack';
import { swapQuestionsWithSlotPrices, type QuestionPos } from '../lib/packEdit';

function pluralQuestions(count: number): string {
  const m100 = count % 100;
  const m10 = count % 10;
  if (m100 >= 11 && m100 <= 19) return 'вопросов';
  if (m10 === 1) return 'вопрос';
  if (m10 >= 2 && m10 <= 4) return 'вопроса';
  return 'вопросов';
}

function makeQuestion(price = 100): Question {
  return { id: crypto.randomUUID(), kind: 'normal', price, questionText: 'Новый вопрос', answerText: 'Ответ', acceptedAnswers: [], played: false };
}
function makeTheme(): Theme {
  return { id: crypto.randomUUID(), title: 'Новая тема', questions: [makeQuestion()] };
}
function emptyPack(): GamePack {
  return { id: crypto.randomUUID(), title: 'Мой пакет', description: 'Вопросы для хорошей компании', metadata: { ...emptyMetadata }, rounds: [{ id: crypto.randomUUID(), title: 'Первый раунд', kind: 'standard', themes: [makeTheme()] }] };
}

export function PackEditorPage() {
  const [pack, setPack] = useState<GamePack>(emptyPack);
  const [roundIndex, setRoundIndex] = useState(0);
  const [themeIndex, setThemeIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [notice, setNotice] = useState('Изменения сохраняются автоматически. Кнопка «Сохранить» фиксирует пакет сразу');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pasteMediaError, setPasteMediaError] = useState('');
  const [packIssues, setPackIssues] = useState<PackIssueItem[]>([]);
  const navigate = useNavigate();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const packRef = useRef(pack);
  packRef.current = pack;
  const dirtyRef = useRef(false);
  const loadFailedRef = useRef(false);
  const round = pack.rounds[Math.min(roundIndex, pack.rounds.length - 1)]!;
  const theme = round.themes[Math.min(themeIndex, round.themes.length - 1)]!;
  const question = theme.questions[Math.min(questionIndex, theme.questions.length - 1)]!;
  const totalQuestions = pack.rounds.flatMap((item) => item.themes).flatMap((item) => item.questions).length;
  const questionAt = (item: PackIssueItem) => pack.rounds[item.roundIndex ?? -1]?.themes[item.themeIndex ?? -1]?.questions[item.questionIndex ?? -1];
  // Пункты с пустым текстом скрываем сами, как только автор его заполнил.
  const visiblePackIssues = packIssues.filter((item) => {
    if (item.field !== 'questionText' && item.field !== 'answerText') return true;
    const target = questionAt(item);
    if (!target) return false;
    return !(item.field === 'questionText' ? target.questionText : target.answerText)?.trim();
  });

  useEffect(() => {
    void loadEditorDraft()
      .then((saved) => { if (!dirtyRef.current && saved) setPack(saved); setLoaded(true); })
      .catch(() => { loadFailedRef.current = true; setLoaded(true); });
  }, []);

  useEffect(() => {
    if (!loaded || loadFailedRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveEditorDraft(pack).then((saved) => {
        if (dirtyRef.current) setNotice(saved ? 'Черновик сохранён на этом устройстве' : 'Автосохранение недоступно — нажмите «Скачать .siq», чтобы не потерять пакет');
      }).catch(() => setNotice('Не удалось автоматически сохранить черновик'));
    }, 700);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [pack, loaded]);

  // Сбрасываем несохранённые правки при закрытии вкладки и уходе из редактора.
  useEffect(() => {
    const flush = () => {
      if (dirtyRef.current && !loadFailedRef.current) void saveEditorDraft(packRef.current).catch(() => false);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      flush();
    };
  }, []);

  const updatePack = (updater: (draft: GamePack) => void) => {
    dirtyRef.current = true;
    setPack((current) => { const draft = structuredClone(current); updater(draft); return draft; });
  };
  const updateQuestion = (changes: Partial<Question>) => updatePack((draft) => {
    Object.assign(draft.rounds[roundIndex]!.themes[themeIndex]!.questions[questionIndex]!, changes);
  });
  const pasteQuestionImage = (event: ReactClipboardEvent<HTMLDivElement>) => {
    const item = Array.from(event.clipboardData.items).find((entry) => entry.kind === 'file' && entry.type.startsWith('image/'));
    const file = item?.getAsFile() ?? Array.from(event.clipboardData.files).find((candidate) => candidate.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    const result = createMediaFromFile(file);
    if (!result.media) {
      setPasteMediaError(result.error ?? 'Не удалось вставить изображение.');
      return;
    }
    setPasteMediaError('');
    updateQuestion({ questionMedia: result.media });
  };
  const select = (round: number, theme: number, question: number) => { setRoundIndex(round); setThemeIndex(theme); setQuestionIndex(question); };
  const swapQuestions = (from: QuestionPos, to: QuestionPos) => {
    const result = swapQuestionsWithSlotPrices(packRef.current, from, to);
    if (!result) return;
    dirtyRef.current = true;
    setPack(result.pack);
    select(result.selected.roundIndex, result.selected.themeIndex, result.selected.questionIndex);
    setNotice(`Вопросы поменяны местами — цены остались на своих позициях: ${result.priceFrom} и ${result.priceTo}`);
  };
  const changeQuestionKind = (kind: Question['kind']) => {
    if (round.kind === 'final') kind = 'normal';
    if (kind === 'choice') {
      const same = (a: string, b: string) => a.toLocaleLowerCase('ru-RU') === b.toLocaleLowerCase('ru-RU');
      const first = question.answerText.trim() || 'Вариант 1';
      const options = [first];
      for (const item of question.options ?? []) {
        const value = item.trim();
        if (value && !options.some((existing) => same(existing, value))) options.push(value);
      }
      let n = 2;
      while (options.length < 4) {
        const candidate = `Вариант ${n++}`;
        if (!options.some((existing) => same(existing, candidate))) options.push(candidate);
      }
      updateQuestion({ kind, options: options.slice(0, 8), answerText: options[0], acceptedAnswers: [] });
      return;
    }
    updateQuestion({ kind, options: undefined });
  };
  const updateOption = (index: number, value: string) => {
    const options = [...(question.options ?? [])];
    const previous = options[index];
    options[index] = value;
    updateQuestion({ options, answerText: previous === question.answerText ? value : question.answerText });
  };
  const addOption = () => {
    const options = [...(question.options ?? [])];
    if (options.length >= 8) return;
    let n = options.length + 1;
    let candidate = `Вариант ${n}`;
    while (options.some((item) => item.trim().toLocaleLowerCase('ru-RU') === candidate.toLocaleLowerCase('ru-RU'))) {
      n += 1;
      candidate = `Вариант ${n}`;
    }
    updateQuestion({ options: [...options, candidate] });
  };
  const removeOption = (index: number) => {
    const options = [...(question.options ?? [])];
    if (options.length <= 4) return;
    options.splice(index, 1);
    updateQuestion({ options, answerText: options.includes(question.answerText) ? question.answerText : options[0] ?? '' });
  };
  const saveNow = async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaving(true);
    try {
      const saved = await saveEditorDraft(pack);
      let librarySaved = false;
      try { validatePack(pack); librarySaved = await saveLocalPack(pack); } catch { librarySaved = false; }
      dirtyRef.current = false;
      const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      if (!saved) setNotice('Черновик не сохранился в браузере — скачайте архив .siq, чтобы не потерять работу');
      else if (librarySaved) setNotice(`Сохранено на этом устройстве в ${time}. Пакет готов к игре`);
      else setNotice(`Черновик сохранён в ${time}, но есть ошибки — нажмите «Играть» или «Скачать .siq» для проверки`);
    } catch {
      setNotice('Не удалось сохранить локально');
    } finally {
      setSaving(false);
    }
  };
  const reportPackIssue = (reason: unknown) => {
    const issue = describePackError(pack, reason);
    const items = collectPackIssues(pack, reason);
    setPackIssues(items);
    if (issue.roundIndex !== undefined) select(issue.roundIndex, issue.themeIndex ?? 0, issue.questionIndex ?? 0);
    setNotice(items.length > 1
      ? `Пакет пока нельзя запустить — ошибок: ${items.length}. Список с переходами — вверху карточки`
      : issue.message);
    window.setTimeout(() => {
      document.querySelector(items.length > 1 ? '.pack-issues-panel' : '.editor-status')?.scrollIntoView?.({ block: items.length > 1 ? 'start' : 'nearest' });
    }, 40);
  };
  const goToIssue = (item: PackIssueItem) => {
    const r = item.roundIndex ?? 0;
    const t = item.themeIndex ?? 0;
    const q = item.questionIndex ?? 0;
    select(r, t, q);
    window.setTimeout(() => {
      const label = item.field === 'questionText' ? 'Текст вопроса' : item.field === 'answerText' ? 'Текст ответа' : '';
      const field = label
        ? document.querySelector<HTMLElement>(`textarea[aria-label="${label}"]`)
        : document.querySelector<HTMLElement>('.question-form input, .question-form select');
      field?.focus();
      field?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }, 50);
  };
  const importFile = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const imported = await importPackFile(new Uint8Array(await file.arrayBuffer()), { allowIncomplete: true });
      dirtyRef.current = true;
      setPack(imported); select(0, 0, 0);
      let issues: PackIssueItem[] = [];
      try { validatePack(imported); } catch (reason) { issues = collectPackIssues(imported, reason); }
      setPackIssues(issues);
      setNotice(issues.length
        ? `Пакет «${imported.title}» открыт — ошибок: ${issues.length}. Список вверху редактора`
        : `Импортировано: ${imported.title}`);
      if (issues.length) window.setTimeout(() => {
        document.querySelector('.pack-issues-panel')?.scrollIntoView?.({ block: 'start' });
      }, 40);
    } catch (reason) {
      setPackIssues(collectPackIssues(pack, reason));
      setNotice(describePackError(pack, reason).message);
    }
    finally { setImporting(false); }
  };
  const exportPack = async () => {
    try { validatePack(pack); }
    catch (reason) { reportPackIssue(reason); return; }
    setExporting(true);
    try {
      const data = await createSiqPackage(pack);
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'application/x-siq' }));
      const filename = `${pack.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'svoya-igra'}.siq`;
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Сохранён полный пакет: ${filename}`);
    } catch (reason) { reportPackIssue(reason); }
    finally { setExporting(false); }
  };
  const play = async () => {
    try { validatePack(pack); }
    catch (reason) { reportPackIssue(reason); return; }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const saved = await Promise.all([saveEditorDraft(pack), saveLocalPack(pack)]).catch(() => [false, false] as [boolean, boolean]);
    if (globalThis.indexedDB && (!saved[0] || !saved[1])) {
      setNotice('Не удалось сохранить пакет в хранилище браузера — проверьте свободное место и режим инкогнито');
      return;
    }
    dirtyRef.current = false;
    navigate('/');
  };
  const addRound = () => {
    if (pack.rounds.length >= 20) return;
    updatePack((draft) => draft.rounds.push({ id: crypto.randomUUID(), title: `Раунд ${draft.rounds.length + 1}`, kind: 'standard', themes: [makeTheme()] }));
    select(pack.rounds.length, 0, 0);
  };
  const addTheme = () => {
    if (round.themes.length >= 30) return;
    updatePack((draft) => { draft.rounds[roundIndex]!.themes.push(makeTheme()); });
    select(roundIndex, round.themes.length, 0);
  };
  const addQuestion = () => {
    if (theme.questions.length >= 20 || totalQuestions >= 500) {
      setNotice(theme.questions.length >= 20 ? 'В одной теме может быть до 20 вопросов' : 'В пакете может быть до 500 вопросов');
      return;
    }
    updatePack((draft) => { const questions = draft.rounds[roundIndex]!.themes[themeIndex]!.questions; questions.push(makeQuestion((questions.length + 1) * 100)); });
    setQuestionIndex(theme.questions.length);
  };
  const deleteRound = (index: number) => {
    if (pack.rounds.length <= 1) return;
    updatePack((draft) => { draft.rounds.splice(index, 1); });
    select(Math.max(0, Math.min(roundIndex, pack.rounds.length - 2)), 0, 0);
  };
  const deleteTheme = (index: number) => {
    if (round.themes.length <= 1) return;
    updatePack((draft) => { draft.rounds[roundIndex]!.themes.splice(index, 1); });
    select(roundIndex, Math.max(0, Math.min(themeIndex, round.themes.length - 2)), 0);
  };

  return <div className="editor-shell">
    <header className="topbar editor-topbar"><Brand /><div className="editor-title"><span>РЕДАКТОР ПАКЕТОВ</span><b>{pack.title}</b></div><div className="editor-actions">
      <InterfaceThemeToggle compact />
      <button className="tool-button" disabled={saving || !loaded} onClick={() => void saveNow()} aria-label="Сохранить пакет на этом устройстве"><Save /> {saving ? 'Сохраняем…' : 'Сохранить'}</button>
      <label className="tool-button"><FileUp /> {importing ? 'Импорт…' : 'Импорт'}<input type="file" aria-label="Импорт пака" accept=".siq,.json" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; void importFile(file); }} /></label>
      <button className="tool-button" disabled={exporting} onClick={() => void exportPack()}><Download /> {exporting ? 'Упаковываем…' : 'Скачать .siq'}</button><button className="primary-button" onClick={() => void play()}><Play /> Играть</button>
    </div></header>
    <div className="editor-intro"><Link to="/" className="back-link"><ArrowLeft /> На главную</Link><div className="editor-intro-copy"><span className="section-number">СТРУКТУРА КАК В SIQUESTER</span><h1>Создайте свой пакет</h1><p>Раунды, темы и вопросы собраны в одном дереве. Выберите элемент — его содержимое откроется справа.</p></div><PackMetadataForm pack={pack} onChange={updatePack} /></div>

    <div className="editor-workspace">
      <aside className="editor-sidebar"><PackTree pack={pack} roundIndex={roundIndex} themeIndex={themeIndex} questionIndex={questionIndex} onSelect={select} onSwapQuestions={swapQuestions} onAddRound={addRound} onAddTheme={addTheme} onAddQuestion={addQuestion} onDeleteRound={deleteRound} onDeleteTheme={deleteTheme} /></aside>
      <main className="editor-main">
        {visiblePackIssues.length > 0 && <div className="pack-issues-panel" role="alert">
          <b>Что нужно поправить ({visiblePackIssues.length}) — нажмите на пункт, чтобы перейти к вопросу:</b>
          <ul>
            {visiblePackIssues.map((item, index) => <li key={`${item.roundIndex}-${item.themeIndex}-${item.questionIndex}-${item.field}-${index}`}>
              <button type="button" onClick={() => goToIssue(item)}>{item.message}</button>
            </li>)}
          </ul>
        </div>}
        <section className="selected-section-fields">
          <label>Название раунда<input aria-label="Название раунда" maxLength={200} value={round.title} onChange={(event) => updatePack((draft) => { draft.rounds[roundIndex]!.title = event.target.value; })} /></label>
          <label>Тип раунда<select aria-label="Тип раунда" value={round.kind} onChange={(event) => {
            const kind = event.target.value as 'standard' | 'final';
            updatePack((draft) => {
              const targetRound = draft.rounds[roundIndex]!;
              targetRound.kind = kind;
              if (kind === 'final') targetRound.themes.forEach((item) => item.questions.forEach((q) => { q.kind = 'normal'; q.options = undefined; }));
            });
            if (kind === 'final') setNotice('В финальном раунде все вопросы переведены в обычный тип');
          }}><option value="standard">Обычный</option><option value="final">Финальный</option></select></label>
          <label>Название темы<input aria-label="Название темы" maxLength={200} value={theme.title} onChange={(event) => updatePack((draft) => { draft.rounds[roundIndex]!.themes[themeIndex]!.title = event.target.value; })} /></label>
        </section>
        <section className="question-form">
          <div className="question-form-heading"><div><span>КАРТОЧКА ВОПРОСА</span><h2>Вопрос за {question.price}</h2><p>{round.title} · {theme.title}</p></div><button aria-label="Удалить вопрос" title="Удалить вопрос" disabled={theme.questions.length <= 1} onClick={() => { updatePack((draft) => { draft.rounds[roundIndex]!.themes[themeIndex]!.questions.splice(questionIndex, 1); }); setQuestionIndex(Math.max(0, questionIndex - 1)); }}><Trash2 /></button></div>
          <div className="question-meta">
            <label>Стоимость<input type="number" min={1} max={1000000} value={question.price} onChange={(event) => updateQuestion({ price: Math.max(1, Number(event.target.value)) })} /></label>
            <label>Тип вопроса<select aria-label="Тип вопроса" value={round.kind === 'final' ? 'normal' : question.kind} onChange={(event) => changeQuestionKind(event.target.value as Question['kind'])}>
              <option value="normal">Обычный</option>
              {round.kind !== 'final' && <>
                <option value="choice">Варианты ответа (4–8)</option>
                <option value="noRisk">Без риска</option>
                <option value="all">Для всех · разные баллы</option>
                <option value="auction">Аукцион</option>
                <option value="cat">Кот в мешке</option>
              </>}
            </select></label>
            <label>Таймер перед ответом, сек<input aria-label="Индивидуальный таймер в секундах" type="number" min={1} max={3600} step={1} placeholder="Общий таймер" value={question.timerSeconds ?? ''} onChange={(event) => {
              const value = event.target.value;
              updateQuestion({ timerSeconds: value === '' ? undefined : Math.max(1, Math.min(3600, Math.round(Number(value)))) });
            }} /></label>
          </div>
          <p className="answer-help question-timer-help">Необязательно. Впишите от 1 до 3600 секунд — это время заменит общее время на сигнал и стандартный таймер ответа только для этого вопроса. Оставьте пустым, чтобы использовать настройки комнаты.</p>
          <div className="question-paste-area" onPaste={pasteQuestionImage}>
            <label className="editor-field"><span>Текст вопроса</span><textarea aria-label="Текст вопроса" rows={5} maxLength={20000} value={question.questionText} onChange={(event) => updateQuestion({ questionText: event.target.value })} placeholder="Что нужно спросить у игроков?" /></label>
            <MediaPicker label="Медиа вопроса" value={question.questionMedia} onChange={(questionMedia) => { setPasteMediaError(''); updateQuestion({ questionMedia }); }} />
            <p className="answer-help question-paste-hint"><strong>Быстро с фото:</strong> скопируйте картинку или сделайте скриншот и нажмите <kbd>Ctrl</kbd>+<kbd>V</kbd> в поле текста вопроса. Файл скачивать не нужно.</p>
            {pasteMediaError && <p className="form-error media-error" role="alert">{pasteMediaError}</p>}
          </div>
          {question.kind === 'noRisk' && <div className="editor-no-risk-note"><ShieldCheck /><p><strong>Верный ответ приносит номинал.</strong> Ошибка или отказ от ответа — 0 очков, штрафа нет. Вопрос автоматически получает игрок, который его выбрал (или активный игрок, если выбрал ведущий).</p></div>}
          {question.kind === 'all' && <div className="editor-no-risk-note editor-all-note"><UsersRound /><p><strong>Отвечают все игроки, баллы начисляет ведущий.</strong> После показа правильного ответа откроется окно со списком игроков. Для каждого можно указать своё изменение счёта: положительное, отрицательное или 0. Номинал вопроса остаётся ориентиром и не начисляется автоматически.</p></div>}
          <div className="answer-divider"><Check /> ПРАВИЛЬНЫЙ ОТВЕТ</div>
          {question.kind === 'choice' ? <div className="options-editor">
            <p className="answer-help">Добавьте от 4 до 8 вариантов и выберите один правильный. Игрок увидит варианты во время чтения, а после сигнала нажмёт нужный.</p>
            <div className="options-list">
              {(question.options ?? []).map((option, index) => <div className="option-row" key={index}>
                <input aria-label={`Вариант ${index + 1}`} value={option} maxLength={500} onChange={(event) => updateOption(index, event.target.value)} />
                <button type="button" aria-label={`Удалить вариант ${index + 1}`} title="Удалить вариант" disabled={(question.options?.length ?? 0) <= 4} onClick={() => removeOption(index)}><Trash2 /></button>
              </div>)}
            </div>
            <button type="button" className="secondary-button option-add" aria-label="Добавить вариант" disabled={(question.options?.length ?? 0) >= 8} onClick={addOption}><Plus /> Добавить вариант</button>
            <label className="editor-field"><span>Правильный вариант</span>
              <select aria-label="Правильный вариант" value={question.answerText} onChange={(event) => updateQuestion({ answerText: event.target.value })}>
                {(question.options ?? []).map((option, index) => <option key={index} value={option}>{option.trim() || `Вариант ${index + 1}`}</option>)}
              </select>
            </label>
          </div> : <>
            <label className="editor-field"><span>Текст ответа</span><textarea aria-label="Текст ответа" rows={2} maxLength={20000} value={question.answerText} onChange={(event) => updateQuestion({ answerText: event.target.value })} /></label>
            <label className="editor-field"><span>Допустимые варианты <small>через запятую, до 30 вариантов</small></span><input maxLength={15000} value={question.acceptedAnswers.join(', ')} onChange={(event) => updateQuestion({ acceptedAnswers: event.target.value.split(',').map((value) => value.trim().slice(0, 500)).filter(Boolean).slice(0, 30) })} /></label>
          </>}
          <p className="answer-help">Медиа ответа игроки увидят только после раскрытия правильного ответа.</p>
          <MediaPicker label="Медиа правильного ответа" value={question.answerMedia} onChange={(answerMedia) => updateQuestion({ answerMedia })} />
        </section>
      </main>
    </div>
    <footer className="editor-status" role="status" aria-live="polite"><span><Save /> {notice}</span><span>{totalQuestions} {pluralQuestions(totalQuestions)}</span></footer>
  </div>;
}
