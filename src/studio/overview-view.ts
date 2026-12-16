import * as d3 from 'd3';
import {
  getBingConfig,
  getCruxConfig,
  getSeodataConfig,
} from '../lib/api-keys';
import { getCwvVerdict } from '../lib/crux-service';
import { clusterDonutSvg, gaugeRingSvg, heroArcGaugeSvg } from './charts';
import { trunc } from './utils';
import type { Studio } from './context';

export function createOverviewView(studio: Studio) {
  const { $, esc, fmt, state } = studio;

  // ------------------------------------------------------------------ Overview Dashboard & Gauges
  function renderSummary(): void {
    const d = state.data;
    if (!d) return;
    const m = d.meta;
    const tiers = d3.rollup(
      d.keywords,
      (v) => v.length,
      (k) => k.tier
    );
    const totalKw = Math.max(1, d.keywords.length);
    const pCount = tiers.get('Primary') || 0;
    const sCount = tiers.get('Secondary') || 0;
    const corePct = Math.round(((pCount + sCount) / totalKw) * 100);

    const secs = d.sections.filter((s) => s.level > 0);
    const avgAlign = secs.length
      ? Math.round(d3.mean(secs, (s) => s.alignment ?? 0) ?? 0)
      : 0;
    const clusterCount = d.clusters.filter((c) => c.id !== 'c_other').length;

    const mainKw = d.main_topic?.id ? state.kwById[d.main_topic.id] : d.keywords[0];
    const mainKwVol = mainKw?.search_volume ?? null;
    const mainKwSeodataVol = mainKw?.seodata_volume ?? null;
    const bingCfg = getBingConfig();
    const seodataCfg = getSeodataConfig();

    const statusHeadline =
      avgAlign >= 75
        ? 'Heading Structure Is Healthy'
        : avgAlign >= 50
          ? 'Structure Needs Reinforcement'
          : 'Heading Support Is At Risk';

    const weakSecs = secs.filter((s) => (s.alignment ?? 100) < 45);
    const actions: Array<{
      title: string;
      desc: string;
      delta: string;
      tone: 'good' | 'warn';
    }> = [];

    if (mainKw && !mainKw.in_title) {
      actions.push({
        title: `Add "${trunc(mainKw.keyword, 28)}" to Page Title`,
        desc: 'Primary topic signal is missing from the <title> element.',
        delta: '+12 pts',
        tone: 'good',
      });
    }
    if (mainKw && !mainKw.in_h1) {
      actions.push({
        title: `Align H1 with "${trunc(mainKw.keyword, 28)}"`,
        desc: 'Ensure the main H1 explicitly targets the page primary entity.',
        delta: '+10 pts',
        tone: 'good',
      });
    }
    if (mainKw && !mainKw.in_meta) {
      actions.push({
        title: 'Include Primary Topic in Meta Description',
        desc: 'Reinforce snippet relevance with a concise summary containing your core entity.',
        delta: '+5 pts',
        tone: 'good',
      });
    }
    weakSecs.slice(0, 3).forEach((s) => {
      actions.push({
        title: `Strengthen Weak Heading: "${trunc(s.heading, 34)}"`,
        desc: `Current copy support is ${s.alignment ?? 0}/100 (${s.cumulative_word_count} words). Expand supporting terms beneath this heading.`,
        delta: '+8 pts',
        tone: 'warn',
      });
    });
    d.issues.forEach((iss) => {
      const alreadyMentioned = actions.some((a) =>
        iss.message.toLowerCase().includes('weak') && a.title.startsWith('Strengthen Weak Heading')
      );
      if (actions.length < 4 && !alreadyMentioned) {
        actions.push({
          title: trunc(iss.message, 58),
          desc: `Detected by structural audit (${iss.severity} priority).`,
          delta: iss.severity === 'high' ? '+10 pts' : '+4 pts',
          tone: iss.severity === 'high' ? 'warn' : 'good',
        });
      }
    });
    if (!actions.length) {
      actions.push({
        title: 'Strong Heading & Topical Coverage',
        desc: 'All primary placements and section support thresholds look healthy.',
        delta: 'Optimal',
        tone: 'good',
      });
    }

    const displayActions = actions.slice(0, 4);
    const projectedGain = Math.min(28, displayActions.length * 7);
    const projectedScore = Math.min(98, avgAlign + projectedGain);
    const donut = clusterDonutSvg(d.clusters);

    const domainLabel = (() => {
      try {
        return new URL(d.url).hostname + new URL(d.url).pathname;
      } catch {
        return d.url || 'Pasted HTML Document';
      }
    })();

    const bingSummaryChip =
      mainKwVol != null
        ? `<span class="font-mono"><b>${fmt(mainKwVol)}</b> impressions</span> <span class="tag-bing" title="Source: Microsoft Bing API">Bing</span>`
        : bingCfg?.key
          ? `<button type="button" class="btn-table-key-link" id="btnOverviewFetchBing">Fetch from Bing</button>`
          : `<button type="button" class="btn-table-key-link" data-action="open-keys">+ Connect Bing API</button>`;

    const seodataSummaryChip =
      mainKwSeodataVol != null
        ? `<span class="font-mono"><b>${fmt(mainKwSeodataVol)}</b>/mo</span> <span class="tag-seodata" title="Source: seodata.dev API">seodata</span>`
        : seodataCfg
          ? `<button type="button" class="btn-table-key-link" id="btnOverviewFetchSeodata">Fetch from Seodata</button>`
          : `<button type="button" class="btn-table-key-link" data-action="open-keys">+ Connect Seodata API</button>`;

    const cruxCfg = getCruxConfig();
    const cruxVerdict = state.cruxData?.record
      ? getCwvVerdict(state.cruxData.record.metrics)
      : null;
    const cruxLcpP75 = state.cruxData?.record?.metrics?.largest_contentful_paint?.percentiles?.p75;
    const cruxLcpText =
      cruxLcpP75 != null
        ? `LCP ${(Number(cruxLcpP75) / 1000).toFixed(2)}s`
        : '';
    const cruxSummaryChip = state.cruxLoading
      ? `<span class="muted small">Fetching CrUX…</span>`
      : cruxVerdict
        ? `<button type="button" class="btn-table-key-link" data-jump-nav="ux" title="${esc(state.cruxData?.citation || 'Source: Google Chrome UX Report (CrUX) API')}">${esc(cruxVerdict.label)}${cruxLcpText ? ` · ${cruxLcpText}` : ''}</button>`
        : cruxCfg?.key
          ? `<button type="button" class="btn-table-key-link" data-jump-nav="ux">Open UX Report →</button>`
          : `<button type="button" class="btn-table-key-link" data-action="open-keys">+ Connect CrUX API</button>`;

    const lhCats = state.lighthouseData?.lighthouseResult?.categories;
    const lhChip = state.lighthouseLoading
      ? `<span class="muted small">Running Lighthouse…</span>`
      : lhCats
        ? `<button type="button" class="btn-table-key-link" data-jump-nav="lighthouse" title="${esc(state.lighthouseData?.citation || 'Source: Google Lighthouse')}">P ${lhCats.performance?.score != null ? Math.round(lhCats.performance.score * 100) : '–'} · A ${lhCats.accessibility?.score != null ? Math.round(lhCats.accessibility.score * 100) : '–'} · SEO ${lhCats.seo?.score != null ? Math.round(lhCats.seo.score * 100) : '–'}</button>`
        : `<button type="button" class="btn-table-key-link" data-jump-nav="lighthouse">Open Lighthouse →</button>`;

    const overviewEl = $('#overview-content');
    if (overviewEl) {
      overviewEl.innerHTML = `
        <!-- Hero Banner -->
        <section class="overview-hero">
          <div class="hero-score-card">
            <div class="hero-card-label">${statusHeadline}</div>
            ${heroArcGaugeSvg(avgAlign)}
          </div>
          <div class="hero-stat-tiles">
            <div class="hero-tile">
              <div class="hero-tile-label">Keywords Found</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${d.keywords.length}</span>
                <span class="hero-delta delta-up">${corePct}% core</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Topic Clusters</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${clusterCount}</span>
                <span class="hero-delta delta-info">${pCount} primary</span>
              </div>
            </div>
            <div class="hero-tile">
              <div class="hero-tile-label">Word Count</div>
              <div class="hero-tile-row">
                <span class="hero-tile-num">${fmt(m.word_count)}</span>
                <span class="hero-delta delta-neutral">${secs.length} sections</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Two-Column Bento Grid -->
        <section class="overview-bento">
          <div class="bento-col-left">
            <!-- Analysed Page Snapshot -->
            <div class="bento-card">
              <div class="bento-card-head">
                <h3>Analysed Page</h3>
                <button type="button" class="bento-view-all" data-jump-nav="data">View All</button>
              </div>
              <div class="snapshot-list">
                <div class="snapshot-row">
                  <div class="snapshot-meta">
                    <div class="snapshot-title-line">
                      <span class="status-dot-sm ${avgAlign >= 65 ? 'dot-good' : 'dot-amber'}"></span>
                      <span class="snapshot-url" title="${esc(d.url)}">${esc(trunc(domainLabel, 48))}</span>
                    </div>
                    <div class="snapshot-sub">${esc(trunc(m.title || 'Untitled document', 52))}</div>
                  </div>
                  <div class="snapshot-gauge">
                    ${gaugeRingSvg(corePct, `${corePct}%`, 'g-ov-core')}
                    <div class="snapshot-gauge-text">
                      <b>${corePct}%</b>
                      <span>core focus</span>
                    </div>
                  </div>
                </div>
                <div class="snapshot-row">
                  <div class="snapshot-meta">
                    <div class="snapshot-title-line">
                      <span class="status-dot-sm dot-cyan"></span>
                      <span class="snapshot-url">Main Topic: ${esc(d.main_topic?.keyword || '–')}</span>
                    </div>
                    <div class="snapshot-sub">${pCount} Primary · ${sCount} Secondary signals</div>
                  </div>
                  <div class="snapshot-bing-col" style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                    <div>${bingSummaryChip}</div>
                    <div>${seodataSummaryChip}</div>
                  </div>
                </div>
                <div class="snapshot-row">
                  <div class="snapshot-meta">
                    <div class="snapshot-title-line">
                      <span class="status-dot-sm ${cruxVerdict?.status === 'passed' ? 'dot-good' : cruxVerdict?.status === 'failed' ? 'dot-amber' : 'dot-cyan'}"></span>
                      <span class="snapshot-url">Field UX (Chrome UX Report)</span>
                    </div>
                    <div class="snapshot-sub">
                      ${
                        state.cruxData?.isTestFixture
                          ? 'Synthetic test fixture · Connect CrUX API for live field vitals'
                          : state.cruxData?.record
                            ? '28-day real-user LCP, INP & CLS'
                            : 'Connect Google CrUX key to audit field UX'
                      }
                    </div>
                  </div>
                  <div class="snapshot-bing-col">
                    ${cruxSummaryChip}
                  </div>
                </div>
                <div class="snapshot-row">
                  <div class="snapshot-meta">
                    <div class="snapshot-title-line">
                      <span class="status-dot-sm ${lhCats ? (Number(lhCats.seo?.score ?? 0) >= 0.9 ? 'dot-good' : 'dot-amber') : 'dot-cyan'}"></span>
                      <span class="snapshot-url">Google Lighthouse Audit</span>
                    </div>
                    <div class="snapshot-sub">
                      ${
                        state.lighthouseData?.isTestFixture
                          ? 'Synthetic LHR v12 fixture · Run Lighthouse for live scores'
                          : lhCats
                            ? 'Performance, Accessibility, Best Practices & SEO'
                            : 'Run simulated Lighthouse lab audit or import .lhr.json'
                      }
                    </div>
                  </div>
                  <div class="snapshot-bing-col">
                    ${lhChip}
                  </div>
                </div>
              </div>
            </div>

            <!-- Topic Clusters Donut Card -->
            <div class="bento-card">
              <div class="bento-card-head">
                <h3>Top Topic Clusters</h3>
                <button type="button" class="bento-view-all" data-jump-nav="graph">View Graph</button>
              </div>
              <div class="donut-layout">
                <div class="donut-chart-wrap">${donut.svg}</div>
                <div class="donut-legend">${donut.legend}</div>
              </div>
            </div>
          </div>

          <div class="bento-col-right">
            <div class="bento-card bento-card-tall">
              <div class="bento-card-head">
                <h3>Next Best Actions</h3>
                <button type="button" class="bento-view-all" data-jump-nav="report">View Report</button>
              </div>

              <div class="projected-box">
                <div class="projected-title">Projected Heading Support</div>
                <div class="projected-sub">If you resolve structural alignment issues below</div>
                <div class="projected-bar-row">
                  <span class="proj-score-now">${avgAlign}<span class="muted small"> /100</span></span>
                  <div class="proj-track">
                    <div class="proj-fill-now" style="width:${avgAlign}%"></div>
                    <div class="proj-fill-gain" style="width:${Math.max(0, projectedScore - avgAlign)}%"></div>
                    <span class="proj-pill">+${projectedGain} pts</span>
                  </div>
                  <span class="proj-score-target">${projectedScore}<span class="muted small"> /100</span></span>
                </div>
              </div>

              <div class="action-list">
                ${displayActions
                  .map(
                    (a, idx) => `
                  <div class="action-row ${idx === 0 ? 'is-highlighted' : ''}">
                    <span class="action-check ${a.tone === 'warn' ? 'is-warn' : ''}" aria-hidden="true">
                      ${idx === 0 ? '✓' : ''}
                    </span>
                    <div class="action-body">
                      <div class="action-title">${esc(a.title)}</div>
                      <div class="action-desc">${esc(a.desc)}</div>
                    </div>
                    <span class="action-delta ${a.tone === 'warn' ? 'is-warn' : ''}">${esc(a.delta)}</span>
                  </div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </section>
      `;

      $('#btnOverviewFetchBing')?.addEventListener('click', () => {
        studio.triggerFetchBingVolume(false);
      });
      $('#btnOverviewFetchSeodata')?.addEventListener('click', () => {
        studio.triggerFetchSeodataVolume(false);
      });
    }
  }

  return { renderSummary };
}
