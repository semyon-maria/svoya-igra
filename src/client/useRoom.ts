import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../../shared/game';
import type { ServerEvent } from '../../shared/protocol';
import { RoomClient, type BuzzState, type ConnectionStatus, type RoomSession } from './roomClient';

export function useRoom(session: RoomSession | null) {
  const [state, setState] = useState<GameState | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('offline');
  const [buzzState, setBuzzState] = useState<BuzzState>('idle');
  const [lastEvent, setLastEvent] = useState<ServerEvent | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const clientRef = useRef<RoomClient | null>(null);

  useEffect(() => {
    if (!session) return;
    const client = new RoomClient(session);
    clientRef.current = client;
    const disposers = [
      client.onSnapshot(setState),
      client.onStatus(setStatus),
      client.onBuzzState(setBuzzState),
      client.onEvent(setLastEvent),
      client.onClockOffset(setClockOffset),
    ];
    client.connect();
    return () => {
      disposers.forEach((dispose) => dispose());
      client.close();
      clientRef.current = null;
    };
  }, [session]);

  const send = useCallback((type: string, payload?: Record<string, unknown>) => {
    return clientRef.current?.send(type, payload) ?? null;
  }, []);
  const sendBuzz = useCallback(() => clientRef.current?.sendBuzz(), []);

  return { state, status, buzzState, lastEvent, clockOffset, send, sendBuzz };
}
