/**
 * Jina AI LLM Search (`s.jina.ai` / `r.jina.ai`) pure helpers, cleanup pipeline,
 * token-budgeted output builder and client caller adapted from
 * https://github.com/alaric-visi/jina-ai-llm-search.
 */

import type { JinaApiConfig } from './api-keys';
import { estimateTokens } from './jina-service';

export type LlmSearchFormat = 'markdown' | 'xml' | 'json';
export type LlmPromptPreset = 'none' | 'citations' | 'quote_first' | 'summarise';

export interface LlmSearchSource {
  id: string;
  title: string;
  url: string;
  domain: string;
  description?: string;
  content: string;
  included: boolean;
  publishedTime?: string;
}

export interface LlmSearchResult {
  ok: boolean;
  mode: 'search' | 'read';
  query: string;
  sites: string[];
  sources: LlmSearchSource[];
  fetchedAt: string;
  latencyMs?: number;
  citation: string;
  isMock?: boolean;
}

export interface LlmOutputResult {
  text: string;
  ext: 'md' | 'txt' | 'json';
  mime: string;
  includedCount: number;
  rawTokens: number;
  cleanedTokens: number;
  outputTokens: number;
  truncatedCount: number;
  overBudget: boolean;
}

export const JINA_SEARCH_CITATION = 'Source: Jina AI Search API (s.jina.ai)';
export const JINA_READER_CITATION = 'Source: Jina AI Reader API (r.jina.ai)';

export const LLM_BUDGET_PRESETS = [
  4000, 8000, 16000, 32000, 64000, 128000, 200000, 1000000,
] as const;

export const LLM_SOURCE_CAP_PRESETS = [
  0, 250, 500, 1000, 2000, 4000, 8000,
] as const;

export { estimateTokens };

/** Extracts normalised unique domains from comma, space or newline separated input. */
export function parseSites(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part
      .trim()
      .replace(/^site:/i, '')
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .toLowerCase();
    if (!cleaned || !cleaned.includes('.') || /[^a-z0-9.-]/.test(cleaned)) continue;
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

/** Returns a normalised http(s) URL when the user pasted a single webpage URL, else null. */
export function asReadableUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    if ((u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.')) {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function domainOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

const BOILERPLATE_LINE_RE =
  /^(skip to (main )?content|jump to content|toggle navigation|open menu|close menu|accept (all )?cookies?|reject (all )?cookies?|manage cookies|cookie settings|share this( page| article)?|back to top|was this page helpful\??|sign in|log in|sign up|subscribe( to our newsletter)?|follow us( on)?|privacy policy|terms of service|all rights reserved\.?)$/i;

const LINK_ONLY_LINE_RE = /^\s*(?:[-*+]\s+)?\[[^\]]+\]\([^)]+\)\s*$/;
const PIPE_NAV_LINE_RE = /^\s*(?:\[[^\]]+\]\([^)]+\)\s*[|•·]\s*){2,}\[[^\]]+\]\([^)]+\)\s*$/;

/**
 * Code-fence-aware boilerplate cleanup pipeline adapted from `cleanContent`
 * in `alaric-visi/jina-ai-llm-search`. Preserves fenced ``` and ~~~ blocks intact.
 */
export function cleanContent(raw: string): string {
  if (!raw) return '';
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const step1: Array<{ text: string; inCode: boolean; isLinkOnly: boolean }> = [];
  let fenceMarker: string | null = null;

  for (const orig of lines) {
    const trimmed = orig.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0].repeat(3);
      if (!fenceMarker) {
        fenceMarker = marker;
      } else if (trimmed.startsWith(fenceMarker)) {
        fenceMarker = null;
      }
      step1.push({ text: orig, inCode: true, isLinkOnly: false });
      continue;
    }

    if (fenceMarker) {
      step1.push({ text: orig, inCode: true, isLinkOnly: false });
      continue;
    }

    // Outside code fences: strip linked/standalone markdown images
    let line = orig
      .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .trimEnd();
    const t = line.trim();

    if (!t) {
      step1.push({ text: '', inCode: false, isLinkOnly: false });
      continue;
    }
    if (BOILERPLATE_LINE_RE.test(t) || PIPE_NAV_LINE_RE.test(t)) {
      continue;
    }
    step1.push({
      text: line,
      inCode: false,
      isLinkOnly: LINK_ONLY_LINE_RE.test(t),
    });
  }

  // Filter runs of 4+ consecutive link-only navigation lines
  const filtered: Array<{ text: string; inCode: boolean }> = [];
  let i = 0;
  while (i < step1.length) {
    if (!step1[i].inCode && step1[i].isLinkOnly) {
      let j = i;
      while (j < step1.length && !step1[j].inCode && step1[j].isLinkOnly) j++;
      if (j - i >= 4) {
        i = j;
        continue;
      }
      for (let k = i; k < j; k++) filtered.push({ text: step1[k].text, inCode: false });
      i = j;
    } else {
      filtered.push({ text: step1[i].text, inCode: step1[i].inCode });
      i++;
    }
  }

  // Deduplicate repeated non-empty lines outside code fences & collapse extra blank lines
  const seen = new Set<string>();
  const out: string[] = [];
  let prevBlank = true;
  for (const item of filtered) {
    if (item.inCode) {
      out.push(item.text);
      prevBlank = false;
      continue;
    }
    const t = item.text.trim();
    if (!t) {
      if (!prevBlank) {
        out.push('');
        prevBlank = true;
      }
      continue;
    }
    if (t.length >= 24 && seen.has(t)) continue;
    if (t.length >= 24) seen.add(t);
    out.push(item.text);
    prevBlank = false;
  }

  return out.join('\n').trim();
}

/** Shifts Markdown headings downward inside prose (skipping code fences), capped at H6. */
export function demoteHeadings(md: string, levels = 2): string {
  if (!levels || levels <= 0) return md;
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let fenceMarker: string | null = null;
  return lines
    .map((line) => {
      const trimmed = line.trim();
      const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
      if (fenceMatch) {
        const marker = fenceMatch[1][0].repeat(3);
        if (!fenceMarker) fenceMarker = marker;
        else if (trimmed.startsWith(fenceMarker)) fenceMarker = null;
        return line;
      }
      if (fenceMarker) return line;
      const hm = line.match(/^(#{1,6})(\s+.+)$/);
      if (!hm) return line;
      const nextLvl = Math.min(6, hm[1].length + levels);
      return `${'#'.repeat(nextLvl)}${hm[2]}`;
    })
    .join('\n');
}

/**
 * Truncates text to an approximate token cap at paragraph, line or word boundaries,
 * safely closing any open fenced code block if the cut lands inside one.
 */
export function truncateToTokens(
  text: string,
  capTokens: number
): { text: string; truncated: boolean } {
  if (!capTokens || capTokens <= 0) return { text, truncated: false };
  const maxChars = Math.round(capTokens * 4);
  if (text.length <= maxChars) return { text, truncated: false };

  const minCut = Math.floor(maxChars * 0.5);
  let cut = text.lastIndexOf('\n\n', maxChars);
  if (cut < minCut) cut = text.lastIndexOf('\n', maxChars);
  if (cut < minCut) cut = text.lastIndexOf(' ', maxChars);
  if (cut < minCut) cut = maxChars;

  let slice = text.slice(0, cut).trimEnd();
  // Safely close any open fenced code block left dangling by truncation
  let fenceMarker: string | null = null;
  for (const line of slice.split('\n')) {
    const trimmed = line.trim();
    const m = trimmed.match(/^(`{3,}|~{3,})/);
    if (!m) continue;
    const marker = m[1][0].repeat(3);
    if (!fenceMarker) fenceMarker = marker;
    else if (trimmed.startsWith(fenceMarker)) fenceMarker = null;
  }
  if (fenceMarker) {
    slice += `\n${fenceMarker}`;
  }
  return { text: `${slice}\n\n[…truncated]`, truncated: true };
}

/** Parses Jina Search (`s.jina.ai`) or Reader (`r.jina.ai`) JSON/text payloads into sources. */
export function parseSearchResponse(
  rawBody: string,
  query: string,
  mode: 'search' | 'read' = 'search',
  sites: string[] = [],
  latencyMs?: number
): LlmSearchResult {
  const sources: LlmSearchSource[] = [];

  try {
    const parsed = JSON.parse(rawBody) as {
      data?: unknown;
    };
    const data = parsed?.data;

    if (mode === 'search' && Array.isArray(data)) {
      data.forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const rec = item as Record<string, unknown>;
        const url = String(rec.url ?? '').trim();
        const title = String(rec.title ?? '').trim() || url || `Source ${idx + 1}`;
        const content = String(rec.content ?? rec.description ?? '').trim();
        if (!url && !content) return;
        sources.push({
          id: `s-${idx + 1}`,
          title,
          url,
          domain: domainOf(url),
          description: typeof rec.description === 'string' ? rec.description.trim() : undefined,
          content,
          included: true,
          publishedTime: typeof rec.publishedTime === 'string' ? rec.publishedTime : undefined,
        });
      });
    } else if (data && typeof data === 'object') {
      const rec = data as Record<string, unknown>;
      const url = String(rec.url ?? query).trim();
      const title = String(rec.title ?? '').trim() || url;
      const content = String(rec.content ?? rec.markdown ?? rec.text ?? '').trim();
      if (content) {
        sources.push({
          id: 's-1',
          title,
          url,
          domain: domainOf(url),
          description: typeof rec.description === 'string' ? rec.description.trim() : undefined,
          content,
          included: true,
        });
      }
    }
  } catch {
    // Plain text fallback for non-JSON responses
    const text = rawBody.trim();
    if (text) {
      sources.push({
        id: 's-1',
        title: mode === 'read' ? query : `Results for "${query}"`,
        url: mode === 'read' ? query : '',
        domain: mode === 'read' ? domainOf(query) : '',
        content: text,
        included: true,
      });
    }
  }

  return {
    ok: true,
    mode,
    query,
    sites,
    sources,
    fetchedAt: new Date().toISOString(),
    latencyMs,
    citation: mode === 'read' ? JINA_READER_CITATION : JINA_SEARCH_CITATION,
  };
}

function promptPresetText(preset: LlmPromptPreset, query: string): string {
  const q = query.trim() || 'the topic';
  if (preset === 'citations') {
    return `Answer "${q}" using only the sources above. Cite supporting sources inline as [1], [2], etc. and note any gaps.`;
  }
  if (preset === 'quote_first') {
    return `First extract direct relevant quotes with source numbers [1], [2] for "${q}", then synthesise a concise grounded answer.`;
  }
  if (preset === 'summarise') {
    return `Summarise the key findings, consensus points and disagreements across the sources above regarding "${q}".`;
  }
  return '';
}

/** Compiles selected sources into Markdown, XML or JSON output with token caps and cleanup. */
export function buildLlmSearchOutput(params: {
  result: LlmSearchResult;
  format: LlmSearchFormat;
  cleanup: boolean;
  demoteLevels: number;
  perSourceCap: number;
  totalBudget: number;
  promptPreset: LlmPromptPreset;
}): LlmOutputResult {
  const {
    result,
    format,
    cleanup,
    demoteLevels,
    perSourceCap,
    totalBudget,
    promptPreset,
  } = params;

  const active = result.sources.filter((s) => s.included);
  let rawTokens = 0;
  let cleanedTokens = 0;
  let truncatedCount = 0;

  const prepared = active.map((s, idx) => {
    rawTokens += estimateTokens(s.content);
    let body = cleanup ? cleanContent(s.content) : s.content.trim();
    cleanedTokens += estimateTokens(body);
    if (perSourceCap > 0) {
      const cut = truncateToTokens(body, perSourceCap);
      body = cut.text;
      if (cut.truncated) truncatedCount++;
    }
    if (format === 'markdown' && demoteLevels > 0) {
      body = demoteHeadings(body, demoteLevels);
    }
    return {
      index: idx + 1,
      title: s.title,
      url: s.url,
      domain: s.domain,
      description: s.description,
      body,
      tokens: estimateTokens(body),
    };
  });

  const instruction = promptPresetText(promptPreset, result.query);
  let text = '';

  if (format === 'markdown') {
    const header = [
      `# LLM Search Sources: ${result.query}`,
      '',
      `> ${result.citation} · ${prepared.length} source(s) · Fetched ${result.fetchedAt}`,
      '',
    ];
    const body = prepared.map(
      (s) =>
        `## [${s.index}] ${s.title}\n\n` +
        (s.url ? `Source: ${s.url}\n\n` : '') +
        `${s.body}\n`
    );
    text = [...header, ...body].join('\n');
    if (instruction) text += `\n---\n\n### Prompt\n\n${instruction}\n`;
  } else if (format === 'xml') {
    const escAttr = (v: string) =>
      v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const nodes = prepared.map(
      (s) =>
        `<source index="${s.index}" title="${escAttr(s.title)}"${s.url ? ` url="${escAttr(s.url)}"` : ''}>\n${s.body}\n</source>`
    );
    text =
      `<sources query="${escAttr(result.query)}" provider="${escAttr(result.citation)}" count="${prepared.length}">\n` +
      nodes.join('\n\n') +
      `\n</sources>` +
      (instruction ? `\n\n<instructions>\n${instruction}\n</instructions>` : '');
  } else {
    text = JSON.stringify(
      {
        query: result.query,
        mode: result.mode,
        citation: result.citation,
        fetched_at: result.fetchedAt,
        ...(instruction ? { prompt: instruction } : {}),
        sources: prepared.map((s) => ({
          index: s.index,
          title: s.title,
          url: s.url,
          domain: s.domain,
          tokens: s.tokens,
          content: s.body,
        })),
      },
      null,
      2
    );
  }

  const outputTokens = estimateTokens(text);
  return {
    text,
    ext: format === 'markdown' ? 'md' : format === 'xml' ? 'txt' : 'json',
    mime:
      format === 'json'
        ? 'application/json;charset=utf-8'
        : format === 'markdown'
          ? 'text/markdown;charset=utf-8'
          : 'text/plain;charset=utf-8',
    includedCount: prepared.length,
    rawTokens,
    cleanedTokens,
    outputTokens,
    truncatedCount,
    overBudget: totalBudget > 0 && outputTokens > totalBudget,
  };
}

export async function runJinaLlmSearch(params: {
  query: string;
  config: JinaApiConfig;
  sites?: string[];
  noCache?: boolean;
  noContent?: boolean;
}): Promise<LlmSearchResult> {
  const res = await fetch('/api/jina-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: params.config.key,
      query: params.query,
      sites: params.sites ?? [],
      noCache: Boolean(params.noCache),
      noContent: Boolean(params.noContent),
    }),
  });
  const data = (await res.json()) as LlmSearchResult & { error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Jina Search returned HTTP ${res.status}.`);
  }
  return data;
}
