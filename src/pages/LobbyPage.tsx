import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Crown, FileUp, Flame, Play, Plus, Radio, Robot, Share2, Sparkles, Swords, Target, TimerReset, UsersRound, Vault } from '../icons';
import type { GameState } from '../../shared/game';
import type { FeatureSettings, GamePack, RoomSettings } from '../../shared/types';
import { Brand } from '../components/Brand';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { InterfaceThemeToggle } from '../components/InterfaceThemeToggle';
import type { ConnectionStatus } from '../client/roomClient';
import { FeatureToggle } from '../components/FeatureToggle';
import { PlayerCard } from '../components/PlayerCard';
import { PackPickerDialog } from '../components/PackPickerDialog';
import { AvatarPicker } from '../components/AvatarPicker';
import { getSavedAvatar, saveAvatarPref } from '../../shared/avatars';
import { RoomSettingsPanel } from '../components/RoomSettingsPanel';
import { inviteUrl } from '../lib/api';

const features = [
  { id: 'streak', title: 'Серия', description: 'Награда растёт за верные ответы подряд.', detail: 'до +50% к стоимости', icon: Flame },
  { id: 'duel', title: 'Дуэль', description: 'Вызовите соперника на вопрос один на один.', detail: 'один раз за игру', icon: Swords },
  { id: 'blitz', title: 'Блиц-раунд', description: 'Пять коротких вопросов на скорость.', detail: 'между раундами и финалом', icon: TimerReset },
  { id: 'missions', title: 'Тайные миссии', description: 'Личная цель и бонус за её выполнение.', detail: '+300 очков', icon: Target },
  { id: 'jackpot', title: 'Общий джекпот', description: 'Штрафы накапливаются в особом вопросе.', detail: 'забирает победитель', icon: Vault },
] as const;

const featurePresets: Array<{ id: string; label: string; values: FeatureSettings }> = [
  { id: 'classic', label: 'Классика', values: { streak: false, duel: false, blitz: false, missions: false, jackpot: false } },
  { id: 'dynamic', label: 'Динамика', values: { streak: true, duel: false, blitz: true, missions: true, jackpot: false } },
  { id: 'all', label: 'Все механики', values: { streak: true, duel: true, blitz: true, missions: true, jackpot: true } },
];

function plural(value: number, one: string, few: string, many: string): string {
  const mod100 = value % 100;
  const mod10 = value % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

interface LobbyPageProps {
  state: GameState;
  playerId: string;
  code: string;
  status?: ConnectionStatus;
  onFeatures: (features: FeatureSettings) => void;
  onSettings: (settings: RoomSettings) => void;
  onPack: (pack: GamePack) => Promise<void>;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: (playerId: string) => void;
  onAvatarChange?: (avatar: string) => void;
}

export function LobbyPage({ state, playerId, code, status = 'online', onFeatures, onSettings, onPack, onStart, onAddBot, onRemoveBot, onAvatarChange }: LobbyPageProps) {
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  useEffect(() => {
    if (avatarDraft === null) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setAvatarDraft(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [avatarDraft]);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [packDialogOpen, setPackDialogOpen] = useState(false);
  const closePackDialog = useCallback(() => setPackDialogOpen(false), []);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHost = state.hostId === playerId;
  const canShare = 'share' in navigator;
  const hasEnoughPlayers = state.players.length >= 2;
  const canStart = hasEnoughPlayers && status === 'online';
  const enabledFeatures = Object.values(state.features).filter(Boolean).length;
  const questionCount = state.pack.rounds.reduce((sum, round) => sum + round.themes.reduce((count, theme) => count + theme.questions.length, 0), 0);
  const emptySlots = Math.max(0, 2 - state.players.length);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const copyInvite = async () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(inviteUrl(code));
      setCopied(true);
      setCopyFailed(false);
      copyTimer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const shareInvite = async () => {
    if (!canShare) {
      await copyInvite();
      return;
    }
    try {
      await navigator.share({ title: 'Своя игра', text: `Присоединяйся к комнате ${code}`, url: inviteUrl(code) });
      setCopyFailed(false);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copyInvite();
    }
  };

  return (
    <div className="app-shell lobby-shell">
      <header className="topbar lobby-topbar">
        <Brand />
        <div className="topbar-actions">
          <InterfaceThemeToggle compact />
          <ConnectionBadge status={status} />
          {isHost
            ? <button type="button" className="pack-label pack-label-button" aria-label="Сменить пакет" onClick={() => setPackDialogOpen(true)}><span>ПАКЕТ ВОПРОСОВ · ИЗМЕНИТЬ</span><b>{state.pack.title}</b></button>
            : <span className="pack-label"><span>ПАКЕТ ВОПРОСОВ</span><b>{state.pack.title}</b></span>}
        </div>
      </header>

      <main className="lobby-layout">
        <section className="lobby-intro" aria-labelledby="lobby-title">
          <div className="lobby-hero-copy">
            <div className="eyebrow"><span className="live-dot" /> ЛОББИ ОТКРЫТО <span className="eyebrow-divider" /><span className="eyebrow-extra">МОЖНО ПРИСОЕДИНЯТЬСЯ</span></div>
            <h1 id="lobby-title">Соберите команду.<br /><em>Вопросы ждут.</em></h1>
            <p>Отправьте приглашение друзьям или соберите компанию из ботов. Здесь видно всех, кто уже готов к игре.</p>
          </div>

          <section className="invite-panel" aria-labelledby="invite-title">
            <div className="invite-panel-heading">
              <span className="invite-panel-icon"><UsersRound /></span>
              <div><h2 id="invite-title">Позовите своих</h2><p>Ссылка сразу откроет вход в эту комнату.</p></div>
              <span className="invite-step">ШАГ 1</span>
            </div>
            <button className="invite-code" onClick={copyInvite} aria-label="Скопировать ссылку-приглашение">
              <span className="invite-code-value"><small>КОД КОМНАТЫ</small><strong>{code}</strong></span>
              <span className="invite-copy-action">{copied ? <Check /> : <Copy />}<span>{copied ? 'Скопировано' : 'Копировать'}</span></span>
            </button>
            <button className="share-invite-button" aria-label="Поделиться приглашением" onClick={shareInvite}><Share2 /><span>{canShare ? 'Поделиться' : 'Скопировать ссылку'}</span></button>
            <div className={`copy-hint ${copyFailed ? 'is-error' : ''}`} aria-live="polite">
              {copyFailed ? 'Не удалось скопировать. Сообщите друзьям код комнаты.' : copied ? 'Ссылка скопирована — можно отправлять' : 'Нажмите на код, чтобы скопировать ссылку'}
            </div>
          </section>

          <section className="lobby-roster" aria-labelledby="players-title">
            <div className="lobby-players-heading">
              <div><span><UsersRound /> <b id="players-title">Игроки</b></span><p>{state.players.length ? 'Участники появляются здесь в реальном времени.' : 'Пока свободно — самое время позвать друзей.'}</p></div>
              <b className="players-count"><strong>{state.players.length}</strong> / 8</b>
            </div>
            <div className="players-grid">
              {state.players.map((player, index) => <PlayerCard key={player.id} player={player} isHost={false} isCurrent={player.id === playerId} index={index} onRemove={isHost && player.isBot ? () => onRemoveBot(player.id) : undefined} onEditAvatar={onAvatarChange && player.id === playerId && !player.isBot ? () => setAvatarDraft(player.avatar ?? getSavedAvatar()) : undefined} />)}
              {Array.from({ length: emptySlots }, (_, index) => <div className="empty-player" key={`empty-${index}`}><span>+</span><div><b>Место свободно</b><small>Отправьте приглашение</small></div></div>)}
            </div>
            {isHost && <button className="bot-add-button" aria-label="Добавить бота" disabled={state.players.length >= 8} onClick={onAddBot}><span className="bot-add-icon"><Robot /></span><span><b>Добавить бота</b><small>{state.players.length >= 8 ? 'Все места заняты' : 'Для тренировки или недостающего игрока'}</small></span><Plus /></button>}
          </section>
        </section>

        <div className="lobby-settings-column">
          <section className={`launch-card ${hasEnoughPlayers ? 'is-ready' : ''}`} aria-labelledby="launch-title">
            <div className="launch-card-top">
              <span className="launch-role"><Crown /> {isHost ? 'ВЫ ВЕДУЩИЙ' : 'ВЫ ИГРОК'}</span>
              <span className="launch-status"><i />{hasEnoughPlayers ? 'Команда собрана' : 'Сбор команды'}</span>
            </div>
            <h2 id="launch-title">{hasEnoughPlayers ? 'Можно начинать' : state.players.length === 1 ? 'Почти собрались' : 'Ждём соперников'}</h2>
            <p>{hasEnoughPlayers ? 'Состав готов. Проверьте правила или начинайте с текущими настройками.' : 'Для старта нужно минимум два игрока, не считая ведущего.'}</p>
            <div className="lobby-pack-summary" aria-label="Состав пакета">
              <div><strong>{state.pack.rounds.length}</strong><span>{plural(state.pack.rounds.length, 'раунд', 'раунда', 'раундов')}</span></div>
              <div><strong>{questionCount}</strong><span>{plural(questionCount, 'вопрос', 'вопроса', 'вопросов')}</span></div>
              <div><strong>{enabledFeatures}</strong><span>{plural(enabledFeatures, 'механика', 'механики', 'механик')}</span></div>
            </div>
            {isHost && <button type="button" className="change-pack-button" onClick={() => setPackDialogOpen(true)}><FileUp /><span><b>Выбрать другой пакет</b><small>{state.pack.title}</small></span></button>}
            {isHost
              ? <>
                  <button className="primary-button start-button" disabled={!canStart} onClick={onStart}><span className="start-button-icon"><Play fill="currentColor" /></span><span><b>Начать игру</b><small>{status !== 'online' ? 'Восстанавливаем соединение…' : hasEnoughPlayers ? `${state.players.length} ${plural(state.players.length, 'игрок', 'игрока', 'игроков')} готовы` : `Добавьте ещё ${2 - state.players.length}`}</small></span><Sparkles /></button>
                  <div className="lobby-host-card"><Crown /><span><b>Вы управляете игрой</b><small>Выбираете вопросы и оцениваете ответы</small></span></div>
                </>
              : <div className="waiting-host"><span className="waiting-pulse" /><span><b>Ждём сигнала ведущего</b><small>Игра начнётся автоматически</small></span></div>}
          </section>

          <section className="rules-panel" aria-labelledby="rules-title">
            <div className="rules-title-row">
              <div><span className="rules-kicker">ДОПОЛНИТЕЛЬНЫЕ МЕХАНИКИ</span><h2 id="rules-title">Добавить азарта</h2><p>Или оставьте привычную классику.</p></div>
              <span className="rules-count"><b>{enabledFeatures}</b> / 5</span>
            </div>
            {isHost && <div className="feature-presets" aria-label="Быстрый набор механик">
              <span>Быстрый старт</span>
              <div>{featurePresets.map((preset) => {
                const active = features.every((feature) => state.features[feature.id] === preset.values[feature.id]);
                return <button key={preset.id} type="button" aria-pressed={active} onClick={() => onFeatures({ ...preset.values })}>{preset.label}</button>;
              })}</div>
            </div>}
            {isHost ? <div className="feature-list">
              {features.map((feature) => <FeatureToggle key={feature.id} {...feature} checked={state.features[feature.id]} onChange={(checked) => onFeatures({ ...state.features, [feature.id]: checked })} />)}
            </div> : <>
              <p className="host-settings-note">Настройки задаёт ведущий. Вы видите выбранные правила.</p>
              <div className="feature-list readonly">
                {features.map((feature) => <div className={`feature-toggle ${state.features[feature.id] ? 'is-enabled' : ''}`} key={feature.id}><span className="feature-icon"><feature.icon /></span><div className="feature-copy"><strong>{feature.title}</strong><p>{feature.description}</p><span>{state.features[feature.id] ? `Включено · ${feature.detail}` : 'Выключено'}</span></div></div>)}
              </div>
            </>}
            <p className="settings-footnote"><Check /> Изменения сразу видны всем участникам.</p>
          </section>

          {isHost ? <RoomSettingsPanel settings={state.settings} onChange={onSettings} /> : <>
            <div className="guest-rules-summary"><b>Темп игры</b><span>{state.settings.readingSpeed} зн./с · сигнал {state.settings.buzzSeconds} с</span><span>{state.settings.falseStarts ? 'Без фальстартов' : 'Фальстарты разрешены'} · {state.settings.normalPenalty ? 'Со штрафами' : 'Без штрафов'}</span></div>
            <div className="guest-play-hints"><span><Radio />Сигнал — кнопка или Пробел</span><span><Crown />Ведущий выбирает вопросы и оценивает ответы</span></div>
          </>}
        </div>
      </main>
      {isHost && packDialogOpen && <PackPickerDialog currentPack={state.pack} onSelect={onPack} onClose={closePackDialog} />}
      {avatarDraft !== null && <div className="avatar-modal-backdrop" onClick={() => setAvatarDraft(null)}>
        <section className="avatar-modal" role="dialog" aria-modal="true" aria-labelledby="avatar-modal-title" onClick={(event) => event.stopPropagation()}>
          <span className="panel-kicker">ВАШ АВАТАР</span>
          <h2 id="avatar-modal-title">Выберите, как вас увидят друзья</h2>
          <AvatarPicker value={avatarDraft} onChange={setAvatarDraft} />
          <div className="avatar-modal-actions">
            <button type="button" className="secondary-button" onClick={() => setAvatarDraft(null)}>Отмена</button>
            <button type="button" className="primary-button" onClick={() => { onAvatarChange?.(avatarDraft); saveAvatarPref(avatarDraft); setAvatarDraft(null); }}>Сохранить аватар</button>
          </div>
        </section>
      </div>}
    </div>
  );
}
