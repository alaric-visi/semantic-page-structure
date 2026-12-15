/** Built-in page used by the "Instant Sample HTML" button (no network request). */
export const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>Technical SEO Audit Guide: Crawlability, Indexing &amp; Core Web Vitals | SearchLab</title>
  <meta name="description" content="Complete technical SEO audit guide covering crawlability, XML sitemaps, canonical tags, structured data, site architecture and Core Web Vitals performance.">
  <link rel="canonical" href="https://example.com/technical-seo-audit-guide">
</head>
<body>
  <main>
    <h1>Technical SEO Audit Guide</h1>
    <p>A comprehensive <strong>technical SEO audit</strong> ensures search engines can crawl, render and index your site architecture without friction. Modern technical SEO combines crawl budget management, clean internal linking, canonical tags and fast Core Web Vitals.</p>

    <h2>Crawlability and Robots Directives</h2>
    <p>Search engine crawlers start with your robots.txt file and XML sitemaps. During a technical SEO audit, inspect server log files to see how Googlebot allocates crawl budget across indexable pages versus duplicate URL parameters.</p>
    <p>Use robots meta tags and X-Robots-Tag headers carefully so important category pages and product templates remain open to crawlability and indexing.</p>

    <h3>XML Sitemaps and Discovery</h3>
    <p>Dynamic XML sitemaps should list only canonical, 200-status URLs. Submitting clean XML sitemaps in Google Search Console accelerates discovery of new content and highlights indexing gaps across large site architectures.</p>

    <h2>Indexing, Canonical Tags and Duplicate Content</h2>
    <p>Duplicate content dilutes ranking signals across multiple URLs. Self-referencing <strong>canonical tags</strong> consolidate link equity and tell search engines which version of a page should rank in organic search results.</p>
    <p>Audit faceted navigation, pagination and trailing-slash redirects so canonical tags, internal links and XML sitemaps all point to the same primary URL.</p>

    <h2>Site Architecture and Internal Linking</h2>
    <p>A shallow, logical site architecture keeps high-priority pages within three clicks of the homepage. Topic clusters connected by descriptive anchor text pass topical authority from pillar guides to supporting articles.</p>
    <img src="/architecture-diagram.png" alt="Technical SEO site architecture and internal linking diagram">

    <h2>Core Web Vitals and Page Experience</h2>
    <p>Core Web Vitals measure real-user loading performance, interactivity and visual stability. Optimise Largest Contentful Paint (LCP), Interaction to Next Paint (INP) and Cumulative Layout Shift (CLS) by compressing hero images, deferring non-critical JavaScript and reserving layout space.</p>

    <h2>Structured Data and Schema Markup</h2>
    <p>Implementing JSON-LD structured data helps search engines understand entities, breadcrumbs, FAQs and software applications. Validate schema markup during every technical SEO audit to qualify for rich results.</p>
  </main>
</body>
</html>`;

export const SAMPLE_URL = 'https://example.com/technical-seo-audit-guide';
