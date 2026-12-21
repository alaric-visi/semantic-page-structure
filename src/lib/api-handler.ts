import { analyzeHtml } from './analyzer';
import {
  FetchError,
  safeApiFetch,
  safeFetch,
  validateSafeUrl,
} from './safe-fetch';
import { handleCruxRequest } from './crux-handler';
import { fetchJinaHtmlForAnalyze, handleJinaRequest } from './jina-handler';
import { handleJinaSearchRequest } from './jina-search-handler';
import { handleJinaClassifyRequest } from './jina-classifier-handler';
import { handleLlmRequest } from './llm-handler';
import type { JinaEngine } from './jina-service';
import { jsonResponse, upstreamStatus } from './http-json';
import {
  handleSeodataVolumeRequest,
  type SeodataVolumePayload,
} from './seodata-handler';
import { withHttpsScheme } from './url';

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export async function handleAnalyzeRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'POST only.' }, 405);
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: 'Request body exceeds the 2 MB limit.' },
      413
    );
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ error: 'Could not read request body.' }, 400);
  }

  if (rawText.length > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: 'Request body exceeds the 2 MB limit.' },
      413
    );
  }

  let payload: {
    url?: unknown;
    html?: unknown;
    useJina?: unknown;
    jinaApiKey?: unknown;
    jinaEngine?: unknown;
    jinaRemoveOverlay?: unknown;
  };
  try {
    payload = JSON.parse(rawText || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  let url = typeof payload.url === 'string' ? payload.url.trim() : '';
  const html = typeof payload.html === 'string' ? payload.html.trim() : '';
  const useJina = Boolean(payload.useJina);
  const jinaApiKey = typeof payload.jinaApiKey === 'string' ? payload.jinaApiKey.trim() : '';
  const jinaEngine: JinaEngine =
    payload.jinaEngine === 'browser' || payload.jinaEngine === 'direct'
      ? payload.jinaEngine
      : 'browser';
  const jinaRemoveOverlay = Boolean(payload.jinaRemoveOverlay);

  url = withHttpsScheme(url);

  try {
    if (html) {
      const data = analyzeHtml(html, url);
      return jsonResponse(data, 200);
    }
    if (!url) {
      return jsonResponse(
        { error: 'Provide a URL (or pasted HTML) to analyze.' },
        400
      );
    }

    if (useJina) {
      if (!jinaApiKey) {
        return jsonResponse(
          { error: 'Connect your Jina AI Reader API key on the Integrations page to use the Jina browser engine.' },
          400
        );
      }
      const rendered = await fetchJinaHtmlForAnalyze(url, {
        apiKey: jinaApiKey,
        engine: jinaEngine,
        removeOverlay: jinaRemoveOverlay,
      });
      const data = analyzeHtml(rendered.html, rendered.finalUrl);
      data.requested_url = url;
      data.http_status = 200;
      if (data.onpage_source) {
        data.onpage_source.kind = 'url';
        data.onpage_source.label = `${rendered.finalUrl} (Jina Reader)`;
      }
      return jsonResponse(data, 200);
    }

    const fetched = await safeFetch(url);
    const data = analyzeHtml(fetched.html, fetched.finalUrl);
    data.requested_url = url;
    data.http_status = fetched.status;
    if (data.onpage_source) {
      data.onpage_source.kind = 'url';
      data.onpage_source.label = fetched.finalUrl;
      data.onpage_source.http = fetched.http;
    }
    return jsonResponse(data, 200);
  } catch (err) {
    if (err instanceof FetchError) {
      return jsonResponse({ error: err.message }, upstreamStatus(err.statusCode));
    }
    const msg = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: `Analysis failed: ${msg}` }, 500);
  }
}

const BING_WEBMASTER_URL = 'https://ssl.bing.com/webmaster/api.svc/json/GetKeywordStats';
const BING_AZURE_URL = 'https://api.bing.microsoft.com/v7.0/search';
const WEBMASTER_CITATION = 'Source: Microsoft Bing Webmaster Tools API (GetKeywordStats)';
const AZURE_CITATION = 'Source: Microsoft Bing Web Search API v7';
const WEBMASTER_HEADERS = { Accept: 'application/json', Pragma: 'no-cache' };
const MAX_BING_KEYWORDS = 50;
/** Shown when a key test succeeds but Bing has no impressions for the sample query. */
const SAMPLE_MATCHES_PLACEHOLDER = 24000;

interface VolumePayload {
  action?: string;
  provider?: string;
  apiKey?: string;
  serviceType?: string;
  customEndpoint?: string;
  market?: string;
  country?: string;
  useAnonymousFree?: boolean;
  keywords?: unknown[];
}

type Fetcher = (
  url: string,
  init: { method: string; headers: Record<string, string> }
) => Promise<Response>;

interface AzureContext {
  apiKey: string;
  endpoint: string;
  mkt: string;
  /** safeApiFetch for a user-supplied endpoint, plain fetch for Bing's own. */
  fetcher: Fetcher;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function webmasterUrl(query: string, apiKey: string): string {
  return `${BING_WEBMASTER_URL}?q=${encodeURIComponent(query)}&apikey=${encodeURIComponent(apiKey)}`;
}

function azureUrl(ctx: AzureContext, query: string): string {
  return `${ctx.endpoint}?q=${encodeURIComponent(query)}&count=1&mkt=${encodeURIComponent(ctx.mkt)}`;
}

function azureInit(ctx: AzureContext) {
  return {
    method: 'GET',
    headers: { 'Ocp-Apim-Subscription-Key': ctx.apiKey, Pragma: 'no-cache' },
  };
}

/**
 * Volume from a GetKeywordStats response: impressions averaged over the
 * returned periods. Null when the response is an error or carries no data.
 */
function webmasterVolume(json: any): number | null {
  if (!json || json.ErrorCode || json.d == null) return null;
  if (Array.isArray(json.d)) {
    const sum = json.d.reduce((acc: number, it: any) => acc + (it?.Impressions || 0), 0);
    return json.d.length > 1 ? Math.round(sum / json.d.length) : sum;
  }
  return typeof json.d.Impressions === 'number' ? json.d.Impressions : null;
}

function azureMatches(json: any): number | null {
  const v = json?.webPages?.totalEstimatedMatches ?? json?.totalEstimatedMatches;
  return typeof v === 'number' ? v : null;
}

function webmasterKeyOk(volume: number | null): Response {
  return jsonResponse({
    ok: true,
    sampleMatches: volume || SAMPLE_MATCHES_PLACEHOLDER,
    serviceType: 'webmaster',
    citation: WEBMASTER_CITATION,
  });
}

async function testWebmasterKey(apiKey: string): Promise<Response> {
  try {
    const res = await fetch(webmasterUrl('seo', apiKey), {
      method: 'GET',
      headers: WEBMASTER_HEADERS,
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      return jsonResponse(
        {
          error:
            errJson?.Message ||
            errJson?.message ||
            `Bing Webmaster API returned HTTP ${res.status}: ${res.statusText}`,
        },
        upstreamStatus(res.status)
      );
    }
    const json = await res.json();
    if (json?.ErrorCode) {
      return jsonResponse(
        { error: json.Message || `Bing Webmaster Error Code ${json.ErrorCode}` },
        400
      );
    }
    return webmasterKeyOk(webmasterVolume(json));
  } catch (err) {
    return jsonResponse({ error: `Bing Webmaster connection failed: ${errorText(err)}` }, 500);
  }
}

/** An Azure 401/403 may mean the user pasted a Webmaster key, so try it there. */
async function tryWebmasterFallback(apiKey: string): Promise<Response | null> {
  try {
    const res = await fetch(webmasterUrl('seo', apiKey), {
      method: 'GET',
      headers: WEBMASTER_HEADERS,
    });
    if (!res.ok) return null;
    const volume = webmasterVolume(await res.json());
    return volume === null ? null : webmasterKeyOk(volume);
  } catch {
    return null;
  }
}

async function testAzureKey(ctx: AzureContext): Promise<Response> {
  try {
    const res = await ctx.fetcher(azureUrl(ctx, 'seo'), azureInit(ctx));
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        const fallback = await tryWebmasterFallback(ctx.apiKey);
        if (fallback) return fallback;
      }
      const errJson = await res.json().catch(() => ({}));
      return jsonResponse(
        {
          error:
            errJson?.error?.message ||
            errJson?.message ||
            `Bing API returned HTTP ${res.status}: ${res.statusText}`,
        },
        upstreamStatus(res.status)
      );
    }
    return jsonResponse({
      ok: true,
      sampleMatches: azureMatches(await res.json()),
      serviceType: 'azure',
      citation: AZURE_CITATION,
    });
  } catch (err) {
    return jsonResponse({ error: `Connection failed: ${errorText(err)}` }, 500);
  }
}

/** Looks up each keyword in parallel; failed or empty lookups are left out. */
async function collectVolumes(
  keywords: string[],
  lookup: (keyword: string) => Promise<number | null>
): Promise<Record<string, number>> {
  const results: Record<string, number> = {};
  await Promise.all(
    keywords.map(async (kw) => {
      try {
        const volume = await lookup(kw);
        if (volume !== null) results[kw] = volume;
      } catch {
        // skip keywords whose lookup failed
      }
    })
  );
  return results;
}

async function webmasterKeywordVolume(keyword: string, apiKey: string): Promise<number | null> {
  const res = await fetch(webmasterUrl(keyword, apiKey), {
    method: 'GET',
    headers: WEBMASTER_HEADERS,
  });
  return res.ok ? webmasterVolume(await res.json()) : null;
}

async function azureKeywordVolume(keyword: string, ctx: AzureContext): Promise<number | null> {
  const res = await ctx.fetcher(azureUrl(ctx, keyword), azureInit(ctx));
  return res.ok ? azureMatches(await res.json()) : null;
}

export async function handleVolumeRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'POST only.' }, 405);
  }

  let payload: VolumePayload;
  try {
    payload = JSON.parse((await request.text()) || '{}');
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  if (payload.provider === 'seodata') {
    return handleSeodataVolumeRequest(payload as SeodataVolumePayload);
  }

  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse({ error: 'No API key provided.' }, 400);
  }

  const isWebmaster = payload.serviceType === 'webmaster';
  const customEndpoint =
    payload.serviceType === 'custom' && typeof payload.customEndpoint === 'string'
      ? payload.customEndpoint.trim()
      : '';

  // A user-supplied endpoint must be a public host, and every request to it
  // goes through safeApiFetch so it cannot be used to reach internal services.
  if (customEndpoint) {
    try {
      await validateSafeUrl(customEndpoint);
    } catch (err) {
      if (err instanceof FetchError) {
        return jsonResponse({ error: `Custom endpoint rejected: ${err.message}` }, err.statusCode);
      }
      throw err;
    }
  }

  const azure: AzureContext = {
    apiKey,
    endpoint: customEndpoint || BING_AZURE_URL,
    mkt: payload.market || 'en-US',
    fetcher: customEndpoint ? safeApiFetch : fetch,
  };

  if (payload.action === 'test') {
    return isWebmaster ? testWebmasterKey(apiKey) : testAzureKey(azure);
  }

  const keywords = (Array.isArray(payload.keywords) ? payload.keywords : [])
    .filter((k): k is string => typeof k === 'string')
    .slice(0, MAX_BING_KEYWORDS);
  if (!keywords.length) {
    return jsonResponse({ error: 'No keywords provided.' }, 400);
  }

  if (isWebmaster) {
    const results = await collectVolumes(keywords, (kw) => webmasterKeywordVolume(kw, apiKey));
    return jsonResponse({ ok: true, results, serviceType: 'webmaster', citation: WEBMASTER_CITATION });
  }

  const results = await collectVolumes(keywords, (kw) => azureKeywordVolume(kw, azure));
  return jsonResponse({ ok: true, results, serviceType: 'azure', citation: AZURE_CITATION });
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/crux') {
    return handleCruxRequest(request);
  }
  if (url.pathname === '/api/jina') {
    return handleJinaRequest(request);
  }
  if (url.pathname === '/api/jina-search') {
    return handleJinaSearchRequest(request);
  }
  if (url.pathname === '/api/jina-classify') {
    return handleJinaClassifyRequest(request);
  }
  if (url.pathname === '/api/llm') {
    return handleLlmRequest(request);
  }
  if (
    url.pathname === '/api/keywords/volume' ||
    url.pathname === '/api/volume'
  ) {
    return handleVolumeRequest(request);
  }
  return handleAnalyzeRequest(request);
}

