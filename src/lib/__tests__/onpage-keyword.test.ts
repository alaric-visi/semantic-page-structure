import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyzeHtml } from '../analyzer';
import {
  analyseOnPage,
  classifySearchIntent,
  compareOnPageSources,
  concordance,
  idfOf,
  markTerm,
  movingTTR,
  porter2,
  toOnPageMarkdown,
} from '../onpage-keyword-service';
import {
  type createPinnedLookup,
  looksBlockedHtml,
  pinnedRequest,
} from '../safe-fetch';
import { getTestAnalysisData, getTestOnPageCompetitors } from '../test-data';

describe('On-Page Keyword NLP & Scoring Engine', () => {
  it('applies Snowball Porter2 stemming and Zipf IDF accurately', () => {
    expect(porter2('running')).toBe('run');
    expect(porter2('organisational')).toBe('organis');
    expect(porter2('news')).toBe('news');

    const commonIdf = idfOf('the') ?? 0;
    const rareIdf = idfOf('canonicalisation') ?? 0;
    expect(rareIdf).toBeGreaterThan(commonIdf);
  });

  it('computes MATTR and search intent classification', () => {
    const varied = Array.from({ length: 60 }, (_, i) => `term${i}`);
    expect(movingTTR(varied, 50)).toBe(1);

    const buyIntent = classifySearchIntent('buy enterprise seo audit subscription');
    expect(buyIntent.intent).toBe('transactional');
    expect(buyIntent.signals).toContain('buy');
  });

  it('runs complete weighted analysis, concordance, and competitor comparison on test data', () => {
    const data = getTestAnalysisData();
    expect(data.onpage_source).toBeTruthy();

    const result = analyseOnPage(data.onpage_source!, {
      target: 'technical seo architecture',
      secondary: ['heading hierarchy', 'crawl budget', 'core web vitals'],
      graphNodes: 30,
    });

    expect(result.score.overall).toBeGreaterThan(50);
    expect(result.score.groups.content?.score).not.toBeNull();
    expect(result.score.groups.onPage?.score).not.toBeNull();
    expect(result.score.groups.target?.score).not.toBeNull();
    expect(result.target?.uses).toBeGreaterThanOrEqual(2);
    expect(result.target?.placements.title).toBe('exact');
    expect(result.target?.placements.h1).toBe('exact');
    expect(result.target?.placements.intro).toBe('exact');
    expect(result.secondary.length).toBe(3);
    expect(result.placement?.rows.some((r) => r.kind === 'secondary')).toBe(true);
    expect(result.longSentences.length).toBeGreaterThan(0);
    expect(result.graphs.frequency.topics.length).toBeGreaterThan(0);
    expect(
      result.graphs.frequency.edges.every((e) => e.strength > 0 && e.strength <= 1)
    ).toBe(true);
    expect(markTerm('Crawl budget shapes crawl efficiency.', 'crawl budget').length).toBe(1);
    expect(result.highFrequencyKeywords.length).toBeGreaterThan(5);
    expect(result.keyPhrases.length).toBeGreaterThan(2);
    expect(result.entities.some((e) => e.word.includes('Google'))).toBe(true);

    const kwic = concordance(data.onpage_source!, 'crawl budget');
    expect(kwic.total).toBeGreaterThanOrEqual(2);
    expect(kwic.items[0].marks.length).toBeGreaterThan(0);

    const competitors = getTestOnPageCompetitors().map((c) => ({
      source: c.source,
      label: c.label,
      results: analyseOnPage(c.source),
    }));
    const cmp = compareOnPageSources(
      { source: data.onpage_source!, results: result },
      competitors
    );
    expect(cmp).not.toBeNull();
    expect(cmp!.competitorCount).toBe(2);
    expect(cmp!.gaps.some((g) => g.term.includes('log file analysis') || g.term.includes('faceted navigation'))).toBe(true);
    expect(cmp!.entityGaps.some((e) => e.name.includes('John Mueller') || e.name.includes('Bingbot'))).toBe(true);

    const md = toOnPageMarkdown(result, cmp);
    expect(md).toContain('# On-Page Keyword Analysis Report');
    expect(md).toContain('## Competitor comparison');
  });
});

describe('Hardened Initial Scrape & Fetch Extraction', () => {
  it('extracts Schema JSON-LD, Open Graph, pixel-filtered images, CTAs, and falls back to densest paragraph container', () => {
    const html = `<!doctype html>
<html lang="en-GB">
<head>
  <title>Guide to Crawl Budget &amp; Indexation</title>
  <meta name="description" content="Learn how crawl budget works for large sites and enterprise documentation portals.">
  <meta name="robots" content="index, nofollow">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta property="og:title" content="Crawl Budget Guide">
  <meta property="og:description" content="Practical crawl budget guide.">
  <meta property="og:image" content="https://example.com/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="https://example.com/guides/crawl-budget">
  <link rel="alternate" hreflang="en-US" href="https://example.com/us/crawl-budget">
  <script type="application/ld+json">
    {"@context":"https://schema.org","@graph":[{"@type":"TechArticle"},{"@type":"FAQPage"}]}
  </script>
  <script type="application/ld+json">{ invalid json </script>
</head>
<body>
  <div class="cookie-banner">Accept cookies to continue browsing our site.</div>
  <div class="layout-shell">
    <nav><a href="/home">Home</a><a href="/pricing">Pricing</a></nav>
    <div class="prose-wrapper">
      <h1>Crawl Budget Architecture</h1>
      <p>Large websites need predictable crawl budget management [1] so search bots index updated product documentation promptly. When server logs reveal wasted crawls across faceted filters, consolidating canonical tags restores crawl health [edit].</p>
      <h2>Measuring Log File Crawl Rate</h2>
      <p>Inspecting server response timing and HTTP redirects shows where crawl budget stalls. Reducing chains keeps automated bots focused on valuable editorial hubs across your domain.</p>
      <img src="/pixel.gif" width="1" height="1">
      <img src="/hero.png" alt="Crawl budget diagram" width="800" height="400">
      <img src="/decorative.svg" role="presentation" aria-hidden="true">
      <img src="/missing.jpg" width="600" height="300">
      <button type="button">Request a Quote</button>
      <p><a href="/internal-guide" rel="nofollow">Internal guide</a> · <a href="https://external.example/spec">read more</a></p>
      <h2>References</h2>
      <p>Citation footnote 1 about historical web crawlers.</p>
    </div>
  </div>
</body>
</html>`;

    const res = analyzeHtml(html, 'https://example.com/guides/crawl-budget');
    const src = res.onpage_source;
    expect(src).toBeTruthy();
    expect(src!.page?.headAvailable).toBe(true);
    expect(src!.page?.robots.nofollow).toBe(true);
    expect(src!.page?.schema.types).toEqual(['TechArticle', 'FAQPage']);
    expect(src!.page?.schema.invalid).toBe(1);
    expect(src!.page?.og.title).toBe('Crawl Budget Guide');
    expect(src!.page?.twitterCard).toBe('summary_large_image');
    expect(src!.page?.hreflangCount).toBe(1);
    // 1x1 pixel ignored; decorative presentation image ignored for missingAlt
    expect(src!.page?.images.total).toBe(3);
    expect(src!.page?.images.missingAlt).toBe(1);
    expect(src!.page?.images.missingExamples).toEqual(['missing.jpg']);
    expect(src!.page?.ctaTexts).toContain('Request a Quote');
    expect(src!.page?.links?.internal).toBe(1);
    expect(src!.page?.links?.external).toBe(1);
    expect(src!.page?.links?.nofollow).toBe(1);
    expect(src!.page?.links?.generic).toContain('read more');
    // References boilerplate heading and [1] / [edit] stripped from blocks
    expect(src!.blocks.some((b) => b.text === 'References')).toBe(false);
    expect(src!.blocks.some((b) => b.text.includes('[1]'))).toBe(false);
    expect(src!.blocks.some((b) => b.text.includes('cookie'))).toBe(false);
  });

  it('detects bot-check / WAF challenge pages', () => {
    expect(looksBlockedHtml('<html><head><title>Just a moment...</title></head><body>Checking</body></html>')).toBe(true);
    expect(looksBlockedHtml('<html><head><title>Normal SEO Guide</title></head><body><p>How Cloudflare CDN improves TTFB.</p></body></html>')).toBe(false);
  });
});

describe('Hardened HTTP decompression in pinnedRequest', () => {
  let server: http.Server;
  let port = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/gzip') {
        const gz = zlib.gzipSync('<html><head><title>Gzip Test</title></head><body><main><p>Compressed content works cleanly.</p></main></body></html>');
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-encoding': 'gzip',
        });
        res.end(gz);
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('decompresses gzip HTML responses and records wire transferBytes + ttfbMs', async () => {
    const loopbackLookup = ((_h: string, opts: any, cb: any) =>
      opts?.all
        ? cb(null, [{ address: '127.0.0.1', family: 4 }])
        : cb(null, '127.0.0.1', 4)) as ReturnType<typeof createPinnedLookup>;

    const res = await pinnedRequest(new URL(`http://gzip.test:${port}/gzip`), {
      lookupFn: loopbackLookup,
    });
    expect(res.status).toBe(200);
    const html = new TextDecoder('utf-8').decode(res.body);
    expect(html).toContain('Compressed content works cleanly.');
    expect(res.transferBytes).toBeLessThan(res.body.byteLength);
    expect(res.ttfbMs).toBeGreaterThanOrEqual(0);
  });
});
