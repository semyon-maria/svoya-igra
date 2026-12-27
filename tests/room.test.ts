import { describe, expect, it, vi } from 'vitest';
import { exports as workerExports } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { demoPack } from '../shared/demoPack';
import { defaultFeatures, defaultRoomSettings } from '../shared/types';
import { trialPack } from '../shared/trialPack';

interface RoomResponse {
  code: string;
  roomId: string;
  token: string;
  playerId: string;
  state: { pack: unknown; players: Array<{ name: string }> };
}

async function request(path: string, body?: unknown): Promise<Response> {
  return workerExports.default.fetch(`https://local${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('комната', () => {
  it('создаёт игру, подключает друга и восстанавливает сессию без раскрытия ответов', async () => {
    const createdResponse = await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures });
    expect(createdResponse.status).toBe(200);
    const created = await createdResponse.json() as RoomResponse;
    expect(created.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.state.players).toEqual([]);
    expect(JSON.stringify(created.state)).not.toContain('Байкал');

    const joinedResponse = await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' });
    expect(joinedResponse.status).toBe(200);
    const joined = await joinedResponse.json() as RoomResponse;
    expect(joined.state.players.map((player) => player.name)).toEqual(['Игрок']);

    const restoredResponse = await request(`/api/rooms/${created.code}/join`, { token: joined.token });
    expect(restoredResponse.status).toBe(200);
    const restored = await restoredResponse.json() as RoomResponse;
    expect(restored.playerId).toBe(joined.playerId);
    expect(restored.state.players.map((player) => player.name)).toContain('Игрок');

    const stateResponse = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/state`, { headers: { 'x-session-token': created.token } });
    const snapshot = await stateResponse.json() as { serverNow?: number };
    expect(snapshot.serverNow).toEqual(expect.any(Number));
    expect(Math.abs(Date.now() - snapshot.serverNow!)).toBeLessThan(1_000);
  });

  it('по WebSocket фиксирует ровно одного победителя гонки ответов', async () => {
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures, settings: { ...defaultRoomSettings, falseStarts: false } })).json() as RoomResponse;
    const second = await (await request(`/api/rooms/${created.code}/join`, { name: 'Алиса' })).json() as RoomResponse;
    const third = await (await request(`/api/rooms/${created.code}/join`, { name: 'Борис' })).json() as RoomResponse;
    const sockets: WebSocket[] = [];
    const events: Array<{ name?: string; type: string }> = [];

    async function connect(token: string): Promise<WebSocket> {
      const response = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/ws?token=${token}`, {
        headers: { Upgrade: 'websocket' },
      });
      expect(response.status).toBe(101);
      const socket = response.webSocket!;
      socket.addEventListener('message', (event) => {
        const data = JSON.parse(String(event.data));
        if (data.type === 'event') events.push(data);
      });
      socket.accept();
      sockets.push(socket);
      return socket;
    }

    const host = await connect(created.token);
    const secondSocket = await connect(second.token);
    const thirdSocket = await connect(third.token);
    const send = (socket: WebSocket, token: string, revision: number, type: string, actionId: string, payload?: Record<string, unknown>) => {
      socket.send(JSON.stringify({ roomId: created.roomId, sessionToken: token, actionId, expectedRevision: revision, type, payload }));
    };
    send(host, created.token, 2, 'start', 'start-1');
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 3, 'next', 'start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 3, 'select', 'select-1', { questionId: 'n-1-1-1' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 4, 'openBuzz', 'open-1');
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 5, 'buzz', 'buzz-host');
    send(secondSocket, second.token, 5, 'buzz', 'buzz-second');
    send(thirdSocket, third.token, 5, 'buzz', 'buzz-third');
    send(secondSocket, second.token, 5, 'buzz', 'buzz-second-duplicate');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(events.filter((event) => event.name === 'buzzLocked')).toHaveLength(3);
    for (const socket of sockets) socket.close();
  });

  it('принимает одновременные независимые ставки без ложной гонки ревизий', async () => {
    const auctionPack = structuredClone(demoPack);
    auctionPack.rounds[0]!.themes[0]!.questions[0]!.kind = 'auction';
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: auctionPack, features: defaultFeatures })).json() as RoomResponse;
    const joined = await (await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' })).json() as RoomResponse;
    const second = await (await request(`/api/rooms/${created.code}/join`, { name: 'Второй' })).json() as RoomResponse;
    const connect = async (token: string) => {
      const response = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/ws?token=${token}`, { headers: { Upgrade: 'websocket' } });
      const socket = response.webSocket!;
      socket.accept();
      return socket;
    };
    const host = await connect(created.token);
    const friend = await connect(joined.token);
    const other = await connect(second.token);
    const send = (socket: WebSocket, token: string, revision: number, type: string, actionId: string, payload?: Record<string, unknown>) => socket.send(JSON.stringify({ roomId: created.roomId, sessionToken: token, actionId, expectedRevision: revision, type, payload }));
    send(host, created.token, 2, 'start', 'auction-start');
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 3, 'next', 'auction-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 3, 'select', 'auction-select', { questionId: 'n-1-1-1' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    send(host, created.token, 4, 'placeStake', 'stake-host', { stake: 100 });
    send(friend, joined.token, 4, 'placeStake', 'stake-friend', { stake: 100 });
    send(other, second.token, 4, 'placeStake', 'stake-second', { stake: 100 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const restored = await (await request(`/api/rooms/${created.code}/join`, { token: joined.token })).json() as RoomResponse & { state: { stakes: Record<string, number> } };
    expect(Object.keys(restored.state.stakes)).toHaveLength(2);
    host.close(); friend.close(); other.close();
  });

  it('применяет ручную поправку счёта при сетевой гонке ревизий', async () => {
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as RoomResponse;
    const joined = await (await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' })).json() as RoomResponse;
    const response = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/ws?token=${created.token}`, { headers: { Upgrade: 'websocket' } });
    const host = response.webSocket!;
    host.accept();
    host.send(JSON.stringify({ roomId: created.roomId, sessionToken: created.token, actionId: 'score-stale', expectedRevision: 0, type: 'adjustScore', payload: { playerId: joined.playerId, delta: 777 } }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const restored = await (await request(`/api/rooms/${created.code}/join`, { token: joined.token })).json() as RoomResponse & { state: { players: Array<{ score: number }> } };
    expect(restored.state.players[0]?.score).toBe(777);
    host.close();
  });

  it('загружает и возвращает медиа вопроса и правильного ответа', async () => {
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as RoomResponse;
    const upload = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/media`, {
      method: 'POST',
      headers: { 'content-type': 'image/png', 'x-media-kind': 'image', 'x-session-token': created.token },
      body: new Uint8Array([137, 80, 78, 71]),
    });
    expect(upload.status).toBe(200);
    const media = await upload.json() as { id: string; src: string };
    expect(media.src).toContain('/api/rooms/');
    const downloaded = await workerExports.default.fetch(`https://local${media.src}`);
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it('разрешает GitHub Pages обращаться к API и не выдаёт доступ другому источнику', async () => {
    const origin = 'https://semyon-maria.github.io';
    const preflight = await workerExports.default.fetch('https://local/api/rooms', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('x-session-token');

    const health = await workerExports.default.fetch('https://local/api/health', { headers: { Origin: origin } });
    expect(health.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    const other = await workerExports.default.fetch('https://local/api/health', { headers: { Origin: 'https://example.com' } });
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('поддерживает резервный HTTPS-канал для снимков и команд', async () => {
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as RoomResponse;
    const stateResponse = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/state`, {
      headers: { 'x-session-token': created.token },
    });
    expect(stateResponse.status).toBe(200);
    expect(stateResponse.headers.get('cache-control')).toBe('no-store');
    expect(await stateResponse.json()).toEqual({ revision: 0, serverNow: expect.any(Number), state: created.state });

    const commandResponse = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/command`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': created.token },
      body: JSON.stringify({
        roomId: created.roomId,
        sessionToken: created.token,
        actionId: 'http-add-bot',
        expectedRevision: 0,
        type: 'addBot',
      }),
    });
    expect(commandResponse.status).toBe(200);
    const command = await commandResponse.json() as { ok: boolean; state: { players: Array<{ isBot?: boolean }> } };
    expect(command.ok).toBe(true);
    expect(command.state.players).toHaveLength(1);
    expect(command.state.players[0]?.isBot).toBe(true);
  });

  it('не пускает чужой токен и возвращает понятную ошибку', async () => {
    const response = await request('/api/rooms/NOPE99/join', { token: 'invalid-token-123456' });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Комната не найдена' });
  });

  it('безопасно принимает повтор HTTP-команды с тем же actionId', async () => {
    const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as RoomResponse;
    const joined = await (await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' })).json() as RoomResponse;
    const command = {
      roomId: created.roomId,
      sessionToken: created.token,
      actionId: 'score-only-once',
      expectedRevision: 1,
      type: 'adjustScore',
      payload: { playerId: joined.playerId, delta: 100 },
    };
    const sendCommand = () => workerExports.default.fetch(`https://local/api/rooms/${created.code}/command`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': created.token },
      body: JSON.stringify(command),
    });

    expect((await sendCommand()).status).toBe(200);
    expect((await sendCommand()).status).toBe(200);
    const restored = await (await request(`/api/rooms/${created.code}/join`, { token: created.token })).json() as RoomResponse & { state: { players: Array<{ score: number }> } };
    expect(restored.state.players[0]?.score).toBe(100);
  });

  it('сохраняет ведущего при HTTPS heartbeat и передаёт роль после остановки heartbeat', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const created = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as RoomResponse;
      const friend = await (await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' })).json() as RoomResponse;
      await request(`/api/rooms/${created.code}/join`, { name: 'Второй игрок' });
      const openSocket = async (token: string) => {
        const response = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/ws?token=${token}`, { headers: { Upgrade: 'websocket' } });
        const socket = response.webSocket!;
        socket.accept();
        return socket;
      };
      const host = await openSocket(created.token);
      const guest = await openSocket(friend.token);
      host.send(JSON.stringify({ roomId: created.roomId, sessionToken: created.token, actionId: 'start-http-host', expectedRevision: 2, type: 'start' }));
      await new Promise((resolve) => setTimeout(resolve, 30));
      host.close();
      await new Promise((resolve) => setTimeout(resolve, 30));
      const stub = workerExports.GameRoom.get(workerExports.GameRoom.idFromName(created.code));

      vi.setSystemTime(Date.now() + 20_000);
      const heartbeat = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/state`, { headers: { 'x-session-token': created.token } });
      expect(heartbeat.status).toBe(200);
      expect(await runDurableObjectAlarm(stub), 'первый alarm существует').toBe(true);
      const persistedLastSeen = await runInDurableObject(stub, async (_instance, state) => {
        const stored = await state.storage.get<{ sessions: Record<string, { lastSeen: number }> }>('room');
        return stored?.sessions[created.token]?.lastSeen;
      });
      expect(persistedLastSeen, 'heartbeat сохранён для восстановления после перезапуска DO').toBe(Date.now());
      let restored = await (await request(`/api/rooms/${created.code}/join`, { token: created.token })).json() as RoomResponse & { state: { hostId: string } };
      expect(restored.state.hostId, 'после активного HTTPS heartbeat').toBe(created.playerId);

      vi.setSystemTime(Date.now() + 20_000);
      expect(await runDurableObjectAlarm(stub), 'второй alarm существует').toBe(true);
      restored = await (await request(`/api/rooms/${created.code}/join`, { token: created.token })).json() as RoomResponse & { state: { hostId: string } };
      expect(restored.state.hostId, 'после прекращения HTTPS heartbeat').toBe(friend.playerId);
      guest.close();
    } finally {
      vi.useRealTimers();
    }
  });
});


describe('Ответ по вариантам через сервер', () => {
  it('принимает вариант отвечающего игрока и отклоняет чужую строку', async () => {
    const customPack = structuredClone(demoPack);
    const question = customPack.rounds[0]!.themes[0]!.questions[0]!;
    question.kind = 'choice';
    question.options = ['Альфа', 'Бета', 'Гамма', 'Дельта'];
    question.answerText = 'Бета';
    const created = await (await request('/api/rooms', {
      name: 'Ведущий', pack: customPack, features: defaultFeatures,
      settings: { ...defaultRoomSettings, falseStarts: false },
    })).json() as RoomResponse;
    const friend = await (await request(`/api/rooms/${created.code}/join`, { name: 'Игрок' })).json() as RoomResponse;
    await request(`/api/rooms/${created.code}/join`, { name: 'Второй игрок' });

    const sendCommand = async (session: RoomResponse, type: string, actionId: string, payload?: Record<string, unknown>) => {
      const response = await workerExports.default.fetch(`https://local/api/rooms/${created.code}/command`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-session-token': session.token },
        body: JSON.stringify({ roomId: created.roomId, sessionToken: session.token, actionId, expectedRevision: 0, type, payload }),
      });
      return { response, data: await response.json() as { error?: string; state?: { phase: string; buzz?: { answer?: string } } } };
    };

    const results = [
      await sendCommand(created, 'start', 'choice-start'),
      await sendCommand(created, 'next', 'choice-intro-next'),
      await sendCommand(created, 'select', 'choice-select', { questionId: question.id }),
      await sendCommand(created, 'openBuzz', 'choice-open'),
      await sendCommand(friend, 'buzz', 'choice-buzz'),
    ];
    for (const value of results) expect(value.response.status, value.data.error).toBe(200);

    const invalid = await sendCommand(friend, 'submitAnswer', 'choice-invalid', { value: 'Не из списка' });
    expect(invalid.response.status).toBe(400);
    const accepted = await sendCommand(friend, 'submitAnswer', 'choice-answer', { value: 'Бета' });
    expect(accepted.response.status).toBe(200);
    expect(accepted.data.state?.buzz?.answer).toBe('Бета');
  });
});

describe('Боты в комнате', () => {
  interface BotRoomResponse extends RoomResponse {
    state: RoomResponse['state'] & {
      revision: number;
      phase: string;
      players: Array<{ id: string; name: string; score: number; isBot?: boolean; botSkill?: number }>;
      buzz: { playerId: string; answer?: string } | null;
      stakes: Record<string, number>;
      answerCounts?: { blitz: number; final: number };
    };
  }

  async function createWithBots(count = 1, features = defaultFeatures, pack = trialPack, settings = { ...defaultRoomSettings, falseStarts: false }): Promise<BotRoomResponse> {
    const response = await request('/api/rooms', { name: 'Ведущий', pack, features, settings, bots: count });
    expect(response.status).toBe(200);
    return response.json() as Promise<BotRoomResponse>;
  }

  async function openSocket(room: BotRoomResponse, token: string): Promise<WebSocket> {
    const response = await workerExports.default.fetch(`https://local/api/rooms/${room.code}/ws?token=${token}`, { headers: { Upgrade: 'websocket' } });
    expect(response.status).toBe(101);
    const socket = response.webSocket!;
    socket.accept();
    return socket;
  }

  function send(socket: WebSocket, room: BotRoomResponse, type: string, actionId: string, payload?: Record<string, unknown>) {
    socket.send(JSON.stringify({ roomId: room.roomId, sessionToken: room.token, actionId, expectedRevision: room.state.revision, type, payload }));
  }

  async function restore(room: BotRoomResponse): Promise<BotRoomResponse> {
    return (await request(`/api/rooms/${room.code}/join`, { token: room.token })).json() as Promise<BotRoomResponse>;
  }

  it('создаёт пробную комнату с тремя готовыми ботами и соблюдает общий лимит', async () => {
    const room = await createWithBots(3);
    expect(room.state.players).toHaveLength(3);
    expect(room.state.players.every((player) => player.isBot && player.botSkill! > 0)).toBe(true);
    const full = await createWithBots(8);
    const join = await request(`/api/rooms/${full.code}/join`, { name: 'Лишний' });
    expect(join.status).toBe(409);
  });

  it('позволяет только ведущему добавлять и удалять ботов, сохраняет их при смене настроек', async () => {
    const room = await createWithBots();
    const friend = await (await request(`/api/rooms/${room.code}/join`, { name: 'Друг' })).json() as BotRoomResponse;
    const host = await openSocket(room, room.token);
    const guest = await openSocket(room, friend.token);
    send(guest, friend, 'addBot', 'guest-add');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await restore(room)).state.players).toHaveLength(2);

    send(host, room, 'addBot', 'host-add');
    await new Promise((resolve) => setTimeout(resolve, 30));
    let current = await restore(room);
    const added = current.state.players.find((player) => player.name === 'Макс');
    expect(added?.isBot).toBe(true);
    send(host, current, 'features', 'features', { streak: true, duel: true, blitz: true, missions: true, jackpot: true });
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(current.state.players.find((player) => player.id === added?.id)?.isBot).toBe(true);

    send(host, current, 'removeBot', 'remove', { playerId: added?.id });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await restore(current)).state.players).toHaveLength(2);
    host.close(); guest.close();
  });

  it('фиксирует сигнал бота на сервере и показывает его реплику ведущему', async () => {
    const room = await createWithBots(2);
    const host = await openSocket(room, room.token);
    send(host, room, 'start', 'bot-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'bot-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'bot-select', { questionId: 'trial-normal' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    send(host, current, 'openBuzz', 'bot-open');
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'bot-buzz', { playerId: bot.id, action: 'buzz' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(current.state.phase).toBe('answering');
    expect(current.state.buzz?.playerId).toBe(bot.id);
    expect(current.state.buzz?.answer).toBeTruthy();

    send(host, current, 'verdict', 'bot-verdict', { correct: true });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await restore(current)).state.phase).toBe('answerReveal');
    host.close();
  });

  it('сам выбирает ставку и письменный ответ бота без раскрытия ответов клиенту', async () => {
    const room = await createWithBots(2, defaultFeatures, trialPack, { ...defaultRoomSettings, falseStarts: false, showHostAnswers: false });
    const host = await openSocket(room, room.token);
    send(host, room, 'start', 'stake-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'stake-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'stake-select', { questionId: 'trial-auction' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'bot-stake', { playerId: bot.id, action: 'placeStake' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(current.state.stakes[bot.id]).toBeGreaterThan(0);
    expect(JSON.stringify(current.state)).not.toContain('Триатлон');

    send(host, current, 'bot', 'bot-buzz-human', { playerId: current.state.players[0]!.id, action: 'buzz' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await restore(current)).state.phase).toBe('questionPreview');
    send(host, current, 'openBuzz', 'auction-open');
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(current.state.phase).toBe('answering');
    expect(current.state.buzz?.playerId).toBe(bot.id);
    expect(current.state.buzz?.answer).toBeTruthy();
    host.close();
  });

  it('открывает ответ ведущего при одновременной ставке бота', async () => {
    const room = await createWithBots(2);
    const host = await openSocket(room, room.token);
    const commandErrors: Array<{ actionId?: string; code: string; message: string }> = [];
    host.addEventListener('message', (event) => {
      const data = JSON.parse(String(event.data));
      if (data.type === 'error') commandErrors.push(data);
    });
    send(host, room, 'start', 'race-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'race-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'race-select', { questionId: 'trial-auction' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'race-stake', { playerId: bot.id, action: 'placeStake' });
    send(host, current, 'openBuzz', 'race-open');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(commandErrors).toEqual([]);
    expect((await restore(current)).state.phase).toBe('answering');
    host.close();
  });

  it('не сообщает об ошибке при опоздавшей фоновой команде бота', async () => {
    const room = await createWithBots(2);
    const host = await openSocket(room, room.token);
    const commandErrors: Array<{ actionId?: string; code: string; message: string }> = [];
    host.addEventListener('message', (event) => {
      const data = JSON.parse(String(event.data));
      if (data.type === 'error') commandErrors.push(data);
    });
    send(host, room, 'start', 'late-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'late-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'late-select', { questionId: 'trial-auction' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    send(host, current, 'openBuzz', 'late-open');
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'late-stake', { playerId: bot.id, action: 'placeStake' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(commandErrors).toEqual([]);
    expect((await restore(current)).state.phase).toBe('answering');
    host.close();
  });

  it('проводит устный финал через серверные вердикты ведущего', async () => {
    const finalPack = { ...trialPack, rounds: [trialPack.rounds[1]!] };
    const room = await createWithBots(3, defaultFeatures, finalPack, { ...defaultRoomSettings, oralGame: true });
    const host = await openSocket(room, room.token);
    const commandErrors: Array<{ actionId?: string; code: string; message: string }> = [];
    host.addEventListener('message', (event) => {
      const data = JSON.parse(String(event.data));
      if (data.type === 'error') commandErrors.push(data);
    });
    send(host, room, 'start', 'oral-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'oral-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'oral-select', { questionId: 'trial-final' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'oral-stake', { playerId: bot.id, action: 'placeStake' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    const stake = current.state.stakes[bot.id]!;
    expect(stake).toBeGreaterThan(0);
    send(host, current, 'finalVerdict', 'oral-verdict', { playerId: bot.id, correct: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    expect(current.state.answerCounts?.final).toBe(1);
    for (const other of current.state.players.filter((player) => player.id !== bot.id)) {
      send(host, current, 'finalVerdict', `oral-verdict-${other.id}`, { playerId: other.id, correct: false });
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(commandErrors).toEqual([]);
    expect(current.state.answerCounts?.final).toBe(3);
    send(host, current, 'next', 'oral-finish');
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    expect(current.state.phase).toBe('results');
    expect(current.state.players.find((player) => player.id === bot.id)?.score).toBe(stake);
    host.close();
  });

  it('отправляет письменный ответ бота в блице и сообщает только количество ответов', async () => {
    const shortPack = structuredClone(trialPack);
    shortPack.rounds[0]!.themes = [{ ...shortPack.rounds[0]!.themes[0]!, questions: [shortPack.rounds[0]!.themes[0]!.questions[0]!] }];
    const room = await createWithBots(2, { streak: true, duel: true, blitz: true, missions: true, jackpot: true }, shortPack);
    const host = await openSocket(room, room.token);
    send(host, room, 'start', 'written-start');
    await new Promise((resolve) => setTimeout(resolve, 20));
    send(host, room, 'next', 'written-start-intro-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    let current = await restore(room);
    send(host, current, 'select', 'written-select', { questionId: 'trial-image' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    send(host, current, 'reveal', 'written-reveal');
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    send(host, current, 'next', 'written-next');
    await new Promise((resolve) => setTimeout(resolve, 20));
    current = await restore(current);
    expect(current.state.phase).toBe('blitz');
    const bot = current.state.players.find((player) => player.isBot)!;
    send(host, current, 'bot', 'bot-written', { playerId: bot.id, action: 'submitWritten' });
    await new Promise((resolve) => setTimeout(resolve, 30));
    current = await restore(current);
    expect(current.state.answerCounts?.blitz).toBe(1);
    expect(JSON.stringify(current.state)).not.toContain('Париж');
    host.close();
  });
});


describe('Серверная устойчивость (хаос-аудит)', () => {
  interface SessionInfo { code: string; roomId: string; token: string; playerId: string }
  interface PublicSnapshot {
    phase: string;
    revision: number;
    hostId: string;
    players: Array<{ id: string; score: number; connected: boolean }>;
    buzz?: { playerId: string; answer?: string } | null;
  }

  function normalQuestionId(): string {
    const round = demoPack.rounds[0]!;
    const theme = round.themes.find((item) => item.questions.some((q) => q.kind === 'normal'))!;
    return theme.questions.find((q) => q.kind === 'normal')!.id;
  }

  async function httpCommand(code: string, session: SessionInfo, type: string, payload?: Record<string, unknown>, actionId = crypto.randomUUID()) {
    const response = await workerExports.default.fetch(`https://local/api/rooms/${code}/command`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': session.token },
      body: JSON.stringify({ roomId: session.roomId, sessionToken: session.token, actionId, expectedRevision: 0, type, ...(payload ? { payload } : {}) }),
    });
    const data = await response.json() as { state?: PublicSnapshot; error?: string; code?: string };
    return { response, data };
  }

  async function readState(code: string, token: string): Promise<PublicSnapshot> {
    const response = await workerExports.default.fetch(`https://local/api/rooms/${code}/state`, { headers: { 'x-session-token': token } });
    const data = await response.json() as { state: PublicSnapshot };
    return data.state;
  }

  async function openWs(code: string, token: string): Promise<WebSocket> {
    const response = await workerExports.default.fetch(`https://local/api/rooms/${code}/ws?token=${token}`, { headers: { Upgrade: 'websocket' } });
    const socket = response.webSocket!;
    socket.accept();
    return socket;
  }

  it('проигравшему сигналу и повтору actionId отвечает 200 со снимком, а не ошибкой', async () => {
    const host = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures, settings: { ...defaultRoomSettings, falseStarts: false } })).json() as SessionInfo;
    const p1 = await (await request(`/api/rooms/${host.code}/join`, { name: 'Первый' })).json() as SessionInfo;
    const p2 = await (await request(`/api/rooms/${host.code}/join`, { name: 'Второй' })).json() as SessionInfo;
    await httpCommand(host.code, host, 'start');
    await httpCommand(host.code, host, 'next');
    await httpCommand(host.code, host, 'select', { questionId: normalQuestionId() });
    await httpCommand(host.code, host, 'openBuzz');

    const first = await httpCommand(host.code, p1, 'buzz', undefined, 'race-p1');
    expect(first.response.status).toBe(200);
    const second = await httpCommand(host.code, p2, 'buzz', undefined, 'race-p2');
    expect(second.response.status).toBe(200);
    expect(second.data.state?.phase).toBe('answering');
    expect(second.data.state?.buzz?.playerId).toBe(p1.playerId);

    const duplicate = await httpCommand(host.code, p1, 'buzz', undefined, 'race-p1');
    expect(duplicate.response.status).toBe(200);
    expect(duplicate.data.state?.revision).toBe(second.data.state?.revision);
  });

  it('возвращает 400 JSON с CORS на невалидный пакет, битый JSON и небулев вердикт', async () => {
    const origin = 'https://semyon-maria.github.io';
    const host = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures, settings: { ...defaultRoomSettings, falseStarts: false } })).json() as SessionInfo;
    const p1 = await (await request(`/api/rooms/${host.code}/join`, { name: 'Игрок' })).json() as SessionInfo;

    const badPack = structuredClone(demoPack) as unknown as Record<string, unknown>;
    badPack.title = 'Проверка ошибок';
    const rounds = badPack.rounds as Array<{ themes: Array<{ questions: Array<Record<string, unknown>> }> }>;
    const q = rounds[0]!.themes[0]!.questions[0]!;
    q.kind = 'choice';
    q.options = ['Альфа', 'Бета', 'Гамма', 'Дельта'];
    q.answerText = 'Не из списка';
    const packResponse = await workerExports.default.fetch(`https://local/api/rooms/${host.code}/pack`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-session-token': host.token, Origin: origin },
      body: JSON.stringify({ pack: badPack }),
    });
    expect(packResponse.status).toBe(400);
    expect(packResponse.headers.get('access-control-allow-origin')).toBe(origin);
    const packBody = await packResponse.json() as { error?: string };
    expect(typeof packBody.error).toBe('string');

    const brokenJoin = await workerExports.default.fetch(`https://local/api/rooms/${host.code}/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: origin },
      body: '{broken',
    });
    expect(brokenJoin.status).toBe(400);
    expect(brokenJoin.headers.get('access-control-allow-origin')).toBe(origin);
    expect(await brokenJoin.json()).toHaveProperty('error');

    await httpCommand(host.code, host, 'start');
    await httpCommand(host.code, host, 'next');
    await httpCommand(host.code, host, 'select', { questionId: normalQuestionId() });
    await httpCommand(host.code, host, 'openBuzz');
    await httpCommand(host.code, p1, 'buzz');
    const before = (await readState(host.code, host.token)).players.find((p) => p.id === p1.playerId)?.score;
    const badVerdict = await httpCommand(host.code, host, 'verdict', { correct: 'yes' });
    expect(badVerdict.response.status).toBe(400);
    const after = (await readState(host.code, host.token)).players.find((p) => p.id === p1.playerId)?.score;
    expect(after).toBe(before);
  });

  it('сохраняет игрока онлайн при закрытии одного из двух его сокетов', async () => {
    const host = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures })).json() as SessionInfo;
    const friend = await (await request(`/api/rooms/${host.code}/join`, { name: 'Двухоконный' })).json() as SessionInfo;
    const s1 = await openWs(host.code, friend.token);
    const s2 = await openWs(host.code, friend.token);
    await new Promise((resolve) => setTimeout(resolve, 30));
    s1.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const state = await readState(host.code, host.token);
    expect(state.players.find((p) => p.id === friend.playerId)?.connected).toBe(true);
    s2.close();
  });

  it('передаёт роль ведущего в фазе ответа без потери игрока, его очков и возможности вынести вердикт', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const host = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures, settings: { ...defaultRoomSettings, falseStarts: false } })).json() as SessionInfo;
      const p1 = await (await request(`/api/rooms/${host.code}/join`, { name: 'Алиса' })).json() as SessionInfo;
      const p2 = await (await request(`/api/rooms/${host.code}/join`, { name: 'Борис' })).json() as SessionInfo;
      await httpCommand(host.code, host, 'adjustScore', { playerId: p2.playerId, delta: 250 });
      await httpCommand(host.code, host, 'start');
      await httpCommand(host.code, host, 'next');
      await httpCommand(host.code, host, 'select', { questionId: normalQuestionId() });
      await httpCommand(host.code, host, 'openBuzz');
      await httpCommand(host.code, p2, 'buzz');

      const hostSocket = await openWs(host.code, host.token);
      const p1Socket = await openWs(host.code, p1.token);
      const p2Socket = await openWs(host.code, p2.token);
      await new Promise((resolve) => setTimeout(resolve, 40));
      hostSocket.close();
      await new Promise((resolve) => setTimeout(resolve, 40));

      vi.setSystemTime(Date.now() + 20_000);
      const stub = workerExports.GameRoom.get(workerExports.GameRoom.idFromName(host.code));
      await runDurableObjectAlarm(stub);

      const state = await readState(host.code, p1.token);
      expect(state.hostId).not.toBe(host.playerId);
      const playerBoris = state.players.find((p) => p.id === p2.playerId);
      expect(playerBoris, 'отвечающий игрок остался в составе').toBeDefined();
      expect(playerBoris!.score).toBe(250);
      expect(state.phase).toBe('answering');

      const sessionsById: Record<string, SessionInfo> = { [p1.playerId]: p1, [p2.playerId]: p2 };
      const newHostSession = sessionsById[state.hostId] ?? host;
      const verdict = await httpCommand(host.code, newHostSession, 'verdict', { correct: true });
      expect(verdict.response.status).toBe(200);
      expect(verdict.data.state?.phase).toBe('answerReveal');
      p1Socket.close(); p2Socket.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('серверный alarm сам двигает просроченное чтение и окно сигнала без команд хоста', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const host = await (await request('/api/rooms', { name: 'Ведущий', pack: demoPack, features: defaultFeatures, settings: { ...defaultRoomSettings, falseStarts: true, manualAdvance: true } })).json() as SessionInfo;
      await request(`/api/rooms/${host.code}/join`, { name: 'Игрок' });
      await request(`/api/rooms/${host.code}/join`, { name: 'Второй игрок' });
      await httpCommand(host.code, host, 'start');
      await httpCommand(host.code, host, 'next');
      await httpCommand(host.code, host, 'select', { questionId: normalQuestionId() });
      expect((await readState(host.code, host.token)).phase).toBe('reading');

      const stub = workerExports.GameRoom.get(workerExports.GameRoom.idFromName(host.code));
      vi.setSystemTime(Date.now() + 30_000);
      await runDurableObjectAlarm(stub);
      const afterReading = await readState(host.code, host.token);
      expect(afterReading.phase, 'сервер сам открыл сигналы после чтения').toBe('buzzOpen');

      vi.setSystemTime(Date.now() + 30_000);
      await runDurableObjectAlarm(stub);
      expect((await readState(host.code, host.token)).phase, 'сервер сам раскрыл ответ по таймеру сигнала').toBe('answerReveal');
    } finally {
      vi.useRealTimers();
    }
  });
});
