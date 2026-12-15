import type { CruxApiConfig } from './api-keys';

export type CruxScope = 'url' | 'origin';
export type CruxFormFactor = '' | 'PHONE' | 'DESKTOP' | 'TABLET';
export type CruxViewMode = 'single' | 'device-compare' | 'url-compare';

export interface CruxDate {
  year: number;
  month: number;
  day: number;
}

export interface CruxHistogramBin {
  start: number | string;
  end?: number | string;
  density?: number;
}

export interface CruxMetricData {
  histogram?: CruxHistogramBin[];
  percentiles?: { p75: number | string };
  fractions?: Record<string, number>;
}

export interface CruxHistoryMetric {
  percentilesTimeseries?: { p75s: Array<number | string | null> };
  histogramTimeseries?: Array<{
    start: number | string;
    end?: number | string;
    densities: Array<number | string | null>;
  }>;
}

export interface CruxApiResponse {
  record?: {
    key: { url?: string; origin?: string; formFactor?: string };
    metrics: Record<string, CruxMetricData>;
    collectionPeriod?: { firstDate: CruxDate; lastDate: CruxDate };
  };
  history?: {
    collectionPeriods?: Array<{ firstDate: CruxDate; lastDate: CruxDate }>;
    metrics?: Record<string, CruxHistoryMetric>;
  } | null;
  urlNormalizationDetails?: { originalUrl?: string; normalizedUrl?: string } | null;
  citation?: string;
  isTestFixture?: boolean;
  meta?: {
    scope: CruxScope;
    requestedTarget: string;
    formFactor: string;
    queriedAt: string;
  };
  error?: {
    code?: string;
    message: string;
    canFallbackToOrigin?: boolean;
    suggestedOrigin?: string;
  };
}

export interface CruxTestResponse {
  ok: boolean;
  message: string;
  latencyMs?: number;
  lcpMs?: number | null;
  citation?: string;
}

export interface CruxMetricDef {
  key: string;
  shortName: string;
  name: string;
  description: string;
  tier: 'core' | 'diagnostic';
  unit: 'ms' | 's' | '';
  good: number;
  poor: number;
}

export const CRUX_METRICS: CruxMetricDef[] = [
  {
    key: 'largest_contentful_paint',
    shortName: 'LCP',
    name: 'Largest Contentful Paint',
    description: 'Loading performance',
    tier: 'core',
    unit: 's',
    good: 2500,
    poor: 4000,
  },
  {
    key: 'interaction_to_next_paint',
    shortName: 'INP',
    name: 'Interaction to Next Paint',
    description: 'Input responsiveness',
    tier: 'core',
    unit: 'ms',
    good: 200,
    poor: 500,
  },
  {
    key: 'cumulative_layout_shift',
    shortName: 'CLS',
    name: 'Cumulative Layout Shift',
    description: 'Visual stability',
    tier: 'core',
    unit: '',
    good: 0.1,
    poor: 0.25,
  },
  {
    key: 'first_contentful_paint',
    shortName: 'FCP',
    name: 'First Contentful Paint',
    description: 'First render milestone',
    tier: 'diagnostic',
    unit: 's',
    good: 1800,
    poor: 3000,
  },
  {
    key: 'experimental_time_to_first_byte',
    shortName: 'TTFB',
    name: 'Time to First Byte',
    description: 'Server response latency',
    tier: 'diagnostic',
    unit: 'ms',
    good: 800,
    poor: 1800,
  },
  {
    key: 'round_trip_time',
    shortName: 'RTT',
    name: 'Round Trip Time',
    description: 'Network connection latency',
    tier: 'diagnostic',
    unit: 'ms',
    good: 75,
    poor: 275,
  },
];

export const CRUX_METRIC_BY_KEY: Record<string, CruxMetricDef> = Object.fromEntries(
  CRUX_METRICS.map((m) => [m.key, m]),
);

const cruxSessionCache = new Map<string, CruxApiResponse>();

export function escHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toNum(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function formatCruxDate(d?: CruxDate): string {
  if (!d) return 'N/A';
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

export function formatCruxShortDate(d?: CruxDate): string {
  if (!d) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[(d.month - 1) % 12]} ${d.day}`;
}

export function formatCruxMetricValue(
  val: number | string | null | undefined,
  key: string,
): string {
  const n = toNum(val);
  if (n === null) return '–';
  const def = CRUX_METRIC_BY_KEY[key];
  if (!def) return String(n);
  if (key === 'cumulative_layout_shift') return n.toFixed(3);
  if (def.unit === 's' || n >= 1000) return `${(n / 1000).toFixed(2)} s`;
  return `${Math.round(n)} ms`;
}

export function formatCruxDelta(delta: number, key: string): string {
  const sign = delta > 0 ? '+' : '';
  if (key === 'cumulative_layout_shift') return `${sign}${delta.toFixed(3)}`;
  if (Math.abs(delta) >= 1000) return `${sign}${(delta / 1000).toFixed(2)} s`;
  return `${sign}${Math.round(delta)} ms`;
}

export function getCruxRating(key: string, val: number | string | null | undefined) {
  const n = toNum(val);
  const def = CRUX_METRIC_BY_KEY[key];
  if (n === null || !def) {
    return { status: 'unknown' as const, label: 'No Data', cls: 'crux-badge-neutral' };
  }
  if (n <= def.good) {
    return { status: 'good' as const, label: 'Good', cls: 'crux-badge-good' };
  }
  if (n <= def.poor) {
    return { status: 'needs-improvement' as const, label: 'Needs Work', cls: 'crux-badge-warn' };
  }
  return { status: 'poor' as const, label: 'Poor', cls: 'crux-badge-poor' };
}

export function getCwvVerdict(metrics?: Record<string, CruxMetricData>) {
  if (!metrics) return { status: 'incomplete' as const, label: 'No Data', cls: 'crux-badge-neutral' };
  const coreKeys = [
    'largest_contentful_paint',
    'interaction_to_next_paint',
    'cumulative_layout_shift',
  ];
  const ratings = coreKeys.map((k) => getCruxRating(k, metrics[k]?.percentiles?.p75).status);
  if (ratings.some((r) => r === 'poor' || r === 'needs-improvement')) {
    return { status: 'failed' as const, label: 'Core Web Vitals: Failed', cls: 'crux-badge-poor' };
  }
  if (ratings.every((r) => r === 'good')) {
    return { status: 'passed' as const, label: 'Core Web Vitals: Passed', cls: 'crux-badge-good' };
  }
  return {
    status: 'incomplete' as const,
    label: 'Core Web Vitals: Partial Data',
    cls: 'crux-badge-neutral',
  };
}

export function normalizeCruxInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export async function testCruxKey(config: CruxApiConfig): Promise<CruxTestResponse> {
  const key = config.key.trim();
  if (!key) {
    return { ok: false, message: 'Please enter a Google CrUX API key.' };
  }

  const start = performance.now();

  try {
    const res = await fetch('/api/crux', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ action: 'test', apiKey: key }),
    });

    const latencyMs = Math.round(performance.now() - start);
    if (res.ok) {
      const data = (await res.json()) as { lcpMs?: number | null; citation?: string };
      return {
        ok: true,
        message: 'Google CrUX API key verified successfully.',
        latencyMs,
        lcpMs: data.lcpMs ?? null,
        citation: data.citation || 'Source: Google Chrome UX Report (CrUX) API',
      };
    }

    const errData = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return {
      ok: false,
      message:
        errData?.error?.message ||
        `CrUX API verification failed (HTTP ${res.status}). Check that Chrome UX Report API is enabled.`,
    };
  } catch {
    // Fallback to direct Google CrUX API call when running on a pure static host
  }

  try {
    const directRes = await fetch(
      `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          origin: 'https://web.dev',
          metrics: ['largest_contentful_paint'],
        }),
      },
    );
    const latencyMs = Math.round(performance.now() - start);
    if (directRes.ok) {
      const json = (await directRes.json()) as {
        record?: { metrics?: { largest_contentful_paint?: { percentiles?: { p75?: number } } } };
      };
      return {
        ok: true,
        message: 'Google CrUX API key verified directly.',
        latencyMs,
        lcpMs: json?.record?.metrics?.largest_contentful_paint?.percentiles?.p75 ?? null,
        citation: 'Source: Google Chrome UX Report (CrUX) API',
      };
    }
    const errJson = (await directRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return {
      ok: false,
      message: errJson?.error?.message || `HTTP ${directRes.status}: ${directRes.statusText}`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Connection failed: ${msg}` };
  }
}

export async function fetchCruxReport(
  opts: {
    target: string;
    scope: CruxScope;
    formFactor: CruxFormFactor;
    includeHistory?: boolean;
  },
  config: CruxApiConfig,
): Promise<CruxApiResponse> {
  const key = config.key.trim();
  if (!key) {
    return {
      error: {
        code: 'MISSING_API_KEY',
        message: 'Please save your Google CrUX API key on the Integrations page first.',
      },
    };
  }

  const normalized = normalizeCruxInputUrl(opts.target);
  const includeHistory = opts.includeHistory !== false;
  const cacheKey = `${normalized}|${opts.scope}|${opts.formFactor}|${includeHistory}`;
  if (cruxSessionCache.has(cacheKey)) {
    return cruxSessionCache.get(cacheKey)!;
  }

  try {
    const res = await fetch('/api/crux', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        action: 'query',
        apiKey: key,
        target: normalized,
        scope: opts.scope,
        formFactor: opts.formFactor,
        includeHistory,
      }),
    });
    const json = (await res.json()) as CruxApiResponse;
    if (res.ok && json.record) {
      cruxSessionCache.set(cacheKey, json);
    }
    return json;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      error: {
        code: 'NETWORK_ERROR',
        message: `Failed to query CrUX endpoint: ${msg}`,
      },
    };
  }
}

export function buildCruxMarkdown(res: CruxApiResponse): string {
  if (!res.record) return '';
  const keyLabel = res.record.key.url || res.record.key.origin || res.meta?.requestedTarget || '';
  const verdict = getCwvVerdict(res.record.metrics);
  const period = res.record.collectionPeriod
    ? `${formatCruxDate(res.record.collectionPeriod.firstDate)} to ${formatCruxDate(res.record.collectionPeriod.lastDate)}`
    : 'N/A';

  const rows = CRUX_METRICS.map((def) => {
    const p75 = res.record?.metrics?.[def.key]?.percentiles?.p75;
    const r = getCruxRating(def.key, p75);
    return `| ${def.shortName} (${def.name}) | ${formatCruxMetricValue(p75, def.key)} | ${r.label} |`;
  }).join('\n');

  const sourceLine = res.isTestFixture
    ? '*Note: Generated from offline synthetic test fixture (`src/lib/test-data.ts`). Connect a Google CrUX API key under Integrations for live field data.*'
    : '*Source: Google Chrome UX Report (CrUX) API (28-day field data).*';

  return [
    `## CrUX Field UX Report: ${keyLabel}`,
    `- **Assessment:** ${verdict.label}`,
    `- **Scope:** ${res.record.key.origin ? 'Origin' : 'URL'} | **Device:** ${res.record.key.formFactor || 'All Devices'}`,
    `- **Collection Period:** ${period}`,
    '',
    '| Metric | p75 | Status |',
    '| :--- | :--- | :--- |',
    rows,
    '',
    sourceLine,
  ].join('\n');
}

export function renderCruxSparklineSvg(
  metricKey: string,
  historyData?: CruxHistoryMetric,
  periods?: Array<{ firstDate: CruxDate; lastDate: CruxDate }>,
): string {
  if (!historyData?.percentilesTimeseries?.p75s) return '';
  const def = CRUX_METRIC_BY_KEY[metricKey];
  if (!def) return '';

  const points = historyData.percentilesTimeseries.p75s
    .map((raw, idx) => ({ idx, val: toNum(raw), period: periods?.[idx] }))
    .filter((p): p is { idx: number; val: number; period: { firstDate: CruxDate; lastDate: CruxDate } | undefined } => p.val !== null);

  if (points.length < 2) return '';

  const first = points[0].val;
  const last = points[points.length - 1].val;
  const delta = last - first;
  const improved = delta <= 0;
  const isNeutral = Math.abs(delta) < (metricKey === 'cumulative_layout_shift' ? 0.002 : 5);

  const W = 260;
  const H = 54;
  const PAD_Y = 6;
  const vals = points.map((p) => p.val);
  const minVal = Math.min(...vals, 0);
  const maxVal = Math.max(...vals, def.good * 1.15);
  const span = Math.max(maxVal - minVal, 0.001);

  const xOf = (i: number) => (i / Math.max(points.length - 1, 1)) * W;
  const yOf = (v: number) => H - PAD_Y - ((v - minVal) / span) * (H - PAD_Y * 2);

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.val).toFixed(1)}`)
    .join(' ');
  const goodY = yOf(def.good);
  const lastPt = points[points.length - 1];

  const deltaCls = isNeutral
    ? 'crux-delta-neutral'
    : improved
      ? 'crux-delta-good'
      : 'crux-delta-poor';

  return `
    <div class="crux-sparkline-wrap">
      <div class="crux-sparkline-head">
        <span>${points.length}-Week Trend (p75)</span>
        <span class="crux-delta-val ${deltaCls}">${formatCruxDelta(delta, metricKey)}</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" class="crux-sparkline-svg" aria-hidden="true">
        ${
          goodY < H
            ? `<rect x="0" y="${Math.max(0, goodY).toFixed(1)}" width="${W}" height="${Math.max(0, H - Math.max(0, goodY)).toFixed(1)}" fill="rgba(16, 185, 129, 0.1)" />
               <line x1="0" x2="${W}" y1="${goodY.toFixed(1)}" y2="${goodY.toFixed(1)}" stroke="rgba(16, 185, 129, 0.35)" stroke-dasharray="3 3" stroke-width="1" />`
            : ''
        }
        <path d="${pathD}" fill="none" stroke="#60a5fa" stroke-width="1.8" stroke-linejoin="round" />
        <circle cx="${xOf(points.length - 1).toFixed(1)}" cy="${yOf(lastPt.val).toFixed(1)}" r="3.2" fill="#38bdf8" />
      </svg>
    </div>
  `;
}

export function renderCruxMetricCardHtml(
  def: CruxMetricDef,
  metricData?: CruxMetricData,
  historyData?: CruxHistoryMetric,
  historyPeriods?: Array<{ firstDate: CruxDate; lastDate: CruxDate }>,
): string {
  const p75 = metricData?.percentiles?.p75;
  const rating = getCruxRating(def.key, p75);
  const bins = metricData?.histogram || [];
  const binColors = ['#10b981', '#f59e0b', '#f43f5e'];
  const binLabels = ['Good', 'Needs Work', 'Poor'];

  const histHtml =
    bins.length > 0
      ? `<div class="crux-hist-track">
          ${bins
            .map((bin, idx) => {
              const pct = (bin.density || 0) * 100;
              if (pct <= 0.4) return '';
              return `<div class="crux-hist-seg" style="width:${pct.toFixed(1)}%;background:${binColors[idx] || '#64748b'}" title="${binLabels[idx] || 'Bin'}: ${pct.toFixed(1)}%">${pct >= 14 ? `${pct.toFixed(0)}%` : ''}</div>`;
            })
            .join('')}
         </div>
         <div class="crux-hist-legend">
           <span>Good &le; ${escHtml(formatCruxMetricValue(def.good, def.key))}</span>
           <span>Poor &gt; ${escHtml(formatCruxMetricValue(def.poor, def.key))}</span>
         </div>`
      : '';

  return `
    <article class="crux-metric-card">
      <div>
        <div class="crux-metric-top">
          <div>
            <div class="crux-metric-code-row">
              <span class="crux-metric-code">${escHtml(def.shortName)}</span>
              <span class="crux-metric-tier">${def.tier === 'core' ? 'Core Vital' : 'Diagnostic'}</span>
            </div>
            <div class="crux-metric-name">${escHtml(def.name)}</div>
          </div>
          <span class="crux-badge ${rating.cls}">${escHtml(rating.label)}</span>
        </div>
        <div class="crux-metric-val-row">
          <span class="crux-metric-val">${escHtml(formatCruxMetricValue(p75, def.key))}</span>
          <span class="crux-metric-p75">p75</span>
        </div>
        ${histHtml}
      </div>
      ${renderCruxSparklineSvg(def.key, historyData, historyPeriods)}
    </article>
  `;
}

export function renderCruxLcpBreakdownHtml(metrics: Record<string, CruxMetricData>): string {
  const resourceFractions = metrics.largest_contentful_paint_resource_type?.fractions;
  const phases = [
    {
      key: 'largest_contentful_paint_image_time_to_first_byte',
      label: 'Time to First Byte',
      hint: 'Server response before HTML arrives',
      color: '#38bdf8',
      ms: toNum(metrics.largest_contentful_paint_image_time_to_first_byte?.percentiles?.p75),
    },
    {
      key: 'largest_contentful_paint_image_resource_load_delay',
      label: 'Resource Load Delay',
      hint: 'Gap before LCP image fetch starts',
      color: '#f59e0b',
      ms: toNum(metrics.largest_contentful_paint_image_resource_load_delay?.percentiles?.p75),
    },
    {
      key: 'largest_contentful_paint_image_resource_load_duration',
      label: 'Resource Load Duration',
      hint: 'Image download transfer time',
      color: '#818cf8',
      ms: toNum(metrics.largest_contentful_paint_image_resource_load_duration?.percentiles?.p75),
    },
    {
      key: 'largest_contentful_paint_image_element_render_delay',
      label: 'Element Render Delay',
      hint: 'Delay between download and paint',
      color: '#f43f5e',
      ms: toNum(metrics.largest_contentful_paint_image_element_render_delay?.percentiles?.p75),
    },
  ];

  const validPhases = phases.filter((p): p is typeof p & { ms: number } => p.ms !== null);
  if (validPhases.length === 0 && !resourceFractions) return '';

  const totalMs = validPhases.reduce((acc, p) => acc + p.ms, 0);
  const bottleneck = validPhases.reduce<(typeof validPhases)[0] | null>(
    (max, p) => (!max || p.ms > max.ms ? p : max),
    null,
  );

  let cumulative = 0;

  return `
    <div class="crux-section-card">
      <div class="crux-section-head">
        <div>
          <div class="crux-section-kicker">LCP Diagnostic Breakdown</div>
          <h3 class="crux-section-title">Image LCP Sub-Parts Waterfall (p75)</h3>
        </div>
        ${
          bottleneck
            ? `<span class="crux-badge crux-badge-warn">Primary Bottleneck: ${escHtml(bottleneck.label)}</span>`
            : ''
        }
      </div>

      ${
        resourceFractions
          ? `<div class="crux-resource-split">
              <div class="crux-split-labels">
                <span>LCP Resource Type</span>
                <span class="mono">Image ${((resourceFractions.image || 0) * 100).toFixed(1)}% · Text ${((resourceFractions.text || 0) * 100).toFixed(1)}%</span>
              </div>
              <div class="crux-split-bar">
                <div style="width:${(resourceFractions.image || 0) * 100}%;background:#38bdf8" title="Image LCP"></div>
                <div style="width:${(resourceFractions.text || 0) * 100}%;background:rgba(148,163,184,0.35)" title="Text LCP"></div>
              </div>
            </div>`
          : ''
      }

      ${
        validPhases.length > 0 && totalMs > 0
          ? `<div class="crux-waterfall-list">
              ${validPhases
                .map((phase) => {
                  const leftPct = (cumulative / totalMs) * 100;
                  const widthPct = (phase.ms / totalMs) * 100;
                  cumulative += phase.ms;
                  const isMax = bottleneck?.key === phase.key;
                  const valText =
                    phase.ms >= 1000
                      ? `${(phase.ms / 1000).toFixed(2)} s`
                      : `${Math.round(phase.ms)} ms`;
                  return `
                    <div class="crux-waterfall-row">
                      <div class="crux-wf-label-col">
                        <div class="crux-wf-name">
                          <span class="crux-wf-dot" style="background:${phase.color}"></span>
                          <span class="${isMax ? 'is-bottleneck' : ''}">${escHtml(phase.label)}</span>
                        </div>
                        <div class="crux-wf-hint">${escHtml(phase.hint)}</div>
                      </div>
                      <div class="crux-wf-track">
                        <div class="crux-wf-fill" style="left:${leftPct.toFixed(1)}%;width:${Math.max(widthPct, 2).toFixed(1)}%;background:${phase.color}"></div>
                      </div>
                      <div class="crux-wf-val-col mono">
                        <b>${escHtml(valText)}</b>
                        <span>${widthPct.toFixed(0)}%</span>
                      </div>
                    </div>
                  `;
                })
                .join('')}
              <div class="crux-waterfall-foot mono">
                <span>Sum of p75 Sub-Parts (Diagnostic Reference)</span>
                <b>${totalMs >= 1000 ? `${(totalMs / 1000).toFixed(2)} s` : `${Math.round(totalMs)} ms`}</b>
              </div>
            </div>`
          : ''
      }
    </div>
  `;
}

export function renderCruxFractionStripHtml(
  title: string,
  fractions?: Record<string, number>,
): string {
  if (!fractions) return '';
  const entries = Object.entries(fractions)
    .filter(([, v]) => typeof v === 'number' && v > 0.005)
    .sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return '';

  const palette = ['#38bdf8', '#60a5fa', '#818cf8', '#a855f7', '#64748b'];
  const formatLabel = (k: string) =>
    k
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^./, (c) => c.toUpperCase());

  return `
    <div class="crux-fraction-card">
      <div class="crux-fraction-title">${escHtml(title)}</div>
      <div class="crux-fraction-bar">
        ${entries
          .map(
            ([k, v], i) =>
              `<div style="width:${(v * 100).toFixed(1)}%;background:${palette[i % palette.length]}" title="${escHtml(formatLabel(k))}: ${(v * 100).toFixed(1)}%"></div>`,
          )
          .join('')}
      </div>
      <div class="crux-fraction-legend">
        ${entries
          .map(
            ([k, v], i) =>
              `<div class="crux-fraction-item">
                <span class="crux-fraction-dot" style="background:${palette[i % palette.length]}"></span>
                <span class="crux-fraction-name">${escHtml(formatLabel(k))}</span>
                <b class="mono">${(v * 100).toFixed(1)}%</b>
              </div>`,
          )
          .join('')}
      </div>
    </div>
  `;
}

export function renderCruxComparisonHtml(
  labelA: string,
  labelB: string,
  resA: CruxApiResponse,
  resB: CruxApiResponse,
): string {
  const vA = getCwvVerdict(resA.record?.metrics);
  const vB = getCwvVerdict(resB.record?.metrics);

  return `
    <div class="crux-compare-stack">
      <div class="crux-compare-headers">
        ${[
          { title: 'Baseline A', label: labelA, res: resA, verdict: vA },
          { title: 'Comparison B', label: labelB, res: resB, verdict: vB },
        ]
          .map(
            (side) => `
          <div class="crux-compare-head-card">
            <div class="crux-compare-kicker">${side.title}</div>
            <div class="crux-compare-target">${escHtml(side.label)}</div>
            <span class="crux-badge ${side.res.error ? 'crux-badge-poor' : side.verdict.cls}">
              ${side.res.error ? 'No Data' : escHtml(side.verdict.label)}
            </span>
          </div>`,
          )
          .join('')}
      </div>

      <div class="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Metric</th>
              <th>${escHtml(labelA)}</th>
              <th>${escHtml(labelB)}</th>
              <th class="num">Delta (B vs A)</th>
            </tr>
          </thead>
          <tbody>
            ${CRUX_METRICS.map((def) => {
              const valA = toNum(resA.record?.metrics?.[def.key]?.percentiles?.p75);
              const valB = toNum(resB.record?.metrics?.[def.key]?.percentiles?.p75);
              const ratA = getCruxRating(def.key, valA);
              const ratB = getCruxRating(def.key, valB);
              const delta = valA !== null && valB !== null ? valB - valA : null;
              const isNeutral =
                delta !== null &&
                Math.abs(delta) < (def.key === 'cumulative_layout_shift' ? 0.002 : 5);
              const deltaCls =
                delta === null || isNeutral
                  ? 'muted'
                  : delta < 0
                    ? 'crux-delta-good'
                    : 'crux-delta-poor';

              return `
                <tr>
                  <td>
                    <div class="crux-tbl-short">${escHtml(def.shortName)}</div>
                    <div class="muted small">${escHtml(def.name)}</div>
                  </td>
                  <td>
                    <div class="mono"><b>${escHtml(formatCruxMetricValue(valA, def.key))}</b></div>
                    <span class="crux-tbl-status ${ratA.cls}">${escHtml(ratA.label)}</span>
                  </td>
                  <td>
                    <div class="mono"><b>${escHtml(formatCruxMetricValue(valB, def.key))}</b></div>
                    <span class="crux-tbl-status ${ratB.cls}">${escHtml(ratB.label)}</span>
                  </td>
                  <td class="num">
                    ${
                      delta === null
                        ? '<span class="muted">–</span>'
                        : `<span class="mono ${deltaCls}">${escHtml(formatCruxDelta(delta, def.key))} ${delta < 0 ? 'better' : delta > 0 ? 'slower' : ''}</span>`
                    }
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
