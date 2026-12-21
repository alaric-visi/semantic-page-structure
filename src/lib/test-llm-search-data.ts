/**
 * Standalone offline test fixtures for RESEARCH -> LLM Search (`s.jina.ai`).
 * Gives users immediate realistic sources with boilerplate noise to test
 * cleanup, source curation, token caps and Markdown/XML/JSON output builders
 * without entering a Jina API key or running a URL scan first.
 */

import { JINA_SEARCH_CITATION, type LlmSearchResult } from './jina-search-service';

export interface LlmSearchFixtureMeta {
  id: string;
  label: string;
  query: string;
}

export const LLM_SEARCH_FIXTURES: ReadonlyArray<LlmSearchFixtureMeta> = [
  {
    id: 'cwv-inp',
    label: 'Core Web Vitals & INP',
    query: 'Interaction to Next Paint (INP) optimisation techniques',
  },
  {
    id: 'mcp',
    label: 'Model Context Protocol (MCP)',
    query: 'Model Context Protocol server architecture and security',
  },
  {
    id: 'tech-seo',
    label: 'Technical SEO & AI Search',
    query: 'semantic HTML heading hierarchy passage ranking',
  },
];

const FIXTURE_DATA: Record<string, LlmSearchResult> = {
  'cwv-inp': {
    ok: true,
    mode: 'search',
    query: 'Interaction to Next Paint (INP) optimisation techniques',
    sites: [],
    fetchedAt: '2026-12-20T12:00:00.000Z',
    latencyMs: 310,
    citation: JINA_SEARCH_CITATION,
    isMock: true,
    sources: [
      {
        id: 's-1',
        title: 'Optimize Interaction to Next Paint — web.dev',
        url: 'https://web.dev/articles/optimize-inp',
        domain: 'web.dev',
        description: 'Official Google guidance on diagnosing and reducing INP input delay, processing time and presentation delay.',
        included: true,
        content: [
          'Skip to main content',
          '[Home](https://web.dev/)',
          '[Learn](https://web.dev/learn)',
          '[Blog](https://web.dev/blog)',
          '[Patterns](https://web.dev/patterns)',
          '',
          '# Optimize Interaction to Next Paint',
          '',
          'INP assesses page responsiveness across all click, tap and keyboard interactions. A good INP score is **200 milliseconds or less** at the 75th percentile.',
          '',
          '## Break up long tasks',
          '',
          'Long JavaScript tasks block the main thread and delay event handlers. Yield control periodically using `scheduler.yield()` or `setTimeout` so the browser can paint urgent feedback.',
          '',
          '```js',
          'async function saveBatch(items) {',
          '  for (const item of items) {',
          '    processItem(item);',
          '    if (navigator.scheduling?.isInputPending()) {',
          '      await new Promise((r) => setTimeout(r, 0));',
          '    }',
          '  }',
          '}',
          '```',
          '',
          '![INP breakdown timeline](https://web.dev/static/inp-phases.png)',
          '',
          '## Reduce DOM size and layout thrashing',
          '',
          'Avoid reading layout properties immediately after mutating styles across thousands of nodes. Keep DOM depth shallow and defer offscreen rendering with `content-visibility: auto`.',
          '',
          'Was this page helpful?',
          'Back to top',
        ].join('\n'),
      },
      {
        id: 's-2',
        title: 'Chrome UX Report (CrUX) INP Field Diagnostics',
        url: 'https://developer.chrome.com/docs/crux/inp',
        domain: 'developer.chrome.com',
        description: 'How CrUX aggregates real-user INP distributions across phone and desktop origins.',
        included: true,
        content: [
          '# CrUX INP Field Diagnostics',
          '',
          'Real-user INP telemetry reflects device CPU diversity, third-party tag contention and hydration bursts that lab Lighthouse runs only approximate with TBT.',
          '',
          '## Comparing Mobile vs Desktop',
          '',
          'Mobile devices frequently show 2x to 4x higher processing duration than desktop machines. Prioritise event-handler profiling on 4x CPU throttling before optimising fast desktop builds.',
          '',
          'Cookie settings',
          'Privacy policy',
        ].join('\n'),
      },
      {
        id: 's-3',
        title: 'Third-Party Script Impact on Responsiveness',
        url: 'https://example.co.uk/guides/third-party-inp',
        domain: 'example.co.uk',
        description: 'Practical tactics for deferring analytics, chat widgets and consent scripts off the critical path.',
        included: true,
        content: [
          '# Third-Party Script Impact on Responsiveness',
          '',
          'Tag managers routinely attach capturing listeners to `document` and `window`, running synchronously on every click. Audit listener cost using Chrome DevTools Performance traces.',
          '',
          '## Recommended mitigation checklist',
          '',
          '- Load non-essential widgets after `requestIdleCallback` or user interaction.',
          '- Replace heavy DOM-polling libraries with native `IntersectionObserver`.',
          '- Remove redundant A/B testing snippets running in `<head>`.',
          '',
          'Subscribe to our newsletter',
        ].join('\n'),
      },
    ],
  },
  mcp: {
    ok: true,
    mode: 'search',
    query: 'Model Context Protocol server architecture and security',
    sites: [],
    fetchedAt: '2026-12-20T12:00:00.000Z',
    latencyMs: 280,
    citation: JINA_SEARCH_CITATION,
    isMock: true,
    sources: [
      {
        id: 's-1',
        title: 'Model Context Protocol Architecture Overview',
        url: 'https://modelcontextprotocol.io/docs/concepts/architecture',
        domain: 'modelcontextprotocol.io',
        included: true,
        content: [
          '# Model Context Protocol Architecture',
          '',
          'MCP follows a host-client-server topology where the AI host manages one stateful client connection per server over stdio or Streamable HTTP.',
          '',
          '## Core Primitives',
          '',
          '- **Tools**: Executable actions exposed with JSON Schema parameters.',
          '- **Resources**: Read-only URI-addressed context documents.',
          '- **Prompts**: Reusable workflow templates supplied to the host UI.',
          '',
          'Accept all cookies',
        ].join('\n'),
      },
      {
        id: 's-2',
        title: 'Hardening MCP Tool Servers Against Prompt Injection & SSRF',
        url: 'https://example.co.uk/security/mcp-hardening',
        domain: 'example.co.uk',
        included: true,
        content: [
          '# Hardening MCP Tool Servers',
          '',
          'Treat every external tool output as untrusted data. Enforce strict schema validation, DNS-pinned SSRF checks for outbound HTTP fetches and least-privilege credentials scoped per integration.',
          '',
          '```ts',
          'export function validateTarget(rawUrl: string): URL {',
          '  const u = new URL(rawUrl);',
          '  if (u.protocol !== "https:") throw new Error("HTTPS required");',
          '  return u;',
          '}',
          '```',
        ].join('\n'),
      },
    ],
  },
  'tech-seo': {
    ok: true,
    mode: 'search',
    query: 'semantic HTML heading hierarchy passage ranking',
    sites: [],
    fetchedAt: '2026-12-20T12:00:00.000Z',
    latencyMs: 295,
    citation: JINA_SEARCH_CITATION,
    isMock: true,
    sources: [
      {
        id: 's-1',
        title: 'Semantic Heading Trees & Passage Indexing Signals',
        url: 'https://example.co.uk/guides/semantic-heading-trees',
        domain: 'example.co.uk',
        included: true,
        content: [
          '# Semantic Heading Trees & Passage Indexing',
          '',
          'Search engines segment long-form pages along `H2` and `H3` heading boundaries to evaluate whether an individual passage answers a specific sub-query completely.',
          '',
          '## Writing high-alignment subheadings',
          '',
          'Include concrete entity nouns rather than generic labels like "Overview" or "Details". Ensure the paragraphs immediately following each heading reinforce those terms naturally.',
          '',
          'Back to top',
        ].join('\n'),
      },
      {
        id: 's-2',
        title: 'Structured Content Extraction for AI Search Agents',
        url: 'https://example.co.uk/guides/ai-search-extraction',
        domain: 'example.co.uk',
        included: true,
        content: [
          '# Structured Content Extraction for AI Search Agents',
          '',
          'Both traditional crawlers and LLM retrieval agents strip `<nav>`, `<footer>` and cookie banners before chunking editorial copy by heading depth. Clean HTML markup directly improves citation accuracy and snippet selection.',
        ].join('\n'),
      },
    ],
  },
};

export function getTestLlmSearchResult(fixtureId = 'cwv-inp'): LlmSearchResult {
  const src = FIXTURE_DATA[fixtureId] || FIXTURE_DATA['cwv-inp'];
  return JSON.parse(JSON.stringify(src)) as LlmSearchResult;
}
