import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Download, FileUp, Play, Plus, Save, ShieldCheck, Trash2 } from '../icons';
import { Link, useNavigate } from 'react-router';
import type { GamePack, Question, Theme } from '../../shared/types';
import { describePackError, validatePack } from '../../shared/pack';
import { Brand } from '../components/Brand';
import { MediaPicker } from '../components/MediaPicker';
import { PackTree } from '../components/editor/PackTree';
import { PackMetadataForm } from '../components/editor/PackMetadataForm';
import { emptyMetadata } from '../lib/packMetadata';
import { createSiqPackage, importPackFile } from '../lib/siq';
import { loadLocalPack, saveLocalPack } from '../lib/localPack';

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
  const navigate = useNavigate();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const round = pack.rounds[Math.min(roundIndex, pack.rounds.length - 1)]!;
  const theme = round.themes[Math.min(themeIndex, round.themes.length - 1)]!;
  const question = theme.questions[Math.min(questionIndex, theme.questions.length - 1)]!;

  useEffect(() => {
    void loadLocalPack().then((saved) => { if (saved) setPack(saved); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveLocalPack(pack).then((saved) => setNotice(saved ? 'Сохранено на этом устройстве' : 'Локальное сохранение недоступно')).catch(() => setNotice('Не удалось сохранить локально'));
    }, 700);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [pack, loaded]);

  const updatePack = (updater: (draft: GamePack) => void) => {
    setPack((current) => { const draft = structuredClone(current); updater(draft); return draft; });
  };
  const updateQuestion = (changes: Partial<Question>) => updatePack((draft) => {
    Object.assign(draft.rounds[roundIndex]!.themes[themeIndex]!.questions[questionIndex]!, changes);
  });
  const select = (round: number, theme: number, question: number) => { setRoundIndex(round); setThemeIndex(theme); setQuestionIndex(question); };
  const changeQuestionKind = (kind: Question['kind']) => {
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
      const saved = await saveLocalPack(pack);
      const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      setNotice(saved ? `Сохранено на этом устройстве в ${time}` : 'Локальное сохранение недоступно в этом браузере');
    } catch {
      setNotice('Не удалось сохранить локально');
    } finally {
      setSaving(false);
    }
  };
  const reportPackIssue = (reason: unknown) => {
    const issue = describePackError(pack, reason);
    if (issue.roundIndex !== undefined) select(issue.roundIndex, issue.themeIndex ?? 0, issue.questionIndex ?? 0);
    setNotice(issue.message);
    document.querySelector('.editor-status')?.scrollIntoView({ block: 'nearest' });
  };
  const importFile = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const imported = await importPackFile(new Uint8Array(await file.arrayBuffer()));
      setPack(imported); select(0, 0, 0); setNotice(`Импортировано: ${imported.title}`);
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : 'Не удалось импортировать пакет'); }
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
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : 'Не удалось сохранить пакет'); }
    finally { setExporting(false); }
  };
  const play = async () => {
    try { validatePack(pack); await saveLocalPack(pack); navigate('/'); }
    catch (reason) { reportPackIssue(reason); }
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
    if (theme.questions.length >= 20) return;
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
      <button className="tool-button" disabled={saving || !loaded} onClick={() => void saveNow()} aria-label="Сохранить пакет на этом устройстве"><Save /> {saving ? 'Сохраняем…' : 'Сохранить'}</button>
      <label className="tool-button"><FileUp /> {importing ? 'Импорт…' : 'Импорт'}<input type="file" aria-label="Импорт пака" accept=".siq,.json" onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ''; void importFile(file); }} /></label>
      <button className="tool-button" disabled={exporting} onClick={() => void exportPack()}><Download /> {exporting ? 'Упаковываем…' : 'Скачать .siq'}</button><button className="primary-button" onClick={() => void play()}><Play /> Играть</button>
    </div></header>
    <div className="editor-intro"><Link to="/" className="back-link"><ArrowLeft /> На главную</Link><div className="editor-intro-copy"><span className="section-number">СТРУКТУРА КАК В SIQUESTER</span><h1>Создайте свой пакет</h1><p>Раунды, темы и вопросы собраны в одном дереве. Выберите элемент — его содержимое откроется справа.</p></div><PackMetadataForm pack={pack} onChange={updatePack} /></div>

    <div className="editor-workspace">
      <aside className="editor-sidebar"><PackTree pack={pack} roundIndex={roundIndex} themeIndex={themeIndex} questionIndex={questionIndex} onSelect={select} onAddRound={addRound} onAddTheme={addTheme} onAddQuestion={addQuestion} onDeleteRound={deleteRound} onDeleteTheme={deleteTheme} /></aside>
      <main className="editor-main">
        <section className="selected-section-fields">
          <label>Название раунда<input aria-label="Название раунда" value={round.title} onChange={(event) => updatePack((draft) => { draft.rounds[roundIndex]!.title = event.target.value; })} /></label>
          <label>Тип раунда<select aria-label="Тип раунда" value={round.kind} onChange={(event) => updatePack((draft) => { draft.rounds[roundIndex]!.kind = event.target.value as 'standard' | 'final'; })}><option value="standard">Обычный</option><option value="final">Финальный</option></select></label>
          <label>Название темы<input aria-label="Название темы" value={theme.title} onChange={(event) => updatePack((draft) => { draft.rounds[roundIndex]!.themes[themeIndex]!.title = event.target.value; })} /></label>
        </section>
        <section className="question-form">
          <div className="question-form-heading"><div><span>КАРТОЧКА ВОПРОСА</span><h2>Вопрос за {question.price}</h2><p>{round.title} · {theme.title}</p></div><button aria-label="Удалить вопрос" title="Удалить вопрос" disabled={theme.questions.length <= 1} onClick={() => { updatePack((draft) => { draft.rounds[roundIndex]!.themes[themeIndex]!.questions.splice(questionIndex, 1); }); setQuestionIndex(Math.max(0, questionIndex - 1)); }}><Trash2 /></button></div>
          <div className="question-meta">
            <label>Стоимость<input type="number" min={1} max={1000000} value={question.price} onChange={(event) => updateQuestion({ price: Math.max(1, Number(event.target.value)) })} /></label>
            <label>Тип вопроса<select value={question.kind} onChange={(event) => changeQuestionKind(event.target.value as Question['kind'])}>
              <option value="normal">Обычный</option>
              <option value="choice">Варианты ответа (4–8)</option>
              <option value="noRisk">Без риска</option>
              <option value="auction">Аукцион</option>
              <option value="cat">Кот в мешке</option>
            </select></label>
          </div>
          <label className="editor-field"><span>Текст вопроса</span><textarea rows={5} value={question.questionText} onChange={(event) => updateQuestion({ questionText: event.target.value })} placeholder="Что нужно спросить у игроков?" /></label>
          <MediaPicker label="Медиа вопроса" value={question.questionMedia} onChange={(questionMedia) => updateQuestion({ questionMedia })} />
          {question.kind === 'noRisk' && <div className="editor-no-risk-note"><ShieldCheck /><p><strong>Верный ответ приносит номинал.</strong> Ошибка или отказ от ответа — 0 очков, штрафа нет. Вопрос автоматически получает игрок, который его выбрал (или активный игрок, если выбрал ведущий).</p></div>}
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
            <label className="editor-field"><span>Текст ответа</span><textarea rows={2} value={question.answerText} onChange={(event) => updateQuestion({ answerText: event.target.value })} /></label>
            <label className="editor-field"><span>Допустимые варианты <small>через запятую, необязательно</small></span><input value={question.acceptedAnswers.join(', ')} onChange={(event) => updateQuestion({ acceptedAnswers: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} /></label>
          </>}
          <p className="answer-help">Медиа ответа игроки увидят только после раскрытия правильного ответа.</p>
          <MediaPicker label="Медиа правильного ответа" value={question.answerMedia} onChange={(answerMedia) => updateQuestion({ answerMedia })} />
        </section>
      </main>
    </div>
    <footer className="editor-status"><span><Save /> {notice}</span><span>{pack.rounds.flatMap((item) => item.themes).flatMap((item) => item.questions).length} вопросов</span></footer>
  </div>;
}
