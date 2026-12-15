import type { SeodataApiConfig } from './api-keys';

export interface SeodataMetric {
  keyword: string;
  volume: number | null;
  cpc?: number | null;
  competition?: number | null;
  country?: string;
}

export interface SeodataTestResponse {
  ok: boolean;
  message: string;
  latencyMs?: number;
  sampleVolume?: number | null;
  sampleCpc?: number | null;
  citation?: string;
}

// Session cache keyed by `<country>|<keyword>`
const seodataCache = new Map<string, SeodataMetric>();

function parseSeodataPayload(
  json: Record<string, unknown> | null | undefined,
  fallbackKeyword: string,
  fallbackCountry: string,
): SeodataMetric | null {
  if (!json || typeof json !== 'object') return null;
  const nested = (json.data && typeof json.data === 'object' ? json.data : json) as Record<
    string,
    unknown
  >;
  const rawVol =
    nested.search_volume ??
    nested.volume ??
    nested.monthly_volume ??
    nested.monthly_search_volume;
  const volNum =
    typeof rawVol === 'number'
      ? rawVol
      : typeof rawVol === 'string' && rawVol.trim() !== '' && Number.isFinite(Number(rawVol))
        ? Number(rawVol)
        : null;
  const rawCpc = nested.cpc;
  const cpcNum =
    typeof rawCpc === 'number'
      ? rawCpc
      : typeof rawCpc === 'string' && Number.isFinite(Number(rawCpc))
        ? Number(rawCpc)
        : null;
  const rawComp = nested.competition;
  const compNum =
    typeof rawComp === 'number'
      ? rawComp
      : typeof rawComp === 'string' && Number.isFinite(Number(rawComp))
        ? Number(rawComp)
        : null;

  return {
    keyword: String(nested.keyword || fallbackKeyword),
    volume: volNum,
    cpc: cpcNum,
    competition: compNum,
    country: String(nested.country || fallbackCountry),
  };
}

export async function testSeodataKey(
  config: SeodataApiConfig,
): Promise<SeodataTestResponse> {
  const key = (config.key || '').trim();
  const country = (config.country || 'us').trim().toLowerCase() || 'us';
  if (!key && !config.useAnonymousFree) {
    return {
      ok: false,
      message:
        'Please enter a seodata.dev API key or enable the anonymous free lookup option.',
    };
  }

  const start = performance.now();

  try {
    const res = await fetch('/api/keywords/volume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        action: 'test',
        provider: 'seodata',
        apiKey: key,
        country,
        customEndpoint: config.customEndpoint,
        useAnonymousFree: Boolean(config.useAnonymousFree),
      }),
    });

    const latencyMs = Math.round(performance.now() - start);
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      sampleVolume?: number | null;
      sampleCpc?: number | null;
      citation?: string;
    };

    if (res.ok && data.ok) {
      return {
        ok: true,
        message: key
          ? 'seodata.dev API key verified successfully.'
          : 'seodata.dev anonymous tier verified successfully (20 free lookups/day).',
        latencyMs,
        sampleVolume: data.sampleVolume ?? null,
        sampleCpc: data.sampleCpc ?? null,
        citation: data.citation || 'Source: seodata.dev API',
      };
    }

    return {
      ok: false,
      message:
        data.error || `seodata.dev API test failed (HTTP ${res.status}).`,
    };
  } catch {
    // Fallback to direct browser call when running on a pure static host without backend proxy
  }

  try {
    const endpoint =
      config.customEndpoint && /^https?:\/\//i.test(config.customEndpoint)
        ? config.customEndpoint.trim()
        : 'https://api.seodata.dev/v1/keyword';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (key) headers.Authorization = `Bearer ${key}`;

    const directRes = await fetch(
      `${endpoint}?q=seo&country=${encodeURIComponent(country)}`,
      { method: 'GET', headers },
    );
    const latencyMs = Math.round(performance.now() - start);
    if (directRes.ok) {
      const json = (await directRes.json()) as Record<string, unknown>;
      const parsed = parseSeodataPayload(json, 'seo', country);
      return {
        ok: true,
        message: 'seodata.dev API connected directly.',
        latencyMs,
        sampleVolume: parsed?.volume ?? null,
        sampleCpc: parsed?.cpc ?? null,
        citation: 'Source: seodata.dev API',
      };
    }

    const errJson = (await directRes.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    return {
      ok: false,
      message:
        errJson.error ||
        errJson.message ||
        `HTTP ${directRes.status}: ${directRes.statusText}`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Connection failed: ${msg}` };
  }
}

export async function fetchSeodataVolumeBatch(
  keywords: string[],
  config: SeodataApiConfig,
  onProgress?: (completed: number, total: number) => void,
): Promise<{ metrics: Record<string, SeodataMetric>; warning?: string }> {
  const key = (config.key || '').trim();
  if (!key && !config.useAnonymousFree) {
    return { metrics: {} };
  }

  const country = (config.country || 'us').trim().toLowerCase() || 'us';
  const metrics: Record<string, SeodataMetric> = {};
  const needed: string[] = [];

  for (const kw of keywords) {
    const cacheKey = `${country}|${kw.trim().toLowerCase()}`;
    if (seodataCache.has(cacheKey)) {
      metrics[kw] = seodataCache.get(cacheKey)!;
    } else {
      needed.push(kw);
    }
  }

  let completed = keywords.length - needed.length;
  if (onProgress) onProgress(completed, keywords.length);
  if (needed.length === 0) {
    return { metrics };
  }

  // Batch via backend proxy first (avoids browser CORS issues and keeps calls stateless)
  try {
    const chunkSize = 15;
    let warning: string | undefined;

    for (let i = 0; i < needed.length; i += chunkSize) {
      const chunk = needed.slice(i, i + chunkSize);
      const res = await fetch('/api/keywords/volume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'batch',
          provider: 'seodata',
          apiKey: key,
          country,
          customEndpoint: config.customEndpoint,
          useAnonymousFree: Boolean(config.useAnonymousFree),
          keywords: chunk,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          results?: Record<string, SeodataMetric>;
          warning?: string;
        };
        if (data.results) {
          for (const [k, metric] of Object.entries(data.results)) {
            metrics[k] = metric;
            seodataCache.set(`${country}|${k.trim().toLowerCase()}`, metric);
          }
        }
        if (data.warning) warning = data.warning;
        completed += chunk.length;
        if (onProgress) onProgress(Math.min(completed, keywords.length), keywords.length);
        if (warning) break;
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
    }

    return { metrics, warning };
  } catch (err: unknown) {
    // Only fall back to direct fetch on network failures (no /api proxy); propagate API errors like 401/429
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  const endpoint =
    config.customEndpoint && /^https?:\/\//i.test(config.customEndpoint)
      ? config.customEndpoint.trim()
      : 'https://api.seodata.dev/v1/keyword';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;

  let warning: string | undefined;
  for (const kw of needed) {
    try {
      const res = await fetch(
        `${endpoint}?q=${encodeURIComponent(kw)}&country=${encodeURIComponent(country)}`,
        { method: 'GET', headers },
      );
      if (res.status === 429) {
        warning = 'seodata.dev rate limit reached (HTTP 429). Partial results shown.';
        break;
      }
      if (res.ok) {
        const json = (await res.json()) as Record<string, unknown>;
        const parsed = parseSeodataPayload(json, kw, country);
        if (parsed) {
          metrics[kw] = parsed;
          seodataCache.set(`${country}|${kw.trim().toLowerCase()}`, parsed);
        }
      }
    } catch {
      // skip individual transient errors
    } finally {
      completed++;
      if (onProgress) onProgress(Math.min(completed, keywords.length), keywords.length);
    }
  }

  return { metrics, warning };
}
