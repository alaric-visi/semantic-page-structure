/**
 * Stateless proxy helpers for querying keyword search volume, CPC, and competition
 * from https://www.seodata.dev/ using user-supplied front-end credentials (Bearer token)
 * or the anonymous tier when explicitly opted in.
 */

import { jsonResponse, upstreamStatus } from './http-json';
import { FetchError, safeApiFetch, validateSafeUrl } from './safe-fetch';

const DEFAULT_SEODATA_ENDPOINT = 'https://api.seodata.dev/v1/keyword';

function resolveSeodataEndpoint(customEndpoint?: string): string | null {
  const raw = (customEndpoint || '').trim();
  if (!raw) return DEFAULT_SEODATA_ENDPOINT;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export interface SeodataParsedMetric {
  keyword: string;
  volume: number | null;
  cpc: number | null;
  competition: number | null;
  country: string;
}

/** Accepts numbers and numeric strings; anything else (including '') is null. */
function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) {
    return Number(v);
  }
  return null;
}

function parseUpstreamMetric(
  json: Record<string, unknown>,
  fallbackKeyword: string,
  fallbackCountry: string,
): SeodataParsedMetric {
  const data = (
    json.data && typeof json.data === 'object' ? json.data : json
  ) as Record<string, unknown>;

  return {
    keyword: String(data.keyword || fallbackKeyword),
    volume: toFiniteNumber(
      data.search_volume ??
        data.volume ??
        data.monthly_volume ??
        data.monthly_search_volume
    ),
    cpc: toFiniteNumber(data.cpc),
    competition: toFiniteNumber(data.competition),
    country: String(data.country || fallbackCountry),
  };
}

export interface SeodataVolumePayload {
  action?: string;
  apiKey?: string;
  country?: string;
  customEndpoint?: string;
  useAnonymousFree?: boolean;
  keywords?: string[];
}

export async function handleSeodataVolumeRequest(
  payload: SeodataVolumePayload,
): Promise<Response> {
  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey && !payload.useAnonymousFree) {
    return jsonResponse(
      { error: 'Please provide a seodata.dev API key or enable free anonymous mode.' },
      400,
    );
  }

  const endpoint = resolveSeodataEndpoint(payload.customEndpoint);
  if (!endpoint) {
    return jsonResponse({ error: 'Invalid seodata.dev endpoint URL.' }, 400);
  }

  // A user-supplied endpoint must be a public host, and every request to it
  // goes through safeApiFetch so it cannot be used to reach internal services.
  const isCustom = endpoint !== DEFAULT_SEODATA_ENDPOINT;
  if (isCustom) {
    try {
      await validateSafeUrl(endpoint);
    } catch (err) {
      if (err instanceof FetchError) {
        return jsonResponse({ error: `Custom endpoint rejected: ${err.message}` }, err.statusCode);
      }
      throw err;
    }
  }
  const upstreamFetch = isCustom ? safeApiFetch : fetch;

  const country = (payload.country || 'us').trim().toLowerCase() || 'us';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  if (payload.action === 'test') {
    try {
      const testUrl = `${endpoint}?q=seo&country=${encodeURIComponent(country)}`;
      const res = await upstreamFetch(testUrl, { method: 'GET', headers });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        const msg =
          res.status === 429
            ? 'seodata.dev daily/monthly rate limit exceeded (HTTP 429).'
            : res.status === 401 || res.status === 403
              ? 'Invalid seodata.dev API key (HTTP 401/403).'
              : errBody.error ||
                errBody.message ||
                `seodata.dev returned HTTP ${res.status}: ${res.statusText}`;
        return jsonResponse(
          { error: msg },
          upstreamStatus(res.status),
        );
      }

      const json = (await res.json()) as Record<string, unknown>;
      const parsed = parseUpstreamMetric(json, 'seo', country);
      return jsonResponse(
        {
          ok: true,
          sampleVolume: parsed.volume,
          sampleCpc: parsed.cpc,
          sampleCompetition: parsed.competition,
          country: parsed.country,
          citation: 'Source: seodata.dev API',
        },
        200,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return jsonResponse({ error: `seodata.dev connection failed: ${msg}` }, 502);
    }
  }

  const keywords = Array.isArray(payload.keywords) ? payload.keywords : [];
  if (!keywords.length) {
    return jsonResponse({ error: 'No keywords provided.' }, 400);
  }

  const batch = keywords.slice(0, 25);
  const results: Record<string, SeodataParsedMetric> = {};
  let warning: string | undefined;

  // Query in small sequential chunks of 5 to avoid triggering upstream burst limits
  const chunkSize = 5;
  for (let i = 0; i < batch.length; i += chunkSize) {
    const slice = batch.slice(i, i + chunkSize);
    let stopReason: 'rate_limit' | 'auth' | null = null;

    await Promise.all(
      slice.map(async (kw) => {
        try {
          const url = `${endpoint}?q=${encodeURIComponent(kw)}&country=${encodeURIComponent(country)}`;
          const res = await upstreamFetch(url, { method: 'GET', headers });
          if (res.status === 429) {
            stopReason = 'rate_limit';
            return;
          }
          if (res.status === 401 || res.status === 403) {
            stopReason = 'auth';
            return;
          }
          if (res.ok) {
            const json = (await res.json()) as Record<string, unknown>;
            results[kw] = parseUpstreamMetric(json, kw, country);
          }
        } catch {
          // ignore transient per-keyword network error
        }
      }),
    );

    if (stopReason === 'auth') {
      return jsonResponse(
        { error: 'Invalid seodata.dev API key (HTTP 401/403).' },
        401,
      );
    }
    if (stopReason === 'rate_limit') {
      warning = 'seodata.dev rate limit reached (HTTP 429). Partial results returned.';
      break;
    }
  }

  return jsonResponse(
    {
      ok: true,
      results,
      country,
      warning,
      citation: 'Source: seodata.dev API',
    },
    200,
  );
}
