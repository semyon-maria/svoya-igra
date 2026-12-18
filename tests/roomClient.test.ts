// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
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
});
