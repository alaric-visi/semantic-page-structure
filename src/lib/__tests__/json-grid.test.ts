import { describe, it, expect } from 'vitest';
import {
  LosslessNumber,
  findMatches,
  formatPath,
  getAtPath,
  parseJson,
  stringifyJson,
  toCsv,
} from '../json-tools';
import { measureColumnSizing } from '../json-grid';

describe('JSON Grid View Tools (json-tools)', () => {
  it('parses JSON losslessly including large integers beyond MAX_SAFE_INTEGER', () => {
    const parsed = parseJson('{"id": 9007199254740993, "name": "seo"}') as Record<
      string,
      unknown
    >;
    expect(parsed.id).toBeInstanceOf(LosslessNumber);
    expect(String(parsed.id)).toBe('9007199254740993');
    expect(stringifyJson(parsed as any)).toContain('9007199254740993');
  });

  it('formats paths cleanly in JS, JSONPath, and jq syntax', () => {
    const path = ['top_keywords', 0, 'keyword'];
    expect(formatPath(path, 'js')).toBe('data.top_keywords[0].keyword');
    expect(formatPath(path, 'jsonpath')).toBe('$.top_keywords[0].keyword');
    expect(formatPath(path, 'jq')).toBe('.top_keywords[0].keyword');

    const root = {
      top_keywords: [{ keyword: 'technical seo' }],
    };
    expect(getAtPath(root, path)).toBe('technical seo');
  });

  it('finds case-insensitive matches across keys and primitive values', () => {
    const sample = {
      page: { title: 'Heading Hierarchy Guide' },
      top_keywords: [
        { keyword: 'heading hierarchy', relevance: 92 },
        { keyword: 'crawl budget', relevance: 78 },
      ],
    };
    const { matches, truncated } = findMatches(sample, 'heading', 100);
    expect(truncated).toBe(false);
    expect(matches.length).toBe(2);
    expect(matches[0].path).toEqual(['page', 'title']);
    expect(matches[1].path).toEqual(['top_keywords', 0, 'keyword']);
  });

  it('exports homogeneous object arrays to formula-safe UTF-8 CSV with BOM', () => {
    const csv = toCsv([
      { keyword: 'seo', relevance: 95, formula: '=cmd|calc' },
      { keyword: 'meta tags', relevance: 80, formula: 'ok' },
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('keyword,relevance,formula');
    expect(csv).toContain("'=cmd|calc");
  });

  it('computes content-aware column sizing for compact, text, wide URL, and nested columns', () => {
    const rows = [
      {
        rank: 1,
        keyword: 'technical seo architecture',
        url: 'https://example.co.uk/guides/technical-seo-architecture',
        heading_keywords: [{ keyword: 'technical seo', relevance: 100 }],
      },
      {
        rank: 2,
        keyword: 'crawl budget',
        url: 'https://example.co.uk/guides/crawl-budget-optimization-deep-dive',
        heading_keywords: [{ keyword: 'crawl budget', relevance: 84 }],
      },
    ];

    expect(measureColumnSizing(rows, 'rank').colClass).toBe('jg-col-compact');
    expect(measureColumnSizing(rows, 'keyword').colClass).toBe('jg-col-text');
    expect(measureColumnSizing(rows, 'url').colClass).toBe('jg-col-wide');
    expect(measureColumnSizing(rows, 'heading_keywords').colClass).toBe('jg-col-nested');

    expect(measureColumnSizing(rows, 'url').minWidthPx).toBeGreaterThan(
      measureColumnSizing(rows, 'rank').minWidthPx,
    );
    expect(measureColumnSizing(rows, 'heading_keywords').minWidthPx).toBeGreaterThanOrEqual(260);
  });
});
