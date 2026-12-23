// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomClient } from '../src/client/roomClient';
import { createGame } from '../shared/game';
import { demoPack } from '../shared/demoPack';
import { defaultFeatures } from '../shared/types';

class FakeWebSocket {
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {}
  send(value: string) { this.sent.push(value); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) } as MessageEvent); }
}

describe('RoomClient', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('сразу сообщает pending и подтверждает блокировку событием сервера', () => {
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const states: string[] = [];
    client.onBuzzState((state) => states.push(state));
    client.connect();
    socket!.open();
    client.sendBuzz();
    expect(states).toEqual(['pending']);
    expect(socket!.sent).toHaveLength(1);
    socket!.message({ type: 'event', name: 'buzzLocked', revision: 2, payload: { playerId: 'me' } });
    expect(states).toEqual(['pending', 'locked']);
    client.close();
  });

  it('применяет снимок и повторно использует его ревизию', () => {
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    client.connect();
    socket!.open();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 7;
    socket!.message({ type: 'snapshot', revision: 7, state });
    client.send('pause');
    const command = JSON.parse(socket!.sent[0]!);
    expect(command.expectedRevision).toBe(7);
    expect(command.type).toBe('pause');
    client.close();
  });

  it('переводит серверные отметки в локальное время при разных часах', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const offsets: number[] = [];
    client.onClockOffset((offset) => offsets.push(offset));
    client.connect();
    socket!.open();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    socket!.message({ type: 'snapshot', revision: 7, serverNow: 7_000, state });

    expect(client.serverNow()).toBe(7_000);
    expect(offsets).toEqual([0, -3_000]);
    vi.advanceTimersByTime(250);
    expect(client.serverNow()).toBe(7_250);
    client.close();
  });

  it('обнаруживает молчащее соединение за секунды, а не за минуты', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const statuses: string[] = [];
    client.onStatus((status) => statuses.push(status));
    client.connect();
    socket!.open();

    await vi.advanceTimersByTimeAsync(14_000);

    expect(socket!.readyState).toBe(3);
    expect(statuses).toContain('reconnecting');
    client.close();
  });

  it('переключается на HTTPS и отправляет команду при недоступном WebSocket', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 4;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => ({
      ok: true,
      json: async () => init?.method === 'POST'
        ? { ok: true, revision: 5, state: { ...state, revision: 5 } }
        : { revision: 4, state },
    }));
    vi.stubGlobal('fetch', fetchMock);
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const statuses: string[] = [];
    client.onStatus((status) => statuses.push(status));
    client.connect();

    await vi.advanceTimersByTimeAsync(9_000);
    expect(statuses).toContain('online');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/state'),
      expect.objectContaining({ headers: { 'x-session-token': 'secret-token-123' } }),
    );

    client.send('pause');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/command'), expect.objectContaining({ method: 'POST' }));
    client.close();
    expect(socket!.readyState).toBe(3);
  });

  it('не публикует повторные снимки с той же ревизией', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 4;
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ revision: 4, state: { ...state } }),
    })));
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => new FakeWebSocket(url) as unknown as WebSocket,
    );
    const snapshots: unknown[] = [];
    client.onSnapshot((snapshot) => snapshots.push(snapshot));
    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(snapshots).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_600);
    expect(snapshots).toHaveLength(1);
    client.close();
  });

  it('переходит на HTTPS, если WebSocket завис в состоянии CLOSING', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ revision: 1, state }) }));
    vi.stubGlobal('fetch', fetchMock);
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    client.connect();
    socket!.open();
    socket!.readyState = 2;

    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetchMock).toHaveBeenCalled();
    client.close();
  });

  it('прерывает зависшее чтение ответа и продолжает polling', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => ({
      ok: true,
      json: () => new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => new FakeWebSocket(url) as unknown as WebSocket,
    );
    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    client.close();
  });

  it('не применяет поздний HTTP-ответ после закрытия клиента', async () => {
    vi.useFakeTimers();
    let resolveBody!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: () => new Promise((resolve) => { resolveBody = resolve; }),
    })));
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const snapshots: unknown[] = [];
    const statuses: string[] = [];
    client.onSnapshot((snapshot) => snapshots.push(snapshot));
    client.onStatus((status) => statuses.push(status));
    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(resolveBody).toBeDefined();
    client.close();
    resolveBody({ revision: 2, state: createGame(demoPack, ['me', 'other'], defaultFeatures, 1) });
    await Promise.resolve();
    await Promise.resolve();

    expect(snapshots).toHaveLength(0);
    expect(statuses.at(-1)).toBe('offline');
  });

  it('не создаёт параллельные цепочки polling после ошибки команды', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 4;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/command')) throw new Error('connection lost');
      return { ok: true, json: async () => ({ revision: 4, state }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => new FakeWebSocket(url) as unknown as WebSocket,
    );
    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    client.send('pause');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(3_000);

    const getRequests = fetchMock.mock.calls.filter(([input]) => String(input).includes('/state'));
    // Опрос идёт строго одной последовательной цепочкой с интервалом 1.2 с: 7.0, 8.2, 9.0, 10.2 и 11.4 с.
    expect(getRequests).toHaveLength(5);
    client.close();
  });

  it('не теряет команду, нажатую до открытия WebSocket, а сразу отправляет её по HTTPS', async () => {
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 9;
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, revision: 9, state }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    let socket: FakeWebSocket | null = null;
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { socket = new FakeWebSocket(url); return socket as unknown as WebSocket; },
    );
    const errors: string[] = [];
    const snapshots: unknown[] = [];
    client.onEvent((event) => { if (event.type === 'error') errors.push(event.message); });
    client.onSnapshot((snapshot) => snapshots.push(snapshot));
    client.connect();

    client.send('pause');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/command'), expect.objectContaining({ method: 'POST' })));

    expect(errors).toEqual([]);
    await vi.waitFor(() => expect(snapshots).toEqual([state]));
    expect(socket!.sent).toEqual([]);
    client.close();
  });
});

describe('RoomClient: устойчивость к сетевым сбоям', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setup() {
    const sockets: FakeWebSocket[] = [];
    const client = new RoomClient(
      { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' },
      (url) => { const socket = new FakeWebSocket(url); sockets.push(socket); return socket as unknown as WebSocket; },
    );
    return { client, sockets };
  }

  it('не ставит чужую блокировку, сбрасывает свой сигнал при чужом ответе и уходе окна', () => {
    const { client, sockets } = setup();
    const states: string[] = [];
    client.onBuzzState((state) => states.push(state));
    client.connect();
    sockets[0]!.open();

    client.sendBuzz();
    sockets[0]!.message({ type: 'event', name: 'buzzLocked', revision: 1, payload: { playerId: 'other' } });
    expect(states).toEqual(['pending']);

    const otherAnswering = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    otherAnswering.phase = 'answering';
    otherAnswering.buzz = { playerId: 'other', receivedAt: Date.now() };
    sockets[0]!.message({ type: 'snapshot', revision: 1, serverNow: Date.now(), state: otherAnswering });
    expect(states).toEqual(['pending', 'idle']);

    const board = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    board.phase = 'buzzOpen';
    board.revision = 2;
    sockets[0]!.message({ type: 'snapshot', revision: 2, serverNow: Date.now(), state: board });
    client.sendBuzz();
    expect(states.at(-1)).toBe('pending');
    board.phase = 'answering';
    board.buzz = { playerId: 'other', receivedAt: Date.now() };
    // Снимок даже той же ревизии закрывает окно сигнала для нашего pending.
    sockets[0]!.message({ type: 'snapshot', revision: 2, serverNow: Date.now(), state: board });
    expect(states.at(-1)).toBe('idle');
    client.close();
  });

  it('не сдвигает серверные часы от снимка старой или той же ревизии', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const { client, sockets } = setup();
    client.connect();
    sockets[0]!.open();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);

    sockets[0]!.message({ type: 'snapshot', revision: 5, serverNow: 7_000, state });
    expect(client.serverNow()).toBe(7_000);
    sockets[0]!.message({ type: 'snapshot', revision: 5, serverNow: 999_000, state });
    sockets[0]!.message({ type: 'snapshot', revision: 2, serverNow: 999_000, state });
    expect(client.serverNow()).toBe(7_000);
    client.close();
  });

  it('досылает неподтверждённую команду в молчащий сокет по HTTP с тем же actionId', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, revision: 1, serverNow: Date.now(), state }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { client, sockets } = setup();
    client.connect();
    sockets[0]!.open();

    client.send('pause', undefined, 'same-action-777');
    expect(sockets[0]!.sent.some((raw) => raw.includes('same-action-777'))).toBe(true);
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/command'), expect.anything());

    await vi.advanceTimersByTimeAsync(2_100);
    const posts = fetchMock.mock.calls.filter(([input, init]) => String(input).includes('/command') && init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0]![1]?.body)).actionId).toBe('same-action-777');
    client.close();
  });

  it('при 401 в HTTPS-режиме останавливает опрос и один раз сообщает об истёкшей сессии', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ error: 'Сессия истекла' }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { client } = setup();
    const codes: string[] = [];
    const statuses: string[] = [];
    client.onEvent((event) => { if (event.type === 'error') codes.push(event.code ?? ''); });
    client.onStatus((status) => statuses.push(status));

    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(codes).toEqual(['unauthorized']);
    expect(statuses.at(-1)).toBe('offline');
    const countAt401 = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock.mock.calls.length).toBe(countAt401);
    client.close();
  });

  it('возвращается с HTTPS-опроса обратно на живой WebSocket', async () => {
    vi.useFakeTimers();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 1;
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ revision: 1, serverNow: Date.now(), state }) }));
    vi.stubGlobal('fetch', fetchMock);
    const { client, sockets } = setup();
    client.connect();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/state'), expect.anything());

    await vi.advanceTimersByTimeAsync(15_000);
    expect(sockets.length).toBeGreaterThanOrEqual(2);
    const liveSocket = sockets.at(-1)!;
    liveSocket.open();
    const nextState = { ...state, revision: 2 };
    liveSocket.message({ type: 'snapshot', revision: 2, serverNow: Date.now(), state: nextState });

    fetchMock.mockClear();
    client.send('pause', undefined, 'back-on-ws');
    expect(liveSocket.sent.some((raw) => raw.includes('back-on-ws'))).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(0);
    client.close();
  });
});
