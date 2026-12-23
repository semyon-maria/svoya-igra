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
  code?: string;
}

const CONNECT_TIMEOUT_MS = 7_000;
// Провайдерские фильтры (ТСПУ) часто молча перестают пропускать кадры длинного WS через ~25–30 с.
// Два пропущенных пинга подряд (каждые 3 с) — сигнал, что пуши больше не доходят.
const SOCKET_SILENCE_TIMEOUT_MS = 6_500;
const HTTP_TIMEOUT_MS = 6_000;
const POLL_INTERVAL_MS = 1_200;
// Через столько ждём подтверждение WS-команды перед параллельной/резервной отправкой по HTTP.
const COMMAND_ACK_MS = 500;
const WS_PROBE_INTERVAL_MS = 15_000;
const PING_INTERVAL_MS = 3_000;
const WS_SUSPECT_DURATION_MS = 5 * 60_000;
const WS_RECOVERY_STABLE_MS = 20_000;
const WS_SYNC_INTERVAL_MS = 5_000;
const WS_STALE_POLLS_BEFORE_FALLBACK = 2;

export class RoomClient {
  private socket: WebSocket | null = null;
  private revision = 0;
  private state: GameState | null = null;
  private intentionallyClosed = false;
  private sessionInvalid = false;
  private notFoundCount = 0;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wsProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private monitorTimer: ReturnType<typeof setInterval> | null = null;
  private wsSyncTimer: ReturnType<typeof setInterval> | null = null;
  private wsSyncInFlight = false;
  private wsFailures = 0;
  private wsSuspectUntil = 0;
  private wsPongCount = 0;
  private staleWsPolls = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingBuzzTimer: ReturnType<typeof setTimeout> | null = null;
  private pollInFlight = false;
  private readonly activeRequests = new Set<AbortController>();
  private readonly pendingCommands = new Map<string, { timer: ReturnType<typeof setTimeout>; type: string; payload?: Record<string, unknown> }>();
  private usingFallback = false;
  private listenersAttached = false;
  private connectionStartedAt = 0;
  private openedAt = 0;
  private lastActivityAt = 0;
  private currentStatus: ConnectionStatus = 'offline';
  private pendingActionId: string | null = null;
  private lastBuzzState: BuzzState = 'idle';
  private bestRtt = Infinity;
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
    if (this.intentionallyClosed || this.sessionInvalid) return;
    this.attachNetworkListeners();
    if (this.usingFallback) {
      if (!this.pollTimer && !this.pollInFlight) void this.poll();
      this.scheduleWsProbe(2_000);
      return;
    }
    if (this.socket && (this.socket.readyState === 0 || this.socket.readyState === 1)) return;
    this.openSocket();
  }

  send(type: string, payload?: Record<string, unknown>, actionId = crypto.randomUUID()): string {
    if (this.intentionallyClosed || this.sessionInvalid) return actionId;
    if (type === 'ping') {
      this.sendPing();
      return actionId;
    }
    const socketAlreadyQuiet = Boolean(this.openedAt && Date.now() - this.lastActivityAt >= 5_000);
    if (this.usingFallback || !this.socket || this.socket.readyState !== 1 || socketAlreadyQuiet) {
      void this.sendOverHttp(actionId, type, payload);
      return actionId;
    }
    try {
      this.socket.send(JSON.stringify({
        roomId: this.session.roomId,
        sessionToken: this.session.token,
        actionId,
        expectedRevision: this.revision,
        type,
        ...(payload ? { payload } : {}),
      }));
    } catch {
      void this.sendOverHttp(actionId, type, payload);
      return actionId;
    }
    this.clearPendingCommand(actionId);
    const timer = setTimeout(() => {
      this.pendingCommands.delete(actionId);
      void this.sendOverHttp(actionId, type, payload, { silent: true });
    }, COMMAND_ACK_MS);
    this.pendingCommands.set(actionId, { timer, type, ...(payload ? { payload } : {}) });
    return actionId;
  }

  sendBuzz(): void {
    if (this.pendingActionId || this.intentionallyClosed || this.sessionInvalid) return;
    this.emitBuzz('pending');
    this.pendingActionId = this.send('buzz');
    this.pendingBuzzTimer = setTimeout(() => {
      if (!this.pendingActionId) return;
      this.pendingActionId = null;
      this.pendingBuzzTimer = null;
      this.emitBuzz('idle');
      if (!this.usingFallback) void this.fetchStateOnce();
    }, 6_000);
  }

  close(): void {
    this.intentionallyClosed = true;
    this.stopTimers();
    this.clearPendingBuzz();
    this.clearAllPendingCommands();
    this.activeRequests.forEach((controller) => controller.abort());
    this.activeRequests.clear();
    if (this.socket) {
      this.socket.onclose = null;
      try { this.socket.close(); } catch { /* Уже закрыт. */ }
      this.socket = null;
    }
    this.detachNetworkListeners();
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

  private readonly handleOnline = () => {
    if (this.intentionallyClosed || this.sessionInvalid) return;
    this.reconnectAttempts = 0;
    if (this.usingFallback) {
      if (!this.pollTimer && !this.pollInFlight) void this.poll();
      if (!this.socket || this.socket.readyState !== 1) {
        this.scheduleWsProbe(200);
      }
    } else if (!this.socket || this.socket.readyState !== 1) {
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      this.openSocket();
    } else {
      this.sendPing();
    }
  };

  private readonly handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') this.handleOnline();
  };

  private attachNetworkListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    window.addEventListener('online', this.handleOnline);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.handleVisibility);
    this.listenersAttached = true;
  }

  private detachNetworkListeners(): void {
    if (!this.listenersAttached || typeof window === 'undefined') return;
    window.removeEventListener('online', this.handleOnline);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.handleVisibility);
    this.listenersAttached = false;
  }

  private openSocket(): void {
    if (this.intentionallyClosed || this.sessionInvalid) return;
    if (this.socket) {
      const previous = this.socket;
      previous.onclose = null;
      try { previous.close(); } catch { /* Уже закрыт. */ }
      this.socket = null;
    }
    this.clearSocketTimers();
    this.emitStatus(this.reconnectAttempts > 0 ? 'reconnecting' : this.usingFallback ? 'reconnecting' : 'connecting');
    const url = roomWebSocketUrl(this.session.code, this.session.token);
    const socket = this.socketFactory(url);
    this.socket = socket;
    this.connectionStartedAt = Date.now();
    this.lastActivityAt = Date.now();
    this.wsPongCount = 0;
    this.staleWsPolls = 0;
    let receivedSnapshot = false;

    socket.onopen = () => {
      if (this.socket !== socket || this.intentionallyClosed) return;
      this.lastActivityAt = Date.now();
      this.openedAt = Date.now();
      if (!this.usingFallback) this.emitStatus('online');
      this.pingTimer = setInterval(() => this.sendPing(), PING_INTERVAL_MS);
      this.startWsSync();
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || this.intentionallyClosed) return;
      this.lastActivityAt = Date.now();
      try {
        const parsed = JSON.parse(String(event.data)) as ServerEvent;
        if (parsed.type === 'snapshot') receivedSnapshot = true;
        this.receive(parsed, true);
        if (receivedSnapshot) this.reconnectAttempts = 0;
      } catch {
        // Повреждённое сообщение игнорируем, монитор тишины отследит мёртвый канал.
      }
    };
    socket.onerror = () => {
      if (this.socket !== socket) return;
      try { socket.close(); } catch { /* Игнорируем. */ }
    };
    socket.onclose = () => this.handleSocketClose(socket);
    this.monitorTimer = setInterval(() => {
      if (this.socket !== socket || this.intentionallyClosed || this.sessionInvalid) return;
      const now = Date.now();
      if (socket.readyState === 1 && this.openedAt && now - this.openedAt > 10_000) this.reconnectAttempts = 0;
      const connectionStalled = socket.readyState === 0 && now - this.connectionStartedAt >= CONNECT_TIMEOUT_MS;
      const connectionSilent = socket.readyState === 1 && now - this.lastActivityAt >= SOCKET_SILENCE_TIMEOUT_MS;
      const closingStalled = (socket.readyState === 2 || socket.readyState === 3) && now - this.lastActivityAt >= 2_000;
      if (!connectionStalled && !connectionSilent && !closingStalled) return;

      if (this.usingFallback) {
        socket.onclose = null;
        try { socket.close(); } catch { /* Уже закрыт. */ }
        if (this.socket === socket) this.socket = null;
        this.clearSocketTimers();
        this.scheduleWsProbe(WS_PROBE_INTERVAL_MS);
        return;
      }
      if (connectionSilent || connectionStalled) this.noteWsFailure();
      this.activateFallback();
    }, 1_000);
  }

  private sendPing(): void {
    if (!this.socket || this.socket.readyState !== 1 || this.intentionallyClosed || this.sessionInvalid) return;
    try {
      this.socket.send(JSON.stringify({
        roomId: this.session.roomId,
        sessionToken: this.session.token,
        actionId: crypto.randomUUID(),
        expectedRevision: this.revision,
        type: 'ping',
        payload: { sentAt: Date.now() },
      }));
    } catch { /* Следующий монитор обнаружит сбой. */ }
  }

  private handleSocketClose(socket: WebSocket): void {
    if (this.socket !== socket || this.intentionallyClosed) return;
    this.clearSocketTimers();
    this.socket = null;
    if (this.sessionInvalid) {
      this.emitStatus('offline');
      return;
    }
    if (this.usingFallback) {
      // Фоновый пробник WebSocket неудачен — HTTPS polling продолжает работать.
      this.scheduleWsProbe(WS_PROBE_INTERVAL_MS);
      return;
    }
    if (this.openedAt && Date.now() - this.openedAt > 10_000) this.reconnectAttempts = 0;
    this.reconnectAttempts += 1;
    this.noteWsFailure();
    this.flushPendingOverHttp();
    this.emitStatus('reconnecting');
    if (this.reconnectAttempts >= 2) {
      this.activateFallback();
      return;
    }
    const delay = Math.min(8_000, 300 * 2 ** Math.min(this.reconnectAttempts - 1, 4)) * (0.7 + Math.random() * 0.6);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.intentionallyClosed && !this.usingFallback && !this.sessionInvalid) this.openSocket();
    }, delay);
  }

  private scheduleWsProbe(delay = WS_PROBE_INTERVAL_MS): void {
    if (this.intentionallyClosed || this.sessionInvalid) return;
    if (this.wsProbeTimer) clearTimeout(this.wsProbeTimer);
    this.wsProbeTimer = setTimeout(() => {
      this.wsProbeTimer = null;
      if (this.intentionallyClosed || this.sessionInvalid || !this.usingFallback) return;
      if (this.socket && (this.socket.readyState === 0 || this.socket.readyState === 1)) return;
      this.openSocket();
    }, delay);
  }

  private activateFallback(): void {
    if (this.usingFallback || this.intentionallyClosed || this.sessionInvalid) return;
    this.usingFallback = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearSocketTimers();
    if (this.socket) {
      this.socket.onclose = null;
      try { this.socket.close(); } catch { /* Уже закрыт. */ }
      this.socket = null;
    }
    this.emitStatus('reconnecting');
    void this.poll();
    this.scheduleWsProbe(WS_PROBE_INTERVAL_MS);
  }

  private clearSocketTimers(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.monitorTimer) clearInterval(this.monitorTimer);
    if (this.wsSyncTimer) clearInterval(this.wsSyncTimer);
    this.pingTimer = null;
    this.monitorTimer = null;
    this.wsSyncTimer = null;
  }

  private noteWsFailure(): void {
    this.wsFailures += 1;
    if (this.wsFailures >= 2) this.wsSuspectUntil = Date.now() + WS_SUSPECT_DURATION_MS;
  }

  private maybeRecoverWs(): void {
    if (!this.usingFallback || !this.socket || this.socket.readyState !== 1 || this.intentionallyClosed) return;
    const now = Date.now();
    const stableEnough = Boolean(this.openedAt && now - this.openedAt >= WS_RECOVERY_STABLE_MS && this.wsPongCount >= 2);
    if (this.wsSuspectUntil > now && !stableEnough) return;
    this.usingFallback = false;
    this.wsSuspectUntil = 0;
    this.wsFailures = 0;
    this.staleWsPolls = 0;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
    if (this.wsProbeTimer) clearTimeout(this.wsProbeTimer);
    this.wsProbeTimer = null;
    this.reconnectAttempts = 0;
    this.emitStatus('online');
    this.startWsSync();
  }

  private startWsSync(): void {
    if (this.wsSyncTimer) clearInterval(this.wsSyncTimer);
    this.wsSyncTimer = setInterval(() => { void this.verifyWsWithHttp(); }, WS_SYNC_INTERVAL_MS);
  }

  // Страховка на случай, если ТСПУ режет только исходящие от сервера пуши: сверяем ревизию по короткому HTTP.
  private async verifyWsWithHttp(): Promise<void> {
    if (this.usingFallback || this.wsSyncInFlight || this.intentionallyClosed || this.sessionInvalid) return;
    if (!this.socket || this.socket.readyState !== 1) return;
    this.wsSyncInFlight = true;
    try {
      const { response, data } = await this.request(`/api/rooms/${this.session.code}/state`, {
        headers: { 'x-session-token': this.session.token },
      });
      if (this.usingFallback || this.intentionallyClosed || this.sessionInvalid) return;
      if (!response.ok || typeof data.revision !== 'number' || !data.state) return;
      if (data.revision > this.revision) {
        this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state }, false);
        this.staleWsPolls += 1;
        if (this.staleWsPolls >= WS_STALE_POLLS_BEFORE_FALLBACK) {
          this.noteWsFailure();
          this.activateFallback();
        }
      } else {
        this.staleWsPolls = 0;
      }
    } catch {
      // Временная ошибка фоновой сверки сама по себе канал не переключает.
    } finally {
      this.wsSyncInFlight = false;
    }
  }

  private stopTimers(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.wsProbeTimer) clearTimeout(this.wsProbeTimer);
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.pendingBuzzTimer) clearTimeout(this.pendingBuzzTimer);
    this.reconnectTimer = null;
    this.wsProbeTimer = null;
    this.pollTimer = null;
    this.pendingBuzzTimer = null;
    this.clearSocketTimers();
  }

  private async poll(): Promise<void> {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (!this.usingFallback || this.intentionallyClosed || this.sessionInvalid || this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      const { response, data } = await this.request(`/api/rooms/${this.session.code}/state`, {
        headers: { 'x-session-token': this.session.token },
      });
      if (this.intentionallyClosed || this.sessionInvalid) return;
      if (response.status === 401 || response.status === 403) {
        this.handleSessionInvalid(data.error ?? 'Сессия истекла. Войдите в комнату заново.');
        return;
      }
      if (response.status === 404) {
        this.notFoundCount += 1;
        if (this.notFoundCount >= 3) {
          this.handleSessionInvalid('Комната больше не существует или была закрыта.');
          return;
        }
      } else {
        this.notFoundCount = 0;
      }
      if (!response.ok || typeof data.revision !== 'number' || !data.state) {
        throw new Error(data.error ?? 'Не удалось обновить комнату');
      }
      this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state }, false);
      this.emitStatus('online');
    } catch {
      if (this.usingFallback && !this.intentionallyClosed && !this.sessionInvalid) this.emitStatus('reconnecting');
    } finally {
      this.pollInFlight = false;
      if (this.usingFallback && !this.intentionallyClosed && !this.sessionInvalid) {
        this.pollTimer = setTimeout(() => void this.poll(), POLL_INTERVAL_MS);
      }
    }
  }

  private async fetchStateOnce(): Promise<void> {
    if (this.intentionallyClosed || this.sessionInvalid) return;
    try {
      const { response, data } = await this.request(`/api/rooms/${this.session.code}/state`, {
        headers: { 'x-session-token': this.session.token },
      });
      if (this.intentionallyClosed || this.sessionInvalid || !response.ok) return;
      if (typeof data.revision === 'number' && data.state) {
        this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state }, false);
      }
    } catch { /* Следующий цикл опроса повторит. */ }
  }

  private flushPendingOverHttp(): void {
    const entries = [...this.pendingCommands.entries()];
    this.clearAllPendingCommands();
    for (const [actionId, entry] of entries) {
      void this.sendOverHttp(actionId, entry.type, entry.payload, { silent: true });
    }
  }

  private clearPendingCommand(actionId: string): void {
    const entry = this.pendingCommands.get(actionId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pendingCommands.delete(actionId);
  }

  private clearAllPendingCommands(): void {
    for (const entry of this.pendingCommands.values()) clearTimeout(entry.timer);
    this.pendingCommands.clear();
  }

  private clearPendingBuzz(): void {
    if (this.pendingBuzzTimer) clearTimeout(this.pendingBuzzTimer);
    this.pendingBuzzTimer = null;
    this.pendingActionId = null;
  }

  private async sendOverHttp(actionId: string, type: string, payload?: Record<string, unknown>, opts?: { silent?: boolean }): Promise<void> {
    this.clearPendingCommand(actionId);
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
      if (this.intentionallyClosed || this.sessionInvalid) return;
      if (!response.ok) {
        if (response.status === 401 || data.code === 'unauthorized') {
          this.handleSessionInvalid(data.error ?? 'Сессия истекла. Войдите в комнату заново.');
          return;
        }
        if (data.code !== 'cooldown') this.emitError(data.error ?? 'Команда не принята сервером', actionId);
        return;
      }
      if (typeof data.revision === 'number' && data.state) {
        this.receive({ type: 'snapshot', revision: data.revision, serverNow: data.serverNow, state: data.state }, false);
      }
      this.emitStatus('online');
    } catch {
      if (this.intentionallyClosed || this.sessionInvalid) return;
      if (this.usingFallback) {
        this.emitStatus('reconnecting');
        void this.poll();
      } else {
        if (!opts?.silent) this.emitError('Команда не отправлена — проверьте связь и повторите', actionId);
        void this.fetchStateOnce();
      }
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<{ response: Response; data: HttpSnapshot }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
    this.activeRequests.add(controller);
    try {
      const response = await fetch(apiUrl(path), { ...init, signal: controller.signal });
      let data: HttpSnapshot = { revision: 0, serverNow: Date.now(), state: null as unknown as GameState };
      try {
        data = await response.json() as HttpSnapshot;
      } catch {
        data.error = 'Сервер вернул нечитаемый ответ';
      }
      return { response, data: data && typeof data === 'object' ? data : { revision: 0, serverNow: Date.now(), state: null as unknown as GameState } };
    } finally {
      clearTimeout(timeout);
      this.activeRequests.delete(controller);
    }
  }

  private receive(event: ServerEvent, fromWs: boolean): void {
    if (event.type === 'snapshot') {
      if (fromWs && this.usingFallback) this.maybeRecoverWs();

      // Сверяем сигнал до проверки ревизии, чтобы таймаут/дедуп не оставлял кнопку в вечном pending или чужом locked.
      const mineAnswering = event.state.phase === 'answering' && event.state.buzz?.playerId === this.session.playerId;
      if (mineAnswering) {
        this.clearPendingBuzz();
        this.emitBuzz('locked');
      } else if (this.pendingActionId) {
        const windowClosed = event.state.phase !== 'buzzOpen' && event.state.phase !== 'reading';
        const someoneElseAnswering = Boolean(event.state.buzz && event.state.buzz.playerId !== this.session.playerId);
        if (windowClosed || someoneElseAnswering) {
          this.clearPendingBuzz();
          this.emitBuzz('idle');
        }
      } else {
        this.emitBuzz('idle');
      }

      if (event.revision < this.revision || (this.state && event.revision === this.revision)) return;
      this.clockOffset = (Number.isFinite(event.serverNow) ? event.serverNow : Date.now()) - Date.now();
      this.clockListeners.forEach((listener) => listener(this.clockOffset));
      this.revision = event.revision;
      this.state = event.state;
      this.snapshotListeners.forEach((listener) => listener(event.state));
      return;
    }

    if (event.type === 'commandAck') {
      this.clearPendingCommand(event.actionId);
      return;
    }

    if (event.type === 'pong') {
      if (fromWs) {
        this.wsPongCount += 1;
        if (this.usingFallback) this.maybeRecoverWs();
      }
      if (typeof event.serverNow === 'number' && event.serverNow > 0) {
        const now = Date.now();
        const rtt = Math.max(0, now - event.sentAt);
        if (rtt < 2_000) {
          this.bestRtt = Math.min(this.bestRtt * 1.02, rtt);
          if (rtt <= this.bestRtt * 1.6 + 80) {
            const sample = event.serverNow + rtt / 2 - now;
            const nextOffset = Math.round(this.clockOffset * 0.65 + sample * 0.35);
            if (Math.abs(nextOffset - this.clockOffset) >= 25) {
              this.clockOffset = nextOffset;
              this.clockListeners.forEach((listener) => listener(this.clockOffset));
            }
          }
        }
      }
      return;
    }

    if (event.type === 'event') {
      if (event.name === 'buzzLocked') {
        const lockedId = typeof event.payload?.playerId === 'string' ? event.payload.playerId : undefined;
        if (!lockedId || lockedId === this.session.playerId) {
          this.clearPendingBuzz();
          this.emitBuzz('locked');
        }
      }
      this.eventListeners.forEach((listener) => listener(event));
      return;
    }

    if (event.type === 'error') {
      if (event.actionId) this.clearPendingCommand(event.actionId);
      if (event.code === 'unauthorized') {
        this.handleSessionInvalid(event.message);
        return;
      }
      if (event.actionId && event.actionId === this.pendingActionId) {
        this.clearPendingBuzz();
        this.emitBuzz('idle');
      }
      this.eventListeners.forEach((listener) => listener(event));
    }
  }

  private handleSessionInvalid(message: string): void {
    if (this.sessionInvalid || this.intentionallyClosed) return;
    this.sessionInvalid = true;
    this.stopTimers();
    this.clearAllPendingCommands();
    this.activeRequests.forEach((controller) => controller.abort());
    this.activeRequests.clear();
    if (this.socket) {
      this.socket.onclose = null;
      try { this.socket.close(); } catch { /* Уже закрыт. */ }
      this.socket = null;
    }
    this.usingFallback = false;
    this.clearPendingBuzz();
    this.emitBuzz('idle');
    this.emitStatus('offline');
    this.eventListeners.forEach((listener) => listener({ type: 'error', code: 'unauthorized', message }));
  }

  private emitError(message: string, actionId?: string): void {
    if (actionId && actionId === this.pendingActionId) {
      this.clearPendingBuzz();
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
    if (this.lastBuzzState === state) return;
    this.lastBuzzState = state;
    this.buzzListeners.forEach((listener) => listener(state));
  }
}
