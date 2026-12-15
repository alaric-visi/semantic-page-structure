import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchKeywordVolumeBatch, testBingKey } from '../bing-service';
import { testCruxKey } from '../crux-service';
import { fetchSeodataVolumeBatch, testSeodataKey } from '../seodata-service';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Every client call must go to the same-origin proxy, never to a third-party API. */
function expectOnlyProxyCalls(fetchMock: ReturnType<typeof vi.fn>) {
  for (const [url] of fetchMock.mock.calls) {
    expect(String(url)).toMatch(/^\/api\//);
  }
}

describe('bing-service', () => {
  it('sends keywords to the proxy in batches of 50 and caches results', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { keywords } = JSON.parse(String(init!.body));
      return json({ ok: true, results: Object.fromEntries(keywords.map((k: string) => [k, 5])) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const keywords = Array.from({ length: 60 }, (_, i) => `batch-kw-${i}`);
    const progress: number[] = [];
    const results = await fetchKeywordVolumeBatch(keywords, { key: 'k', serviceType: 'azure' } as any, (d) =>
      progress.push(d)
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body)).keywords).toHaveLength(50);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]!.body)).keywords).toHaveLength(10);
    expect(Object.keys(results)).toHaveLength(60);
    expect(progress).toEqual([0, 50, 60]);
    expectOnlyProxyCalls(fetchMock);

    await fetchKeywordVolumeBatch(keywords, { key: 'k', serviceType: 'azure' } as any);
    expect(fetchMock).toHaveBeenCalledTimes(2); // served from cache
  });

  it('throws the proxy error instead of calling Bing directly', async () => {
    const fetchMock = vi.fn(async () => json({ error: 'No API key provided.' }, 400));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      fetchKeywordVolumeBatch(['uncached-kw'], { key: 'k', serviceType: 'webmaster' } as any)
    ).rejects.toThrow('No API key provided.');
    expectOnlyProxyCalls(fetchMock);
  });

  it('reports proxy errors and unreachable proxies from testBingKey', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'Bad key' }, 400)));
    expect(await testBingKey({ key: 'k', serviceType: 'webmaster' } as any)).toEqual({
      ok: false,
      message: 'Bad key',
    });

    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await testBingKey({ key: 'k', serviceType: 'webmaster' } as any);
    expect(res).toEqual({ ok: false, message: 'Could not reach the volume API: Failed to fetch' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('seodata-service', () => {
  it('does not fall back to seodata.dev when the proxy is unreachable', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);

    const cfg = { key: 'k', country: 'gb' } as any;
    expect((await testSeodataKey(cfg)).message).toBe(
      'Could not reach the volume API: Failed to fetch'
    );
    await expect(fetchSeodataVolumeBatch(['never-cached'], cfg)).rejects.toThrow('Failed to fetch');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expectOnlyProxyCalls(fetchMock);
  });
});

describe('crux-service', () => {
  it('does not fall back to the Google API when the proxy is unreachable', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testCruxKey({ key: 'k' } as any);
    expect(res).toEqual({
      ok: false,
      message: 'Could not reach the CrUX API proxy: Failed to fetch',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectOnlyProxyCalls(fetchMock);
  });
});
