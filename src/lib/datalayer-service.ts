/**
 * Static Schema.org structured data, Google Tag Manager (GTM), GA4/Ads/Floodlight
 * tag ID, dataLayer push, Google Consent Mode v2 and PII auditing engine adapted
 * from https://github.com/alaric-visi/audit-datalayer.
 */

export type RichResultStatus = 'eligible' | 'warnings' | 'invalid' | 'retired' | 'info';
export type DataLayerIssueSeverity = 'error' | 'warning' | 'info';
export type DataLayerIssueArea =
  | 'structured-data'
  | 'consent-privacy'
  | 'tracking-ga4'
  | 'tag-hygiene';

export interface SchemaEntityAudit {
  id: string;
  format: 'json-ld' | 'microdata' | 'rdfa';
  types: string[];
  primaryType: string;
  line: number;
  richResultStatus: RichResultStatus;
  richResultNote: string;
  repairedSyntax?: string[];
  missingRequired: string[];
  missingRecommended: string[];
  raw: Record<string, unknown>;
}

export interface DetectedTagId {
  id: string;
  kind: 'GTM' | 'GA4' | 'GT' | 'UA' | 'AW' | 'DC';
  label: string;
  source: 'script-src' | 'inline-script' | 'noscript-iframe';
  line: number;
  retired?: boolean;
  firstPartyHost?: string;
  customDataLayerName?: string;
}

export interface DataLayerPushItem {
  index: number;
  callType: 'dataLayer.push' | 'dataLayer=' | 'gtag';
  variableName: string;
  eventName: string | null;
  timing: 'load' | 'deferred' | 'consent-gated';
  line: number;
  payload: unknown;
  rawSnippet: string;
  piiFlags: string[];
  ecommerceType?: string;
}

export interface ConsentModeSummary {
  detected: boolean;
  v2Complete: boolean;
  orderedBeforeTags: boolean;
  defaults: Record<string, string>;
  missingV2Signals: string[];
  cmpsDetected: string[];
}

export interface DataLayerIssue {
  id: string;
  severity: DataLayerIssueSeverity;
  area: DataLayerIssueArea;
  title: string;
  detail: string;
  line?: number;
  path?: string;
  fix?: string;
}

export interface DataLayerAuditResult {
  url: string;
  auditedAt: string;
  score: number;
  entities: SchemaEntityAudit[];
  tagIds: DetectedTagId[];
  pushes: DataLayerPushItem[];
  consent: ConsentModeSummary;
  vendors: string[];
  issues: DataLayerIssue[];
  suggestedJsonLd?: Record<string, unknown> | null;
  isMock?: boolean;
  presetId?: string;
}

const RETIRED_RICH_RESULT_TYPES: Record<string, string> = {
  FAQPage: 'FAQPage rich results are restricted to authoritative government and health sites.',
  HowTo: 'HowTo rich results were retired by Google Search.',
  ClaimReview: 'ClaimReview rich results have limited/retired eligibility.',
  CourseInfo: 'CourseInfo rich results were retired by Google Search.',
  PracticeProblem: 'PracticeProblem rich results were retired by Google Search.',
};

const SCHEMA_REQUIREMENTS: Record<string, { required: string[]; recommended: string[] }> = {
  Product: {
    required: ['name'],
    recommended: ['image', 'description', 'sku', 'brand', 'offers'],
  },
  Article: {
    required: ['headline'],
    recommended: ['image', 'datePublished', 'dateModified', 'author'],
  },
  NewsArticle: {
    required: ['headline'],
    recommended: ['image', 'datePublished', 'dateModified', 'author'],
  },
  BlogPosting: {
    required: ['headline'],
    recommended: ['image', 'datePublished', 'dateModified', 'author'],
  },
  BreadcrumbList: {
    required: ['itemListElement'],
    recommended: [],
  },
  Organization: {
    required: ['name', 'url'],
    recommended: ['logo', 'sameAs'],
  },
  LocalBusiness: {
    required: ['name', 'address'],
    recommended: ['telephone', 'openingHoursSpecification', 'url'],
  },
  Event: {
    required: ['name', 'startDate', 'location'],
    recommended: ['image', 'description', 'offers'],
  },
  Recipe: {
    required: ['name', 'image'],
    recommended: ['author', 'prepTime', 'cookTime', 'recipeIngredient', 'recipeInstructions'],
  },
  VideoObject: {
    required: ['name', 'description', 'thumbnailUrl', 'uploadDate'],
    recommended: ['duration', 'contentUrl', 'embedUrl'],
  },
  SoftwareApplication: {
    required: ['name', 'offers'],
    recommended: ['applicationCategory', 'operatingSystem'],
  },
  FAQPage: {
    required: ['mainEntity'],
    recommended: [],
  },
};

const CONSENT_V2_SIGNALS = [
  'ad_storage',
  'analytics_storage',
  'ad_user_data',
  'ad_personalization',
];

const GA4_RESERVED_EVENTS = new Set([
  'ad_activeview',
  'ad_click',
  'ad_exposure',
  'ad_impression',
  'ad_query',
  'adunit_exposure',
  'app_clear_data',
  'app_install',
  'app_remove',
  'app_update',
  'error',
  'first_open',
  'first_visit',
  'in_app_purchase',
  'notification_dismiss',
  'notification_foreground',
  'notification_open',
  'notification_receive',
  'os_update',
  'screen_view',
  'session_start',
  'user_engagement',
]);

const GA4_ECOMMERCE_EVENTS = new Set([
  'view_item_list',
  'select_item',
  'view_item',
  'add_to_wishlist',
  'add_to_cart',
  'remove_from_cart',
  'view_cart',
  'begin_checkout',
  'add_shipping_info',
  'add_payment_info',
  'purchase',
  'refund',
]);

const PLACEHOLDER_ID_RE = /^(GTM-X+|G-X+|UA-0+-0|UA-12345|AW-0+|AW-X+|DC-0+|GT-X+)$/i;

const CMP_SIGNATURES: Array<{ name: string; re: RegExp }> = [
  { name: 'OneTrust', re: /onetrust|optanon|cdn\.cookielaw\.org/i },
  { name: 'Cookiebot', re: /cookiebot|consent\.cookiebot\.com/i },
  { name: 'Didomi', re: /didomi|sdk\.privacy-center\.org/i },
  { name: 'Usercentrics', re: /usercentrics|app\.usercentrics\.eu/i },
  { name: 'Quantcast', re: /quantcast\.mgr\.consensu\.org|__tcfapi/i },
  { name: 'TrustArc', re: /trustarc|consent\.trustarc\.com/i },
  { name: 'CookieYes', re: /cookieyes|cdn-cookieyes\.com/i },
  { name: 'Complianz', re: /complianz|cmplz_/i },
  { name: 'iubenda', re: /iubenda|cdn\.iubenda\.com/i },
  { name: 'Osano', re: /osano|cmp\.osano\.com/i },
  { name: 'Termly', re: /termly\.io/i },
  { name: 'Axeptio', re: /axeptio|static\.axept\.io/i },
  { name: 'Klaro', re: /klaro/i },
  { name: 'Shopify Privacy', re: /shopify.*consent|customerPrivacy/i },
];

const VENDOR_SIGNATURES: Array<{ name: string; re: RegExp }> = [
  { name: 'Meta Pixel', re: /connect\.facebook\.net|fbq\s*\(/i },
  { name: 'TikTok Pixel', re: /analytics\.tiktok\.com|ttq\./i },
  { name: 'LinkedIn Insight', re: /snap\.licdn\.com|_linkedin_partner_id/i },
  { name: 'Microsoft UET', re: /bat\.bing\.com|uetq/i },
  { name: 'Pinterest Tag', re: /s\.pinimg\.com\/ct\/core\.js|pintrk\s*\(/i },
  { name: 'Snap Pixel', re: /sc-static\.net\/scevent\.min\.js|snaptr\s*\(/i },
  { name: 'Reddit Pixel', re: /redditstatic\.com\/ads\/pixel\.js|rdt\s*\(/i },
  { name: 'X / Twitter Pixel', re: /static\.ads-twitter\.com|twq\s*\(/i },
  { name: 'HubSpot', re: /js\.hs-scripts\.com|hs-analytics/i },
  { name: 'Segment', re: /cdn\.segment\.com\/analytics\.js/i },
  { name: 'Klaviyo', re: /static\.klaviyo\.com|_learnq/i },
  { name: 'Hotjar', re: /static\.hotjar\.com|hjid/i },
  { name: 'Adobe Analytics', re: /assets\.adobedtm\.com|s_code|adobeDataLayer/i },
];

const EMAIL_PII_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
const PHONE_PII_RE = /(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/;
const UK_POSTCODE_RE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/;

function lineOfOffset(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/** Attempts strict JSON.parse first, then forgiving JSON-LD repair (comments, CDATA, trailing commas). */
export function parseJsonLdForgiving(raw: string): {
  parsed: unknown | null;
  repairs: string[];
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { parsed: null, repairs: [], error: 'Empty JSON-LD script block.' };

  try {
    return { parsed: JSON.parse(trimmed), repairs: [] };
  } catch {
    // Attempt forgiving repair
  }

  const repairs: string[] = [];
  let fixed = trimmed;

  if (/^<!\[CDATA\[/.test(fixed) || /\]\]>$/.test(fixed)) {
    fixed = fixed.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
    repairs.push('Stripped CDATA wrapper');
  }
  if (/^<!--/.test(fixed) || /-->$/.test(fixed)) {
    fixed = fixed.replace(/^<!--/, '').replace(/-->$/, '').trim();
    repairs.push('Stripped HTML comment wrapper');
  }
  if (/\/\*[\s\S]*?\*\//.test(fixed)) {
    fixed = fixed.replace(/\/\*[\s\S]*?\*\//g, '');
    repairs.push('Removed block comments');
  }
  if (/,\s*([}\]])/.test(fixed)) {
    fixed = fixed.replace(/,\s*([}\]])/g, '$1');
    repairs.push('Removed trailing commas');
  }

  try {
    return { parsed: JSON.parse(fixed), repairs };
  } catch (err) {
    return {
      parsed: null,
      repairs,
      error: err instanceof Error ? err.message : 'Invalid JSON-LD syntax.',
    };
  }
}

function normalizeTypes(rawType: unknown): string[] {
  if (typeof rawType === 'string') return [rawType.replace(/^https?:\/\/schema\.org\//i, '')];
  if (Array.isArray(rawType)) {
    return rawType
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.replace(/^https?:\/\/schema\.org\//i, ''));
  }
  return ['Thing'];
}

function evaluateSchemaEntity(
  obj: Record<string, unknown>,
  format: 'json-ld' | 'microdata' | 'rdfa',
  line: number,
  idx: number,
  repairedSyntax?: string[]
): SchemaEntityAudit {
  const types = normalizeTypes(obj['@type']);
  const primaryType = types[0] || 'Thing';
  const reqs = SCHEMA_REQUIREMENTS[primaryType];
  const missingRequired: string[] = [];
  const missingRecommended: string[] = [];

  if (reqs) {
    for (const key of reqs.required) {
      if (obj[key] == null || obj[key] === '') missingRequired.push(key);
    }
    for (const key of reqs.recommended) {
      if (obj[key] == null || obj[key] === '') missingRecommended.push(key);
    }
  }

  let richResultStatus: RichResultStatus = 'info';
  let richResultNote = 'Recognised Schema.org entity.';

  if (RETIRED_RICH_RESULT_TYPES[primaryType]) {
    richResultStatus = 'retired';
    richResultNote = RETIRED_RICH_RESULT_TYPES[primaryType];
  } else if (reqs) {
    if (missingRequired.length > 0) {
      richResultStatus = 'invalid';
      richResultNote = `Missing required rich result field(s): ${missingRequired.join(', ')}.`;
    } else if (missingRecommended.length > 0) {
      richResultStatus = 'warnings';
      richResultNote = `Eligible with warnings (missing recommended: ${missingRecommended.join(', ')}).`;
    } else {
      richResultStatus = 'eligible';
      richResultNote = 'Meets Google Search Central required and recommended properties.';
    }
  }

  return {
    id: `ent-${idx + 1}`,
    format,
    types,
    primaryType,
    line,
    richResultStatus,
    richResultNote,
    ...(repairedSyntax?.length ? { repairedSyntax } : {}),
    missingRequired,
    missingRecommended,
    raw: obj,
  };
}

/** Extracts JSON-LD, Microdata and RDFa entities from raw HTML. */
export function extractSchemaEntities(html: string): {
  entities: SchemaEntityAudit[];
  parseErrors: Array<{ line: number; message: string }>;
} {
  const entities: SchemaEntityAudit[] = [];
  const parseErrors: Array<{ line: number; message: string }> = [];

  // 1. JSON-LD <script type="application/ld+json">
  const ldRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(ldRe)) {
    const line = lineOfOffset(html, m.index ?? 0);
    const { parsed, repairs, error } = parseJsonLdForgiving(m[1] || '');
    if (error || !parsed) {
      parseErrors.push({ line, message: error || 'Invalid JSON-LD block.' });
      continue;
    }
    const pushObj = (node: unknown) => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return;
      const rec = node as Record<string, unknown>;
      if (Array.isArray(rec['@graph'])) {
        for (const item of rec['@graph']) pushObj(item);
        return;
      }
      if (rec['@type']) {
        entities.push(evaluateSchemaEntity(rec, 'json-ld', line, entities.length, repairs));
      }
    };
    if (Array.isArray(parsed)) {
      for (const item of parsed) pushObj(item);
    } else {
      pushObj(parsed);
    }
  }

  // 2. Microdata itemscope + itemtype
  const microRe = /<([a-z0-9-]+)\b[^>]*\bitemscope\b[^>]*\bitemtype\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const m of html.matchAll(microRe)) {
    const line = lineOfOffset(html, m.index ?? 0);
    const typeName = m[2].trim().replace(/^https?:\/\/schema\.org\//i, '');
    const slice = html.slice(m.index ?? 0, (m.index ?? 0) + 1800);
    const obj: Record<string, unknown> = { '@type': typeName };
    for (const pm of slice.matchAll(/\bitemprop\s*=\s*["']([^"']+)["'][^>]*?(?:content\s*=\s*["']([^"']+)["']|>([^<]{1,120})<)/gi)) {
      const k = pm[1].trim();
      const v = (pm[2] || pm[3] || '').trim();
      if (k && v && !(k in obj)) obj[k] = v;
    }
    entities.push(evaluateSchemaEntity(obj, 'microdata', line, entities.length));
  }

  // 3. RDFa typeof="..."
  const rdfaRe = /<([a-z0-9-]+)\b[^>]*\btypeof\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const m of html.matchAll(rdfaRe)) {
    const line = lineOfOffset(html, m.index ?? 0);
    const typeName = m[2].trim().replace(/^(schema:|https?:\/\/schema\.org\/)/i, '');
    if (!typeName || /^(website|webpage)$/i.test(typeName) && entities.some((e) => e.primaryType.toLowerCase() === typeName.toLowerCase())) {
      continue;
    }
    entities.push(evaluateSchemaEntity({ '@type': typeName }, 'rdfa', line, entities.length));
  }

  return { entities, parseErrors };
}

/** Loose JS object literal evaluator (JSON-safe without eval) for static dataLayer.push payloads. */
function parseJsObjectLiteralSafe(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    // Convert unquoted keys, single-quoted strings and trailing commas into JSON
  }
  let s = trimmed
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner: string) => `"${inner.replace(/"/g, '\\"')}"`)
    .replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)(\s*:)/g, '$1"$2"$3')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\bundefined\b/g, 'null');
  try {
    return JSON.parse(s);
  } catch {
    return { _raw: trimmed.slice(0, 240) };
  }
}

/** Extracts balanced (...) call arguments starting at the opening parenthesis index. */
function extractBalancedParens(src: string, openIdx: number): string | null {
  let depth = 0;
  let inStr: string | null = null;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
      } else if (ch === inStr) {
        inStr = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return src.slice(openIdx + 1, i);
    }
  }
  return null;
}

function detectPiiInPayload(payload: unknown): string[] {
  const flags: string[] = [];
  const str = typeof payload === 'string' ? payload : JSON.stringify(payload || {});
  if (EMAIL_PII_RE.test(str)) flags.push('Email address detected');
  if (PHONE_PII_RE.test(str)) flags.push('Phone number pattern detected');
  if (UK_POSTCODE_RE.test(str) && /postcode|zip|address/i.test(str)) flags.push('Postcode / address field detected');
  if (/"(email|user_email|phone|ssn|password)"\s*:/i.test(str)) flags.push('Sensitive PII key name');
  return Array.from(new Set(flags));
}

function classifyTagKind(id: string): { kind: DetectedTagId['kind']; label: string; retired?: boolean } {
  if (id.startsWith('GTM-')) return { kind: 'GTM', label: 'Google Tag Manager' };
  if (id.startsWith('G-')) return { kind: 'GA4', label: 'Google Analytics 4' };
  if (id.startsWith('GT-')) return { kind: 'GT', label: 'Google Tag' };
  if (id.startsWith('UA-')) return { kind: 'UA', label: 'Universal Analytics (Retired)', retired: true };
  if (id.startsWith('AW-')) return { kind: 'AW', label: 'Google Ads' };
  return { kind: 'DC', label: 'Campaign Manager / Floodlight' };
}

/** Runs the full static DataLayer, Schema.org, GTM, GA4, Consent Mode v2 and PII audit on HTML. */
export function auditDataLayerHtml(html: string, url = ''): DataLayerAuditResult {
  const issues: DataLayerIssue[] = [];
  const { entities, parseErrors } = extractSchemaEntities(html);

  for (const err of parseErrors) {
    issues.push({
      id: `jsonld-err-${err.line}`,
      severity: 'error',
      area: 'structured-data',
      title: 'Invalid JSON-LD syntax',
      detail: err.message,
      line: err.line,
      fix: 'Fix JSON syntax (check quotes, commas and braces) so Googlebot can parse the structured data.',
    });
  }

  for (const ent of entities) {
    if (ent.repairedSyntax?.length) {
      issues.push({
        id: `jsonld-repair-${ent.id}`,
        severity: 'warning',
        area: 'structured-data',
        title: `${ent.primaryType} JSON-LD required syntax repair`,
        detail: `${ent.repairedSyntax.join('; ')}. Strict parsers may ignore this block.`,
        line: ent.line,
      });
    }
    if (ent.richResultStatus === 'invalid') {
      issues.push({
        id: `schema-inv-${ent.id}`,
        severity: 'error',
        area: 'structured-data',
        title: `${ent.primaryType} missing required rich result field(s)`,
        detail: ent.richResultNote,
        line: ent.line,
        path: `${ent.primaryType}.${ent.missingRequired[0] || ''}`,
        fix: `Add ${ent.missingRequired.join(', ')} to the ${ent.primaryType} entity.`,
      });
    } else if (ent.richResultStatus === 'retired') {
      issues.push({
        id: `schema-ret-${ent.id}`,
        severity: 'info',
        area: 'structured-data',
        title: `${ent.primaryType} rich result retired or restricted`,
        detail: ent.richResultNote,
        line: ent.line,
      });
    } else if (ent.richResultStatus === 'warnings') {
      issues.push({
        id: `schema-warn-${ent.id}`,
        severity: 'warning',
        area: 'structured-data',
        title: `${ent.primaryType} missing recommended property`,
        detail: ent.richResultNote,
        line: ent.line,
      });
    }
  }

  // Extract scripts & tag IDs
  const tagMap = new Map<string, DetectedTagId>();
  const pushes: DataLayerPushItem[] = [];
  const consentDefaults: Record<string, string> = {};
  let firstConsentLine: number | null = null;
  let firstTagLoadLine: number | null = null;
  let firstConsentOffset: number | null = null;
  let firstTagLoadOffset: number | null = null;

  const addTag = (
    rawId: string,
    source: DetectedTagId['source'],
    line: number,
    offset: number,
    extra?: { firstPartyHost?: string; customDataLayerName?: string }
  ) => {
    const id = rawId.toUpperCase();
    if (PLACEHOLDER_ID_RE.test(id)) return;
    if (firstTagLoadLine === null || line < firstTagLoadLine) firstTagLoadLine = line;
    if (firstTagLoadOffset === null || offset < firstTagLoadOffset) firstTagLoadOffset = offset;
    if (!tagMap.has(id)) {
      const info = classifyTagKind(id);
      tagMap.set(id, { id, ...info, source, line, ...extra });
    }
  };

  // Scan <script ...> tags
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const tagIdRe = /\b(GTM-[A-Z0-9]{4,10}|G-[A-Z0-9]{6,12}|GT-[A-Z0-9]{6,12}|UA-\d{4,10}-\d{1,4}|AW-\d{6,12}|DC-\d{6,12})\b/gi;

  for (const m of html.matchAll(scriptRe)) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    const line = lineOfOffset(html, m.index ?? 0);
    const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const scriptType = (typeMatch?.[1] || '').toLowerCase();
    if (scriptType === 'application/ld+json') continue;

    const timing: DataLayerPushItem['timing'] =
      scriptType === 'text/plain'
        ? 'consent-gated'
        : /\b(defer|async)\b/i.test(attrs)
          ? 'deferred'
          : 'load';

    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (srcMatch) {
      const src = srcMatch[1];
      let firstPartyHost: string | undefined;
      let customDataLayerName: string | undefined;
      try {
        const parsedSrc = new URL(src, url || 'https://example.com');
        if (parsedSrc.pathname.includes('gtm.js') && !/googletagmanager\.com$/i.test(parsedSrc.hostname)) {
          firstPartyHost = parsedSrc.hostname;
        }
        const dlParam = parsedSrc.searchParams.get('l');
        if (dlParam && dlParam !== 'dataLayer') customDataLayerName = dlParam;
      } catch {
        // Ignore malformed script src
      }
      for (const tm of src.matchAll(tagIdRe)) {
        addTag(tm[1], 'script-src', line, (m.index ?? 0) + (tm.index ?? 0), { firstPartyHost, customDataLayerName });
      }
    }

    if (body.trim()) {
      for (const tm of body.matchAll(tagIdRe)) {
        addTag(tm[1], 'inline-script', line, (m.index ?? 0) + (tm.index ?? 0));
      }

      // Parse dataLayer.push(...)
      const pushRe = /\b([a-zA-Z_$][\w$]*dataLayer[\w$]*|dataLayer)\.push\s*\(/gi;
      for (const pm of body.matchAll(pushRe)) {
        const varName = pm[1];
        const openIdx = (pm.index ?? 0) + pm[0].length - 1;
        const inner = extractBalancedParens(body, openIdx);
        if (inner == null) continue;
        const payload = parseJsObjectLiteralSafe(inner);
        const rec = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
        const eventName = typeof rec?.event === 'string' ? rec.event : null;
        const pushLine = line + lineOfOffset(body, pm.index ?? 0) - 1;
        const piiFlags = detectPiiInPayload(payload);
        const ecommerceType =
          eventName && GA4_ECOMMERCE_EVENTS.has(eventName)
            ? eventName
            : rec?.ecommerce
              ? 'ecommerce'
              : undefined;

        pushes.push({
          index: pushes.length + 1,
          callType: 'dataLayer.push',
          variableName: varName,
          eventName,
          timing,
          line: pushLine,
          payload,
          rawSnippet: `${varName}.push(${inner.slice(0, 180)})`,
          piiFlags,
          ecommerceType,
        });
      }

      // Parse gtag(...)
      const gtagRe = /\bgtag\s*\(/gi;
      for (const gm of body.matchAll(gtagRe)) {
        const openIdx = (gm.index ?? 0) + gm[0].length - 1;
        const inner = extractBalancedParens(body, openIdx);
        if (inner == null) continue;
        const gtagLine = line + lineOfOffset(body, gm.index ?? 0) - 1;
        const cmdMatch = inner.match(/^\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"](?:\s*,\s*([\s\S]+))?$/);
        if (!cmdMatch) continue;
        const cmd = cmdMatch[1];
        const arg2 = cmdMatch[2];
        const arg3Raw = cmdMatch[3]?.trim();
        const payload = arg3Raw ? parseJsObjectLiteralSafe(arg3Raw) : {};

        if (cmd === 'consent' && arg2 === 'default') {
          const gtagOffset = (m.index ?? 0) + (gm.index ?? 0);
          if (firstConsentLine === null || gtagLine < firstConsentLine) firstConsentLine = gtagLine;
          if (firstConsentOffset === null || gtagOffset < firstConsentOffset) firstConsentOffset = gtagOffset;
          if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
            for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
              if (typeof v === 'string') consentDefaults[k] = v;
            }
          }
        }

        const piiFlags = detectPiiInPayload(payload);
        pushes.push({
          index: pushes.length + 1,
          callType: 'gtag',
          variableName: 'gtag',
          eventName: cmd === 'event' ? arg2 : `${cmd}:${arg2}`,
          timing,
          line: gtagLine,
          payload,
          rawSnippet: `gtag(${inner.slice(0, 180)})`,
          piiFlags,
          ecommerceType: cmd === 'event' && GA4_ECOMMERCE_EVENTS.has(arg2) ? arg2 : undefined,
        });
      }
    }
  }

  // Scan <noscript> iframes for GTM IDs
  const noscriptRe = /<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi;
  for (const nm of html.matchAll(noscriptRe)) {
    const line = lineOfOffset(html, nm.index ?? 0);
    for (const tm of (nm[1] || '').matchAll(tagIdRe)) {
      addTag(tm[1], 'noscript-iframe', line, (nm.index ?? 0) + (tm.index ?? 0));
    }
  }

  const tagIds = Array.from(tagMap.values());
  const cmpsDetected = CMP_SIGNATURES.filter((c) => c.re.test(html)).map((c) => c.name);
  const vendors = VENDOR_SIGNATURES.filter((v) => v.re.test(html)).map((v) => v.name);

  // Consent Mode v2 audit
  const consentDetected = firstConsentLine !== null;
  const missingV2Signals = CONSENT_V2_SIGNALS.filter((sig) => !(sig in consentDefaults));
  const orderedBeforeTags =
    !consentDetected || firstTagLoadOffset === null || firstConsentOffset! < firstTagLoadOffset;

  if (tagIds.some((t) => t.kind === 'GTM' || t.kind === 'GA4' || t.kind === 'AW')) {
    if (!consentDetected) {
      issues.push({
        id: 'consent-missing',
        severity: 'warning',
        area: 'consent-privacy',
        title: 'Google Consent Mode v2 default not detected in HTML source',
        detail: 'Google tags are present without an inline gtag("consent", "default", ...) declaration.',
        fix: 'Declare gtag("consent", "default", { ad_storage, analytics_storage, ad_user_data, ad_personalization }) before loading GTM/gtag.js.',
      });
    } else {
      if (missingV2Signals.length > 0) {
        issues.push({
          id: 'consent-v2-incomplete',
          severity: 'error',
          area: 'consent-privacy',
          title: 'Incomplete Google Consent Mode v2 defaults',
          detail: `Missing required v2 signal(s): ${missingV2Signals.join(', ')}.`,
          line: firstConsentLine ?? undefined,
          fix: 'Include all four Consent Mode v2 parameters (ad_storage, analytics_storage, ad_user_data, ad_personalization).',
        });
      }
      if (!orderedBeforeTags) {
        issues.push({
          id: 'consent-order',
          severity: 'error',
          area: 'consent-privacy',
          title: 'Consent Mode default runs after Google tag loader',
          detail: `Consent default at line ${firstConsentLine} appears after tag loader at line ${firstTagLoadLine}.`,
          line: firstConsentLine ?? undefined,
          fix: 'Move gtag("consent", "default", ...) above the GTM / gtag.js script tag in <head>.',
        });
      }
    }
  }

  // Retired UA tags
  for (const tag of tagIds.filter((t) => t.retired)) {
    issues.push({
      id: `tag-ua-${tag.id}`,
      severity: 'warning',
      area: 'tag-hygiene',
      title: `Retired Universal Analytics tag detected (${tag.id})`,
      detail: 'Universal Analytics stopped processing hits in July 2023 and adds dead script overhead.',
      line: tag.line,
      fix: 'Remove legacy UA properties and consolidate measurement onto GA4 (G-*).',
    });
  }

  // Validate dataLayer pushes (PII, GA4 naming, ecommerce)
  for (const push of pushes) {
    if (push.piiFlags.length > 0) {
      issues.push({
        id: `pii-push-${push.index}`,
        severity: 'error',
        area: 'consent-privacy',
        title: `Potential PII in ${push.callType} payload`,
        detail: `${push.piiFlags.join('; ')} in ${push.eventName || 'push #' + push.index}.`,
        line: push.line,
        fix: 'Never send unhashed emails, phone numbers or personal addresses to Google Analytics / dataLayer.',
      });
    }

    if (push.eventName && !push.eventName.includes(':')) {
      if (push.eventName.length > 40) {
        issues.push({
          id: `ga4-len-${push.index}`,
          severity: 'warning',
          area: 'tracking-ga4',
          title: `GA4 event name exceeds 40 characters (${push.eventName.slice(0, 24)}…)`,
          detail: `Event name length is ${push.eventName.length}; GA4 truncates or drops names over 40 characters.`,
          line: push.line,
        });
      }
      if (GA4_RESERVED_EVENTS.has(push.eventName)) {
        issues.push({
          id: `ga4-res-${push.index}`,
          severity: 'warning',
          area: 'tracking-ga4',
          title: `Reserved GA4 event name pushed manually (${push.eventName})`,
          detail: 'Manually pushing automatically collected/reserved GA4 event names can distort session metrics.',
          line: push.line,
        });
      }
    }

    const rec =
      push.payload && typeof push.payload === 'object' && !Array.isArray(push.payload)
        ? (push.payload as Record<string, unknown>)
        : null;
    const ecom = (rec?.ecommerce && typeof rec.ecommerce === 'object'
      ? (rec.ecommerce as Record<string, unknown>)
      : rec) as Record<string, unknown> | null;

    if (push.ecommerceType === 'purchase' && ecom) {
      const missing: string[] = [];
      if (!ecom.transaction_id) missing.push('transaction_id');
      if (ecom.value == null) missing.push('value');
      if (!ecom.currency) missing.push('currency');
      if (!Array.isArray(ecom.items) || ecom.items.length === 0) missing.push('items[]');
      if (missing.length) {
        issues.push({
          id: `ga4-ecom-${push.index}`,
          severity: 'error',
          area: 'tracking-ga4',
          title: 'GA4 purchase event missing required ecommerce fields',
          detail: `Missing: ${missing.join(', ')}.`,
          line: push.line,
          fix: 'Populate transaction_id, value, currency and items[] on every GA4 purchase push.',
        });
      }
    }

    if (rec?.ecommerce && typeof rec.ecommerce === 'object') {
      const ecomObj = rec.ecommerce as Record<string, unknown>;
      if (ecomObj.purchase && typeof ecomObj.purchase === 'object' && 'actionField' in (ecomObj.purchase as Record<string, unknown>)) {
        issues.push({
          id: `ua-ecom-${push.index}`,
          severity: 'warning',
          area: 'tracking-ga4',
          title: 'Legacy Universal Analytics ecommerce schema detected',
          detail: 'Found ecommerce.purchase.actionField structure instead of GA4 items[] array.',
          line: push.line,
          fix: 'Migrate to the GA4 ecommerce schema (currency, value, transaction_id, items[]).',
        });
      }
    }
  }

  // Build suggested JSON-LD when no entities exist or a key entity is invalid
  let suggestedJsonLd: Record<string, unknown> | null = null;
  if (entities.length === 0) {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = (titleMatch?.[1] || '').replace(/\s+/g, ' ').trim() || 'REPLACE_PAGE_TITLE';
    suggestedJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      url: url || 'REPLACE_CANONICAL_URL',
      description: 'REPLACE_META_DESCRIPTION',
    };
  }

  // Compute 0-100 health score
  const errCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;
  const score = Math.max(0, Math.min(100, 100 - errCount * 16 - warnCount * 6));

  return {
    url,
    auditedAt: new Date().toISOString(),
    score,
    entities,
    tagIds,
    pushes,
    consent: {
      detected: consentDetected,
      v2Complete: consentDetected && missingV2Signals.length === 0,
      orderedBeforeTags,
      defaults: consentDefaults,
      missingV2Signals,
      cmpsDetected,
    },
    vendors,
    issues,
    suggestedJsonLd,
  };
}

/** Builds a clean Markdown audit report for DataLayer & Structured Data. */
export function buildDataLayerMarkdown(res: DataLayerAuditResult): string {
  const lines: string[] = [
    `# DataLayer & Structured Data Audit`,
    '',
    `- **URL**: ${res.url || 'Pasted HTML'}`,
    `- **Health Score**: ${res.score}/100`,
    `- **Schema.org Entities**: ${res.entities.length}`,
    `- **Detected Tag IDs**: ${res.tagIds.map((t) => `${t.id} (${t.kind})`).join(', ') || 'None'}`,
    `- **dataLayer / gtag Pushes**: ${res.pushes.length}`,
    `- **Consent Mode v2**: ${res.consent.v2Complete ? 'Complete' : res.consent.detected ? 'Incomplete' : 'Not detected'}`,
    '',
    `## Prioritised Issues (${res.issues.length})`,
    '',
  ];
  if (!res.issues.length) {
    lines.push('No issues detected.');
  } else {
    for (const iss of res.issues) {
      lines.push(
        `- **[${iss.severity.toUpperCase()}] (${iss.area}) ${iss.title}**${iss.line ? ` (line ${iss.line})` : ''}: ${iss.detail}${iss.fix ? ` *Fix:* ${iss.fix}` : ''}`
      );
    }
  }
  return lines.join('\n');
}
