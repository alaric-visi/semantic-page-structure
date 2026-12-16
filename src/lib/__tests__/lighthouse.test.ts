import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import {
  saveCruxConfig,
  saveLighthouseConfig,
  getLighthouseConfig,
  removeLighthouseConfig,
  clearAllApiKeys,
} from '../api-keys';
import { isApiRoute } from '../node-bridge';
import {
  buildLighthouseMarkdown,
  clearLighthouseCache,
  fetchLighthouseReport,
  testLighthouseKey,
  extractCategoryAudits,
  extractLabMetrics,
  extractLighthouseCategories,
  extractOpportunities,
  formatBytesCompact,
  formatMsCompact,
  getLighthouseScoreBand,
  parseImportedLhrJson,
  renderLhAuditDetailsHtml,
  renderLhDescriptionHtml,
  resolveEffectiveLighthouseKey,
} from '../lighthouse-service';
import { LIGHTHOUSE_STACK_PACKS } from '../lighthouse-stack-packs-data';
import { LIGHTHOUSE_TEST_PRESETS, getTestLighthouseData } from '../test-data';
import {
  isStackPackCatalogLoaded,
  loadStackPackCatalog,
  getAuditStackAdvice,
  isSafeStackIconUri,
  resolveLighthouseStackPacks,
  summarizeStackPackGuidance,
} from '../lighthouse-stack-packs';

describe('Client-Side Lighthouse Key Storage & CrUX Fallback', () => {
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

  it('saves preferences and falls back to saved CrUX Google API key when allowed', () => {
    saveCruxConfig({ key: 'AIzaSyCruxFallback' });
    expect(resolveEffectiveLighthouseKey()).toBe('AIzaSyCruxFallback');

    saveLighthouseConfig({
      key: '   AIzaSyDedicatedLh   ',
      defaultStrategy: 'desktop',
      reuseCruxKey: true,
    });
    expect(getLighthouseConfig()?.key).toBe('AIzaSyDedicatedLh');
    expect(getLighthouseConfig()?.defaultStrategy).toBe('desktop');
    expect(resolveEffectiveLighthouseKey()).toBe('AIzaSyDedicatedLh');

    saveLighthouseConfig({ key: '', reuseCruxKey: false });
    expect(resolveEffectiveLighthouseKey()).toBe('');

    removeLighthouseConfig();
    clearAllApiKeys();
    expect(getLighthouseConfig()).toBeNull();
  });
});

describe('Lighthouse PageSpeed client (browser calls Google directly)', () => {
  beforeEach(() => {
    clearAllApiKeys();
    clearLighthouseCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const psiOk = (body: unknown) =>
    vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

  it('tests the key against PageSpeed with the SEO category only', async () => {
    const fetchMock = psiOk({
      lighthouseResult: { lighthouseVersion: '12.2.0', categories: { seo: { score: 0.92 } } },
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testLighthouseKey({ key: 'AIzaSyTestPsi', defaultStrategy: 'desktop' });

    expect(res.ok).toBe(true);
    expect(res.lighthouseVersion).toBe('12.2.0');
    expect(res.seoScore).toBe(92);
    expect(res.citation).toContain('Google Lighthouse');
    const called = new URL(String(fetchMock.mock.calls[0][0]));
    expect(called.origin + called.pathname).toBe(
      'https://www.googleapis.com/pagespeedonline/v5/runPagespeed',
    );
    expect(called.searchParams.get('strategy')).toBe('desktop');
    expect(called.searchParams.get('key')).toBe('AIzaSyTestPsi');
    expect(called.searchParams.getAll('category')).toEqual(['seo']);
  });

  it('requests all 4 categories for an audit, adds https:// and caches the result', async () => {
    const fixture = getTestLighthouseData();
    const fetchMock = psiOk({
      lighthouseResult: fixture.lighthouseResult,
      analysisUTCTimestamp: '2026-12-15T23:30:00.000Z',
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchLighthouseReport({ target: 'example.com/guides', strategy: 'mobile' }, null);

    expect(res.ok).toBe(true);
    expect(res.requestedUrl).toBe('https://example.com/guides');
    expect(res.analyzedAt).toBe('2026-12-15T23:30:00.000Z');
    expect(res.lighthouseResult?.categories?.performance).toBeDefined();
    const called = new URL(String(fetchMock.mock.calls[0][0]));
    expect(called.searchParams.get('url')).toBe('https://example.com/guides');
    expect(called.searchParams.getAll('category')).toEqual([
      'performance',
      'accessibility',
      'best-practices',
      'seo',
    ]);
    expect(called.searchParams.has('key')).toBe(false);

    await fetchLighthouseReport({ target: 'https://example.com/guides', strategy: 'mobile' }, null);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects non-http(s) targets without calling Google', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await fetchLighthouseReport({ target: 'javascript:alert(1)', strategy: 'mobile' }, null);
    expect(res.error?.code).toBe('INVALID_URL');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('turns PageSpeed errors into readable messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 429 })),
    );
    const limited = await fetchLighthouseReport({ target: 'https://a.example', strategy: 'mobile' }, null);
    expect(limited.error?.code).toBe('RATE_LIMITED');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'API key not valid.' } }), { status: 400 }),
      ),
    );
    const badKey = await testLighthouseKey({ key: 'bad' });
    expect(badKey.ok).toBe(false);
    expect(badKey.message).toBe('API key not valid.');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('t', 'TimeoutError')));
    const slow = await fetchLighthouseReport({ target: 'https://b.example', strategy: 'mobile' }, null);
    expect(slow.error?.code).toBe('TIMEOUT');
  });

  it('is no longer routed through the server', () => {
    expect(isApiRoute('/api/lighthouse')).toBe(false);
  });
});

// The stack-pack advice is lazy-loaded in the app; load it once for these tests.
beforeAll(() => loadStackPackCatalog());

describe('Lighthouse Service LHR Extractors, Parser & Security', () => {
  it('extracts category scores, lab metrics, opportunities and audit buckets from LHR', () => {
    const fixture = getTestLighthouseData();
    const lhr = fixture.lighthouseResult!;

    const cats = extractLighthouseCategories(lhr);
    expect(cats.map((c) => c.id)).toEqual([
      'performance',
      'accessibility',
      'best-practices',
      'seo',
    ]);
    expect(cats[0].pct).toBe(78);
    expect(cats[3].pct).toBe(92);

    const lab = extractLabMetrics(lhr);
    expect(lab.map((m) => m.shortName)).toEqual([
      'FCP',
      'LCP',
      'TBT',
      'CLS',
      'SI',
      'TTI',
      'TTFB',
    ]);
    expect(lab[1].weight).toBe(25);

    const opps = extractOpportunities(lhr);
    expect(opps.length).toBeGreaterThanOrEqual(3);
    expect(opps[0].audit.id).toBe('render-blocking-resources');

    const a11yBuckets = extractCategoryAudits(lhr, 'accessibility');
    expect(a11yBuckets.failing.map((x) => x.audit.id)).toContain('image-alt');
    expect(a11yBuckets.passed.length).toBeGreaterThanOrEqual(4);
  });

  it('safely formats metrics, blocks XSS links in descriptions, imports LHR JSON and exports Markdown', () => {
    expect(getLighthouseScoreBand(0.95).cls).toBe('lh-good');
    expect(getLighthouseScoreBand(0.65).cls).toBe('lh-average');
    expect(getLighthouseScoreBand(0.32).cls).toBe('lh-poor');
    expect(formatBytesCompact(2048)).toBe('2.0 KiB');
    expect(formatMsCompact(1540)).toBe('1.54 s');

    const safeDesc = renderLhDescriptionHtml(
      '<img src=x onerror=alert(1)> See [docs](https://web.dev) and [bad](javascript:alert(1)) `code`',
    );
    expect(safeDesc).not.toContain('<img src=x');
    expect(safeDesc).toContain('&lt;img');
    expect(safeDesc).toContain('href="https://web.dev"');
    expect(safeDesc).not.toContain('href="javascript:');
    expect(safeDesc).toContain('<code>code</code>');

    const fixture = getTestLighthouseData();
    const detailsHtml = renderLhAuditDetailsHtml(
      fixture.lighthouseResult!.audits!['image-alt'].details,
    );
    expect(detailsHtml).toContain('lh-node-snippet');

    const imported = parseImportedLhrJson(JSON.stringify(fixture.lighthouseResult));
    expect(imported.ok).toBe(true);
    expect(imported.isImportedLhr).toBe(true);

    const bad = parseImportedLhrJson('{"hello": "world"}');
    expect(bad.error?.code).toBe('INVALID_LHR');

    const md = buildLighthouseMarkdown(fixture);
    expect(md).toContain('# Lighthouse Report:');
    expect(md).toContain('| Largest Contentful Paint (LCP) |');
    expect(md).toContain('## Top Performance Opportunities');
  });
});

describe('Lighthouse Stack Packs Resolution & Security', () => {
  it('bundles all 15 official stack packs with safe SVG icon data URIs', async () => {
    expect(LIGHTHOUSE_STACK_PACKS).toHaveLength(15);
    expect(isStackPackCatalogLoaded()).toBe(true);
    await loadStackPackCatalog(); // second call is a no-op
    for (const pack of LIGHTHOUSE_STACK_PACKS) {
      expect(isSafeStackIconUri(pack.iconDataURL)).toBe(true);
    }

    expect(isSafeStackIconUri('https://example.com/icon.svg')).toBe(false);
    expect(isSafeStackIconUri('javascript:alert(1)')).toBe(false);
    expect(isSafeStackIconUri('')).toBe(false);
    expect(isSafeStackIconUri(undefined)).toBe(false);
  });

  it('hydrates native lhr.stackPacks, runs heuristic detection for Next.js and WP Rocket, and supports manual override', () => {
    const fixture = getTestLighthouseData();
    const hydrated = resolveLighthouseStackPacks(fixture.lighthouseResult!);
    expect(hydrated.map((p) => p.id)).toContain('wordpress');
    expect(hydrated[0].source).toBe('lhr');

    const heuristicLhr = {
      audits: {
        'network-requests': {
          id: 'network-requests',
          title: 'Network Requests',
          details: {
            items: [
              { url: 'https://example.com/_next/static/chunks/main-123.js' },
              { url: 'https://example.com/wp-content/cache/wp-rocket/min/1.css' },
            ],
          },
        },
      },
    };
    const detected = resolveLighthouseStackPacks(heuristicLhr);
    const detectedIds = detected.map((p) => p.id);
    expect(detectedIds).toContain('next.js');
    expect(detectedIds).toContain('wp-rocket');
    expect(detected.every((p) => p.source === 'heuristic')).toBe(true);

    const manual = resolveLighthouseStackPacks(fixture.lighthouseResult!, 'react');
    expect(manual).toHaveLength(1);
    expect(manual[0].id).toBe('react');
    expect(manual[0].source).toBe('manual');
  });

  it('returns tailored stack advice for render-blocking-resources and includes stack guidance in Markdown export', () => {
    const fixture = getTestLighthouseData();
    const resolved = resolveLighthouseStackPacks(fixture.lighthouseResult!);
    const adviceList = getAuditStackAdvice('render-blocking-resources', resolved);
    expect(adviceList.length).toBeGreaterThanOrEqual(1);
    expect(adviceList[0].pack.id).toBe('wordpress');
    expect(adviceList[0].advice.length).toBeGreaterThan(10);

    const md = buildLighthouseMarkdown(fixture);
    expect(md).toContain('**Stack Packs:** WordPress');
    expect(md).toContain('*WordPress:*');
    expect(md).toContain(adviceList[0].advice);
  });

  it('provides distinct multi-build test presets that resolve expected native and heuristic Stack Packs', () => {
    expect(LIGHTHOUSE_TEST_PRESETS.length).toBeGreaterThanOrEqual(7);
    const seenUrls = new Set<string>();

    for (const preset of LIGHTHOUSE_TEST_PRESETS) {
      const fixture = getTestLighthouseData(preset.id);
      expect(fixture.ok).toBe(true);
      expect(fixture.isTestFixture).toBe(true);
      expect(fixture.lighthouseResult).toBeDefined();

      const lhr = fixture.lighthouseResult!;
      const target = lhr.finalDisplayedUrl || '';
      expect(seenUrls.has(target)).toBe(false);
      seenUrls.add(target);

      const packs = resolveLighthouseStackPacks(lhr, 'auto');
      for (const expectedId of preset.expectedPacks) {
        const matched = packs.find((p) => p.id === expectedId);
        expect(matched, `preset "${preset.id}" should detect pack "${expectedId}"`).toBeDefined();
        expect(matched!.source).toBe(preset.detectionMode);
      }

      const matchingTipsCount = packs.reduce(
        (sum, pack) =>
          sum + Object.keys(pack.descriptions).filter((auditId) => Boolean(lhr.audits?.[auditId])).length,
        0,
      );
      expect(matchingTipsCount).toBeGreaterThanOrEqual(3);
    }
  });

  it('groups Stack Pack recommendations into actionable, passed, and catalog reference entries', () => {
    const wp = getTestLighthouseData('wordpress').lighthouseResult!;
    const packs = resolveLighthouseStackPacks(wp, 'wordpress');
    const summary = summarizeStackPackGuidance(wp, packs);

    expect(summary.actionable.length).toBe(4);
    expect(summary.passed.length).toBe(3);
    expect(summary.reference.length).toBe(7);
    expect(summary.actionable[0].auditId).toBe('render-blocking-resources');
    expect(summary.actionable[0].pack.id).toBe('wordpress');
    expect(summary.actionable.map((e) => e.score)).toEqual([0.42, 0.45, 0.56, 0.65]);
  });
});

describe('Imported LHR hardening', () => {
  it('treats non-numeric audit weights from an imported file as 0', () => {
    const fixture = getTestLighthouseData();
    const lhr = structuredClone(fixture.lighthouseResult!);
    const perf = lhr.categories!.performance as unknown as { auditRefs: Array<{ weight: unknown }> };
    for (const ref of perf.auditRefs) ref.weight = '<img src=x onerror=alert(1)>';
    for (const m of extractLabMetrics(lhr)) expect(m.weight).toBe(0);
    const { failing, diagnostics, passed, other } = extractCategoryAudits(lhr, 'performance');
    for (const e of [...failing, ...diagnostics, ...passed, ...other]) expect(e.weight).toBe(0);
  });
});
