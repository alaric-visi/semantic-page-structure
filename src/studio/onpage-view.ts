import {
  analyseOnPage,
  compareOnPageSources,
  concordance,
  PLACEMENT_COLUMNS,
  type OnPageAnalysisResult,
  type OnPageCheck,
  type OnPageCheckScale,
  type OnPageComparisonResult,
  type OnPageEntity,
  type OnPageTerm,
  type PlacementStatus,
} from '../lib/onpage-keyword-service';
import type { AnalysisResult, OnPageScrapeSource } from '../lib/types';
import type { Studio } from './context';
import { heroArcGaugeSvg } from './charts';

const loadTestFixtures = () => import('../lib/test-data');

const STATUS_LABEL: Record<string, string> = {
  good: 'Good',
  warning: 'Needs work',
  poor: 'Fix first',
  info: 'Info',
  na: 'N/A',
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
        target: state.onPageTarget,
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
    state.onPageSelectedTerm = null;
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
        const h = val ? Math.max(2, Math.round((val / max) * 14)) : 1;
        const opacity = val ? 0.9 : 0.16;
        return `<rect x="${idx * 3}" y="${15 - h}" width="2" height="${h}" rx="0.5" fill="currentColor" opacity="${opacity}"/>`;
      })
      .join('');
    return `
      <div class="op-spread-cell" title="First appears at ${spread.first}% · Covers ${spread.coverage}/10 page deciles">
        <svg class="op-spark" width="${spread.bins.length * 3}" height="16" viewBox="0 0 ${spread.bins.length * 3} 16" aria-hidden="true">${bars}</svg>
        <span class="op-spread-meta">${spread.coverage}/10 · @${spread.first}%</span>
      </div>
    `;
  }

  function renderConcordancePanel(res: OnPageAnalysisResult): string {
    if (!state.onPageSelectedTerm || !state.onPageSource) return '';
    const sel = state.onPageSelectedTerm;
    const hit = concordance(state.onPageSource, sel.word, {
      stem: state.onPageStemWords,
      limit: 12,
      also: sel.also,
    });
    const renderMarked = (text: string, marks: Array<[number, number]>) => {
      if (!marks.length) return esc(text);
      let cursor = 0;
      let html = '';
      for (const [a, b] of marks) {
        if (a > cursor) html += esc(text.slice(cursor, a));
        html += `<mark class="op-kwic-mark">${esc(text.slice(a, b))}</mark>`;
        cursor = b;
      }
      if (cursor < text.length) html += esc(text.slice(cursor));
      return html;
    };

    return `
      <div class="bento-card op-concordance-card" id="opConcordancePanel">
        <div class="bento-card-head">
          <div>
            <h3>Sentence Concordance: &ldquo;${esc(sel.word)}&rdquo;</h3>
            <p class="op-subnote">${fmt(hit.total)} match${hit.total === 1 ? '' : 'es'} across ${fmt(hit.sentences)} sentence${hit.sentences === 1 ? '' : 's'} (clean body text of ${esc(res.title || res.url)})</p>
          </div>
          <button type="button" class="btn btn-xs" id="opCloseConcordance">Close</button>
        </div>
        ${
          hit.items.length
            ? `<ol class="op-concordance-list">${hit.items
                .map((it) => `<li>${renderMarked(it.text, it.marks)}</li>`)
                .join('')}</ol>`
            : '<p class="op-subnote">No verbatim prose sentence occurrences found for this term.</p>'
        }
      </div>
    `;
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
    const rows =
      set === 'frequency'
        ? res.highFrequencyKeywords
        : set === 'phrase'
          ? res.keyPhrases
          : set === 'related'
            ? res.relatedTerms
            : res.entities;

    const noteMap: Record<typeof set, string> = {
      frequency:
        'Single words or phrases ranked by document frequency with Zipf TF-IDF calibrated against 19,846 English words.',
      phrase:
        'Repeated 2–3 word phrases sorted by prominence (with shorter subsumed bigrams folded into stronger trigrams).',
      related:
        'Co-occurring terms within ±5 words of top page topics ranked by Dunning log-likelihood (G²) rather than raw count.',
      entities:
        'Heuristic proper-noun detection from prose capitalisation & context clues (Person, Organisation, Place, Acronym).',
    };

    return `
      <div class="op-tab-grid">
        ${renderConcordancePanel(res)}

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
              <button type="button" data-op-disp="graph" class="${state.onPageKwDisplay === 'graph' ? 'on' : ''}">Co-occurrence Graph</button>
            </div>
          </div>
          <p class="op-subnote">${esc(noteMap[set])} Click any row or node to inspect sentences in context.</p>

          ${
            state.onPageKwDisplay === 'graph'
              ? `
            <div class="op-graph-wrap">
              <canvas id="opCoocCanvas" width="900" height="440" class="op-cooc-canvas"></canvas>
              <div class="op-graph-legend">Nodes show top terms grouped by sentence co-occurrence cluster; thicker edges indicate frequent shared sentences.</div>
            </div>
          `
              : rows.length
                ? `
            <div class="op-table-scroll">
              <table class="op-table op-compare-table">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>Freq</th>
                    <th>${set === 'related' ? 'Lift (G²)' : set === 'entities' ? 'Guess Type' : 'Density'}</th>
                    ${set === 'frequency' || set === 'phrase' ? '<th>TF-IDF</th><th>Places</th>' : ''}
                    <th>Spread across page</th>
                    <th>Intent</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .map((item) => {
                      const isSel = state.onPageSelectedTerm?.key === item.key;
                      const termObj = item as OnPageTerm & Partial<OnPageEntity>;
                      const alsoAttr = termObj.also?.length
                        ? esc(termObj.also.join('|'))
                        : '';
                      const col3 =
                        set === 'related'
                          ? `${termObj.lift ?? '—'}× (${termObj.total ?? termObj.freq} total)`
                          : set === 'entities'
                            ? `<span class="op-intent-pill">${esc(termObj.type ?? 'Name')}</span>`
                            : `${(termObj.density ?? 0).toFixed(2)}%`;

                      return `
                        <tr class="op-term-row ${isSel ? 'is-selected' : ''}" data-op-term="${esc(item.word)}" data-op-key="${esc(item.key)}" data-op-also="${alsoAttr}" tabindex="0">
                          <td>
                            <div class="op-term-main">${esc(item.word)}</div>
                            ${
                              item.forms && item.forms.length > 1
                                ? `<div class="op-term-forms">Forms: ${esc(item.forms.slice(0, 4).join(', '))}</div>`
                                : ''
                            }
                          </td>
                          <td><strong>${fmt(item.freq)}</strong></td>
                          <td>${col3}</td>
                          ${
                            set === 'frequency' || set === 'phrase'
                              ? `<td>${
                                  termObj.tfidf != null ? termObj.tfidf.toFixed(3) : '—'
                                }</td>
                                <td>${
                                  termObj.places?.length
                                    ? termObj.places
                                        .map((p) => `<span class="op-place-chip">${esc(p)}</span>`)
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
                : '<p class="op-subnote">No terms met the threshold for this view. Try adjusting stop-word or phrase filters above.</p>'
          }
        </div>
      </div>
    `;
  }

  function renderPlacementTab(res: OnPageAnalysisResult): string {
    const t = res.target;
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
            <p class="op-subnote">Enter a target keyword in the control strip above to score exact/variant placement across Title, H1, URL, Meta Description, Subheadings, First 100 Words, Image Alt Text, Content Usage, and Search Intent Alignment.</p>
          </div>
        `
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
                    <tr class="${row.isTarget ? 'is-target-row' : ''}">
                      <td>
                        <strong>${esc(row.term)}</strong>
                        ${row.isTarget ? '<span class="op-target-badge">Target</span>' : ''}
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

  function renderCompareTab(res: OnPageAnalysisResult): string {
    let comparison: OnPageComparisonResult | null = null;
    const compResults = state.onPageCompetitors
      .map((c) => {
        try {
          return { source: c.source, label: c.label, results: analyseOnPage(c.source) };
        } catch {
          return null;
        }
      })
      .filter((x): x is { source: OnPageScrapeSource; label: string; results: OnPageAnalysisResult } => x !== null);

    if (state.onPageSource && compResults.length) {
      comparison = compareOnPageSources(
        { source: state.onPageSource, results: res },
        compResults
      );
    }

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

  function drawCooccurrenceCanvas(res: OnPageAnalysisResult): void {
    const canvas = $<HTMLCanvasElement>('#opCoocCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const set = state.onPageTermSet;
    const nodes = (
      set === 'frequency'
        ? res.highFrequencyKeywords
        : set === 'phrase'
          ? res.keyPhrases
          : set === 'related'
            ? res.relatedTerms
            : res.entities
    ).slice(0, 26);
    const edges = res.relations[set] || [];
    const clusters = res.clusters[set] || [];

    const w = canvas.clientWidth || 880;
    const h = 440;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#121315';
    ctx.fillRect(0, 0, w, h);

    if (!nodes.length) {
      ctx.fillStyle = '#a19d95';
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No terms available for co-occurrence mapping.', w / 2, h / 2);
      return;
    }

    const cx = w / 2;
    const cy = h / 2;
    const radiusX = Math.max(120, w * 0.36);
    const radiusY = Math.max(110, h * 0.36);
    const pts = nodes.map((_, i) => {
      const angle = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
      return {
        x: cx + Math.cos(angle) * radiusX * (i % 2 === 0 ? 1 : 0.72),
        y: cy + Math.sin(angle) * radiusY * (i % 2 === 0 ? 1 : 0.72),
      };
    });

    const maxEdgeW = Math.max(1, ...edges.map((e) => e[2]));
    for (const [a, b, ew] of edges) {
      if (!pts[a] || !pts[b]) continue;
      ctx.beginPath();
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
      ctx.strokeStyle = `rgba(63, 179, 166, ${(0.18 + (ew / maxEdgeW) * 0.52).toFixed(2)})`;
      ctx.lineWidth = 1 + (ew / maxEdgeW) * 2.5;
      ctx.stroke();
    }

    const maxFreq = Math.max(1, ...nodes.map((n) => n.freq));
    nodes.forEach((n, i) => {
      const p = pts[i];
      const ci = clusters[i] ?? -1;
      const fill = ci >= 0 ? CLUSTER_COLORS[ci % CLUSTER_COLORS.length] : '#77736c';
      const r = 6 + Math.round((n.freq / maxFreq) * 10);

      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = state.onPageSelectedTerm?.key === n.key ? 2.5 : 1;
      ctx.strokeStyle = '#ece8df';
      ctx.stroke();

      ctx.fillStyle = '#ece8df';
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(n.word.slice(0, 22), p.x, p.y + r + 14);
    });

    canvas.onclick = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      let hitIdx = -1;
      let bestDist = 26;
      pts.forEach((p, idx) => {
        const d = Math.hypot(p.x - mx, p.y - my);
        if (d < bestDist) {
          bestDist = d;
          hitIdx = idx;
        }
      });
      if (hitIdx >= 0) {
        const chosen = nodes[hitIdx] as OnPageTerm & Partial<OnPageEntity>;
        state.onPageSelectedTerm = {
          word: chosen.word,
          key: chosen.key,
          also: chosen.also,
        };
        renderOnPage();
      }
    };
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
    const container = $('#onpage-content');
    if (!container) return;

    if (!state.data || !state.onPageSource) {
      container.innerHTML = `
        <div class="bento-card">
          <h2>On-Page Analysis</h2>
          <p class="op-subnote">Run a scan or click <strong>Load Test Data</strong> in the left menu to run local NLP readability, Zipf TF-IDF, 7-zone keyword placement, and sentence concordance audits.</p>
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
          <button type="button" class="btn btn-sm" id="opApplyTargetBtn">Update Score</button>
        </div>
        <div class="op-option-toggles">
          <label class="op-check-label">
            <input type="checkbox" id="opCheckStop" ${state.onPageRemoveStopwords ? 'checked' : ''} />
            <span>Remove stop words</span>
          </label>
          <label class="op-check-label">
            <input type="checkbox" id="opCheckStem" ${state.onPageStemWords ? 'checked' : ''} />
            <span>Porter2 stemming</span>
          </label>
          <label class="op-select-label">
            <span>Min words</span>
            <select id="opMinPhraseSel" class="select-input select-compact">
              <option value="1" ${state.onPageMinPhraseWords === 1 ? 'selected' : ''}>1+</option>
              <option value="2" ${state.onPageMinPhraseWords === 2 ? 'selected' : ''}>2+</option>
              <option value="3" ${state.onPageMinPhraseWords === 3 ? 'selected' : ''}>3+</option>
            </select>
          </label>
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
        <button type="button" data-op-tab="keywords" class="${state.onPageSubTab === 'keywords' ? 'on' : ''}">Keywords &amp; Concordance</button>
        <button type="button" data-op-tab="placement" class="${state.onPageSubTab === 'placement' ? 'on' : ''}">7-Zone Placement &amp; Target</button>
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
              : renderCompareTab(res)
      }
    `;

    // Wire interactive handlers
    const applyTarget = () => {
      const inp = $<HTMLInputElement>('#opTargetInput');
      state.onPageTarget = inp ? inp.value.trim() : '';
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

    $('#opToggleRecsBtn')?.addEventListener('click', () => {
      state.onPageShowAllRecs = !state.onPageShowAllRecs;
      renderOnPage();
    });

    $('#opExportCsvBtn')?.addEventListener('click', () => {
      const header = ['term', 'frequency', 'density_pct', 'tfidf', 'intent', 'places'].join(',');
      const lines = res.highFrequencyKeywords.map((k) =>
        [
          `"${k.word.replace(/"/g, '""')}"`,
          k.freq,
          (k.density ?? 0).toFixed(3),
          k.tfidf != null ? k.tfidf.toFixed(4) : '',
          k.intent ?? '',
          `"${(k.places || []).join(' ')}"`,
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
        const set = btn.dataset.opSet as Studio['state']['onPageTermSet'];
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

    $('#opCloseConcordance')?.addEventListener('click', () => {
      state.onPageSelectedTerm = null;
      renderOnPage();
    });

    if (state.onPageSubTab === 'keywords' && state.onPageKwDisplay === 'graph') {
      requestAnimationFrame(() => drawCooccurrenceCanvas(res));
    }

    // Competitor actions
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
