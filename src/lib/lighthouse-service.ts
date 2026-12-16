import { getCruxConfig, getLighthouseConfig, type LighthouseApiConfig } from './api-keys';
import { escHtml } from './html';
import {
  getAuditStackAdvice,
  resolveLighthouseStackPacks,
} from './lighthouse-stack-packs';
import { withHttpsScheme } from './url';

export type LighthouseStrategy = 'mobile' | 'desktop';
export type LighthouseViewFilter =
  | 'overview'
  | 'performance'
  | 'accessibility'
  | 'best-practices'
  | 'seo'
  | 'diagnostics';

export interface LighthouseAuditRef {
  id: string;
  weight: number;
  group?: string;
  acronym?: string;
  relevantAudits?: string[];
}

export interface LighthouseCategory {
  id: string;
  title: string;
  description?: string;
  manualDescription?: string;
  score: number | null;
  auditRefs: LighthouseAuditRef[];
}

export interface LighthouseHeadingCol {
  key: string | null;
  valueType?: string;
  label?: string;
  granularity?: number;
  subItemsHeading?: {
    key: string;
    valueType?: string;
  };
}

export interface LighthouseNodeDetail {
  type?: 'node';
  lhId?: string;
  path?: string;
  selector?: string;
  boundingRect?: { width?: number; height?: number; top?: number; left?: number };
  snippet?: string;
  nodeLabel?: string;
  explanation?: string;
}

export interface LighthouseDetails {
  type?: string;
  headings?: LighthouseHeadingCol[];
  items?: Array<Record<string, unknown>>;
  overallSavingsMs?: number;
  overallSavingsBytes?: number;
  sortedBy?: string[];
  summary?: { wastedMs?: number; wastedBytes?: number };
  scale?: number;
  debugData?: Record<string, unknown>;
}

export interface LighthouseAudit {
  id: string;
  title: string;
  description?: string;
  score: number | null;
  scoreDisplayMode?:
    | 'numeric'
    | 'binary'
    | 'informative'
    | 'notApplicable'
    | 'not-applicable'
    | 'manual'
    | 'error';
  numericValue?: number;
  numericUnit?: string;
  displayValue?: string;
  explanation?: string;
  warnings?: string[];
  details?: LighthouseDetails;
}

export interface LighthouseEntity {
  name: string;
  isFirstParty?: boolean;
  isUnrecognized?: boolean;
  homepage?: string;
  category?: string;
  origins?: string[];
  wastedMs?: number;
}

export interface LighthouseStackPack {
  id: string;
  title: string;
  iconDataURL?: string;
  descriptions?: Record<string, string>;
}

export interface LighthouseLhr {
  lighthouseVersion?: string;
  requestedUrl?: string;
  mainDocumentUrl?: string;
  finalDisplayedUrl?: string;
  finalUrl?: string;
  fetchTime?: string;
  userAgent?: string;
  runWarnings?: string[];
  environment?: {
    networkUserAgent?: string;
    hostUserAgent?: string;
    benchmarkIndex?: number;
    credits?: Record<string, string>;
  };
  configSettings?: {
    formFactor?: 'mobile' | 'desktop' | string;
    screenEmulation?: {
      mobile?: boolean;
      width?: number;
      height?: number;
      deviceScaleFactor?: number;
    };
    throttlingMethod?: string;
    throttling?: {
      rttMs?: number;
      throughputKbps?: number;
      cpuSlowdownMultiplier?: number;
    };
    onlyCategories?: string[];
  };
  categories?: Record<string, LighthouseCategory>;
  categoryGroups?: Record<string, { title: string; description?: string }>;
  audits?: Record<string, LighthouseAudit>;
  stackPacks?: LighthouseStackPack[];
  entities?: LighthouseEntity[];
  timing?: {
    total?: number;
  };
}

export interface LighthouseReportResponse {
  ok?: boolean;
  strategy?: LighthouseStrategy;
  requestedUrl?: string;
  analyzedAt?: string;
  lighthouseResult?: LighthouseLhr;
  loadingExperience?: Record<string, unknown> | null;
  citation?: string;
  isTestFixture?: boolean;
  isImportedLhr?: boolean;
  error?: {
    code?: string;
    message: string;
  };
}

export interface LighthouseTestResponse {
  ok: boolean;
  message: string;
  latencyMs?: number;
  lighthouseVersion?: string | null;
  seoScore?: number | null;
  citation?: string;
}

export const LAB_METRIC_DEFS = [
  { id: 'first-contentful-paint', shortName: 'FCP', fallbackTitle: 'First Contentful Paint' },
  { id: 'largest-contentful-paint', shortName: 'LCP', fallbackTitle: 'Largest Contentful Paint' },
  { id: 'total-blocking-time', shortName: 'TBT', fallbackTitle: 'Total Blocking Time' },
  { id: 'cumulative-layout-shift', shortName: 'CLS', fallbackTitle: 'Cumulative Layout Shift' },
  { id: 'speed-index', shortName: 'SI', fallbackTitle: 'Speed Index' },
  { id: 'interactive', shortName: 'TTI', fallbackTitle: 'Time to Interactive' },
  { id: 'server-response-time', shortName: 'TTFB', fallbackTitle: 'Initial Server Response Time' },
] as const;

const DIAGNOSTIC_AUDIT_IDS = new Set([
  'dom-size',
  'mainthread-work-breakdown',
  'bootup-time',
  'total-byte-weight',
  'third-party-summary',
  'largest-contentful-paint-element',
  'lcp-lazy-loaded',
  'layout-shifts',
  'network-rtt',
  'network-server-latency',
  'long-tasks',
  'critical-request-chains',
  'resource-summary',
]);

const lhSessionCache = new Map<string, LighthouseReportResponse>();

export function clearLighthouseCache(): void {
  lhSessionCache.clear();
}

export function resolveEffectiveLighthouseKey(
  cfg?: LighthouseApiConfig | null,
): string {
  const lh = cfg ?? getLighthouseConfig();
  if (lh?.key?.trim()) return lh.key.trim();
  if (!lh || lh.reuseCruxKey !== false) {
    return getCruxConfig()?.key?.trim() || '';
  }
  return '';
}

export function getLighthouseScoreBand(score0to1: number | null | undefined): {
  pct: number | null;
  cls: 'lh-good' | 'lh-average' | 'lh-poor' | 'lh-neutral';
  label: string;
} {
  if (score0to1 == null || !Number.isFinite(score0to1)) {
    return { pct: null, cls: 'lh-neutral', label: 'N/A' };
  }
  const pct = Math.round(score0to1 * 100);
  if (pct >= 90) return { pct, cls: 'lh-good', label: 'Good' };
  if (pct >= 50) return { pct, cls: 'lh-average', label: 'Needs Improvement' };
  return { pct, cls: 'lh-poor', label: 'Poor' };
}

export function formatBytesCompact(bytes: unknown): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '–';
  if (n < 1024) return `${Math.round(n)} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KiB`;
  return `${(kb / 1024).toFixed(2)} MiB`;
}

export function formatMsCompact(ms: unknown): string {
  const n = Number(ms);
  if (!Number.isFinite(n)) return '–';
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(2)} s`;
  return `${Math.round(n)} ms`;
}

/**
 * Safely converts Lighthouse Markdown descriptions (`[text](https://...)` & `` `code` ``)
 * into escaped HTML, allowing only http(s) links.
 */
export function renderLhDescriptionHtml(raw?: string): string {
  if (!raw) return '';
  const escaped = escHtml(raw);
  return escaped
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="lh-doc-link">${label} &nearr;</a>`;
    })
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function parseImportedLhrJson(rawText: string): LighthouseReportResponse {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return {
      error: {
        code: 'INVALID_JSON',
        message: 'Uploaded file is not valid JSON.',
      },
    };
  }

  const candidate = (
    parsed.lighthouseResult && typeof parsed.lighthouseResult === 'object'
      ? parsed.lighthouseResult
      : parsed
  ) as LighthouseLhr;

  if (!candidate || typeof candidate !== 'object' || !candidate.categories || !candidate.audits) {
    return {
      error: {
        code: 'INVALID_LHR',
        message:
          'JSON does not appear to be a valid Lighthouse Report (missing `categories` and `audits`).',
      },
    };
  }

  const formFactor = candidate.configSettings?.formFactor;
  const strategy: LighthouseStrategy =
    formFactor === 'desktop' ? 'desktop' : 'mobile';

  return {
    ok: true,
    strategy,
    requestedUrl:
      candidate.finalDisplayedUrl || candidate.finalUrl || candidate.requestedUrl || '',
    analyzedAt: candidate.fetchTime || new Date().toISOString(),
    lighthouseResult: candidate,
    isImportedLhr: true,
    citation: 'Source: Imported Google Lighthouse Report (LHR JSON)',
  };
}

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const LIGHTHOUSE_CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const;
/** PageSpeed runs a real Lighthouse audit, which can take 10–60 s. */
const PSI_TIMEOUT_MS = 90_000;
const LH_CITATION = 'Source: Google Lighthouse (PageSpeed Insights v5 API)';
/** Lighthouse results are large, so keep only the most recent few per session. */
const LH_CACHE_LIMIT = 6;

interface PsiSuccess {
  ok: true;
  json: {
    lighthouseResult?: LighthouseLhr;
    loadingExperience?: Record<string, unknown>;
    analysisUTCTimestamp?: string;
  };
}
interface PsiFailure {
  ok: false;
  error: { code: string; message: string };
}

/**
 * Calls the PageSpeed Insights v5 API straight from the browser. Google fetches
 * the target page; this app's server is not involved at all,
 * and the run is not bound by serverless function time or size limits.
 * The key (if any) is sent only to Google.
 */
export async function callPageSpeed(opts: {
  target: string;
  strategy: LighthouseStrategy;
  categories: readonly string[];
  apiKey: string;
}): Promise<PsiSuccess | PsiFailure> {
  const params = new URLSearchParams({ url: opts.target, strategy: opts.strategy });
  for (const cat of opts.categories) params.append('category', cat);
  if (opts.apiKey) params.set('key', opts.apiKey);

  let res: Response;
  try {
    res = await fetch(`${PSI_ENDPOINT}?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(PSI_TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    return {
      ok: false,
      error: {
        code: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: timedOut
          ? 'Google PageSpeed did not finish the Lighthouse audit within 90 seconds. Try again.'
          : `Could not reach Google PageSpeed: ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (res.status === 429) {
      return {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message:
            'Google PageSpeed / Lighthouse quota exceeded (HTTP 429). Add a Google API key on the Integrations page or wait a moment and retry.',
        },
      };
    }
    return {
      ok: false,
      error: {
        code: res.status === 400 || res.status === 401 || res.status === 403 ? 'AUTH_OR_INPUT_ERROR' : 'UPSTREAM_ERROR',
        message: body.error?.message || `PageSpeed / Lighthouse API returned HTTP ${res.status}`,
      },
    };
  }

  const json = (await res.json().catch(() => null)) as PsiSuccess['json'] | null;
  if (!json) {
    return { ok: false, error: { code: 'BAD_RESPONSE', message: 'PageSpeed returned a response that is not JSON.' } };
  }
  return { ok: true, json };
}

export async function testLighthouseKey(
  config?: LighthouseApiConfig | null,
): Promise<LighthouseTestResponse> {
  const apiKey = resolveEffectiveLighthouseKey(config);
  const strategy = config?.defaultStrategy === 'desktop' ? 'desktop' : 'mobile';
  const start = performance.now();
  const result = await callPageSpeed({
    target: 'https://example.com',
    strategy,
    categories: ['seo'],
    apiKey,
  });
  const latencyMs = Math.round(performance.now() - start);

  if (!result.ok) {
    return { ok: false, message: result.error.message };
  }
  const lhr = result.json.lighthouseResult;
  const seo = lhr?.categories?.seo?.score;
  return {
    ok: true,
    message: apiKey
      ? 'Google Lighthouse (PageSpeed v5) API key verified.'
      : 'Connected via anonymous Google PageSpeed v5 quota.',
    latencyMs,
    lighthouseVersion: lhr?.lighthouseVersion ?? null,
    seoScore: seo != null ? Math.round(seo * 100) : null,
    citation: LH_CITATION,
  };
}

export async function fetchLighthouseReport(
  opts: { target: string; strategy: LighthouseStrategy },
  config?: LighthouseApiConfig | null,
): Promise<LighthouseReportResponse> {
  const target = withHttpsScheme(opts.target);
  let parsed: URL | null = null;
  try {
    parsed = new URL(target);
  } catch {
    parsed = null;
  }
  if (!parsed || !/^https?:$/.test(parsed.protocol)) {
    return {
      error: { code: 'INVALID_URL', message: 'Please enter a valid public http(s) URL to audit.' },
    };
  }

  const strategy: LighthouseStrategy = opts.strategy === 'desktop' ? 'desktop' : 'mobile';
  const cacheKey = `${strategy}|${target}`;
  const cached = lhSessionCache.get(cacheKey);
  if (cached) return cached;

  const result = await callPageSpeed({
    target,
    strategy,
    categories: LIGHTHOUSE_CATEGORIES,
    apiKey: resolveEffectiveLighthouseKey(config),
  });
  if (!result.ok) return { error: result.error };

  const { lighthouseResult, loadingExperience, analysisUTCTimestamp } = result.json;
  if (!lighthouseResult) {
    return {
      error: {
        code: 'EMPTY_LHR',
        message: 'Lighthouse did not return a valid lighthouseResult payload for this URL.',
      },
    };
  }

  const report: LighthouseReportResponse = {
    ok: true,
    strategy,
    requestedUrl: target,
    analyzedAt: analysisUTCTimestamp || new Date().toISOString(),
    lighthouseResult,
    loadingExperience: loadingExperience || null,
    citation: LH_CITATION,
  };
  lhSessionCache.set(cacheKey, report);
  while (lhSessionCache.size > LH_CACHE_LIMIT) {
    lhSessionCache.delete(lhSessionCache.keys().next().value!);
  }
  return report;
}

export interface ExtractedCategorySummary {
  id: string;
  title: string;
  description?: string;
  score: number | null;
  pct: number | null;
  cls: 'lh-good' | 'lh-average' | 'lh-poor' | 'lh-neutral';
  passedCount: number;
  failedCount: number;
  informativeCount: number;
}

export function extractLighthouseCategories(
  lhr: LighthouseLhr,
): ExtractedCategorySummary[] {
  const cats = lhr.categories || {};
  const audits = lhr.audits || {};
  const preferredOrder = ['performance', 'accessibility', 'best-practices', 'seo'];
  const keys = [
    ...preferredOrder.filter((k) => Boolean(cats[k])),
    ...Object.keys(cats).filter((k) => !preferredOrder.includes(k)),
  ];

  return keys.map((id) => {
    const cat = cats[id];
    const band = getLighthouseScoreBand(cat.score);
    let passedCount = 0;
    let failedCount = 0;
    let informativeCount = 0;

    for (const ref of cat.auditRefs || []) {
      const a = audits[ref.id];
      if (!a) continue;
      const mode = a.scoreDisplayMode;
      if (mode === 'notApplicable' || mode === 'not-applicable' || mode === 'manual') {
        continue;
      }
      if (mode === 'informative' || a.score === null) {
        informativeCount++;
      } else if (a.score >= 0.9) {
        passedCount++;
      } else {
        failedCount++;
      }
    }

    return {
      id,
      title: cat.title || id,
      description: cat.description,
      score: cat.score,
      pct: band.pct,
      cls: band.cls,
      passedCount,
      failedCount,
      informativeCount,
    };
  });
}

export interface ExtractedLabMetric {
  id: string;
  shortName: string;
  title: string;
  description?: string;
  displayValue: string;
  numericValue?: number;
  score: number | null;
  weight: number;
  cls: 'lh-good' | 'lh-average' | 'lh-poor' | 'lh-neutral';
}

export function extractLabMetrics(lhr: LighthouseLhr): ExtractedLabMetric[] {
  const audits = lhr.audits || {};
  const perfRefs = lhr.categories?.performance?.auditRefs || [];
  const weightById = new Map<string, number>();
  for (const ref of perfRefs) {
    weightById.set(ref.id, Number(ref.weight) || 0);
  }

  return LAB_METRIC_DEFS.map((def) => {
    const audit = audits[def.id];
    const score = audit?.score ?? null;
    const band = getLighthouseScoreBand(score);
    const conciseValue =
      def.id === 'server-response-time' && audit?.numericValue != null
        ? formatMsCompact(audit.numericValue)
        : audit?.displayValue ||
          (audit?.numericValue != null
            ? def.id === 'cumulative-layout-shift'
              ? audit.numericValue.toFixed(3)
              : formatMsCompact(audit.numericValue)
            : '–');
    return {
      id: def.id,
      shortName: def.shortName,
      title: audit?.title || def.fallbackTitle,
      description: audit?.description,
      displayValue: conciseValue,
      numericValue: audit?.numericValue,
      score,
      weight: weightById.get(def.id) || 0,
      cls: band.cls,
    };
  });
}

export interface ExtractedOpportunity {
  audit: LighthouseAudit;
  wastedMs: number;
  wastedBytes: number;
  groupTitle: string;
}

export function extractOpportunities(lhr: LighthouseLhr): ExtractedOpportunity[] {
  const audits = lhr.audits || {};
  const perfRefs = lhr.categories?.performance?.auditRefs || [];
  const groups = lhr.categoryGroups || {};
  const seen = new Set<string>();
  const results: ExtractedOpportunity[] = [];

  for (const ref of perfRefs) {
    if (seen.has(ref.id)) continue;
    const audit = audits[ref.id];
    if (!audit) continue;
    const wastedMs = Number(
      audit.details?.overallSavingsMs ?? audit.details?.summary?.wastedMs ?? 0,
    );
    const wastedBytes = Number(
      audit.details?.overallSavingsBytes ?? audit.details?.summary?.wastedBytes ?? 0,
    );
    const isOpportunity =
      audit.details?.type === 'opportunity' ||
      wastedMs > 0 ||
      (wastedBytes > 0 && (audit.score ?? 1) < 0.9);
    if (!isOpportunity || (audit.score != null && audit.score >= 0.9)) continue;

    seen.add(ref.id);
    results.push({
      audit,
      wastedMs: Number.isFinite(wastedMs) ? wastedMs : 0,
      wastedBytes: Number.isFinite(wastedBytes) ? wastedBytes : 0,
      groupTitle: (ref.group && groups[ref.group]?.title) || 'Opportunities',
    });
  }

  return results.sort((a, b) => b.wastedMs - a.wastedMs || b.wastedBytes - a.wastedBytes);
}

export interface CategoryAuditBuckets {
  failing: Array<{ audit: LighthouseAudit; weight: number; groupTitle: string }>;
  diagnostics: Array<{ audit: LighthouseAudit; weight: number; groupTitle: string }>;
  passed: Array<{ audit: LighthouseAudit; weight: number; groupTitle: string }>;
  other: Array<{ audit: LighthouseAudit; weight: number; groupTitle: string }>;
}

export function extractCategoryAudits(
  lhr: LighthouseLhr,
  categoryId: string,
): CategoryAuditBuckets {
  const cat = lhr.categories?.[categoryId];
  const audits = lhr.audits || {};
  const groups = lhr.categoryGroups || {};
  const buckets: CategoryAuditBuckets = {
    failing: [],
    diagnostics: [],
    passed: [],
    other: [],
  };
  if (!cat) return buckets;

  const seen = new Set<string>();
  for (const ref of cat.auditRefs || []) {
    if (seen.has(ref.id)) continue;
    seen.add(ref.id);
    const audit = audits[ref.id];
    if (!audit) continue;

    const mode = audit.scoreDisplayMode;
    const groupTitle = (ref.group && groups[ref.group]?.title) || 'General';
    const entry = { audit, weight: Number(ref.weight) || 0, groupTitle };

    if (mode === 'notApplicable' || mode === 'not-applicable' || mode === 'manual') {
      buckets.other.push(entry);
    } else if (mode === 'informative' || audit.score === null) {
      if (DIAGNOSTIC_AUDIT_IDS.has(audit.id) || (audit.details?.items?.length || 0) > 0 || audit.displayValue) {
        buckets.diagnostics.push(entry);
      } else {
        buckets.other.push(entry);
      }
    } else if (audit.score >= 0.9) {
      buckets.passed.push(entry);
    } else {
      buckets.failing.push(entry);
    }
  }

  buckets.failing.sort((a, b) => b.weight - a.weight || (a.audit.score ?? 1) - (b.audit.score ?? 1));
  return buckets;
}

export function renderLhScoreGaugeSvg(
  pct: number | null,
  cls: string,
  size = 64,
): string {
  const r = 24;
  const c = 2 * Math.PI * r;
  const val = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const offset = (c * (1 - val / 100)).toFixed(1);
  return `
    <svg class="lh-gauge-svg ${escHtml(cls)}" width="${size}" height="${size}" viewBox="0 0 60 60" aria-hidden="true">
      <circle class="lh-gauge-bg" cx="30" cy="30" r="${r}" />
      ${
        pct != null
          ? `<circle class="lh-gauge-arc" cx="30" cy="30" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset}" />`
          : ''
      }
      <text class="lh-gauge-num" x="30" y="30">${pct == null ? '–' : pct}</text>
    </svg>
  `;
}

function formatDetailCell(val: unknown, valueType?: string): string {
  if (val == null) return '<span class="muted">–</span>';
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.type === 'node' || obj.selector || obj.snippet) {
      const node = obj as LighthouseNodeDetail;
      const snippetHtml = node.snippet
        ? `<code class="lh-node-snippet">${escHtml(node.snippet.slice(0, 180))}</code>`
        : '';
      const selHtml = node.selector
        ? `<div class="lh-node-sel mono">${escHtml(node.selector)}</div>`
        : '';
      const labelHtml =
        !snippetHtml && node.nodeLabel
          ? `<span class="lh-node-label">${escHtml(node.nodeLabel)}</span>`
          : '';
      const explHtml = node.explanation
        ? `<div class="lh-node-expl">${escHtml(node.explanation)}</div>`
        : '';
      return `<div class="lh-node-cell">${snippetHtml}${labelHtml}${selHtml}${explHtml}</div>`;
    }
    if (obj.type === 'code' || obj.value != null) {
      return `<code>${escHtml(String(obj.value ?? ''))}</code>`;
    }
    if (obj.url) {
      const u = String(obj.url);
      return `<span class="lh-url-val mono" title="${escHtml(u)}">${escHtml(u)}</span>`;
    }
    return `<code>${escHtml(JSON.stringify(obj).slice(0, 140))}</code>`;
  }

  switch (valueType) {
    case 'bytes':
      return `<span class="mono">${escHtml(formatBytesCompact(val))}</span>`;
    case 'timespanMs':
    case 'ms':
      return `<span class="mono">${escHtml(formatMsCompact(val))}</span>`;
    case 'url': {
      const s = String(val);
      return `<span class="lh-url-val mono" title="${escHtml(s)}">${escHtml(s)}</span>`;
    }
    case 'code':
      return `<code>${escHtml(String(val))}</code>`;
    case 'numeric': {
      const num = Number(val);
      return `<span class="mono">${Number.isFinite(num) ? num.toLocaleString() : escHtml(String(val))}</span>`;
    }
    default:
      return escHtml(String(val));
  }
}

export function renderLhAuditDetailsHtml(details?: LighthouseDetails): string {
  if (!details) return '';
  const headings = (details.headings || []).filter((h) => h.key);
  const items = details.items || [];
  if (!headings.length || !items.length) return '';

  const visibleItems = items.slice(0, 12);
  const extraCount = items.length - visibleItems.length;

  return `
    <div class="lh-detail-table-wrap">
      <table class="lh-detail-table">
        <thead>
          <tr>
            ${headings
              .map((h) => {
                const isNum =
                  h.valueType === 'bytes' ||
                  h.valueType === 'ms' ||
                  h.valueType === 'timespanMs' ||
                  h.valueType === 'numeric';
                return `<th class="${isNum ? 'num' : ''}">${escHtml(h.label || h.key || '')}</th>`;
              })
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${visibleItems
            .map(
              (item) => `
            <tr>
              ${headings
                .map((h) => {
                  const key = h.key!;
                  const isNum =
                    h.valueType === 'bytes' ||
                    h.valueType === 'ms' ||
                    h.valueType === 'timespanMs' ||
                    h.valueType === 'numeric';
                  return `<td class="${isNum ? 'num' : ''}">${formatDetailCell(item[key], h.valueType)}</td>`;
                })
                .join('')}
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
      ${
        extraCount > 0
          ? `<div class="lh-detail-more muted small">+ ${extraCount} additional item(s) included in exported LHR JSON</div>`
          : ''
      }
    </div>
  `;
}

export function buildLighthouseMarkdown(
  res: LighthouseReportResponse,
  overridePackId = 'auto',
): string {
  const lhr = res.lighthouseResult;
  if (!lhr) return '';
  const url = lhr.finalDisplayedUrl || lhr.finalUrl || lhr.requestedUrl || res.requestedUrl || '';
  const activePacks = resolveLighthouseStackPacks(lhr, overridePackId);
  const cats = extractLighthouseCategories(lhr);
  const metrics = extractLabMetrics(lhr);
  const opps = extractOpportunities(lhr);

  const lines: string[] = [
    `# Lighthouse Report: ${url}`,
    '',
    `- **Strategy:** ${res.strategy || lhr.configSettings?.formFactor || 'mobile'}`,
    `- **Lighthouse Version:** ${lhr.lighthouseVersion || 'unknown'}`,
    ...(activePacks.length
      ? [`- **Stack Packs:** ${activePacks.map((p) => p.title).join(', ')}`]
      : []),
    `- **Fetched:** ${lhr.fetchTime || res.analyzedAt || ''}`,
    '',
    '## Category Scores',
    '',
    '| Category | Score | Passed | Failing |',
    '| :--- | ---: | ---: | ---: |',
    ...cats.map(
      (c) =>
        `| ${c.title} | ${c.pct != null ? `${c.pct}/100` : 'N/A'} | ${c.passedCount} | ${c.failedCount} |`,
    ),
    '',
    '## Lab Performance Metrics',
    '',
    '| Metric | Value | Score | Weight |',
    '| :--- | :--- | ---: | ---: |',
    ...metrics.map(
      (m) =>
        `| ${m.title} (${m.shortName}) | ${m.displayValue} | ${m.score != null ? `${Math.round(m.score * 100)}` : '–'} | ${m.weight}% |`,
    ),
  ];

  if (opps.length) {
    lines.push('', '## Top Performance Opportunities', '');
    for (const o of opps.slice(0, 10)) {
      const savings: string[] = [];
      if (o.wastedMs > 0) savings.push(`${formatMsCompact(o.wastedMs)} estimated savings`);
      if (o.wastedBytes > 0) savings.push(`${formatBytesCompact(o.wastedBytes)}`);
      lines.push(`- **${o.audit.title}**${savings.length ? ` (${savings.join(', ')})` : ''}`);
      for (const tip of getAuditStackAdvice(o.audit.id, activePacks)) {
        lines.push(`  - *${tip.pack.title}:* ${tip.advice}`);
      }
    }
  }

  for (const catId of ['accessibility', 'best-practices', 'seo']) {
    const cat = lhr.categories?.[catId];
    if (!cat) continue;
    const { failing } = extractCategoryAudits(lhr, catId);
    if (failing.length) {
      lines.push('', `## Failing ${cat.title} Audits`, '');
      for (const f of failing.slice(0, 12)) {
        lines.push(
          `- **${f.audit.title}**${f.audit.displayValue ? ` (${f.audit.displayValue})` : ''}`,
        );
      }
    }
  }

  lines.push(
    '',
    '---',
    res.isTestFixture
      ? '*Note: Synthetic offline Lighthouse LHR fixture (`src/lib/test-data.ts`).*'
      : `*${res.citation || 'Source: Google Lighthouse (PageSpeed Insights v5 API)'}*`,
  );

  return lines.join('\n');
}
