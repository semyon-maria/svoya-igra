import { parseRoomCreate } from '../shared/protocol';

interface RoomStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): RoomStub;
}

interface WorkerContext {
  exports: { GameRoom: RoomNamespace };
  waitUntil(promise: Promise<void>): void;
}

function roomNamespace(ctx: WorkerContext): RoomNamespace {
  return ctx.exports.GameRoom;
}

function roomStub(ctx: WorkerContext, code: string): RoomStub {
  return roomNamespace(ctx).get(roomNamespace(ctx).idFromName(code));
}

function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

async function createRoom(request: Request, ctx: WorkerContext): Promise<Response> {
  const input = parseRoomCreate(await request.json());
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = makeCode();
    const response = await roomStub(ctx, code).fetch('https://room/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, code }),
    });
    if (response.status !== 409) return response;
  }
  return Response.json({ error: 'Не удалось выделить код, повторите попытку' }, { status: 503 });
}

export { GameRoom } from './room';

const allowedOrigins = new Set([
  'https://semyon-maria.github.io',
  'https://svoya-igra.svoya-igra-friends.workers.dev',
  'http://localhost:7100',
  'http://127.0.0.1:7100',
]);

function corsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'content-type, x-media-kind, x-session-token');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function withCors(request: Request, response: Response): Response {
  if (response.status === 101) return response;
  const headers = corsHeaders(request);
  for (const [name, value] of response.headers) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function routeRequest(request: Request, ctx: WorkerContext): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/health') return Response.json({ ok: true });

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'api' || parts[1] !== 'rooms') {
    return Response.json({ error: 'Маршрут не найден' }, { status: 404 });
  }
  if (parts.length === 2 && request.method === 'POST') {
    try {
      return await createRoom(request, ctx);
    } catch {
      return Response.json({ error: 'Проверьте имя, настройки и пакет вопросов' }, { status: 400 });
    }
  }

  const code = parts[2]?.toUpperCase();
  if (!code) return Response.json({ error: 'Не указан код комнаты' }, { status: 400 });
  const action = parts[3];
  const stub = roomStub(ctx, code);

  if (action === 'join' && request.method === 'POST') {
    try {
      return await stub.fetch('https://room/join', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text(),
      });
    } catch {
      return Response.json({ error: 'Проверьте имя или токен сессии' }, { status: 400 });
    }
  }
  if (action === 'ws' && request.method === 'GET') {
    return stub.fetch(new Request(`https://room/ws${url.search}`, request));
  }
  if (action === 'state' && request.method === 'GET') {
    return stub.fetch(new Request(`https://room/state${url.search}`, request));
  }
  if (action === 'command' && request.method === 'POST') {
    return stub.fetch(new Request('https://room/command', request));
  }
  if (action === 'pack' && request.method === 'POST') {
    return stub.fetch(new Request('https://room/pack', request));
  }
  if (action === 'media' && parts.length === 4 && request.method === 'POST') {
    return stub.fetch(new Request('https://room/media', request));
  }
  if (action === 'media' && parts.length === 5 && request.method === 'GET') {
    return stub.fetch(`https://room/media/${encodeURIComponent(parts[4] ?? '')}`);
  }
  return Response.json({ error: 'Маршрут не найден' }, { status: 404 });
}

export default {
  async fetch(request: Request, _env: unknown, ctx: WorkerContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
    return withCors(request, await routeRequest(request, ctx));
  },
};
