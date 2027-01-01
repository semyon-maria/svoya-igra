import { useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Check, Gamepad2, Image, Music2, Robot, Sparkles, Video, Zap } from '../icons';
import { Link, useNavigate } from 'react-router';
import { demoPack } from '../../shared/demoPack';
import { trialPack } from '../../shared/trialPack';
import { defaultFeatures, defaultRoomSettings, type GamePack } from '../../shared/types';
import { describePackError, validatePack } from '../../shared/pack';
import { Brand } from '../components/Brand';
import { InterfaceThemeToggle } from '../components/InterfaceThemeToggle';
import { Reveal } from '../components/Reveal';
import { TaglineReveal } from '../components/TaglineReveal';
import { PackChoice } from '../components/PackChoice';
import { saveSession } from '../client/session';
import type { RoomSession } from '../client/roomClient';
import { usePackLibrary } from '../client/usePackLibrary';
import { uploadPackToRoom } from '../lib/roomPack';
import { apiUrl } from '../lib/api';
import { AvatarPicker } from '../components/AvatarPicker';
import { getSavedAvatar, saveAvatarPref } from '../../shared/avatars';

type Mode = 'create' | 'join';

const faqs = [
  ['Это бесплатно для всей компании?', 'Да. Создание комнаты и подключение друзей не требуют оплаты. Регистрация тоже не нужна.'],
  ['Как друзья попадут в игру?', 'Отправьте им ссылку или шестизначный код комнаты. Каждый введёт своё имя и сразу появится в лобби.'],
  ['Не будет ли задержки при ответе?', 'Сигнал сразу отправляется на сервер. Он фиксирует первого игрока и блокирует остальные сигналы, поэтому исход не зависит от скорости интерфейса.'],
  ['Можно играть со своими вопросами?', 'Да. Откройте редактор, создайте раунды и темы или импортируйте готовый пакет в формате SIQ.'],
  ['Какие медиа поддерживаются?', 'В вопрос и правильный ответ можно добавить изображение, аудио или видео размером до 6 МБ.'],
  ['Новые механики обязательны?', 'Нет. Серию, дуэли, блиц, миссии и джекпот ведущий включает или отключает перед началом игры.'],
] as const;

export function HomePage() {
  const [mode, setMode] = useState<Mode>('create');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const { customPack, loading: packLoading, importing: packImporting, importError, importPack } = usePackLibrary();
  const selectedPack = selectedPackId === demoPack.id || !customPack ? demoPack : customPack;
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!name.trim()) return setError('Представьтесь, чтобы друзья узнали вас');
    if (mode === 'join' && code.trim().length !== 6) return setError('Код комнаты состоит из 6 символов');
    const roomCode = code.trim().toUpperCase();
    const packToUpload: GamePack | null = mode === 'create' && selectedPack.id !== demoPack.id ? selectedPack : null;
    if (packToUpload) {
      try { validatePack(packToUpload); }
      catch (reason) { setError(describePackError(packToUpload, reason).message); return; }
    }
    setBusy(true);
    let data: RoomSession & { error?: string };
    try {
      const response = await fetch(apiUrl(mode === 'create' ? '/api/rooms' : `/api/rooms/${roomCode}/join`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(mode === 'create'
          ? { name: name.trim(), pack: demoPack, features: defaultFeatures, settings: defaultRoomSettings }
          : { name: name.trim(), avatar }),
      });
      data = await response.json().catch(() => ({})) as RoomSession & { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Не удалось открыть комнату');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Проверьте соединение и повторите');
      setBusy(false);
      return;
    }

    saveAvatarPref(avatar);
    saveSession(data);
    try {
      if (packToUpload) await uploadPackToRoom(packToUpload, data);
      navigate(`/room/${data.code}`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Не удалось загрузить выбранный пакет в комнату';
      navigate(`/room/${data.code}`, { state: { packUploadError: `${message}. Комната создана с демо-пакетом — пакет можно загрузить в лобби.` } });
    } finally {
      setBusy(false);
    }
  };

  const startTrial = async () => {
    setError('');
    setBusy(true);
    try {
      const response = await fetch(apiUrl('/api/rooms'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || 'Ведущий',
          pack: trialPack,
          features: { streak: true, duel: true, blitz: true, missions: true, jackpot: true },
          settings: { ...defaultRoomSettings, readingSpeed: 60, buzzSeconds: 5 },
          bots: 3,
        }),
      });
      const data = await response.json().catch(() => ({})) as RoomSession & { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Не удалось создать пробную игру');
      saveSession(data);
      navigate(`/room/${data.code}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Проверьте соединение и повторите');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell home-shell">
      <a className="skip-link" href="#main-content">К основному содержимому</a>
      <header className="topbar home-topbar">
        <Brand />
        <nav className="home-nav" aria-label="Основная навигация">
          <a href="#possibilities">Возможности</a>
          <a href="#how-to-play">Как начать</a>
          <Link to="/editor">Редактор <ArrowUpRight /></Link>
        </nav>
        <div className="home-topbar-end">
          <InterfaceThemeToggle compact />
          <span className="free-badge"><span /> БЕСПЛАТНО</span>
        </div>
      </header>

      <main id="main-content">
        <section className="hero">
          <div className="hero-copy">
            <h1 className="heading-1">Сыграйте в свою<br /> викторину вместе<br /><em>с друзьями</em></h1>
            <p className="hero-lead body-3">Создайте комнату, отправьте код и открывайте вопросы на общем экране. Без регистрации и лишних пауз перед ответом.</p>
            <div className="hero-proof caption-2">
              <span><Zap /> Мгновенный сигнал</span>
              <span><Gamepad2 /> От 2 до 8 игроков</span>
              <span><Check /> Без регистрации</span>
            </div>
            <div className="hero-board" aria-label="Пример игрового табло">
              <div className="board-caption caption-4"><span>ПЕРВЫЙ РАУНД</span><b><i className="live-dot" /> ДЕМО ТАБЛО</b></div>
              {['Наука', 'Кино', 'История', 'Технологии'].map((theme, row) => <div className="hero-board-row" key={theme}><span>{theme}</span>{[100, 200, 300, 400, 500].map((price, col) => <i key={price} className={row === 1 && col === 2 ? 'hot' : ''}>{price}</i>)}</div>)}
              <div className="board-note caption-4"><Sparkles /> Выберите вопрос и узнайте, кто был первым</div>
            </div>
          </div>

          <section className="join-panel" id="create-game" aria-labelledby="join-title">
            <span className="panel-kicker caption-3">КОМНАТА ЗА МИНУТУ</span>
            <h2 className="heading-5" id="join-title">{mode === 'create' ? 'Создать игру' : 'Присоединиться'}</h2>
            <p className="body-6">{mode === 'create' ? 'Выберите готовый пакет или загрузите свой перед созданием комнаты.' : 'Введите код, который прислал ведущий.'}</p>
            <div className="mode-tabs" role="tablist" aria-label="Способ входа">
              <button role="tab" aria-selected={mode === 'create'} onClick={() => { setMode('create'); setError(''); }}>Я ведущий</button>
              <button role="tab" aria-selected={mode === 'join'} onClick={() => { setMode('join'); setError(''); }}>Я игрок</button>
            </div>
            {mode === 'create' && <PackChoice
              selectedId={selectedPack.id}
              customPack={customPack}
              loading={packLoading}
              importing={packImporting}
              disabled={busy}
              error={importError}
              onSelect={(pack) => setSelectedPackId(pack.id)}
              onImport={(file) => void importPack(file).then((pack) => { if (pack) setSelectedPackId(pack.id); })}
            />}
            <form onSubmit={submit}>
              <label htmlFor="player-name">Ваше имя</label>
              <input id="player-name" autoComplete="nickname" maxLength={24} placeholder="Как вас называют?" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
              {mode === 'join' && <div className="avatar-field-block"><span className="avatar-field-label">Аватарка для друзей</span><AvatarPicker value={avatar} onChange={setAvatar} compact /></div>}
              {mode === 'join' && <>
                <label htmlFor="room-code">Код комнаты</label>
                <input id="room-code" className="code-input" autoCapitalize="characters" autoComplete="off" maxLength={6} placeholder="НАПРИМЕР, A7K2P9" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
              </>}
              {error && <div className="form-error" role="alert">{error}</div>}
              <button className="primary-button button-md" disabled={busy} type="submit">{busy ? 'Открываем комнату…' : mode === 'create' ? 'Создать комнату' : 'Войти в игру'} <ArrowRight /></button>
            </form>
            {mode === 'create' && <button className="secondary-button trial-button" type="button" disabled={busy} onClick={startTrial}><Robot /><span>{busy ? 'Готовим пробную игру…' : 'Пробная игра с ботами'}<small>8 вопросов · все механики · 3 соперника</small></span></button>}
            <Link className="editor-link title-4" to="/editor"><BookOpen /> Свои вопросы? Открыть редактор <ArrowUpRight /></Link>
            <small className="privacy-note caption-5">Никаких аккаунтов. Имя нужно только для табло.</small>
          </section>
        </section>

        <Reveal id="possibilities" className="possibilities">
          <div className="section-heading">
            <span className="section-number caption-3">01 — ВСЁ ДЛЯ ИГРЫ</span>
            <h2 className="heading-2">Знакомые правила.<br />Новые поводы поспорить.</h2>
            <p className="body-3">Классическое табло остаётся на месте. Скорость, медиа и дополнительные механики делают вечер интереснее.</p>
          </div>
          <div className="possibility-grid">
            <article className="feature-primary">
              <div className="feature-primary-top">
                <div className="feature-buzz-visual" aria-hidden="true">
                  <span className="fbv-ring fbv-ring-1" />
                  <span className="fbv-ring fbv-ring-2" />
                  <span className="fbv-core"><Zap /></span>
                </div>
                <span className="feature-number caption-3">01</span>
              </div>
              <div className="feature-race-preview" aria-hidden="true">
                <div className="frp-row is-winner"><b>Анна</b><span className="frp-bar"><i style={{ width: '96%' }} /></span><small>0.14 с ✓</small></div>
                <div className="frp-row"><b>Макс</b><span className="frp-bar"><i style={{ width: '74%' }} /></span><small>0.19 с</small></div>
                <div className="frp-row"><b>Дима</b><span className="frp-bar"><i style={{ width: '58%' }} /></span><small>0.24 с</small></div>
              </div>
              <div className="feature-primary-copy">
                <h3 className="heading-5">Кто первый,<br />тот и отвечает</h3>
                <p className="body-3">Сервер фиксирует первый сигнал, а кнопка реагирует сразу. Не нужно переживать, что интерфейс выбрал победителя за вас.</p>
                <div className="feature-latency-pill"><i className="live-dot" /> Синхронизация по времени сервера</div>
              </div>
            </article>
            <article><span className="feature-number caption-3">02</span><Sparkles /><h3 className="heading-6">Правила на ваш вкус</h3><p className="body-6">Серии, дуэли, блиц, тайные миссии и общий джекпот. Каждую механику можно отключить.</p></article>
            <article><span className="feature-number caption-3">03</span><div className="media-icons"><Image /><Music2 /><Video /></div><h3 className="heading-6">Вопросы можно услышать</h3><p className="body-6">Добавляйте изображения, музыку и видео в вопросы и правильные ответы.</p></article>
          </div>
        </Reveal>

        <section className="tagline-section" aria-label="Главная идея игры">
          <TaglineReveal lines={['Один открывает вопрос', 'Остальные доказывают, кто был первым']} />
        </section>

        <Reveal id="how-to-play" className="how-to-play">
          <div className="section-number caption-3">02 — ТРИ ШАГА ДО ПЕРВОГО ВОПРОСА</div>
          <h2 className="heading-3">Собраться проще,<br />чем выбрать победителя</h2>
          <ol className="steps-list">
            <li><span className="step-number heading-5">01</span><div><h3 className="title-1">Создайте комнату</h3><p className="body-6">Введите имя ведущего. Готовый демо пакет уже ждёт внутри.</p></div></li>
            <li><span className="step-number heading-5">02</span><div><h3 className="title-1">Позовите друзей</h3><p className="body-6">Скопируйте ссылку приглашение и дождитесь всех в лобби.</p></div></li>
            <li><span className="step-number heading-5">03</span><div><h3 className="title-1">Откройте табло</h3><p className="body-6">Настройте механики и начинайте игру. Ведущий управляет вопросами.</p></div></li>
          </ol>
        </Reveal>

        <Reveal className="faq-section">
          <div className="section-number caption-3">03 — ПЕРЕД НАЧАЛОМ</div>
          <div className="faq-layout"><h2 className="heading-3">Что обычно<br />спрашивают друзья</h2><div className="faq-list">{faqs.map(([question, answer]) => <details key={question}><summary className="title-3">{question}<span>+</span></summary><p className="body-3">{answer}</p></details>)}</div></div>
        </Reveal>

        <section className="final-cta">
          <span className="section-number caption-3">ПЕРВЫЙ РАУНД МОЖЕТ НАЧАТЬСЯ СЕЙЧАС</span>
          <h2 className="heading-2">Табло готово.<br />Осталось позвать своих.</h2>
          <a className="primary-button button-md" href="#create-game">Создать комнату <ArrowRight /></a>
        </section>
      </main>
      <footer className="home-footer"><Brand compact /><span>Создано для вечеров, которые хочется повторить.</span><a href="#main-content">Наверх ↑</a></footer>
    </div>
  );
}
