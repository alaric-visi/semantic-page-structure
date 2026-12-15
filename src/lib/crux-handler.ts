/**
 * Stateless server-side proxy for Google's Chrome UX Report (CrUX) API and CrUX History API.
 * Ported from https://github.com/alaric-visi/crux-api and adapted for client-supplied credentials
 * so no server-side secret environment variables are required.
 */

const RECORD_ENDPOINT = 'https://chromeuxreport.googleapis.com/v1/records:queryRecord';
const HISTORY_ENDPOINT = 'https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord';

const CORE_AND_DIAGNOSTIC_METRICS = [
  'largest_contentful_paint',
  'interaction_to_next_paint',
  'cumulative_layout_shift',
  'first_contentful_paint',
  'experimental_time_to_first_byte',
  'round_trip_time',
];

const LCP_SUBPART_METRICS = [
  'largest_contentful_paint_resource_type',
  'largest_contentful_paint_image_time_to_first_byte',
  'largest_contentful_paint_image_resource_load_delay',
  'largest_contentful_paint_image_resource_load_duration',
  'largest_contentful_paint_image_element_render_delay',
];

const VALID_FORM_FACTORS = new Set(['', 'PHONE', 'DESKTOP', 'TABLET']);

function jsonResponse(body: unknown, status = 200, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}

function normalizeTarget(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface CruxProxyPayload {
  action?: 'test' | 'query';
  apiKey?: string;
  target?: string;
  scope?: 'url' | 'origin';
  formFactor?: string;
  includeHistory?: boolean;
}

export async function handleCruxRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse(
      { error: { code: 'METHOD_NOT_ALLOWED', message: 'POST only.' } },
      405,
    );
  }

  let payload: CruxProxyPayload;
  try {
    payload = (await request.json()) as CruxProxyPayload;
  } catch {
    return jsonResponse(
      { error: { code: 'BAD_REQUEST', message: 'Request body must be valid JSON.' } },
      400,
    );
  }

  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error: {
          code: 'MISSING_API_KEY',
          message: 'Please provide your Google CrUX API key on the Integrations page.',
        },
      },
      400,
    );
  }

  // Test action: validate key against web.dev origin
  if (payload.action === 'test') {
    try {
      const testRes = await fetch(`${RECORD_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          origin: 'https://web.dev',
          metrics: ['largest_contentful_paint'],
        }),
      });

      if (!testRes.ok) {
        let errMsg = `CrUX API returned HTTP ${testRes.status}: ${testRes.statusText}`;
        try {
          const errJson = (await testRes.json()) as { error?: { message?: string } };
          if (errJson?.error?.message) errMsg = errJson.error.message;
        } catch {
          // ignore
        }
        return jsonResponse(
          {
            error: {
              code: testRes.status === 401 || testRes.status === 403 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR',
              message: errMsg,
            },
          },
          testRes.status >= 400 && testRes.status < 600 ? testRes.status : 400,
        );
      }

      const json = (await testRes.json()) as {
        record?: { metrics?: { largest_contentful_paint?: { percentiles?: { p75?: number } } } };
      };
      const lcpMs = json?.record?.metrics?.largest_contentful_paint?.percentiles?.p75 ?? null;
      return jsonResponse(
        {
          ok: true,
          lcpMs,
          citation: 'Source: Google Chrome UX Report (CrUX) API',
        },
        200,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return jsonResponse(
        { error: { code: 'PROXY_ERROR', message: `Failed to reach CrUX API: ${msg}` } },
        502,
      );
    }
  }

  const parsedUrl = normalizeTarget(payload.target || '');
  if (!parsedUrl) {
    return jsonResponse(
      { error: { code: 'INVALID_URL', message: 'Please enter a valid http(s) URL or domain.' } },
      400,
    );
  }

  const scope: 'url' | 'origin' = payload.scope === 'origin' ? 'origin' : 'url';
  const formFactor = (payload.formFactor || '').toUpperCase();
  if (!VALID_FORM_FACTORS.has(formFactor)) {
    return jsonResponse(
      { error: { code: 'INVALID_FORM_FACTOR', message: 'Invalid formFactor value.' } },
      400,
    );
  }

  const includeHistory = payload.includeHistory !== false;
  const keyField = scope === 'origin' ? { origin: parsedUrl.origin } : { url: parsedUrl.toString() };

  // CrUX API rejects requesting `form_factors` when a specific `formFactor` filter is set.
  const recordMetrics = [
    ...CORE_AND_DIAGNOSTIC_METRICS,
    ...LCP_SUBPART_METRICS,
    'navigation_types',
    ...(formFactor ? [] : ['form_factors']),
  ];

  const recordBody: Record<string, unknown> = {
    ...keyField,
    metrics: recordMetrics,
    ...(formFactor ? { formFactor } : {}),
  };

  const historyBody: Record<string, unknown> = {
    ...keyField,
    collectionPeriodCount: 40,
    metrics: CORE_AND_DIAGNOSTIC_METRICS,
    ...(formFactor ? { formFactor } : {}),
  };

  try {
    const [recordRes, historyRes] = await Promise.all([
      fetch(`${RECORD_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(recordBody),
      }),
      includeHistory
        ? fetch(`${HISTORY_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(historyBody),
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (!recordRes.ok) {
      let upstreamMessage = `CrUX API returned HTTP ${recordRes.status}`;
      try {
        const errJson = (await recordRes.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) upstreamMessage = errJson.error.message;
      } catch {
        // ignore JSON parse errors
      }

      if (recordRes.status === 404) {
        return jsonResponse(
          {
            error: {
              code: 'NOT_FOUND',
              message:
                scope === 'url'
                  ? `No Chrome UX Report field data found for this specific URL. Try querying origin-level data for ${parsedUrl.origin} instead.`
                  : `No Chrome UX Report field data found for origin ${parsedUrl.origin}${formFactor ? ` on ${formFactor.toLowerCase()}` : ''}.`,
              canFallbackToOrigin: scope === 'url',
              suggestedOrigin: parsedUrl.origin,
            },
          },
          404,
        );
      }

      if (recordRes.status === 401 || recordRes.status === 403) {
        return jsonResponse(
          {
            error: {
              code: 'AUTH_ERROR',
              message: 'CrUX API authentication failed. Please check your Google CrUX API key on the Integrations page.',
            },
          },
          recordRes.status,
        );
      }

      return jsonResponse(
        { error: { code: 'UPSTREAM_ERROR', message: upstreamMessage } },
        recordRes.status,
      );
    }

    const recordData = (await recordRes.json()) as {
      record?: unknown;
      urlNormalizationDetails?: unknown;
    };
    let historyRecord: unknown = null;
    if (historyRes && historyRes.ok) {
      try {
        const historyData = (await historyRes.json()) as { record?: unknown };
        historyRecord = historyData?.record ?? null;
      } catch {
        historyRecord = null;
      }
    }

    return jsonResponse(
      {
        record: recordData.record,
        urlNormalizationDetails: recordData.urlNormalizationDetails ?? null,
        history: historyRecord,
        citation: 'Source: Google Chrome UX Report (CrUX) API',
        meta: {
          scope,
          requestedTarget: scope === 'origin' ? parsedUrl.origin : parsedUrl.toString(),
          formFactor: formFactor || 'ALL',
          queriedAt: new Date().toISOString(),
        },
      },
      200,
      'no-store',
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected network error';
    return jsonResponse(
      { error: { code: 'PROXY_ERROR', message: `Failed to reach CrUX API: ${message}` } },
      502,
    );
  }
}
