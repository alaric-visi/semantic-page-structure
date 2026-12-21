/**
 * Jina AI Reader (`r.jina.ai`) client helpers, header builder, LLM formatting
 * wrappers, token-budget chunker and links/images parser adapted cleanly from
 * https://github.com/alaric-visi/jina-ai-fetch-website.
 */

import type { JinaApiConfig } from './api-keys';

export type JinaReturnFormat = 'markdown' | 'text' | 'html';
export type JinaEngine = 'auto' | 'browser' | 'direct';
export type JinaWrapperMode =
  | 'raw'
  | 'frontmatter'
  | 'document'
  | 'chunks'
  | 'links'
  | 'prompt'
  | 'compare'
  | 'batch';

export interface JinaRequestOptions {
  returnFormat?: JinaReturnFormat;
  engine?: JinaEngine;
  targetSelector?: string;
  removeSelector?: string;
  waitForSelector?: string;
  retainImages?: 'all' | 'alt' | 'none';
  linkStyle?: 'inline' | 'referenced' | 'none';
  removeOverlay?: boolean;
  noCache?: boolean;
  timeoutSec?: number;
  maxTokens?: number;
}

export interface JinaLinkItem {
  text: string;
  url: string;
}

export interface JinaImageItem {
  alt: string;
  url: string;
}

export interface JinaChunk {
  index: number;
  heading: string;
  tokens: number;
  chars: number;
  text: string;
}

export interface JinaExtractResult {
  ok: boolean;
  url: string;
  title: string;
  description?: string;
  content: string;
  format: JinaReturnFormat;
  engine: JinaEngine;
  tokens?: number;
  links: JinaLinkItem[];
  images: JinaImageItem[];
  fetchedAt: string;
  latencyMs?: number;
  citation: string;
  isMock?: boolean;
}

export interface JinaTestResult {
  ok: boolean;
  message: string;
  latencyMs?: number;
  sampleTitle?: string;
  tokens?: number;
}

export const JINA_CITATION = 'Source: Jina AI Reader API (r.jina.ai)';

/** Approximate GPT-style token count (~4 chars/token). */
export function estimateTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

/**
 * Builds HTTP headers matching Jina Reader's API conventions (mirrored from
 * `buildHeaders()` in alaric-visi/jina-ai-fetch-website).
 */
export function buildJinaRequestHeaders(
  apiKey: string,
  opts: JinaRequestOptions = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey.trim()}`,
    Accept: 'application/json',
    'X-Return-Format': opts.returnFormat || 'markdown',
    'X-With-Links-Summary': 'true',
    'X-With-Images-Summary': 'true',
  };

  if (opts.engine && opts.engine !== 'auto') {
    headers['X-Engine'] = opts.engine;
  }
  const targetSel = opts.targetSelector?.trim();
  if (targetSel) headers['X-Target-Selector'] = targetSel;

  const removeSel = opts.removeSelector?.trim();
  if (removeSel) headers['X-Remove-Selector'] = removeSel;

  const waitSel = opts.waitForSelector?.trim();
  if (waitSel) headers['X-Wait-For-Selector'] = waitSel;

  if (opts.retainImages && opts.retainImages !== 'all') {
    headers['X-Retain-Images'] = opts.retainImages;
  }
  if (opts.linkStyle === 'referenced') {
    headers['X-Md-Link-Style'] = 'referenced';
  } else if (opts.linkStyle === 'none') {
    headers['X-Retain-Links'] = 'none';
  }
  if (opts.removeOverlay) {
    headers['X-Remove-Overlay'] = 'true';
  }
  if (opts.noCache) {
    headers['X-No-Cache'] = 'true';
  }
  if (typeof opts.timeoutSec === 'number' && opts.timeoutSec >= 1 && opts.timeoutSec <= 180) {
    headers['X-Timeout'] = String(Math.round(opts.timeoutSec));
  }
  if (typeof opts.maxTokens === 'number' && opts.maxTokens >= 500) {
    headers['X-Max-Tokens'] = String(Math.round(opts.maxTokens));
  }
  return headers;
}

/** Strips Markdown syntax into clean readable plain text. */
export function stripMarkdownToPlain(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*>\s+/gm, '')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Formats Jina extraction content with an LLM-ready wrapper or plain text strip. */
export function formatJinaText(
  res: JinaExtractResult,
  wrapper: 'raw' | 'frontmatter' | 'document' | 'plain'
): string {
  if (wrapper === 'plain') {
    return res.format === 'text' ? res.content : stripMarkdownToPlain(res.content);
  }
  if (wrapper === 'frontmatter') {
    const safeTitle = (res.title || 'Untitled Page').replace(/"/g, '\\"');
    const safeDesc = res.description ? `description: "${res.description.replace(/"/g, '\\"')}"\n` : '';
    const tokenLine = res.tokens != null ? `tokens: ${res.tokens}\n` : '';
    return (
      `---\n` +
      `title: "${safeTitle}"\n` +
      `source: "${res.url}"\n` +
      safeDesc +
      `fetched_at: "${res.fetchedAt}"\n` +
      `provider: "Jina AI Reader (r.jina.ai)"\n` +
      tokenLine +
      `---\n\n${res.content}`
    );
  }
  if (wrapper === 'document') {
    const escAttr = (v: string) =>
      v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const attrs = [
      `title="${escAttr(res.title || 'Untitled Page')}"`,
      `source="${escAttr(res.url)}"`,
      `fetched_at="${escAttr(res.fetchedAt)}"`,
      ...(res.tokens != null ? [`tokens="${res.tokens}"`] : []),
    ].join(' ');
    return `<document ${attrs}>\n${res.content}\n</document>`;
  }
  return res.content;
}

/**
 * Packs Markdown / text into retrieval chunks near a target token budget,
 * keeping headings attached to their following paragraph where possible.
 */
export function packChunks(text: string, targetTokens = 350): JinaChunk[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const budget = Math.max(80, Math.min(4000, Math.round(targetTokens)));
  const maxChars = budget * 4;
  const blocks = clean
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: JinaChunk[] = [];
  let activeHeading = '';
  let chunkHeading = '';
  let buf: string[] = [];
  let bufLen = 0;

  const flush = () => {
    if (!buf.length) return;
    const joined = buf.join('\n\n');
    chunks.push({
      index: chunks.length,
      heading: chunkHeading || activeHeading || 'Document',
      tokens: estimateTokens(joined),
      chars: joined.length,
      text: joined,
    });
    buf = [];
    bufLen = 0;
    chunkHeading = '';
  };

  for (const block of blocks) {
    const headingMatch = block.match(/^(#{1,6})\s+(.+)/);
    if (headingMatch) {
      const nextHeading = headingMatch[2].trim();
      if (bufLen > maxChars * 0.45 || (buf.length > 0 && chunkHeading && chunkHeading !== nextHeading)) {
        flush();
      }
      activeHeading = nextHeading;
      if (!chunkHeading) chunkHeading = nextHeading;
    } else if (!chunkHeading && activeHeading) {
      chunkHeading = activeHeading;
    }

    if (block.length > maxChars) {
      flush();
      // Split oversized block cleanly along sentence/line boundaries
      const parts = block.split(/(?<=[.!?])\s+|\n/);
      let piece = '';
      for (const part of parts) {
        if (piece && piece.length + part.length + 1 > maxChars) {
          buf.push(piece.trim());
          flush();
          piece = part;
        } else {
          piece = piece ? `${piece} ${part}` : part;
        }
      }
      if (piece.trim()) {
        buf.push(piece.trim());
        flush();
      }
      continue;
    }

    if (bufLen > 0 && bufLen + block.length + 2 > maxChars) {
      flush();
    }
    buf.push(block);
    bufLen += block.length + 2;
  }
  flush();

  return chunks;
}

export function toChunksJsonl(chunks: ReadonlyArray<JinaChunk>, url: string, title: string): string {
  return chunks
    .map((c) =>
      JSON.stringify({
        id: `${title || url}#chunk-${c.index + 1}`,
        url,
        title,
        chunk_index: c.index,
        heading: c.heading,
        tokens: c.tokens,
        text: c.text,
      })
    )
    .join('\n');
}

function normalizeSummaryMap(
  raw: unknown,
  fallbackItems: Array<{ a: string; b: string }>
): Array<{ a: string; b: string }> {
  const seen = new Set<string>();
  const out: Array<{ a: string; b: string }> = [];

  const pushPair = (a: string, b: string) => {
    const url = b.trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ a: a.trim() || url, b: url });
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        pushPair('', item);
      } else if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const label = String(rec.text ?? rec.alt ?? rec.title ?? '');
        const url = String(rec.url ?? rec.href ?? rec.src ?? '');
        pushPair(label, url);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string') {
        // Jina links summary can map label -> url or url -> label; detect scheme cleanly
        if (/^https?:\/\//i.test(v) || v.startsWith('/')) pushPair(k, v);
        else pushPair(v, k);
      }
    }
  }

  for (const item of fallbackItems) pushPair(item.a, item.b);
  return out;
}

export function extractMarkdownLinksAndImages(content: string): {
  links: JinaLinkItem[];
  images: JinaImageItem[];
} {
  const images: JinaImageItem[] = [];
  const imgRe = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const m of content.matchAll(imgRe)) {
    images.push({ alt: (m[1] || '').trim(), url: m[2].trim() });
  }

  const links: JinaLinkItem[] = [];
  const linkRe = /(?:^|[^!])\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const m of content.matchAll(linkRe)) {
    links.push({ text: m[1].trim(), url: m[2].trim() });
  }

  return { links, images };
}

/** Parses either Jina Reader JSON envelope `{ data: ... }` or plain text body. */
export function parseJinaResponsePayload(
  rawBody: string,
  fallbackUrl: string,
  opts: { format: JinaReturnFormat; engine: JinaEngine; latencyMs?: number }
): JinaExtractResult {
  let title = '';
  let resolvedUrl = fallbackUrl;
  let description = '';
  let content = rawBody.trim();
  let tokens: number | undefined;
  let rawLinks: unknown;
  let rawImages: unknown;

  try {
    const parsed = JSON.parse(rawBody) as {
      data?: Record<string, unknown>;
      title?: string;
      url?: string;
      content?: string;
    };
    const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : (parsed as Record<string, unknown>);
    if (data && typeof data === 'object') {
      if (typeof data.title === 'string') title = data.title.trim();
      if (typeof data.url === 'string' && data.url.trim()) resolvedUrl = data.url.trim();
      if (typeof data.description === 'string') description = data.description.trim();
      const bodyCandidate =
        (typeof data.content === 'string' && data.content) ||
        (typeof data.markdown === 'string' && data.markdown) ||
        (typeof data.html === 'string' && data.html) ||
        (typeof data.text === 'string' && data.text) ||
        '';
      if (bodyCandidate) content = bodyCandidate.trim();
      const usage = data.usage as { tokens?: unknown } | undefined;
      if (usage && typeof usage.tokens === 'number' && Number.isFinite(usage.tokens)) {
        tokens = usage.tokens;
      }
      rawLinks = data.links;
      rawImages = data.images;
    }
  } catch {
    // Plain text / Markdown response from upstream; parse metadata header if present
    const titleMatch = content.match(/^Title:\s*(.+)$/m);
    if (titleMatch) title = titleMatch[1].trim();
  }

  const mdExtracted = extractMarkdownLinksAndImages(content);
  const links = normalizeSummaryMap(
    rawLinks,
    mdExtracted.links.map((l) => ({ a: l.text, b: l.url }))
  ).map((p) => ({ text: p.a, url: p.b }));

  const images = normalizeSummaryMap(
    rawImages,
    mdExtracted.images.map((img) => ({ a: img.alt, b: img.url }))
  ).map((p) => ({ alt: p.a, url: p.b }));

  return {
    ok: true,
    url: resolvedUrl || fallbackUrl,
    title: title || resolvedUrl || 'Extracted Document',
    ...(description ? { description } : {}),
    content,
    format: opts.format,
    engine: opts.engine,
    tokens: tokens ?? estimateTokens(content),
    links,
    images,
    fetchedAt: new Date().toISOString(),
    latencyMs: opts.latencyMs,
    citation: JINA_CITATION,
  };
}

export async function testJinaKey(config: JinaApiConfig): Promise<JinaTestResult> {
  try {
    const res = await fetch('/api/jina', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        apiKey: config.key,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      message?: string;
      latencyMs?: number;
      sampleTitle?: string;
      tokens?: number;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        message: data.error || data.message || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      message: data.message || 'Jina AI Reader API key verified.',
      latencyMs: data.latencyMs,
      sampleTitle: data.sampleTitle,
      tokens: data.tokens,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error checking Jina AI key.',
    };
  }
}

export async function fetchJinaExtract(params: {
  url?: string;
  html?: string;
  config: JinaApiConfig;
  options?: JinaRequestOptions;
}): Promise<JinaExtractResult> {
  const { url = '', html = '', config, options = {} } = params;
  const res = await fetch('/api/jina', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'extract',
      apiKey: config.key,
      url,
      html,
      options: {
        returnFormat: options.returnFormat ?? config.returnFormat ?? 'markdown',
        engine: options.engine ?? config.engine ?? 'auto',
        retainImages: options.retainImages ?? config.retainImages ?? 'all',
        linkStyle: options.linkStyle ?? config.linkStyle ?? 'inline',
        removeOverlay: options.removeOverlay ?? Boolean(config.removeOverlay),
        targetSelector: options.targetSelector,
        removeSelector: options.removeSelector,
        waitForSelector: options.waitForSelector,
        noCache: options.noCache,
        timeoutSec: options.timeoutSec,
        maxTokens: options.maxTokens,
      },
    }),
  });

  const data = (await res.json()) as JinaExtractResult & { error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Jina Reader returned HTTP ${res.status}.`);
  }
  return data;
}
