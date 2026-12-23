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
  drop() { this.readyState = 3; this.onclose?.(); }
}

function createSession() {
  return { code: 'ABC234', roomId: 'room', token: 'secret-token-123', playerId: 'me' };
}

function stubHealthyHttp() {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push([String(input), init]);
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 1;
    return { ok: true, status: 200, json: async () => ({ ok: true, revision: 1, serverNow: Date.now(), state }) } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function makeClient(sockets: FakeWebSocket[]) {
  const client = new RoomClient(createSession(), (url) => {
    const s = new FakeWebSocket(url);
    sockets.push(s);
    return s as unknown as WebSocket;
  });
  return client;
}

describe('RoomClient: адаптация к резке WebSocket провайдером (без VPN)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('commandAck по WebSocket отменяет резервную HTTP-отправку и не создаёт дублей', async () => {
    vi.useFakeTimers();
    const calls = stubHealthyHttp();
    const sockets: FakeWebSocket[] = [];
    const client = makeClient(sockets);
    client.connect();
    sockets[0]!.open();

    client.send('pause', undefined, 'cmd-ack-1');
    expect(sockets[0]!.sent.some((raw) => raw.includes('cmd-ack-1'))).toBe(true);

    sockets[0]!.message({ type: 'commandAck', actionId: 'cmd-ack-1' });
    await vi.advanceTimersByTimeAsync(5_000);

    const posts = calls.filter(([url, init]) => url.includes('/command') && init?.method === 'POST');
    expect(posts).toHaveLength(0);
    client.close();
  });

  it('при тишине сокета переключается на HTTP быстрее 7 секунд и сразу шлёт команды по HTTP при задержках сокета', async () => {
    vi.useFakeTimers();
    const calls = stubHealthyHttp();
    const sockets: FakeWebSocket[] = [];
    const statuses: string[] = [];
    const client = makeClient(sockets);
    client.onStatus((status) => statuses.push(status));
    client.connect();
    sockets[0]!.open();

    await vi.advanceTimersByTimeAsync(5_500);
    expect(sockets[0]!.readyState).toBe(1);

    // Сокет молчит уже 5.5 с — команда мгновенно уходит по HTTP, минуя «чёрную дыру» WS.
    client.send('pause', undefined, 'cmd-during-silence');
    const immediatePosts = calls.filter(([url, init]) => url.includes('/command') && init?.method === 'POST');
    expect(immediatePosts.length).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(String(immediatePosts[0]![1]?.body)).actionId).toBe('cmd-during-silence');

    await vi.advanceTimersByTimeAsync(2_000);
    expect(sockets[0]!.readyState).toBe(3);
    expect(statuses).toContain('online');
    client.close();
  });

  it('после двух обрывов не прыгает обратно на WS по первому снимку и продолжает слать команды по HTTP', async () => {
    vi.useFakeTimers();
    const calls = stubHealthyHttp();
    const sockets: FakeWebSocket[] = [];
    const client = makeClient(sockets);
    client.connect();

    sockets[0]!.open();
    sockets[0]!.drop(); // обрыв №1
    await vi.advanceTimersByTimeAsync(600); // короткий реконнект (300мс * джиттер)
    expect(sockets.length).toBeGreaterThanOrEqual(2);
    const s2 = sockets[1]!;
    s2.open();
    s2.drop(); // обрыв №2 -> активируется HTTP-primary на 5 минут

    calls.length = 0;
    await vi.advanceTimersByTimeAsync(3_000);
    const probe = sockets.at(-1)!;
    probe.open();
    const pushedState = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    pushedState.phase = 'board';
    pushedState.revision = 42;
    probe.message({ type: 'snapshot', revision: 42, serverNow: Date.now(), state: pushedState });

    // Команда уходит сразу по HTTP, а не в недоверенный WS.
    client.send('openBuzz', { questionId: 'q1' }, 'http-primary-cmd');
    const directPosts = calls.filter(([url, init]) => url.includes('/command') && init?.method === 'POST');
    expect(directPosts.length).toBe(1);
    expect(JSON.parse(String(directPosts[0]![1]?.body)).actionId).toBe('http-primary-cmd');
    client.close();
  });

  it('возвращает доверие WebSocket только после периода стабильности и живых pong', async () => {
    vi.useFakeTimers();
    const calls = stubHealthyHttp();
    const sockets: FakeWebSocket[] = [];
    const client = makeClient(sockets);
    client.connect();

    sockets[0]!.open();
    sockets[0]!.drop();
    await vi.advanceTimersByTimeAsync(600);
    sockets[1]!.open();
    sockets[1]!.drop();

    // После двух быстрых обрывов сработает fallback и плановый пробник через 15 с — ждём именно новый сокет.
    await vi.advanceTimersByTimeAsync(16_000);
    expect(sockets.length).toBeGreaterThanOrEqual(3);
    const probe = sockets.at(-1)!;
    probe.open();
    const state = createGame(demoPack, ['me', 'other'], defaultFeatures, 1);
    state.revision = 50;
    probe.message({ type: 'snapshot', revision: 50, serverNow: Date.now(), state });

    // Имитируем живые pong от сервера на фоне тишины WS-пушей.
    for (let i = 0; i < 6; i += 1) {
      await vi.advanceTimersByTimeAsync(2_000);
      probe.message({ type: 'pong', sentAt: Date.now(), serverNow: Date.now() });
    }

    // Через 12 секунд жизни пробника (но меньше 20 с) он ещё не считается доказанно стабильным.
    calls.length = 0;
    client.send('pause', undefined, 'still-http');
    expect(calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);

    // Ещё 9 секунд с регулярными pong (как реальный сервер, отвечающий каждые 3 с): пробник прожил 21 с — доверие возвращается.
    for (let i = 0; i < 3; i += 1) {
      await vi.advanceTimersByTimeAsync(3_000);
      probe.message({ type: 'pong', sentAt: Date.now(), serverNow: Date.now() });
    }
    calls.length = 0;
    client.send('pause', undefined, 'back-on-ws');
    expect(probe.sent.some((raw) => raw.includes('back-on-ws'))).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    client.close();
  });
});
