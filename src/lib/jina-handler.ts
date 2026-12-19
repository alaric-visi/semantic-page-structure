/**
 * Stateless server-side proxy for Jina AI Reader (`https://r.jina.ai`).
 * Enforces SSRF protection (`validateSafeUrl`) before fetching remote URLs,
 * accepts pasted `{ html }` extraction and keeps the client CSP tight.
 */

import { jsonResponse, upstreamStatus } from './http-json';
import {
  buildJinaRequestHeaders,
  parseJinaResponsePayload,
  type JinaEngine,
  type JinaRequestOptions,
  type JinaReturnFormat,
} from './jina-service';
import { FetchError, validateSafeUrl } from './safe-fetch';
import { withHttpsScheme } from './url';

const JINA_READER_BASE = 'https://r.jina.ai';
const JINA_TEST_URL = 'https://example.com';
const JINA_FETCH_TIMEOUT_MS = 28_000;

export interface JinaProxyPayload {
  action?: 'test' | 'extract';
  apiKey?: string;
  url?: string;
  html?: string;
  options?: JinaRequestOptions;
}

function mapJinaUpstreamError(status: number, bodyText: string): string {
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
    return `Jina AI rate limit exceeded (429). Retry shortly or wait before bulk extraction.`;
  }
  return `Jina Reader returned HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

async function callJinaReaderUpstream(opts: {
  apiKey: string;
  url?: string;
  html?: string;
  options: JinaRequestOptions;
}): Promise<{ rawBody: string; latencyMs: number }> {
  const { apiKey, url = '', html = '', options } = opts;
  const headers = buildJinaRequestHeaders(apiKey, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JINA_FETCH_TIMEOUT_MS);
  const t0 = Date.now();

  try {
    const isHtmlPost = Boolean(html.trim());
    const endpoint = isHtmlPost
      ? `${JINA_READER_BASE}/`
      : `${JINA_READER_BASE}/${encodeURIComponent(url)}`;

    const fetchInit: RequestInit = isHtmlPost
      ? {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            html,
            ...(url ? { url } : {}),
          }),
          signal: controller.signal,
        }
      : {
          method: 'GET',
          headers,
          signal: controller.signal,
        };

    const upstream = await fetch(endpoint, fetchInit);
    const rawBody = await upstream.text();
    const latencyMs = Date.now() - t0;

    if (!upstream.ok) {
      throw new FetchError(
        mapJinaUpstreamError(upstream.status, rawBody),
        upstreamStatus(upstream.status)
      );
    }

    return { rawBody, latencyMs };
  } catch (err) {
    if (err instanceof FetchError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new FetchError('Jina Reader request timed out.', 504);
    }
    throw new FetchError(
      err instanceof Error ? err.message : 'Failed to reach r.jina.ai.',
      502
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches rendered HTML for a public URL through Jina Reader (for JS-heavy SPAs)
 * and feeds cleanly into the main structural HTML analyser.
 */
export async function fetchJinaHtmlForAnalyze(
  rawUrl: string,
  opts: { apiKey: string; engine?: JinaEngine; removeOverlay?: boolean }
): Promise<{ html: string; finalUrl: string; title: string }> {
  const safeUrl = withHttpsScheme(rawUrl.trim());
  await validateSafeUrl(safeUrl);

  const engine: JinaEngine = opts.engine && opts.engine !== 'auto' ? opts.engine : 'browser';
  const { rawBody } = await callJinaReaderUpstream({
    apiKey: opts.apiKey,
    url: safeUrl,
    options: {
      returnFormat: 'html',
      engine,
      removeOverlay: opts.removeOverlay,
      timeoutSec: 22,
    },
  });

  const parsed = parseJinaResponsePayload(rawBody, safeUrl, {
    format: 'html',
    engine,
  });

  let html = parsed.content;
  // If upstream still returned plain markdown without HTML tags, wrap lines safely into semantic HTML
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    const escapedLines = html
      .split(/\r?\n{2,}/)
      .map((block) => {
        const trimmed = block.trim();
        if (!trimmed) return '';
        const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
        const escTxt = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (hMatch) {
          const lvl = hMatch[1].length;
          return `<h${lvl}>${escTxt(hMatch[2])}</h${lvl}>`;
        }
        return `<p>${escTxt(trimmed)}</p>`;
      })
      .filter(Boolean)
      .join('\n');
    const escTitle = parsed.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = `<!doctype html><html><head><title>${escTitle}</title></head><body>${escapedLines}</body></html>`;
  }

  return {
    html,
    finalUrl: parsed.url || safeUrl,
    title: parsed.title,
  };
}

export async function handleJinaRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'POST only.' }, 405);
  }

  let payload: JinaProxyPayload;
  try {
    payload = (await request.json()) as JinaProxyPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Request body must be valid JSON.' }, 400);
  }

  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: 'Please provide your Jina AI Reader API key on the Integrations page.' },
      400
    );
  }

  const opts: JinaRequestOptions = payload.options || {};
  const format: JinaReturnFormat =
    opts.returnFormat === 'text' || opts.returnFormat === 'html' ? opts.returnFormat : 'markdown';
  const engine: JinaEngine =
    opts.engine === 'browser' || opts.engine === 'direct' ? opts.engine : 'auto';

  if (payload.action === 'test') {
    try {
      const { rawBody, latencyMs } = await callJinaReaderUpstream({
        apiKey,
        url: JINA_TEST_URL,
        options: {
          returnFormat: 'markdown',
          engine: 'direct',
          timeoutSec: 12,
        },
      });
      const sample = parseJinaResponsePayload(rawBody, JINA_TEST_URL, {
        format: 'markdown',
        engine: 'direct',
        latencyMs,
      });
      return jsonResponse(
        {
          ok: true,
          message: 'Connected to Jina AI Reader (r.jina.ai).',
          latencyMs,
          sampleTitle: sample.title,
          tokens: sample.tokens,
        },
        200
      );
    } catch (err) {
      if (err instanceof FetchError) {
        return jsonResponse({ ok: false, error: err.message }, err.statusCode);
      }
      return jsonResponse(
        { ok: false, error: err instanceof Error ? err.message : 'Jina connection test failed.' },
        502
      );
    }
  }

  const rawUrl = typeof payload.url === 'string' ? payload.url.trim() : '';
  const rawHtml = typeof payload.html === 'string' ? payload.html.trim() : '';
  const targetUrl = rawUrl ? withHttpsScheme(rawUrl) : '';

  if (!targetUrl && !rawHtml) {
    return jsonResponse(
      { ok: false, error: 'Provide a URL or HTML snippet to extract via Jina AI.' },
      400
    );
  }

  try {
    if (targetUrl && !rawHtml) {
      await validateSafeUrl(targetUrl);
    }
    const { rawBody, latencyMs } = await callJinaReaderUpstream({
      apiKey,
      url: targetUrl,
      html: rawHtml,
      options: { ...opts, returnFormat: format, engine },
    });
    const parsed = parseJinaResponsePayload(rawBody, targetUrl || 'pasted-html', {
      format,
      engine,
      latencyMs,
    });
    return jsonResponse(parsed, 200);
  } catch (err) {
    if (err instanceof FetchError) {
      return jsonResponse({ ok: false, error: err.message }, err.statusCode);
    }
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Jina extraction failed.' },
      500
    );
  }
}
