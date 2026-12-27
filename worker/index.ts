import { z } from 'zod';
import { describePackError } from '../shared/pack';
import { parseRoomCreate } from '../shared/protocol';
import type { GamePack } from '../shared/types';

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

function isZodError(reason: unknown): reason is z.ZodError {
  return reason instanceof z.ZodError || Boolean(reason && typeof reason === 'object' && (reason as { name?: string }).name === 'ZodError' && Array.isArray((reason as { issues?: unknown }).issues));
}

async function createRoom(request: Request, ctx: WorkerContext): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: 'Некорректный JSON запроса' }, { status: 400 });
  }
  let input: ReturnType<typeof parseRoomCreate>;
  try {
    input = parseRoomCreate(rawBody);
  } catch (reason) {
    if (isZodError(reason)) {
      const rawPack = (rawBody as { pack?: unknown } | null)?.pack as GamePack;
      const packKeys = new Set(['pack', 'rounds', 'themes', 'questions', 'title', 'description', 'metadata']);
      const touchesPack = Boolean(rawPack) && reason.issues.some((issue) => packKeys.has(String(issue.path[0])));
      const packIssue = touchesPack && rawPack ? describePackError(rawPack, reason).message : null;
      return Response.json({ error: packIssue ?? 'Проверьте имя, настройки и пакет вопросов' }, { status: 400 });
    }
    if (reason instanceof Error) return Response.json({ error: reason.message }, { status: 400 });
    return Response.json({ error: 'Проверьте имя, настройки и пакет вопросов' }, { status: 400 });
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = makeCode();
    const response = await roomStub(ctx, code).fetch('https://room/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, code }),
    });
    if (response.status !== 409) return safeRoomResponse(response);
  }
  return Response.json({ error: 'Не удалось выделить код, повторите попытку' }, { status: 503 });
}

export { GameRoom } from './room';

const allowedOrigins = new Set([
  'https://semyon-maria.github.io',
  'https://svoya-igra.svoya-igra-friends.workers.dev',
]);

const localOriginPattern = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/;

function corsHeaders(request: Request): Headers {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  headers.set('Vary', 'Origin');
  if (origin && (allowedOrigins.has(origin) || localOriginPattern.test(origin))) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'content-type, x-media-kind, x-session-token');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function withCors(request: Request, response: Response): Response {
  if (response.status === 101) return response;
  const headers = corsHeaders(request);
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() === 'vary') continue;
    headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function safeRoomResponse(response: Response): Promise<Response> {
  if (response.status === 101) return response;
  const contentType = response.headers.get('content-type') ?? '';
  if (response.status >= 500 && !contentType.includes('application/json')) {
    try { await response.text(); } catch { /* Игнорируем тело битой ошибки. */ }
    return Response.json({ error: 'Игровой сервер временно недоступен, попробуйте ещё раз' }, { status: 502 });
  }
  return response;
}

async function proxyToRoom(_request: Request, stub: RoomStub, target: string | Request): Promise<Response> {
  try {
    return await safeRoomResponse(await stub.fetch(target));
  } catch (reason) {
    console.error('Room stub fetch failed', reason);
    return Response.json({ error: 'Игровой сервер временно недоступен, попробуйте ещё раз' }, { status: 502 });
  }
}

async function routeRequest(request: Request, ctx: WorkerContext): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/health') return Response.json({ ok: true });

  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'api' || parts[1] !== 'rooms') {
    return Response.json({ error: 'Маршрут не найден' }, { status: 404 });
  }
  if (parts.length === 2 && request.method === 'POST') {
    return createRoom(request, ctx);
  }

  const code = parts[2]?.toUpperCase();
  if (!code) return Response.json({ error: 'Не указан код комнаты' }, { status: 400 });
  const action = parts[3];
  const stub = roomStub(ctx, code);

  if (action === 'join' && request.method === 'POST') {
    const body = await request.text();
    return proxyToRoom(request, stub, new Request('https://room/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body }));
  }
  if (action === 'ws' && request.method === 'GET') {
    return proxyToRoom(request, stub, new Request(`https://room/ws${url.search}`, request));
  }
  if (action === 'state' && request.method === 'GET') {
    return proxyToRoom(request, stub, new Request(`https://room/state${url.search}`, request));
  }
  if (action === 'command' && request.method === 'POST') {
    return proxyToRoom(request, stub, new Request('https://room/command', request));
  }
  if (action === 'pack' && request.method === 'POST') {
    return proxyToRoom(request, stub, new Request('https://room/pack', request));
  }
  if (action === 'media' && parts.length === 4 && request.method === 'POST') {
    return proxyToRoom(request, stub, new Request('https://room/media', request));
  }
  if (action === 'media' && parts.length === 5 && request.method === 'GET') {
    return proxyToRoom(request, stub, `https://room/media/${encodeURIComponent(parts[4] ?? '')}`);
  }
  return Response.json({ error: 'Маршрут не найден' }, { status: 404 });
}

export default {
  async fetch(request: Request, _env: unknown, ctx: WorkerContext): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
    let response: Response;
    try {
      response = await routeRequest(request, ctx);
    } catch (reason) {
      console.error('Worker route error', reason);
      response = Response.json({ error: 'Внутренняя ошибка сервера, попробуйте ещё раз' }, { status: 500 });
    }
    return withCors(request, response);
  },
};
