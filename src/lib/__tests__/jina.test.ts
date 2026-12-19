import { describe, expect, it } from 'vitest';
import { handleApiRequest } from '../api-handler';
import { handleJinaRequest } from '../jina-handler';
import {
  buildJinaRequestHeaders,
  formatJinaText,
  packChunks,
  parseJinaResponsePayload,
  stripMarkdownToPlain,
  toChunksJsonl,
} from '../jina-service';

describe('jina-service helpers', () => {
  it('builds Jina Reader request headers cleanly', () => {
    const headers = buildJinaRequestHeaders('  jina_test_secret  ', {
      returnFormat: 'markdown',
      engine: 'browser',
      targetSelector: 'article.main',
      removeSelector: 'nav, .cookie',
      retainImages: 'alt',
      linkStyle: 'referenced',
      removeOverlay: true,
      timeoutSec: 25,
    });

    expect(headers.Authorization).toBe('Bearer jina_test_secret');
    expect(headers['X-Return-Format']).toBe('markdown');
    expect(headers['X-Engine']).toBe('browser');
    expect(headers['X-Target-Selector']).toBe('article.main');
    expect(headers['X-Remove-Selector']).toBe('nav, .cookie');
    expect(headers['X-Retain-Images']).toBe('alt');
    expect(headers['X-Md-Link-Style']).toBe('referenced');
    expect(headers['X-Remove-Overlay']).toBe('true');
    expect(headers['X-With-Links-Summary']).toBe('true');
    expect(headers['X-With-Images-Summary']).toBe('true');
  });

  it('packs Markdown into heading-aware token chunks and valid JSONL', () => {
    const md = [
      '# Main Heading',
      'First paragraph with enough copy to belong under main heading cleanly.',
      '## Second Section',
      'Paragraph A '.repeat(45),
      'Paragraph B '.repeat(45),
    ].join('\n\n');

    const chunks = packChunks(md, 140);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].heading).toBe('Main Heading');
    expect(chunks.some((c) => c.heading === 'Second Section')).toBe(true);

    const jsonl = toChunksJsonl(chunks, 'https://example.com/guide', 'Guide');
    const lines = jsonl.split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(chunks.length);
    expect(lines[0].url).toBe('https://example.com/guide');
  });

  it('formats Markdown into frontmatter, document XML and plain text', () => {
    const res = parseJinaResponsePayload(
      JSON.stringify({
        data: {
          title: 'SEO Architecture',
          url: 'https://example.com/seo',
          content: '# Heading\n\nRead [docs](https://example.com/docs) for **core** signals.',
          usage: { tokens: 120 },
          links: { Docs: 'https://example.com/docs' },
          images: { Hero: 'https://example.com/hero.png' },
        },
      }),
      'https://example.com/seo',
      { format: 'markdown', engine: 'auto' }
    );

    expect(res.title).toBe('SEO Architecture');
    expect(res.tokens).toBe(120);
    expect(res.links).toEqual([{ text: 'Docs', url: 'https://example.com/docs' }]);
    expect(res.images).toEqual([{ alt: 'Hero', url: 'https://example.com/hero.png' }]);

    const fm = formatJinaText(res, 'frontmatter');
    expect(fm).toContain('title: "SEO Architecture"');
    expect(fm).toContain('provider: "Jina AI Reader (r.jina.ai)"');

    const doc = formatJinaText(res, 'document');
    expect(doc).toContain('<document title="SEO Architecture"');
    expect(doc).toContain('</document>');

    const plain = stripMarkdownToPlain(res.content);
    expect(plain).toBe('Heading\n\nRead docs for core signals.');
  });
});

describe('/api/jina stateless handler & SSRF protection', () => {
  it('rejects non-POST requests and missing credentials', async () => {
    const getRes = await handleJinaRequest(new Request('http://localhost/api/jina', { method: 'GET' }));
    expect(getRes.status).toBe(405);

    const noKeyRes = await handleJinaRequest(
      new Request('http://localhost/api/jina', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com' }),
      })
    );
    expect(noKeyRes.status).toBe(400);
    const body = await noKeyRes.json();
    expect(body.error).toContain('Jina AI Reader API key');
  });

  it('rejects SSRF loopback targets via handleApiRequest before upstream fetch', async () => {
    const res = await handleApiRequest(
      new Request('http://localhost/api/jina', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: 'jina_dummy',
          url: 'http://127.0.0.1:8080/internal-admin',
        }),
      })
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    const body = await res.json();
    expect(body.ok).toBe(false);
  });
});
