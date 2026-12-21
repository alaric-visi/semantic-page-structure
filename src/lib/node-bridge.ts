/**
 * Adapter between Node's http (IncomingMessage/ServerResponse) and the
 * fetch-style handleApiRequest(Request) => Response. Shared by the Vite dev
 * server middleware (vite.config.ts) and the standalone server (server.mjs).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Every path served by handleApiRequest. netlify/functions/analyze.mts has to
 * list these literally because Netlify reads function config statically;
 * node-bridge.test.ts keeps the two lists in sync.
 */
export const API_ROUTES = [
  '/api/page-structure/analyze',
  '/api/analyze',
  '/api/keywords/volume',
  '/api/volume',
  '/api/crux',
  '/api/jina',
  '/api/jina-search',
  '/api/jina-classify',
  '/api/llm',
] as const;

export const MAX_REQUEST_BYTES = 2 * 1024 * 1024; // 2 MB

export function isApiRoute(rawUrl: string | undefined): boolean {
  const path = (rawUrl ?? '').split('?')[0];
  return (API_ROUTES as readonly string[]).includes(path);
}

class BodyTooLargeError extends Error {}

/** Reads the request body, stopping as soon as it passes MAX_REQUEST_BYTES. */
async function readBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(req.headers['content-length'] ?? 0) > MAX_REQUEST_BYTES) {
    throw new BodyTooLargeError();
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_REQUEST_BYTES) throw new BodyTooLargeError();
    chunks.push(buf);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

export async function bridgeToWebHandler(
  req: IncomingMessage,
  res: ServerResponse,
  handler: (request: Request) => Promise<Response>,
  origin = 'http://localhost'
): Promise<void> {
  try {
    const method = req.method || 'GET';
    const body = ['GET', 'HEAD'].includes(method) ? undefined : await readBody(req);

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }

    const webRes = await handler(
      new Request(`${origin}${req.url ?? '/'}`, { method, headers, body })
    );
    res.statusCode = webRes.status;
    webRes.headers.forEach((val, key) => res.setHeader(key, val));
    res.end(Buffer.from(await webRes.arrayBuffer()));
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      sendJson(res, 413, { error: 'Request body exceeds the 2 MB limit.' });
      return;
    }
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
}
