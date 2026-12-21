import { describe, expect, it } from 'vitest';
import {
  applyMarkdownCleanup,
  buildHtmlExport,
  computeMarkdownStats,
  csvToMarkdownTable,
  extractMarkdownOutline,
  htmlToMarkdown,
  renderMarkdownToHtml,
  STARTER_MARKDOWN,
} from '../markdown-editor-service';

describe('markdown-editor-service', () => {
  it('extracts outline headings while ignoring fenced code blocks', () => {
    const md = '# Title\n\n```md\n# Not A Heading\n```\n\n## Section Two\n### Sub';
    const outline = extractMarkdownOutline(md);
    expect(outline.map((h) => [h.level, h.text])).toEqual([
      [1, 'Title'],
      [2, 'Section Two'],
      [3, 'Sub'],
    ]);
  });

  it('renders GFM tables, task lists, code blocks and blocks unsafe javascript: links', () => {
    const md = [
      '# Hello',
      '- [x] Done task',
      '[Safe](https://example.com) and [Bad](javascript:alert(1))',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
    ].join('\n');
    const html = renderMarkdownToHtml(md);
    expect(html).toContain('<h1 id="hello">Hello</h1>');
    expect(html).toContain('type="checkbox" disabled checked');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain('javascript:alert');
    expect(html).toContain('<table><thead><tr><th>Col A</th><th>Col B</th></tr></thead>');
  });

  it('applies code-fence-safe cleanup transforms', () => {
    const md = '# One\n# Two\n[Link](https://example.com) **bold**\n```\n# Keep\n[Keep](https://x.com)\n```';
    const noLinks = applyMarkdownCleanup(md, 'strip_links');
    expect(noLinks).toContain('Link **bold**');
    expect(noLinks).toContain('[Keep](https://x.com)');

    const normH = applyMarkdownCleanup(md, 'normalise_headings');
    expect(normH).toContain('# One\n## Two');
    expect(normH).toContain('# Keep');
  });

  it('converts HTML and CSV/TSV to clean GFM', () => {
    const fromHtml = htmlToMarkdown('<h1>Heading</h1><p>Visit <a href="https://example.com">Example</a> for <strong>SEO</strong>.</p>');
    expect(fromHtml).toContain('# Heading');
    expect(fromHtml).toContain('[Example](https://example.com)');
    expect(fromHtml).toContain('**SEO**');

    const table = csvToMarkdownTable('Term,Volume\nSEO,12000\n"A, B",400');
    expect(table).toContain('| Term | Volume |');
    expect(table).toContain('| A, B | 400 |');
  });

  it('builds standalone HTML documents and computes starter stats', () => {
    const stats = computeMarkdownStats(STARTER_MARKDOWN);
    expect(stats.words).toBeGreaterThan(50);
    expect(stats.headings).toBeGreaterThanOrEqual(4);

    const fullHtml = buildHtmlExport('# Hi\n\n```ts\nconst x = 1;\n```', {
      mode: 'full',
      baseTheme: 'dark',
      codeTheme: 'dracula',
      lineNumbers: true,
      customCss: 'h1 { color: red; }',
      title: 'Test Doc',
    });
    expect(fullHtml).toContain('<!doctype html>');
    expect(fullHtml).toContain('<title>Test Doc</title>');
    expect(fullHtml).toContain('h1 { color: red; }');
    expect(fullHtml).toContain('md-code-ln');
  });
});
