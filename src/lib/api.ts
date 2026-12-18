function apiOrigin(): string {
  return (import.meta.env.VITE_API_ORIGIN || '').replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  return `${apiOrigin()}${path}`;
}

export function roomWebSocketUrl(code: string, token: string): string {
  const path = `/api/rooms/${code}/ws?token=${encodeURIComponent(token)}`;
  const url = new URL(apiUrl(path), window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export function appAssetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}

export function inviteUrl(code: string): string {
  return new URL(`${import.meta.env.BASE_URL}room/${code}`, window.location.origin).toString();
}

export function mediaUrl(source: string): string {
  if (source.startsWith('/api/')) return apiUrl(source);
  if (source.startsWith('/')) return appAssetUrl(source);
  return source;
}
