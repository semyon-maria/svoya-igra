import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl, appAssetUrl, inviteUrl, mediaUrl, roomWebSocketUrl } from '../src/lib/api';

describe('Адреса GitHub Pages и игрового сервера', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('направляет API и WebSocket на отдельный игровой сервер', () => {
    vi.stubEnv('VITE_API_ORIGIN', 'https://game.example.com/');
    expect(apiUrl('/api/rooms')).toBe('https://game.example.com/api/rooms');
    expect(roomWebSocketUrl('ABC234', 'a b')).toBe('wss://game.example.com/api/rooms/ABC234/ws?token=a%20b');
    expect(mediaUrl('/api/rooms/ABC234/media/1')).toBe('https://game.example.com/api/rooms/ABC234/media/1');
  });

  it('учитывает базовый путь статического сайта', () => {
    vi.stubEnv('BASE_URL', '/svoya-igra/');
    expect(appAssetUrl('/assets/christmas/pine-garland.webp')).toBe('/svoya-igra/assets/christmas/pine-garland.webp');
    expect(mediaUrl('/media/demo-visual.svg')).toBe('/svoya-igra/media/demo-visual.svg');
    expect(inviteUrl('ABC234')).toBe('http://localhost:3000/svoya-igra/room/ABC234');
  });
});
