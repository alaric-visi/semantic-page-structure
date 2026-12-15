import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config as netlifyConfig } from '../../../netlify/functions/analyze.mts';
import {
  API_ROUTES,
  MAX_REQUEST_BYTES,
  bridgeToWebHandler,
  isApiRoute,
} from '../node-bridge';

describe('API_ROUTES', () => {
  it('matches the routes declared in the Netlify function config', () => {
    expect([...(netlifyConfig.path as string[])].sort()).toEqual([...API_ROUTES].sort());
  });

  it('recognises API routes with and without a query string', () => {
    expect(isApiRoute('/api/crux')).toBe(true);
    expect(isApiRoute('/api/analyze?x=1')).toBe(true);
    expect(isApiRoute('/api/other')).toBe(false);
    expect(isApiRoute(undefined)).toBe(false);
  });
});

describe('bridgeToWebHandler', () => {
  let server: http.Server;
  let base = '';
  let seen: { method: string; url: string; body: string; header: string | null } | null = null;

  beforeAll(async () => {
    server = http.createServer((req, res) =>
      bridgeToWebHandler(req, res, async (request) => {
        seen = {
          method: request.method,
          url: request.url,
          body: await request.text(),
          header: request.headers.get('x-test'),
        };
        if (request.url.endsWith('/boom')) throw new Error('kaboom');
        return new Response(JSON.stringify({ ok: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json', 'X-Reply': 'yes' },
        });
      })
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('forwards method, path, headers and body, and relays the response', async () => {
    const res = await fetch(`${base}/api/analyze?q=1`, {
      method: 'POST',
      headers: { 'X-Test': 'abc' },
      body: '{"url":"x"}',
    });
    expect(res.status).toBe(201);
    expect(res.headers.get('x-reply')).toBe('yes');
    expect(await res.json()).toEqual({ ok: true });
    expect(seen).toEqual({
      method: 'POST',
      url: 'http://localhost/api/analyze?q=1',
      body: '{"url":"x"}',
      header: 'abc',
    });
  });

  it('rejects bodies over the size limit with 413', async () => {
    const res = await fetch(`${base}/api/analyze`, {
      method: 'POST',
      body: 'x'.repeat(MAX_REQUEST_BYTES + 1),
    });
    expect(res.status).toBe(413);
  });

  it('turns handler exceptions into a JSON 500', async () => {
    const res = await fetch(`${base}/boom`, { method: 'GET' });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'kaboom' });
  });
});
