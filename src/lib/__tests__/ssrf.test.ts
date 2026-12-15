import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleApiRequest } from '../api-handler';
import {
  BlockedAddressError,
  FetchError,
  createPinnedLookup,
  pinnedRequest,
} from '../safe-fetch';

/** Local "internal service" that records every request it receives. */
let internal: http.Server;
let internalPort = 0;
const internalHits: string[] = [];

beforeAll(async () => {
  internal = http.createServer((req, res) => {
    internalHits.push(req.url ?? '');
    if (req.url === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('x'.repeat(4096));
      return;
    }
    if (req.url === '/slow') return; // never responds
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'INTERNAL-SECRET' }));
  });
  await new Promise<void>((r) => internal.listen(0, '127.0.0.1', r));
  internalPort = (internal.address() as AddressInfo).port;
});

afterAll(() => {
  internal.closeAllConnections();
  internal.close();
});

function lookupOnce(
  lookupFn: ReturnType<typeof createPinnedLookup>,
  options: Record<string, unknown> = {}
): Promise<{ err: Error | null; address: unknown; family?: number }> {
  return new Promise((resolve) =>
    lookupFn('example.com', options as any, (err, address, family) =>
      resolve({ err, address, family })
    )
  );
}

/** Lookup that always answers 127.0.0.1, standing in for a rebinding DNS server. */
const loopbackLookup = ((_h: string, opts: any, cb: any) =>
  opts?.all
    ? cb(null, [{ address: '127.0.0.1', family: 4 }])
    : cb(null, '127.0.0.1', 4)) as ReturnType<typeof createPinnedLookup>;

describe('createPinnedLookup (DNS rebinding guard)', () => {
  it('refuses to connect when the name resolves to a private address', async () => {
    const lookupFn = createPinnedLookup(async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    const { err } = await lookupOnce(lookupFn);
    expect(err).toBeInstanceOf(BlockedAddressError);
  });

  it('returns public addresses in both single and all modes', async () => {
    const lookupFn = createPinnedLookup(async () => [
      { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
      { address: '93.184.216.34', family: 4 },
    ]);
    const single = await lookupOnce(lookupFn, { family: 4 });
    expect(single).toMatchObject({ err: null, address: '93.184.216.34', family: 4 });
    const all = await lookupOnce(lookupFn, { all: true });
    expect(all.err).toBeNull();
    expect(all.address).toHaveLength(2);
  });

  it('blocks a request whose hostname re-resolves to loopback at connect time', async () => {
    const lookupFn = createPinnedLookup(async () => [{ address: '127.0.0.1', family: 4 }]);
    const err = await pinnedRequest(new URL(`http://rebind.example.com:${internalPort}/`), {
      lookupFn,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(403);
    expect(internalHits).not.toContain('/');
  });
});

describe('pinnedRequest limits', () => {
  it('enforces the response size cap', async () => {
    const err = await pinnedRequest(new URL(`http://svc.test:${internalPort}/big`), {
      lookupFn: loopbackLookup,
      maxBytes: 1024,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(413);
  });

  it('enforces the timeout', async () => {
    const err = await pinnedRequest(new URL(`http://svc.test:${internalPort}/slow`), {
      lookupFn: loopbackLookup,
      timeoutMs: 200,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(FetchError);
    expect((err as FetchError).statusCode).toBe(504);
  });
});

async function postVolume(body: Record<string, unknown>) {
  const res = await handleApiRequest(
    new Request('http://localhost/api/keywords/volume', {
      method: 'POST',
      body: JSON.stringify(body),
    })
  );
  return { status: res.status, json: (await res.json()) as { error?: string } };
}

describe('custom endpoint SSRF protection', () => {
  const targets = () => [
    `http://127.0.0.1:${internalPort}/admin`,
    'http://127.0.0.1/admin',
    'http://localhost/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/admin',
  ];

  it('rejects internal Bing custom endpoints without contacting them', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    for (const customEndpoint of targets()) {
      for (const action of ['test', undefined]) {
        const { status, json } = await postVolume({
          action,
          apiKey: 'k',
          serviceType: 'custom',
          customEndpoint,
          keywords: ['seo'],
        });
        expect(status, customEndpoint).toBeGreaterThanOrEqual(400);
        expect(json.error).toMatch(/Custom endpoint rejected/);
        expect(JSON.stringify(json)).not.toContain('INTERNAL-SECRET');
      }
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('rejects internal seodata custom endpoints without contacting them', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    for (const customEndpoint of targets()) {
      const { status, json } = await postVolume({
        provider: 'seodata',
        action: 'test',
        apiKey: 'k',
        customEndpoint,
      });
      expect(status, customEndpoint).toBeGreaterThanOrEqual(400);
      expect(json.error).toMatch(/Custom endpoint rejected/);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('never reached the internal service', () => {
    expect(internalHits.filter((u) => u.startsWith('/admin'))).toEqual([]);
  });
});
