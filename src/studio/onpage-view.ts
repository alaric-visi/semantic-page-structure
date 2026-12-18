import {
  analyseOnPage,
  compareOnPageSources,
  concordance,
  LONG_SENTENCE_WORDS,
  markTerm,
  PLACEMENT_COLUMNS,
  splitSentences,
  toOnPageMarkdown,
  wordsOf,
  type OnPageAnalysisResult,
  type OnPageCheck,
  type OnPageCheckScale,
  type OnPageComparisonResult,
  type OnPageEntity,
  type OnPageTerm,
  type OnPageTermSet,
  type PlacementColumnId,
  type PlacementStatus,
} from '../lib/onpage-keyword-service';
import type { AnalysisResult, OnPageBlock, OnPageScrapeSource } from '../lib/types';
import type { Studio } from './context';
import { heroArcGaugeSvg } from './charts';
import { OnPageGraphController } from './onpage-graph';

const loadTestFixtures = () => import('../lib/test-data');

const STATUS_LABEL: Record<string, string> = {
  good: 'Good',
  warning: 'Needs work',
  poor: 'Fix first',
  info: 'Info',
  na: 'N/A',
};

const PLACE_LABELS: Record<PlacementColumnId, string> = {
  title: 'Title',
  meta: 'Meta',
  url: 'URL',
  h1: 'H1',
  subheadings: 'Subheadings',
  intro: 'Intro',
  alt: 'Alt',
};

const PLACEMENT_MARK: Record<
  PlacementStatus,
  { symbol: string; title: string; cls: string }
> = {
  exact: { symbol: '✓', title: 'Exact match', cls: 'op-mark-exact' },
  variant: { symbol: '≈', title: 'Variant (stem/plural)', cls: 'op-mark-variant' },
  partial: { symbol: '~', title: 'Words present separately', cls: 'op-mark-partial' },
  none: { symbol: '✕', title: 'Missing', cls: 'op-mark-none' },
  na: { symbol: '–', title: 'Not available', cls: 'op-mark-na' },
};

const CLUSTER_COLORS = [
  '#3fb3a6',
  '#e2775a',
  '#d0a035',
  '#c784d6',
  '#7fd8cc',
  '#9cc14a',
  '#63a4ff',
  '#f29e4c',
];

function toneForScore(score: number | null): string {
  if (score === null) return '#77736c';
  if (score >= 75) return '#9cc14a';
  if (score >= 50) return '#d0a035';
  return '#e5534b';
}

function buildFallbackSourceFromAnalysis(res: AnalysisResult): OnPageScrapeSource {
  const blocks = res.sections
    .filter((s) => s.level > 0 || s.excerpt)
    .flatMap((s) => {
      const items: OnPageScrapeSource['blocks'] = [];
      if (s.level > 0 && s.heading) {
        items.push({ type: 'heading', level: s.level, text: s.heading });
      }
      if (s.excerpt) {
        items.push({ type: 'para', level: 0, text: s.excerpt });
      }
      return items;
    });
  return {
    kind: 'url',
    label: res.url,
    url: res.url,
    title: res.meta.title || res.url,
    blocks,
    page: {
      url: res.url,
      headAvailable: Boolean(res.meta.title || res.meta.description),
      title: { text: res.meta.title, count: res.meta.title ? 1 : 0 },
      metaDescription: {
        text: res.meta.description,
        count: res.meta.description ? 1 : 0,
      },
      robots: {
        content: res.meta.robots,
        noindex: /\b(noindex|none)\b/i.test(res.meta.robots),
        nofollow: /\b(nofollow|none)\b/i.test(res.meta.robots),
      },
      canonical: {
        count: res.meta.canonical ? 1 : 0,
        href: res.meta.canonical,
      },
      lang: res.meta.lang,
      viewport: true,
      og: { title: '', description: '', image: '' },
      twitterCard: '',
      hreflangCount: 0,
      schema: { types: [], invalid: 0 },
      images: {
        total: res.meta.images,
        missingAlt: res.meta.images_missing_alt,
        emptyAlt: 0,
        missingExamples: [],
        alts: [],
      },
      h1: res.meta.h1s,
      ctaTexts: [],
      hasPasswordField: false,
      pageWords: res.meta.word_count,
      links: {
        total: res.meta.internal_links + res.meta.external_links,
        internal: res.meta.internal_links,
        external: res.meta.external_links,
        nofollow: 0,
        empty: 0,
        generic: [],
      },
    },
    http: res.http_status
      ? {
          status: res.http_status,
          statusText: res.http_status === 200 ? 'OK' : '',
          requestedUrl: res.requested_url,
          finalUrl: res.url,
          redirects: [],
          headers: {},
          timing: {},
          bytes: 0,
          transferBytes: 0,
          truncated: false,
        }
      : null,
  };
}

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function createOnPageView(studio: Studio) {
  const { $, esc, fmt, state } = studio;
  let graphCtrl: OnPageGraphController | null = null;

  function recompute(): void {
    state.onPageError = null;
    state.onPageResult = null;
    if (!state.onPageSource) return;
    try {
      state.onPageResult = analyseOnPage(state.onPageSource, {
        removeStopwords: state.onPageRemoveStopwords,
        stemWords: state.onPageStemWords,
        minPhraseWords: state.onPageMinPhraseWords,
        maxKeywords: state.onPageMaxKeywords,
        graphNodes: state.onPageGraphNodes,
        target: state.onPageTarget,
        secondary: state.onPageSecondary,
      });
    } catch (err) {
      state.onPageError = err instanceof Error ? err.message : String(err);
    }
  }

  function resetOnPageForPage(result: AnalysisResult): void {
    state.onPageSource = result.onpage_source
      ? (JSON.parse(JSON.stringify(result.onpage_source)) as OnPageScrapeSource)
      : buildFallbackSourceFromAnalysis(result);
    state.onPageTarget =
      result.main_topic?.keyword || result.keywords[0]?.keyword || '';
    const secondarySeeds = result.keywords
      .filter((k) => k.keyword.toLowerCase() !== state.onPageTarget.toLowerCase())
      .slice(0, 3)
      .map((k) => k.keyword);
    state.onPageSecondary = secondarySeeds.join(', ');
    state.onPageSelectedTerm = null;
    state.onPageKwFilter = '';
    state.onPageKwSort = { key: 'rank', dir: 'desc' };
    state.onPageCompetitors = [];
    state.onPageCompareError = null;
    state.onPageCompareLoading = false;
    state.onPageCompareGapTerm = null;
    state.onPageShowAllRecs = false;
    recompute();
  }

  function renderScaleBar(scale: OnPageCheckScale): string {
    const span = Math.max(1, scale.max - scale.min);
    const pct = Math.max(
      0,
      Math.min(100, ((scale.value - scale.min) / span) * 100)
    );
    const segs = scale.bands
      .map(([lo, hi, tone]) => {
        const w = Math.max(0, ((hi - lo) / span) * 100);
        return `<span class="op-scale-seg op-tone-${tone}" style="width:${w.toFixed(1)}%"></span>`;
      })
      .join('');
    return `
      <div class="op-scale-wrap" aria-hidden="true">
        <div class="op-scale-track">
          ${segs}
          <span class="op-scale-marker" style="left:${pct.toFixed(1)}%"></span>
        </div>
        <div class="op-scale-bounds">
          <span>${esc(scale.min)}${esc(scale.unit)}</span>
          <span>${esc(scale.max)}${esc(scale.unit)}</span>
        </div>
      </div>
    `;
  }

  function renderCheckCard(c: OnPageCheck): string {
    return `
      <div class="op-check-card op-status-${esc(c.status)}">
        <div class="op-check-top">
          <div class="op-check-label">${esc(c.label)}</div>
          <span class="op-badge op-badge-${esc(c.status)}">${esc(c.value)}</span>
        </div>
        ${c.scale ? renderScaleBar(c.scale) : ''}
        <p class="op-check-detail">${esc(c.detail)}</p>
        ${
          c.recommendation
            ? `<div class="op-check-rec"><strong>Recommendation:</strong> ${esc(c.recommendation)}</div>`
            : ''
        }
      </div>
    `;
  }

  function renderSpreadSparkline(
    spread: { bins: number[]; first: number; coverage: number } | undefined
  ): string {
    if (!spread || !spread.bins.length) return '<span class="muted">—</span>';
    const max = Math.max(1, ...spread.bins);
    const bars = spread.bins
      .map((val, idx) => {
        const h = val ? Math.max(3, Math.round((Math.sqrt(val) / Math.sqrt(max)) * 14)) : 1;
        const opacity = val ? 0.92 : 0.16;
        return `<rect x="${idx * 3}" y="${15 - h}" width="2" height="${h}" rx="0.5" fill="currentColor" opacity="${opacity}"/>`;
      })
      .join('');
    return `
      <div class="op-spread-cell" title="First appears at ${spread.first}% · Covers ${spread.coverage}/10 page sections">
        <svg class="op-spark" width="${spread.bins.length * 3}" height="16" viewBox="0 0 ${spread.bins.length * 3} 16" aria-hidden="true">${bars}</svg>
        <span class="op-spread-meta">${spread.coverage}/10 · @${spread.first}%</span>
      </div>
    `;
  }

  function renderMarkedText(text: string, marks: Array<[number, number]>, cls = 'op-kwic-mark'): string {
    if (!marks.length) return esc(text);
    let cursor = 0;
    let html = '';
    for (const [a, b] of marks) {
      if (a > cursor) html += esc(text.slice(cursor, a));
      html += `<mark class="${cls}">${esc(text.slice(a, b))}</mark>`;
      cursor = b;
    }
    if (cursor < text.length) html += esc(text.slice(cursor));
    return html;
  }

  function renderConcordancePanel(res: OnPageAnalysisResult): string {
    if (!state.onPageSelectedTerm || !state.onPageSource) return '';
    const sel = state.onPageSelectedTerm;
    const hit = concordance(state.onPageSource, sel.word, {
      stem: state.onPageStemWords,
      limit: 12,
      also: sel.also,
    });

    return `
      <div class="bento-card op-concordance-card" id="opConcordancePanel">
        <div class="bento-card-head">
          <div>
            <h3>Sentence Concordance: &ldquo;${esc(sel.word)}&rdquo;</h3>
            <p class="op-subnote">${fmt(hit.total)} match${hit.total === 1 ? '' : 'es'} across ${fmt(hit.sentences)} sentence${hit.sentences === 1 ? '' : 's'} (clean prose of ${esc(res.title || res.url)})</p>
          </div>
          <div class="op-inline-actions">
            <button type="button" class="btn btn-xs" id="opShowInSourceBtn">Highlight in Source Text →</button>
            <button type="button" class="btn btn-xs" id="opCloseConcordance">Close</button>
          </div>
        </div>
        ${
          hit.items.length
            ? `<ol class="op-concordance-list">${hit.items
                .map((it) => `<li>${renderMarkedText(it.text, it.marks)}</li>`)
                .join('')}</ol>`
            : '<p class="op-subnote">No verbatim prose sentence occurrences found for this term.</p>'
        }
      </div>
    `;
  }

  function filteredAndSortedRows(
    res: OnPageAnalysisResult,
    set: OnPageTermSet
  ): Array<{ t: OnPageTerm & Partial<OnPageEntity>; idx: number }> {
    const base = (
      set === 'frequency'
        ? res.highFrequencyKeywords
        : set === 'phrase'
          ? res.keyPhrases
          : set === 'related'
            ? res.relatedTerms
            : res.entities
    ) as Array<OnPageTerm & Partial<OnPageEntity>>;

    const withIdx = base.map((t, idx) => ({ t, idx }));
    const { key, dir } = state.onPageKwSort;
    if (key !== 'rank') {
      const m = dir === 'asc' ? 1 : -1;
      withIdx.sort((a, b) => {
        let va: string | number = 0;
        let vb: string | number = 0;
        if (key === 'term') {
          va = a.t.word;
          vb = b.t.word;
          return va.localeCompare(vb) * m || a.idx - b.idx;
        }
        if (key === 'freq') {
          va = a.t.freq;
          vb = b.t.freq;
        } else if (key === 'density') {
          va = a.t.density ?? a.t.lift ?? 0;
          vb = b.t.density ?? b.t.lift ?? 0;
        } else if (key === 'tfidf') {
          va = a.t.tfidf ?? -1;
          vb = b.t.tfidf ?? -1;
        } else if (key === 'first') {
          va = a.t.spread?.first ?? 100;
          vb = b.t.spread?.first ?? 100;
        }
        return (Number(va) - Number(vb)) * m || a.idx - b.idx;
      });
    }

    const q = state.onPageKwFilter.trim().toLowerCase();
    if (!q) return withIdx;
    return withIdx.filter(({ t }) =>
      [t.word, ...(t.forms ?? []), ...(t.also ?? [])].some((s) => s.toLowerCase().includes(q))
    );
  }

  function renderAuditTab(res: OnPageAnalysisResult): string {
    const contentChecks = res.score.groups.content?.checks ?? [];
    const onPageChecks = res.score.groups.onPage?.checks ?? [];
    const serp = res.onPage?.serp;
    const http = res.http;

    const titleLen = serp ? Array.from(serp.title).length : 0;
    const descLen = serp ? Array.from(serp.description).length : 0;

    return `
      <div class="op-tab-grid">
        ${
          serp
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Google SERP Preview &amp; Head Extraction</h3>
              <span class="op-badge op-badge-${serp.headAvailable ? 'good' : 'warning'}">${
                serp.headAvailable ? '<head> Verified' : 'No <head> Found'
              }</span>
            </div>
            <div class="op-serp-box">
              <div class="op-serp-url">${esc(serp.displayUrl || res.url)}</div>
              <div class="op-serp-title">${esc(serp.title || '(Untitled Page)')}</div>
              <div class="op-serp-desc">${esc(
                serp.description ||
                  serp.fallbackSnippet ||
                  'No meta description provided — search engines will generate a snippet from the opening copy.'
              )}</div>
            </div>
            <div class="op-serp-meters">
              <span class="op-pill">Title: <strong>${titleLen}</strong> chars (target 30–60)</span>
              <span class="op-pill">Description: <strong>${descLen}</strong> chars (target 70–160)</span>
              ${
                res.onPage?.schemaTypes.length
                  ? `<span class="op-pill">Schema: <strong>${esc(res.onPage.schemaTypes.slice(0, 4).join(', '))}</strong></span>`
                  : '<span class="op-pill">Schema: <strong>None</strong></span>'
              }
              ${
                http
                  ? `<span class="op-pill">Scrape: <strong>HTTP ${http.status}</strong>${
                      http.timing.ttfbMs ? ` · TTFB ${http.timing.ttfbMs} ms` : ''
                    }${http.bytes ? ` · ${formatBytes(http.bytes)}` : ''}</span>`
                  : ''
              }
            </div>
          </div>
        `
            : ''
        }

        <div class="bento-card">
          <div class="bento-card-head">
            <h3>Content Readability &amp; Depth Checks</h3>
            <span class="op-score-chip" style="color:${toneForScore(res.score.groups.content?.score ?? null)}">${
              res.score.groups.content?.score ?? '—'
            } / 100</span>
          </div>
          <div class="op-checks-grid">
            ${contentChecks.map(renderCheckCard).join('')}
          </div>
        </div>

        ${
          onPageChecks.length
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>On-Page Technical &amp; HTTP Scrape Audits</h3>
              <span class="op-score-chip" style="color:${toneForScore(res.score.groups.onPage?.score ?? null)}">${
                res.score.groups.onPage?.score ?? '—'
              } / 100</span>
            </div>
            <div class="op-checks-grid op-checks-grid-3">
              ${onPageChecks.map(renderCheckCard).join('')}
            </div>
          </div>
        `
            : ''
        }

        ${
          res.onPage?.outline.length
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Cleaned Content Heading Outline (${res.onPage.outline.length})</h3>
              <span class="muted">Extracted after boilerplate &amp; chrome removal</span>
            </div>
            <ol class="op-outline-list">
              ${res.onPage.outline
                .map(
                  (h) => `
                <li class="op-outline-item op-lvl-${h.level}">
                  <span class="op-htag">H${h.level}</span>
                  <span>${esc(h.text)}</span>
                </li>`
                )
                .join('')}
            </ol>
          </div>
        `
            : ''
        }
      </div>
    `;
  }

  function renderKeywordsTab(res: OnPageAnalysisResult): string {
    const set = state.onPageTermSet;
    const graph = res.graphs[set];
    const rows = filteredAndSortedRows(res, set);

    const noteMap: Record<OnPageTermSet, string> = {
      frequency:
        'Single words or phrases ranked by frequency with Zipf TF-IDF (19,846-word English reference) and 7-zone Appears-in badges.',
      phrase:
        'Repeated 2–3 word phrases sorted by prominence with subsumed bigrams folded into stronger trigrams.',
      related:
        'Co-occurring terms within ±5 words of top page keywords ranked by Dunning log-likelihood (G²).',
      entities:
        'Heuristic proper-noun detection from prose capitalisation & context clues (Person, Organisation, Place, Acronym).',
    };

    const sortArrow = (k: Studio['state']['onPageKwSort']['key']) =>
      state.onPageKwSort.key === k ? (state.onPageKwSort.dir === 'asc' ? ' ↑' : ' ↓') : '';

    return `
      <div class="op-tab-grid">
        <div id="opConcordanceMount">${renderConcordancePanel(res)}</div>

        <div class="bento-card">
          <div class="op-kw-toolbar">
            <div class="seg" id="opTermSetSeg" role="group" aria-label="Term sets">
              <button type="button" data-op-set="frequency" class="${set === 'frequency' ? 'on' : ''}">Keywords (${res.highFrequencyKeywords.length})</button>
              <button type="button" data-op-set="phrase" class="${set === 'phrase' ? 'on' : ''}">Phrases (${res.keyPhrases.length})</button>
              <button type="button" data-op-set="related" class="${set === 'related' ? 'on' : ''}">Related G² (${res.relatedTerms.length})</button>
              <button type="button" data-op-set="entities" class="${set === 'entities' ? 'on' : ''}">Entities (${res.entities.length})</button>
            </div>
            <div class="seg" id="opKwDisplaySeg" role="group" aria-label="Display mode">
              <button type="button" data-op-disp="table" class="${state.onPageKwDisplay === 'table' ? 'on' : ''}">Table</button>
              <button type="button" data-op-disp="graph" class="${state.onPageKwDisplay === 'graph' ? 'on' : ''}">Knowledge Graph (${graph.topics.length} topics)</button>
            </div>
          </div>

          <p class="op-subnote">${esc(noteMap[set])}</p>

          ${
            state.onPageKwDisplay === 'graph'
              ? `
            <div class="op-graph-panel">
              <div class="op-graph-toolbar">
                <input id="opGraphSearch" type="search" class="text-input op-graph-search" placeholder="Highlight term in graph…" autocomplete="off" />
                <label class="op-check-label">
                  <span>Min Ochiai link</span>
                  <input id="opGraphStrength" type="range" min="0" max="80" step="5" value="0" />
                  <span id="opGraphStrengthVal">0%</span>
                </label>
                <label class="op-check-label">
                  <input id="opGraphLabels" type="checkbox" checked />
                  <span>All labels</span>
                </label>
                <span class="spacer"></span>
                <button type="button" class="btn btn-xs" id="opGraphZoomIn" title="Zoom in">+</button>
                <button type="button" class="btn btn-xs" id="opGraphZoomOut" title="Zoom out">−</button>
                <button type="button" class="btn btn-xs" id="opGraphFit">Fit</button>
                <button type="button" class="btn btn-xs" id="opGraphExpand">Full screen</button>
                <button type="button" class="btn btn-xs" id="opGraphPng">Download PNG</button>
              </div>
              <div class="op-graph-frame" id="opGraphFrame">
                <canvas id="opCoocCanvas" class="op-cooc-canvas"></canvas>
                <div class="op-graph-tooltip" id="opGraphTooltip" hidden></div>
              </div>
              <div class="op-graph-meta">
                <div class="op-topic-legend" id="opTopicLegend" aria-label="Louvain topic clusters (click to isolate)"></div>
                <div class="op-subnote" id="opGraphSummary"></div>
              </div>
            </div>
          `
              : `
            <div class="op-table-filter-bar">
              <input id="opKwFilterInput" type="search" class="text-input op-kw-filter-input" value="${esc(state.onPageKwFilter)}" placeholder="Filter ${esc(set)} (word, variant form, alias)…" autocomplete="off" />
              <span class="op-subnote" style="margin:0">Showing <strong>${rows.length}</strong> of <strong>${
                set === 'frequency'
                  ? res.highFrequencyKeywords.length
                  : set === 'phrase'
                    ? res.keyPhrases.length
                    : set === 'related'
                      ? res.relatedTerms.length
                      : res.entities.length
              }</strong> · Click any term row for Sentence Concordance</span>
            </div>
            ${
              rows.length
                ? `
              <div class="op-table-scroll">
                <table class="op-table">
                  <thead>
                    <tr>
                      <th><button type="button" class="op-sort-btn" data-op-sort="term">Term${sortArrow('term')}</button></th>
                      <th><button type="button" class="op-sort-btn" data-op-sort="freq">Freq${sortArrow('freq')}</button></th>
                      <th><button type="button" class="op-sort-btn" data-op-sort="density">${
                        set === 'related' ? 'Lift (G²)' : set === 'entities' ? 'Type' : `Density${sortArrow('density')}`
                      }</button></th>
                      ${
                        set === 'frequency' || set === 'phrase'
                          ? `<th><button type="button" class="op-sort-btn" data-op-sort="tfidf">TF-IDF${sortArrow('tfidf')}</button></th><th>Appears in</th>`
                          : ''
                      }
                      <th><button type="button" class="op-sort-btn" data-op-sort="first">Spread${sortArrow('first')}</button></th>
                      <th>Intent</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${rows
                      .map(({ t: item, idx }) => {
                        const isSel = state.onPageSelectedTerm?.key === item.key;
                        const alsoAttr = item.also?.length ? esc(item.also.join('|')) : '';
                        const clusterIdx = idx < graph.nodes ? (graph.clusters[idx] ?? -1) : -2;
                        const dotHtml =
                          clusterIdx >= 0
                            ? `<span class="op-cluster-dot" style="background:${CLUSTER_COLORS[clusterIdx % CLUSTER_COLORS.length]}" title="Topic: ${esc(graph.topics[clusterIdx]?.name || '')}"></span>`
                            : clusterIdx === -1
                              ? `<span class="op-cluster-dot is-hollow" title="In graph, unclustered"></span>`
                              : '';

                        const col3 =
                          set === 'related'
                            ? `${item.lift ?? '—'}× (${item.total ?? item.freq} total)`
                            : set === 'entities'
                              ? `<span class="op-intent-pill">${esc(item.type ?? 'Name')}</span>`
                              : `${(item.density ?? 0).toFixed(2)}%`;

                        return `
                          <tr class="op-term-row ${isSel ? 'is-selected' : ''}" data-op-term="${esc(item.word)}" data-op-key="${esc(item.key)}" data-op-also="${alsoAttr}" tabindex="0">
                            <td>
                              <div class="op-term-main">${dotHtml}${esc(item.word)}</div>
                              ${
                                item.forms && item.forms.length > 1
                                  ? `<div class="op-term-forms">+${item.forms.length - 1} form${item.forms.length > 2 ? 's' : ''}: ${esc(item.forms.slice(1, 4).join(', '))}</div>`
                                  : ''
                              }
                            </td>
                            <td><strong>${fmt(item.freq)}</strong></td>
                            <td>${col3}</td>
                            ${
                              set === 'frequency' || set === 'phrase'
                                ? `<td>${item.tfidf != null ? item.tfidf.toFixed(4) : '—'}</td>
                                  <td>${
                                    item.places?.length
                                      ? item.places
                                          .map(
                                            (p) =>
                                              `<span class="op-place-chip ${p === 'title' || p === 'h1' ? 'is-strong' : ''}">${esc(PLACE_LABELS[p])}</span>`
                                          )
                                          .join('')
                                      : '<span class="muted">—</span>'
                                  }</td>`
                                : ''
                            }
                            <td>${renderSpreadSparkline(item.spread)}</td>
                            <td>${
                              item.intent
                                ? `<span class="op-intent-pill op-intent-${esc(item.intent)}">${esc(item.intent)}</span>`
                                : '<span class="muted">—</span>'
                            }</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
                : '<p class="op-subnote">No terms match your filter or extraction thresholds.</p>'
            }
          `
          }
        </div>
      </div>
    `;
  }

  function renderPlacementTab(res: OnPageAnalysisResult): string {
    const t = res.target;
    const sec = res.secondary;
    const p = res.placement;

    return `
      <div class="op-tab-grid">
        ${
          t
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Target Keyword Audit: &ldquo;${esc(t.term)}&rdquo;</h3>
              <span class="op-score-chip" style="color:${toneForScore(res.score.groups.target?.score ?? null)}">${
                res.score.groups.target?.score ?? '—'
              } / 100</span>
            </div>
            <div class="op-target-kpis">
              <div class="op-kpi-mini">
                <div class="op-kpi-label">Total Uses</div>
                <div class="op-kpi-val">${fmt(t.uses)} <span class="muted">(${t.exact} exact, ${t.variant} variant)</span></div>
              </div>
              <div class="op-kpi-mini">
                <div class="op-kpi-label">Density</div>
                <div class="op-kpi-val">${t.density.toFixed(2)}%</div>
              </div>
              <div class="op-kpi-mini">
                <div class="op-kpi-label">Keyword Intent</div>
                <div class="op-kpi-val">${esc(t.intent ?? 'Informational / Unmarked')}${
                  t.intentSignals.length ? ` <span class="muted">(${esc(t.intentSignals.slice(0, 3).join(', '))})</span>` : ''
                }</div>
              </div>
              <div class="op-kpi-mini">
                <div class="op-kpi-label">Variants Found</div>
                <div class="op-kpi-val">${esc(t.variants.length ? t.variants.slice(0, 4).join(', ') : 'None')}</div>
              </div>
            </div>
            <div class="op-checks-grid op-checks-grid-3" style="margin-top:16px">
              ${t.checks.map(renderCheckCard).join('')}
            </div>
          </div>
        `
            : `
          <div class="bento-card">
            <h3>No Target Keyword Set</h3>
            <p class="op-subnote">Enter a target keyword above to score exact/variant placement across Title, H1, URL, Meta Description, Subheadings, First 100 Words, Image Alt Text, Content Usage, and Search Intent Alignment.</p>
          </div>
        `
        }

        ${
          sec.length
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Secondary Keywords (${sec.length})</h3>
              <span class="muted">Tracked across all 7 zones without affecting Target Keyword score</span>
            </div>
            <div class="op-sec-grid">
              ${sec
                .map((k) => {
                  const hits = PLACEMENT_COLUMNS.filter(
                    (c) => k.placements[c.id] === 'exact' || k.placements[c.id] === 'variant'
                  ).length;
                  return `
                    <div class="op-kpi-mini">
                      <div class="op-kpi-label">${esc(k.term)}</div>
                      <div class="op-kpi-val">${fmt(k.uses)} uses · ${k.density.toFixed(2)}%</div>
                      <div class="op-term-forms">${hits}/7 zones (${k.exact} exact, ${k.variant} variant)</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
            : ''
        }

        ${
          p
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>7-Zone Prominence Matrix</h3>
              <span class="muted">✓ exact · ≈ variant · ~ partial · ✕ missing · – N/A</span>
            </div>
            <div class="op-table-scroll">
              <table class="op-table op-placement-table">
                <thead>
                  <tr>
                    <th>Term</th>
                    ${p.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${p.rows
                    .map(
                      (row) => `
                    <tr class="${row.kind === 'target' ? 'is-target-row' : ''}">
                      <td>
                        <strong>${esc(row.term)}</strong>
                        ${
                          row.kind === 'target'
                            ? '<span class="op-target-badge">Target</span>'
                            : row.kind === 'secondary'
                              ? '<span class="op-secondary-badge">Secondary</span>'
                              : ''
                        }
                      </td>
                      ${p.columns
                        .map((col) => {
                          const cell = row.cells[col.id];
                          const meta = PLACEMENT_MARK[cell];
                          return `<td class="op-cell-center"><span class="op-mark ${meta.cls}" title="${esc(meta.title)}">${meta.symbol}</span></td>`;
                        })
                        .join('')}
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;
  }

  function renderSourceTab(res: OnPageAnalysisResult): string {
    const src = state.onPageSource;
    if (!src) return '';
    const st = res.stats;
    const http = res.http;
    const sel = state.onPageSelectedTerm;
    const longSet = new Set(res.longSentences.map((s) => s.text));
    const isProse = (b: OnPageBlock) =>
      b.type === 'para' || (b.type === 'list' && b.text.split(' ').length >= 5);

    const renderBlockSentences = (b: OnPageBlock) => {
      const prose = isProse(b);
      return splitSentences(b.text)
        .map((sentence) => {
          const words = wordsOf(sentence).length;
          const isLong =
            state.onPageHighlightLong &&
            (longSet.has(sentence) || (prose && words > LONG_SENTENCE_WORDS));
          const marks = sel
            ? markTerm(sentence, sel.word, { stem: state.onPageStemWords, also: sel.also })
            : [];
          const inner = renderMarkedText(sentence, marks);
          return isLong
            ? `<span class="op-long-sentence" title="${words} words (>${LONG_SENTENCE_WORDS}w)">${inner}</span>`
            : inner;
        })
        .join(' ');
    };

    const share = st.pageWords
      ? `${Math.min(100, Math.round((st.wordsProcessed / st.pageWords) * 100))}%`
      : '—';

    return `
      <div class="op-tab-grid">
        <div class="bento-card">
          <div class="bento-card-head">
            <h3>Extracted Source Diagnostics (${src.blocks.length} blocks)</h3>
            <label class="op-check-label">
              <input type="checkbox" id="opToggleHighlightLong" ${state.onPageHighlightLong ? 'checked' : ''} />
              <span>Highlight long sentences (&gt; ${LONG_SENTENCE_WORDS} words)</span>
            </label>
          </div>
          <div class="op-target-kpis">
            <div class="op-kpi-mini"><div class="op-kpi-label">Clean Words</div><div class="op-kpi-val">${fmt(st.wordsProcessed)}</div></div>
            <div class="op-kpi-mini"><div class="op-kpi-label">Unique Words</div><div class="op-kpi-val">${fmt(st.uniqueWords)}</div></div>
            <div class="op-kpi-mini"><div class="op-kpi-label">Sentences</div><div class="op-kpi-val">${fmt(st.sentenceCount)}</div></div>
            <div class="op-kpi-mini"><div class="op-kpi-label">Avg Sentence Length</div><div class="op-kpi-val">${st.avgSentenceLength} words</div></div>
            <div class="op-kpi-mini"><div class="op-kpi-label">Content / Page Share</div><div class="op-kpi-val">${share}</div></div>
            ${
              http
                ? `<div class="op-kpi-mini"><div class="op-kpi-label">HTTP / TTFB</div><div class="op-kpi-val">${http.status} · ${http.timing.ttfbMs ?? '—'} ms</div></div>
                   <div class="op-kpi-mini"><div class="op-kpi-label">Payload (Wire / Raw)</div><div class="op-kpi-val">${formatBytes(http.transferBytes)} / ${formatBytes(http.bytes)}</div></div>`
                : ''
            }
          </div>
          <p class="op-subnote" style="margin-top:12px; margin-bottom:0">
            ${
              sel
                ? `Active term highlighted in blocks: <strong>“${esc(sel.word)}”</strong>`
                : 'Tip: Select any term in Keywords & Knowledge Graph to highlight every occurrence inline below.'
            }
          </p>
        </div>

        ${
          res.longSentences.length
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Longest Prose Sentences (${res.longSentences.length} flagged)</h3>
              <span class="muted">Splitting sentences over ${LONG_SENTENCE_WORDS} words boosts Flesch Readability fastest</span>
            </div>
            <ol class="op-concordance-list">
              ${res.longSentences
                .map(
                  (ls) =>
                    `<li><span class="op-badge op-badge-warning" style="margin-right:8px">${ls.words} words</span>${esc(ls.text)}</li>`
                )
                .join('')}
            </ol>
          </div>
        `
            : ''
        }

        <div class="bento-card">
          <div class="bento-card-head">
            <h3>Extracted Content Blocks</h3>
            <span class="muted">Boilerplate navigation, ads, cookie banners &amp; footnote sections stripped</span>
          </div>
          <div class="op-extracted-blocks">
            ${src.blocks
              .slice(0, 400)
              .map((b) => {
                if (b.type === 'heading') {
                  return `<div class="op-extracted-h"><span class="op-htag">${b.level ? `H${b.level}` : 'Heading'}</span> <span>${renderBlockSentences(b)}</span></div>`;
                }
                if (b.type === 'list') {
                  return `<div class="op-extracted-li">• ${renderBlockSentences(b)}</div>`;
                }
                return `<p class="op-extracted-p">${renderBlockSentences(b)}</p>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  function buildComparison(res: OnPageAnalysisResult): OnPageComparisonResult | null {
    if (!state.onPageSource || !state.onPageCompetitors.length) return null;
    const compResults = state.onPageCompetitors
      .map((c) => {
        try {
          return { source: c.source, label: c.label, results: analyseOnPage(c.source) };
        } catch {
          return null;
        }
      })
      .filter(
        (x): x is { source: OnPageScrapeSource; label: string; results: OnPageAnalysisResult } =>
          x !== null
      );
    if (!compResults.length) return null;
    return compareOnPageSources({ source: state.onPageSource, results: res }, compResults);
  }

  function renderCompareTab(res: OnPageAnalysisResult): string {
    const compResults = state.onPageCompetitors
      .map((c) => {
        try {
          return { source: c.source, label: c.label, results: analyseOnPage(c.source) };
        } catch {
          return null;
        }
      })
      .filter(
        (x): x is { source: OnPageScrapeSource; label: string; results: OnPageAnalysisResult } =>
          x !== null
      );

    const comparison =
      state.onPageSource && compResults.length
        ? compareOnPageSources({ source: state.onPageSource, results: res }, compResults)
        : null;

    let gapExamplesHtml = '';
    if (state.onPageCompareGapTerm && compResults.length) {
      const term = state.onPageCompareGapTerm;
      const snips: Array<{ label: string; text: string }> = [];
      for (const comp of compResults) {
        const hit = concordance(comp.source, term, { stem: true, limit: 2 });
        for (const item of hit.items) {
          snips.push({ label: comp.label, text: item.text });
        }
      }
      gapExamplesHtml = `
        <div class="op-gap-examples">
          <div class="bento-card-head">
            <h4>Competitor Examples for &ldquo;${esc(term)}&rdquo;</h4>
            <button type="button" class="btn btn-xs" id="opCloseGapExamples">Close</button>
          </div>
          ${
            snips.length
              ? `<ul>${snips
                  .map((s) => `<li><strong>${esc(s.label)}:</strong> ${esc(s.text)}</li>`)
                  .join('')}</ul>`
              : '<p class="op-subnote">No sentence snippets found.</p>'
          }
        </div>
      `;
    }

    return `
      <div class="op-tab-grid">
        <div class="bento-card">
          <div class="bento-card-head">
            <h3>Competitor Topic &amp; Entity Gap Analysis</h3>
            <button type="button" class="btn btn-xs" id="opLoadDemoCompetitors">Load Competitor Test Fixtures</button>
          </div>
          <p class="op-subnote">Compare your page against up to 4 public competitor URLs (fetched safely via SSRF-guarded server proxy) or load built-in competitor fixtures.</p>
          <div class="op-compare-input-row">
            <textarea id="opCompUrls" class="textarea-input op-comp-textarea" rows="3" placeholder="https://competitor-one.com/guide&#10;https://competitor-two.com/checklist"></textarea>
            <div class="op-compare-actions">
              <button type="button" class="btn btn-sm" id="opRunCompareBtn" ${
                state.onPageCompareLoading ? 'disabled' : ''
              }>${state.onPageCompareLoading ? 'Fetching…' : 'Compare Competitor URLs'}</button>
              ${
                state.onPageCompetitors.length
                  ? `<button type="button" class="btn btn-xs" id="opClearCompetitors">Clear (${state.onPageCompetitors.length})</button>`
                  : ''
              }
            </div>
          </div>
          ${
            state.onPageCompareError
              ? `<div class="op-error-banner">${esc(state.onPageCompareError)}</div>`
              : ''
          }
        </div>

        ${
          comparison
            ? `
          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Page vs Competitor Benchmark (${comparison.competitorCount} compared)</h3>
            </div>
            <div class="op-table-scroll">
              <table class="op-table op-compare-table">
                <thead>
                  <tr>
                    <th>Page</th>
                    <th>Score</th>
                    <th>Words</th>
                    <th>Readability</th>
                    <th>Intent</th>
                    <th>Entities</th>
                    <th>Distinctive Terms</th>
                  </tr>
                </thead>
                <tbody>
                  ${comparison.pages
                    .map(
                      (p, i) => `
                    <tr class="${i === 0 ? 'is-target-row' : ''}">
                      <td><strong>${esc(p.label)}</strong><div class="op-term-forms">${esc(p.title || p.url)}</div></td>
                      <td><strong style="color:${toneForScore(p.score)}">${p.score}/100</strong></td>
                      <td>${fmt(p.words)}</td>
                      <td>${p.readability}</td>
                      <td><span class="op-intent-pill op-intent-${esc(p.intent)}">${esc(p.intent)}</span></td>
                      <td>${p.entities}</td>
                      <td>${esc(p.distinctive.join(', ') || '—')}</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="bento-card">
            <div class="bento-card-head">
              <h3>Topics Competitors Cover That You Don&rsquo;t</h3>
              <span class="muted">Covered by ${comparison.need}+ of ${comparison.competitorCount} competitors · Click a topic to inspect sentences</span>
            </div>
            ${gapExamplesHtml}
            ${
              comparison.gaps.length
                ? `
              <div class="op-chip-grid">
                ${comparison.gaps
                  .map(
                    (g) => `
                  <button type="button" class="op-gap-chip op-gap-${esc(g.status)}" data-op-gap="${esc(g.term)}">
                    <span class="op-gap-term">${esc(g.term)}</span>
                    <span class="op-gap-meta">${
                      g.status === 'missing' ? 'Missing' : `Underused (${g.yours})`
                    } · ${g.theirRate}/1k</span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
                : '<p class="op-subnote">No major topical gaps detected against the compared pages.</p>'
            }
          </div>

          <div class="op-two-col">
            <div class="bento-card">
              <h3>Entities Competitors Mention (${comparison.entityGaps.length})</h3>
              ${
                comparison.entityGaps.length
                  ? `<div class="op-chip-grid">${comparison.entityGaps
                      .map(
                        (e) =>
                          `<span class="op-gap-chip"><strong>${esc(e.name)}</strong> <span class="op-gap-meta">${esc(e.type)} · ${e.mentions} mentions</span></span>`
                      )
                      .join('')}</div>`
                  : '<p class="op-subnote">No missing recurring named entities detected.</p>'
              }
            </div>
            <div class="bento-card">
              <h3>Topics Unique to Your Page (${comparison.strengths.length})</h3>
              ${
                comparison.strengths.length
                  ? `<div class="op-chip-grid">${comparison.strengths
                      .map(
                        (s) =>
                          `<span class="op-gap-chip op-gap-strength"><strong>${esc(s.term)}</strong> <span class="op-gap-meta">${s.yours} uses</span></span>`
                      )
                      .join('')}</div>`
                  : '<p class="op-subnote">None identified across the compared corpus.</p>'
              }
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;
  }

  function mountGraph(res: OnPageAnalysisResult): void {
    const canvas = $<HTMLCanvasElement>('#opCoocCanvas');
    const frame = $('#opGraphFrame');
    const tooltip = $('#opGraphTooltip');
    const legendEl = $('#opTopicLegend');
    const summaryEl = $('#opGraphSummary');
    const searchInput = $<HTMLInputElement>('#opGraphSearch');
    const strengthInput = $<HTMLInputElement>('#opGraphStrength');
    const strengthValEl = $('#opGraphStrengthVal');
    const labelsInput = $<HTMLInputElement>('#opGraphLabels');
    const zoomInBtn = $<HTMLButtonElement>('#opGraphZoomIn');
    const zoomOutBtn = $<HTMLButtonElement>('#opGraphZoomOut');
    const fitBtn = $<HTMLButtonElement>('#opGraphFit');
    const expandBtn = $<HTMLButtonElement>('#opGraphExpand');
    const pngBtn = $<HTMLButtonElement>('#opGraphPng');

    if (
      !canvas ||
      !frame ||
      !tooltip ||
      !legendEl ||
      !summaryEl ||
      !searchInput ||
      !strengthInput ||
      !strengthValEl ||
      !labelsInput ||
      !zoomInBtn ||
      !zoomOutBtn ||
      !fitBtn ||
      !expandBtn ||
      !pngBtn
    ) {
      return;
    }

    graphCtrl?.destroy();
    graphCtrl = new OnPageGraphController(
      {
        canvas,
        frame,
        tooltip,
        legendEl,
        summaryEl,
        searchInput,
        strengthInput,
        strengthValEl,
        labelsInput,
        zoomInBtn,
        zoomOutBtn,
        fitBtn,
        expandBtn,
        pngBtn,
      },
      {
        titleLabel: () => res.title || res.url,
        onSelectTerm: (term) => {
          state.onPageSelectedTerm = term;
          updateConcordanceInPlace(res);
        },
      }
    );

    const set = state.onPageTermSet;
    const terms: ReadonlyArray<OnPageTerm & { also?: string[] }> =
      set === 'frequency'
        ? res.highFrequencyKeywords
        : set === 'phrase'
          ? res.keyPhrases
          : set === 'related'
            ? res.relatedTerms
            : res.entities;
    graphCtrl.setData(terms, res.graphs[set], set, state.onPageSelectedTerm?.key ?? null);
  }

  function bindConcordanceEvents(res: OnPageAnalysisResult): void {
    $('#opShowInSourceBtn')?.addEventListener('click', () => {
      state.onPageSubTab = 'source';
      renderOnPage();
    });

    $('#opCloseConcordance')?.addEventListener('click', () => {
      state.onPageSelectedTerm = null;
      if ($('#opConcordanceMount') && state.onPageKwDisplay === 'graph') {
        graphCtrl?.setSelectedKey(null);
        updateConcordanceInPlace(res);
      } else {
        renderOnPage();
      }
    });
  }

  function updateConcordanceInPlace(res: OnPageAnalysisResult): void {
    const mount = $('#opConcordanceMount');
    if (!mount) {
      renderOnPage();
      return;
    }
    const frame = $('#opGraphFrame');
    const beforeTop = frame ? frame.getBoundingClientRect().top : null;
    mount.innerHTML = renderConcordancePanel(res);
    bindConcordanceEvents(res);

    if (frame && beforeTop !== null) {
      const afterTop = frame.getBoundingClientRect().top;
      const delta = afterTop - beforeTop;
      if (Math.abs(delta) > 1) {
        let scroller: HTMLElement | null = frame.parentElement;
        while (scroller && scroller !== document.body) {
          const style = getComputedStyle(scroller);
          if (
            (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
            scroller.scrollHeight > scroller.clientHeight
          ) {
            scroller.scrollTop += delta;
            break;
          }
          scroller = scroller.parentElement;
        }
        if (!scroller || scroller === document.body) {
          window.scrollBy(0, delta);
        }
      }
    }
  }

  function downloadFile(name: string, mime: string, body: string): void {
    const blob = new Blob([body], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function renderOnPage(): void {
    graphCtrl?.destroy();
    graphCtrl = null;

    const container = $('#onpage-content');
    if (!container) return;

    if (!state.data || !state.onPageSource) {
      container.innerHTML = `
        <div class="bento-card">
          <h2>On-Page Analysis</h2>
          <p class="op-subnote">Run a scan or click <strong>Load Test Data</strong> in the left menu to run local NLP readability, Zipf TF-IDF, Louvain topic clustering, 7-zone keyword placement, and sentence concordance audits.</p>
        </div>
      `;
      return;
    }

    if (state.onPageError || !state.onPageResult) {
      container.innerHTML = `
        <div class="bento-card">
          <h2>On-Page Analysis</h2>
          <div class="op-error-banner">${esc(state.onPageError || 'Unable to compute on-page analysis for this document.')}</div>
        </div>
      `;
      return;
    }

    const res = state.onPageResult;
    const score = res.score;
    const stats = res.stats;
    const recs = state.onPageShowAllRecs
      ? score.recommendations
      : score.recommendations.slice(0, 4);

    container.innerHTML = `
      <div class="op-controls-bar bento-card">
        <div class="op-target-input-group">
          <label for="opTargetInput" class="op-control-label">Target keyword</label>
          <input id="opTargetInput" type="text" class="text-input op-target-input" value="${esc(state.onPageTarget)}" placeholder="e.g. technical seo architecture" autocomplete="off" spellcheck="false" />
          <label for="opSecondaryInput" class="op-control-label">Secondary</label>
          <input id="opSecondaryInput" type="text" class="text-input op-secondary-input" value="${esc(state.onPageSecondary)}" placeholder="comma-separated (up to 4)" autocomplete="off" spellcheck="false" />
          <button type="button" class="btn btn-sm" id="opApplyTargetBtn">Update Score</button>
        </div>
        <div class="op-option-toggles">
          <label class="op-check-label">
            <input type="checkbox" id="opCheckStop" ${state.onPageRemoveStopwords ? 'checked' : ''} />
            <span>Stop words off</span>
          </label>
          <label class="op-check-label">
            <input type="checkbox" id="opCheckStem" ${state.onPageStemWords ? 'checked' : ''} />
            <span>Porter2 stem</span>
          </label>
          <label class="op-select-label">
            <span>Words</span>
            <select id="opMinPhraseSel" class="select-input select-compact">
              <option value="1" ${state.onPageMinPhraseWords === 1 ? 'selected' : ''}>1+</option>
              <option value="2" ${state.onPageMinPhraseWords === 2 ? 'selected' : ''}>2+</option>
              <option value="3" ${state.onPageMinPhraseWords === 3 ? 'selected' : ''}>3+</option>
            </select>
          </label>
          <label class="op-select-label">
            <span>Graph</span>
            <select id="opGraphNodesSel" class="select-input select-compact">
              ${[15, 20, 30, 40, 60]
                .map(
                  (n) =>
                    `<option value="${n}" ${state.onPageGraphNodes === n ? 'selected' : ''}>${n} nodes</option>`
                )
                .join('')}
            </select>
          </label>
          <button type="button" class="btn btn-xs" id="opCopyMdBtn">Copy Markdown</button>
          <button type="button" class="btn btn-xs" id="opExportCsvBtn">Export CSV</button>
          <button type="button" class="btn btn-xs" id="opExportJsonBtn">Export JSON</button>
        </div>
      </div>

      <section class="overview-hero op-hero">
        <div class="hero-score-card">
          <div class="hero-card-label">${
            score.overall >= 75
              ? 'Strong On-Page Optimisation'
              : score.overall >= 50
                ? 'Optimisation Opportunities'
                : 'On-Page Structure At Risk'
          }</div>
          ${heroArcGaugeSvg(score.overall)}
          <div class="op-group-pills">
            <span class="op-group-pill">Content 40%: <strong style="color:${toneForScore(score.groups.content?.score ?? null)}">${score.groups.content?.score ?? '—'}</strong></span>
            <span class="op-group-pill">On-Page 35%: <strong style="color:${toneForScore(score.groups.onPage?.score ?? null)}">${score.groups.onPage?.score ?? '—'}</strong></span>
            <span class="op-group-pill">Target 25%: <strong style="color:${toneForScore(score.groups.target?.score ?? null)}">${
              score.groups.target?.score !== undefined && score.groups.target?.score !== null
                ? score.groups.target.score
                : '—'
            }</strong></span>
          </div>
        </div>
        <div class="op-hero-right">
          <div class="op-hero-meta-row">
            <span class="op-badge op-badge-${score.overall >= 75 ? 'good' : score.overall >= 50 ? 'warning' : 'poor'}">Weighted Score ${score.overall}/100</span>
            <span class="op-hero-domain">${esc(res.title || res.url)}</span>
          </div>
          <div class="hero-stat-tiles op-kpi-row">
            <div class="hero-tile">
              <div class="hero-tile-label">Clean Words</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${fmt(stats.wordsProcessed)}</span>
                <span class="hero-delta delta-neutral">${stats.pageWords != null ? `${fmt(stats.pageWords)} raw` : `${fmt(stats.uniqueContentWords)} uniq`}</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Reading Time</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${stats.readingMinutes} min</span>
                <span class="hero-delta delta-info">${fmt(stats.sentenceCount)} sent.</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Flesch Readability</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${stats.readingScore}</span>
                <span class="hero-delta ${stats.readingScore >= 50 ? 'delta-up' : 'delta-neutral'}">Gr. ${stats.gradeLevel} · ${esc(stats.readingLevel)}</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Word Variety (MATTR)</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${Math.round(stats.wordVariety * 100)}%</span>
                <span class="hero-delta delta-info">${stats.longSentences} long (&gt;25w)</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Page Intent</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num" style="text-transform:capitalize">${esc(res.pageIntent.intent)}</span>
                <span class="hero-delta delta-neutral">${res.pageIntent.evidence.length ? esc(res.pageIntent.evidence[0]) : 'Inferred'}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      ${
        score.recommendations.length
          ? `
        <div class="bento-card op-recs-card">
          <div class="bento-card-head">
            <h3>What to Fix First (${score.recommendations.length})</h3>
            ${
              score.recommendations.length > 4
                ? `<button type="button" class="btn btn-xs" id="opToggleRecsBtn">${
                    state.onPageShowAllRecs
                      ? 'Show top 4'
                      : `Show all ${score.recommendations.length}`
                  }</button>`
                : ''
            }
          </div>
          <ol class="op-recs-list">
            ${recs
              .map(
                (r) => `
              <li>
                <span class="op-badge op-badge-${esc(r.status)}">${esc(STATUS_LABEL[r.status] || r.status)}</span>
                <span class="op-rec-text">${esc(r.text)}</span>
              </li>
            `
              )
              .join('')}
          </ol>
        </div>
      `
          : ''
      }

      <div class="seg op-subtabs" id="opSubTabsSeg" role="tablist" aria-label="On-page analysis sections">
        <button type="button" data-op-tab="audit" class="${state.onPageSubTab === 'audit' ? 'on' : ''}">Audit, SERP &amp; Outline</button>
        <button type="button" data-op-tab="keywords" class="${state.onPageSubTab === 'keywords' ? 'on' : ''}">Keywords &amp; Knowledge Graph</button>
        <button type="button" data-op-tab="placement" class="${state.onPageSubTab === 'placement' ? 'on' : ''}">Placement &amp; Secondary</button>
        <button type="button" data-op-tab="source" class="${state.onPageSubTab === 'source' ? 'on' : ''}">Source Text (${state.onPageSource.blocks.length})</button>
        <button type="button" data-op-tab="compare" class="${state.onPageSubTab === 'compare' ? 'on' : ''}">Competitor Gap${
          state.onPageCompetitors.length ? ` (${state.onPageCompetitors.length})` : ''
        }</button>
      </div>

      ${
        state.onPageSubTab === 'audit'
          ? renderAuditTab(res)
          : state.onPageSubTab === 'keywords'
            ? renderKeywordsTab(res)
            : state.onPageSubTab === 'placement'
              ? renderPlacementTab(res)
              : state.onPageSubTab === 'source'
                ? renderSourceTab(res)
                : renderCompareTab(res)
      }
    `;

    // Wire interactive handlers
    const applyTarget = () => {
      const inp = $<HTMLInputElement>('#opTargetInput');
      const secInp = $<HTMLInputElement>('#opSecondaryInput');
      state.onPageTarget = inp ? inp.value.trim() : '';
      state.onPageSecondary = secInp ? secInp.value.trim() : '';
      recompute();
      renderOnPage();
    };
    $('#opApplyTargetBtn')?.addEventListener('click', applyTarget);
    $('#opTargetInput')?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyTarget();
      }
    });
    $('#opSecondaryInput')?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyTarget();
      }
    });

    $('#opCheckStop')?.addEventListener('change', (e) => {
      state.onPageRemoveStopwords = (e.target as HTMLInputElement).checked;
      recompute();
      renderOnPage();
    });
    $('#opCheckStem')?.addEventListener('change', (e) => {
      state.onPageStemWords = (e.target as HTMLInputElement).checked;
      recompute();
      renderOnPage();
    });
    $('#opMinPhraseSel')?.addEventListener('change', (e) => {
      state.onPageMinPhraseWords = Number((e.target as HTMLSelectElement).value) || 1;
      recompute();
      renderOnPage();
    });
    $('#opGraphNodesSel')?.addEventListener('change', (e) => {
      state.onPageGraphNodes = Number((e.target as HTMLSelectElement).value) || 30;
      recompute();
      renderOnPage();
    });

    $('#opToggleRecsBtn')?.addEventListener('click', () => {
      state.onPageShowAllRecs = !state.onPageShowAllRecs;
      renderOnPage();
    });

    $('#opCopyMdBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const md = toOnPageMarkdown(res, buildComparison(res));
      try {
        await navigator.clipboard.writeText(md);
        btn.textContent = 'Copied!';
        setTimeout(() => {
          btn.textContent = 'Copy Markdown';
        }, 1600);
      } catch {
        downloadFile('onpage-report.md', 'text/markdown;charset=utf-8', md);
      }
    });

    $('#opExportCsvBtn')?.addEventListener('click', () => {
      const exportRows = filteredAndSortedRows(res, state.onPageTermSet).map(({ t }) => t);
      const header = ['term', 'frequency', 'density_pct', 'tfidf', 'intent', 'places'].join(',');
      const lines = exportRows.map((k) =>
        [
          `"${k.word.replace(/"/g, '""')}"`,
          k.freq,
          typeof k.density === 'number' ? k.density.toFixed(3) : '',
          k.tfidf != null ? k.tfidf.toFixed(4) : '',
          k.intent ?? '',
          `"${(k.places || []).map((p) => PLACE_LABELS[p]).join(', ')}"`,
        ].join(',')
      );
      downloadFile('onpage-keywords.csv', 'text/csv;charset=utf-8', [header, ...lines].join('\n'));
    });

    $('#opExportJsonBtn')?.addEventListener('click', () => {
      downloadFile(
        'onpage-analysis.json',
        'application/json;charset=utf-8',
        JSON.stringify(res, null, 2)
      );
    });

    container.querySelectorAll<HTMLButtonElement>('[data-op-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.opTab as Studio['state']['onPageSubTab'];
        if (tab) {
          state.onPageSubTab = tab;
          renderOnPage();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-op-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const set = btn.dataset.opSet as OnPageTermSet;
        if (set) {
          state.onPageTermSet = set;
          renderOnPage();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-op-disp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const disp = btn.dataset.opDisp as Studio['state']['onPageKwDisplay'];
        if (disp) {
          state.onPageKwDisplay = disp;
          renderOnPage();
        }
      });
    });

    const filterInput = $<HTMLInputElement>('#opKwFilterInput');
    filterInput?.addEventListener('input', () => {
      const caret = filterInput.selectionStart ?? filterInput.value.length;
      state.onPageKwFilter = filterInput.value;
      renderOnPage();
      const refocused = $<HTMLInputElement>('#opKwFilterInput');
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(caret, caret);
      }
    });

    container.querySelectorAll<HTMLButtonElement>('[data-op-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.opSort as Studio['state']['onPageKwSort']['key'];
        if (!key) return;
        if (state.onPageKwSort.key === key) {
          state.onPageKwSort.dir = state.onPageKwSort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.onPageKwSort = { key, dir: key === 'term' || key === 'first' ? 'asc' : 'desc' };
        }
        renderOnPage();
      });
    });

    container.querySelectorAll<HTMLElement>('.op-term-row').forEach((row) => {
      const openTerm = () => {
        const word = row.dataset.opTerm || '';
        const key = row.dataset.opKey || '';
        const also = (row.dataset.opAlso || '').split('|').filter(Boolean);
        state.onPageSelectedTerm = { word, key, also };
        renderOnPage();
      };
      row.addEventListener('click', openTerm);
      row.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openTerm();
        }
      });
    });

    bindConcordanceEvents(res);

    $('#opToggleHighlightLong')?.addEventListener('change', (e) => {
      state.onPageHighlightLong = (e.target as HTMLInputElement).checked;
      renderOnPage();
    });

    if (state.onPageSubTab === 'keywords' && state.onPageKwDisplay === 'graph') {
      requestAnimationFrame(() => mountGraph(res));
    }

    $('#opLoadDemoCompetitors')?.addEventListener('click', async () => {
      const { getTestOnPageCompetitors } = await loadTestFixtures();
      state.onPageCompetitors = getTestOnPageCompetitors();
      state.onPageCompareError = null;
      state.onPageCompareGapTerm = null;
      renderOnPage();
    });

    $('#opClearCompetitors')?.addEventListener('click', () => {
      state.onPageCompetitors = [];
      state.onPageCompareError = null;
      state.onPageCompareGapTerm = null;
      renderOnPage();
    });

    $('#opRunCompareBtn')?.addEventListener('click', async () => {
      const textarea = $<HTMLTextAreaElement>('#opCompUrls');
      const rawUrls = (textarea?.value || '')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      if (!rawUrls.length) {
        state.onPageCompareError = 'Enter at least one competitor URL or click Load Competitor Test Fixtures.';
        renderOnPage();
        return;
      }
      state.onPageCompareLoading = true;
      state.onPageCompareError = null;
      renderOnPage();

      const fetched: Array<{ source: OnPageScrapeSource; label: string }> = [];
      const errors: string[] = [];
      for (const compUrl of rawUrls) {
        try {
          const resp = await fetch('/api/page-structure/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: compUrl }),
          });
          const body = await resp.json();
          if (!resp.ok) throw new Error(body.error || `HTTP ${resp.status}`);
          const ar = body as AnalysisResult;
          const src = ar.onpage_source || buildFallbackSourceFromAnalysis(ar);
          fetched.push({ source: src, label: src.title || ar.url });
        } catch (err) {
          errors.push(`${compUrl}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      state.onPageCompareLoading = false;
      if (fetched.length) state.onPageCompetitors = fetched;
      if (errors.length) state.onPageCompareError = errors.join(' · ');
      renderOnPage();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-op-gap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.onPageCompareGapTerm = btn.dataset.opGap || null;
        renderOnPage();
      });
    });

    $('#opCloseGapExamples')?.addEventListener('click', () => {
      state.onPageCompareGapTerm = null;
      renderOnPage();
    });
  }

  return { renderOnPage, resetOnPageForPage };
}
