import { describe, expect, it } from 'vitest';
import { handleApiRequest } from '../api-handler';
import { handleJinaSearchRequest } from '../jina-search-handler';
import {
  asReadableUrl,
  buildLlmSearchOutput,
  cleanContent,
  demoteHeadings,
  parseSearchResponse,
  parseSites,
  truncateToTokens,
} from '../jina-search-service';
import { getTestLlmSearchResult, LLM_SEARCH_FIXTURES } from '../test-llm-search-data';

describe('jina-search-service pure helpers', () => {
  it('parses site filters and detects readable URLs', () => {
    expect(parseSites('site:web.dev, https://github.com/foo; INVALID, web.dev')).toEqual([
      'web.dev',
      'github.com',
    ]);
    expect(asReadableUrl('https://web.dev/articles/optimize-inp')).toBe(
      'https://web.dev/articles/optimize-inp'
    );
    expect(asReadableUrl('core web vitals optimisation')).toBeNull();
  });

  it('cleans boilerplate while preserving fenced code blocks intact', () => {
    const raw = [
      'Skip to main content',
      '[A](https://a.com)',
      '[B](https://b.com)',
      '[C](https://c.com)',
      '[D](https://d.com)',
      '# Heading',
      'Useful paragraph content repeated below.',
      '```js',
      'Skip to main content',
      'const x = 1;',
      '```',
      'Useful paragraph content repeated below.',
      '![Banner](https://example.com/banner.png)',
      'Back to top',
    ].join('\n');

    const cleaned = cleanContent(raw);
    expect(cleaned).not.toContain('![Banner]');
    expect(cleaned).not.toContain('Back to top');
    expect(cleaned).not.toContain('[A](https://a.com)');
    // Inside code fence, boilerplate string stays untouched
    expect(cleaned).toContain('```js\nSkip to main content\nconst x = 1;\n```');
    // Repeated prose line deduplicated
    expect(cleaned.match(/Useful paragraph content repeated below\./g)?.length).toBe(1);
  });

  it('demotes headings outside code fences and truncates safely closing open fences', () => {
    const md = '# Title\n\n## Sub\n\n```\n# comment in code\n```\n\n' + 'word '.repeat(200);
    const demoted = demoteHeadings(md, 2);
    expect(demoted).toContain('### Title');
    expect(demoted).toContain('#### Sub');
    expect(demoted).toContain('# comment in code');

    const codeHeavy = '```ts\n' + 'const line = 123456789;\n'.repeat(40) + '```';
    const cut = truncateToTokens(codeHeavy, 50);
    expect(cut.truncated).toBe(true);
    expect(cut.text).toContain('\n```\n\n[…truncated]');
  });

  it('parses s.jina.ai search JSON and builds Markdown, XML and JSON outputs', () => {
    const parsed = parseSearchResponse(
      JSON.stringify({
        data: [
          {
            title: 'Guide One',
            url: 'https://web.dev/one',
            content: '# Guide One\n\nHelpful technical SEO copy.\n\nBack to top',
          },
        ],
      }),
      'technical seo'
    );
    expect(parsed.sources).toHaveLength(1);
    expect(parsed.sources[0].domain).toBe('web.dev');

    const mdOut = buildLlmSearchOutput({
      result: parsed,
      format: 'markdown',
      cleanup: true,
      demoteLevels: 2,
      perSourceCap: 0,
      totalBudget: 8000,
      promptPreset: 'citations',
    });
    expect(mdOut.text).toContain('### Guide One');
    expect(mdOut.text).not.toContain('Back to top');
    expect(mdOut.text).toContain('Answer "technical seo"');

    const xmlOut = buildLlmSearchOutput({
      result: parsed,
      format: 'xml',
      cleanup: true,
      demoteLevels: 0,
      perSourceCap: 0,
      totalBudget: 8000,
      promptPreset: 'none',
    });
    expect(xmlOut.text).toContain('<sources query="technical seo"');
    expect(xmlOut.text).toContain('</sources>');

    const jsonOut = buildLlmSearchOutput({
      result: parsed,
      format: 'json',
      cleanup: true,
      demoteLevels: 0,
      perSourceCap: 0,
      totalBudget: 8000,
      promptPreset: 'summarise',
    });
    const obj = JSON.parse(jsonOut.text);
    expect(obj.sources).toHaveLength(1);
    expect(obj.prompt).toContain('Summarise');
  });

  it('provides standalone offline test fixtures', () => {
    expect(LLM_SEARCH_FIXTURES.length).toBeGreaterThanOrEqual(3);
    const sample = getTestLlmSearchResult('cwv-inp');
    expect(sample.isMock).toBe(true);
    expect(sample.sources.length).toBeGreaterThanOrEqual(2);
  });
});

describe('/api/jina-search handler & SSRF guard', () => {
  it('rejects non-POST, missing API key and loopback URL reads', async () => {
    const getRes = await handleJinaSearchRequest(
      new Request('http://localhost/api/jina-search', { method: 'GET' })
    );
    expect(getRes.status).toBe(405);

    const noKey = await handleJinaSearchRequest(
      new Request('http://localhost/api/jina-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: 'core web vitals' }),
      })
    );
    expect(noKey.status).toBe(400);

    const ssrf = await handleApiRequest(
      new Request('http://localhost/api/jina-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: 'jina_dummy',
          query: 'http://127.0.0.1:9000/private',
        }),
      })
    );
    expect(ssrf.status).toBeGreaterThanOrEqual(400);
    expect(ssrf.status).toBeLessThan(500);
    const body = await ssrf.json();
    expect(body.ok).toBe(false);
  });
});
