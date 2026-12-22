import type { GameState } from '../../shared/game';
import type { ServerEvent } from '../../shared/protocol';
import { apiUrl, roomWebSocketUrl } from '../lib/api';

export interface RoomSession {
  code: string;
  roomId: string;
  token: string;
  playerId: string;
}

export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';
export type BuzzState = 'idle' | 'pending' | 'locked';
export type SocketFactory = (url: string) => WebSocket;

interface HttpSnapshot {
  revision: number;
  serverNow: number;
  state: GameState;
  error?: string;
}

const CONNECT_TIMEOUT_MS = 8_000;
const SOCKET_SILENCE_TIMEOUT_MS = 12_000;
const HTTP_TIMEOUT_MS = 8_000;
const POLL_INTERVAL_MS = 1_500;

export class RoomClient {
  private socket: WebSocket | null = null;
  private revision = 0;
  private state: GameState | null = null;
  private intentionallyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private monitorTimer: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private pollInFlight = false;
  private readonly activeRequests = new Set<AbortController>();
  private usingFallback = false;
  private connectionStartedAt = 0;
  private lastActivityAt = 0;
  private currentStatus: ConnectionStatus = 'offline';
  private pendingActionId: string | null = null;
  private readonly snapshotListeners = new Set<(state: GameState) => void>();
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly buzzListeners = new Set<(state: BuzzState) => void>();
  private readonly clockListeners = new Set<(offset: number) => void>();
  private clockOffset = 0;
  private readonly session: RoomSession;
  private readonly socketFactory: SocketFactory;

  constructor(session: RoomSession, socketFactory: SocketFactory = (url) => new WebSocket(url)) {
    this.session = session;
    this.socketFactory = socketFactory;
  }

  connect(): void {
    if (this.intentionallyClosed) return;
    if (this.usingFallback) {
      void this.poll();
      return;
    }
    this.emitStatus(this.reconnectAttempts ? 'reconnecting' : 'connecting');
    const url = roomWebSocketUrl(this.session.code, this.session.token);
    const socket = this.socketFactory(url);
    this.socket = socket;
    this.connectionStartedAt = Date.now();
    this.lastActivityAt = Date.now();
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.lastActivityAt = Date.now();
      this.reconnectAttempts = 0;
      this.emitStatus('online');
      this.pingTimer = setInterval(() => this.send('ping', { sentAt: Date.now() }), 5000);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      this.lastActivityAt = Date.now();
      try {
        this.receive(JSON.parse(String(event.data)) as ServerEvent);
      } catch {
        this.emitError('Сервер вернул нечитаемое сообщение');
      }
    };
    socket.onerror = () => {
      if (this.socket !== socket) return;
      this.lastActivityAt = Date.now();
      socket.close();
    };
    socket.onclose = () => this.handleSocketClose(socket);
    this.monitorTimer = setInterval(() => {
      if (this.socket !== socket || this.usingFallback) return;
      const now = Date.now();
      const connectionStalled = socket.readyState === 0 && now - this.connectionStartedAt >= CONNECT_TIMEOUT_MS;
      const connectionSilent = socket.readyState === 1 && now - this.lastActivityAt >= SOCKET_SILENCE_TIMEOUT_MS;
      const closingStalled = (socket.readyState === 2 || socket.readyState === 3) && now - this.lastActivityAt >= 2_000;
      if (connectionStalled || connectionSilent || closingStalled) this.activateFallback();
    }, 1000);
  }

  send(type: string, payload?: Record<string, unknown>, actionId = crypto.randomUUID()): string {
    if (this.usingFallback) {
      void this.sendOverHttp(actionId, type, payload);
      return actionId;
    }
    if (!this.socket || this.socket.readyState !== 1) {
      void this.sendOverHttp(actionId, type, payload);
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
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.clearSocketTimers();
    this.activeRequests.forEach((controller) => controller.abort());
    this.activeRequests.clear();
    this.socket?.close();
    this.socket = null;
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

  onClockOffset(listener: (offset: number) => void): () => void {
    this.clockListeners.add(listener);
    listener(this.clockOffset);
    return () => this.clockListeners.delete(listener);
  }

  serverNow(): number {
    return Date.now() + this.clockOffset;
  }

  private handleSocketClose(socket: WebSocket): void {
    if (this.socket !== socket || this.usingFallback) return;
    this.clearSocketTimers();
    this.socket = null;
    if (this.intentionallyClosed) {
      this.emitStatus('offline');
      return;
    }
    this.reconnectAttempts += 1;
    this.emitStatus('reconnecting');
    if (this.reconnectAttempts >= 2) {
      this.activateFallback();
      return;
    }
    this.reconnectTimer = setTimeout(() => this.connect(), 250);
  }

  private activateFallback(): void {
    if (this.usingFallback || this.intentionallyClosed) return;
    this.usingFallback = true;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.clearSocketTimers();
    this.socket?.close();
    this.socket = null;
    this.emitStatus('reconnecting');
    void this.poll();
  }

  private clearSocketTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.monitorTimer) clearInterval(this.monitorTimer);
    this.pingTimer = null;
    this.monitorTimer = null;
  }

  private async poll(): Promise<void> {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (!this.usingFallback || this.intentionallyClosed || this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      const { response, data } = await this.request(`/api/rooms/${this.session.code}/state`, {
        headers: { 'x-session-token': this.session.token },
      });
      if (this.intentionallyClosed) return;
      if (!response.ok) throw new Error(data.error ?? 'Не удалось обновить комнату');
      this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state });
      this.emitStatus('online');
    } catch {
      if (this.usingFallback && !this.intentionallyClosed) this.emitStatus('reconnecting');
    } finally {
      this.pollInFlight = false;
      if (this.usingFallback && !this.intentionallyClosed) {
        this.pollTimer = setTimeout(() => void this.poll(), POLL_INTERVAL_MS);
      }
    }
  }

  private async sendOverHttp(actionId: string, type: string, payload?: Record<string, unknown>): Promise<void> {
    try {
      const { response, data } = await this.request(`/api/rooms/${this.session.code}/command`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-session-token': this.session.token },
        body: JSON.stringify({
          roomId: this.session.roomId,
          sessionToken: this.session.token,
          actionId,
          expectedRevision: this.revision,
          type,
          ...(payload ? { payload } : {}),
        }),
      });
      if (this.intentionallyClosed) return;
      if (!response.ok) {
        this.emitError(data.error ?? 'Команда не принята сервером', actionId);
        return;
      }
      this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state });
      this.emitStatus('online');
    } catch {
      if (this.intentionallyClosed) return;
      this.emitStatus('reconnecting');
      this.emitError('Результат команды неизвестен. Обновляем состояние игры.', actionId);
      void this.poll();
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<{ response: Response; data: HttpSnapshot }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
    this.activeRequests.add(controller);
    try {
      const response = await fetch(apiUrl(path), { ...init, signal: controller.signal });
      const data = await response.json() as HttpSnapshot;
      return { response, data };
    } finally {
      clearTimeout(timeout);
      this.activeRequests.delete(controller);
    }
  }

  private receive(event: ServerEvent): void {
    if (event.type === 'snapshot') {
      this.clockOffset = (Number.isFinite(event.serverNow) ? event.serverNow : Date.now()) - Date.now();
      this.clockListeners.forEach((listener) => listener(this.clockOffset));
      if (event.revision < this.revision || (this.state && event.revision === this.revision)) return;
      this.revision = event.revision;
      this.state = event.state;
      this.snapshotListeners.forEach((listener) => listener(event.state));
      if (event.state.phase === 'answering' && event.state.buzz?.playerId === this.session.playerId) {
        if (this.pendingActionId) this.emitBuzz('locked');
      } else if (this.pendingActionId) {
        this.pendingActionId = null;
        this.emitBuzz('idle');
      }
    } else if (event.type === 'event') {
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
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    this.statusListeners.forEach((listener) => listener(status));
  }

  private emitBuzz(state: BuzzState): void {
    this.buzzListeners.forEach((listener) => listener(state));
  }
}
