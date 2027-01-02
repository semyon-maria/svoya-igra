import { DurableObject } from 'cloudflare:workers';
import { botNames, chooseBlitzAnswer, chooseBotAnswer } from '../shared/bots';
import {
  advanceByTime,
  applyCommand,
  createGame,
  nextGameDeadline,
  normalizeGameState,
  selectPublicState,
  type GameState,
} from '../shared/game';
import type { GameCommand } from '../shared/commands';
import { createMission, type MissionId } from '../shared/missions';
import { describePackError, validatePack } from '../shared/pack';
import { BOT_AVATAR_POOL, isValidAvatar } from '../shared/avatars';
import { parseClientCommand, parseFeatures, parseJoin, parseRoomSettings, type ClientCommand, type ServerEvent } from '../shared/protocol';
import { defaultRoomSettings, type FeatureSettings, type GamePack, type MediaKind, type Question, type RoomSettings } from '../shared/types';
import { isPrankSound } from '../shared/pranks';

const PRESENCE_LEASE_MS = 16_000;
const MAX_ROOM_BYTES = 6 * 1024 * 1024;
const MAX_MEDIA_BYTES = 6 * 1024 * 1024;
const MAX_COMMAND_IDS = 1_000;

interface Session {
  token: string;
  playerId: string;
  name: string;
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  lastSeen: number;
  lastHttpAt: number | null;
  lastPingAt?: number;
}

interface RoomRecord {
  code: string;
  roomId: string;
  pack?: GamePack; // Только для чтения старых записей; в БД пак хранится единожды в game.pack.
  features: FeatureSettings;
  game: GameState;
  sessions: Record<string, Session>;
  createdAt: number;
  updatedAt: number;
  processedCommandIds: string[];
}

interface SocketAttachment {
  token: string;
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
}

function error(message: string, status: number, extra?: Record<string, unknown>): Response {
  return json({ error: message, ...extra }, status);
}

export class GameRoom extends DurableObject {
  private room: RoomRecord | null = null;
  private lastHeartbeatSaveAt = 0;
  private readonly loaded: Promise<void>;

  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env);
    this.loaded = ctx.blockConcurrencyWhile(async () => {
      this.room = await ctx.storage.kv.get<RoomRecord>('room') ?? null;
      if (this.room) {
        this.room.game = normalizeGameState(this.room.game);
        delete this.room.pack;
        this.room.processedCommandIds ??= [];
        this.room.sessions ??= {};
        for (const session of Object.values(this.room.sessions)) {
          session.lastSeen ??= session.disconnectedAt ?? session.joinedAt;
          session.lastHttpAt ??= null;
        }
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    await this.loaded;
    try {
      const url = new URL(request.url);
      if (request.method === 'POST' && url.pathname === '/create') return await this.create(request);
      if (request.method === 'POST' && url.pathname === '/join') return await this.join(request);
      if (request.method === 'POST' && url.pathname === '/pack') return await this.updatePack(request);
      if (request.method === 'POST' && url.pathname === '/media') return await this.uploadMedia(request);
      if (request.method === 'GET' && url.pathname.startsWith('/media/')) return await this.getMedia(url.pathname.slice(7));
      if (request.method === 'GET' && url.pathname === '/state') return await this.getState(request);
      if (request.method === 'POST' && url.pathname === '/command') return await this.commandOverHttp(request);
      if (url.pathname === '/ws') return await this.connectWebSocket(request);
      return error('Маршрут не найден', 404);
    } catch (reason) {
      console.error('GameRoom fetch error', reason);
      return error('Внутренняя ошибка сервера комнаты, попробуйте ещё раз', 500);
    }
  }

  private async create(request: Request): Promise<Response> {
    if (this.room) return error('Комната уже существует', 409);
    const body = await request.json() as { code: string; name: string; pack: GamePack; features: FeatureSettings; settings?: RoomSettings; bots?: number };
    const now = Date.now();
    const playerId = crypto.randomUUID();
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    const session: Session = { token, playerId, name: body.name, joinedAt: now, connected: false, disconnectedAt: null, lastSeen: now, lastHttpAt: null };
    const game = createGame(body.pack, [], body.features, now, playerId, body.settings ?? defaultRoomSettings);
    this.room = {
      code: body.code,
      roomId: crypto.randomUUID(),
      features: body.features,
      game,
      sessions: { [token]: session },
      createdAt: now,
      updatedAt: now,
      processedCommandIds: [],
    };
    for (let index = 0; index < (body.bots ?? 0); index += 1) this.addBot();
    if (this.roomByteSize() > MAX_ROOM_BYTES) {
      this.room = null;
      return error('Пакет слишком большой для комнаты — сократите количество или длину вопросов', 413);
    }
    await this.save();
    this.ctx.waitUntil(this.scheduleAlarms().catch(() => {}));
    return json(this.roomResponse(session));
  }

  private hasOpenSocketForToken(token: string, exceptSocket?: WebSocket): boolean {
    try {
      return this.ctx.getWebSockets().some((candidate) => {
        if (exceptSocket && candidate === exceptSocket) return false;
        const attachment = candidate.deserializeAttachment() as SocketAttachment | null;
        return attachment?.token === token;
      });
    } catch {
      return false;
    }
  }

  private async join(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    let body: ReturnType<typeof parseJoin>;
    try {
      body = parseJoin(await request.json());
    } catch {
      return error('Проверьте имя или токен сессии', 400);
    }
    if (body.token) {
      const session = this.room.sessions[body.token];
      if (!session) return error('Сессия не найдена', 401);
      session.lastSeen = Date.now();
      return json(this.roomResponse(session));
    }
    if (!body.name) return error('Введите имя игрока', 400);
    if (body.avatar !== undefined && !isValidAvatar(body.avatar)) return error('Некорректный аватар — выберите картинку из списка или небольшое фото', 400);
    if (this.room.game.phase !== 'lobby') return error('Игра уже началась', 409);

    const now = Date.now();
    // Освобождаем слоты и имена игроков, которые потеряли сессию и не выходили на связь дольше lease.
    const staleTokens = Object.values(this.room.sessions)
      .filter((session) => !session.connected
        && now - session.lastSeen >= PRESENCE_LEASE_MS
        && !this.hasOpenSocketForToken(session.token))
      .map((session) => session.token);
    if (staleTokens.length) {
      const staleIds = new Set(staleTokens.map((token) => this.room!.sessions[token]?.playerId).filter(Boolean));
      for (const token of staleTokens) delete this.room.sessions[token];
      this.room.game.players = this.room.game.players.filter((player) => player.isBot || !staleIds.has(player.id) || player.id === this.room!.game.hostId);
      for (const id of staleIds) {
        if (id === this.room.game.hostId) continue;
        delete this.room.game.streaks[id];
        delete this.room.game.missions[id];
      }
      this.room.game.revision += 1;
    }

    if (this.room.game.players.length >= 8) return error('В комнате уже 8 игроков', 409);
    const normalizedName = body.name.toLocaleLowerCase('ru-RU');
    const nameTaken = Object.values(this.room.sessions)
      .some((session) => session.name.toLocaleLowerCase('ru-RU') === normalizedName)
      || this.room.game.players.some((player) => player.name.toLocaleLowerCase('ru-RU') === normalizedName);
    if (nameTaken) return error('Это имя уже занято', 409);

    const playerId = crypto.randomUUID();
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    const session: Session = { token, playerId, name: body.name, joinedAt: now, connected: false, disconnectedAt: null, lastSeen: now, lastHttpAt: null };
    this.room.sessions[token] = session;
    this.room.game.players.push({ id: playerId, name: body.name, score: 0, connected: false, ...(body.avatar && isValidAvatar(body.avatar) ? { avatar: body.avatar } : {}) });
    this.room.game.streaks[playerId] = 0;
    if (this.room.features.missions) {
      const ids: MissionId[] = ['two-themes', 'after-error', 'high-value'];
      const index = this.room.game.players.length - 1;
      this.room.game.missions[playerId] = createMission(ids[index % ids.length] ?? 'two-themes');
    }
    this.room.game.revision += 1;
    await this.save();
    this.broadcastEvent('playerJoined', { playerId, name: body.name });
    this.broadcastSnapshots();
    this.ctx.waitUntil(this.scheduleAlarms().catch(() => {}));
    return json(this.roomResponse(session));
  }

  private addBot(): string | null {
    if (!this.room || this.room.game.phase !== 'lobby' || this.room.game.players.length >= 8) return null;
    const game = this.room.game;
    const name = botNames.find((candidate) => !game.players.some((player) => player.name === candidate)) ?? `Бот ${game.players.length}`;
    const playerId = crypto.randomUUID();
    const botIndex = game.players.filter((player) => player.isBot).length;
    const botSkill = [0.72, 0.58, 0.82, 0.66, 0.76, 0.62, 0.7][botIndex] ?? 0.65;
    game.players.push({ id: playerId, name, score: 0, connected: true, isBot: true, botSkill, avatar: BOT_AVATAR_POOL[botIndex % BOT_AVATAR_POOL.length] });
    game.streaks[playerId] = 0;
    if (this.room.features.missions) {
      const ids: MissionId[] = ['two-themes', 'after-error', 'high-value'];
      game.missions[playerId] = createMission(ids[game.players.length - 1] ?? 'two-themes');
    }
    game.revision += 1;
    return playerId;
  }

  private removeBot(playerId: string): boolean {
    if (!this.room || this.room.game.phase !== 'lobby') return false;
    const game = this.room.game;
    if (!game.players.some((player) => player.id === playerId && player.isBot)) return false;
    game.players = game.players.filter((player) => player.id !== playerId);
    delete game.streaks[playerId];
    delete game.missions[playerId];
    game.revision += 1;
    return true;
  }

  private roomResponse(session: Session): Record<string, unknown> {
    if (!this.room) throw new Error('Комната не инициализирована');
    return {
      code: this.room.code,
      roomId: this.room.roomId,
      token: session.token,
      playerId: session.playerId,
      state: selectPublicState(this.room.game, session.playerId),
    };
  }

  private async updatePack(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const session = this.room.sessions[request.headers.get('x-session-token') ?? ''];
    if (!session) return error('Недействительная сессия', 401);
    if (session.playerId !== this.room.game.hostId) return error('Только ведущий может менять пакет', 403);
    if (this.room.game.phase !== 'lobby') return error('Пакет нельзя менять после старта', 409);

    let rawPack: unknown;
    try {
      rawPack = ((await request.json()) as { pack?: unknown })?.pack;
    } catch {
      return error('Некорректный JSON пакета', 400);
    }
    let pack: GamePack;
    try {
      pack = validatePack(rawPack);
    } catch (reason) {
      let message = 'Пакет заполнен с ошибками';
      try { message = describePackError(rawPack as GamePack, reason).message; } catch { /* Безопасный fallback. */ }
      return error(message, 400, { code: 'invalid_pack' });
    }

    const nextGame = this.buildLobbyGame(this.room.game, pack, this.room.features);
    const candidateRoom = { ...this.room, game: nextGame };
    const bytes = new TextEncoder().encode(JSON.stringify(candidateRoom)).byteLength;
    if (bytes > MAX_ROOM_BYTES) {
      return error('Пакет слишком большой для комнаты — сократите количество или длину вопросов', 413);
    }
    this.room.game = nextGame;
    this.room.features = nextGame.features;
    this.cleanupUnusedMedia(pack);
    await this.save();
    this.broadcastSnapshots();
    return json({ ok: true, state: selectPublicState(this.room.game, session.playerId) });
  }

  private cleanupUnusedMedia(pack: GamePack): void {
    try {
      const usedIds = new Set<string>();
      for (const round of pack.rounds) for (const theme of round.themes) for (const question of theme.questions) {
        if (question.questionMedia) usedIds.add(question.questionMedia.id);
        if (question.answerMedia) usedIds.add(question.answerMedia.id);
      }
      for (const [key] of this.ctx.storage.kv.list<unknown>({ prefix: 'media:' })) {
        const id = key.slice('media:'.length);
        if (!usedIds.has(id)) this.ctx.storage.kv.delete(key);
      }
    } catch (reason) {
      console.error('Media cleanup failed', reason);
    }
  }

  private buildLobbyGame(previous: GameState, pack: GamePack, features: FeatureSettings, settings?: RoomSettings): GameState {
    const playerIds = previous.players.map((player) => player.id);
    const game = createGame(pack, playerIds, features, Date.now(), previous.hostId, settings ?? previous.settings);
    game.players.forEach((player) => {
      player.name = previous.players.find((item) => item.id === player.id)?.name ?? player.id;
      player.connected = previous.players.find((item) => item.id === player.id)?.connected ?? false;
      player.isBot = previous.players.find((item) => item.id === player.id)?.isBot;
      player.botSkill = previous.players.find((item) => item.id === player.id)?.botSkill;
    });
    game.revision = previous.revision + 1;
    return game;
  }

  private resetLobby(pack: GamePack, features: FeatureSettings, settings?: RoomSettings): void {
    if (!this.room) return;
    this.room.game = this.buildLobbyGame(this.room.game, pack, features, settings);
    this.room.features = features;
  }

  private async connectWebSocket(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return error('Ожидается WebSocket', 426);
    }
    const token = new URL(request.url).searchParams.get('token') ?? '';
    const session = this.room.sessions[token];
    if (!session) return error('Недействительная сессия', 401);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ token } satisfies SocketAttachment);
    const player = this.room.game.players.find((item) => item.id === session.playerId);
    const presenceChanged = Boolean(player && (!session.connected || !player.connected)) || !session.connected;
    session.connected = true;
    session.disconnectedAt = null;
    session.lastSeen = Date.now();
    session.lastHttpAt = null;
    if (player) player.connected = true;
    if (presenceChanged) this.room.game.revision += 1;
    this.sendSnapshot(server, session);
    this.broadcastEvent('playerConnected', { playerId: session.playerId });
    if (presenceChanged) this.broadcastSnapshots();
    this.ctx.waitUntil(this.save());
    this.ctx.waitUntil(this.scheduleAlarms().catch(() => {}));
    return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: WebSocket });
  }

  async webSocketMessage(socket: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    await this.loaded;
    try {
      if (!this.room || typeof rawMessage !== 'string') return;
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      const session = attachment ? this.room.sessions[attachment.token] : undefined;
      if (!session) {
        this.send(socket, { type: 'error', code: 'unauthorized', message: 'Сессия недействительна' });
        try { socket.close(); } catch { /* Сокет уже закрыт. */ }
        return;
      }
      const now = Date.now();
      session.lastSeen = now;
      const player = this.room.game.players.find((item) => item.id === session.playerId);
      if (!session.connected || (player && !player.connected)) {
        session.connected = true;
        session.disconnectedAt = null;
        if (player) player.connected = true;
        this.room.game.revision += 1;
        this.broadcastSnapshots();
      }
      await this.handleCommand(rawMessage, session, (event) => this.send(socket, event));
      if (now - this.lastHeartbeatSaveAt >= 5_000) {
        this.lastHeartbeatSaveAt = now;
        this.ctx.waitUntil(this.save());
      }
    } catch (reason) {
      console.error('webSocketMessage error', reason);
    }
  }

  private async getState(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const session = this.room.sessions[request.headers.get('x-session-token') ?? ''];
    if (!session) return error('Недействительная сессия', 401);
    await this.touchHttpSession(session);
    return json({ revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
  }

  private async commandOverHttp(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const session = this.room.sessions[request.headers.get('x-session-token') ?? ''];
    if (!session) return error('Недействительная сессия', 401);
    await this.touchHttpSession(session);
    const replies: ServerEvent[] = [];
    this.handleCommand(await request.text(), session, (event) => replies.push(event));
    const failure = replies.find((event) => event.type === 'error');
    if (failure && failure.type === 'error') {
      const status = failure.code === 'forbidden' ? 403 : failure.code === 'unauthorized' ? 401 : 400;
      return json({ error: failure.message, code: failure.code, actionId: failure.actionId }, status);
    }
    return json({ ok: true, revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
  }

  private async touchHttpSession(session: Session): Promise<void> {
    if (!this.room) return;
    const now = Date.now();
    const player = this.room.game.players.find((item) => item.id === session.playerId);
    const presenceChanged = Boolean(player && (!session.connected || !player.connected));
    session.connected = true;
    session.disconnectedAt = null;
    session.lastSeen = now;
    session.lastHttpAt = now;
    if (player) player.connected = true;
    if (presenceChanged) {
      this.room.game.revision += 1;
      this.broadcastEvent('playerConnected', { playerId: session.playerId });
      this.broadcastSnapshots();
    }
    if (presenceChanged || now - this.lastHeartbeatSaveAt >= 5_000) {
      this.lastHeartbeatSaveAt = now;
      await this.save();
      await this.scheduleAlarms();
    }
  }

  private rememberCommand(actionId: string): void {
    if (!this.room) return;
    this.room.processedCommandIds = [...this.room.processedCommandIds.filter((id) => id !== actionId), actionId].slice(-MAX_COMMAND_IDS);
  }

  private sendSnapshotReply(session: Session, reply: (event: ServerEvent) => void, actionId?: string): void {
    if (!this.room) return;
    if (actionId) reply({ type: 'commandAck', actionId });
    reply({ type: 'snapshot', revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
  }

  private isBenignNoOp(command: ClientCommand, state: GameState): boolean {
    if (command.type === 'buzz' || command.type === 'setAvatar') return true;
    if (command.type === 'openBuzz') return state.phase === 'reading' || state.phase === 'buzzOpen' || state.phase === 'answering' || state.phase === 'answerReveal';
    if (command.type === 'reveal' || command.type === 'skip') return state.phase === 'answerReveal' || state.phase === 'board';
    if (command.type === 'next') return state.phase === 'board' || state.phase === 'results' || state.phase === 'answerReveal' || state.phase === 'blitz' || state.phase === 'roundIntro';
    if (command.type === 'verdict') return state.phase === 'answerReveal' || state.phase === 'board';
    if (command.type === 'submitAnswer') return state.phase !== 'answering' || Boolean(state.buzz?.answer);
    if (command.type === 'soundPrank') return true;
    if (command.type === 'undoVerdict') return !state.canUndoVerdict && state.lastVerdict === null;
    if (command.type === 'placeStake' || command.type === 'finalVerdict' || command.type === 'appeal' || command.type === 'adjustScore') return true;
    return false;
  }

  private handleCommand(rawMessage: string, session: Session, reply: (event: ServerEvent) => void): void {
    if (!this.room) return;
    let actionId: string | undefined;
    try {
      const command = parseClientCommand(JSON.parse(rawMessage));
      actionId = command.actionId;
      if (command.sessionToken !== session.token || command.roomId !== this.room.roomId) {
        reply({ type: 'error', actionId, code: 'forbidden', message: 'Команда не принадлежит этой сессии' });
        return;
      }
      if (command.type === 'ping') {
        const now = Date.now();
        if (session.lastPingAt && now - session.lastPingAt < 400) return;
        session.lastPingAt = now;
        session.lastSeen = now;
        reply({ type: 'pong', sentAt: Number(command.payload?.sentAt ?? now), serverNow: now });
        return;
      }
      if (this.room.processedCommandIds.includes(command.actionId)
        || (command.type !== 'bot' && this.room.game.processedActionIds.includes(command.actionId))) {
        this.sendSnapshotReply(session, reply, command.actionId);
        return;
      }
      if (command.type === 'features') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId, code: 'forbidden', message: 'Настройки доступны ведущему до старта' });
          return;
        }
        const features = parseFeatures(command.payload);
        this.resetLobby(this.room.game.pack, features);
        this.commitCommand(session, command.actionId, 'featuresChanged', features as unknown as Record<string, unknown>, reply);
        return;
      }
      if (command.type === 'settings') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId, code: 'forbidden', message: 'Настройки доступны ведущему до старта' });
          return;
        }
        const settings = parseRoomSettings(command.payload);
        this.resetLobby(this.room.game.pack, this.room.features, settings);
        this.commitCommand(session, command.actionId, 'settingsChanged', settings as unknown as Record<string, unknown>, reply);
        return;
      }
      if (command.type === 'addBot' || command.type === 'removeBot') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId, code: 'forbidden', message: 'Управлять ботами может ведущий до старта' });
          return;
        }
        const changed = command.type === 'addBot'
          ? Boolean(this.addBot())
          : this.removeBot(typeof command.payload?.playerId === 'string' ? command.payload.playerId : '');
        if (!changed) {
          reply({ type: 'error', actionId, code: 'rejected', message: command.type === 'addBot' ? 'В комнате нет свободного места' : 'Бот не найден' });
          return;
        }
        this.commitCommand(session, command.actionId, command.type, { playerId: command.payload?.playerId }, reply);
        return;
      }

      if (command.type === 'bot' && session.playerId !== this.room.game.hostId) {
        reply({ type: 'error', actionId, code: 'forbidden', message: 'Командовать ботами может только ведущий' });
        return;
      }
      const gameCommand = command.type === 'bot'
        ? this.toBotCommand(command, session.playerId)
        : this.toGameCommand(command, session.playerId);
      if (!gameCommand) {
        if (command.type === 'bot') {
          this.sendSnapshotReply(session, reply, command.actionId);
        } else {
          reply({ type: 'error', actionId, code: 'invalid', message: 'Некорректные параметры команды' });
        }
        return;
      }

      const previous = this.room.game;
      let next = applyCommand(previous, gameCommand);
      if (next === previous) {
        if (command.type === 'bot' || this.isBenignNoOp(command, previous)) {
          this.sendSnapshotReply(session, reply, command.actionId);
        } else {
          reply({ type: 'error', actionId, code: 'rejected', message: 'Действие сейчас недоступно' });
        }
        return;
      }
      if ((command.type === 'openBuzz' || command.type === 'resolveBuzz' || (command.type === 'bot' && command.payload?.action === 'buzz')) && next.buzz) {
        next = this.withBotAnswer(previous, next);
      }
      this.room.game = next;
      this.rememberCommand(command.actionId);
      this.room.updatedAt = Date.now();
      const lockedBuzz = next.buzz && (command.type === 'buzz' || command.type === 'resolveBuzz' || (command.type === 'bot' && command.payload?.action === 'buzz'));
      const eventPayload: Record<string, unknown> = { playerId: gameCommand.actorId };
      if (command.type === 'verdict') eventPayload.correct = Boolean(command.payload?.correct);
      this.broadcastEvent(lockedBuzz ? 'buzzLocked' : command.type, eventPayload);
      this.broadcastSnapshots();
      reply({ type: 'commandAck', actionId: command.actionId });
      this.ctx.waitUntil(this.save());
      this.ctx.waitUntil(this.scheduleAlarms().catch(() => {}));
    } catch (reason) {
      console.error('handleCommand error', reason);
      reply({ type: 'error', ...(actionId ? { actionId } : {}), code: 'invalid', message: 'Не удалось прочитать команду' });
    }
  }

  private commitCommand(session: Session, actionId: string, eventName: string, payload: Record<string, unknown>, reply: (event: ServerEvent) => void): void {
    if (!this.room) return;
    this.rememberCommand(actionId);
    this.room.updatedAt = Date.now();
    this.broadcastEvent(eventName, payload);
    this.broadcastSnapshots();
    this.ctx.waitUntil(this.save());
    this.ctx.waitUntil(this.scheduleAlarms().catch(() => {}));
    this.sendSnapshotReply(session, reply, actionId);
  }

  private withBotAnswer(previous: GameState, next: GameState): GameState {
    if (!next.buzz || next.buzz.answer) return next;
    const question = this.currentQuestion(previous);
    const bot = previous.players.find((player) => player.id === next.buzz?.playerId && player.isBot);
    if (!question || !bot) return next;
    return { ...next, buzz: { ...next.buzz, answer: chooseBotAnswer(question, bot.botSkill ?? 0.65) } };
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    await this.loaded;
    try { socket.close(); } catch { /* Уже закрыт. */ }
    if (!this.room) return;
    try {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      const session = attachment ? this.room.sessions[attachment.token] : undefined;
      if (!session) return;
      if (this.hasOpenSocketForToken(session.token, socket)) {
        session.connected = true;
        session.disconnectedAt = null;
        this.ctx.waitUntil(this.save());
        return;
      }
      const now = Date.now();
      if (session.lastHttpAt && now - session.lastHttpAt < PRESENCE_LEASE_MS) {
        session.connected = true;
        session.disconnectedAt = null;
        session.lastSeen = Math.max(session.lastSeen, session.lastHttpAt);
        await this.save();
        await this.scheduleAlarms();
        return;
      }
      const player = this.room.game.players.find((item) => item.id === session.playerId);
      const presenceChanged = session.connected || Boolean(player?.connected);
      session.connected = false;
      session.disconnectedAt = now;
      session.lastSeen = now;
      if (player) player.connected = false;
      if (presenceChanged) {
        this.room.game.revision += 1;
        this.broadcastEvent('playerDisconnected', { playerId: session.playerId });
        this.broadcastSnapshots();
      }
      await this.save();
      await this.scheduleAlarms();
    } catch (reason) {
      console.error('webSocketClose error', reason);
    }
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket);
  }

  private botBuzzCandidate(now: number): { botId: string; dueAt: number } | null {
    if (!this.room) return null;
    const game = this.room.game;
    if (game.phase !== 'buzzOpen' || game.settings.buzzMode === 'randomEarly') return null;
    const question = this.currentQuestion(game);
    if (!question || question.kind === 'noRisk') return null;
    const bot = game.players
      .filter((player) => player.isBot
        && !game.excludedPlayerIds.includes(player.id)
        && (!game.duel || [game.duel.challengerId, game.duel.opponentId].includes(player.id)))
      .sort((a, b) => (b.botSkill ?? 0.65) - (a.botSkill ?? 0.65))[0];
    if (!bot) return null;
    const dueAt = (game.buzzStartedAt ?? now) + Math.round(2_800 + (1 - (bot.botSkill ?? 0.65)) * 3_000);
    return { botId: bot.id, dueAt };
  }

  private async scheduleAlarms(): Promise<void> {
    if (!this.room) return;
    try {
      const now = Date.now();
      const game = this.room.game;
      const deadline = nextGameDeadline(game);
      const botCandidate = game.phase === 'buzzOpen' ? this.botBuzzCandidate(now) : null;
      const candidates: number[] = [now + PRESENCE_LEASE_MS];
      if (deadline !== null) candidates.push(deadline + 40);
      if (botCandidate) candidates.push(botCandidate.dueAt + 30);

      const socketsOpen = this.ctx.getWebSockets().length > 0;
      let someoneActive = socketsOpen;
      for (const session of Object.values(this.room.sessions)) {
        const expiresAt = session.lastSeen + PRESENCE_LEASE_MS;
        if (session.connected || now - session.lastSeen < PRESENCE_LEASE_MS) {
          someoneActive = true;
          if (!socketsOpen || !session.connected) candidates.push(expiresAt);
        }
      }
      if (!someoneActive && deadline === null && !botCandidate) {
        candidates.length = 0;
        candidates.push(now + 5 * 60_000);
      }
      const target = Math.max(now + 60, Math.min(...candidates));
      const existing = await this.ctx.storage.getAlarm();
      if (existing === null || Math.abs(existing - target) > 250) {
        await this.ctx.storage.setAlarm(target);
      }
    } catch (reason) {
      console.error('scheduleAlarms failed', reason);
    }
  }

  async alarm(): Promise<void> {
    await this.loaded;
    if (!this.room) return;
    try {
      const now = Date.now();
      const game = this.room.game;
      const activeTokens = new Set<string>();
      for (const socket of this.ctx.getWebSockets()) {
        const attachment = socket.deserializeAttachment() as SocketAttachment | null;
        if (attachment?.token) activeTokens.add(attachment.token);
      }
      let presenceChanged = false;

      for (const session of Object.values(this.room.sessions)) {
        const player = game.players.find((item) => item.id === session.playerId);
        if (activeTokens.has(session.token)) {
          session.connected = true;
          if (player && !player.connected) { player.connected = true; presenceChanged = true; }
          continue;
        }
        if (session.connected && now - session.lastSeen >= PRESENCE_LEASE_MS) {
          session.connected = false;
          session.disconnectedAt = session.lastSeen;
          if (player) player.connected = false;
          presenceChanged = true;
        }
      }

      // В лобби убираем призраков, которые не подключились в течение lease (не трогаем текущего ведущего).
      if (game.phase === 'lobby') {
        const ghosts = Object.values(this.room.sessions).filter((session) =>
          session.playerId !== game.hostId
          && !session.connected
          && now - session.lastSeen >= PRESENCE_LEASE_MS
          && !activeTokens.has(session.token)
          && !game.players.find((player) => player.id === session.playerId)?.isBot);
        if (ghosts.length) {
          const ids = new Set(ghosts.map((session) => session.playerId));
          for (const session of ghosts) delete this.room.sessions[session.token];
          game.players = game.players.filter((player) => !ids.has(player.id));
          for (const id of ids) { delete game.streaks[id]; delete game.missions[id]; }
          presenceChanged = true;
        }
      }

      // Передача роли ведущего без удаления нового ведущего из списка игроков и без потери его очков.
      const host = Object.values(this.room.sessions).find((session) => session.playerId === game.hostId);
      let hostChanged = false;
      if (host && now - host.lastSeen >= PRESENCE_LEASE_MS && game.phase !== 'results') {
        const successor = Object.values(this.room.sessions)
          .filter((session) => session.playerId !== host.playerId
            && (activeTokens.has(session.token) || (session.connected && now - session.lastSeen < PRESENCE_LEASE_MS)))
          .sort((a, b) => {
            const aFresh = now - a.lastSeen < PRESENCE_LEASE_MS ? 1 : 0;
            const bFresh = now - b.lastSeen < PRESENCE_LEASE_MS ? 1 : 0;
            if (aFresh !== bFresh) return bFresh - aFresh;
            return a.joinedAt - b.joinedAt;
          })[0];
        if (successor) {
          const previousHostId = game.hostId;
          game.hostId = successor.playerId;
          if (!game.players.some((player) => player.id === successor.playerId)) {
            game.players.push({ id: successor.playerId, name: successor.name, score: 0, connected: true });
          }
          if (!game.players.some((player) => player.id === previousHostId) && this.room.sessions[host.token]) {
            game.players.push({ id: previousHostId, name: host.name, score: 0, connected: activeTokens.has(host.token) });
            game.streaks[previousHostId] ??= 0;
            if (this.room.features.missions && !game.missions[previousHostId]) {
              game.missions[previousHostId] = createMission('two-themes');
            }
          }
          if (!game.players.some((player) => player.id === game.activePlayerId)) {
            game.activePlayerId = game.players[0]?.id ?? successor.playerId;
          }
          game.revision += 1;
          hostChanged = true;
          this.broadcastEvent('hostChanged', { playerId: successor.playerId, name: successor.name });
        }
      }
      if (presenceChanged) game.revision += 1;

      // Серверные автопереходы фаз и страховка ботов при спящем ведущем.
      let current = game;
      let automatedBuzz: string | null = null;
      if (current.phase !== 'paused') {
        for (let step = 0; step < 3; step += 1) {
          if (current.phase === 'buzzOpen') {
            const botCandidate = this.botBuzzCandidate(now);
            if (botCandidate && now >= botCandidate.dueAt) {
              let next = applyCommand(current, {
                type: 'buzz',
                actorId: botCandidate.botId,
                actionId: `autobot:${current.revision}:buzz`,
                receivedAt: now,
              });
              if (next !== current) {
                next = this.withBotAnswer(current, next);
                automatedBuzz = botCandidate.botId;
                current = next;
                continue;
              }
            }
          }
          const advanced = advanceByTime(current, now);
          if (advanced === current) break;
          current = advanced;
        }
        if (current.phase === 'answering' && current.buzz && !current.buzz.answer) {
          const withAnswer = this.withBotAnswer(current, current);
          if (withAnswer !== current) current = { ...withAnswer, revision: withAnswer.revision + 1 };
        }
      }

      const gameChanged = current !== game;
      if (gameChanged) {
        this.room.game = current;
        this.room.updatedAt = now;
        if (automatedBuzz) this.broadcastEvent('buzzLocked', { playerId: automatedBuzz });
        this.broadcastSnapshots();
      } else if (presenceChanged || hostChanged) {
        this.room.updatedAt = now;
        this.broadcastSnapshots();
      }
      if (gameChanged || presenceChanged || hostChanged) await this.save();
    } catch (reason) {
      console.error('GameRoom alarm error', reason);
    } finally {
      await this.scheduleAlarms();
    }
  }

  private currentQuestion(state: GameState): Question | null {
    if (!state.currentQuestionId) return null;
    for (const round of state.pack.rounds) for (const theme of round.themes) {
      const question = theme.questions.find((item) => item.id === state.currentQuestionId);
      if (question) return question;
    }
    return null;
  }

  private toBotCommand(command: ClientCommand, hostId: string): GameCommand | null {
    if (!this.room || hostId !== this.room.game.hostId) return null;
    const playerId = command.payload?.playerId;
    const action = command.payload?.action;
    if (typeof playerId !== 'string' || typeof action !== 'string') return null;
    const bot = this.room.game.players.find((player) => player.id === playerId && player.isBot);
    if (!bot) return null;
    const base = { actorId: bot.id, actionId: command.actionId };
    if (action === 'buzz') return { ...base, type: 'buzz', receivedAt: Date.now() };
    if (action === 'placeStake') {
      const question = this.currentQuestion(this.room.game);
      if (this.room.game.phase !== 'final' && question?.kind !== 'auction') return null;
      const maximum = bot.score > 0 ? bot.score : 100;
      const requested = Math.round(maximum * (0.45 + (bot.botSkill ?? 0.65) * 0.45));
      return { ...base, type: 'placeStake', stake: Math.max(1, Math.min(maximum, requested)) };
    }
    if (action === 'submitWritten') {
      const question = this.room.game.phase === 'blitz'
        ? this.room.game.blitz?.questions[this.room.game.blitz.index]
        : this.room.game.phase === 'final' ? this.currentQuestion(this.room.game) : null;
      if (!question) return null;
      return { ...base, type: 'submitWritten', value: chooseBlitzAnswer(question, bot.botSkill ?? 0.65), receivedAt: Date.now() };
    }
    return null;
  }

  private toGameCommand(command: ClientCommand, playerId: string): GameCommand | null {
    const base = { actorId: playerId, actionId: command.actionId };
    const payload = command.payload ?? {};
    switch (command.type) {
      case 'start': return { ...base, type: 'start' };
      case 'select': return typeof payload.questionId === 'string' ? { ...base, type: 'select', questionId: payload.questionId } : null;
      case 'openBuzz': return { ...base, type: 'openBuzz', force: payload.force === true };
      case 'resolveBuzz': return { ...base, type: 'resolveBuzz' };
      case 'buzz': return { ...base, type: 'buzz', receivedAt: Date.now() };
      case 'appeal': return payload.choice === 'for' || payload.choice === 'against' ? { ...base, type: 'appeal', choice: payload.choice } : null;
      case 'soundPrank': return isPrankSound(payload.sound) ? { ...base, type: 'soundPrank', sound: payload.sound } : null;
      case 'setPrankCost': return typeof payload.cost === 'number' && Number.isInteger(payload.cost) && payload.cost >= 0 && payload.cost <= 100_000 ? { ...base, type: 'setPrankCost', cost: payload.cost } : null;
      case 'verdict': return typeof payload.correct === 'boolean' ? { ...base, type: 'verdict', correct: payload.correct } : null;
      case 'submitAnswer': return typeof payload.value === 'string' ? { ...base, type: 'submitAnswer', value: payload.value } : null;
      case 'finalVerdict': return typeof payload.playerId === 'string' && typeof payload.correct === 'boolean'
        ? { ...base, type: 'finalVerdict', playerId: payload.playerId, correct: payload.correct } : null;
      case 'reveal': return { ...base, type: 'reveal' };
      case 'next': return { ...base, type: 'next' };
      case 'pause': return { ...base, type: 'pause' };
      case 'resume': return { ...base, type: 'resume' };
      case 'skip': return { ...base, type: 'skip' };
      case 'skipRound': return { ...base, type: 'skipRound' };
      case 'setAvatar': return typeof payload.avatar === 'string' && isValidAvatar(payload.avatar) ? { ...base, type: 'setAvatar', avatar: payload.avatar } : null;
      case 'adjustScore': return typeof payload.playerId === 'string' && typeof payload.delta === 'number' && Number.isInteger(payload.delta)
        ? { ...base, type: 'adjustScore', playerId: payload.playerId, delta: payload.delta } : null;
      case 'scoreAll': {
        if (!payload.deltas || typeof payload.deltas !== 'object' || Array.isArray(payload.deltas)) return null;
        const entries = Object.entries(payload.deltas);
        if (entries.some(([, delta]) => typeof delta !== 'number' || !Number.isInteger(delta))) return null;
        return { ...base, type: 'scoreAll', deltas: Object.fromEntries(entries) as Record<string, number> };
      }
      case 'undoVerdict': return { ...base, type: 'undoVerdict' };
      case 'duel': return typeof payload.opponentId === 'string' && [100, 200, 300].includes(Number(payload.stake))
        ? { ...base, type: 'duel', opponentId: payload.opponentId, stake: Number(payload.stake) as 100 | 200 | 300 } : null;
      case 'placeStake': return typeof payload.stake === 'number' && Number.isFinite(payload.stake) ? { ...base, type: 'placeStake', stake: payload.stake } : null;
      case 'passCat': return typeof payload.targetId === 'string' ? { ...base, type: 'passCat', targetId: payload.targetId } : null;
      case 'submitWritten': return typeof payload.value === 'string'
        ? { ...base, type: 'submitWritten', value: payload.value, receivedAt: Date.now() } : null;
      default: return null;
    }
  }

  private send(socket: WebSocket, event: ServerEvent): void {
    try {
      if ('readyState' in socket && socket.readyState !== 1) return;
      socket.send(JSON.stringify(event));
    } catch (reason) {
      console.error('Socket send failed', reason);
      try { socket.close(); } catch { /* Игнорируем повторное закрытие. */ }
    }
  }

  private sendSnapshot(socket: WebSocket, session: Session): void {
    if (!this.room) return;
    this.send(socket, { type: 'snapshot', revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
  }

  private broadcastEvent(name: string, payload?: Record<string, unknown>): void {
    if (!this.room) return;
    const event: ServerEvent = { type: 'event', revision: this.room.game.revision, name, ...(payload ? { payload } : {}) };
    for (const socket of this.ctx.getWebSockets()) {
      try { this.send(socket, event); } catch { /* Продолжаем рассылку остальным. */ }
    }
  }

  private broadcastSnapshots(): void {
    if (!this.room) return;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        const attachment = socket.deserializeAttachment() as SocketAttachment | null;
        const session = attachment ? this.room.sessions[attachment.token] : undefined;
        if (session) this.sendSnapshot(socket, session);
      } catch { /* Продолжаем рассылку остальным. */ }
    }
  }

  private async uploadMedia(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const session = this.room.sessions[request.headers.get('x-session-token') ?? ''];
    if (!session) return error('Недействительная сессия', 401);
    if (session.playerId !== this.room.game.hostId) return error('Недостаточно прав', 403);
    const mime = request.headers.get('content-type')?.split(';')[0] ?? '';
    const kind = request.headers.get('x-media-kind') as MediaKind | null;
    if (!['image', 'audio', 'video'].includes(kind ?? '') || !/^(image|audio|video)\//.test(mime)) {
      return error('Поддерживаются только изображения, аудио и видео', 415);
    }
    const contentLength = Number(request.headers.get('content-length') ?? 0);
    if (contentLength > MAX_MEDIA_BYTES) return error('Медиафайл больше 6 МБ — сожмите его перед загрузкой', 413);
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_MEDIA_BYTES) return error('Медиафайл больше 6 МБ — сожмите его перед загрузкой', 413);
    const id = crypto.randomUUID();
    try {
      await this.ctx.storage.kv.put(`media:${id}`, { buffer, mime, kind });
    } catch (reason) {
      console.error('Media storage put failed', reason);
      return error('Не удалось сохранить медиафайл — попробуйте файл меньшего размера', 507);
    }
    return json({ id, src: `/api/rooms/${this.room.code}/media/${id}` });
  }

  private async getMedia(id: string): Promise<Response> {
    const media = await this.ctx.storage.kv.get<{ buffer: ArrayBuffer; mime: string }>(`media:${id}`);
    if (!media) return error('Медиа не найдено', 404);
    return new Response(media.buffer, {
      headers: {
        'content-type': media.mime,
        'cache-control': 'private, max-age=3600',
        'content-security-policy': 'sandbox',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  private roomByteSize(): number {
    if (!this.room) return 0;
    const { pack: _legacyPack, ...record } = this.room;
    void _legacyPack;
    return new TextEncoder().encode(JSON.stringify(record)).byteLength;
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    this.room.updatedAt = Date.now();
    try {
      const { pack: _legacyPack, ...record } = this.room;
      void _legacyPack;
      await this.ctx.storage.kv.put('room', record);
    } catch (reason) {
      console.error('Room save failed', reason);
    }
  }
}
