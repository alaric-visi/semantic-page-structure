import { getLighthouseConfig } from '../lib/api-keys';
import {
  isStackPackCatalogLoaded,
  loadStackPackCatalog,
  resolveLighthouseStackPacks,
} from '../lib/lighthouse-stack-packs';
import {
  buildLighthouseMarkdown,
  extractLabMetrics,
  extractLighthouseCategories,
  extractOpportunities,
  fetchLighthouseReport,
  parseImportedLhrJson,
  renderLhScoreGaugeSvg,
  type LighthouseReportResponse,
  type LighthouseViewFilter,
} from '../lib/lighthouse-service';
import { download, slug } from './utils';
import type { Studio } from './context';
import { isHttpUrl, withHttpsScheme } from '../lib/url';
import {
  auditMatchesSearch,
  renderAuditItemHtml,
  renderCategorySectionHtml,
  renderEntitiesSectionHtml,
  renderStackBannerHtml,
} from './lighthouse-sections';

export function createLighthouseView(studio: Studio) {
  const { $, $$, esc, state } = studio;

  const lhTargetUrl = $<HTMLInputElement>('#lhTargetUrl');
  const btnRunLighthouse = $<HTMLButtonElement>('#btnRunLighthouse');
  const btnImportLhr = $<HTMLButtonElement>('#btnImportLhr');
  const lhImportFile = $<HTMLInputElement>('#lhImportFile');
  const btnLhCopyMd = $<HTMLButtonElement>('#btnLhCopyMd');
  const btnLhDownloadJson = $<HTMLButtonElement>('#btnLhDownloadJson');
  const lhStackPackSel = $<HTMLSelectElement>('#lhStackPackSel');
  const lhDemoBuildSel = $<HTMLSelectElement>('#lhDemoBuildSel');
  const lhAuditSearch = $<HTMLInputElement>('#lhAuditSearch');
  const lhReportContainer = $('#lhReportContainer');

  async function loadLighthouseDemo(presetId = 'wordpress'): Promise<void> {
    const { getTestLighthouseData } = await import('../lib/test-data');
    const fixture = getTestLighthouseData(presetId);
    state.lighthouseData = fixture;
    state.lighthouseStackPack = 'auto';
    if (lhStackPackSel) lhStackPackSel.value = 'auto';
    if (lhDemoBuildSel) lhDemoBuildSel.value = presetId;
    if (lhTargetUrl && fixture.requestedUrl) {
      lhTargetUrl.value = fixture.requestedUrl;
    }
    renderLighthouseReport();
    if (state.data) {
      studio.renderSummary();
      studio.renderReport();
    }
  }

  function applyLighthouseDefaults(): void {
    const cfg = getLighthouseConfig();
    if (cfg?.defaultStrategy) {
      state.lighthouseStrategy = cfg.defaultStrategy;
    }
    updateLighthouseToolbarUi();
  }

  function resetLighthouseForPage(
    url: string,
    testLighthouse: LighthouseReportResponse | null,
  ): void {
    if (lhTargetUrl) {
      lhTargetUrl.value = isHttpUrl(url) ? url : '';
    }
    state.lighthouseData = testLighthouse;
    state.lighthouseLoading = false;
    state.lighthouseFilter = 'overview';
    state.lighthouseStackPack = 'auto';
    state.lighthouseSearch = '';
    if (lhStackPackSel) lhStackPackSel.value = 'auto';
    if (lhDemoBuildSel) {
      lhDemoBuildSel.value = testLighthouse?.isTestFixture ? 'wordpress' : '';
    }
    if (lhAuditSearch) lhAuditSearch.value = '';
    renderLighthouseReport();
  }

  function updateLighthouseToolbarUi(): void {
    $$<HTMLButtonElement>('#lhStrategySeg button').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.v === state.lighthouseStrategy);
    });
    $$<HTMLButtonElement>('#lhFilterSeg button').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.v === state.lighthouseFilter);
    });
    if (btnRunLighthouse) {
      btnRunLighthouse.disabled = state.lighthouseLoading;
      btnRunLighthouse.textContent = state.lighthouseLoading
        ? 'Running Lighthouse…'
        : 'Run Lighthouse';
    }
  }

  $$<HTMLButtonElement>('#lhStrategySeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.v === 'desktop' ? 'desktop' : 'mobile';
      state.lighthouseStrategy = next;
      updateLighthouseToolbarUi();
    });
  });

  $$<HTMLButtonElement>('#lhFilterSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lighthouseFilter = (btn.dataset.v as LighthouseViewFilter) || 'overview';
      updateLighthouseToolbarUi();
      renderLighthouseReport();
    });
  });

  lhStackPackSel?.addEventListener('change', () => {
    state.lighthouseStackPack = lhStackPackSel.value || 'auto';
    renderLighthouseReport();
    if (state.data) studio.renderReport();
  });

  lhDemoBuildSel?.addEventListener('change', () => {
    const presetId = lhDemoBuildSel.value;
    if (!presetId) return;
    void loadLighthouseDemo(presetId);
  });

  lhAuditSearch?.addEventListener('input', () => {
    state.lighthouseSearch = lhAuditSearch.value.trim().toLowerCase();
    renderLighthouseReport();
  });

  lhTargetUrl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runLighthouseAudit();
    }
  });

  btnRunLighthouse?.addEventListener('click', () => {
    runLighthouseAudit();
  });

  btnImportLhr?.addEventListener('click', () => {
    lhImportFile?.click();
  });

  lhImportFile?.addEventListener('change', async () => {
    const file = lhImportFile.files?.[0];
    if (!file) return;
    const raw = await file.text();
    const imported = parseImportedLhrJson(raw);
    state.lighthouseData = imported;
    if (lhDemoBuildSel) lhDemoBuildSel.value = '';
    if (imported.requestedUrl && lhTargetUrl) {
      lhTargetUrl.value = imported.requestedUrl;
    }
    lhImportFile.value = '';
    renderLighthouseReport();
    if (state.data) {
      studio.renderSummary();
      studio.renderReport();
    }
  });

  btnLhCopyMd?.addEventListener('click', () => {
    const md = state.lighthouseData
      ? buildLighthouseMarkdown(state.lighthouseData, state.lighthouseStackPack)
      : '';
    if (!md) return;
    navigator.clipboard.writeText(md).catch(() => {});
    if (btnLhCopyMd) {
      const prev = btnLhCopyMd.textContent;
      btnLhCopyMd.textContent = 'Copied ✓';
      setTimeout(() => {
        if (btnLhCopyMd) btnLhCopyMd.textContent = prev || 'Copy Markdown';
      }, 1500);
    }
  });

  btnLhDownloadJson?.addEventListener('click', () => {
    const payload = state.lighthouseData?.lighthouseResult || state.lighthouseData;
    if (!payload) return;
    download(
      JSON.stringify(payload, null, 2),
      `${slug(lhTargetUrl?.value || state.data?.url)}-lighthouse.lhr.json`,
      'application/json',
    );
  });

  async function runLighthouseAudit(): Promise<void> {
    const rawUrl =
      lhTargetUrl?.value.trim() ||
      (isHttpUrl(state.data?.url) ? state.data.url : '');
    if (!rawUrl) {
      state.lighthouseData = {
        error: {
          code: 'MISSING_URL',
          message:
            'Enter a public HTTPS URL above to execute a Google Lighthouse audit — or click Import .lhr.json to inspect a local Lighthouse export.',
        },
      };
      renderLighthouseReport();
      return;
    }

    const normalized = withHttpsScheme(rawUrl);
    if (lhTargetUrl) lhTargetUrl.value = normalized;

    state.lighthouseLoading = true;
    updateLighthouseToolbarUi();
    renderLighthouseReport();

    try {
      const cfg = getLighthouseConfig();
      const res = await fetchLighthouseReport(
        { target: normalized, strategy: state.lighthouseStrategy },
        cfg,
      );
      state.lighthouseData = res;
      if (lhDemoBuildSel) lhDemoBuildSel.value = '';
    } finally {
      state.lighthouseLoading = false;
      updateLighthouseToolbarUi();
      renderLighthouseReport();
      if (state.data) {
      studio.renderSummary();
      studio.renderReport();
    }
    }
  }

  function renderLighthouseReport(): void {
    if (!lhReportContainer) return;
    updateLighthouseToolbarUi();

    // The bundled stack-pack advice is loaded only once there is a report to
    // show; re-render both views that use it when it arrives.
    if (state.lighthouseData?.lighthouseResult && !isStackPackCatalogLoaded()) {
      loadStackPackCatalog().then(
        () => {
          renderLighthouseReport();
          if (state.data) studio.renderReport();
        },
        () => {
          /* offline: reports still render, using only the packs inside the result */
        },
      );
    }

    if (state.lighthouseLoading) {
      lhReportContainer.innerHTML = `
        <div class="crux-empty-card">
          <span class="spin"></span>
          <h3>Running Google Lighthouse Audit…</h3>
          <p>Auditing Performance, Accessibility, Best Practices and SEO via Google PageSpeed Insights v5 (${esc(state.lighthouseStrategy)} emulation). This typically takes 10–25 seconds.</p>
        </div>
      `;
      return;
    }

    const res = state.lighthouseData;
    if (!res) {
      lhReportContainer.innerHTML = `
        <div class="crux-empty-card">
          <h3>Comprehensive Google Lighthouse Report</h3>
          <p>Run a full 4-category audit (Performance, Accessibility, Best Practices and Technical SEO) on any public URL, import a local <code>.lhr.json</code> report from <code>GoogleChrome/lighthouse</code>, or load the offline test fixture.</p>
          <div class="crux-empty-actions">
            <button type="button" class="btn btn-sm btn-primary-action" id="btnLhRunNow">Run Lighthouse</button>
            <button type="button" class="btn btn-sm" id="btnLhImportEmpty">Import .lhr.json</button>
            <button type="button" class="btn btn-sm" id="btnLhLoadDemo">Load Lighthouse Test Fixture</button>
          </div>
        </div>
      `;
      $('#btnLhRunNow')?.addEventListener('click', () => runLighthouseAudit());
      $('#btnLhImportEmpty')?.addEventListener('click', () => lhImportFile?.click());
      $('#btnLhLoadDemo')?.addEventListener('click', () => void loadLighthouseDemo());
      return;
    }

    if (res.error || !res.lighthouseResult) {
      lhReportContainer.innerHTML = `
        <div class="crux-error-card">
          <div class="crux-error-head">
            <span class="crux-badge crux-badge-poor">Lighthouse Audit Notice</span>
            <h3>Could not complete Lighthouse run</h3>
          </div>
          <p>${esc(res.error?.message || 'No Lighthouse Result (LHR) data returned.')}</p>
          <div class="crux-empty-actions">
            <button type="button" class="btn btn-sm btn-primary-action" data-action="open-keys">Configure Google API Key</button>
            <button type="button" class="btn btn-sm" id="btnLhImportErr">Import .lhr.json</button>
            <button type="button" class="btn btn-sm" id="btnLhLoadDemo">Load Test Fixture</button>
          </div>
        </div>
      `;
      $('#btnLhImportErr')?.addEventListener('click', () => lhImportFile?.click());
      $('#btnLhLoadDemo')?.addEventListener('click', () => void loadLighthouseDemo());
      return;
    }

    const lhr = res.lighthouseResult;
    const activePacks = resolveLighthouseStackPacks(lhr, state.lighthouseStackPack);
    const cats = extractLighthouseCategories(lhr);
    const metrics = extractLabMetrics(lhr);
    const opps = extractOpportunities(lhr).filter((o) =>
      auditMatchesSearch(o.audit, o.groupTitle, state.lighthouseSearch),
    );
    const targetDisplay =
      lhr.finalDisplayedUrl || lhr.finalUrl || lhr.requestedUrl || res.requestedUrl || '';
    const strategyLabel = (
      res.strategy ||
      lhr.configSettings?.formFactor ||
      'mobile'
    ).toUpperCase();
    const filter = state.lighthouseFilter;

    const visibleCats =
      filter === 'overview'
        ? cats
        : filter === 'diagnostics'
          ? []
          : cats.filter((c) => c.id === filter);

    const stackBannerHtml = renderStackBannerHtml(lhr, activePacks);

    lhReportContainer.innerHTML = `
      <div class="crux-verdict-banner lh-header-banner">
        <div class="crux-verdict-main">
          <div class="crux-verdict-meta">
            <span class="crux-pill-meta">${esc(strategyLabel)} Emulation</span>
            ${lhr.lighthouseVersion ? `<span class="crux-pill-meta">Lighthouse v${esc(lhr.lighthouseVersion)}</span>` : ''}
            ${
              res.isTestFixture
                ? `<span class="crux-badge crux-badge-warn">Synthetic Test Fixture</span>`
                : res.isImportedLhr
                  ? `<span class="tag-seodata">Imported LHR JSON</span>`
                  : `<span class="tag-bing">Live Lighthouse Audit</span>`
            }
          </div>
          <h3 class="crux-target-heading mono">${esc(targetDisplay)}</h3>
        </div>
        <div class="crux-verdict-period mono">
          <div class="muted small">Captured Timestamp</div>
          <b>${esc((lhr.fetchTime || res.analyzedAt || '').slice(0, 19).replace('T', ' '))} UTC</b>
        </div>
      </div>

      <section class="lh-score-strip">
        ${cats
          .map(
            (c) => `
          <button type="button" class="lh-score-card ${filter === c.id ? 'is-selected' : ''}" data-lh-jump="${esc(c.id)}">
            ${renderLhScoreGaugeSvg(c.pct, c.cls, 64)}
            <div class="lh-score-card-meta">
              <div class="lh-score-card-title">${esc(c.title)}</div>
              <div class="lh-score-card-sub muted small">${c.passedCount} passed · ${c.failedCount} issues</div>
            </div>
          </button>`,
          )
          .join('')}
      </section>

      ${
        filter === 'overview' || filter === 'performance'
          ? `
        <section class="lh-lab-section">
          <div class="crux-tier-header">
            <h4>Performance Lab Metrics</h4>
            <span class="muted small">Simulated ${esc(strategyLabel.toLowerCase())} CPU/network timing &amp; weighted score contribution</span>
          </div>
          <div class="lh-lab-grid">
            ${metrics
              .map(
                (m) => `
              <article class="lh-lab-card">
                <div class="lh-lab-top">
                  <span class="crux-metric-code">${esc(m.shortName)}</span>
                  ${m.weight > 0 ? `<span class="lh-pill-weight mono">${m.weight}% weight</span>` : '<span class="lh-pill-weight mono">Diagnostic</span>'}
                </div>
                <div class="lh-lab-val-row">
                  <span class="lh-audit-dot ${esc(m.cls)}" aria-hidden="true"></span>
                  <span class="lh-lab-val mono">${esc(m.displayValue)}</span>
                </div>
                <div class="lh-lab-name">${esc(m.title)}</div>
              </article>`,
              )
              .join('')}
          </div>
        </section>

        ${
          opps.length
            ? `
          <section class="lh-cat-section">
            <div class="crux-tier-header">
              <h4>Top Speed Opportunities (${opps.length})</h4>
              <span class="muted small">Ranked by highest estimated millisecond and payload byte reduction</span>
            </div>
            <div class="lh-audit-list">
              ${opps
                .map((o, idx) =>
                  renderAuditItemHtml(o.audit, {
                    groupTitle: o.groupTitle,
                    openByDefault: idx === 0,
                    activePacks,
                  }),
                )
                .join('')}
            </div>
          </section>`
            : ''
        }
      `
          : ''
      }

      ${visibleCats.map((c) => renderCategorySectionHtml(lhr, c, activePacks, state.lighthouseSearch)).join('')}

      ${
        filter === 'overview' || filter === 'diagnostics'
          ? renderEntitiesSectionHtml(lhr)
          : ''
      }

      ${stackBannerHtml}
    `;

    lhReportContainer.querySelectorAll<HTMLButtonElement>('[data-lh-jump]').forEach((card) => {
      card.addEventListener('click', () => {
        const catId = (card.dataset.lhJump as LighthouseViewFilter) || 'overview';
        state.lighthouseFilter = state.lighthouseFilter === catId ? 'overview' : catId;
        updateLighthouseToolbarUi();
        renderLighthouseReport();
      });
    });

    lhReportContainer.querySelectorAll<HTMLButtonElement>('[data-lh-jump-audit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const auditId = btn.dataset.lhJumpAudit;
        if (!auditId) return;
        const findAndFocus = () => {
          const rows = Array.from(
            lhReportContainer.querySelectorAll<HTMLDetailsElement>('.lh-audit-row[data-lh-audit-id]'),
          );
          const targetRow = rows.find((el) => el.dataset.lhAuditId === auditId);
          if (!targetRow) return false;
          const parentDetails = targetRow.closest('details.lh-passed-accordion') as HTMLDetailsElement | null;
          if (parentDetails) parentDetails.open = true;
          targetRow.open = true;
          targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetRow.classList.add('is-highlighted');
          setTimeout(() => targetRow.classList.remove('is-highlighted'), 1600);
          return true;
        };
        if (!findAndFocus() && state.lighthouseFilter !== 'overview') {
          state.lighthouseFilter = 'overview';
          updateLighthouseToolbarUi();
          renderLighthouseReport();
          requestAnimationFrame(() => findAndFocus());
        }
      });
    });
  }

  return { runLighthouseAudit, renderLighthouseReport, applyLighthouseDefaults, resetLighthouseForPage };
}
