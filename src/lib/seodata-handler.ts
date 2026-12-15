/**
 * Stateless proxy helpers for querying keyword search volume, CPC, and competition
 * from https://www.seodata.dev/ using user-supplied front-end credentials (Bearer token)
 * or the anonymous tier when explicitly opted in.
 */

const DEFAULT_SEODATA_ENDPOINT = 'https://api.seodata.dev/v1/keyword';

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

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

function parseUpstreamMetric(
  json: Record<string, unknown>,
  fallbackKeyword: string,
  fallbackCountry: string,
): SeodataParsedMetric {
  const data = (
    json.data && typeof json.data === 'object' ? json.data : json
  ) as Record<string, unknown>;

  const rawVol =
    data.search_volume ??
    data.volume ??
    data.monthly_volume ??
    data.monthly_search_volume;
  const volNum =
    typeof rawVol === 'number'
      ? rawVol
      : typeof rawVol === 'string' && rawVol.trim() !== '' && Number.isFinite(Number(rawVol))
        ? Number(rawVol)
        : null;

  const rawCpc = data.cpc;
  const cpcNum =
    typeof rawCpc === 'number'
      ? rawCpc
      : typeof rawCpc === 'string' && Number.isFinite(Number(rawCpc))
        ? Number(rawCpc)
        : null;

  const rawComp = data.competition;
  const compNum =
    typeof rawComp === 'number'
      ? rawComp
      : typeof rawComp === 'string' && Number.isFinite(Number(rawComp))
        ? Number(rawComp)
        : null;

  return {
    keyword: String(data.keyword || fallbackKeyword),
    volume: volNum,
    cpc: cpcNum,
    competition: compNum,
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

  const country = (payload.country || 'us').trim().toLowerCase() || 'us';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  if (payload.action === 'test') {
    try {
      const testUrl = `${endpoint}?q=seo&country=${encodeURIComponent(country)}`;
      const res = await fetch(testUrl, { method: 'GET', headers });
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
          res.status >= 400 && res.status < 600 ? res.status : 400,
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
          const res = await fetch(url, { method: 'GET', headers });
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
