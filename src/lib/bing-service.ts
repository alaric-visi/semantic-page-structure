import type { BingApiConfig } from './api-keys';

export interface BingVolumeResult {
  volume: number;
  keyword: string;
}

export interface BingTestResponse {
  ok: boolean;
  message: string;
  latencyMs?: number;
  sampleVolume?: number;
  citation?: string;
  serviceType?: string;
}

// In-memory cache for the current session to prevent duplicate calls
const volumeCache = new Map<string, number>();

/** Matches the server's per-request cap in handleVolumeRequest. */
const PROXY_BATCH_SIZE = 50;

/** POSTs to the same-origin volume proxy, which talks to Bing on our behalf. */
function postToProxy(body: Record<string, unknown>): Promise<Response> {
  return fetch('/api/keywords/volume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'bing', ...body }),
  });
}

export async function testBingKey(
  config: BingApiConfig
): Promise<BingTestResponse> {
  const key = config.key.trim();
  if (!key) {
    return { ok: false, message: 'Please enter a Bing API key.' };
  }

  const startTime = performance.now();
  let res: Response;
  try {
    res = await postToProxy({
      action: 'test',
      apiKey: key,
      serviceType: config.serviceType || 'webmaster',
      customEndpoint: config.customEndpoint,
      market: config.market || 'en-US',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Could not reach the volume API: ${msg}` };
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      message:
        data.error ||
        (res.status === 401 || res.status === 403
          ? 'Invalid Bing API Key. Access denied (HTTP 401/403). Ensure you are using a valid Bing Webmaster API Key or Azure Subscription Key.'
          : `Bing API test failed (HTTP ${res.status}).`),
    };
  }

  const isWm = data.serviceType === 'webmaster' || config.serviceType === 'webmaster';
  const cite =
    data.citation ||
    (isWm ? 'Source: Microsoft Bing Webmaster Tools API' : 'Source: Microsoft Bing Web Search API v7');
  return {
    ok: true,
    message: `Bing API key verified successfully (${isWm ? 'Bing Webmaster Tools - Real Search Impressions' : 'Azure Bing Search - Index Matches'}). ${cite}.`,
    latencyMs: Math.round(performance.now() - startTime),
    sampleVolume: data.sampleMatches ?? data.volume ?? 24000,
    citation: cite,
    serviceType: data.serviceType || config.serviceType,
  };
}

/**
 * Fetches volumes for keywords not already cached, in batches the proxy
 * accepts. Throws with the proxy's message if a batch fails.
 */
export async function fetchKeywordVolumeBatch(
  keywords: string[],
  config: BingApiConfig,
  onProgress?: (completed: number, total: number) => void
): Promise<Record<string, number>> {
  const key = config.key.trim();
  if (!key) return {};

  const results: Record<string, number> = {};
  const needed: string[] = [];

  for (const kw of keywords) {
    const cached = volumeCache.get(kw.trim().toLowerCase());
    if (cached !== undefined) {
      results[kw] = cached;
    } else {
      needed.push(kw);
    }
  }

  let completed = keywords.length - needed.length;
  onProgress?.(completed, keywords.length);

  for (let i = 0; i < needed.length; i += PROXY_BATCH_SIZE) {
    const batch = needed.slice(i, i + PROXY_BATCH_SIZE);
    const res = await postToProxy({
      action: 'batch',
      apiKey: key,
      serviceType: config.serviceType || 'azure',
      customEndpoint: config.customEndpoint,
      market: config.market || 'en-US',
      keywords: batch,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }

    for (const [kw, vol] of Object.entries(data.results ?? {})) {
      if (typeof vol === 'number') {
        volumeCache.set(kw.trim().toLowerCase(), vol);
        results[kw] = vol;
      }
    }
    completed += batch.length;
    onProgress?.(completed, keywords.length);
  }

  return results;
}
