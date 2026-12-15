import { getCruxConfig } from '../lib/api-keys';
import {
  CRUX_METRICS,
  buildCruxMarkdown,
  fetchCruxReport,
  formatCruxDate,
  getCwvVerdict,
  normalizeCruxInputUrl,
  renderCruxComparisonHtml,
  renderCruxFractionStripHtml,
  renderCruxLcpBreakdownHtml,
  renderCruxMetricCardHtml,
  type CruxApiResponse,
  type CruxFormFactor,
  type CruxScope,
  type CruxViewMode,
} from '../lib/crux-service';
import { download, slug } from './utils';
import type { Studio } from './context';

export function createCruxView(studio: Studio) {
  const { $, $$, esc, state } = studio;

  // UX Report (CrUX) view controls
  const cruxTargetA = $<HTMLInputElement>('#cruxTargetA');
  const cruxTargetB = $<HTMLInputElement>('#cruxTargetB');
  const cruxScopeSel = $<HTMLSelectElement>('#cruxScopeSel');
  const cruxDeviceSel = $<HTMLSelectElement>('#cruxDeviceSel');
  const btnRunCrux = $<HTMLButtonElement>('#btnRunCrux');
  const btnCruxCopyMd = $<HTMLButtonElement>('#btnCruxCopyMd');
  const btnCruxDownloadJson = $<HTMLButtonElement>('#btnCruxDownloadJson');
  const cruxReportContainer = $('#cruxReportContainer');

  if (cruxScopeSel) cruxScopeSel.value = state.cruxScope;
  if (cruxDeviceSel) cruxDeviceSel.value = state.cruxDevice;

  async function loadCruxDemo(): Promise<void> {
    const { getTestCruxData } = await import('../lib/test-data');
    state.cruxData = getTestCruxData();
    renderCruxReport();
    if (state.data) studio.renderSummary();
  }

  /** Re-applies the saved default scope/device to the toolbar selects. */
  function applyCruxDefaults(): void {
    if (cruxScopeSel) cruxScopeSel.value = state.cruxScope;
    if (cruxDeviceSel) cruxDeviceSel.value = state.cruxDevice;
  }

  /** Resets the CrUX view for a newly loaded page; testCrux is the offline fixture, if any. */
  function resetCruxForPage(url: string, testCrux: CruxApiResponse | null): void {
    if (cruxTargetA) {
      cruxTargetA.value = /^https?:\/\//i.test(url) ? url : '';
    }
    state.cruxCompare = null;
    state.cruxData = testCrux;
    state.cruxLoading = false;
    renderCruxReport();
  }

  // ------------------------------------------------------------------ Chrome UX Report (CrUX) Controller
  function updateCruxToolbarUi(): void {
    $$<HTMLButtonElement>('#cruxModeSeg button').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.v === state.cruxMode);
    });
    if (cruxTargetB) {
      cruxTargetB.hidden = state.cruxMode !== 'url-compare';
    }
    if (cruxDeviceSel) {
      cruxDeviceSel.hidden = state.cruxMode === 'device-compare';
    }
    if (btnRunCrux) {
      btnRunCrux.disabled = state.cruxLoading;
      btnRunCrux.textContent = state.cruxLoading
        ? 'Querying CrUX…'
        : 'Run CrUX Report';
    }
  }

  $$<HTMLButtonElement>('#cruxModeSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn.dataset.v as CruxViewMode) || 'single';
      state.cruxMode = mode;
      updateCruxToolbarUi();
      renderCruxReport();
    });
  });

  cruxScopeSel?.addEventListener('change', () => {
    state.cruxScope = (cruxScopeSel.value as CruxScope) || 'url';
  });

  cruxDeviceSel?.addEventListener('change', () => {
    state.cruxDevice = (cruxDeviceSel.value as CruxFormFactor) || '';
  });

  btnRunCrux?.addEventListener('click', () => {
    runCruxAnalysis();
  });

  cruxTargetA?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCruxAnalysis();
    }
  });

  cruxTargetB?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCruxAnalysis();
    }
  });

  btnCruxCopyMd?.addEventListener('click', () => {
    const targetRes =
      state.cruxMode === 'single'
        ? state.cruxData
        : state.cruxCompare?.resA || state.cruxData;
    const md = targetRes ? buildCruxMarkdown(targetRes) : '';
    if (!md) return;
    navigator.clipboard.writeText(md).catch(() => {});
    if (btnCruxCopyMd) {
      const prev = btnCruxCopyMd.textContent;
      btnCruxCopyMd.textContent = 'Copied ✓';
      setTimeout(() => {
        if (btnCruxCopyMd) btnCruxCopyMd.textContent = prev || 'Copy Markdown';
      }, 1500);
    }
  });

  btnCruxDownloadJson?.addEventListener('click', () => {
    const payload =
      state.cruxMode === 'single' ? state.cruxData : state.cruxCompare;
    if (!payload) return;
    download(
      JSON.stringify(payload, null, 2),
      `${slug(state.data?.url)}-crux-ux-report.json`,
      'application/json'
    );
  });

  async function runCruxAnalysis(overrideScope?: CruxScope): Promise<void> {
    const cfg = getCruxConfig();
    if (!cfg?.key) {
      state.cruxLoading = false;
      state.cruxData = {
        error: {
          code: 'MISSING_API_KEY',
          message:
            'No Google CrUX API key found in browser storage. Add your key on the Integrations page to query live 28-day field metrics.',
        },
      };
      updateCruxToolbarUi();
      renderCruxReport();
      return;
    }

    const rawA =
      cruxTargetA?.value.trim() ||
      (state.data?.url && /^https?:\/\//i.test(state.data.url)
        ? state.data.url
        : '');
    if (!rawA) {
      state.cruxData = {
        error: {
          code: 'MISSING_URL',
          message:
            'Enter a public HTTPS URL above to inspect its Google Chrome UX Report metrics.',
        },
      };
      renderCruxReport();
      return;
    }

    const targetA = normalizeCruxInputUrl(rawA);
    if (cruxTargetA) cruxTargetA.value = targetA;
    const scope = overrideScope || state.cruxScope;
    if (overrideScope) {
      state.cruxScope = overrideScope;
      if (cruxScopeSel) cruxScopeSel.value = overrideScope;
    }

    state.cruxLoading = true;
    updateCruxToolbarUi();
    renderCruxReport();

    try {
      if (state.cruxMode === 'device-compare') {
        const [phoneRes, desktopRes] = await Promise.all([
          fetchCruxReport(
            { target: targetA, scope, formFactor: 'PHONE', includeHistory: false },
            cfg
          ),
          fetchCruxReport(
            {
              target: targetA,
              scope,
              formFactor: 'DESKTOP',
              includeHistory: false,
            },
            cfg
          ),
        ]);
        state.cruxCompare = {
          labelA: `${targetA} (Phone)`,
          labelB: `${targetA} (Desktop)`,
          resA: phoneRes,
          resB: desktopRes,
        };
      } else if (state.cruxMode === 'url-compare') {
        const rawB = cruxTargetB?.value.trim() || '';
        const targetB = rawB
          ? normalizeCruxInputUrl(rawB)
          : (() => {
              try {
                return new URL(targetA).origin;
              } catch {
                return targetA;
              }
            })();
        if (cruxTargetB) cruxTargetB.value = targetB;
        const [resA, resB] = await Promise.all([
          fetchCruxReport(
            {
              target: targetA,
              scope,
              formFactor: state.cruxDevice,
              includeHistory: false,
            },
            cfg
          ),
          fetchCruxReport(
            {
              target: targetB,
              scope: scope === 'origin' ? 'origin' : 'url',
              formFactor: state.cruxDevice,
              includeHistory: false,
            },
            cfg
          ),
        ]);
        state.cruxCompare = {
          labelA: targetA,
          labelB: targetB,
          resA,
          resB,
        };
      } else {
        const res = await fetchCruxReport(
          {
            target: targetA,
            scope,
            formFactor: state.cruxDevice,
            includeHistory: true,
          },
          cfg
        );
        state.cruxData = res;
      }
    } finally {
      state.cruxLoading = false;
      updateCruxToolbarUi();
      renderCruxReport();
      if (state.data) studio.renderSummary();
    }
  }

  function renderCruxReport(): void {
    if (!cruxReportContainer) return;
    updateCruxToolbarUi();

    const cfg = getCruxConfig();
    if (state.cruxLoading) {
      cruxReportContainer.innerHTML = `
        <div class="crux-empty-card">
          <span class="spin"></span>
          <h3>Querying Google Chrome UX Report API…</h3>
          <p>Fetching 28-day field metrics, density histograms, and 40-week historical trendlines.</p>
        </div>
      `;
      return;
    }

    if (state.cruxMode !== 'single') {
      if (!state.cruxCompare) {
        cruxReportContainer.innerHTML = `
          <div class="crux-empty-card">
            <h3>${state.cruxMode === 'device-compare' ? 'Compare Mobile vs Desktop Field UX' : 'Compare Two URLs or URL vs Origin'}</h3>
            <p>Click <b>Run CrUX Report</b> above to fetch live field distributions side by side.</p>
            <div class="crux-empty-actions">
              <button type="button" class="btn btn-sm btn-primary-action" id="btnCruxStartCompare">Run Comparison</button>
              ${!cfg?.key ? `<button type="button" class="btn btn-sm" data-action="open-keys">Connect Google CrUX Key</button>` : ''}
            </div>
          </div>
        `;
        $('#btnCruxStartCompare')?.addEventListener('click', () => {
          runCruxAnalysis();
        });
        return;
      }

      const { labelA, labelB, resA, resB } = state.cruxCompare;
      cruxReportContainer.innerHTML = `
        ${renderCruxComparisonHtml(labelA, labelB, resA, resB)}
        <div class="crux-citation-bar">
          <span class="tag-bing">Source: Google Chrome UX Report (CrUX) API</span>
          <span class="muted small">28-day rolling field collection window · Client-supplied credentials.</span>
        </div>
      `;
      return;
    }

    const res = state.cruxData;
    if (!res) {
      cruxReportContainer.innerHTML = `
        <div class="crux-empty-card">
          <h3>Real-User Field Performance (CrUX)</h3>
          <p>${
            cfg?.key
              ? 'Your Google CrUX API key is connected. Enter a URL above and click Run CrUX Report to fetch Core Web Vitals.'
              : 'Save your Google CrUX API key in Integrations (stored locally in your browser) to inspect real-user LCP, INP, CLS, and 40-week history—or load our offline test fixture.'
          }</p>
          <div class="crux-empty-actions">
            ${
              cfg?.key
                ? `<button type="button" class="btn btn-sm btn-primary-action" id="btnCruxRunNow">Run CrUX Report</button>`
                : `<button type="button" class="btn btn-sm btn-primary-action" data-action="open-keys">Connect CrUX API Key</button>`
            }
            <button type="button" class="btn btn-sm" id="btnCruxLoadDemo">Load CrUX Test Fixture</button>
          </div>
        </div>
      `;
      $('#btnCruxRunNow')?.addEventListener('click', () => runCruxAnalysis());
      $('#btnCruxLoadDemo')?.addEventListener('click', loadCruxDemo);
      return;
    }

    if (res.error || !res.record) {
      const errMsg =
        res.error?.message ||
        'Chrome UX Report returned no metrics for this target.';
      const canFallback = Boolean(
        res.error?.canFallbackToOrigin && res.error?.suggestedOrigin
      );
      cruxReportContainer.innerHTML = `
        <div class="crux-error-card">
          <div class="crux-error-head">
            <span class="crux-badge crux-badge-poor">CrUX Lookup Notice</span>
            <h3>Could not load CrUX record</h3>
          </div>
          <p>${esc(errMsg)}</p>
          <div class="crux-empty-actions">
            ${
              res.error?.code === 'MISSING_API_KEY'
                ? `<button type="button" class="btn btn-sm btn-primary-action" data-action="open-keys">Configure CrUX Key</button>`
                : ''
            }
            ${
              canFallback
                ? `<button type="button" class="btn btn-sm btn-primary-action" id="btnCruxFallbackOrigin">Try Origin (${esc(res.error?.suggestedOrigin || '')})</button>`
                : ''
            }
            <button type="button" class="btn btn-sm" id="btnCruxLoadDemo">Load CrUX Test Fixture</button>
          </div>
        </div>
      `;
      $('#btnCruxFallbackOrigin')?.addEventListener('click', () => {
        if (cruxTargetA && res.error?.suggestedOrigin) {
          cruxTargetA.value = res.error.suggestedOrigin;
        }
        runCruxAnalysis('origin');
      });
      $('#btnCruxLoadDemo')?.addEventListener('click', loadCruxDemo);
      return;
    }

    const record = res.record;
    const metrics = record.metrics || {};
    const verdict = getCwvVerdict(metrics);
    const targetLabel =
      record.key.url || record.key.origin || res.meta?.requestedTarget || '';
    const period = record.collectionPeriod
      ? `${formatCruxDate(record.collectionPeriod.firstDate)} – ${formatCruxDate(record.collectionPeriod.lastDate)}`
      : '28-day rolling window';
    const historyMetrics = res.history?.metrics || {};
    const historyPeriods = res.history?.collectionPeriods;

    const coreDefs = CRUX_METRICS.filter((m) => m.tier === 'core');
    const diagDefs = CRUX_METRICS.filter((m) => m.tier === 'diagnostic');

    const lcpBreakdownHtml = renderCruxLcpBreakdownHtml(metrics);
    const formFactorHtml = renderCruxFractionStripHtml(
      'Traffic Form Factor Distribution',
      metrics.form_factors?.fractions
    );
    const navTypesHtml = renderCruxFractionStripHtml(
      'Page Navigation Types',
      metrics.navigation_types?.fractions
    );

    const normNote =
      res.urlNormalizationDetails?.normalizedUrl &&
      res.urlNormalizationDetails.normalizedUrl !==
        res.urlNormalizationDetails.originalUrl
        ? `<div class="crux-norm-note mono">Normalised from ${esc(res.urlNormalizationDetails.originalUrl)} → ${esc(res.urlNormalizationDetails.normalizedUrl)}</div>`
        : '';

    cruxReportContainer.innerHTML = `
      <div class="crux-verdict-banner">
        <div class="crux-verdict-main">
          <div class="crux-verdict-meta">
            <span class="crux-badge ${verdict.cls}">${esc(verdict.label)}</span>
            <span class="crux-pill-meta">${record.key.origin ? 'Origin Scope' : 'Page URL Scope'}</span>
            <span class="crux-pill-meta">${esc(record.key.formFactor || 'All Devices')}</span>
            ${
              res.isTestFixture
                ? `<span class="crux-badge crux-badge-warn">Synthetic Test Data</span>`
                : `<span class="tag-bing">Live CrUX API</span>`
            }
          </div>
          <h3 class="crux-target-heading mono">${esc(targetLabel)}</h3>
          ${normNote}
        </div>
        <div class="crux-verdict-period mono">
          <div class="muted small">28-Day Collection Window</div>
          <b>${esc(period)}</b>
        </div>
      </div>

      <section class="crux-tier-section">
        <div class="crux-tier-header">
          <h4>Core Web Vitals</h4>
          <span class="muted small">Official Google ranking &amp; page experience signals (p75 target vs 75th percentile threshold)</span>
        </div>
        <div class="crux-metric-grid">
          ${coreDefs
            .map((def) =>
              renderCruxMetricCardHtml(
                def,
                metrics[def.key],
                historyMetrics[def.key],
                historyPeriods
              )
            )
            .join('')}
        </div>
      </section>

      <section class="crux-tier-section">
        <div class="crux-tier-header">
          <h4>Loading &amp; Network Diagnostics</h4>
          <span class="muted small">Supporting latency milestones explaining why LCP or TTFB drifts</span>
        </div>
        <div class="crux-metric-grid">
          ${diagDefs
            .map((def) =>
              renderCruxMetricCardHtml(
                def,
                metrics[def.key],
                historyMetrics[def.key],
                historyPeriods
              )
            )
            .join('')}
        </div>
      </section>

      ${lcpBreakdownHtml}

      ${
        formFactorHtml || navTypesHtml
          ? `<section class="crux-fractions-grid">
              ${formFactorHtml}
              ${navTypesHtml}
            </section>`
          : ''
      }

      <div class="crux-citation-bar">
        <span class="${res.isTestFixture ? 'crux-badge crux-badge-warn' : 'tag-bing'}">
          ${
            res.isTestFixture
              ? 'Offline Test Fixture (Simulated CrUX Field Metrics)'
              : esc(res.citation || 'Source: Google Chrome UX Report (CrUX) API')
          }
        </span>
        <span class="muted small">
          ${
            res.isTestFixture
              ? 'Simulated 28-day & 40-week metrics from src/lib/test-data.ts. Connect a Google CrUX API key in Integrations to replace with live field data.'
              : 'Live field telemetry fetched directly using your browser-stored Google CrUX API key.'
          }
        </span>
      </div>
    `;
  }

  return { runCruxAnalysis, renderCruxReport, applyCruxDefaults, resetCruxForPage };
}
