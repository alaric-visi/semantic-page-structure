import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleApiRequest } from '../api-handler';

const WEBMASTER = 'https://ssl.bing.com/webmaster/api.svc/json/GetKeywordStats';
const AZURE = 'https://api.bing.microsoft.com/v7.0/search';

function json(body: unknown, status = 200, statusText = 'OK'): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Routes mocked fetch calls by URL prefix; records every call. */
function mockFetch(route: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => route(url, init));
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function post(body: Record<string, unknown>, method = 'POST') {
  const res = await handleApiRequest(
    new Request('http://localhost/api/keywords/volume', {
      method,
      body: method === 'GET' ? undefined : JSON.stringify(body),
    })
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Bing volume proxy: validation', () => {
  it('rejects non-POST, missing key and missing keywords', async () => {
    expect((await post({}, 'GET')).status).toBe(405);
    expect(await post({ serviceType: 'webmaster' })).toEqual({
      status: 400,
      body: { error: 'No API key provided.' },
    });
    expect(await post({ apiKey: 'k', serviceType: 'webmaster' })).toEqual({
      status: 400,
      body: { error: 'No keywords provided.' },
    });
  });
});

describe('Bing volume proxy: action=test', () => {
  it('webmaster: averages impressions and sends the key as apikey', async () => {
    const fetchMock = mockFetch(() =>
      json({ d: [{ Impressions: 100 }, { Impressions: 300 }] })
    );
    const { status, body } = await post({ action: 'test', apiKey: 'k 1', serviceType: 'webmaster' });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, sampleMatches: 200, serviceType: 'webmaster' });
    expect(fetchMock.mock.calls[0][0]).toBe(`${WEBMASTER}?q=seo&apikey=k%201`);
  });

  it('webmaster: single-object d uses its Impressions', async () => {
    mockFetch(() => json({ d: { Impressions: 42 } }));
    const { body } = await post({ action: 'test', apiKey: 'k', serviceType: 'webmaster' });
    expect(body.sampleMatches).toBe(42);
  });

  it('webmaster: ErrorCode in a 200 response becomes a 400', async () => {
    mockFetch(() => json({ ErrorCode: 3, Message: 'Invalid key' }));
    expect(await post({ action: 'test', apiKey: 'k', serviceType: 'webmaster' })).toEqual({
      status: 400,
      body: { error: 'Invalid key' },
    });
  });

  it('webmaster: upstream HTTP errors pass their status and message through', async () => {
    mockFetch(() => json({ Message: 'Nope' }, 401, 'Unauthorized'));
    expect(await post({ action: 'test', apiKey: 'k', serviceType: 'webmaster' })).toEqual({
      status: 401,
      body: { error: 'Nope' },
    });
  });

  it('azure: returns totalEstimatedMatches and sends the subscription header', async () => {
    const fetchMock = mockFetch(() => json({ webPages: { totalEstimatedMatches: 1234 } }));
    const { status, body } = await post({ action: 'test', apiKey: 'k', serviceType: 'azure', market: 'en-GB' });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, sampleMatches: 1234, serviceType: 'azure' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${AZURE}?q=seo&count=1&mkt=en-GB`);
    expect((init!.headers as Record<string, string>)['Ocp-Apim-Subscription-Key']).toBe('k');
  });

  it('azure: on 401 falls back to webmaster when the key works there', async () => {
    mockFetch((url) =>
      url.startsWith(AZURE)
        ? json({ error: { message: 'Access denied' } }, 401, 'Unauthorized')
        : json({ d: [{ Impressions: 50 }] })
    );
    const { status, body } = await post({ action: 'test', apiKey: 'k', serviceType: 'azure' });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, sampleMatches: 50, serviceType: 'webmaster' });
  });

  it('azure: on 401 with no webmaster fallback, reports the azure error', async () => {
    mockFetch((url) =>
      url.startsWith(AZURE)
        ? json({ error: { message: 'Access denied' } }, 401, 'Unauthorized')
        : json({ ErrorCode: 1 })
    );
    expect(await post({ action: 'test', apiKey: 'k', serviceType: 'azure' })).toEqual({
      status: 401,
      body: { error: 'Access denied' },
    });
  });

  it('azure: network failure becomes a 500', async () => {
    mockFetch(() => {
      throw new Error('ECONNRESET');
    });
    expect(await post({ action: 'test', apiKey: 'k', serviceType: 'azure' })).toEqual({
      status: 500,
      body: { error: 'Connection failed: ECONNRESET' },
    });
  });
});

describe('Bing volume proxy: keyword batches', () => {
  it('webmaster: collects volumes and skips failed keywords', async () => {
    mockFetch((url) => {
      if (url.includes('q=alpha')) return json({ d: [{ Impressions: 10 }, { Impressions: 30 }] });
      if (url.includes('q=beta')) return json({ d: { Impressions: 7 } });
      if (url.includes('q=gamma')) return json({ ErrorCode: 2 });
      return json({}, 500);
    });
    const { status, body } = await post({
      apiKey: 'k',
      serviceType: 'webmaster',
      keywords: ['alpha', 'beta', 'gamma', 'delta'],
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, serviceType: 'webmaster', results: { alpha: 20, beta: 7 } });
    expect(Object.keys(body.results)).toEqual(expect.arrayContaining(['alpha', 'beta']));
    expect(body.results).not.toHaveProperty('gamma');
    expect(body.results).not.toHaveProperty('delta');
  });

  it('azure: collects numeric matches and caps the batch at 50 keywords', async () => {
    const fetchMock = mockFetch((url) =>
      url.includes('q=none') ? json({}) : json({ totalEstimatedMatches: 99 })
    );
    const keywords = ['none', ...Array.from({ length: 60 }, (_, i) => `kw${i}`)];
    const { status, body } = await post({ apiKey: 'k', serviceType: 'azure', keywords });
    expect(status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(50);
    expect(body.serviceType).toBe('azure');
    expect(body.results).not.toHaveProperty('none');
    expect(body.results.kw0).toBe(99);
    expect(Object.keys(body.results)).toHaveLength(49);
  });
});
