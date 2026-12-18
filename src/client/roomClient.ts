import type { GameState } from '../../shared/game';
import type { ServerEvent } from '../../shared/protocol';
import { roomWebSocketUrl } from '../lib/api';

export interface RoomSession {
  code: string;
  roomId: string;
  token: string;
  playerId: string;
}

export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';
export type BuzzState = 'idle' | 'pending' | 'locked';
export type SocketFactory = (url: string) => WebSocket;

export class RoomClient {
  private socket: WebSocket | null = null;
  private revision = 0;
  private state: GameState | null = null;
  private intentionallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pendingActionId: string | null = null;
  private readonly snapshotListeners = new Set<(state: GameState) => void>();
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly buzzListeners = new Set<(state: BuzzState) => void>();
  private readonly session: RoomSession;
  private readonly socketFactory: SocketFactory;

  constructor(session: RoomSession, socketFactory: SocketFactory = (url) => new WebSocket(url)) {
    this.session = session;
    this.socketFactory = socketFactory;
  }

  connect(): void {
    if (this.intentionallyClosed) return;
    this.emitStatus(this.reconnectAttempts ? 'reconnecting' : 'connecting');
    const url = roomWebSocketUrl(this.session.code, this.session.token);
    this.socket = this.socketFactory(url);
    this.socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.emitStatus('online');
      this.pingTimer = setInterval(() => this.send('ping', { sentAt: Date.now() }), 5000);
    };
    this.socket.onmessage = (event) => this.receive(JSON.parse(String(event.data)) as ServerEvent);
    this.socket.onerror = () => this.socket?.close();
    this.socket.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.intentionallyClosed) {
        this.emitStatus('offline');
        return;
      }
      this.reconnectAttempts += 1;
      this.emitStatus('reconnecting');
      const delay = Math.min(4000, 250 * 2 ** (this.reconnectAttempts - 1));
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }

  send(type: string, payload?: Record<string, unknown>): string {
    const actionId = crypto.randomUUID();
    if (!this.socket || this.socket.readyState !== 1) {
      this.emitError('Соединение ещё не готово', actionId);
      return actionId;
    }
    this.socket.send(JSON.stringify({
      roomId: this.session.roomId,
      sessionToken: this.session.token,
      actionId,
      expectedRevision: this.revision,
      type,
      ...(payload ? { payload } : {}),
    }));
    return actionId;
  }

  sendBuzz(): void {
    if (this.pendingActionId) return;
    this.emitBuzz('pending');
    this.pendingActionId = this.send('buzz');
  }

  close(): void {
    this.intentionallyClosed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.socket?.close();
    this.emitStatus('offline');
  }

  onSnapshot(listener: (state: GameState) => void): () => void {
    this.snapshotListeners.add(listener);
    if (this.state) listener(this.state);
    return () => this.snapshotListeners.delete(listener);
  }

  onEvent(listener: (event: ServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onBuzzState(listener: (state: BuzzState) => void): () => void {
    this.buzzListeners.add(listener);
    return () => this.buzzListeners.delete(listener);
  }

  private receive(event: ServerEvent): void {
    if (event.type === 'snapshot') {
      this.revision = event.revision;
      this.state = event.state;
      this.snapshotListeners.forEach((listener) => listener(event.state));
      if (event.state.phase !== 'answering' && this.pendingActionId) {
        this.pendingActionId = null;
        this.emitBuzz('idle');
      }
    } else if (event.type === 'event') {
      this.revision = event.revision;
      if (event.name === 'buzzLocked') this.emitBuzz('locked');
    } else if (event.type === 'error') {
      this.emitError(event.message, event.actionId);
    }
    this.eventListeners.forEach((listener) => listener(event));
  }

  private emitError(message: string, actionId?: string): void {
    if (actionId && actionId === this.pendingActionId) {
      this.pendingActionId = null;
      this.emitBuzz('idle');
    }
    this.eventListeners.forEach((listener) => listener({ type: 'error', actionId, code: 'client', message }));
  }

  private emitStatus(status: ConnectionStatus): void {
    this.statusListeners.forEach((listener) => listener(status));
  }

  private emitBuzz(state: BuzzState): void {
    this.buzzListeners.forEach((listener) => listener(state));
  }
}
