import { getTestDataLayerAudit } from './test-datalayer-data';
import type { AnalysisResult, OnPageScrapeSource } from './types';
import type { CruxApiResponse } from './crux-service';
import type { LighthouseReportResponse } from './lighthouse-service';
import { JINA_CITATION, type JinaExtractResult } from './jina-service';

/**
 * Rich, self-contained synthetic page analysis fixture for local frontend
 * development without requiring Netlify Functions or live network requests.
 *
 * Developers can edit this file directly to test different heading hierarchies,
 * topic clusters, score bands, and edge cases in the UI.
 */
export const TEST_ANALYSIS_DATA: AnalysisResult = {
  url: 'https://example.co.uk/guides/technical-seo-architecture',
  requested_url: 'https://example.co.uk/guides/technical-seo-architecture',
  http_status: 200,
  analyzed_at: '2026-12-14T02:45:00+00:00',
  meta: {
    title: 'Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
    title_length: 76,
    description:
      'A practical engineering guide to technical SEO architecture, covering semantic HTML hierarchy, crawl budget optimisation, structured data, and Core Web Vitals.',
    description_length: 162,
    canonical: 'https://example.co.uk/guides/technical-seo-architecture',
    robots: 'index, follow',
    lang: 'en-GB',
    h1s: ['Technical SEO Architecture for Modern Search Engines'],
    word_count: 2480,
    heading_counts: {
      h1: 1,
      h2: 5,
      h3: 6,
      h4: 0,
      h5: 0,
      h6: 0,
    },
    images: 9,
    images_missing_alt: 2,
    internal_links: 24,
    external_links: 8,
  },
  main_topic: {
    id: 'technical seo architecture',
    keyword: 'technical seo architecture',
  },
  keywords: [
    {
      id: 'technical seo architecture',
      keyword: 'technical seo architecture',
      relevance: 100,
      tier: 'Primary',
      rank: 1,
      words: 3,
      frequency: 19,
      body_count: 15,
      density: 1.81,
      in_title: true,
      in_meta: true,
      in_url: true,
      in_h1: true,
      h2_count: 2,
      h3_count: 1,
      heading_count: 4,
      alt_count: 2,
      emphasis_count: 3,
      anchor_count: 1,
      section_count: 7,
      first_position: 1.8,
      raw_score: 142.4,
      cluster: 'Main topic',
    },
    {
      id: 'heading hierarchy',
      keyword: 'heading hierarchy',
      relevance: 84.5,
      tier: 'Primary',
      rank: 2,
      words: 2,
      frequency: 16,
      body_count: 13,
      density: 1.05,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 2,
      h3_count: 1,
      heading_count: 3,
      alt_count: 1,
      emphasis_count: 2,
      anchor_count: 2,
      section_count: 5,
      first_position: 5.4,
      raw_score: 101.7,
      cluster: 'Semantic Structure',
    },
    {
      id: 'crawl budget',
      keyword: 'crawl budget',
      relevance: 79.2,
      tier: 'Primary',
      rank: 3,
      words: 2,
      frequency: 14,
      body_count: 12,
      density: 0.97,
      in_title: false,
      in_meta: true,
      in_url: false,
      in_h1: false,
      h2_count: 1,
      h3_count: 1,
      heading_count: 2,
      alt_count: 0,
      emphasis_count: 2,
      anchor_count: 1,
      section_count: 4,
      first_position: 18.2,
      raw_score: 89.3,
      cluster: 'Crawlability',
    },
    {
      id: 'core web vitals',
      keyword: 'core web vitals',
      relevance: 76.8,
      tier: 'Primary',
      rank: 4,
      words: 3,
      frequency: 11,
      body_count: 9,
      density: 1.09,
      in_title: true,
      in_meta: true,
      in_url: false,
      in_h1: false,
      h2_count: 1,
      h3_count: 1,
      heading_count: 2,
      alt_count: 1,
      emphasis_count: 1,
      anchor_count: 1,
      section_count: 4,
      first_position: 42.5,
      raw_score: 84.0,
      cluster: 'Page Performance',
    },
    {
      id: 'internal linking',
      keyword: 'internal linking',
      relevance: 71.4,
      tier: 'Primary',
      rank: 5,
      words: 2,
      frequency: 12,
      body_count: 10,
      density: 0.81,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 1,
      h3_count: 1,
      heading_count: 2,
      alt_count: 0,
      emphasis_count: 2,
      anchor_count: 4,
      section_count: 5,
      first_position: 24.0,
      raw_score: 72.6,
      cluster: 'Site Graph',
    },
    {
      id: 'structured data',
      keyword: 'structured data',
      relevance: 67.1,
      tier: 'Primary',
      rank: 6,
      words: 2,
      frequency: 10,
      body_count: 8,
      density: 0.65,
      in_title: false,
      in_meta: true,
      in_url: false,
      in_h1: false,
      h2_count: 1,
      h3_count: 1,
      heading_count: 2,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 2,
      section_count: 3,
      first_position: 61.3,
      raw_score: 64.1,
      cluster: 'Schema & Entities',
    },
    {
      id: 'semantic html',
      keyword: 'semantic html',
      relevance: 62.3,
      tier: 'Secondary',
      rank: 7,
      words: 2,
      frequency: 9,
      body_count: 8,
      density: 0.65,
      in_title: false,
      in_meta: true,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 1,
      emphasis_count: 2,
      anchor_count: 1,
      section_count: 4,
      first_position: 7.5,
      raw_score: 55.3,
      cluster: 'Semantic Structure',
    },
    {
      id: 'topic clusters',
      keyword: 'topic clusters',
      relevance: 58.9,
      tier: 'Secondary',
      rank: 8,
      words: 2,
      frequency: 9,
      body_count: 8,
      density: 0.65,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 1,
      emphasis_count: 1,
      anchor_count: 2,
      section_count: 4,
      first_position: 11.2,
      raw_score: 49.4,
      cluster: 'Semantic Structure',
    },
    {
      id: 'xml sitemaps',
      keyword: 'xml sitemaps',
      relevance: 54.2,
      tier: 'Secondary',
      rank: 9,
      words: 2,
      frequency: 7,
      body_count: 6,
      density: 0.48,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 1,
      section_count: 2,
      first_position: 22.8,
      raw_score: 41.8,
      cluster: 'Crawlability',
    },
    {
      id: 'canonical tags',
      keyword: 'canonical tags',
      relevance: 51.0,
      tier: 'Secondary',
      rank: 10,
      words: 2,
      frequency: 7,
      body_count: 6,
      density: 0.48,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 1,
      section_count: 3,
      first_position: 29.4,
      raw_score: 37.0,
      cluster: 'Crawlability',
    },
    {
      id: 'largest contentful paint',
      keyword: 'largest contentful paint',
      relevance: 48.6,
      tier: 'Secondary',
      rank: 11,
      words: 3,
      frequency: 5,
      body_count: 4,
      density: 0.48,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 0,
      section_count: 2,
      first_position: 47.0,
      raw_score: 33.6,
      cluster: 'Page Performance',
    },
    {
      id: 'anchor text',
      keyword: 'anchor text',
      relevance: 46.1,
      tier: 'Secondary',
      rank: 12,
      words: 2,
      frequency: 6,
      body_count: 6,
      density: 0.48,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 2,
      anchor_count: 2,
      section_count: 3,
      first_position: 34.5,
      raw_score: 30.2,
      cluster: 'Site Graph',
    },
    {
      id: 'json-ld schema',
      keyword: 'json-ld schema',
      relevance: 42.5,
      tier: 'Supporting',
      rank: 13,
      words: 2,
      frequency: 5,
      body_count: 4,
      density: 0.32,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 1,
      heading_count: 1,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 0,
      section_count: 2,
      first_position: 65.1,
      raw_score: 25.7,
      cluster: 'Schema & Entities',
    },
    {
      id: 'crawl depth',
      keyword: 'crawl depth',
      relevance: 39.8,
      tier: 'Supporting',
      rank: 14,
      words: 2,
      frequency: 5,
      body_count: 5,
      density: 0.40,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 1,
      section_count: 3,
      first_position: 26.2,
      raw_score: 22.5,
      cluster: 'Site Graph',
    },
    {
      id: 'robots txt',
      keyword: 'robots.txt',
      relevance: 36.4,
      tier: 'Supporting',
      rank: 15,
      words: 1,
      frequency: 6,
      body_count: 6,
      density: 0.24,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 0,
      section_count: 2,
      first_position: 20.1,
      raw_score: 18.8,
      cluster: 'Crawlability',
    },
    {
      id: 'orphan pages',
      keyword: 'orphan pages',
      relevance: 33.7,
      tier: 'Supporting',
      rank: 16,
      words: 2,
      frequency: 4,
      body_count: 4,
      density: 0.32,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 1,
      anchor_count: 1,
      section_count: 2,
      first_position: 36.8,
      raw_score: 16.2,
      cluster: 'Site Graph',
    },
    {
      id: 'entity relationships',
      keyword: 'entity relationships',
      relevance: 31.2,
      tier: 'Supporting',
      rank: 17,
      words: 2,
      frequency: 4,
      body_count: 4,
      density: 0.32,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 1,
      section_count: 2,
      first_position: 69.0,
      raw_score: 13.9,
      cluster: 'Schema & Entities',
    },
    {
      id: 'server response time',
      keyword: 'server response time',
      relevance: 28.4,
      tier: 'Supporting',
      rank: 18,
      words: 3,
      frequency: 3,
      body_count: 3,
      density: 0.36,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 0,
      section_count: 2,
      first_position: 52.1,
      raw_score: 11.5,
      cluster: 'Page Performance',
    },
    {
      id: 'log file analysis',
      keyword: 'log file analysis',
      relevance: 23.8,
      tier: 'Long-tail',
      rank: 19,
      words: 3,
      frequency: 3,
      body_count: 3,
      density: 0.36,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 0,
      section_count: 1,
      first_position: 27.9,
      raw_score: 8.1,
      cluster: 'Crawlability',
    },
    {
      id: 'render blocking scripts',
      keyword: 'render blocking scripts',
      relevance: 21.5,
      tier: 'Long-tail',
      rank: 20,
      words: 3,
      frequency: 2,
      body_count: 2,
      density: 0.24,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 0,
      section_count: 1,
      first_position: 54.0,
      raw_score: 6.6,
      cluster: 'Page Performance',
    },
    {
      id: 'heading depth',
      keyword: 'heading depth',
      relevance: 19.2,
      tier: 'Long-tail',
      rank: 21,
      words: 2,
      frequency: 3,
      body_count: 3,
      density: 0.24,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 0,
      section_count: 2,
      first_position: 14.3,
      raw_score: 5.2,
      cluster: 'Semantic Structure',
    },
    {
      id: 'knowledge graph mapping',
      keyword: 'knowledge graph mapping',
      relevance: 17.0,
      tier: 'Long-tail',
      rank: 22,
      words: 3,
      frequency: 2,
      body_count: 2,
      density: 0.24,
      in_title: false,
      in_meta: false,
      in_url: false,
      in_h1: false,
      h2_count: 0,
      h3_count: 0,
      heading_count: 0,
      alt_count: 0,
      emphasis_count: 0,
      anchor_count: 0,
      section_count: 1,
      first_position: 73.4,
      raw_score: 4.1,
      cluster: 'Other terms',
    },
  ],
  sections: [
    {
      id: 0,
      level: 0,
      tag: 'document',
      heading:
        'Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
      parent: null,
      children: [1],
      word_count: 0,
      cumulative_word_count: 2480,
      heading_keywords: [
        {
          id: 'technical seo architecture',
          keyword: 'technical seo architecture',
          relevance: 100,
          copy_mentions: 15,
        },
        {
          id: 'core web vitals',
          keyword: 'core web vitals',
          relevance: 76.8,
          copy_mentions: 9,
        },
      ],
      supporting_keywords: [],
      alignment: null,
      alignment_label: null,
      notes: [],
      excerpt: '',
    },
    {
      id: 1,
      level: 1,
      tag: 'h1',
      heading: 'Technical SEO Architecture for Modern Search Engines',
      parent: 0,
      children: [2, 4, 6, 8, 10],
      word_count: 185,
      cumulative_word_count: 2480,
      heading_keywords: [
        {
          id: 'technical seo architecture',
          keyword: 'technical seo architecture',
          relevance: 100,
          copy_mentions: 15,
        },
      ],
      supporting_keywords: [
        {
          id: 'heading hierarchy',
          keyword: 'heading hierarchy',
          support: 88,
          mentions: 13,
          relevance: 84.5,
          related_to_heading: true,
        },
        {
          id: 'crawl budget',
          keyword: 'crawl budget',
          support: 79,
          mentions: 12,
          relevance: 79.2,
          related_to_heading: false,
        },
      ],
      alignment: 89,
      alignment_label: 'Strong',
      notes: [],
      excerpt:
        'Effective technical SEO architecture aligns machine readability with clear human information hierarchy so search crawlers can discover, parse, and rank key topics without friction.',
    },
    {
      id: 2,
      level: 2,
      tag: 'h2',
      heading: 'Semantic HTML & Heading Hierarchy',
      parent: 1,
      children: [3],
      word_count: 340,
      cumulative_word_count: 540,
      heading_keywords: [
        {
          id: 'heading hierarchy',
          keyword: 'heading hierarchy',
          relevance: 84.5,
          copy_mentions: 8,
        },
        {
          id: 'semantic html',
          keyword: 'semantic html',
          relevance: 62.3,
          copy_mentions: 6,
        },
      ],
      supporting_keywords: [
        {
          id: 'topic clusters',
          keyword: 'topic clusters',
          support: 82,
          mentions: 6,
          relevance: 58.9,
          related_to_heading: true,
        },
        {
          id: 'heading depth',
          keyword: 'heading depth',
          support: 64,
          mentions: 3,
          relevance: 19.2,
          related_to_heading: true,
        },
      ],
      alignment: 86,
      alignment_label: 'Strong',
      notes: [],
      excerpt:
        'A clean heading hierarchy establishes parent-child topical relationships across sections while semantic HTML landmarks isolate boilerplate navigation from primary content.',
    },
    {
      id: 3,
      level: 3,
      tag: 'h3',
      heading: 'Structuring Topic Clusters Beneath Subheadings',
      parent: 2,
      children: [],
      word_count: 200,
      cumulative_word_count: 200,
      heading_keywords: [
        {
          id: 'topic clusters',
          keyword: 'topic clusters',
          relevance: 58.9,
          copy_mentions: 5,
        },
      ],
      supporting_keywords: [
        {
          id: 'heading hierarchy',
          keyword: 'heading hierarchy',
          support: 74,
          mentions: 4,
          relevance: 84.5,
          related_to_heading: true,
        },
      ],
      alignment: 78,
      alignment_label: 'Strong',
      notes: [],
      excerpt:
        'Grouping subheadings into coherent topic clusters helps passage-based ranking algorithms associate long-tail questions with your primary target entity.',
    },
    {
      id: 4,
      level: 2,
      tag: 'h2',
      heading: 'Crawl Budget Management & Indexation Signals',
      parent: 1,
      children: [5],
      word_count: 310,
      cumulative_word_count: 525,
      heading_keywords: [
        {
          id: 'crawl budget',
          keyword: 'crawl budget',
          relevance: 79.2,
          copy_mentions: 7,
        },
      ],
      supporting_keywords: [
        {
          id: 'xml sitemaps',
          keyword: 'xml sitemaps',
          support: 71,
          mentions: 5,
          relevance: 54.2,
          related_to_heading: true,
        },
        {
          id: 'robots txt',
          keyword: 'robots.txt',
          support: 66,
          mentions: 5,
          relevance: 36.4,
          related_to_heading: true,
        },
      ],
      alignment: 74,
      alignment_label: 'Strong',
      notes: [],
      excerpt:
        'Crawl budget waste typically stems from parameterised facet URLs, redirect chains, and soft 404 responses that pull crawler bandwidth away from commercial pages.',
    },
    {
      id: 5,
      level: 3,
      tag: 'h3',
      heading: 'Canonical Tags & XML Sitemaps Hygiene',
      parent: 4,
      children: [],
      word_count: 215,
      cumulative_word_count: 215,
      heading_keywords: [
        {
          id: 'canonical tags',
          keyword: 'canonical tags',
          relevance: 51.0,
          copy_mentions: 4,
        },
        {
          id: 'xml sitemaps',
          keyword: 'xml sitemaps',
          relevance: 54.2,
          copy_mentions: 4,
        },
      ],
      supporting_keywords: [
        {
          id: 'log file analysis',
          keyword: 'log file analysis',
          support: 58,
          mentions: 3,
          relevance: 23.8,
          related_to_heading: true,
        },
      ],
      alignment: 66,
      alignment_label: 'Moderate',
      notes: ['Mention XML sitemaps twice more to reinforce section coverage.'],
      excerpt:
        'Consistent self-referencing canonical tags alongside clean XML sitemaps prevent duplicate consolidation ambiguity across international variants.',
    },
    {
      id: 6,
      level: 2,
      tag: 'h2',
      heading: 'Internal Linking & Site Graph Distribution',
      parent: 1,
      children: [7],
      word_count: 290,
      cumulative_word_count: 460,
      heading_keywords: [
        {
          id: 'internal linking',
          keyword: 'internal linking',
          relevance: 71.4,
          copy_mentions: 6,
        },
      ],
      supporting_keywords: [
        {
          id: 'anchor text',
          keyword: 'anchor text',
          support: 72,
          mentions: 5,
          relevance: 46.1,
          related_to_heading: true,
        },
        {
          id: 'crawl depth',
          keyword: 'crawl depth',
          support: 61,
          mentions: 4,
          relevance: 39.8,
          related_to_heading: true,
        },
        {
          id: 'orphan pages',
          keyword: 'orphan pages',
          support: 55,
          mentions: 3,
          relevance: 33.7,
          related_to_heading: true,
        },
      ],
      alignment: 62,
      alignment_label: 'Moderate',
      notes: ['Section depth is solid, though internal linking anchor examples could be expanded.'],
      excerpt:
        'Strategic internal linking distributes PageRank to deep commercial URLs and surfaces orphan pages within three clicks of the homepage.',
    },
    {
      id: 7,
      level: 3,
      tag: 'h3',
      heading: 'Descriptive Anchor Text Strategy',
      parent: 6,
      children: [],
      word_count: 170,
      cumulative_word_count: 170,
      heading_keywords: [
        {
          id: 'anchor text',
          keyword: 'anchor text',
          relevance: 46.1,
          copy_mentions: 3,
        },
      ],
      supporting_keywords: [
        {
          id: 'internal linking',
          keyword: 'internal linking',
          support: 68,
          mentions: 4,
          relevance: 71.4,
          related_to_heading: true,
        },
      ],
      alignment: 59,
      alignment_label: 'Moderate',
      notes: [],
      excerpt:
        'Descriptive anchor text sends explicit contextual signals about the destination URL rather than relying on generic navigational labels.',
    },
    {
      id: 8,
      level: 2,
      tag: 'h2',
      heading: 'Core Web Vitals & Rendering Performance',
      parent: 1,
      children: [9],
      word_count: 255,
      cumulative_word_count: 420,
      heading_keywords: [
        {
          id: 'core web vitals',
          keyword: 'core web vitals',
          relevance: 76.8,
          copy_mentions: 5,
        },
      ],
      supporting_keywords: [
        {
          id: 'largest contentful paint',
          keyword: 'largest contentful paint',
          support: 63,
          mentions: 3,
          relevance: 48.6,
          related_to_heading: true,
        },
        {
          id: 'server response time',
          keyword: 'server response time',
          support: 52,
          mentions: 3,
          relevance: 28.4,
          related_to_heading: true,
        },
      ],
      alignment: 54,
      alignment_label: 'Moderate',
      notes: ['Consider adding concrete CLS and INP latency benchmarks.'],
      excerpt:
        'Optimising Core Web Vitals reduces layout shifts and improves Largest Contentful Paint by deferring non-critical render blocking scripts.',
    },
    {
      id: 9,
      level: 3,
      tag: 'h3',
      heading: 'Improving Largest Contentful Paint on Content Hubs',
      parent: 8,
      children: [],
      word_count: 165,
      cumulative_word_count: 165,
      heading_keywords: [
        {
          id: 'largest contentful paint',
          keyword: 'largest contentful paint',
          relevance: 48.6,
          copy_mentions: 2,
        },
      ],
      supporting_keywords: [
        {
          id: 'render blocking scripts',
          keyword: 'render blocking scripts',
          support: 49,
          mentions: 2,
          relevance: 21.5,
          related_to_heading: true,
        },
      ],
      alignment: 48,
      alignment_label: 'Moderate',
      notes: [],
      excerpt:
        'Preloading hero typography and compressing responsive imagery brings Largest Contentful Paint safely under the 2.5 second threshold.',
    },
    {
      id: 10,
      level: 2,
      tag: 'h2',
      heading: 'Structured Data & Entity Graphs',
      parent: 1,
      children: [11],
      word_count: 140,
      cumulative_word_count: 250,
      heading_keywords: [
        {
          id: 'structured data',
          keyword: 'structured data',
          relevance: 67.1,
          copy_mentions: 3,
        },
      ],
      supporting_keywords: [
        {
          id: 'json-ld schema',
          keyword: 'json-ld schema',
          support: 44,
          mentions: 2,
          relevance: 42.5,
          related_to_heading: true,
        },
        {
          id: 'entity relationships',
          keyword: 'entity relationships',
          support: 38,
          mentions: 2,
          relevance: 31.2,
          related_to_heading: true,
        },
      ],
      alignment: 36,
      alignment_label: 'Weak',
      notes: [
        'Low word count (140 words in direct section). Expand copy around JSON-LD schema and entity relationships.',
      ],
      excerpt:
        'Structured data disambiguates entities using JSON-LD schema markup.',
    },
    {
      id: 11,
      level: 3,
      tag: 'h3',
      heading: 'JSON-LD Schema Pricing & Tool Comparison',
      parent: 10,
      children: [],
      word_count: 110,
      cumulative_word_count: 110,
      heading_keywords: [
        {
          id: 'json-ld schema',
          keyword: 'json-ld schema',
          relevance: 42.5,
          copy_mentions: 1,
        },
      ],
      supporting_keywords: [
        {
          id: 'knowledge graph mapping',
          keyword: 'knowledge graph mapping',
          support: 32,
          mentions: 1,
          relevance: 17.0,
          related_to_heading: false,
        },
      ],
      alignment: 31,
      alignment_label: 'Weak',
      notes: [
        'Heading terms ("pricing", "tool comparison") barely recur in the copy beneath this section.',
      ],
      excerpt:
        'Automated validation pipelines verify JSON-LD schema against Search Console guidelines.',
    },
  ],
  clusters: [
    {
      id: 'c_semantic',
      token: 'semantic',
      label: 'Semantic Structure',
      keywords: [
        'heading hierarchy',
        'semantic html',
        'topic clusters',
        'heading depth',
      ],
      strength: 86,
      avg_relevance: 56.2,
    },
    {
      id: 'c_crawl',
      token: 'crawl',
      label: 'Crawlability',
      keywords: [
        'crawl budget',
        'xml sitemaps',
        'canonical tags',
        'robots txt',
        'log file analysis',
      ],
      strength: 78,
      avg_relevance: 48.9,
    },
    {
      id: 'c_graph',
      token: 'linking',
      label: 'Site Graph',
      keywords: [
        'internal linking',
        'anchor text',
        'crawl depth',
        'orphan pages',
      ],
      strength: 72,
      avg_relevance: 47.8,
    },
    {
      id: 'c_perf',
      token: 'vitals',
      label: 'Page Performance',
      keywords: [
        'core web vitals',
        'largest contentful paint',
        'server response time',
        'render blocking scripts',
      ],
      strength: 68,
      avg_relevance: 43.8,
    },
    {
      id: 'c_schema',
      token: 'schema',
      label: 'Schema & Entities',
      keywords: ['structured data', 'json-ld schema', 'entity relationships'],
      strength: 60,
      avg_relevance: 46.9,
    },
    {
      id: 'c_other',
      token: 'other',
      label: 'Other terms',
      keywords: ['technical seo architecture', 'knowledge graph mapping'],
      strength: 45,
      avg_relevance: 58.5,
    },
  ],
  cooccurrence: [
    { source: 'technical seo architecture', target: 'heading hierarchy', weight: 6 },
    { source: 'technical seo architecture', target: 'crawl budget', weight: 5 },
    { source: 'technical seo architecture', target: 'core web vitals', weight: 4 },
    { source: 'heading hierarchy', target: 'semantic html', weight: 5 },
    { source: 'heading hierarchy', target: 'topic clusters', weight: 4 },
    { source: 'heading hierarchy', target: 'heading depth', weight: 3 },
    { source: 'crawl budget', target: 'xml sitemaps', weight: 4 },
    { source: 'crawl budget', target: 'robots txt', weight: 3 },
    { source: 'crawl budget', target: 'canonical tags', weight: 3 },
    { source: 'internal linking', target: 'anchor text', weight: 5 },
    { source: 'internal linking', target: 'crawl depth', weight: 3 },
    { source: 'internal linking', target: 'orphan pages', weight: 3 },
    { source: 'core web vitals', target: 'largest contentful paint', weight: 4 },
    { source: 'largest contentful paint', target: 'render blocking scripts', weight: 2 },
    { source: 'structured data', target: 'json-ld schema', weight: 4 },
    { source: 'structured data', target: 'entity relationships', weight: 3 },
    { source: 'json-ld schema', target: 'knowledge graph mapping', weight: 2 },
  ],
  issues: [
    {
      severity: 'high',
      message:
        'Heading "JSON-LD Schema Pricing & Tool Comparison" has weak copy support (31/100) and only 110 words.',
    },
    {
      severity: 'medium',
      message:
        'Section "Structured Data & Entity Graphs" is under-supported (36/100). Expand entity relationship copy.',
    },
    {
      severity: 'medium',
      message:
        '2 of 9 images are missing descriptive alt attributes.',
    },
    {
      severity: 'low',
      message:
        'Title length is 76 characters (may truncate slightly past ~60 characters in SERP snippets).',
    },
  ],
  onpage_source: {
    kind: 'test',
    label: 'https://example.co.uk/guides/technical-seo-architecture',
    url: 'https://example.co.uk/guides/technical-seo-architecture',
    title: 'Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
    via: 'Offline Test Fixture',
    page: {
      url: 'https://example.co.uk/guides/technical-seo-architecture',
      headAvailable: true,
      title: {
        text: 'Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
        count: 1,
      },
      metaDescription: {
        text: 'A practical engineering guide to technical SEO architecture, covering semantic HTML hierarchy, crawl budget optimisation, structured data, and Core Web Vitals.',
        count: 1,
      },
      robots: {
        content: 'index, follow',
        noindex: false,
        nofollow: false,
      },
      canonical: {
        count: 1,
        href: 'https://example.co.uk/guides/technical-seo-architecture',
      },
      lang: 'en-GB',
      viewport: true,
      og: {
        title: 'Technical SEO Architecture: Engineering Guide',
        description: 'Build crawlable site architecture, clean heading hierarchy, and fast Core Web Vitals.',
        image: 'https://example.co.uk/assets/technical-seo-architecture-og.png',
      },
      twitterCard: 'summary_large_image',
      hreflangCount: 2,
      schema: {
        types: ['TechArticle', 'FAQPage', 'BreadcrumbList'],
        invalid: 0,
      },
      images: {
        total: 9,
        missingAlt: 2,
        emptyAlt: 0,
        missingExamples: ['crawl-waterfall-diagram.png', 'core-web-vitals-chart.webp'],
        alts: [
          'Technical SEO architecture blueprint diagram',
          'Semantic HTML heading hierarchy tree',
          'Topic clusters mapped under H2 and H3 headings',
          'XML sitemap and robots.txt crawl budget flow',
          'Internal linking pyramid reducing crawl depth',
          'Largest Contentful Paint rendering pipeline',
          'JSON-LD Schema entity graph preview',
        ],
      },
      h1: ['Technical SEO Architecture for Modern Search Engines'],
      ctaTexts: ['Download Technical Audit Checklist', 'Jump to Structured Data'],
      hasPasswordField: false,
      pageWords: 1120,
      links: {
        total: 32,
        internal: 24,
        external: 8,
        nofollow: 1,
        empty: 0,
        generic: ['read more'],
      },
    },
    http: {
      status: 200,
      statusText: 'OK',
      requestedUrl: 'http://example.co.uk/guides/technical-seo-architecture',
      finalUrl: 'https://example.co.uk/guides/technical-seo-architecture',
      redirects: [
        {
          url: 'http://example.co.uk/guides/technical-seo-architecture',
          status: 301,
        },
      ],
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-encoding': 'br',
        'content-language': 'en-GB',
        'cache-control': 'public, max-age=3600',
        'x-robots-tag': 'index, follow',
        server: 'Cloudflare',
      },
      timing: {
        ttfbMs: 184,
        totalMs: 295,
      },
      bytes: 68420,
      transferBytes: 18940,
      charset: 'utf-8',
      truncated: false,
    },
    blocks: [
      { type: 'heading', level: 1, text: 'Technical SEO Architecture for Modern Search Engines' },
      {
        type: 'para',
        level: 0,
        text: 'Strong technical SEO architecture connects crawlable site structure, predictable heading hierarchy and fast rendering into one resilient publishing system. When engineering teams treat technical SEO architecture as foundational infrastructure rather than a post-launch patch, search engines discover canonical pages faster and interpret topic clusters accurately.',
      },
      {
        type: 'para',
        level: 0,
        text: 'Across enterprise publications in London and global SaaS documentation hubs, crawl efficiency depends on removing duplicate parameter paths before Googlebot spends crawl budget on low-value URLs. Google engineers such as Martin Splitt have repeatedly noted that clean HTML structure lowers ambiguity when Google parses modern web pages.',
      },
      { type: 'heading', level: 2, text: 'Semantic HTML & Heading Hierarchy' },
      {
        type: 'para',
        level: 0,
        text: 'A clean heading hierarchy establishes parent-child topical relationships across sections while semantic HTML landmarks isolate boilerplate navigation from primary prose. Keep one clear H1 per document and nest H2 and H3 subheadings without skipping heading depth levels so screen readers and search engines parse the outline cleanly.',
      },
      {
        type: 'para',
        level: 0,
        text: 'Guidance published by W3C encourages placing landmark elements such as main and article around core editorial content. Following W3C accessibility recommendations ensures passage ranking systems evaluate genuine topical support.',
      },
      { type: 'heading', level: 3, text: 'Structuring Topic Clusters Beneath Subheadings' },
      {
        type: 'para',
        level: 0,
        text: 'Grouping subheadings into coherent topic clusters helps passage-based ranking algorithms associate long-tail questions with your primary target keyword and core entity. Each H2 or H3 section should answer a distinct facet of user intent using focused body copy and supporting terminology.',
      },
      { type: 'list', level: 0, text: 'Map every primary topic cluster to a dedicated H2 branch with at least 150 words of supporting explanation.' },
      { type: 'list', level: 0, text: 'Keep heading depth shallow enough that mobile readers can scan key arguments within seconds.' },
      { type: 'heading', level: 2, text: 'Crawl Budget Management & Indexation Signals' },
      {
        type: 'para',
        level: 0,
        text: 'Crawl budget determines how rapidly search engines re-crawl updated documentation and discover newly published guides. Clean XML sitemaps, concise robots.txt directives and self-referencing canonical tags prevent wasted requests by Googlebot across session-tagged archives.',
      },
      {
        type: 'para',
        level: 0,
        text: 'When canonical tags point consistently to the HTTPS origin over HTTP/2 or Cloudflare CDN edge nodes, duplicate URL variants consolidate authority instead of splitting ranking signals. Teams in London often configure Cloudflare cache rules alongside clean sitemaps to accelerate discovery.',
      },
      { type: 'heading', level: 2, text: 'Internal Linking & Crawl Depth' },
      {
        type: 'para',
        level: 0,
        text: 'Descriptive anchor text in internal linking transfers contextual authority across hub-and-spoke documentation without creating orphan pages buried deep inside pagination. Avoid vague anchor phrases and keep critical commercial and informational hubs within three clicks of the homepage.',
      },
      { type: 'heading', level: 2, text: 'Core Web Vitals & Largest Contentful Paint' },
      {
        type: 'para',
        level: 0,
        text: 'Core Web Vitals measure real-user visual stability, responsiveness and loading speed through Largest Contentful Paint, Interaction to Next Paint and Cumulative Layout Shift. Preloading the hero asset, compressing HTML with Brotli compression and deferring render blocking scripts reduce server response latency and improve CrUX pass rates measured by Google.',
      },
      { type: 'heading', level: 2, text: 'Structured Data & Entity Graphs' },
      {
        type: 'para',
        level: 0,
        text: 'Publishing valid JSON-LD schema grounded in Schema.org vocabularies links your content explicitly to verifiable Knowledge Graph entities, authors and FAQs. Validate structured data templates in CI builds so malformed JSON syntax never silently disables rich result eligibility.',
      },
    ],
  },
};

export function getTestOnPageCompetitors(): Array<{ source: OnPageScrapeSource; label: string }> {
  return [
    {
      label: 'Competitor A — Enterprise SEO Blueprint',
      source: {
        kind: 'test',
        label: 'https://competitor-alpha.example/enterprise-technical-seo',
        url: 'https://competitor-alpha.example/enterprise-technical-seo',
        title: 'Enterprise Technical SEO: Log File Analysis, Edge SEO & Hreflang',
        via: 'Offline Competitor Fixture',
        page: {
          url: 'https://competitor-alpha.example/enterprise-technical-seo',
          headAvailable: true,
          title: { text: 'Enterprise Technical SEO: Log File Analysis, Edge SEO & Hreflang', count: 1 },
          metaDescription: { text: 'Learn how log file analysis, faceted navigation controls, and Edge SEO workers improve crawlability.', count: 1 },
          robots: { content: 'index, follow', noindex: false, nofollow: false },
          canonical: { count: 1, href: 'https://competitor-alpha.example/enterprise-technical-seo' },
          lang: 'en',
          viewport: true,
          og: { title: 'Enterprise Technical SEO Blueprint', description: 'Log file analysis and faceted navigation governance.', image: 'https://competitor-alpha.example/og.png' },
          twitterCard: 'summary',
          hreflangCount: 0,
          schema: { types: ['Article'], invalid: 0 },
          images: { total: 4, missingAlt: 0, emptyAlt: 0, missingExamples: [], alts: ['Log file analysis chart'] },
          h1: ['Enterprise Technical SEO Blueprint'],
          ctaTexts: ['Request Technical Audit'],
          hasPasswordField: false,
          pageWords: 540,
          links: { total: 14, internal: 10, external: 4, nofollow: 0, empty: 0, generic: [] },
        },
        blocks: [
          { type: 'heading', level: 1, text: 'Enterprise Technical SEO Blueprint' },
          {
            type: 'para',
            level: 0,
            text: 'Technical SEO architecture starts with log file analysis to inspect how Googlebot and Bingbot traverse paginated archives. Without server log file analysis, faceted navigation combinations silently drain crawl budget when Bingbot crawls millions of parameterized URLs.',
          },
          {
            type: 'para',
            level: 0,
            text: 'International sites rely on accurate hreflang implementation and Edge SEO routing rules so regional visitors land on localised canonical pages. In Zurich and Berlin, John Mueller noted that conflicting hreflang annotations are a top cause of international indexing errors, and John Mueller also recommended regular sitemap audits.',
          },
          {
            type: 'para',
            level: 0,
            text: 'Dynamic rendering and SSR prerendering prevent JavaScript hydration delays from hiding critical internal links. Pairing faceted navigation rules with Edge SEO headers maintains predictable indexation across large product catalogues.',
          },
        ],
      },
    },
    {
      label: 'Competitor B — Crawlability Checklist',
      source: {
        kind: 'test',
        label: 'https://competitor-beta.example/crawlability-checklist',
        url: 'https://competitor-beta.example/crawlability-checklist',
        title: 'Modern Crawlability Checklist: Faceted Navigation & Prerendering',
        via: 'Offline Competitor Fixture',
        page: {
          url: 'https://competitor-beta.example/crawlability-checklist',
          headAvailable: true,
          title: { text: 'Modern Crawlability Checklist: Faceted Navigation & Prerendering', count: 1 },
          metaDescription: { text: 'Audit faceted navigation, hreflang implementation, log file analysis, and SSR prerendering.', count: 1 },
          robots: { content: 'index, follow', noindex: false, nofollow: false },
          canonical: { count: 1, href: 'https://competitor-beta.example/crawlability-checklist' },
          lang: 'en',
          viewport: true,
          og: { title: 'Modern Crawlability Checklist', description: 'Checklist for large sites.', image: '' },
          twitterCard: '',
          hreflangCount: 0,
          schema: { types: ['HowTo'], invalid: 0 },
          images: { total: 2, missingAlt: 0, emptyAlt: 0, missingExamples: [], alts: ['Prerendering architecture'] },
          h1: ['Modern Crawlability Checklist'],
          ctaTexts: [],
          hasPasswordField: false,
          pageWords: 420,
          links: { total: 10, internal: 8, external: 2, nofollow: 0, empty: 0, generic: [] },
        },
        blocks: [
          { type: 'heading', level: 1, text: 'Modern Crawlability Checklist' },
          {
            type: 'para',
            level: 0,
            text: 'Every crawlability review should include log file analysis alongside faceted navigation audits. Both Googlebot and Bingbot prioritise static HTML routes delivered through reliable SSR prerendering, especially when Bingbot evaluates deep category hubs.',
          },
          {
            type: 'para',
            level: 0,
            text: 'Multilingual teams should verify hreflang implementation in XML sitemaps as well as HTML link headers. According to John Mueller, keeping faceted navigation parameters blocked cleanly in robots.txt preserves crawl efficiency alongside clean Core Web Vitals, a point John Mueller emphasised in recent search office hours.',
          },
        ],
      },
    },
  ];
}

/**
 * Returns a fresh deep clone of TEST_ANALYSIS_DATA so UI mutations (e.g.
 * attaching Bing volumes or runtime graph coordinates) never corrupt the base fixture.
 */
export function getTestAnalysisData(): AnalysisResult {
  const data = JSON.parse(JSON.stringify(TEST_ANALYSIS_DATA)) as AnalysisResult;
  if (!data.datalayer) {
    data.datalayer = getTestDataLayerAudit('ecommerce');
  }
  return data;
}

/**
 * Offline synthetic Chrome UX Report (CrUX) fixture matching TEST_ANALYSIS_DATA.
 * Flagged `isTestFixture: true` so the UI clearly marks it as simulated local data.
 */
export const TEST_CRUX_DATA: CruxApiResponse = {
  isTestFixture: true,
  citation: 'Offline Test Fixture (Simulated CrUX Field Metrics)',
  meta: {
    scope: 'url',
    requestedTarget: 'https://example.co.uk/guides/technical-seo-architecture',
    formFactor: 'ALL',
    queriedAt: '2026-12-14T02:45:00.000Z',
  },
  record: {
    key: {
      url: 'https://example.co.uk/guides/technical-seo-architecture',
    },
    collectionPeriod: {
      firstDate: { year: 2026, month: 11, day: 15 },
      lastDate: { year: 2026, month: 12, day: 12 },
    },
    metrics: {
      largest_contentful_paint: {
        percentiles: { p75: 2240 },
        histogram: [
          { start: 0, end: 2500, density: 0.79 },
          { start: 2500, end: 4000, density: 0.14 },
          { start: 4000, density: 0.07 },
        ],
      },
      interaction_to_next_paint: {
        percentiles: { p75: 148 },
        histogram: [
          { start: 0, end: 200, density: 0.84 },
          { start: 200, end: 500, density: 0.11 },
          { start: 500, density: 0.05 },
        ],
      },
      cumulative_layout_shift: {
        percentiles: { p75: 0.064 },
        histogram: [
          { start: 0, end: 0.1, density: 0.88 },
          { start: 0.1, end: 0.25, density: 0.08 },
          { start: 0.25, density: 0.04 },
        ],
      },
      first_contentful_paint: {
        percentiles: { p75: 1420 },
        histogram: [
          { start: 0, end: 1800, density: 0.82 },
          { start: 1800, end: 3000, density: 0.13 },
          { start: 3000, density: 0.05 },
        ],
      },
      experimental_time_to_first_byte: {
        percentiles: { p75: 620 },
        histogram: [
          { start: 0, end: 800, density: 0.81 },
          { start: 800, end: 1800, density: 0.14 },
          { start: 1800, density: 0.05 },
        ],
      },
      round_trip_time: {
        percentiles: { p75: 48 },
        histogram: [
          { start: 0, end: 75, density: 0.76 },
          { start: 75, end: 275, density: 0.20 },
          { start: 275, density: 0.04 },
        ],
      },
      largest_contentful_paint_resource_type: {
        fractions: { image: 0.74, text: 0.26 },
      },
      largest_contentful_paint_image_time_to_first_byte: {
        percentiles: { p75: 590 },
      },
      largest_contentful_paint_image_resource_load_delay: {
        percentiles: { p75: 410 },
      },
      largest_contentful_paint_image_resource_load_duration: {
        percentiles: { p75: 920 },
      },
      largest_contentful_paint_image_element_render_delay: {
        percentiles: { p75: 320 },
      },
      form_factors: {
        fractions: { desktop: 0.56, phone: 0.41, tablet: 0.03 },
      },
      navigation_types: {
        fractions: {
          navigate: 0.72,
          back_forward: 0.14,
          reload: 0.09,
          restore: 0.05,
        },
      },
    },
  },
  history: {
    collectionPeriods: [
      { firstDate: { year: 2026, month: 9, day: 20 }, lastDate: { year: 2026, month: 10, day: 17 } },
      { firstDate: { year: 2026, month: 9, day: 27 }, lastDate: { year: 2026, month: 10, day: 24 } },
      { firstDate: { year: 2026, month: 10, day: 4 }, lastDate: { year: 2026, month: 10, day: 31 } },
      { firstDate: { year: 2026, month: 10, day: 11 }, lastDate: { year: 2026, month: 11, day: 7 } },
      { firstDate: { year: 2026, month: 10, day: 18 }, lastDate: { year: 2026, month: 11, day: 14 } },
      { firstDate: { year: 2026, month: 10, day: 25 }, lastDate: { year: 2026, month: 11, day: 21 } },
      { firstDate: { year: 2026, month: 11, day: 1 }, lastDate: { year: 2026, month: 11, day: 28 } },
      { firstDate: { year: 2026, month: 11, day: 8 }, lastDate: { year: 2026, month: 12, day: 5 } },
      { firstDate: { year: 2026, month: 11, day: 15 }, lastDate: { year: 2026, month: 12, day: 12 } },
    ],
    metrics: {
      largest_contentful_paint: {
        percentilesTimeseries: { p75s: [2680, 2610, 2540, 2490, 2410, 2380, 2320, 2290, 2240] },
      },
      interaction_to_next_paint: {
        percentilesTimeseries: { p75s: [192, 185, 179, 172, 168, 160, 155, 151, 148] },
      },
      cumulative_layout_shift: {
        percentilesTimeseries: { p75s: [0.092, 0.088, 0.084, 0.079, 0.075, 0.071, 0.068, 0.066, 0.064] },
      },
      first_contentful_paint: {
        percentilesTimeseries: { p75s: [1640, 1610, 1580, 1540, 1510, 1480, 1460, 1440, 1420] },
      },
      experimental_time_to_first_byte: {
        percentilesTimeseries: { p75s: [710, 695, 680, 670, 660, 645, 635, 628, 620] },
      },
      round_trip_time: {
        percentilesTimeseries: { p75s: [56, 54, 53, 52, 51, 50, 49, 49, 48] },
      },
    },
  },
};

export function getTestCruxData(): CruxApiResponse {
  return JSON.parse(JSON.stringify(TEST_CRUX_DATA)) as CruxApiResponse;
}

export const TEST_LIGHTHOUSE_DATA: LighthouseReportResponse = {
  ok: true,
  strategy: 'mobile',
  requestedUrl: 'https://example.co.uk/guides/technical-seo-architecture',
  analyzedAt: '2026-12-15T23:30:00.000Z',
  isTestFixture: true,
  citation: 'Offline Test Fixture (Simulated GoogleChrome/lighthouse LHR v12.2.0)',
  lighthouseResult: {
    lighthouseVersion: '12.2.0',
    requestedUrl: 'https://example.co.uk/guides/technical-seo-architecture',
    mainDocumentUrl: 'https://example.co.uk/guides/technical-seo-architecture',
    finalDisplayedUrl: 'https://example.co.uk/guides/technical-seo-architecture',
    fetchTime: '2026-12-15T23:30:00.000Z',
    userAgent:
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    environment: {
      networkUserAgent:
        'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) Chrome/131.0.0.0 Mobile',
      benchmarkIndex: 1850,
    },
    configSettings: {
      formFactor: 'mobile',
      screenEmulation: { mobile: true, width: 412, height: 823, deviceScaleFactor: 1.75 },
      throttlingMethod: 'simulate',
      throttling: { rttMs: 150, throughputKbps: 1638.4, cpuSlowdownMultiplier: 4 },
    },
    timing: { total: 8420 },
    stackPacks: [{ id: 'wordpress', title: 'WordPress' }],
    entities: [
      { name: 'example.co.uk', isFirstParty: true, category: 'first-party', wastedMs: 145 },
      { name: 'Google Tag Manager', isFirstParty: false, category: 'tag-manager', wastedMs: 190 },
      { name: 'Google Fonts', isFirstParty: false, category: 'cdn', wastedMs: 35 },
    ],
    categoryGroups: {
      metrics: { title: 'Metrics' },
      'load-opportunities': { title: 'Opportunities', description: 'These suggestions can help your page load faster.' },
      diagnostics: { title: 'Diagnostics', description: 'More information about the performance of your application.' },
      'a11y-names-labels': { title: 'Names and labels' },
      'a11y-color-contrast': { title: 'Contrast' },
      'best-practices-trust-safety': { title: 'Trust and Safety' },
      'best-practices-general': { title: 'General' },
      'seo-crawl': { title: 'Crawling and Indexing' },
      'seo-content': { title: 'Content Best Practices' },
    },
    categories: {
      performance: {
        id: 'performance',
        title: 'Performance',
        score: 0.78,
        auditRefs: [
          { id: 'first-contentful-paint', weight: 10, group: 'metrics' },
          { id: 'largest-contentful-paint', weight: 25, group: 'metrics' },
          { id: 'total-blocking-time', weight: 30, group: 'metrics' },
          { id: 'cumulative-layout-shift', weight: 25, group: 'metrics' },
          { id: 'speed-index', weight: 10, group: 'metrics' },
          { id: 'interactive', weight: 0, group: 'metrics' },
          { id: 'server-response-time', weight: 0, group: 'diagnostics' },
          { id: 'render-blocking-resources', weight: 0, group: 'load-opportunities' },
          { id: 'unused-javascript', weight: 0, group: 'load-opportunities' },
          { id: 'modern-image-formats', weight: 0, group: 'load-opportunities' },
          { id: 'dom-size', weight: 0, group: 'diagnostics' },
          { id: 'mainthread-work-breakdown', weight: 0, group: 'diagnostics' },
          { id: 'total-byte-weight', weight: 0, group: 'diagnostics' },
          { id: 'third-party-summary', weight: 0, group: 'diagnostics' },
          { id: 'largest-contentful-paint-element', weight: 0, group: 'diagnostics' },
          { id: 'uses-text-compression', weight: 0, group: 'load-opportunities' },
          { id: 'uses-long-cache-ttl', weight: 0, group: 'diagnostics' },
        ],
      },
      accessibility: {
        id: 'accessibility',
        title: 'Accessibility',
        score: 0.89,
        auditRefs: [
          { id: 'image-alt', weight: 10, group: 'a11y-names-labels' },
          { id: 'color-contrast', weight: 7, group: 'a11y-color-contrast' },
          { id: 'document-title', weight: 3, group: 'a11y-names-labels' },
          { id: 'html-has-lang', weight: 3, group: 'a11y-names-labels' },
          { id: 'link-name', weight: 7, group: 'a11y-names-labels' },
          { id: 'heading-order', weight: 3, group: 'a11y-names-labels' },
        ],
      },
      'best-practices': {
        id: 'best-practices',
        title: 'Best Practices',
        score: 0.92,
        auditRefs: [
          { id: 'is-on-https', weight: 5, group: 'best-practices-trust-safety' },
          { id: 'csp-xss', weight: 0, group: 'best-practices-trust-safety' },
          { id: 'errors-in-console', weight: 5, group: 'best-practices-general' },
          { id: 'deprecations', weight: 5, group: 'best-practices-general' },
          { id: 'viewport', weight: 5, group: 'best-practices-general' },
        ],
      },
      seo: {
        id: 'seo',
        title: 'SEO',
        score: 0.92,
        auditRefs: [
          { id: 'is-crawlable', weight: 1, group: 'seo-crawl' },
          { id: 'http-status-code', weight: 1, group: 'seo-crawl' },
          { id: 'canonical', weight: 1, group: 'seo-crawl' },
          { id: 'robots-txt', weight: 1, group: 'seo-crawl' },
          { id: 'document-title', weight: 1, group: 'seo-content' },
          { id: 'meta-description', weight: 1, group: 'seo-content' },
          { id: 'link-text', weight: 1, group: 'seo-content' },
          { id: 'crawlable-anchors', weight: 1, group: 'seo-crawl' },
          { id: 'hreflang', weight: 1, group: 'seo-content' },
          { id: 'image-alt', weight: 1, group: 'seo-content' },
        ],
      },
    },
    audits: {
      'first-contentful-paint': {
        id: 'first-contentful-paint',
        title: 'First Contentful Paint',
        description: 'First Contentful Paint marks the time at which the first text or image is painted.',
        score: 0.89,
        scoreDisplayMode: 'numeric',
        numericValue: 1580,
        displayValue: '1.6 s',
      },
      'largest-contentful-paint': {
        id: 'largest-contentful-paint',
        title: 'Largest Contentful Paint',
        description: 'Largest Contentful Paint marks the time at which the largest text or image is painted.',
        score: 0.72,
        scoreDisplayMode: 'numeric',
        numericValue: 2940,
        displayValue: '2.9 s',
      },
      'total-blocking-time': {
        id: 'total-blocking-time',
        title: 'Total Blocking Time',
        description: 'Sum of all time periods between FCP and Time to Interactive when task length exceeded 50ms.',
        score: 0.68,
        scoreDisplayMode: 'numeric',
        numericValue: 310,
        displayValue: '310 ms',
      },
      'cumulative-layout-shift': {
        id: 'cumulative-layout-shift',
        title: 'Cumulative Layout Shift',
        description: 'Cumulative Layout Shift measures the movement of visible elements within the viewport.',
        score: 0.94,
        scoreDisplayMode: 'numeric',
        numericValue: 0.052,
        displayValue: '0.052',
      },
      'speed-index': {
        id: 'speed-index',
        title: 'Speed Index',
        description: 'Speed Index shows how quickly the contents of a page are visibly populated.',
        score: 0.81,
        scoreDisplayMode: 'numeric',
        numericValue: 2680,
        displayValue: '2.7 s',
      },
      interactive: {
        id: 'interactive',
        title: 'Time to Interactive',
        description: 'Time to Interactive is the amount of time it takes for the page to become fully interactive.',
        score: 0.74,
        scoreDisplayMode: 'numeric',
        numericValue: 3650,
        displayValue: '3.7 s',
      },
      'server-response-time': {
        id: 'server-response-time',
        title: 'Reduce initial server response time',
        description: 'Keep the server response time for the main document short because all other requests depend on it.',
        score: 0.45,
        scoreDisplayMode: 'numeric',
        numericValue: 640,
        displayValue: 'Root document took 640 ms',
      },
      'render-blocking-resources': {
        id: 'render-blocking-resources',
        title: 'Eliminate render-blocking resources',
        description: 'Resources are blocking the first paint of your page. Consider delivering critical JS/CSS inline and deferring non-critical assets. [Learn more](https://developer.chrome.com/docs/lighthouse/performance/render-blocking-resources/)',
        score: 0.42,
        scoreDisplayMode: 'numeric',
        displayValue: 'Potential savings of 480 ms',
        details: {
          type: 'opportunity',
          overallSavingsMs: 480,
          overallSavingsBytes: 42800,
          headings: [
            { key: 'url', valueType: 'url', label: 'URL' },
            { key: 'totalBytes', valueType: 'bytes', label: 'Transfer Size' },
            { key: 'wastedMs', valueType: 'ms', label: 'Potential Savings' },
          ],
          items: [
            {
              url: 'https://example.co.uk/assets/editorial-framework.css',
              totalBytes: 34200,
              wastedMs: 310,
            },
            {
              url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700',
              totalBytes: 8600,
              wastedMs: 170,
            },
          ],
        },
      },
      'unused-javascript': {
        id: 'unused-javascript',
        title: 'Reduce unused JavaScript',
        description: 'Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by network activity.',
        score: 0.56,
        scoreDisplayMode: 'numeric',
        displayValue: 'Potential savings of 84 KiB',
        details: {
          type: 'opportunity',
          overallSavingsMs: 290,
          overallSavingsBytes: 86016,
          headings: [
            { key: 'url', valueType: 'url', label: 'URL' },
            { key: 'totalBytes', valueType: 'bytes', label: 'Transfer Size' },
            { key: 'wastedBytes', valueType: 'bytes', label: 'Potential Savings' },
          ],
          items: [
            {
              url: 'https://www.googletagmanager.com/gtm.js?id=GTM-XXXX99',
              totalBytes: 112400,
              wastedBytes: 54200,
            },
            {
              url: 'https://example.co.uk/assets/interactive-toc.bundle.js',
              totalBytes: 48600,
              wastedBytes: 31816,
            },
          ],
        },
      },
      'modern-image-formats': {
        id: 'modern-image-formats',
        title: 'Serve images in next-gen formats',
        description: 'Image formats like WebP and AVIF often provide better compression than PNG or JPEG.',
        score: 0.65,
        scoreDisplayMode: 'numeric',
        displayValue: 'Potential savings of 148 KiB',
        details: {
          type: 'opportunity',
          overallSavingsMs: 210,
          overallSavingsBytes: 151552,
          headings: [
            { key: 'url', valueType: 'url', label: 'URL' },
            { key: 'totalBytes', valueType: 'bytes', label: 'Resource Size' },
            { key: 'wastedBytes', valueType: 'bytes', label: 'Potential Savings' },
          ],
          items: [
            {
              url: 'https://example.co.uk/media/crawl-budget-architecture-hero.png',
              totalBytes: 242000,
              wastedBytes: 151552,
            },
          ],
        },
      },
      'dom-size': {
        id: 'dom-size',
        title: 'Avoid an excessive DOM size',
        description: 'A large DOM will increase memory usage and cause longer style calculations.',
        score: 0.92,
        scoreDisplayMode: 'informative',
        displayValue: '842 elements',
        details: {
          type: 'table',
          headings: [
            { key: 'statistic', valueType: 'text', label: 'Statistic' },
            { key: 'element', valueType: 'node', label: 'Element' },
            { key: 'value', valueType: 'numeric', label: 'Value' },
          ],
          items: [
            { statistic: 'Total DOM Elements', value: 842 },
            {
              statistic: 'Maximum DOM Depth',
              element: { type: 'node', selector: 'main > article > section:nth-child(4) > pre > code', nodeLabel: 'code' },
              value: 14,
            },
            { statistic: 'Maximum Child Elements', value: 46 },
          ],
        },
      },
      'mainthread-work-breakdown': {
        id: 'mainthread-work-breakdown',
        title: 'Minimize main-thread work',
        description: 'Consider reducing the time spent parsing, compiling and executing JS.',
        score: 0.72,
        scoreDisplayMode: 'informative',
        displayValue: '1.9 s',
        details: {
          type: 'table',
          headings: [
            { key: 'groupLabel', valueType: 'text', label: 'Category' },
            { key: 'duration', valueType: 'ms', label: 'Time Spent' },
          ],
          items: [
            { groupLabel: 'Script Evaluation', duration: 780 },
            { groupLabel: 'Style & Layout', duration: 490 },
            { groupLabel: 'Rendering', duration: 295 },
            { groupLabel: 'Parse HTML & CSS', duration: 195 },
            { groupLabel: 'Other', duration: 140 },
          ],
        },
      },
      'total-byte-weight': {
        id: 'total-byte-weight',
        title: 'Avoid enormous network payloads',
        description: 'Large network payloads cost users real money and correlate with long load times.',
        score: 0.95,
        scoreDisplayMode: 'numeric',
        displayValue: 'Total size was 642 KiB',
      },
      'third-party-summary': {
        id: 'third-party-summary',
        title: 'Reduce the impact of third-party code',
        description: 'Third-party code can significantly impact load performance.',
        score: null,
        scoreDisplayMode: 'informative',
        displayValue: 'Third-party code blocked the main thread for 190 ms',
        details: {
          type: 'table',
          headings: [
            { key: 'entity', valueType: 'text', label: 'Third-Party' },
            { key: 'transferSize', valueType: 'bytes', label: 'Transfer Size' },
            { key: 'blockingTime', valueType: 'ms', label: 'Main-Thread Blocking Time' },
          ],
          items: [
            { entity: 'Google Tag Manager', transferSize: 112400, blockingTime: 190 },
            { entity: 'Google Fonts', transferSize: 38200, blockingTime: 0 },
          ],
        },
      },
      'largest-contentful-paint-element': {
        id: 'largest-contentful-paint-element',
        title: 'Largest Contentful Paint element',
        description: 'This is the largest contentful element painted within the viewport.',
        score: null,
        scoreDisplayMode: 'informative',
        displayValue: '2,940 ms',
        details: {
          type: 'table',
          headings: [
            { key: 'node', valueType: 'node', label: 'Element' },
          ],
          items: [
            {
              node: {
                type: 'node',
                selector: 'main > header.article-hero > figure > img.hero-diagram',
                snippet: '<img class="hero-diagram" src="/media/crawl-budget-architecture-hero.png">',
                nodeLabel: 'img.hero-diagram',
              },
            },
          ],
        },
      },
      'uses-text-compression': {
        id: 'uses-text-compression',
        title: 'Enable text compression',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'uses-long-cache-ttl': {
        id: 'uses-long-cache-ttl',
        title: 'Serve static assets with an efficient cache policy',
        score: 0.91,
        scoreDisplayMode: 'numeric',
        displayValue: '2 resources found',
      },
      'image-alt': {
        id: 'image-alt',
        title: 'Image elements have `[alt]` attributes',
        description: 'Informative elements should aim for short, descriptive alternate text. [Learn more](https://dequeuniversity.com/rules/axe/4.10/image-alt)',
        score: 0,
        scoreDisplayMode: 'binary',
        displayValue: '2 failing elements',
        details: {
          type: 'table',
          headings: [{ key: 'node', valueType: 'node', label: 'Failing Elements' }],
          items: [
            {
              node: {
                type: 'node',
                selector: 'section#crawl-budget > figure:nth-child(2) > img',
                snippet: '<img src="/media/crawl-budget-architecture-hero.png" width="960" height="540">',
                nodeLabel: 'img',
              },
            },
            {
              node: {
                type: 'node',
                selector: 'section#structured-data > div.diagram > img',
                snippet: '<img src="/media/entity-graph-flow.png">',
                nodeLabel: 'img',
              },
            },
          ],
        },
      },
      'color-contrast': {
        id: 'color-contrast',
        title: 'Background and foreground colors have a sufficient contrast ratio',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'document-title': {
        id: 'document-title',
        title: 'Document has a `<title>` element',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'html-has-lang': {
        id: 'html-has-lang',
        title: '`<html>` element has a `[lang]` attribute',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'link-name': {
        id: 'link-name',
        title: 'Links have a discernible name',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'heading-order': {
        id: 'heading-order',
        title: 'Heading elements appear in a sequentially-descending order',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'is-on-https': {
        id: 'is-on-https',
        title: 'Uses HTTPS',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'csp-xss': {
        id: 'csp-xss',
        title: 'Ensure CSP is effective against XSS attacks',
        description: 'A strong Content Security Policy (CSP) significantly reduces the risk of cross-site scripting attacks.',
        score: null,
        scoreDisplayMode: 'informative',
        displayValue: 'CSP with unsafe-inline style directive detected',
      },
      'errors-in-console': {
        id: 'errors-in-console',
        title: 'Browser errors were logged to the console',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      deprecations: {
        id: 'deprecations',
        title: 'Avoids deprecated APIs',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      viewport: {
        id: 'viewport',
        title: 'Has a `<meta name="viewport">` tag with `width` or `initial-scale`',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'is-crawlable': {
        id: 'is-crawlable',
        title: 'Page isn’t blocked from indexing',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'http-status-code': {
        id: 'http-status-code',
        title: 'Page has successful HTTP status code',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      canonical: {
        id: 'canonical',
        title: 'Document has a valid `rel=canonical`',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'robots-txt': {
        id: 'robots-txt',
        title: 'robots.txt is valid',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'meta-description': {
        id: 'meta-description',
        title: 'Document has a meta description',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'link-text': {
        id: 'link-text',
        title: 'Links have descriptive text',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      'crawlable-anchors': {
        id: 'crawlable-anchors',
        title: 'Links are crawlable',
        score: 1,
        scoreDisplayMode: 'binary',
      },
      hreflang: {
        id: 'hreflang',
        title: 'Document has a valid `hreflang`',
        score: 1,
        scoreDisplayMode: 'binary',
      },
    },
  },
};

export interface LighthouseStackTestPreset {
  id: string;
  label: string;
  buildSummary: string;
  expectedPacks: string[];
  detectionMode: 'lhr' | 'heuristic';
}

export const LIGHTHOUSE_TEST_PRESETS: LighthouseStackTestPreset[] = [
  {
    id: 'wordpress',
    label: 'WordPress — Editorial Blog',
    buildSummary: 'Single CMS stack pack detected natively by Lighthouse',
    expectedPacks: ['wordpress'],
    detectionMode: 'lhr',
  },
  {
    id: 'wordpress-rocket',
    label: 'WordPress + WP Rocket — Magazine',
    buildSummary: 'Stacked CMS + caching plugin showing side-by-side audit guidance',
    expectedPacks: ['wordpress', 'wp-rocket'],
    detectionMode: 'lhr',
  },
  {
    id: 'nextjs-react',
    label: 'Next.js + React — SaaS App',
    buildSummary: 'App Router SSR build detected via /_next/static/ & react-dom assets',
    expectedPacks: ['next.js', 'react'],
    detectionMode: 'heuristic',
  },
  {
    id: 'angular',
    label: 'Angular — Enterprise SPA',
    buildSummary: 'Client-rendered SPA with CDK & bundle-splitting recommendations',
    expectedPacks: ['angular'],
    detectionMode: 'lhr',
  },
  {
    id: 'drupal-nitropack',
    label: 'Drupal + NitroPack — Research Portal',
    buildSummary: 'Combined Drupal core + NitroPack optimisation stack guidance',
    expectedPacks: ['drupal', 'nitropack'],
    detectionMode: 'lhr',
  },
  {
    id: 'magento',
    label: 'Magento — E-Commerce Store',
    buildSummary: 'Luma storefront detected via /static/version* & mage/cookies paths',
    expectedPacks: ['magento'],
    detectionMode: 'heuristic',
  },
  {
    id: 'nuxt',
    label: 'Nuxt — Documentation Site',
    buildSummary: 'Fast Nuxt SSR docs build detected via /_nuxt/ bundle assets',
    expectedPacks: ['nuxt'],
    detectionMode: 'heuristic',
  },
  {
    id: 'wix',
    label: 'Wix — Hospitality Site',
    buildSummary: 'Hosted Wix site detected via wixstatic.com & parastorage.com assets',
    expectedPacks: ['wix'],
    detectionMode: 'heuristic',
  },
];

type LhrType = NonNullable<LighthouseReportResponse['lighthouseResult']>;

function ensurePerfAuditRef(lhr: LhrType, id: string, group: string): void {
  const perf = lhr.categories?.performance;
  if (!perf) return;
  if (!perf.auditRefs.some((r) => r.id === id)) {
    perf.auditRefs.push({ id, weight: 0, group });
  }
}

function makeOppAudit(opts: {
  id: string;
  title: string;
  description: string;
  score: number;
  displayValue: string;
  overallSavingsMs: number;
  overallSavingsBytes?: number;
  items: Array<Record<string, unknown>>;
}): NonNullable<LhrType['audits']>[string] {
  const hasWastedMs = opts.items.some((i) => i.wastedMs != null);
  return {
    id: opts.id,
    title: opts.title,
    description: opts.description,
    score: opts.score,
    scoreDisplayMode: 'numeric',
    displayValue: opts.displayValue,
    details: {
      type: 'opportunity',
      overallSavingsMs: opts.overallSavingsMs,
      overallSavingsBytes: opts.overallSavingsBytes ?? 0,
      headings: [
        { key: 'url', valueType: 'url', label: 'URL' },
        { key: 'totalBytes', valueType: 'bytes', label: 'Transfer Size' },
        {
          key: hasWastedMs ? 'wastedMs' : 'wastedBytes',
          valueType: hasWastedMs ? 'ms' : 'bytes',
          label: 'Potential Savings',
        },
      ],
      items: opts.items,
    },
  };
}

function buildPresetFixture(
  presetId: string,
  mutate: (res: LighthouseReportResponse, lhr: LhrType) => void,
): LighthouseReportResponse {
  const clone = JSON.parse(JSON.stringify(TEST_LIGHTHOUSE_DATA)) as LighthouseReportResponse;
  const presetMeta = LIGHTHOUSE_TEST_PRESETS.find((p) => p.id === presetId);
  clone.citation = `Offline Test Fixture (${presetMeta?.label || presetId} · Simulated GoogleChrome/lighthouse LHR v12.2.0)`;
  mutate(clone, clone.lighthouseResult!);
  return clone;
}

function applyUrlAndScores(
  res: LighthouseReportResponse,
  lhr: LhrType,
  url: string,
  scores: { perf: number; a11y: number; bp: number; seo: number },
  metrics: {
    fcp: [number, string, number];
    lcp: [number, string, number];
    tbt: [number, string, number];
    cls: [number, string, number];
    si: [number, string, number];
    tti: [number, string, number];
    ttfb: [number, string, number];
  },
): void {
  res.requestedUrl = url;
  lhr.requestedUrl = url;
  lhr.mainDocumentUrl = url;
  lhr.finalDisplayedUrl = url;
  const cats = lhr.categories!;
  if (cats.performance) cats.performance.score = scores.perf;
  if (cats.accessibility) cats.accessibility.score = scores.a11y;
  if (cats['best-practices']) cats['best-practices'].score = scores.bp;
  if (cats.seo) cats.seo.score = scores.seo;

  const audits = lhr.audits!;
  const setMetric = (id: string, tuple: [number, string, number]) => {
    if (!audits[id]) return;
    audits[id].numericValue = tuple[0];
    audits[id].displayValue = tuple[1];
    audits[id].score = tuple[2];
  };
  setMetric('first-contentful-paint', metrics.fcp);
  setMetric('largest-contentful-paint', metrics.lcp);
  setMetric('total-blocking-time', metrics.tbt);
  setMetric('cumulative-layout-shift', metrics.cls);
  setMetric('speed-index', metrics.si);
  setMetric('interactive', metrics.tti);
  if (audits['server-response-time']) {
    audits['server-response-time'].numericValue = metrics.ttfb[0];
    audits['server-response-time'].displayValue = metrics.ttfb[1];
    audits['server-response-time'].score = metrics.ttfb[2];
  }
}

export function getTestLighthouseData(presetId = 'wordpress'): LighthouseReportResponse {
  if (presetId === 'wordpress-rocket') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://editorial.example.co.uk/guides/core-web-vitals',
        { perf: 0.64, a11y: 0.91, bp: 0.92, seo: 0.94 },
        {
          fcp: [1950, '2.0 s', 0.78],
          lcp: [3420, '3.4 s', 0.54],
          tbt: [420, '420 ms', 0.56],
          cls: [0.068, '0.068', 0.91],
          si: [3150, '3.2 s', 0.72],
          tti: [4350, '4.4 s', 0.62],
          ttfb: [790, 'Root document took 790 ms', 0.34],
        },
      );
      lhr.stackPacks = [
        { id: 'wordpress', title: 'WordPress' },
        { id: 'wp-rocket', title: 'WP Rocket' },
      ];
      lhr.entities = [
        { name: 'editorial.example.co.uk', isFirstParty: true, category: 'first-party', wastedMs: 260 },
        { name: 'Google Tag Manager', isFirstParty: false, category: 'tag-manager', wastedMs: 185 },
        { name: 'Cloudflare CDN', isFirstParty: false, category: 'cdn', wastedMs: 40 },
      ];
      const audits = lhr.audits!;
      audits['render-blocking-resources'] = makeOppAudit({
        id: 'render-blocking-resources',
        title: 'Eliminate render-blocking resources',
        description: 'Resources are blocking the first paint of your page. Deliver critical CSS inline and defer non-critical scripts.',
        score: 0.35,
        displayValue: 'Potential savings of 620 ms',
        overallSavingsMs: 620,
        overallSavingsBytes: 78400,
        items: [
          {
            url: 'https://editorial.example.co.uk/wp-content/themes/publisher/style.min.css?ver=6.7',
            totalBytes: 54200,
            wastedMs: 410,
          },
          {
            url: 'https://editorial.example.co.uk/wp-includes/js/jquery/jquery.min.js?ver=3.7.1',
            totalBytes: 31200,
            wastedMs: 210,
          },
        ],
      });
      audits['unused-css-rules'] = makeOppAudit({
        id: 'unused-css-rules',
        title: 'Reduce unused CSS',
        description: 'Remove dead rules from stylesheets and defer loading of CSS not used for above-the-fold content.',
        score: 0.44,
        displayValue: 'Potential savings of 96 KiB',
        overallSavingsMs: 280,
        overallSavingsBytes: 98304,
        items: [
          {
            url: 'https://editorial.example.co.uk/wp-content/cache/wp-rocket/min/1/elementor-bundle.css',
            totalBytes: 112000,
            wastedBytes: 98304,
          },
        ],
      });
      audits['offscreen-images'] = makeOppAudit({
        id: 'offscreen-images',
        title: 'Defer offscreen images',
        description: 'Consider lazy-loading offscreen and hidden images after all critical resources have finished loading.',
        score: 0.58,
        displayValue: 'Potential savings of 214 KiB',
        overallSavingsMs: 240,
        overallSavingsBytes: 219136,
        items: [
          {
            url: 'https://editorial.example.co.uk/wp-content/uploads/2026/11/cwv-waterfall-comparison.jpg',
            totalBytes: 248000,
            wastedBytes: 219136,
          },
        ],
      });
      ensurePerfAuditRef(lhr, 'unused-css-rules', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'offscreen-images', 'load-opportunities');
    });
  }

  if (presetId === 'nextjs-react') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://app.cloudmetrics.example/pricing',
        { perf: 0.76, a11y: 0.94, bp: 0.96, seo: 0.91 },
        {
          fcp: [1320, '1.3 s', 0.92],
          lcp: [2750, '2.8 s', 0.76],
          tbt: [440, '440 ms', 0.54],
          cls: [0.018, '0.018', 0.99],
          si: [2210, '2.2 s', 0.87],
          tti: [3890, '3.9 s', 0.69],
          ttfb: [410, 'Root document took 410 ms', 0.68],
        },
      );
      // Empty stackPacks simulates real-world PSI/CLI omit while asset heuristics detect Next.js + React
      lhr.stackPacks = [];
      lhr.entities = [
        { name: 'app.cloudmetrics.example', isFirstParty: true, category: 'first-party', wastedMs: 380 },
        { name: 'Stripe Telemetry', isFirstParty: false, category: 'utility', wastedMs: 75 },
      ];
      const audits = lhr.audits!;
      audits['unused-javascript'] = makeOppAudit({
        id: 'unused-javascript',
        title: 'Reduce unused JavaScript',
        description: 'Reduce unused JavaScript and defer loading scripts until they are required to decrease bytes consumed by network activity.',
        score: 0.42,
        displayValue: 'Potential savings of 162 KiB',
        overallSavingsMs: 410,
        overallSavingsBytes: 165888,
        items: [
          {
            url: 'https://app.cloudmetrics.example/_next/static/chunks/4821-charting-suite.js',
            totalBytes: 214000,
            wastedBytes: 118400,
          },
          {
            url: 'https://app.cloudmetrics.example/_next/static/chunks/framework-react-dom.production.min.js',
            totalBytes: 98000,
            wastedBytes: 47488,
          },
        ],
      });
      audits['modern-image-formats'] = makeOppAudit({
        id: 'modern-image-formats',
        title: 'Serve images in next-gen formats',
        description: 'Image formats like WebP and AVIF often provide better compression than PNG or JPEG.',
        score: 0.55,
        displayValue: 'Potential savings of 188 KiB',
        overallSavingsMs: 230,
        overallSavingsBytes: 192512,
        items: [
          {
            url: 'https://app.cloudmetrics.example/images/pricing-hero-dashboard.png',
            totalBytes: 294000,
            wastedBytes: 192512,
          },
        ],
      });
      audits['render-blocking-resources'] = makeOppAudit({
        id: 'render-blocking-resources',
        title: 'Eliminate render-blocking resources',
        description: 'Resources are blocking the first paint of your page.',
        score: 0.72,
        displayValue: 'Potential savings of 210 ms',
        overallSavingsMs: 210,
        overallSavingsBytes: 24500,
        items: [
          {
            url: 'https://app.cloudmetrics.example/_next/static/css/9f812a34b.css',
            totalBytes: 24500,
            wastedMs: 210,
          },
        ],
      });
      audits['prioritize-lcp-image'] = {
        id: 'prioritize-lcp-image',
        title: 'Preload Largest Contentful Paint image',
        description: 'Preloading the LCP image makes it start downloading sooner.',
        score: 0.25,
        scoreDisplayMode: 'numeric',
        displayValue: 'Potential savings of 390 ms',
        details: {
          type: 'opportunity',
          overallSavingsMs: 390,
          headings: [{ key: 'url', valueType: 'url', label: 'LCP Image URL' }],
          items: [{ url: 'https://app.cloudmetrics.example/images/pricing-hero-dashboard.png' }],
        },
      };
      audits['dom-size'] = {
        ...audits['dom-size'],
        score: 0.52,
        displayValue: '1,680 elements',
      };
      ensurePerfAuditRef(lhr, 'prioritize-lcp-image', 'load-opportunities');
    });
  }

  if (presetId === 'angular') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://portal.finops.example/dashboard',
        { perf: 0.58, a11y: 0.87, bp: 0.92, seo: 0.84 },
        {
          fcp: [2420, '2.4 s', 0.65],
          lcp: [3890, '3.9 s', 0.44],
          tbt: [610, '610 ms', 0.39],
          cls: [0.041, '0.041', 0.96],
          si: [3450, '3.5 s', 0.66],
          tti: [5280, '5.3 s', 0.48],
          ttfb: [290, 'Root document took 290 ms', 0.85],
        },
      );
      lhr.stackPacks = [{ id: 'angular', title: 'Angular' }];
      lhr.entities = [
        { name: 'portal.finops.example', isFirstParty: true, category: 'first-party', wastedMs: 560 },
      ];
      const audits = lhr.audits!;
      audits['unused-javascript'] = makeOppAudit({
        id: 'unused-javascript',
        title: 'Reduce unused JavaScript',
        description: 'Remove unused JavaScript from initial Angular bundles.',
        score: 0.28,
        displayValue: 'Potential savings of 348 KiB',
        overallSavingsMs: 690,
        overallSavingsBytes: 356352,
        items: [
          {
            url: 'https://portal.finops.example/main.8e1c2a9b.js',
            totalBytes: 642000,
            wastedBytes: 298000,
          },
          {
            url: 'https://portal.finops.example/polyfills-zone.min.js',
            totalBytes: 86400,
            wastedBytes: 58352,
          },
        ],
      });
      audits['total-byte-weight'] = {
        id: 'total-byte-weight',
        title: 'Avoid enormous network payloads',
        description: 'Large network payloads correlate with slow initial portal hydration.',
        score: 0.38,
        scoreDisplayMode: 'numeric',
        displayValue: 'Total size was 3,420 KiB',
      };
      audits['dom-size'] = {
        id: 'dom-size',
        title: 'Avoid an excessive DOM size',
        description: 'A large DOM increases memory usage and change-detection cost.',
        score: 0.42,
        scoreDisplayMode: 'numeric',
        displayValue: '2,480 elements',
        details: {
          type: 'table',
          headings: [
            { key: 'statistic', valueType: 'text', label: 'Statistic' },
            { key: 'value', valueType: 'numeric', label: 'Value' },
          ],
          items: [
            { statistic: 'Total DOM Elements', value: 2480 },
            { statistic: 'Maximum DOM Depth', value: 21 },
            { statistic: 'Maximum Child Elements', value: 185 },
          ],
        },
      };
      audits['uses-rel-preload'] = makeOppAudit({
        id: 'uses-rel-preload',
        title: 'Preload key requests',
        description: 'Consider using `<link rel=preload>` to prioritize fetching resources requested later in page load.',
        score: 0.62,
        displayValue: 'Potential savings of 280 ms',
        overallSavingsMs: 280,
        items: [
          {
            url: 'https://portal.finops.example/@angular/core-chunk.mjs',
            totalBytes: 94000,
            wastedMs: 280,
          },
        ],
      });
      delete audits['render-blocking-resources'];
      delete audits['modern-image-formats'];
      ensurePerfAuditRef(lhr, 'uses-rel-preload', 'load-opportunities');
    });
  }

  if (presetId === 'drupal-nitropack') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://research.university.example/reports/climate-2026',
        { perf: 0.71, a11y: 0.95, bp: 0.92, seo: 0.98 },
        {
          fcp: [1520, '1.5 s', 0.90],
          lcp: [3050, '3.1 s', 0.69],
          tbt: [260, '260 ms', 0.75],
          cls: [0.029, '0.029', 0.98],
          si: [2480, '2.5 s', 0.84],
          tti: [3580, '3.6 s', 0.76],
          ttfb: [690, 'Root document took 690 ms', 0.42],
        },
      );
      lhr.stackPacks = [
        { id: 'drupal', title: 'Drupal' },
        { id: 'nitropack', title: 'NitroPack' },
      ];
      lhr.entities = [
        { name: 'research.university.example', isFirstParty: true, category: 'first-party', wastedMs: 120 },
        { name: 'NitroCDN', isFirstParty: false, category: 'cdn', wastedMs: 45 },
      ];
      const audits = lhr.audits!;
      audits['render-blocking-resources'] = makeOppAudit({
        id: 'render-blocking-resources',
        title: 'Eliminate render-blocking resources',
        description: 'Critical CSS aggregation and JS deferring can eliminate render blocking.',
        score: 0.52,
        displayValue: 'Potential savings of 390 ms',
        overallSavingsMs: 390,
        overallSavingsBytes: 51200,
        items: [
          {
            url: 'https://research.university.example/sites/default/files/css/css_9ab21.css',
            totalBytes: 51200,
            wastedMs: 390,
          },
        ],
      });
      audits['unused-css-rules'] = makeOppAudit({
        id: 'unused-css-rules',
        title: 'Reduce unused CSS',
        description: 'Attach theme libraries only on pages where the component is rendered.',
        score: 0.6,
        displayValue: 'Potential savings of 64 KiB',
        overallSavingsMs: 180,
        overallSavingsBytes: 65536,
        items: [
          {
            url: 'https://research.university.example/sites/default/files/css/views-grid.css',
            totalBytes: 74000,
            wastedBytes: 65536,
          },
        ],
      });
      audits['uses-responsive-images'] = makeOppAudit({
        id: 'uses-responsive-images',
        title: 'Properly size images',
        description: 'Serve responsive image styles matching viewport breakpoints.',
        score: 0.64,
        displayValue: 'Potential savings of 132 KiB',
        overallSavingsMs: 210,
        overallSavingsBytes: 135168,
        items: [
          {
            url: 'https://research.university.example/sites/default/files/2026-10/Arctic-Map-Full.jpg',
            totalBytes: 210000,
            wastedBytes: 135168,
          },
        ],
      });
      ensurePerfAuditRef(lhr, 'unused-css-rules', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'uses-responsive-images', 'load-opportunities');
    });
  }

  if (presetId === 'magento') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://store.hardware.example/en/industrial-sensors.html',
        { perf: 0.49, a11y: 0.82, bp: 0.88, seo: 0.90 },
        {
          fcp: [2650, '2.7 s', 0.58],
          lcp: [4480, '4.5 s', 0.31],
          tbt: [740, '740 ms', 0.30],
          cls: [0.142, '0.142', 0.72],
          si: [4120, '4.1 s', 0.52],
          tti: [6150, '6.2 s', 0.36],
          ttfb: [940, 'Root document took 940 ms', 0.25],
        },
      );
      // Heuristic detection via /static/version... & mage/cookies.js
      lhr.stackPacks = [];
      lhr.entities = [
        { name: 'store.hardware.example', isFirstParty: true, category: 'first-party', wastedMs: 520 },
        { name: 'Klaviyo', isFirstParty: false, category: 'marketing', wastedMs: 220 },
      ];
      const audits = lhr.audits!;
      audits['unused-javascript'] = makeOppAudit({
        id: 'unused-javascript',
        title: 'Reduce unused JavaScript',
        description: 'RequireJS catalog bundling increases parse time before add-to-cart interactivity.',
        score: 0.22,
        displayValue: 'Potential savings of 412 KiB',
        overallSavingsMs: 840,
        overallSavingsBytes: 421888,
        items: [
          {
            url: 'https://store.hardware.example/static/version1734120000/frontend/Magento/luma/en_GB/mage/cookies.js',
            totalBytes: 48200,
            wastedBytes: 31200,
          },
          {
            url: 'https://store.hardware.example/static/version1734120000/frontend/Magento/luma/en_GB/Magento_Catalog/js/bundle.js',
            totalBytes: 492000,
            wastedBytes: 390688,
          },
        ],
      });
      audits['unminified-javascript'] = makeOppAudit({
        id: 'unminified-javascript',
        title: 'Minify JavaScript',
        description: 'Minifying JavaScript files can reduce payload sizes and script parse time.',
        score: 0.48,
        displayValue: 'Potential savings of 94 KiB',
        overallSavingsMs: 260,
        overallSavingsBytes: 96256,
        items: [
          {
            url: 'https://store.hardware.example/static/version1734120000/frontend/Magento/luma/en_GB/Magento_Checkout/js/minicart.js',
            totalBytes: 138000,
            wastedBytes: 96256,
          },
        ],
      });
      audits['offscreen-images'] = makeOppAudit({
        id: 'offscreen-images',
        title: 'Defer offscreen images',
        description: 'Lazy-load product grid thumbnails below the fold.',
        score: 0.45,
        displayValue: 'Potential savings of 310 KiB',
        overallSavingsMs: 360,
        overallSavingsBytes: 317440,
        items: [
          {
            url: 'https://store.hardware.example/media/catalog/product/cache/sensor-array-gallery.jpg',
            totalBytes: 368000,
            wastedBytes: 317440,
          },
        ],
      });
      audits['font-display'] = {
        id: 'font-display',
        title: 'Ensure text remains visible during webfont load',
        description: 'Leverage `font-display` CSS to keep text visible while webfonts load.',
        score: 0,
        scoreDisplayMode: 'binary',
        displayValue: '2 webfonts missing font-display',
        details: {
          type: 'table',
          headings: [{ key: 'url', valueType: 'url', label: 'Font URL' }],
          items: [
            { url: 'https://store.hardware.example/static/version1734120000/frontend/Magento/luma/en_GB/fonts/Luma-Icons.woff2' },
          ],
        },
      };
      ensurePerfAuditRef(lhr, 'unminified-javascript', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'offscreen-images', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'font-display', 'diagnostics');
    });
  }

  if (presetId === 'nuxt') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://docs.devtools.example/guide/getting-started',
        { perf: 0.86, a11y: 0.96, bp: 1.0, seo: 0.95 },
        {
          fcp: [980, '1.0 s', 0.97],
          lcp: [2120, '2.1 s', 0.86],
          tbt: [95, '95 ms', 0.95],
          cls: [0.008, '0.008', 1.0],
          si: [1540, '1.5 s', 0.96],
          tti: [2410, '2.4 s', 0.91],
          ttfb: [185, 'Root document took 185 ms', 0.96],
        },
      );
      lhr.stackPacks = [];
      lhr.entities = [
        { name: 'docs.devtools.example', isFirstParty: true, category: 'first-party', wastedMs: 45 },
      ];
      const audits = lhr.audits!;
      audits['modern-image-formats'] = makeOppAudit({
        id: 'modern-image-formats',
        title: 'Serve images in next-gen formats',
        description: 'Serve documentation architecture diagrams in WebP or AVIF.',
        score: 0.68,
        displayValue: 'Potential savings of 112 KiB',
        overallSavingsMs: 180,
        overallSavingsBytes: 114688,
        items: [
          {
            url: 'https://docs.devtools.example/_nuxt/architecture-hero.82d9a1.png',
            totalBytes: 184000,
            wastedBytes: 114688,
          },
        ],
      });
      audits['uses-responsive-images'] = makeOppAudit({
        id: 'uses-responsive-images',
        title: 'Properly size images',
        description: 'Generate responsive image sizes for Retina and mobile viewports.',
        score: 0.72,
        displayValue: 'Potential savings of 78 KiB',
        overallSavingsMs: 130,
        overallSavingsBytes: 79872,
        items: [
          {
            url: 'https://docs.devtools.example/_nuxt/architecture-hero.82d9a1.png',
            totalBytes: 184000,
            wastedBytes: 79872,
          },
        ],
      });
      audits['offscreen-images'] = makeOppAudit({
        id: 'offscreen-images',
        title: 'Defer offscreen images',
        description: 'Lazy-load screenshots in collapsed API reference tabs.',
        score: 0.78,
        displayValue: 'Potential savings of 64 KiB',
        overallSavingsMs: 90,
        overallSavingsBytes: 65536,
        items: [
          {
            url: 'https://docs.devtools.example/_nuxt/cli-output-preview.png',
            totalBytes: 98000,
            wastedBytes: 65536,
          },
        ],
      });
      audits['prioritize-lcp-image'] = {
        id: 'prioritize-lcp-image',
        title: 'Preload Largest Contentful Paint image',
        description: 'Preload above-the-fold guide illustrations for faster LCP.',
        score: 0.55,
        scoreDisplayMode: 'numeric',
        displayValue: 'Potential savings of 220 ms',
        details: {
          type: 'opportunity',
          overallSavingsMs: 220,
          headings: [{ key: 'url', valueType: 'url', label: 'LCP Image URL' }],
          items: [{ url: 'https://docs.devtools.example/_nuxt/architecture-hero.82d9a1.png' }],
        },
      };
      delete audits['render-blocking-resources'];
      delete audits['unused-javascript'];
      if (audits['image-alt']) {
        audits['image-alt'] = { ...audits['image-alt'], score: 1, displayValue: undefined, details: undefined };
      }
      ensurePerfAuditRef(lhr, 'uses-responsive-images', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'offscreen-images', 'load-opportunities');
      ensurePerfAuditRef(lhr, 'prioritize-lcp-image', 'load-opportunities');
    });
  }

  if (presetId === 'wix') {
    return buildPresetFixture(presetId, (res, lhr) => {
      applyUrlAndScores(
        res,
        lhr,
        'https://artisan.bakery.example/',
        { perf: 0.62, a11y: 0.88, bp: 0.92, seo: 0.89 },
        {
          fcp: [2120, '2.1 s', 0.73],
          lcp: [3580, '3.6 s', 0.51],
          tbt: [390, '390 ms', 0.60],
          cls: [0.062, '0.062', 0.92],
          si: [3240, '3.2 s', 0.70],
          tti: [4580, '4.6 s', 0.58],
          ttfb: [610, 'Root document took 610 ms', 0.48],
        },
      );
      lhr.stackPacks = [];
      lhr.entities = [
        { name: 'artisan.bakery.example', isFirstParty: true, category: 'first-party', wastedMs: 110 },
        { name: 'Wix Static CDN', isFirstParty: false, category: 'cdn', wastedMs: 245 },
      ];
      const audits = lhr.audits!;
      audits['render-blocking-resources'] = makeOppAudit({
        id: 'render-blocking-resources',
        title: 'Eliminate render-blocking resources',
        description: 'Custom head embeds and stylesheets delay first contentful paint.',
        score: 0.46,
        displayValue: 'Potential savings of 420 ms',
        overallSavingsMs: 420,
        overallSavingsBytes: 56000,
        items: [
          {
            url: 'https://static.parastorage.com/services/custom-embed/head-widget.css',
            totalBytes: 56000,
            wastedMs: 420,
          },
        ],
      });
      audits['unused-javascript'] = makeOppAudit({
        id: 'unused-javascript',
        title: 'Reduce unused JavaScript',
        description: 'Remove unused custom code integrations from the page bundle.',
        score: 0.52,
        displayValue: 'Potential savings of 128 KiB',
        overallSavingsMs: 310,
        overallSavingsBytes: 131072,
        items: [
          {
            url: 'https://static.parastorage.com/services/wix-thunderbolt/dist/main.bundle.min.js',
            totalBytes: 245000,
            wastedBytes: 131072,
          },
        ],
      });
      audits['modern-image-formats'] = makeOppAudit({
        id: 'modern-image-formats',
        title: 'Serve images in next-gen formats',
        description: 'Ensure media assets are delivered in WebP via Wix Media Manager.',
        score: 0.61,
        displayValue: 'Potential savings of 175 KiB',
        overallSavingsMs: 240,
        overallSavingsBytes: 179200,
        items: [
          {
            url: 'https://static.wixstatic.com/media/sourdough-oven-hero.jpg',
            totalBytes: 262000,
            wastedBytes: 179200,
          },
        ],
      });
    });
  }

  return JSON.parse(JSON.stringify(TEST_LIGHTHOUSE_DATA)) as LighthouseReportResponse;
}

export function getTestJinaData(url = TEST_ANALYSIS_DATA.url): JinaExtractResult {
  const md = [
    '# Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
    '',
    'Search engines evaluate pages as structured semantic trees rather than flat bags of words. Clean HTML hierarchy, predictable internal linking and verified Core Web Vitals help crawlers extract entities efficiently.',
    '',
    '## 1. Heading Hierarchy & Semantic Clarity',
    '',
    'Maintain one descriptive `H1` element matching the primary search intent, followed by non-skipping `H2` and `H3` section boundaries. Each subheading should introduce concise supporting copy so passage-ranking signals stay unambiguous.',
    '',
    '- Audit heading depth regularly via [Google Search Central Documentation](https://developers.google.com/search/docs/appearance/structured-data).',
    '- Correlate on-page terms with [Chrome UX Report (CrUX) field data](https://developer.chrome.com/docs/crux/).',
    '',
    '## 2. Crawl Budget & Renderability',
    '',
    'Large sites waste crawl capacity on parameterised filter URLs, duplicate canonicals and client-rendered JavaScript shells. Pre-rendering critical content or serving clean semantic HTML ensures deterministic indexing.',
    '',
    '![Crawl budget vs render budget comparison](https://example.co.uk/assets/crawl-waterfall-diagram.png)',
    '',
    '## 3. Core Web Vitals & Field Speed',
    '',
    'Prioritise server TTFB, preloaded hero imagery for **Largest Contentful Paint (LCP)** and main-thread task splitting for **Interaction to Next Paint (INP)**. Avoid late-loading layout shifts above the fold so **CLS** remains below `0.1`.',
    '',
    '![Core Web Vitals field targets chart](https://example.co.uk/assets/core-web-vitals-chart.webp)',
  ].join('\n');

  return {
    ok: true,
    url,
    title: 'Technical SEO Architecture: Crawlability, Heading Structure & Core Web Vitals',
    description:
      'Practical guide to semantic HTML heading hierarchy, crawl efficiency and field Core Web Vitals.',
    content: md,
    format: 'markdown',
    engine: 'browser',
    tokens: 245,
    links: [
      {
        text: 'Google Search Central Documentation',
        url: 'https://developers.google.com/search/docs/appearance/structured-data',
      },
      {
        text: 'Chrome UX Report (CrUX) field data',
        url: 'https://developer.chrome.com/docs/crux/',
      },
    ],
    images: [
      {
        alt: 'Crawl budget vs render budget comparison',
        url: 'https://example.co.uk/assets/crawl-waterfall-diagram.png',
      },
      {
        alt: 'Core Web Vitals field targets chart',
        url: 'https://example.co.uk/assets/core-web-vitals-chart.webp',
      },
    ],
    fetchedAt: '2026-12-14T02:45:00.000Z',
    latencyMs: 420,
    citation: JINA_CITATION,
    isMock: true,
  };
}
