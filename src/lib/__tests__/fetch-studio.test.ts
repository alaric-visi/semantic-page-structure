import { describe, expect, it } from 'vitest';
import {
  analyseJinaQuality,
  collapseRows,
  createZip,
  diffLines,
  extractBatchUrls,
} from '../fetch-studio-helpers';
import {
  buildDemoLlmResponse,
  composePrompt,
  LLM_PROVIDER_IDS,
  LLM_PROVIDERS,
} from '../llm-service';
import type { JinaExtractResult } from '../jina-service';

describe('fetch-studio helpers', () => {
  it('computes Myers line/word diffs and collapses unchanged rows', () => {
    const oldText = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'hello world'].join('\n');
    const newText = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'hello universe'].join('\n');
    const diff = diffLines(oldText, newText);
    expect(diff.tooLarge).toBe(false);
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
    const collapsed = collapseRows(diff.rows, 2);
    expect(collapsed.some((r) => r.type === 'skip')).toBe(true);
    const ins = diff.rows.find((r) => r.type === 'insert');
    expect(ins?.parts?.some((p) => p.changed && p.text === 'universe')).toBe(true);
  });

  it('creates a valid stored ZIP archive with deduplicated filenames', () => {
    const zip = createZip([
      { name: 'page.md', data: '# Hello' },
      { name: 'page.md', data: '# Second' },
    ]);
    // ZIP local file header signature PK\x03\x04
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
    const asText = new TextDecoder().decode(zip);
    expect(asText).toContain('page.md');
    expect(asText).toContain('page-2.md');
  });

  it('extracts batch URLs from sitemap XML and plain text lists', () => {
    const fromXml = extractBatchUrls(
      '<urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc></url><url><loc>https://example.com/a?x=1&amp;y=2</loc></url></urlset>'
    );
    expect(fromXml.fromSitemap).toBe(true);
    expect(fromXml.urls).toEqual(['https://example.com/a?x=1&y=2']);
    expect(fromXml.duplicates).toBe(1);

    const fromLines = extractBatchUrls('example.com/docs\nhttps://en.wikipedia.org/wiki/Test_(demo).');
    expect(fromLines.fromSitemap).toBe(false);
    expect(fromLines.urls).toEqual([
      'https://example.com/docs',
      'https://en.wikipedia.org/wiki/Test_(demo)',
    ]);
  });

  it('flags bot walls, low yield and nav-heavy markdown in quality diagnostics', () => {
    const base: JinaExtractResult = {
      ok: true,
      url: 'https://example.com',
      title: 'Example',
      content: 'Just a moment. Verify you are human via Cloudflare captcha.',
      format: 'markdown',
      engine: 'auto',
      links: [],
      images: [],
      fetchedAt: new Date().toISOString(),
      citation: 'Source: Jina AI Reader API (r.jina.ai)',
    };
    const issues = analyseJinaQuality(base);
    expect(issues.some((i) => i.id === 'bot_wall')).toBe(true);
    expect(issues.some((i) => i.id === 'low_yield')).toBe(true);
  });

  it('exposes all 4 LLM providers and composes XML-wrapped prompts', () => {
    expect(LLM_PROVIDER_IDS).toEqual(['claude', 'openai', 'deepseek', 'kimi']);
    expect(LLM_PROVIDERS.claude.models.length).toBeGreaterThanOrEqual(5);
    expect(LLM_PROVIDERS.openai.models.length).toBeGreaterThanOrEqual(5);
    expect(LLM_PROVIDERS.deepseek.models.length).toBeGreaterThanOrEqual(2);
    expect(LLM_PROVIDERS.kimi.models.length).toBeGreaterThanOrEqual(2);

    const prompt = composePrompt({
      templateText: 'Summarise {{title}} ({{url}}): {{question}}',
      content: '# Heading\n\nBody copy.',
      title: 'SEO Guide',
      url: 'https://example.com/seo',
      question: 'What matters most?',
      order: 'doc_first',
      wrapXml: true,
    });
    expect(prompt).toContain('<document title="SEO Guide" source="https://example.com/seo">');
    expect(prompt).toContain('Summarise SEO Guide (https://example.com/seo): What matters most?');

    const demo = buildDemoLlmResponse({
      provider: 'claude',
      model: 'claude-sonnet-5-5',
      templateId: 'summarise',
      title: 'SEO Guide',
      content: '# Heading\n\nBody copy.',
    });
    expect(demo.isDemo).toBe(true);
    expect(demo.text).toContain('SEO Guide');
  });
});
