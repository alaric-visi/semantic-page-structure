/**
 * Stateless server-side proxy for Jina AI LLM Search (`https://s.jina.ai`)
 * and single-URL reader mode (`https://r.jina.ai`), enforcing SSRF validation
 * on URLs and keeping the browser CSP tight.
 */

import { jsonResponse, upstreamStatus } from './http-json';
import {
  asReadableUrl,
  parseSearchResponse,
  parseSites,
} from './jina-search-service';
import { FetchError, validateSafeUrl } from './safe-fetch';

const JINA_SEARCH_BASE = 'https://s.jina.ai';
const JINA_READER_BASE = 'https://r.jina.ai';
const SEARCH_TIMEOUT_MS = 28_000;

export interface JinaSearchProxyPayload {
  apiKey?: string;
  query?: string;
  sites?: string[];
  noCache?: boolean;
  noContent?: boolean;
}

function mapUpstreamError(status: number, bodyText: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText) as { message?: string; error?: string };
    detail = parsed.message || parsed.error || '';
  } catch {
    detail = bodyText.slice(0, 180).trim();
  }
  if (status === 401 || status === 403) {
    return `Jina AI rejected the API key (${status}). ${detail || 'Check your Bearer key in Integrations.'}`;
  }
  if (status === 402) {
    return `Jina AI quota or balance exhausted (402). ${detail}`.trim();
  }
  if (status === 429) {
    return `Jina AI rate limit exceeded (429). Retry shortly.`;
  }
  return `Jina Search returned HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

export async function handleJinaSearchRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'POST only.' }, 405);
  }

  let payload: JinaSearchProxyPayload;
  try {
    payload = (await request.json()) as JinaSearchProxyPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Request body must be valid JSON.' }, 400);
  }

  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: 'Please provide your Jina AI API key on the Integrations page.' },
      400
    );
  }

  const rawQuery = (payload.query || '').trim();
  if (!rawQuery) {
    return jsonResponse({ ok: false, error: 'Enter a search query or URL.' }, 400);
  }

  const readableUrl = asReadableUrl(rawQuery);
  const sites = Array.isArray(payload.sites)
    ? parseSites(payload.sites.join(','))
    : [];

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
  if (payload.noCache) headers['X-No-Cache'] = 'true';
  if (!readableUrl && payload.noContent) headers['X-Respond-With'] = 'no-content';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  const t0 = Date.now();

  try {
    let endpoint = '';
    if (readableUrl) {
      await validateSafeUrl(readableUrl);
      endpoint = `${JINA_READER_BASE}/${encodeURIComponent(readableUrl)}`;
    } else {
      const siteClause = sites.length
        ? ` ${sites.map((s) => `site:${s}`).join(' OR ')}`
        : '';
      endpoint = `${JINA_SEARCH_BASE}/${encodeURIComponent(`${rawQuery}${siteClause}`)}`;
    }

    const upstream = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const rawBody = await upstream.text();
    const latencyMs = Date.now() - t0;

    if (!upstream.ok) {
      return jsonResponse(
        { ok: false, error: mapUpstreamError(upstream.status, rawBody) },
        upstreamStatus(upstream.status)
      );
    }

    const result = parseSearchResponse(
      rawBody,
      rawQuery,
      readableUrl ? 'read' : 'search',
      readableUrl ? [] : sites,
      latencyMs
    );
    return jsonResponse(result, 200);
  } catch (err) {
    if (err instanceof FetchError) {
      return jsonResponse({ ok: false, error: err.message }, err.statusCode);
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse({ ok: false, error: 'Jina LLM Search request timed out.' }, 504);
    }
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Jina LLM Search failed.' },
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
