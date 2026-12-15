import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getStoredApiKeys,
  saveBingConfig,
  getBingConfig,
  saveSeodataConfig,
  getSeodataConfig,
  removeSeodataConfig,
  clearAllApiKeys,
} from '../api-keys';
import { handleApiRequest } from '../api-handler';
import { fetchSeodataVolumeBatch, testSeodataKey } from '../seodata-service';

describe('Client-Side seodata.dev API Key Storage', () => {
  const mockStorage: Record<string, string> = {};

  beforeEach(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
    const localStorageMock = {
      getItem: vi.fn((key: string) => mockStorage[key] || null),
      setItem: vi.fn((key: string, value: string) => {
        mockStorage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete mockStorage[key];
      }),
      clear: vi.fn(() => {
        Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
      }),
    };
    vi.stubGlobal('localStorage', localStorageMock);
    vi.stubGlobal('window', { localStorage: localStorageMock });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores, trims, and retrieves seodata.dev Bearer key independently', () => {
    saveBingConfig({ key: 'bing-keep' });
    saveSeodataConfig({
      key: '   sd_live_test_999   ',
      country: 'gb',
      autoFetch: true,
    });

    const sd = getSeodataConfig();
    expect(sd).not.toBeNull();
    expect(sd?.key).toBe('sd_live_test_999');
    expect(sd?.country).toBe('gb');
    expect(sd?.autoFetch).toBe(true);
    expect(getBingConfig()?.key).toBe('bing-keep');
  });

  it('supports anonymous free tier opt-in and cleans up properly on remove', () => {
    saveSeodataConfig({ key: '', country: 'us', useAnonymousFree: true });
    expect(getSeodataConfig()?.useAnonymousFree).toBe(true);

    removeSeodataConfig();
    expect(getSeodataConfig()).toBeNull();
    clearAllApiKeys();
    expect(getStoredApiKeys()).toEqual({});
  });
});

describe('seodata.dev Volume Proxy (/api/keywords/volume provider=seodata)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects requests without an API key when anonymous mode is disabled', async () => {
    const req = new Request('http://localhost/api/keywords/volume', {
      method: 'POST',
      body: JSON.stringify({
        action: 'test',
        provider: 'seodata',
        apiKey: '',
        useAnonymousFree: false,
      }),
    });
    const res = await handleApiRequest(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain('seodata.dev');
  });

  it('validates Bearer key on action=test with Authorization header and returns citation', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          keyword: 'seo',
          search_volume: 110000,
          cpc: 4.15,
          competition: 0.62,
          country: 'gb',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('http://localhost/api/keywords/volume', {
      method: 'POST',
      body: JSON.stringify({
        action: 'test',
        provider: 'seodata',
        apiKey: 'sd_live_secret',
        country: 'gb',
      }),
    });

    const res = await handleApiRequest(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      sampleVolume: number;
      sampleCpc: number;
      citation: string;
    };
    expect(data.ok).toBe(true);
    expect(data.sampleVolume).toBe(110000);
    expect(data.sampleCpc).toBe(4.15);
    expect(data.citation).toBe('Source: seodata.dev API');

    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('https://api.seodata.dev/v1/keyword?q=seo&country=gb');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer sd_live_secret',
    );
  });

  it('batches keywords, parses volume variants, and halts gracefully on HTTP 429 rate limit', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('q=rate%20limit')) {
        return Promise.resolve(new Response('{}', { status: 429 }));
      }
      if (url.includes('q=technical%20seo')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              keyword: 'technical seo',
              volume: 8100,
              cpc: 3.4,
              competition: 0.45,
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            keyword: 'heading hierarchy',
            search_volume: 1900,
            cpc: 1.2,
          }),
          { status: 200 },
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('http://localhost/api/keywords/volume', {
      method: 'POST',
      body: JSON.stringify({
        action: 'batch',
        provider: 'seodata',
        apiKey: '',
        useAnonymousFree: true,
        country: 'us',
        keywords: ['technical seo', 'heading hierarchy', 'rate limit'],
      }),
    });

    const res = await handleApiRequest(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      warning?: string;
      citation: string;
      results: Record<string, { volume: number; cpc?: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.citation).toBe('Source: seodata.dev API');
    expect(body.warning).toContain('429');
    expect(body.results['technical seo']?.volume).toBe(8100);
    expect(body.results['heading hierarchy']?.volume).toBe(1900);
  });
});

describe('seodata-service Client Helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls /api/keywords/volume proxy from testSeodataKey and fetchSeodataVolumeBatch', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}')) as { action?: string };
      if (payload.action === 'test') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              sampleVolume: 74000,
              sampleCpc: 5.1,
              citation: 'Source: seodata.dev API',
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            ok: true,
            results: {
              'semantic html': {
                keyword: 'semantic html',
                volume: 6600,
                cpc: 1.85,
                competition: 0.21,
                country: 'us',
              },
            },
          }),
          { status: 200 },
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const testRes = await testSeodataKey({ key: 'sd_live_client', country: 'us' });
    expect(testRes.ok).toBe(true);
    expect(testRes.sampleVolume).toBe(74000);

    const batchRes = await fetchSeodataVolumeBatch(['semantic html'], {
      key: 'sd_live_client',
      country: 'us',
    });
    expect(batchRes.metrics['semantic html']?.volume).toBe(6600);
    expect(batchRes.metrics['semantic html']?.cpc).toBe(1.85);
  });
});
