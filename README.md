# Semantic Page Structure Studio

An open-source, client-first technical SEO intelligence platform that reverse-engineers on-page topical authority, heading hierarchy and semantic keyword distribution.

Built for technical SEOs, content architects and search engineers, this application parses raw HTML or live URLs, strips away document boilerplate, constructs a hierarchical section tree, scores candidate phrases across multiple on-page zones, clusters related entities, detects heading-to-copy alignment gaps, benchmarks real-user Core Web Vitals via Chrome UX Report (CrUX) and correlates on-page signals with live demand metrics from both the Microsoft Bing API and seodata.dev API.

![Semantic Page Structure Studio Overview Dashboard](./docs/screenshots/01-overview-dashboard.png)

---

## Table of Contents

- [Why Semantic Page Structure?](#why-semantic-page-structure)
- [Interface and Usability Tour](#interface-and-usability-tour)
  - [1. Focused Page Analysis and Offline Test Data](#1-focused-page-analysis-and-offline-test-data)
  - [2. Executive Overview Dashboard](#2-executive-overview-dashboard)
  - [3. Interactive 3D Knowledge Graph (Topic Clusters)](#3-interactive-3d-knowledge-graph-topic-clusters)
  - [4. Heading Hierarchy Mapping](#4-heading-hierarchy-mapping)
  - [5. Keywords, Microsoft Bing and seodata.dev Volume Table](#5-keywords-microsoft-bing-and-seodatadev-volume-table)
  - [6. Chrome UX Report (CrUX) Field Performance](#6-chrome-ux-report-crux-field-performance)
  - [7. Text Outline, Raw JSON and JSON Grid View](#7-text-outline-raw-json-and-json-grid-view)
  - [8. Written Audit Report and Brief Exports](#8-written-audit-report-and-brief-exports)
  - [9. Client-Side API Key Integrations](#9-client-side-api-key-integrations)
- [System Architecture](#system-architecture)
  - [1. DOM Sanitisation and Boilerplate Stripping](#1-dom-sanitisation-and-boilerplate-stripping)
  - [2. Heading Hierarchy and Section Tree Reconstruction](#2-heading-hierarchy-and-section-tree-reconstruction)
  - [3. Multi-Zone Relevance Scoring Algorithm](#3-multi-zone-relevance-scoring-algorithm)
  - [4. Topical Entity Clustering](#4-topical-entity-clustering)
  - [5. Heading-to-Copy Support Alignment](#5-heading-to-copy-support-alignment)
  - [6. Sentence-Level Co-occurrence Matrix](#6-sentence-level-co-occurrence-matrix)
  - [7. Real-Time Bing, seodata.dev and CrUX Field Intelligence](#7-real-time-bing-seodatadev-and-crux-field-intelligence)
  - [8. Client-Side JSON Grid Engine](#8-client-side-json-grid-engine)
- [API Reference and Code Examples](#api-reference-and-code-examples)
  - [Analyse Endpoint (`/api/page-structure/analyze`)](#analyse-endpoint-apipage-structureanalyze)
  - [Search Volume Endpoint (`/api/keywords/volume`)](#search-volume-endpoint-apikeywordsvolume)
  - [Chrome UX Report Endpoint (`/api/crux`)](#chrome-ux-report-endpoint-apicrux)
  - [Programmatic TypeScript Integration](#programmatic-typescript-integration)
- [Security and SSRF Defence](#security-and-ssrf-defence)
- [Getting Started and Offline Development](#getting-started-and-offline-development)
  - [Prerequisites](#prerequisites)
  - [Local Installation](#local-installation)
  - [Developing Offline with Test Data](#developing-offline-with-test-data)
  - [Running the Test Suite](#running-the-test-suite)
- [Production Deployment](#production-deployment)
  - [Deploying to Netlify](#deploying-to-netlify)
  - [Deploying to a VPS or Node Server](#deploying-to-a-vps-or-node-server)
- [Technical SEO Use Cases](#technical-seo-use-cases)
- [Licence](#licence)

---

## Why Semantic Page Structure?

Modern search engines do not evaluate documents as flat bags of words. With developments such as passage ranking, neural matching and information gain scoring, search engines evaluate:

1. **Topical Focus**: What core entity or concept does the document satisfy?
2. **Structural Depth**: How logically is the content segmented under H1, H2, H3 and H4 tags?
3. **Heading Support**: Does the body copy beneath a heading actually answer the promise made in that heading or does it leave an unfulfilled topical vacuum?
4. **Co-occurrence Context**: Do related entities, lexical variants and supporting concepts appear within the same sentence structures?
5. **Real-World Demand**: How do on-page topical priorities align with actual search volume and user search impressions?

Traditional SEO tools typically check keyword density across the whole page or extract raw heading tags without analysing whether the copy beneath those headings supports the stated topic. **Semantic Page Structure Studio** bridges this gap by transforming raw DOM nodes into an inspectable, mathematically scored semantic graph.

---

## Interface and Usability Tour

The application uses an uncluttered persistent sidebar workspace structured with the **MANAGE** controls (`New Analysis`, `Load Test Data`, `Integrations` and `Methodology`) pinned at the top above the **WORKSPACE** analytical views. All views stay synchronised against the active document so you can move seamlessly from executive diagnostics down to individual keyword rows, Core Web Vitals field data and DOM headings.

### 1. Focused Page Analysis and Offline Test Data

Start an audit by entering any live public URL, toggling **Paste HTML instead** for JavaScript-rendered single-page apps or paywalled staging sites or clicking **Load Test Data (Offline)** to populate every view immediately from [`src/lib/test-data.ts`](./src/lib/test-data.ts) without network calls or serverless hosting.

![New Analysis Screen](./docs/screenshots/06-new-analysis-input.png)

### 2. Executive Overview Dashboard

Once a document is analysed, **Overview** surfaces high-signal metrics in a two-tier bento dashboard:
- **Structural Health Gauge**: Displays the document's average heading-to-copy alignment grade alongside total scored keywords, cluster count and body word count.
- **Analysed Page Snapshot**: Compares core topic focus percentage (`Primary` and `Secondary` density) against live Microsoft Bing impressions, seodata.dev monthly volume and Chrome UX Report Core Web Vitals pass/fail status.
- **Top Topic Clusters Ring**: Visualises semantic entity share across the main detected clusters.
- **Next Best Actions**: Estimates projected score improvement (`+pts`) and prioritises missing metadata placements, weak headings and structural issues.

![Overview Bento Dashboard](./docs/screenshots/01-overview-dashboard.png)

### 3. Interactive 3D Knowledge Graph (Topic Clusters)

Switch to **Knowledge Graph** to inspect semantic relationships inside a high-contrast 3D canvas projection:
- **Navigate Effortlessly**: Left-click drag moves the canvas, right-click or Shift-drag orbits in 3D space and mouse-wheel zoom anchors smoothly to the cursor.
- **Intelligent Focus**: Double-clicking or selecting any node smoothly animates it to the foreground and updates the right-hand inspector with placement flags, section spread and co-occurring terms.
- **Co-occurrence Overlay and Exports**: Toggle sentence-level co-occurrence links, filter keyword depth from `15` to `120`, jump straight into full-screen mode or download the graph as SVG.

![3D Knowledge Graph Topic Clusters](./docs/screenshots/02-knowledge-graph-clusters.png)

### 4. Heading Hierarchy Mapping

Toggle between **Topic clusters** and **Heading hierarchy** (in either **Network** or collapsible **Tree** layout) to verify how H1, H2 and H3 tags target key entities and whether the paragraphs underneath reinforce them. Nodes coloured in cyan denote headings whilst connected phrases illustrate supporting body copy.

![Heading Hierarchy 3D Network](./docs/screenshots/03-heading-hierarchy-graph.png)

### 5. Keywords, Microsoft Bing and seodata.dev Volume Table

The **Keywords & Volume** view delivers a sortable telemetry table showing relevance scores, tier badges, topic clusters, word counts, copy density, section distribution and exact on-page placement ticks (`Title`, `H1`, `URL`, `Meta`, `H2`, `H3`, `Bold`) alongside dual search demand columns:
- **Bing Search Vol.**: Organic search query impressions fetched from Microsoft Bing and cited as `Source: Microsoft Bing API`.
- **Seodata Vol.**: Monthly search volume, USD CPC and competition metrics fetched from `api.seodata.dev` and cited as `Source: seodata.dev API`.

Both batch fetching and per-keyword lookups are supported, and filtered rows export cleanly to UTF-8 CSV with provenance columns preserved.

![Keywords, Bing and seodata.dev Data Table](./docs/screenshots/04-keywords-bing-table.png)

### 6. Chrome UX Report (CrUX) Field Performance

The **UX Report (CrUX)** panel integrates Google's Chrome UX Report API (adapted from [`alaric-visi/crux-api`](https://github.com/alaric-visi/crux-api)) so each analysed URL receives a 28-day field performance audit alongside its semantic score:
- **Core Web Vitals and Diagnostics**: Evaluates p75 scores and good/needs-improvement/poor density histograms for `LCP`, `INP`, `CLS`, `FCP`, `TTFB` and `RTT`.
- **40-Week Trend Sparklines**: Queries the CrUX History API to plot multi-month p75 trajectory and delta changes against Google's "Good" threshold.
- **Image LCP Sub-Parts Waterfall**: Breaks LCP latency down into Time to First Byte, Resource Load Delay, Resource Load Duration and Element Render Delay alongside Image vs Text splits.
- **Traffic Splits and Comparisons**: Visualises form factor and navigation type fractions, compares **Phone vs Desktop** or arbitrary **Compare A / B** URLs/origins, supports automatic `404` URL-to-Origin fallback and exports clean Markdown or JSON.

![Chrome UX Report (CrUX) Field Performance](./docs/screenshots/08-ux-report-crux.png)

### 7. Text Outline, Raw JSON and JSON Grid View

Switch to **Text Outline** to inspect and export the full document hierarchy in three formats:
- **Plain Text**: ASCII indented cluster tree and heading hierarchy ready to drop into content briefs or tickets.
- **Raw JSON**: Syntax-highlighted structural payload (`page`, `top_keywords`, `topic_clusters`, nested `heading_hierarchy` and `issues`) synced with any fetched Bing or seodata.dev telemetry.
- **JSON Grid View**: Powered by the framework-agnostic `JSONGrid` engine from [`alaric-visi/json-grid-view`](https://github.com/alaric-visi/json-grid-view), rendering flat object arrays as sortable data tables or cards with content-aware column sizing (`measureColumnSizing`) so long URLs, headings and nested sub-tables expand cleanly instead of compressing text vertically. Includes tree search, depth expansion, copyable `JS Path` / `JSONPath` / `jq` expressions and formula-safe array CSV exports.

![Text Outline JSON Grid View](./docs/screenshots/09-json-grid-view.png)

### 8. Written Audit Report and Brief Exports

The **Audit Report** tab compiles a structured technical SEO diagnostic document complete with a main-topic placement checklist, top keyword breakdown (with Bing and Seodata demand columns), sub-topic cluster inventory, section-by-section support scores (`Strong`, `Moderate` or `Weak`), prioritised remediation notes and source citations. Reports can be downloaded directly as Markdown (`.md`) or printed cleanly to PDF.

![Written Audit Report](./docs/screenshots/07-audit-report.png)

### 9. Client-Side API Key Integrations

Under **Integrations** (or **API Keys** in the header bar), users enter their own credentials for **Microsoft Bing Search API**, **seodata.dev API** (supporting Bearer keys or optional anonymous free-tier lookups) and **Google CrUX API**. All credentials are persisted exclusively in browser `localStorage` (`ps_api_keys_v1`) so zero secrets ever exist in source control, build artefacts or backend servers.

![API Keys and External Integrations](./docs/screenshots/05-api-keys-integrations.png)

---

## System Architecture

The application runs an end-to-end processing pipeline built entirely in TypeScript:

```
[Target URL / Raw HTML]
        │
        ▼
[SSRF Validation & Safe Fetch]
        │
        ▼
[DOM Parsing & Boilerplate Removal (parse5)]
        │
        ▼
[Heading Tree & Section Segmentation]
        │
        ▼
[N-Gram Extraction (1–4 words) & Multi-Zone Scoring]
        │
        ▼
[Topical Entity Clustering & Co-occurrence Matrix]
        │
        ▼
[Heading-to-Copy Alignment Calculation]
        │
        ▼
[Client-Side Bing, seodata.dev & CrUX API Enrichment]
        │
        ▼
[Overview / 3D Graph / Volume Table / UX Report / JSON Grid / Audit Report]
```

### 1. DOM Sanitisation and Boilerplate Stripping

The analysis begins by isolating genuine editorial body content from layout chrome. Using `parse5`, the parser strips elements that contaminate topical signals:

- Structural noise: `<nav>`, `<header>`, `<footer>`, `<aside>`, `<form>`, `<noscript>`, `<svg>`, `<canvas>`, `<dialog>` and `<menu>`
- Executable or presentation code: `<script>`, `<style>` and `<iframe>`
- Boilerplate markers: Elements matching regex patterns for breadcrumbs, cookie notices, author bios, social sharing strips, related article carousels, comments and copyright footers
- Hidden nodes: Elements carrying `hidden`, `aria-hidden="true"` or `display:none`

The remaining DOM nodes are converted into a clean document model preserving semantic inline placements: bold text (`<strong>`, `<b>`), anchor links (`<a>` with href attributes) and image alternative text (`<img>` alt attributes).

### 2. Heading Hierarchy and Section Tree Reconstruction

The engine parses all heading tags (`<h1>` through `<h6>`) in strict document order. It establishes a virtual root section (`level: 0`) representing the document as a whole, then constructs a nested tree:

- An H1 establishes the primary document section.
- Subsequent H2 tags become immediate children of the preceding H1.
- H3 tags become children of the active H2, cascading down to H6.
- Any body copy before the first heading is assigned to the virtual root section.
- For each section, the engine tracks cumulative word counts, section depth, child section identifiers and direct parent references.

### 3. Multi-Zone Relevance Scoring Algorithm

Every candidate n-gram between 1 and 4 words is extracted from the cleaned copy. The candidate pool is filtered against an English stopword list and lemmatised for surface variations. Each term is then evaluated across a multi-zone weighting matrix:

| On-Page Zone | Base Weight | Rationale |
| :--- | :---: | :--- |
| **Document Title (`<title>`)** | `10.0` | Primary canonical signal of page intent |
| **Main Heading (`<h1>`)** | `8.0` | Primary visual and structural editorial topic |
| **URL Slug** | `6.0` | Clean URI keyword signal |
| **Subheadings (`<h2>`)** | `5.0` | Major thematic division of document |
| **Meta Description** | `5.0` | Summarised intent statement |
| **Secondary Subheadings (`<h3>`)** | `3.0` | Sub-topic demarcation |
| **Minor Subheadings (`<h4>` to `<h6>`)** | `2.0` | Granular structural sections |
| **Emphasis Text (`<strong>`, `<b>`)** | `1.5` | Editorial visual prominence |
| **Image Alt Attributes (`<img>`)** | `1.5` | Visual asset topical relevance |
| **Anchor Text (`<a>`)** | `1.0` | Internal and external cross-reference relevance |

Beyond raw zone hits, the engine applies contextual adjustments:

- **Diminishing Body Returns**: Body copy mentions use a diminishing-returns curve (`count^0.7`), preventing keyword stuffing from artificially inflating relevance.
- **Early Placement Bonus**: Phrases appearing within the opening 10% of body copy receive an early-position bonus.
- **Section Distribution Bonus**: Terms distributed across multiple unique sections receive a spread multiplier.
- **Exact Match Bonus**: Terms matching the exact title or H1 receive an intent bonus.
- **Specificity Multiplier**: Longer multi-word phrases receive a specificity boost over isolated unigrams.
- **Subphrase Discount**: Fragments that only appear inside longer compound phrases are discounted.

Raw scores are normalised against the highest-scoring candidate:

$$\text{Relevance} = \min\left(100, \text{round}\left(100 \times \sqrt{\frac{\text{score}}{\text{max\_score}}}\right)\right)$$

Terms are categorised into four operational tiers:
- **Primary Tier**: Relevance $\ge 65$
- **Secondary Tier**: Relevance $\ge 45$
- **Supporting Tier**: Relevance $\ge 25$
- **Long-tail Tier**: Relevance $< 25$

### 4. Topical Entity Clustering

Keywords are grouped by their strongest shared stemmed term (weighted by relevance), reserving primary document terms as a last resort so sub-topic clusters separate naturally rather than collapsing into a single group. Each cluster reports its keyword count, average relevance and cumulative structural strength.

### 5. Heading-to-Copy Support Alignment

A frequent cause of organic ranking stagnation is heading misalignment: an H2 or H3 promises a topic, yet the paragraphs underneath fail to substantiate it. The engine calculates a support alignment score (0 to 100) for every section:

$$\text{Support Score} = (0.50 \times \text{Heading Keyword Recurrence}) + (0.30 \times \text{Supporting Term Density}) + (0.20 \times \text{Section Depth Factor})$$

Sections fall into three diagnostic bands:
- **Strong Support ($\ge 70$)**: Body copy thoroughly reinforces and substantiates the heading keywords.
- **Moderate Support ($40$ to $69$)**: The copy partially covers the topic but lacks supporting depth.
- **Weak Support ($< 40$)**: The heading is unfulfilled or thin, representing a high-priority content optimisation opportunity.

### 6. Sentence-Level Co-occurrence Matrix

To expose latent semantic relationships, the text parser scans sentence boundaries for pairwise term co-occurrences. Whenever two distinct keywords appear within the same sentence, their co-occurrence edge weight increments, surfacing conceptual links inside the Knowledge Graph.

### 7. Real-Time Bing, seodata.dev and CrUX Field Intelligence

On-page frequency alone does not measure demand or user experience. The application enriches analysis telemetry through stateless CORS proxy handlers whilst keeping credentials client-only:

- **Client-Side Key Isolation**: Personal API keys for Bing (`ps_api_keys_v1.bing`), seodata.dev (`ps_api_keys_v1.seodata`) and Google CrUX (`ps_api_keys_v1.crux`) live strictly in browser `localStorage` and are never persisted to backend logs, databases or repository secrets.
- **Bing Webmaster Tools & Azure Search**: Queries `https://ssl.bing.com/webmaster/api.svc/json/GetKeywordStats` for organic impressions or Azure Cognitive Services (`api.bing.microsoft.com/v7.0/search`), citing results as `Source: Microsoft Bing API`.
- **seodata.dev API Integration**: Dispatches country-targeted lookups to `https://api.seodata.dev/v1/keyword` in throttled batches using Bearer token or anonymous free-tier access, returning monthly search volume, USD CPC and competition alongside Bing impressions with `Source: seodata.dev API`.
- **Chrome UX Report (CrUX) v1 & History API**: Queries `records:queryRecord` and `records:queryHistoryRecord` (`collectionPeriodCount: 40`), stripping `form_factors` automatically when a specific device filter is active to satisfy CrUX API constraints and citing live telemetry as `Source: Google Chrome UX Report (CrUX) API`.

### 8. Client-Side JSON Grid Engine

Instead of relying on heavy UI framework tables for JSON inspection, [`src/lib/json-tools.ts`](./src/lib/json-tools.ts) and [`src/lib/json-grid.ts`](./src/lib/json-grid.ts) implement a zero-dependency recursive-descent lossless parser and DOM grid renderer:

- **Lossless Precision**: Numbers exceeding `Number.MAX_SAFE_INTEGER` preserve exact lexical fidelity via `LosslessNumber`.
- **Content-Aware Table Sizing**: `measureColumnSizing()` samples up to 100 rows per column and classifies each field as compact scalar (`jg-col-compact`), medium label (`jg-col-text`), wide text/URL (`jg-col-wide`) or nested container (`jg-col-nested`), pairing pixel bounds with horizontal table scrolling (`.jg-table-scroll`) so multi-column arrays stay scannable without crushing text into tall vertical strips.
- **Formula-Safe Exports**: `toCsv()` neutralises spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) before generating UTF-8 BOM CSV files.

---

## API Reference and Code Examples

### Analyse Endpoint (`/api/page-structure/analyze`)

Scrapes a public URL or parses supplied HTML, runs the full semantic pipeline and returns structured JSON telemetry.

#### HTTP Request

```bash
curl -X POST "https://your-domain.com/api/page-structure/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://example.com/running-shoes-guide",
    "html": ""
  }'
```

#### JSON Response Structure

```json
{
  "url": "https://example.com/running-shoes-guide",
  "analyzed_at": "2026-12-14T02:45:00.000Z",
  "meta": {
    "title": "Best Trail Running Shoes: 2026 Review & Buying Guide",
    "description": "Comprehensive review of the top trail running shoes tested on technical terrain.",
    "word_count": 2840,
    "heading_counts": { "h1": 1, "h2": 6, "h3": 14, "h4": 0, "h5": 0, "h6": 0 }
  },
  "main_topic": {
    "id": "trail running shoes",
    "keyword": "trail running shoes"
  },
  "keywords": [
    {
      "id": "trail running shoes",
      "keyword": "trail running shoes",
      "relevance": 100,
      "tier": "Primary",
      "rank": 1,
      "words": 3,
      "frequency": 28,
      "body_count": 24,
      "density": 2.96,
      "in_title": true,
      "in_h1": true,
      "in_url": true,
      "in_meta": true,
      "h2_count": 3,
      "h3_count": 1,
      "section_count": 7,
      "first_position": 1.4,
      "raw_score": 148.5,
      "cluster": "Main topic"
    }
  ],
  "sections": [
    {
      "id": 1,
      "level": 2,
      "tag": "h2",
      "heading": "Cushioning and Outsole Grip Comparison",
      "cumulative_word_count": 480,
      "alignment": 82,
      "alignment_label": "Strong",
      "heading_keywords": [
        { "id": "outsole grip", "keyword": "outsole grip", "copy_mentions": 6 }
      ],
      "supporting_keywords": [
        { "id": "traction", "keyword": "traction", "mentions": 5, "support": 85 }
      ],
      "notes": [],
      "children": [2, 3]
    }
  ],
  "clusters": [
    {
      "id": "c_footwear",
      "label": "Footwear",
      "keywords": ["trail running shoes", "outsole grip"],
      "avg_relevance": 74.2,
      "strength": 88
    }
  ],
  "issues": [
    {
      "severity": "medium",
      "message": "Heading 'Price and Availability' has low copy support (28/100)."
    }
  ]
}
```

---

### Search Volume Endpoint (`/api/keywords/volume`)

Stateless CORS proxy ([`src/lib/api-handler.ts`](./src/lib/api-handler.ts) and [`src/lib/seodata-handler.ts`](./src/lib/seodata-handler.ts)) that receives client-provided credentials on demand, dispatches to Microsoft Bing or seodata.dev based on `provider` and returns verified volume figures without server persistence.

#### Fetching Bing Webmaster Impressions

```bash
curl -X POST "https://your-domain.com/api/keywords/volume" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "batch",
    "provider": "bing",
    "serviceType": "webmaster",
    "apiKey": "YOUR_32_CHAR_BING_WEBMASTER_KEY",
    "keywords": ["trail running shoes", "carbon plate racers"]
  }'
```

#### Fetching seodata.dev Monthly Volume, CPC and Competition

```bash
curl -X POST "https://your-domain.com/api/keywords/volume" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "batch",
    "provider": "seodata",
    "apiKey": "sd_live_YOUR_SEODATA_KEY",
    "country": "gb",
    "keywords": ["trail running shoes", "carbon plate racers"]
  }'
```

#### JSON Response (`seodata` provider)

```json
{
  "ok": true,
  "country": "gb",
  "citation": "Source: seodata.dev API",
  "results": {
    "trail running shoes": {
      "keyword": "trail running shoes",
      "volume": 33100,
      "cpc": 1.45,
      "competition": 0.78,
      "country": "gb"
    }
  }
}
```

---

### Chrome UX Report Endpoint (`/api/crux`)

Stateless proxy ([`src/lib/crux-handler.ts`](./src/lib/crux-handler.ts)) querying both CrUX v1 current 28-day field data and 40-week history using a client-supplied Google CrUX API key. Returns `canFallbackToOrigin: true` when a page-level URL returns `404`.

```bash
curl -X POST "https://your-domain.com/api/crux" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "query",
    "apiKey": "AIzaSyYOUR_GOOGLE_CRUX_KEY",
    "target": "https://example.com/running-shoes-guide",
    "scope": "url",
    "formFactor": "PHONE",
    "includeHistory": true
  }'
```

---

### Programmatic TypeScript Integration

You can import and execute the core analyser directly inside Node.js crawlers, CI quality gates or content pipelines:

```typescript
import { PageStructureAnalyzer } from './src/lib/analyzer';
import type { AnalysisResult } from './src/lib/types';

const htmlContent = `
<!doctype html>
<html lang="en-GB">
  <head>
    <title>Technical SEO Guide | Core Web Vitals Optimisation</title>
    <meta name="description" content="Master Core Web Vitals and page speed optimisation." />
  </head>
  <body>
    <h1>Mastering Core Web Vitals and Performance</h1>
    <p>Core Web Vitals represent essential user experience metrics for search ranking.</p>
    <h2>Largest Contentful Paint Optimisation</h2>
    <p>Largest Contentful Paint measures perceived loading speed of your hero element.</p>
    <h3>Optimising Server Response Time</h3>
    <p>Reduce time to first byte through edge caching and CDN routing.</p>
  </body>
</html>
`;

// Initialise analyser with target URL and raw HTML
const analyzer = new PageStructureAnalyzer('https://example.com/cwv-guide', htmlContent);
const result: AnalysisResult = analyzer.analyze();

console.log(`Main Topic: ${result.main_topic?.keyword}`);
console.log(`Total Keywords Identified: ${result.keywords.length}`);
console.log(`Top Primary Keyword: ${result.keywords[0].keyword} (Relevance: ${result.keywords[0].relevance})`);

// Inspect section alignment
result.sections.forEach((section) => {
  if (section.level > 0) {
    console.log(`[${section.tag.toUpperCase()}] ${section.heading} -> Support: ${section.alignment}/100 (${section.alignment_label})`);
  }
});
```

---

## Security and SSRF Defence

Allowing a server to fetch arbitrary user-supplied URLs introduces Server-Side Request Forgery (SSRF) risk. The fetch engine ([`src/lib/safe-fetch.ts`](./src/lib/safe-fetch.ts)) enforces multi-layered validation:

1. **Protocol Restriction**: Only `http:` and `https:` schemes are permitted.
2. **Pre-Flight DNS Resolution**: Resolves hostnames to IP addresses before initiating network calls.
3. **Blacklisted IP Ranges**: Rejects any address resolving to:
   - Loopback: `127.0.0.0/8`, `::1`
   - RFC1918 Private subnets: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`
   - Link-local and cloud metadata endpoints: `169.254.0.0/16`, `fe80::/10`
   - Carrier-Grade NAT (CGNAT): `100.64.0.0/10`
   - IPv6 local, site-local and IPv4-mapped vectors: `fc00::/7`, `::ffff:0:0/96`
4. **Redirect Validation**: Validates every hop in a redirect chain against the same security rules.
5. **Payload Caps and Timeouts**: Enforces an 8-second request timeout and caps response transfers at 5 MB.

---

## Getting Started and Offline Development

### Prerequisites

- Node.js 18.0.0 or higher
- npm 9.0.0 or higher

### Local Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/alaric-visi/semantic-page-structure.git
cd semantic-page-structure
npm install
```

Start the Vite development server (with built-in API middleware for both analysis and Bing volume proxying):

```bash
npm run dev
```

Visit `http://localhost:5173` in your browser.

### Developing Offline with Test Data

You do not need Netlify, serverless deployment or external network access to build and customise the frontend locally:

1. Click **Load Test Data** in the left navigation sidebar (or **Load Test Data (Offline)** on the New Analysis view).
2. Alternatively, append `?test=1` to your local URL (for example `http://localhost:5173/?test=1`) to load directly into the Overview dashboard on every refresh. You can also jump directly to specific screens during UI work via `&nav=graph`, `&nav=data`, `&nav=report` or `&nav=keys`.
3. Modify [`src/lib/test-data.ts`](./src/lib/test-data.ts) directly to simulate custom heading structures, keyword tiers, clusters, audit warnings or synthetic Chrome UX Report metrics (`getTestCruxData()`) without issuing any HTTP requests.

### Running the Test Suite

The test suite validates HTML parsing, multi-zone scoring, SSRF protection, client key storage, CrUX/seodata proxies, JSON Grid View utilities and offline fixture integrity:

```bash
npm test
```

---

## Production Deployment

### Deploying to Netlify

This project is ready for Netlify deployment using [`netlify.toml`](./netlify.toml) and Netlify Functions:

1. Push your repository to GitHub.
2. Create a new site in Netlify and connect the repository.
3. Netlify automatically executes `npm run build` and publishes `dist/`.
4. Backend API routes dispatch through [`netlify/functions/analyze.mts`](./netlify/functions/analyze.mts).
5. Assign your custom domain or subdomain inside Netlify Domain Management.

### Deploying to a VPS or Node Server

To run on a standalone VPS, Railway, Render or Docker container:

```bash
npm install
npm run build
PORT=8765 npm start
```

The standalone server ([`server.mjs`](./server.mjs)) serves static assets from `dist/` alongside all API endpoints.

---

## Technical SEO Use Cases

- **Content Pruning and Cannibalisation Audits**: Compare competing URLs on your site to spot dangerous overlap across primary and secondary entities.
- **Heading Alignment and Thin Content Audits**: Pinpoint broad, high-intent H2 headings backed by thin or off-topic paragraphs.
- **Content Brief Engineering**: Export plain-text outlines and Markdown diagnostics specifying required heading keywords and supporting copy terms.
- **Competitor Reverse-Engineering**: Deconstruct top-ranking competitor URLs to map their section hierarchy, heading keyword targeting and co-occurring entities.
- **Information Gain Verification**: Confirm refreshed articles add concrete supporting sub-topics rather than superficial rewording.

---

## Licence

Distributed under the MIT Licence. See `LICENSE` for further details.
