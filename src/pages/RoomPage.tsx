import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, LoaderCircle } from '../icons';
import { Link, useLocation, useParams } from 'react-router';
import { clearSession, saveSession, getStoredSession } from '../client/session';
import type { RoomSession } from '../client/roomClient';
import { useRoom } from '../client/useRoom';
import { useBots } from '../client/useBots';
import { Brand } from '../components/Brand';
import { InterfaceThemeToggle } from '../components/InterfaceThemeToggle';
import { LobbyPage } from './LobbyPage';
import { GamePage } from './GamePage';
import { ThemesIntroScreen } from '../components/ThemesOverview';
import { AvatarPicker } from '../components/AvatarPicker';
import { getSavedAvatar, saveAvatarPref } from '../../shared/avatars';
import { apiUrl } from '../lib/api';
import { uploadPackToRoom } from '../lib/roomPack';

export function RoomPage() {
  const params = useParams();
  const location = useLocation();
  const code = (params.code ?? '').toUpperCase();
  const initialPackError = (location.state as { packUploadError?: string } | null)?.packUploadError ?? '';
  const [session, setSession] = useState<RoomSession | null>(() => getStoredSession(code));
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const [notice, setNotice] = useState(initialPackError);
  const { state, status, buzzState, lastEvent, clockOffset, send, sendBuzz } = useRoom(session);
  useBots(state, session?.playerId ?? '', send, status);

  const resetIdentity = () => {
    clearSession(code);
    setSession(null);
    setNotice('');
  };

  useEffect(() => {
    if (!initialPackError) return;
    window.history.replaceState(window.history.state, '', window.location.href);
    const timer = window.setTimeout(() => setNotice(''), 10_000);
    return () => window.clearTimeout(timer);
  }, [initialPackError]);

  useEffect(() => {
    if (lastEvent?.type !== 'error') return;
    if (lastEvent.code === 'unauthorized') {
      clearSession(code);
      setSession(null);
      setNotice('');
      setJoinError(lastEvent.message || 'Сессия истекла. Введите имя и войдите заново.');
      return;
    }
    setNotice(lastEvent.message);
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [lastEvent, code]);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setJoinError('Введите имя игрока');
    setJoining(true); setJoinError('');
    try {
      const response = await fetch(apiUrl(`/api/rooms/${code}/join`), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.trim(), avatar }) });
      const data = await response.json().catch(() => ({})) as RoomSession & { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Не удалось войти');
      saveAvatarPref(avatar);
      saveSession(data); setSession(data);
    } catch (reason) { setJoinError(reason instanceof Error ? reason.message : 'Ошибка соединения'); }
    finally { setJoining(false); }
  };

  if (!session) return <div className="app-shell room-join-shell"><header className="topbar"><Brand /><div className="topbar-actions"><InterfaceThemeToggle compact /></div></header><main className="room-join-card"><span className="panel-kicker">ПРИГЛАШЕНИЕ В ИГРУ</span><h1>Комната <em>{code}</em></h1><p>Как друзья будут видеть вас на табло?</p><form onSubmit={join}><AvatarPicker value={avatar} onChange={setAvatar} /><label htmlFor="join-room-name">Ваше имя</label><input id="join-room-name" autoFocus maxLength={24} value={name} onChange={(event) => setName(event.target.value)} placeholder="Введите имя" />{joinError && <div className="form-error" role="alert">{joinError}</div>}<button className="primary-button" disabled={joining}>{joining ? 'Подключаем…' : 'Присоединиться'} <ArrowRight /></button></form><Link to="/">Вернуться на главную</Link></main></div>;
  if (!state) return <div className="page-loading"><LoaderCircle className="spin" /><h1>Подключаем комнату</h1><p>{status === 'reconnecting' ? 'Соединение прервалось. Восстанавливаем…' : 'Ещё секунду…'}</p>{notice && <div className="form-error">{notice}</div>}<button type="button" className="secondary-button" onClick={resetIdentity}>Ввести другое имя</button><Link to="/">На главную</Link></div>;

  return <>
    {state.phase === 'lobby'
      ? <LobbyPage state={state} playerId={session.playerId} code={code} status={status} onFeatures={(features) => send('features', features as unknown as Record<string, unknown>)} onSettings={(settings) => send('settings', settings as unknown as Record<string, unknown>)} onPack={(pack) => uploadPackToRoom(pack, session)} onStart={() => send('start')} onAddBot={() => send('addBot')} onRemoveBot={(playerId) => send('removeBot', { playerId })} onAvatarChange={(next) => send('setAvatar', { avatar: next })} />
      : state.phase === 'roundIntro'
        ? <ThemesIntroScreen state={state} isHost={state.hostId === session.playerId} status={status} clockOffset={clockOffset} onContinue={() => send('next')} />
        : <GamePage state={state} playerId={session.playerId} code={code} status={status} clockOffset={clockOffset} buzzState={buzzState} send={send} sendBuzz={sendBuzz} />}
    {notice && <div className="event-toast" role="alert">{notice}</div>}
  </>;
}
