# Semantic Page Structure Studio

An open-source, client-first technical SEO intelligence workspace that reverse-engineers on-page topical authority, heading hierarchy, semantic keyword distribution, real-user Core Web Vitals and Lighthouse diagnostics.

Built for technical SEOs, content architects and search engineers, this application parses live URLs or pasted HTML, strips document boilerplate, reconstructs the nested heading tree, evaluates candidate phrases across on-page placement zones, clusters entities and correlates structural findings with live **Microsoft Bing**, **seodata.dev**, **Google Chrome UX Report (CrUX)**, **Google Lighthouse** (complete with all **15 official Lighthouse Stack Packs**), **Jina AI** (`r.jina.ai` Reader, `s.jina.ai` LLM Search and `api.jina.ai` Classifier / Embeddings) and bring-your-own-key **AI Models** (**Claude**, **OpenAI**, **DeepSeek** and **Kimi**).

[GitDiagram](https://gitdiagram.com/alaric-visi/semantic-page-structure)

![Semantic Page Structure Studio Overview Dashboard](./docs/screenshots/01-overview-dashboard.png)

---

## Table of Contents

- [Why Semantic Page Structure?](#why-semantic-page-structure)
- [Interface and Usability Tour](#interface-and-usability-tour)
  - [1. Page Analysis Input, Instant Samples and Offline Test Fixtures](#1-page-analysis-input-instant-samples-and-offline-test-fixtures)
  - [2. Executive Overview Dashboard](#2-executive-overview-dashboard)
  - [3. On-Page Analysis and Interactive Louvain Knowledge Graph](#3-on-page-analysis-and-interactive-louvain-knowledge-graph)
  - [4. Interactive 3D Knowledge Graph (Topic Clusters)](#4-interactive-3d-knowledge-graph-topic-clusters)
  - [5. Heading Hierarchy Mapping](#5-heading-hierarchy-mapping)
  - [6. Keywords, Microsoft Bing and seodata.dev Volume Table](#6-keywords-microsoft-bing-and-seodatadev-volume-table)
  - [7. Chrome UX Report (CrUX) Field Performance](#7-chrome-ux-report-crux-field-performance)
  - [8. Google Lighthouse Audit Report](#8-google-lighthouse-audit-report)
  - [9. Official Lighthouse Stack Packs and Multi-Build Presets](#9-official-lighthouse-stack-packs-and-multi-build-presets)
  - [10. DataLayer & Structured Data Audit](#10-datalayer--structured-data-audit)
  - [11. Text Outline, Raw JSON, JSON Grid View and Jina Fetch Studio](#11-text-outline-raw-json-json-grid-view-and-jina-fetch-studio)
  - [12. Written Audit Report (with CrUX and Lighthouse Findings)](#12-written-audit-report-with-crux-and-lighthouse-findings)
  - [13. Research: Standalone LLM Search](#13-research-standalone-llm-search)
  - [14. Research: Standalone Intent Classifier](#14-research-standalone-intent-classifier)
  - [15. Writing: Standalone Markdown Editor](#15-writing-standalone-markdown-editor)
  - [16. Client-Side API Key Integrations](#16-client-side-api-key-integrations)
- [System Architecture](#system-architecture)
  - [1. DOM Sanitisation and Boilerplate Stripping](#1-dom-sanitisation-and-boilerplate-stripping)
  - [2. Heading Hierarchy and Section Tree Reconstruction](#2-heading-hierarchy-and-section-tree-reconstruction)
  - [3. Multi-Zone Relevance Scoring Algorithm](#3-multi-zone-relevance-scoring-algorithm)
  - [4. Topical Entity Clustering and Heading Support Alignment](#4-topical-entity-clustering-and-heading-support-alignment)
  - [5. On-Page Content Auditing, Louvain Topic Clustering and Viewport Containment](#5-on-page-content-auditing-louvain-topic-clustering-and-viewport-containment)
  - [6. Browser-Direct Lighthouse Execution and Local LHR Ingestion](#6-browser-direct-lighthouse-execution-and-local-lhr-ingestion)
  - [7. Stack Pack Detection Engine and Heuristic Corpus Scanning](#7-stack-pack-detection-engine-and-heuristic-corpus-scanning)
  - [8. Stateless Proxy Telemetry (Bing, seodata.dev, CrUX and Jina AI)](#8-stateless-proxy-telemetry-bing-seodatadev-crux-and-jina-ai)
  - [9. Client-Side JSON Grid Engine](#9-client-side-json-grid-engine)
- [API Reference and Code Examples](#api-reference-and-code-examples)
  - [Analyse Endpoint (`/api/page-structure/analyze`)](#analyse-endpoint-apipage-structureanalyze)
  - [Search Volume Endpoint (`/api/keywords/volume`)](#search-volume-endpoint-apikeywordsvolume)
  - [Chrome UX Report Endpoint (`/api/crux`)](#chrome-ux-report-endpoint-apicrux)
  - [Programmatic TypeScript Integration](#programmatic-typescript-integration)
- [Security, Content Security Policy and SSRF Defence](#security-content-security-policy-and-ssrf-defence)
- [Getting Started and Offline Development](#getting-started-and-offline-development)
  - [Prerequisites](#prerequisites)
  - [Local Installation](#local-installation)
  - [Developing Offline and Route Deep Links](#developing-offline-and-route-deep-links)
  - [Running the Test Suite](#running-the-test-suite)
- [Production Deployment](#production-deployment)
  - [Deploying to Netlify](#deploying-to-netlify)
  - [Deploying to a Node Server or Container](#deploying-to-a-node-server-or-container)
- [Technical SEO Use Cases](#technical-seo-use-cases)
- [Licence](#licence)

---

## Why Semantic Page Structure?

Modern search engines do not treat HTML documents as flat bags of words. Passage indexing, neural matching and information gain evaluation examine how clearly a page structures its core entity and supporting evidence:

1. **Topical Focus**: Which primary concept does the page establish across titles, headings and opening copy?
2. **Structural Depth**: How cleanly is the document partitioned across `H1` to `H6` boundaries?
3. **Heading Support**: Do the paragraphs beneath an `H2` or `H3` substantiate the promise of that heading or leave thin, unsupported sections?
4. **Co-occurrence Context**: Which related concepts and modifiers appear alongside the main topic within the same sentences?
5. **Experience, Stack and Demand**: How do on-page topical signals sit alongside Microsoft Bing impressions, `seodata.dev` monthly search volume, real-user CrUX Core Web Vitals and CMS/framework-specific Lighthouse bottlenecks?

Instead of treating content semantics and Core Web Vitals in separate tools, **Semantic Page Structure Studio** brings structural scoring, search demand, field UX metrics and platform-aware Lighthouse diagnostics into one workspace.

---

## Interface and Usability Tour

The interface uses an obsidian workspace with a collapsible sticky `268px` navigation sidebar (toggleable via the header/sidebar buttons or `⌘\` / `Ctrl+\`, organising `MANAGE`, `WORKSPACE`, `RESEARCH` and `WRITING` tools, each with its own clean path URL), native OS system typography set at a standard `16px` reading size across paragraphs and sidebar navigation (`18px` to `32px` headings, monospace reserved strictly for codeblocks and JSON inspectors) and clean, full-width scrollable content panels.

### 1. Page Analysis Input, Instant Samples and Offline Test Fixtures

Start an audit by entering any live public URL, clicking **Paste HTML instead** for client-rendered SPAs or gated staging builds, clicking **Instant Sample HTML** (which analyses the built-in HTML guide and automatically populates **CrUX** and **Lighthouse** sample telemetry across all views) or clicking **Load Test Data (Offline)** to populate every view immediately from [`src/lib/test-data.ts`](./src/lib/test-data.ts) without network calls.

![New Analysis Screen](./docs/screenshots/06-new-analysis-input.png)

### 2. Executive Overview Dashboard

**Overview** summarises the active audit across a two-tier bento layout:
- **Structural Health Gauge**: Plots average heading-to-copy alignment alongside total scored keywords, topic cluster count and body word count.
- **Analysed Page Snapshot**: Surfaces core topic density (`Primary` and `Secondary` focus), Microsoft Bing impressions, `seodata.dev` volume, Chrome UX Report pass/fail verdict and Google Lighthouse category scores (`P`, `A`, `SEO`).
- **Top Topic Clusters Ring**: Visualises entity distribution across discovered sub-topic clusters.
- **Next Best Actions**: Calculates projected heading support gain (`+pts`) and orders missing placements, weak headings and diagnostic findings.

![Overview Bento Dashboard](./docs/screenshots/01-overview-dashboard.png)

### 3. On-Page Analysis and Interactive Louvain Knowledge Graph

Situated directly beneath **Overview** in the sidebar, **On-Page Analysis** scores editorial SEO readiness, lexical diversity, keyword placement and term co-occurrence across five focused subtabs:
- **Weighted Audit Controls and Hero Telemetry**: Evaluates **Target keyword** plus up to `4` secondary targets (`MAX_SECONDARY`) across a `0` to `100` weighted gauge (**Content 40%**, **On-Page 35%** and **Target 25%**), paired with Porter2 stemming, stop-word filtering, n-gram length selection, clean vs raw word counts, Flesch readability grade, moving-average type-token ratio (`MATTR`), reading time (`238` WPM), inferred page intent and a prioritised **What to Fix First** action queue.
- **Audit, SERP & Outline**: Renders a live desktop SERP snippet truncation simulator alongside passed, warning and failing SEO checks grouped into Content, On-Page and Target checks.
- **Placement & Secondary**: Maps target, secondary and high-frequency terms across all seven structural placement zones (`Title`, `Meta`, `H1`, `H2–H6`, `URL`, `Lead` and `Body`).
- **Source Text and Competitor Gap**: Displays extracted prose blocks with boilerplate removed, highlights long sentences exceeding `25` words, opens inline **Sentence Concordance** matches for any clicked term and benchmarks missing topics and entity gaps against competitor URLs or offline fixtures.

![On-Page Analysis Audit and Scoring Panel](./docs/screenshots/12-on-page-analysis-audit.png)

Inside **Keywords & Knowledge Graph**, users switch seamlessly between sortable metric tables (single keywords ranked with `19,846`-word English Zipf TF-IDF, `2`–`3` word phrases, Dunning log-likelihood $G^2$ related co-occurrences and proper-noun entities) and an interactive HTML5 Canvas Knowledge Graph:
- **Louvain Clusters and Ochiai Links**: Groups co-occurring terms with deterministic modularity clustering (`louvainClusters`) drawn inside rounded `d3.polygonHull` boundaries and curved Ochiai similarity links.
- **Mouse-Wheel Zoom, Draggable Nodes and Viewport Containment**: Scroll the mouse wheel anywhere over the graph to zoom in and out around the pointer, drag any node smoothly without unrequested jumps or edge clipping, pan across bounded extents, filter by minimum Ochiai link strength or live search query, isolate clusters via legend pills, toggle full screen and export high-DPI PNG images. Clicking any node opens its **Sentence Concordance** panel in place without resetting graph coordinates or zoom.

![On-Page Analysis Louvain Topic Knowledge Graph](./docs/screenshots/13-on-page-knowledge-graph.png)

### 4. Interactive 3D Knowledge Graph (Topic Clusters)

Switch to **Knowledge Graph** to examine entities in a 3D canvas projection or collapsible hierarchical tree:
- **Fluid Navigation**: Drag nodes to pull clusters apart, drag empty canvas to rotate in 3D space, Shift-drag to pan and scroll to zoom towards the cursor.
- **Smooth Foreground Focus and Viewport Framing**: Clicking or selecting a distant node rotates it smoothly to the front whilst keeping nodes framed inside safe viewport bounds (prioritising the clicked focus node and its connected neighbourhood on dense graphs) and opens its placements, cluster membership and co-occurring terms in the inspector panel.
- **Filters and Export**: Adjust keyword depth (`15` to `120`), overlay sentence co-occurrence edges, switch to full-screen view or download clean SVG output.

![3D Knowledge Graph Topic Clusters](./docs/screenshots/02-knowledge-graph-clusters.png)

### 5. Heading Hierarchy Mapping

Toggle from **Topic clusters** to **Heading hierarchy** (in either **Network** or **Tree** mode) to inspect how each `H1`, `H2` and `H3` heading targets high-relevance phrases and whether its body copy reinforces those phrases.

![Heading Hierarchy 3D Network](./docs/screenshots/03-heading-hierarchy-graph.png)

### 6. Keywords, Microsoft Bing and seodata.dev Volume Table

The **Keywords & Volume** table provides a sortable breakdown of relevance scores, tier badges, clusters, word counts, copy density, section spread and exact HTML placement flags (`Title`, `H1`, `URL`, `Meta`, `H2`, `H3`, `Bold`) paired with two demand sources:
- **Bing Search Vol.**: Organic impressions from Microsoft Bing, labelled `Source: Microsoft Bing API`.
- **Seodata Vol.**: Monthly search volume, USD CPC and competition metrics from `api.seodata.dev`, labelled `Source: seodata.dev API`.

Both batch lookups and single-keyword queries are supported alongside CSV exports with provenance preserved.

![Keywords, Bing and seodata.dev Data Table](./docs/screenshots/04-keywords-bing-table.png)

### 7. Chrome UX Report (CrUX) Field Performance

The **UX Report (CrUX)** panel integrates Google's Chrome UX Report API (adapted from [`alaric-visi/crux-api`](https://github.com/alaric-visi/crux-api)) to benchmark real-user 28-day performance and 40-week historical trends:
- **Core Web Vitals and Diagnostics**: Evaluates p75 thresholds and Good / Needs Work / Poor histograms for `LCP`, `INP`, `CLS`, `FCP`, `TTFB` and `RTT`.
- **40-Week Trend Sparklines**: Plots p75 movement against Google's Core Web Vitals thresholds.
- **Image LCP Sub-Parts Waterfall**: Splits p75 LCP latency across Time to First Byte, Resource Load Delay, Resource Load Duration and Element Render Delay alongside resource-type shares.
- **Device Comparisons and Origin Fallback**: Compare **Phone vs Desktop** or arbitrary **Compare A / B** URLs and origins, automatically fall back to origin-level data on URL `404` responses and export Markdown or JSON.

![Chrome UX Report (CrUX) Field Performance](./docs/screenshots/08-ux-report-crux.png)

### 8. Google Lighthouse Audit Report

The **Lighthouse** panel runs full 4-category Google Lighthouse audits (**Performance**, **Accessibility**, **Best Practices** and **SEO**) directly from your browser via PageSpeed Insights v5, or parses local `.lhr.json` exports produced by the `GoogleChrome/lighthouse` CLI or Chrome DevTools:
- **Weighted Score Gauges and Lab Metrics**: Visualises category gauges alongside all 7 lab timings (`FCP`, `LCP`, `TBT`, `CLS`, `SI`, `TTI` and `TTFB`) with exact scoring weights.
- **Speed Opportunities, Failing Audits and Passed Checks**: Ranks opportunities by estimated millisecond and byte savings, expands DOM failing-node tables and snippets safely (`DOM` snippets use monospace code styling) and provides instant search filtering plus Markdown and `.lhr.json` downloads.
- **Environment and Third-Party Entities**: Inspects form factor, simulated CPU/network throttling constraints, benchmark index, detected origins (`1st Party` vs `3rd Party`) and main-thread blocking duration under **Diagnostics & Entities**.

![Google Lighthouse Audit Report](./docs/screenshots/10-lighthouse-audit.png)

### 9. Official Lighthouse Stack Packs and Multi-Build Presets

Integrated directly from [`GoogleChrome/lighthouse-stack-packs`](https://github.com/GoogleChrome/lighthouse-stack-packs), the Lighthouse workspace resolves all **15 official Stack Packs** (`WordPress`, `WP Rocket`, `Next.js`, `React`, `Angular`, `Nuxt`, `Gatsby`, `Drupal`, `Magento`, `Joomla`, `Wix`, `NitroPack`, `Ezoic`, `October CMS` and `AMP`):
- **Hybrid Detection and Manual Override**: Hydrates native `lhr.stackPacks`, falls back to asset and URL heuristic matching (`/_next/static/`, `/wp-content/`, `wp-content/cache/wp-rocket/`, `/_nuxt/`, `/static/version...`, `mage/cookies`, `wixstatic.com`, `/sites/default/files/` and more) when PSI omits `stackPacks` and provides the **Stack: Auto-detect** dropdown to preview guidance for any platform.
- **Upfront Recommendations Panel and Inline Audit Advice**: Displays combined stack pills (such as `WordPress + WP Rocket tips`) and tailored remediation advice inline inside matching opportunities and category audits, whilst placing the full **Active Lighthouse Stack Packs** card beneath **Environment, Entities & Runtime Profile** (on Summary and Diagnostics) and beneath each section's audits (on Category tabs) with **Inspect audit** jump buttons.
- **8 Multi-Build Sample Presets**: Switch between `WordPress`, `WP + WP Rocket`, `Next.js + React`, `Angular SPA`, `Drupal + NitroPack`, `Magento Store`, `Nuxt Docs` and `Wix Site` via the **Sample Build** selector in the toolbar to inspect how single and stacked packs behave across realistic builds without waiting on live runs.

![Lighthouse Entities and Active Stack Packs Panel](./docs/screenshots/11-lighthouse-stack-packs.png)

### 10. DataLayer & Structured Data Audit

Situated directly beneath **Lighthouse** at `/datalayer` (adapted from [`alaric-visi/audit-datalayer`](https://github.com/alaric-visi/audit-datalayer)), **DataLayer** runs automatically on every **New Analysis** crawl, pasted HTML audit or offline sample load:
- **Structured Data & Rich Results**: Extracts **JSON-LD** (with forgiving syntax repair for trailing commas and comments), **Microdata** and **RDFa** entities, checks Google Rich Results eligibility (flagging missing required/recommended properties and retired types like `FAQPage`) and generates placeholder starter JSON-LD templates without fabricating ratings or reviews.
- **Google Tag IDs, Consent Mode v2 & Vendors**: Detects `GTM`, `GA4`, `GT`, retired `UA`, `AW` and `DC` container IDs, first-party GTM proxy hosts, custom `dataLayer` variable names, `<noscript>` fallbacks, 14+ CMPs and third-party marketing/analytics vendors, and verifies all four **Google Consent Mode v2** signals (`ad_storage`, `analytics_storage`, `ad_user_data` and `ad_personalization`) plus script ordering before tag loaders.
- **Static `dataLayer.push` / `gtag()` & PII Scanner**: Parses static push payloads safely, validates GA4 ecommerce events, scans for exposed PII (emails, phone numbers, postcodes and sensitive keys) and offers both **Raw JSON** and interactive **JSON Grid View** (complete with search, path inspector and CSV export) across the dedicated **JSON** tab and **dataLayer Pushes** tab.
- **Offline Test Presets & Exports**: Switch between three built-in presets (`E-commerce Store`, `SaaS Consent v2 + 1st-Party GTM` and `Clean News Publisher`), audit pasted raw HTML directly, or export Markdown, JSON and issues CSV reports.

![DataLayer & Structured Data Audit](./docs/screenshots/20-datalayer-audit.png)

### 11. Text Outline, Raw JSON, JSON Grid View and Jina Fetch Studio

Switch to **Text Outline** to inspect and export the analysed document across three top-level modes:
- **Plain Text**: Indented ASCII topic cluster and heading tree ready for briefs or engineering tickets.
- **Raw JSON & JSON Grid View**: Syntax-highlighted payload synced with any fetched Bing or `seodata.dev` volume data, plus an interactive table/card explorer powered by [`alaric-visi/json-grid-view`](https://github.com/alaric-visi/json-grid-view) (`src/lib/json-grid.ts`) with content-aware column sizing, live search, copyable `JS Path` / `JSONPath` / `jq` paths and formula-safe CSV export.
- **Jina Markdown (`r.jina.ai`)**: Adapted from [`alaric-visi/jina-ai-fetch-website`](https://github.com/alaric-visi/jina-ai-fetch-website) (`src/lib/jina-service.ts`, `src/lib/fetch-studio-helpers.ts` and `src/lib/llm-service.ts`) and initialised automatically when a **New Analysis** crawl completes with a Jina AI key connected. Includes:
  - **Formats and Chunking**: Clean **Markdown**, YAML **Frontmatter**, **`<document>` XML**, readable syntax-highlighted **Chunks (JSONL)** cards (with line numbers, token/character counters, adjustable chunk budget and per-card copy) and **Links & Images** summary tables.
  - **Multi-LLM Prompt Composer (`Prompt` tab)**: Run built-in templates (`Summarise`, `Extract key facts`, `Q&A flashcards`, `Translate`, `Ask a question` and `Custom`) with `{{title}}`, `{{url}}`, `{{question}}` and `{{language}}` variables, configurable document/instruction ordering, `<document>` XML wrapping, exact token counting (Claude and Kimi), reasoning trace display and offline demo execution.
  - **Snapshot Comparison (`Compare` tab)**: Computes Myers line and word diffs against the previous fetch snapshot with collapsible unchanged context rows.
  - **Batch Extraction (`Batch` tab)**: Parses sitemap XML (`<loc>`) or plain URL lists (up to `100` URLs), fetches with concurrency `2` and exports combined `<document>` Markdown or a stored UTF-8 `.zip` archive.
  - **Quality Diagnostics and Reader Controls**: Surfaces automated warnings for bot walls, low content yield (`< 80` words) and navigation-heavy extractions (`> 55%` link text) with one-click retry actions, live in-document find highlighting and collapsible advanced options (`Wait-for CSS selector`, `Timeout`, `Images`, `Links`, `Max tokens` and `Skip cache`).

![Text Outline JSON Grid View](./docs/screenshots/09-json-grid-view.png)

![Text Outline Jina Fetch Studio](./docs/screenshots/18-jina-fetch-studio.png)

![Text Outline Jina Markdown Chunks (JSONL) View](./docs/screenshots/14-jina-markdown-chunks.png)

### 12. Written Audit Report (with CrUX and Lighthouse Findings)

The **Audit Report** tab compiles a printable and Markdown-exportable diagnostic brief containing a main-topic placement checklist, top keyword metrics, cluster breakdown, section-by-section support alignment scores (`Strong`, `Moderate` or `Weak`), structural issues, citation notices and **UX Report (CrUX) findings** plus **Lighthouse & Stack Pack findings** appended at the bottom of the report.

![Written Audit Report](./docs/screenshots/07-audit-report.png)

### 13. Research: Standalone LLM Search

Under **RESEARCH → LLM Search** (adapted from [`alaric-visi/jina-ai-llm-search`](https://github.com/alaric-visi/jina-ai-llm-search)), technical SEOs can run standalone web research without scanning a single URL first:
- **Live Web Search and Direct URL Reading**: Queries `https://s.jina.ai` with optional `site:` domain filters, quick mode (`no-content`) and cache bypass, or reads any pasted public URL directly via `https://r.jina.ai` with SSRF protection.
- **Source Curation and Token-Budgeted Output Builder**: Toggle individual sources on or off, strip repetitive boilerplate (preserving fenced code blocks), jump directly to **New Analysis** for any result URL and compile outputs as **Markdown**, **XML Tags** or **JSON** (complete with **Raw JSON** and interactive **JSON Grid View**).
- **Offline Test Fixtures and History**: Ships with three offline research fixtures (`Core Web Vitals & INP`, `Model Context Protocol (MCP)` and `Technical SEO & AI Search`) plus local search history (`ps_llm_search_history_v1`).

![Research LLM Search](./docs/screenshots/16-llm-search-research.png)

### 14. Research: Standalone Intent Classifier

Under **RESEARCH → Intent Classifier** (adapted from [`alaric-visi/jina-ai-classifier`](https://github.com/alaric-visi/jina-ai-classifier)), users run zero-shot text classification on discrete SEO texts such as titles, meta descriptions, headings, keywords and SERP snippets:
- **One-Click Workspace Seeding**: Populate inputs directly from the active workspace (**Title, Meta & H1**, **Page Headings (H1–H3)**, **Extracted Keywords** or **LLM Search Results**), paste line/TSV text or import CSV/TSV/JSON files (up to `5,000` rows).
- **Dual Scoring Engines and SEO Presets**: Choose between Jina's managed Classifier API (`/v1/classify`) and Embeddings + Cosine Softmax (`/v1/embeddings`) across `jina-embeddings-v3`, `jina-embeddings-v4`, `jina-embeddings-v5-text-small` and `jina-embeddings-v5-text-nano`. Ships with three offline SEO presets with custom label descriptions (**Search Intent (4-way)**, **Content Funnel Stage** and **SERP / Page Type**).
- **Analytics, Evaluation and Code Export**: Inspect results across **Items** (ranked probability bars, runner-up lead and threshold flags), **Heatmap**, **Distribution** (clear winners, close calls and confused runner-up pairs), **Table**, **JSON** (Raw JSON and JSON Grid View), **Evaluate** (Accuracy, Macro F1 and Confusion Matrix) and **Code** (`cURL`, `Python` and `JavaScript` snippets), with CSV and JSON exports.

![Research Intent Classifier](./docs/screenshots/17-intent-classifier.png)

### 15. Writing: Standalone Markdown Editor

Under **WRITING → Markdown Editor** (`/writing/markdown-editor`, adapted from [`alaric-visi/markdown-text-editor`](https://github.com/alaric-visi/markdown-text-editor)), users can draft, clean and convert GitHub Flavored Markdown completely client-side with zero API keys required:
- **Split-Pane Editor and Live GFM Preview**: Edit in `Split`, `Editor` or `Preview` layouts with a formatting toolbar (`H1`–`H3`, bold, italic, strike, code, code blocks, quotes, lists, task lists, links and tables), **Find & Replace**, live document telemetry (words, characters, headings, reading time at `238` WPM and approximate tokens) and a clickable **Document Outline** panel (with one-click `+ Show Outline` reopen).
- **Local Library, Snapshots and File Importers**: Manage multiple documents in `localStorage` (`ps_md_library_v1`), import `.md`, `.html`, `.csv`, `.tsv` or `.txt` files directly into clean GFM, save up to `50` version snapshots per document with Myers diff summaries and export full-library `.zip` backups.
- **Cleanup, AI Prep and HTML Export Studio**: Apply code-fence-safe cleanup transforms (`strip_images`, `strip_links`, `strip_emphasis`, `normalise_headings` and `collapse_blanks`), or switch to **HTML Export** for standalone `.html` documents or embeddable fragments with `5` code block themes, persistent Custom CSS presets and a sandboxed responsive `<iframe>` preview (`Desktop`, `Tablet` and `Mobile`).
- **Workspace Bridges**: Pull copy straight from **Jina Markdown** or **LLM Search Sources**, or click **Analyse Draft in Studio** to send rendered HTML directly into **New Analysis** for a full semantic structure audit.

![Writing Markdown Editor Studio](./docs/screenshots/19-markdown-editor.png)

### 16. Client-Side API Key Integrations

Under **Integrations** (accessible from the sidebar or top header pill), users save credentials exclusively inside browser `localStorage` (`ps_api_keys_v1`) for **Microsoft Bing Search API**, **seodata.dev API**, **Google CrUX API**, **Google Lighthouse API** (including optional reuse of a saved CrUX Google key or anonymous PageSpeed Insights execution), **Jina AI API** (one shared Bearer key powering Reader `r.jina.ai`, LLM Search `s.jina.ai` and Intent Classifier `api.jina.ai`) and a single **AI Model API** card allowing selection of **Claude (Anthropic)**, **OpenAI**, **DeepSeek** or **Kimi (Moonshot)** alongside its model list for the Text Outline Prompt Composer. No secrets ever touch the repository or server logs.

![API Keys and External Integrations](./docs/screenshots/05-api-keys-integrations.png)

![Jina AI API Connector Card](./docs/screenshots/15-jina-api-connector.png)

---

## System Architecture

The application combines a modular TypeScript analysis engine, lightweight Node/Netlify backend handlers for SSRF-guarded fetching and CORS proxying and direct browser execution for PageSpeed Insights:

```
                    ┌──────────────────────────────────────────┐
                    │         Browser SPA (src/main.ts         │
                    │          & src/studio/*.ts)              │
                    └───────┬──────────────────────────┬───────┘
                            │                          │
      /api/* (stateless)    │                          │ HTTPS (direct PSI v5)
                            ▼                          ▼
          ┌──────────────────────────────────┐  ┌──────────────────────────┐
          │   Node Bridge / Netlify Handler   │  │ www.googleapis.com       │
          │  • /api/page-structure/analyze    │  │ pagespeedonline/v5       │
          │  • /api/keywords/volume           │  │ (Lighthouse + LHR JSON)  │
          │  • /api/crux                      │  └──────────────┬───────────┘
          │  • /api/jina & /api/jina-search   │                 │
          │  • /api/jina-classify & /api/llm  │                 ▼
          └─────┬───────────────┬────────────┘   ┌──────────────────────────┐
        [Safe Fetch + DNS]  [Bing / seodata /      │ Stack Packs Engine       │
        [parse5 Sanitiser]   CrUX v1 & History]    │ • lhr.stackPacks         │
        [Scoring & Graph]                          │ • LHR Asset Heuristics   │
                                                   │ • 15 Official Packs      │
                                                   └──────────────────────────┘
```

### 1. DOM Sanitisation and Boilerplate Stripping

Using `parse5`, [`src/lib/analyzer.ts`](./src/lib/analyzer.ts) isolates genuine editorial copy from chrome and boilerplate:
- Strips `<nav>`, `<header>`, `<footer>`, `<aside>`, `<form>`, `<noscript>`, `<svg>`, `<canvas>`, `<dialog>`, `<menu>`, `<script>`, `<style>` and `<iframe>`.
- Removes nodes matching boilerplate selectors (breadcrumbs, cookie consent banners, author bios, share toolbars, related articles, comment blocks and copyright footers) as well as `hidden`, `aria-hidden="true"` and `display:none` elements.
- Preserves inline semantic signals from `<strong>`, `<b>`, `<a>` (`href` anchor text) and `<img alt>`.

### 2. Heading Hierarchy and Section Tree Reconstruction

The parser scans `<h1>` to `<h6>` elements in DOM order, attaches introductory copy to a virtual root (`level: 0`) and constructs a parent-child hierarchy with per-section and cumulative word counts, depth tracking and child IDs.

### 3. Multi-Zone Relevance Scoring Algorithm

Candidate n-grams (`1` to `4` words) are filtered against English stopwords (`src/lib/vocab.ts`), lemmatised and scored across weighted on-page zones:

| On-Page Zone | Base Weight | Rationale |
| :--- | :---: | :--- |
| **Document Title (`<title>`)** | `10.0` | Canonical signal of page intent |
| **Main Heading (`<h1>`)** | `8.0` | Primary editorial headline |
| **URL Slug** | `6.0` | URI path topic signal |
| **Subheadings (`<h2>`)** | `5.0` | Major thematic sections |
| **Meta Description** | `5.0` | Summary intent snippet |
| **Secondary Subheadings (`<h3>`)** | `3.0` | Subsection demarcation |
| **Minor Subheadings (`<h4>` to `<h6>`)** | `2.0` | Granular structural detail |
| **Emphasis Text (`<strong>`, `<b>`)** | `1.5` | Inline editorial emphasis |
| **Image Alt Attributes (`<img>`)** | `1.5` | Visual media relevance |
| **Anchor Text (`<a>`)** | `1.0` | Link context signal |

Adjustments include diminishing returns on body mentions (`count^0.7`), an early-placement bonus inside the first 10% of body copy, a multi-section distribution multiplier, exact title/H1 match boosts, multi-word specificity multipliers and subphrase discounting. Scores are normalised against the strongest candidate:

$$\text{Relevance} = \min\left(100, \text{round}\left(100 \times \sqrt{\frac{\text{score}}{\text{max\_score}}}\right)\right)$$

Tiers assign **Primary** ($\ge 65$), **Secondary** ($\ge 45$), **Supporting** ($\ge 25$) and **Long-tail** ($< 25$).

### 4. Topical Entity Clustering and Heading Support Alignment

- **Clustering**: Keywords group by their strongest shared stemmed token (preserving document-primary terms as fallback so sub-topics remain distinct) and accumulate cluster strength and average relevance.
- **Heading Alignment**: Every section receives a `0` to `100` support score combining heading keyword recurrence (50%), supporting term density (30%) and section depth (20%), segmented into **Strong** ($\ge 70$), **Moderate** ($40$ to $69$) and **Weak** ($< 40$).
- **Sentence Co-occurrence**: Pairwise keyword appearances inside identical sentence boundaries populate edge weights for the 3D Knowledge Graph.

### 5. On-Page Content Auditing, Louvain Topic Clustering and Viewport Containment

Powered by [`src/lib/onpage-keyword-service.ts`](./src/lib/onpage-keyword-service.ts), [`src/studio/onpage-graph.ts`](./src/studio/onpage-graph.ts), [`src/studio/onpage-view.ts`](./src/studio/onpage-view.ts) and [`src/studio/graph-bounds.ts`](./src/studio/graph-bounds.ts):
- **Lexical Analysis and Scoring (`analyseOnPage`)**: Strips navigation chrome to isolate editorial blocks, applies optional `porter2()` stemming, scores terms against a `19,846`-word English Zipf IDF reference (`idfOf`), measures readability and `movingTTR()` variety and computes composite scores (`Content 40%`, `On-Page 35%`, `Target 25%`) alongside SERP preview checks.
- **Modularity Graph (`louvainClusters`) and Gap Benchmarking (`compareOnPageSources`)**: Builds Ochiai co-occurrence similarity matrices (`10` to `60` configurable nodes), partitions terms into topic communities, extracts sentence matches via `concordance()` and identifies competitor topic and named-entity gaps.
- **Viewport Framing and Interaction Geometry (`src/studio/graph-bounds.ts`)**: `fitCamera3dToViewport()` and `clampPanCamera3d()` bound 3D focus transitions and pan gestures inside safe HUD insets down to `GRAPH_3D_MIN_READABLE_ZOOM` (`0.58`), whilst `compute2dContainmentWorldBox()` and `ensureNodeInViewport2D()` constrain the 2D Louvain Knowledge Graph simulation, mouse-wheel zoom and screen-space node dragging so interactive selections stay inside the viewport unless density overflows a readable scale.

### 6. Browser-Direct Lighthouse Execution and Local LHR Ingestion

Implemented in [`src/lib/lighthouse-service.ts`](./src/lib/lighthouse-service.ts) and [`src/studio/lighthouse-view.ts`](./src/studio/lighthouse-view.ts) (with DOM builders in [`src/studio/lighthouse-sections.ts`](./src/studio/lighthouse-sections.ts)):
- **Direct Client Execution**: `callPageSpeed()` queries `https://www.googleapis.com/pagespeedonline/v5/runPagespeed` directly from the browser across all four Lighthouse categories (`performance`, `accessibility`, `best-practices` and `seo`) with a `90s` timeout (`PSI_TIMEOUT_MS`), preventing serverless function timeout or LHR JSON response size truncation.
- **Session Cache and LHR Import**: Retains the latest `6` Lighthouse results in memory per session (`LH_CACHE_LIMIT`), parses local `.lhr.json` CLI/DevTools reports via `parseImportedLhrJson()` and sanitises Markdown links inside audit descriptions through `renderLhDescriptionHtml()`.

### 7. Stack Pack Detection Engine and Heuristic Corpus Scanning

[`src/lib/lighthouse-stack-packs.ts`](./src/lib/lighthouse-stack-packs.ts) and [`src/lib/lighthouse-stack-packs-data.ts`](./src/lib/lighthouse-stack-packs-data.ts) power platform-specific recommendations:
- **15 Bundled Packs**: Includes `amp`, `angular`, `drupal`, `ezoic`, `gatsby`, `joomla`, `magento`, `next.js`, `nitropack`, `nuxt`, `octobercms`, `react`, `wix`, `wordpress` and `wp-rocket` with bundled SVG icons validated via `isSafeStackIconUri()` (`data:image/svg+xml` / PNG / JPEG / WebP only).
- **Resolution Precedence**: `resolveLighthouseStackPacks(lhr, overridePackId)` checks explicit manual selection first, then hydrates native `lhr.stackPacks` and finally scans up to `40,000` characters per audit item table (`collectLhrCorpus`) against deterministic asset/URL regex rules (`HEURISTIC_RULES`).
- **Grouped Audit Mapping**: `summarizeStackPackGuidance(lhr, packs)` partitions rules into **actionable** (`score === null || score < 0.9`, ordered worst-first), **passed** and **reference** playbook tips so users see immediate fixes alongside the complete platform catalogue.

### 8. Stateless Proxy Telemetry (Bing, seodata.dev, CrUX and Jina AI)

Runtime requests for third-party APIs that require server-side CORS brokering route through a single request dispatcher shared by [`vite.config.ts`](./vite.config.ts), [`server.mjs`](./server.mjs) (via [`src/lib/node-bridge.ts`](./src/lib/node-bridge.ts)) and [`netlify/functions/analyze.mts`](./netlify/functions/analyze.mts):
- **Client Keys**: Stored in `localStorage` under `ps_api_keys_v1` via [`src/lib/api-keys.ts`](./src/lib/api-keys.ts).
- **Microsoft Bing (`src/lib/api-handler.ts`, `src/lib/bing-service.ts`)**: Proxies `GetKeywordStats` or Azure Cognitive Services with mandatory `Source: Microsoft Bing API` attribution.
- **seodata.dev (`src/lib/seodata-handler.ts`, `src/lib/seodata-service.ts`)**: Dispatches country-targeted requests to `api.seodata.dev/v1/keyword` with Bearer auth or optional anonymous free tier, tagged `Source: seodata.dev API`.
- **Google CrUX (`src/lib/crux-handler.ts`, `src/lib/crux-service.ts`)**: Queries 28-day field records and 40-week historical timeseries, omitting `form_factors` automatically when filtered to a single form factor and returning `canFallbackToOrigin: true` on URL `404` responses.
- **Jina AI Reader, Search and Classifier (`/api/jina`, `/api/jina-search` and `/api/jina-classify`)**: Runs `validateSafeUrl()` SSRF checks before forwarding to `r.jina.ai` or `s.jina.ai`, chunks batch classification into `64`-item requests against `api.jina.ai/v1/classify` and `api.jina.ai/v1/embeddings` and keeps `Content-Security-Policy` free of third-party hosts.
- **Multi-LLM Proxy (`/api/llm`, `src/lib/llm-handler.ts`, `src/lib/llm-service.ts`)**: Proxies prompt execution, key tests and exact token counts to **Claude**, **OpenAI**, **DeepSeek** and **Kimi** statelessly using the user's browser-stored API key.

### 9. Client-Side JSON Grid Engine

[`src/lib/json-tools.ts`](./src/lib/json-tools.ts) and [`src/lib/json-grid.ts`](./src/lib/json-grid.ts) implement a dependency-free recursive lossless JSON parser (`LosslessNumber` preserving >53-bit integers) and structured grid renderer:
- **`measureColumnSizing()`**: Samples up to `100` rows per column and assigns semantic column classes (`jg-col-compact`, `jg-col-text`, `jg-col-wide` and `jg-col-nested`) inside `.jg-table-scroll` containers to prevent squeezed text wrapping.
- **Formula-Safe CSV Export**: Neutralises spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t` and `\r`) and outputs UTF-8 BOM CSV files.

---

## API Reference and Code Examples

### Analyse Endpoint (`/api/page-structure/analyze`)

Scrapes a public URL (with SSRF checks) or parses supplied HTML and returns the full structural JSON payload.

```bash
curl -X POST "https://your-domain.com/api/page-structure/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://example.com/technical-seo-guide",
    "html": ""
  }'
```

### Search Volume Endpoint (`/api/keywords/volume`)

Stateless proxy supporting both `"provider": "bing"` and `"provider": "seodata"`.

```bash
# seodata.dev monthly volume, CPC and competition
curl -X POST "https://your-domain.com/api/keywords/volume" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "batch",
    "provider": "seodata",
    "apiKey": "sd_live_YOUR_SEODATA_KEY",
    "country": "gb",
    "keywords": ["technical seo architecture", "crawl budget"]
  }'
```

### Chrome UX Report Endpoint (`/api/crux`)

Stateless CrUX v1 and History API proxy.

```bash
curl -X POST "https://your-domain.com/api/crux" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "query",
    "apiKey": "AIzaSyYOUR_GOOGLE_CRUX_KEY",
    "target": "https://example.com/technical-seo-guide",
    "scope": "url",
    "formFactor": "PHONE",
    "includeHistory": true
  }'
```

### Programmatic TypeScript Integration

Run both the semantic structure analyser and the Lighthouse Stack Packs engine directly in Node or CI quality gates:

```typescript
import { PageStructureAnalyzer } from './src/lib/analyzer';
import {
  resolveLighthouseStackPacks,
  summarizeStackPackGuidance,
} from './src/lib/lighthouse-stack-packs';
import { getTestLighthouseData } from './src/lib/test-data';

const html = `
<!doctype html>
<html lang="en-GB">
  <head>
    <title>Technical SEO Guide | Core Web Vitals Optimisation</title>
    <meta name="description" content="Improve crawlability, heading structure and Core Web Vitals." />
  </head>
  <body>
    <h1>Technical SEO Guide</h1>
    <p>Technical SEO improves crawlability, heading structure and Core Web Vitals.</p>
    <h2>Optimising Core Web Vitals</h2>
    <p>Focus on Largest Contentful Paint, Interaction to Next Paint and Cumulative Layout Shift.</p>
  </body>
</html>`;

const result = new PageStructureAnalyzer('https://example.co.uk/guide', html).analyze();
console.log('Main topic:', result.main_topic?.keyword);
console.log('Sections:', result.sections.filter((s) => s.level > 0).map((s) => `${s.tag}: ${s.alignment}/100`));

// Resolve Stack Packs from a Lighthouse report or offline multi-build preset
const lhr = getTestLighthouseData('wordpress-rocket').lighthouseResult!;
const activePacks = resolveLighthouseStackPacks(lhr, 'auto');
const summary = summarizeStackPackGuidance(lhr, activePacks);

console.log('Detected stacks:', activePacks.map((p) => `${p.title} (${p.source})`));
console.log('Actionable stack fixes:', summary.actionable.length);
```

---

## Security, Content Security Policy and SSRF Defence

Security invariants are verified automatically by unit tests ([`ssrf.test.ts`](./src/lib/__tests__/ssrf.test.ts), [`security-headers.test.ts`](./src/lib/__tests__/security-headers.test.ts) and [`html-url.test.ts`](./src/lib/__tests__/html-url.test.ts)):

1. **Synchronised CSP and Security Headers**: [`src/lib/security-headers.ts`](./src/lib/security-headers.ts) and [`netlify.toml`](./netlify.toml) enforce identical headers across Netlify, Vite dev and standalone Node:
   - `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://www.googleapis.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`
   - `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
2. **DNS-Pinned SSRF Guard (`src/lib/safe-fetch.ts`)**: `createPinnedLookup()` resolves target hostnames before connection, rejects loopback (`127.0.0.0/8`, `::1`), RFC1918 private ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`) and IPv4-mapped IPv6 addresses (`::ffff:0:0/96`), pins the resolved public IP against DNS rebinding at socket connect time, validates every HTTP redirect hop and caps requests with `8s` timeouts and `5 MB` payload limits.
3. **Request Body Cap (`src/lib/node-bridge.ts`)**: Rejects API request bodies exceeding `2 MB` (`MAX_REQUEST_BYTES`) with HTTP `413`.
4. **URL and Markdown Sanitisation (`src/lib/html.ts`, `src/lib/url.ts`)**: Neutralises `javascript:` / unsafe URI schemes inside Lighthouse report Markdown links, SVG stack icon data URIs (`isSafeStackIconUri`) and rendered DOM snippets.

---

## Getting Started and Offline Development

### Prerequisites

- Node.js 20.19.0 or higher (recommended LTS `v22+`)
- npm 9.0.0 or higher

### Local Installation

```bash
git clone https://github.com/alaric-visi/semantic-page-structure.git
cd semantic-page-structure
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. All `/api/*` routes run inside the Vite dev middleware without requiring Netlify CLI.

### Developing Offline and Route Deep Links

You can build and test the complete UI without external network requests or API keys:

1. Click **Instant Sample HTML** on the homepage to parse built-in sample HTML alongside automatic CrUX and Lighthouse sample telemetry, or click **Load Test Data** in the sidebar to hydrate all panels immediately from [`src/lib/test-data.ts`](./src/lib/test-data.ts).
2. Open any tool directly via its clean URL path (or append query parameters for repeatable offline testing):
   - `/` (New Analysis), `/overview`, `/on-page-analysis`, `/knowledge-graph`, `/keywords`, `/ux-report`, `/lighthouse`, `/datalayer`, `/text-outline`, `/audit-report`, `/research/llm-search`, `/research/intent-classifier`, `/writing/markdown-editor`, `/integrations` and `/methodology`.
   - Append `?test=1` to any workspace URL (for example `/overview?test=1` or `/lighthouse?test=1&lhBuild=wordpress-rocket`) to load offline test data immediately.
   - `/research/llm-search?demo=1` opens **LLM Search** with offline test data loaded; `/research/intent-classifier?demo=1` opens **Intent Classifier** with the Search Intent demo preset loaded.
   - `&mode=structure&layout=tree&cooc=1&labels=1` preconfigures the Knowledge Graph; `&textFormat=json&jsonView=grid` opens **JSON Grid View**; `&textFormat=jina&jinaWrapper=chunks` opens **Jina Chunks (JSONL)** directly.

### Running the Test Suite

22 Vitest test suites (`130` tests) validate HTML parsing, URL sanitisation, multi-zone keyword scoring, On-Page Analysis (Louvain clustering, Ochiai links, Porter2 stemming and concordance), 2D/3D graph viewport containment (`graph-bounds.test.ts`), tool URL routing (`routes.test.ts`), DataLayer & Structured Data auditing (`datalayer.test.ts`), Markdown Editor rendering, cleanup and HTML export (`markdown-editor.test.ts`), Jina Reader header building, chunk packing, formatting and SSRF protection (`jina.test.ts`), Jina LLM Search (`jina-search.test.ts`), Jina Fetch Studio Myers diffs, ZIP archiving, quality checks and LLM prompt composition (`fetch-studio.test.ts`), Jina Intent Classifier scoring, evaluation and batch validation (`jina-classifier.test.ts`), SSRF DNS pinning, HTTP size caps, client API key storage, Bing/`seodata.dev`/CrUX/Lighthouse handlers, Stack Pack resolution across all 8 multi-build presets, JSON Grid utilities, security header parity and offline test fixtures:

```bash
npm test
```

---

## Production Deployment

### Deploying to Netlify

1. Push the repository to GitHub.
2. Create a Netlify site connected to the repository.
3. Netlify runs `npm run build` and serves `dist/` alongside [`netlify/functions/analyze.mts`](./netlify/functions/analyze.mts) per [`netlify.toml`](./netlify.toml).

### Deploying to a Node Server or Container

```bash
npm install
npm run build
PORT=8765 npm start
```

[`server.mjs`](./server.mjs) serves the built bundle from `dist/` with security headers from [`src/lib/security-headers.ts`](./src/lib/security-headers.ts) and routes `/api/*` through [`src/lib/node-bridge.ts`](./src/lib/node-bridge.ts).

---

## Technical SEO Use Cases

- **On-Page Lexical, SERP and Competitor Gap Audits**: Benchmark target keywords, readability, seven-zone placement coverage, Louvain topic co-occurrence clusters and competitor missing entities from a single workspace.
- **Heading Alignment and Content Gap Audits**: Pinpoint broad `H2` and `H3` headings undermined by thin or off-topic copy.
- **Stack-Aware Speed Remediation**: Translate generic Lighthouse opportunities into concrete WordPress, WP Rocket, Next.js, React, Angular, Drupal, NitroPack, Magento or Nuxt fixes.
- **Content Pruning and Cannibalisation Review**: Compare entity focus and primary/secondary topic distribution across competing pages.
- **Brief Engineering and Stakeholder Reporting**: Export plain-text outlines, lossless JSON Grid tables, Markdown diagnostics, LLM prompts, batch `.zip` archives and print-ready PDF audit reports combining semantic structure, search volume, CrUX and Lighthouse data.
- **Standalone SERP Research and Zero-Shot Intent Classification**: Run token-budgeted web research in **LLM Search** and classify titles, meta descriptions, headings, keywords or SERP snippets across search intent and funnel stages in **Intent Classifier**.

---

## Licence

Distributed under the MIT Licence. See `LICENSE` for further details.
