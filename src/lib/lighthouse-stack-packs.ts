/**
 * Resolves which platform "stack packs" (WordPress, Next.js, React, Drupal, …)
 * apply to a Lighthouse report, and their audit-specific advice. The advice
 * text itself lives in lighthouse-stack-packs-data.ts (Apache-2.0, Google).
 */
export interface LighthouseStackPackDef {
  id: string;
  title: string;
  iconDataURL: string;
  descriptions: Record<string, string>;
}

/**
 * Lookup of bundled stack packs by id. Empty until loadStackPackCatalog() has
 * run; until then, only packs that arrive inside the Lighthouse result itself
 * (lhr.stackPacks) are used.
 */
const STACK_PACK_BY_ID: Record<string, LighthouseStackPackDef> = {};
let catalogLoad: Promise<void> | null = null;
let catalogReady = false;

export function isStackPackCatalogLoaded(): boolean {
  return catalogReady;
}

/** Loads the bundled stack-pack advice once. Safe to call repeatedly. */
export function loadStackPackCatalog(): Promise<void> {
  catalogLoad ??= import('./lighthouse-stack-packs-data').then(({ LIGHTHOUSE_STACK_PACKS }) => {
    for (const pack of LIGHTHOUSE_STACK_PACKS) STACK_PACK_BY_ID[pack.id] = pack;
    catalogReady = true;
  }).catch((err) => {
    catalogLoad = null; // allow a retry on the next render
    throw err;
  });
  return catalogLoad;
}

export interface ResolvedStackPack extends LighthouseStackPackDef {
  source: 'lhr' | 'heuristic' | 'manual';
}

export function isSafeStackIconUri(uri?: string): boolean {
  if (!uri) return false;
  return /^data:image\/(svg\+xml|png|jpeg|webp)[;,]/i.test(uri.trim());
}

const HEURISTIC_RULES: Array<{ id: string; pattern: RegExp }> = [
  { id: 'wp-rocket', pattern: /wp-rocket|\/cache\/wp-rocket\//i },
  { id: 'wordpress', pattern: /\/wp-content\/|\/wp-includes\/|wp-json|wp-block-library|wp-emoji-release|woocommerce/i },
  { id: 'next.js', pattern: /\/_next\/static\/|\/_next\/image|__NEXT_DATA__|next\.js/i },
  { id: 'nuxt', pattern: /\/_nuxt\/|__NUXT__|nuxt\.js/i },
  { id: 'gatsby', pattern: /\/page-data\/|gatsby-chunk|gatsby-/i },
  { id: 'wix', pattern: /wixstatic\.com|parastorage\.com/i },
  { id: 'drupal', pattern: /\/sites\/default\/files\/|drupalSettings|drupal\.js/i },
  { id: 'joomla', pattern: /\/media\/jui\/|\/components\/com_/i },
  { id: 'magento', pattern: /mage\/cookies|\/static\/version\d+\/|magento/i },
  { id: 'nitropack', pattern: /nitropack|nitrocdn/i },
  { id: 'ezoic', pattern: /ezojs\.com|ezoic|ezstandalone/i },
  { id: 'octobercms', pattern: /\/modules\/system\/assets\/|october/i },
  { id: 'amp', pattern: /cdn\.ampproject\.org|<html[^>]*\bamp\b/i },
  { id: 'angular', pattern: /ng-version|zone\.min\.js|@angular\//i },
  { id: 'react', pattern: /react-dom|react\.production\.min\.js/i },
];

function collectLhrCorpus(lhr: {
  finalDisplayedUrl?: string;
  finalUrl?: string;
  requestedUrl?: string;
  entities?: Array<{ name?: string; origins?: string[] }>;
  audits?: Record<string, { displayValue?: string; details?: { items?: unknown[] } }>;
}): string {
  const parts: string[] = [];
  if (lhr.finalDisplayedUrl) parts.push(lhr.finalDisplayedUrl);
  if (lhr.finalUrl) parts.push(lhr.finalUrl);
  if (lhr.requestedUrl) parts.push(lhr.requestedUrl);
  for (const ent of lhr.entities || []) {
    if (ent.name) parts.push(ent.name);
    if (ent.origins) parts.push(...ent.origins);
  }
  const audits = lhr.audits || {};
  for (const audit of Object.values(audits)) {
    if (audit.details?.items?.length) {
      parts.push(JSON.stringify(audit.details.items).slice(0, 40000));
    }
  }
  return parts.join('\n');
}

/**
 * Resolves active Stack Packs for a Lighthouse report from:
 * 1) Explicit manual selector override (if user wants to preview any stack),
 * 2) Native `lhr.stackPacks` populated by Chrome/PageSpeed Insights,
 * 3) Deterministic URL/asset heuristics scanned across LHR audit items & entities.
 */
export function resolveLighthouseStackPacks(
  lhr: {
    finalDisplayedUrl?: string;
    finalUrl?: string;
    requestedUrl?: string;
    stackPacks?: Array<{
      id: string;
      title: string;
      iconDataURL?: string;
      descriptions?: Record<string, string>;
    }>;
    entities?: Array<{ name?: string; origins?: string[] }>;
    audits?: Record<string, { displayValue?: string; details?: { items?: unknown[] } }>;
  },
  overridePackId = 'auto',
): ResolvedStackPack[] {
  if (overridePackId && overridePackId !== 'auto') {
    const chosen = STACK_PACK_BY_ID[overridePackId];
    return chosen ? [{ ...chosen, source: 'manual' }] : [];
  }

  const byId = new Map<string, ResolvedStackPack>();

  for (const nativePack of lhr.stackPacks || []) {
    const known = STACK_PACK_BY_ID[nativePack.id];
    const iconDataURL = isSafeStackIconUri(nativePack.iconDataURL)
      ? nativePack.iconDataURL!
      : known?.iconDataURL || '';
    const descriptions = {
      ...(known?.descriptions || {}),
      ...(nativePack.descriptions || {}),
    };
    byId.set(nativePack.id, {
      id: nativePack.id,
      title: nativePack.title || known?.title || nativePack.id,
      iconDataURL,
      descriptions,
      source: 'lhr',
    });
  }

  const corpus = collectLhrCorpus(lhr);
  for (const rule of HEURISTIC_RULES) {
    if (byId.has(rule.id)) continue;
    if (rule.pattern.test(corpus)) {
      const def = STACK_PACK_BY_ID[rule.id];
      if (def) {
        byId.set(def.id, { ...def, source: 'heuristic' });
      }
    }
  }

  return Array.from(byId.values());
}

export function getAuditStackAdvice(
  auditId: string,
  packs: ResolvedStackPack[],
): Array<{ pack: ResolvedStackPack; advice: string }> {
  const out: Array<{ pack: ResolvedStackPack; advice: string }> = [];
  for (const pack of packs) {
    const advice = pack.descriptions?.[auditId];
    if (advice) out.push({ pack, advice });
  }
  return out;
}

export interface StackPackGuidanceEntry {
  auditId: string;
  auditTitle: string;
  displayValue?: string;
  score: number | null;
  status: 'actionable' | 'passed' | 'reference';
  pack: ResolvedStackPack;
  advice: string;
}

export interface StackPackGuidanceSummary {
  actionable: StackPackGuidanceEntry[];
  passed: StackPackGuidanceEntry[];
  reference: StackPackGuidanceEntry[];
}

function humanizeAuditId(auditId: string): string {
  return auditId
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * Collects every Stack Pack tip across the active packs, grouped into:
 * - `actionable`: present in LHR with failing/warning/informative score (< 0.9 or null)
 * - `passed`: present in LHR with passing score (>= 0.9)
 * - `reference`: pack rules not triggered/present in this LHR scan
 */
export function summarizeStackPackGuidance(
  lhr: {
    audits?: Record<
      string,
      { id: string; title?: string; score?: number | null; displayValue?: string }
    >;
  },
  packs: ResolvedStackPack[],
): StackPackGuidanceSummary {
  const actionable: StackPackGuidanceEntry[] = [];
  const passed: StackPackGuidanceEntry[] = [];
  const reference: StackPackGuidanceEntry[] = [];
  const audits = lhr.audits || {};

  for (const pack of packs) {
    for (const [auditId, advice] of Object.entries(pack.descriptions || {})) {
      if (!advice) continue;
      const audit = audits[auditId];
      if (!audit) {
        reference.push({
          auditId,
          auditTitle: humanizeAuditId(auditId),
          score: null,
          status: 'reference',
          pack,
          advice,
        });
        continue;
      }

      const score = audit.score ?? null;
      const entry: StackPackGuidanceEntry = {
        auditId,
        auditTitle: audit.title || humanizeAuditId(auditId),
        displayValue: audit.displayValue,
        score,
        status: score !== null && score >= 0.9 ? 'passed' : 'actionable',
        pack,
        advice,
      };
      if (entry.status === 'actionable') {
        actionable.push(entry);
      } else {
        passed.push(entry);
      }
    }
  }

  actionable.sort((a, b) => (a.score ?? 0.5) - (b.score ?? 0.5));
  return { actionable, passed, reference };
}
