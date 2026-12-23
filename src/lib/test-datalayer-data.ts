/**
 * Offline test fixtures for the DataLayer & Structured Data Audit view,
 * including a realistic e-commerce page (with PII, missing Consent Mode v2,
 * retired UA tag and retired FAQPage), a clean B2B SaaS Consent v2 page and
 * a structured NewsArticle page.
 */

import { auditDataLayerHtml, type DataLayerAuditResult } from './datalayer-service';

export interface DataLayerTestPreset {
  id: string;
  label: string;
  url: string;
  html: string;
}

const ECOMMERCE_SAMPLE_HTML = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <title>Carbon Road Bike Pro — Acme Cycles</title>
  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-ACME99"></script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-9876543210"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {
      'ad_storage': 'denied',
      'analytics_storage': 'denied'
    });
    gtag('config', 'G-9876543210');
    gtag('config', 'UA-12345678-1');
    gtag('config', 'AW-887766554');
    dataLayer.push({
      event: 'purchase',
      user_email: 'jane.buyer@example.com',
      ecommerce: {
        currency: 'GBP',
        value: 2499.00,
        items: [{ item_id: 'SKU-402', item_name: 'Carbon Road Bike Pro', price: 2499.00, quantity: 1 }]
      }
    });
    dataLayer.push({
      event: 'view_item',
      ecommerce: {
        currency: 'GBP',
        value: 2499.00,
        items: [{ item_id: 'SKU-402', item_name: 'Carbon Road Bike Pro' }]
      }
    });
  </script>
  <script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js" defer></script>
  <script src="https://connect.facebook.net/en_US/fbevents.js" async></script>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "name": "Carbon Road Bike Pro",
        "sku": "SKU-402",
        "offers": { "@type": "Offer", "price": "2499.00", "priceCurrency": "GBP" },
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          { "@type": "Question", "name": "Does it ship assembled?", "acceptedAnswer": { "@type": "Answer", "text": "95% pre-assembled." } }
        ]
      }
    ]
  }
  </script>
</head>
<body>
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-ACME99"></iframe></noscript>
  <h1>Carbon Road Bike Pro</h1>
</body>
</html>`;

const SAAS_CONSENT_V2_HTML = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <title>Enterprise Analytics Platform — MetricFlow</title>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {
      'ad_storage': 'denied',
      'analytics_storage': 'denied',
      'ad_user_data': 'denied',
      'ad_personalization': 'denied'
    });
    dataLayer.push({
      event: 'page_metadata',
      page_category: 'product',
      plan_tier: 'enterprise'
    });
  </script>
  <script async src="https://metrics.metricflow.io/gtm.js?id=GTM-MFLOW42&l=mfDataLayer"></script>
  <script src="https://consent.cookiebot.com/uc.js" async></script>
  <script src="https://snap.licdn.com/li.lms-analytics/insight.min.js" defer></script>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "MetricFlow Enterprise",
    "applicationCategory": "BusinessApplication",
    "operatingSystem": "Web",
    "offers": { "@type": "Offer", "price": "499", "priceCurrency": "USD" }
  }
  </script>
</head>
<body><h1>MetricFlow Enterprise</h1></body>
</html>`;

const CLEAN_ARTICLE_HTML = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <title>Core Web Vitals Engineering Guide — TechPulse</title>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {
      'ad_storage': 'denied',
      'analytics_storage': 'granted',
      'ad_user_data': 'denied',
      'ad_personalization': 'denied'
    });
    dataLayer.push({
      event: 'article_view',
      author_group: 'engineering',
      reading_time_min: 7
    });
  </script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-NEWS2026"></script>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "headline": "Core Web Vitals Engineering Guide",
    "image": "https://techpulse.example/cwv.png",
    "datePublished": "2026-12-01T09:00:00Z",
    "dateModified": "2026-12-20T12:00:00Z",
    "author": { "@type": "Person", "name": "Alex Morgan" }
  }
  </script>
</head>
<body><h1>Core Web Vitals Engineering Guide</h1></body>
</html>`;

export const DATALAYER_TEST_PRESETS: DataLayerTestPreset[] = [
  {
    id: 'ecommerce',
    label: 'E-Commerce (Issues & PII)',
    url: 'https://acme-cycles.example/products/carbon-road-bike-pro',
    html: ECOMMERCE_SAMPLE_HTML,
  },
  {
    id: 'saas-v2',
    label: 'B2B SaaS (First-Party GTM + Consent v2)',
    url: 'https://metricflow.example/enterprise',
    html: SAAS_CONSENT_V2_HTML,
  },
  {
    id: 'news-clean',
    label: 'NewsArticle (Clean Setup)',
    url: 'https://techpulse.example/core-web-vitals-guide',
    html: CLEAN_ARTICLE_HTML,
  },
];

export function getTestDataLayerAudit(presetId = 'ecommerce'): DataLayerAuditResult {
  const preset = DATALAYER_TEST_PRESETS.find((p) => p.id === presetId) ?? DATALAYER_TEST_PRESETS[0];
  const audited = auditDataLayerHtml(preset.html, preset.url);
  return { ...audited, isMock: true, presetId: preset.id };
}
