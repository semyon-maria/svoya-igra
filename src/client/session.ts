import type { RoomSession } from './roomClient';

const prefix = 'svoya-igra:session:';

export function saveSession(session: RoomSession): void {
  localStorage.setItem(`${prefix}${session.code}`, JSON.stringify(session));
}

export function getStoredSession(code: string): RoomSession | null {
  try {
    const value = localStorage.getItem(`${prefix}${code.toUpperCase()}`);
    return value ? JSON.parse(value) as RoomSession : null;
  } catch {
    return null;
  }
}

export function clearSession(code: string): void {
  localStorage.removeItem(`${prefix}${code.toUpperCase()}`);
}
