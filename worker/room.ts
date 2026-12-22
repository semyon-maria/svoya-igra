import { DurableObject } from 'cloudflare:workers';
import { botNames, chooseBlitzAnswer, chooseBotAnswer } from '../shared/bots';
import { applyCommand, createGame, normalizeGameState, selectPublicState, type GameState } from '../shared/game';
import type { GameCommand } from '../shared/commands';
import { createMission, type MissionId } from '../shared/missions';
import { validatePack } from '../shared/pack';
import { parseClientCommand, parseFeatures, parseJoin, parseRoomSettings, type ClientCommand, type ServerEvent } from '../shared/protocol';
import { defaultRoomSettings, type FeatureSettings, type GamePack, type MediaKind, type Question, type RoomSettings } from '../shared/types';

const PRESENCE_LEASE_MS = 16_000;

interface Session {
  token: string;
  playerId: string;
  name: string;
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  lastSeen: number;
  lastHttpAt: number | null;
}

interface RoomRecord {
  code: string;
  roomId: string;
  pack: GamePack;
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

function error(message: string, status: number): Response {
  return json({ error: message }, status);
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
        this.room.processedCommandIds ??= [];
        for (const session of Object.values(this.room.sessions)) {
          session.lastSeen ??= session.disconnectedAt ?? session.joinedAt;
          session.lastHttpAt ??= null;
        }
        this.room.game.players = this.room.game.players.filter((player) => player.id !== this.room?.game.hostId);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    await this.loaded;
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/create') return this.create(request);
    if (request.method === 'POST' && url.pathname === '/join') return this.join(request);
    if (request.method === 'POST' && url.pathname === '/pack') return this.updatePack(request);
    if (request.method === 'POST' && url.pathname === '/media') return this.uploadMedia(request);
    if (request.method === 'GET' && url.pathname.startsWith('/media/')) return this.getMedia(url.pathname.slice(7));
    if (request.method === 'GET' && url.pathname === '/state') return this.getState(request);
    if (request.method === 'POST' && url.pathname === '/command') return this.commandOverHttp(request);
    if (url.pathname === '/ws') return this.connectWebSocket(request);
    return error('Маршрут не найден', 404);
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
      pack: body.pack,
      features: body.features,
      game,
      sessions: { [token]: session },
      createdAt: now,
      updatedAt: now,
      processedCommandIds: [],
    };
    for (let index = 0; index < (body.bots ?? 0); index += 1) this.addBot();
    await this.save();
    return json(this.roomResponse(session));
  }

  private async join(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const body = parseJoin(await request.json());
    if (body.token) {
      const session = this.room.sessions[body.token];
      if (!session) return error('Сессия не найдена', 401);
      return json(this.roomResponse(session));
    }
    if (!body.name) return error('Введите имя игрока', 400);
    if (this.room.game.phase !== 'lobby') return error('Игра уже началась', 409);
    if (this.room.game.players.length >= 8) return error('В комнате уже 8 игроков', 409);
    const normalizedName = body.name!.toLocaleLowerCase('ru-RU');
    const nameTaken = Object.values(this.room.sessions)
      .some((session) => session.name.toLocaleLowerCase('ru-RU') === normalizedName)
      || this.room.game.players.some((player) => player.name.toLocaleLowerCase('ru-RU') === normalizedName);
    if (nameTaken) return error('Это имя уже занято', 409);

    const now = Date.now();
    const playerId = crypto.randomUUID();
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    const session: Session = { token, playerId, name: body.name, joinedAt: now, connected: false, disconnectedAt: null, lastSeen: now, lastHttpAt: null };
    this.room.sessions[token] = session;
    this.room.game.players.push({ id: playerId, name: body.name, score: 0, connected: false });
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
    return json(this.roomResponse(session));
  }

  private addBot(): string | null {
    if (!this.room || this.room.game.phase !== 'lobby' || this.room.game.players.length >= 8) return null;
    const game = this.room.game;
    const name = botNames.find((candidate) => !game.players.some((player) => player.name === candidate)) ?? `Бот ${game.players.length}`;
    const playerId = crypto.randomUUID();
    const botIndex = game.players.filter((player) => player.isBot).length;
    const botSkill = [0.72, 0.58, 0.82, 0.66, 0.76, 0.62, 0.7][botIndex] ?? 0.65;
    game.players.push({ id: playerId, name, score: 0, connected: true, isBot: true, botSkill });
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
    const body = await request.json() as { pack: unknown };
    const pack = validatePack(body.pack);
    this.resetLobby(pack, this.room.features);
    await this.save();
    this.broadcastSnapshots();
    return json({ ok: true, state: selectPublicState(this.room.game, session.playerId) });
  }

  private resetLobby(pack: GamePack, features: FeatureSettings, settings?: RoomSettings): void {
    if (!this.room) return;
    const previous = this.room.game;
    const playerIds = previous.players.map((player) => player.id);
    const game = createGame(pack, playerIds, features, Date.now(), previous.hostId, settings ?? previous.settings);
    game.players.forEach((player) => {
      player.name = previous.players.find((item) => item.id === player.id)?.name ?? player.id;
      player.connected = previous.players.find((item) => item.id === player.id)?.connected ?? false;
      player.isBot = previous.players.find((item) => item.id === player.id)?.isBot;
      player.botSkill = previous.players.find((item) => item.id === player.id)?.botSkill;
    });
    game.revision = previous.revision + 1;
    this.room.pack = pack;
    this.room.features = features;
    this.room.game = game;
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
    const presenceChanged = Boolean(player && (!session.connected || !player.connected));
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
    return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: WebSocket });
  }

  async webSocketMessage(socket: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    await this.loaded;
    if (!this.room || typeof rawMessage !== 'string') return;
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    const session = attachment ? this.room.sessions[attachment.token] : undefined;
    if (!session) {
      this.send(socket, { type: 'error', code: 'unauthorized', message: 'Сессия недействительна' });
      return;
    }
    session.lastSeen = Date.now();
    await this.handleCommand(rawMessage, session, (event) => this.send(socket, event));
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
    await this.handleCommand(await request.text(), session, (event) => replies.push(event));
    const failure = replies.find((event) => event.type === 'error');
    if (failure) return json({ error: failure.message }, 400);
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
      this.ctx.waitUntil(this.save());
    }
    const existingAlarm = await this.ctx.storage.getAlarm();
    if (existingAlarm === null || existingAlarm > now + PRESENCE_LEASE_MS) {
      await this.ctx.storage.setAlarm(now + PRESENCE_LEASE_MS);
    }
  }

  private rememberCommand(actionId: string): void {
    if (!this.room) return;
    this.room.processedCommandIds = [...this.room.processedCommandIds, actionId].slice(-200);
  }

  private async handleCommand(rawMessage: string, session: Session, reply: (event: ServerEvent) => void): Promise<void> {
    if (!this.room) return;
    try {
      const command = parseClientCommand(JSON.parse(rawMessage));
      if (command.sessionToken !== session.token || command.roomId !== this.room.roomId) {
        reply({ type: 'error', actionId: command.actionId, code: 'forbidden', message: 'Команда не принадлежит этой сессии' });
        return;
      }
      if (command.type === 'ping') {
        reply({ type: 'pong', sentAt: Number(command.payload?.sentAt ?? Date.now()) });
        return;
      }
      if (this.room.processedCommandIds.includes(command.actionId)) {
        reply({ type: 'snapshot', revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
        return;
      }
      if (command.type === 'features') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId: command.actionId, code: 'forbidden', message: 'Настройки доступны ведущему до старта' });
          return;
        }
        const features = parseFeatures(command.payload);
        this.resetLobby(this.room.pack, features);
        this.rememberCommand(command.actionId);
        this.broadcastEvent('featuresChanged', features as unknown as Record<string, unknown>);
        this.broadcastSnapshots();
        this.ctx.waitUntil(this.save());
        return;
      }
      if (command.type === 'settings') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId: command.actionId, code: 'forbidden', message: 'Настройки доступны ведущему до старта' });
          return;
        }
        const settings = parseRoomSettings(command.payload);
        this.resetLobby(this.room.pack, this.room.features, settings);
        this.rememberCommand(command.actionId);
        this.broadcastEvent('settingsChanged', settings as unknown as Record<string, unknown>);
        this.broadcastSnapshots();
        this.ctx.waitUntil(this.save());
        return;
      }
      if (command.type === 'addBot' || command.type === 'removeBot') {
        if (session.playerId !== this.room.game.hostId || this.room.game.phase !== 'lobby') {
          reply({ type: 'error', actionId: command.actionId, code: 'forbidden', message: 'Управлять ботами может ведущий до старта' });
          return;
        }
        const changed = command.type === 'addBot'
          ? Boolean(this.addBot())
          : this.removeBot(typeof command.payload?.playerId === 'string' ? command.payload.playerId : '');
        if (!changed) {
          reply({ type: 'error', actionId: command.actionId, code: 'rejected', message: command.type === 'addBot' ? 'В комнате нет свободного места' : 'Бот не найден' });
          return;
        }
        this.rememberCommand(command.actionId);
        this.broadcastEvent(command.type, { playerId: command.payload?.playerId });
        this.broadcastSnapshots();
        this.ctx.waitUntil(this.save());
        return;
      }
      // Phase checks and unique action IDs make game commands safe to apply at the current revision.
      // This keeps host controls responsive when bots or other players update state at the same time.
      const gameCommand = command.type === 'bot'
        ? this.toBotCommand(command, session.playerId)
        : this.toGameCommand(command, session.playerId);
      if (!gameCommand) {
        reply({ type: 'error', actionId: command.actionId, code: 'invalid', message: 'Некорректные параметры команды бота' });
        return;
      }
      const previous = this.room.game;
      let next = applyCommand(previous, gameCommand);
      if (next === previous) {
        if (command.type !== 'bot') {
          reply({ type: 'error', actionId: command.actionId, code: 'rejected', message: 'Действие сейчас недоступно' });
        }
        return;
      }
      if ((command.type === 'openBuzz' || command.type === 'resolveBuzz' || (command.type === 'bot' && command.payload?.action === 'buzz')) && next.buzz) {
        const question = this.currentQuestion(previous);
        const bot = previous.players.find((player) => player.id === next.buzz?.playerId && player.isBot);
        if (question && bot) next = { ...next, buzz: { ...next.buzz, answer: chooseBotAnswer(question, bot.botSkill ?? 0.65) } };
      }
      this.room.game = next;
      this.rememberCommand(command.actionId);
      this.room.updatedAt = Date.now();
      const lockedBuzz = next.buzz && (command.type === 'buzz' || command.type === 'resolveBuzz' || (command.type === 'bot' && command.payload?.action === 'buzz'));
      this.broadcastEvent(lockedBuzz ? 'buzzLocked' : command.type, {
        playerId: gameCommand.actorId,
        ...(command.type === 'verdict' ? { correct: Boolean(command.payload?.correct) } : {}),
      });
      this.broadcastSnapshots();
      this.ctx.waitUntil(this.save());
    } catch {
      reply({ type: 'error', code: 'invalid', message: 'Не удалось прочитать команду' });
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    if (!this.room) return;
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    const session = attachment ? this.room.sessions[attachment.token] : undefined;
    if (!session) return;
    const now = Date.now();
    if (session.lastHttpAt && now - session.lastHttpAt < PRESENCE_LEASE_MS) {
      session.connected = true;
      session.disconnectedAt = null;
      session.lastSeen = session.lastHttpAt;
      this.ctx.waitUntil(this.ctx.storage.setAlarm(session.lastHttpAt + PRESENCE_LEASE_MS));
      this.ctx.waitUntil(this.save());
      return;
    }
    const player = this.room.game.players.find((item) => item.id === session.playerId);
    const presenceChanged = session.connected || Boolean(player?.connected);
    session.connected = false;
    session.disconnectedAt = now;
    session.lastSeen = now;
    if (player) player.connected = false;
    if (presenceChanged) {
      if (player) this.room.game.revision += 1;
      this.broadcastEvent('playerDisconnected', { playerId: session.playerId });
      this.broadcastSnapshots();
    }
    this.ctx.waitUntil(this.ctx.storage.setAlarm(now + PRESENCE_LEASE_MS));
    this.ctx.waitUntil(this.save());
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket);
  }

  async alarm(): Promise<void> {
    await this.loaded;
    if (!this.room) return;
    const now = Date.now();
    const activeTokens = new Set(this.ctx.getWebSockets().map((socket) => {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      return attachment?.token ?? '';
    }));
    let nextAlarm: number | null = null;
    let presenceChanged = false;
    for (const session of Object.values(this.room.sessions)) {
      if (activeTokens.has(session.token)) continue;
      const expiresAt = session.lastSeen + PRESENCE_LEASE_MS;
      if (now < expiresAt) {
        nextAlarm = nextAlarm === null ? expiresAt : Math.min(nextAlarm, expiresAt);
        continue;
      }
      const player = this.room.game.players.find((item) => item.id === session.playerId);
      if (session.connected || player?.connected) {
        session.connected = false;
        session.disconnectedAt = session.lastSeen;
        if (player) {
          player.connected = false;
          presenceChanged = true;
        }
      }
    }
    if (presenceChanged) this.room.game.revision += 1;

    const isActive = (session: Session) => activeTokens.has(session.token) || now - session.lastSeen < PRESENCE_LEASE_MS;
    const host = Object.values(this.room.sessions).find((session) => session.playerId === this.room?.game.hostId);
    let hostChanged = false;
    if (host && !isActive(host) && this.room.game.phase !== 'lobby' && this.room.game.phase !== 'results') {
      const successor = Object.values(this.room.sessions)
        .filter((session) => session.connected && isActive(session) && session.playerId !== host.playerId)
        .sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (successor) {
        this.room.game.hostId = successor.playerId;
        this.room.game.players = this.room.game.players.filter((player) => player.id !== successor.playerId);
        delete this.room.game.streaks[successor.playerId];
        delete this.room.game.missions[successor.playerId];
        if (this.room.game.activePlayerId === successor.playerId) this.room.game.activePlayerId = this.room.game.players[0]?.id ?? successor.playerId;
        this.room.game.revision += 1;
        this.broadcastEvent('hostChanged', { playerId: successor.playerId, name: successor.name });
        hostChanged = true;
      }
    }
    if (presenceChanged || hostChanged) {
      this.broadcastSnapshots();
      await this.save();
    }
    if (nextAlarm !== null) await this.ctx.storage.setAlarm(nextAlarm);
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
      case 'openBuzz': return { ...base, type: 'openBuzz' };
      case 'resolveBuzz': return { ...base, type: 'resolveBuzz' };
      case 'buzz': return { ...base, type: 'buzz', receivedAt: Date.now() };
      case 'appeal': return payload.choice === 'for' || payload.choice === 'against' ? { ...base, type: 'appeal', choice: payload.choice } : null;
      case 'soundPrank': return payload.sound === 'fart' || payload.sound === 'duck' ? { ...base, type: 'soundPrank', sound: payload.sound } : null;
      case 'verdict': return { ...base, type: 'verdict', correct: payload.correct === true };
      case 'submitAnswer': return typeof payload.value === 'string' ? { ...base, type: 'submitAnswer', value: payload.value } : null;
      case 'finalVerdict': return typeof payload.playerId === 'string'
        ? { ...base, type: 'finalVerdict', playerId: payload.playerId, correct: payload.correct === true } : null;
      case 'reveal': return { ...base, type: 'reveal' };
      case 'next': return { ...base, type: 'next' };
      case 'pause': return { ...base, type: 'pause' };
      case 'resume': return { ...base, type: 'resume' };
      case 'skip': return { ...base, type: 'skip' };
      case 'adjustScore': return typeof payload.playerId === 'string' && typeof payload.delta === 'number'
        ? { ...base, type: 'adjustScore', playerId: payload.playerId, delta: payload.delta } : null;
      case 'undoVerdict': return { ...base, type: 'undoVerdict' };
      case 'duel': return typeof payload.opponentId === 'string' && [100, 200, 300].includes(Number(payload.stake))
        ? { ...base, type: 'duel', opponentId: payload.opponentId, stake: Number(payload.stake) as 100 | 200 | 300 } : null;
      case 'placeStake': return typeof payload.stake === 'number' ? { ...base, type: 'placeStake', stake: payload.stake } : null;
      case 'passCat': return typeof payload.targetId === 'string' ? { ...base, type: 'passCat', targetId: payload.targetId } : null;
      case 'submitWritten': return typeof payload.value === 'string'
        ? { ...base, type: 'submitWritten', value: payload.value, receivedAt: Date.now() } : null;
      default: return null;
    }
  }

  private send(socket: WebSocket, event: ServerEvent): void {
    socket.send(JSON.stringify(event));
  }

  private sendSnapshot(socket: WebSocket, session: Session): void {
    if (!this.room) return;
    this.send(socket, { type: 'snapshot', revision: this.room.game.revision, serverNow: Date.now(), state: selectPublicState(this.room.game, session.playerId) });
  }

  private broadcastEvent(name: string, payload?: Record<string, unknown>): void {
    if (!this.room) return;
    const event: ServerEvent = { type: 'event', revision: this.room.game.revision, name, ...(payload ? { payload } : {}) };
    for (const socket of this.ctx.getWebSockets()) this.send(socket, event);
  }

  private broadcastSnapshots(): void {
    if (!this.room) return;
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      const session = attachment ? this.room.sessions[attachment.token] : undefined;
      if (session) this.sendSnapshot(socket, session);
    }
  }

  private async uploadMedia(request: Request): Promise<Response> {
    if (!this.room) return error('Комната не найдена', 404);
    const session = this.room.sessions[request.headers.get('x-session-token') ?? ''];
    if (!session || session.playerId !== this.room.game.hostId) return error('Недостаточно прав', 403);
    const mime = request.headers.get('content-type')?.split(';')[0] ?? '';
    const kind = request.headers.get('x-media-kind') as MediaKind | null;
    if (!['image', 'audio', 'video'].includes(kind ?? '') || !/^(image|audio|video)\//.test(mime)) {
      return error('Поддерживаются только изображения, аудио и видео', 415);
    }
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > 25 * 1024 * 1024) return error('Медиафайл превышает 25 МБ', 413);
    const id = crypto.randomUUID();
    await this.ctx.storage.kv.put(`media:${id}`, { buffer, mime, kind });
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

  private async save(): Promise<void> {
    if (!this.room) return;
    this.room.updatedAt = Date.now();
    await this.ctx.storage.kv.put('room', this.room);
  }
}
