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
    expect(getRequests).toHaveLength(4);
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
