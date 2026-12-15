import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getStoredApiKeys,
  saveBingConfig,
  getBingConfig,
  saveCruxConfig,
  getCruxConfig,
  removeCruxConfig,
  clearAllApiKeys,
} from '../api-keys';
import { handleCruxRequest } from '../crux-handler';
import { handleApiRequest } from '../api-handler';
import {
  CRUX_METRICS,
  buildCruxMarkdown,
  formatCruxDate,
  formatCruxDelta,
  formatCruxMetricValue,
  getCruxRating,
  getCwvVerdict,
  normalizeCruxInputUrl,
  renderCruxComparisonHtml,
  renderCruxFractionStripHtml,
  renderCruxLcpBreakdownHtml,
  renderCruxMetricCardHtml,
} from '../crux-service';
import { getTestCruxData } from '../test-data';

describe('Client-Side CrUX API Key Storage', () => {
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

  it('saves, retrieves, and trims CrUX API credentials independently of Bing', () => {
    saveBingConfig({ key: 'bing-test-key' });
    saveCruxConfig({
      key: '   AIzaSyTestCruxKey123   ',
      defaultScope: 'origin',
      defaultDevice: 'PHONE',
      autoFetch: true,
    });

    const crux = getCruxConfig();
    expect(crux).not.toBeNull();
    expect(crux?.key).toBe('AIzaSyTestCruxKey123');
    expect(crux?.defaultScope).toBe('origin');
    expect(crux?.defaultDevice).toBe('PHONE');
    expect(crux?.autoFetch).toBe(true);
    expect(getBingConfig()?.key).toBe('bing-test-key');
  });

  it('removes CrUX configuration without wiping Bing credentials', () => {
    saveBingConfig({ key: 'bing-stay' });
    saveCruxConfig({ key: 'crux-remove' });

    removeCruxConfig();
    expect(getCruxConfig()).toBeNull();
    expect(getBingConfig()?.key).toBe('bing-stay');

    clearAllApiKeys();
    expect(getStoredApiKeys()).toEqual({});
  });
});

describe('CrUX Stateless Proxy Handler (/api/crux)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects non-POST requests and missing client API key', async () => {
    const getRes = await handleCruxRequest(
      new Request('http://localhost/api/crux', { method: 'GET' }),
    );
    expect(getRes.status).toBe(405);

    const noKeyRes = await handleCruxRequest(
      new Request('http://localhost/api/crux', {
        method: 'POST',
        body: JSON.stringify({ target: 'https://example.com' }),
      }),
    );
    expect(noKeyRes.status).toBe(400);
    const body = (await noKeyRes.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe('MISSING_API_KEY');
  });

  it('validates API keys via action=test using mocked CrUX API response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          record: {
            metrics: { largest_contentful_paint: { percentiles: { p75: 1420 } } },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('http://localhost/api/crux', {
      method: 'POST',
      body: JSON.stringify({ action: 'test', apiKey: 'AIzaSyMockKey' }),
    });
    const res = await handleApiRequest(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; lcpMs: number; citation: string };
    expect(data.ok).toBe(true);
    expect(data.lcpMs).toBe(1420);
    expect(data.citation).toBe('Source: Google Chrome UX Report (CrUX) API');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('key=AIzaSyMockKey');
  });

  it('excludes form_factors metric when a specific formFactor filter is requested and merges 40-week history', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}')) as { metrics?: string[]; formFactor?: string };
      if (url.includes('queryHistoryRecord')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              record: {
                collectionPeriods: [
                  { firstDate: { year: 2025, month: 1, day: 1 }, lastDate: { year: 2025, month: 1, day: 28 } },
                ],
                metrics: {
                  largest_contentful_paint: { percentilesTimeseries: { p75s: [1950, 1820] } },
                },
              },
            }),
            { status: 200 },
          ),
        );
      }
      expect(payload.formFactor).toBe('PHONE');
      expect(payload.metrics).not.toContain('form_factors');
      return Promise.resolve(
        new Response(
          JSON.stringify({
            record: {
              key: { url: 'https://example.com/guide', formFactor: 'PHONE' },
              metrics: {
                largest_contentful_paint: { percentiles: { p75: 1820 } },
              },
            },
          }),
          { status: 200 },
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await handleCruxRequest(
      new Request('http://localhost/api/crux', {
        method: 'POST',
        body: JSON.stringify({
          action: 'query',
          apiKey: 'AIzaSyMockKey',
          target: 'example.com/guide',
          scope: 'url',
          formFactor: 'PHONE',
          includeHistory: true,
        }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      citation: string;
      record: { key: { formFactor: string } };
      history: { metrics: Record<string, unknown> } | null;
    };
    expect(body.citation).toBe('Source: Google Chrome UX Report (CrUX) API');
    expect(body.record.key.formFactor).toBe('PHONE');
    expect(body.history?.metrics?.largest_contentful_paint).toBeDefined();
  });

  it('returns actionable URL-to-Origin fallback info when URL lookup returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'chrome ux report data not found' } }), {
          status: 404,
        }),
      ),
    );

    const res = await handleCruxRequest(
      new Request('http://localhost/api/crux', {
        method: 'POST',
        body: JSON.stringify({
          action: 'query',
          apiKey: 'AIzaSyMockKey',
          target: 'https://example.com/obscure-page',
          scope: 'url',
        }),
      }),
    );

    expect(res.status).toBe(404);
    const body = (await res.json()) as {
      error: { code: string; canFallbackToOrigin: boolean; suggestedOrigin: string };
    };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.canFallbackToOrigin).toBe(true);
    expect(body.error.suggestedOrigin).toBe('https://example.com');
  });
});

describe('CrUX Service Formatters, Verdict Logic, and Test Fixture', () => {
  it('formats metrics, deltas, dates, and URLs accurately', () => {
    expect(normalizeCruxInputUrl('example.com/path')).toBe('https://example.com/path');
    expect(normalizeCruxInputUrl('https://example.com')).toBe('https://example.com');
    expect(formatCruxDate({ year: 2026, month: 2, day: 5 })).toBe('2026-02-05');
    expect(formatCruxMetricValue(1820, 'largest_contentful_paint')).toBe('1.82 s');
    expect(formatCruxMetricValue(118, 'interaction_to_next_paint')).toBe('118 ms');
    expect(formatCruxMetricValue('0.042', 'cumulative_layout_shift')).toBe('0.042');
    expect(formatCruxDelta(-240, 'interaction_to_next_paint')).toBe('-240 ms');
    expect(formatCruxDelta(0.015, 'cumulative_layout_shift')).toBe('+0.015');
  });

  it('computes Core Web Vitals ratings and overall verdict correctly', () => {
    expect(getCruxRating('largest_contentful_paint', 2400).status).toBe('good');
    expect(getCruxRating('largest_contentful_paint', 3100).status).toBe('needs-improvement');
    expect(getCruxRating('largest_contentful_paint', 4500).status).toBe('poor');

    const passed = getCwvVerdict({
      largest_contentful_paint: { percentiles: { p75: 1900 } },
      interaction_to_next_paint: { percentiles: { p75: 120 } },
      cumulative_layout_shift: { percentiles: { p75: 0.05 } },
    });
    expect(passed.status).toBe('passed');

    const failed = getCwvVerdict({
      largest_contentful_paint: { percentiles: { p75: 3200 } },
      interaction_to_next_paint: { percentiles: { p75: 120 } },
      cumulative_layout_shift: { percentiles: { p75: 0.05 } },
    });
    expect(failed.status).toBe('failed');
  });

  it('provides a complete offline test fixture marked isTestFixture=true and renders HTML/Markdown', () => {
    const fixture = getTestCruxData();
    expect(fixture.isTestFixture).toBe(true);
    expect(fixture.record).toBeDefined();

    const md = buildCruxMarkdown(fixture);
    expect(md).toContain('## CrUX Field UX Report');
    expect(md).toContain('synthetic test fixture');

    const cardHtml = renderCruxMetricCardHtml(
      CRUX_METRICS[0],
      fixture.record?.metrics.largest_contentful_paint,
      fixture.history?.metrics?.largest_contentful_paint,
      fixture.history?.collectionPeriods,
    );
    expect(cardHtml).toContain('LCP');
    expect(cardHtml).toContain('9-Week Trend (p75)');

    const lcpWaterfall = renderCruxLcpBreakdownHtml(fixture.record!.metrics);
    expect(lcpWaterfall).toContain('Image LCP Sub-Parts Waterfall');

    const strip = renderCruxFractionStripHtml(
      'Form Factors',
      fixture.record?.metrics.form_factors?.fractions,
    );
    expect(strip).toContain('Form Factors');

    const compare = renderCruxComparisonHtml('Phone', 'Desktop', fixture, fixture);
    expect(compare).toContain('Delta (B vs A)');
  });
});
