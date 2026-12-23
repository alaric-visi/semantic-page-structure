import { describe, expect, it } from 'vitest';
import {
  auditDataLayerHtml,
  buildDataLayerMarkdown,
  parseJsonLdForgiving,
} from '../datalayer-service';
import {
  DATALAYER_TEST_PRESETS,
  getTestDataLayerAudit,
} from '../test-datalayer-data';
import { analyzeHtml } from '../analyzer';

describe('datalayer auditing engine', () => {
  it('repairs forgiving JSON-LD syntax errors (trailing commas & comments)', () => {
    const raw = `/* banner */ { "@context": "https://schema.org", "@type": "Product", "name": "Bike", }`;
    const res = parseJsonLdForgiving(raw);
    expect(res.error).toBeUndefined();
    expect(res.repairs.length).toBeGreaterThanOrEqual(2);
    expect((res.parsed as { name?: string }).name).toBe('Bike');
  });

  it('audits e-commerce test fixture for PII, missing Consent Mode v2, retired UA and retired FAQPage', () => {
    const audit = getTestDataLayerAudit('ecommerce');
    expect(audit.isMock).toBe(true);
    expect(audit.entities.some((e) => e.primaryType === 'Product')).toBe(true);
    expect(audit.entities.some((e) => e.primaryType === 'FAQPage' && e.richResultStatus === 'retired')).toBe(true);
    expect(audit.tagIds.some((t) => t.id === 'GTM-ACME99' && t.kind === 'GTM')).toBe(true);
    expect(audit.tagIds.some((t) => t.id === 'UA-12345678-1' && t.retired)).toBe(true);
    expect(audit.pushes.some((p) => p.piiFlags.length > 0)).toBe(true);
    expect(audit.consent.v2Complete).toBe(false);
    expect(audit.consent.cmpsDetected).toContain('OneTrust');
    expect(audit.vendors).toContain('Meta Pixel');
    expect(audit.issues.some((i) => i.id.startsWith('pii-push-'))).toBe(true);
    expect(audit.issues.some((i) => i.id.startsWith('ga4-ecom-'))).toBe(true);
  });

  it('recognises first-party GTM host, custom dataLayer name and complete Consent Mode v2', () => {
    const saas = getTestDataLayerAudit('saas-v2');
    expect(saas.consent.detected).toBe(true);
    expect(saas.consent.v2Complete).toBe(true);
    expect(saas.consent.orderedBeforeTags).toBe(true);
    const gtm = saas.tagIds.find((t) => t.id === 'GTM-MFLOW42');
    expect(gtm?.firstPartyHost).toBe('metrics.metricflow.io');
    expect(gtm?.customDataLayerName).toBe('mfDataLayer');
    expect(saas.score).toBe(100);
  });

  it('runs automatically inside analyzeHtml() and produces Markdown reports', () => {
    const html = `<!doctype html><html><head><title>SEO Test</title></head><body><h1>SEO Test</h1><p>Content here.</p></body></html>`;
    const result = analyzeHtml(html, 'https://example.com/seo');
    expect(result.datalayer).toBeDefined();
    expect(result.datalayer?.suggestedJsonLd?.['@type']).toBe('WebPage');
    const md = buildDataLayerMarkdown(result.datalayer!);
    expect(md).toContain('# DataLayer & Structured Data Audit');
    expect(DATALAYER_TEST_PRESETS.length).toBe(3);
  });

  it('detects consent default declared after tag loader', () => {
    const html = `<html><head><script src="https://www.googletagmanager.com/gtm.js?id=GTM-TEST12"></script><script>gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});</script></head></html>`;
    const res = auditDataLayerHtml(html, 'https://example.com');
    expect(res.consent.orderedBeforeTags).toBe(false);
    expect(res.issues.some((i) => i.id === 'consent-order')).toBe(true);
  });
});
