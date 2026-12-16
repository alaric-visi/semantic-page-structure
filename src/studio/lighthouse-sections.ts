/**
 * HTML builders for the Lighthouse report: audit rows, category sections,
 * stack-pack guidance and the third-party entities table. They are plain
 * functions of the report data; lighthouse-view.ts wires them to the page.
 */
import { escHtml as esc } from '../lib/html';
import {
  getAuditStackAdvice,
  isSafeStackIconUri,
  summarizeStackPackGuidance,
  type ResolvedStackPack,
  type StackPackGuidanceEntry,
} from '../lib/lighthouse-stack-packs';
import {
  extractCategoryAudits,
  formatMsCompact,
  getLighthouseScoreBand,
  renderLhAuditDetailsHtml,
  renderLhDescriptionHtml,
  renderLhScoreGaugeSvg,
  type ExtractedCategorySummary,
  type LighthouseAudit,
  type LighthouseLhr,
} from '../lib/lighthouse-service';

export function auditMatchesSearch(audit: LighthouseAudit, groupTitle: string, q: string): boolean {
  if (!q) return true;
  if (audit.id.toLowerCase().includes(q)) return true;
  if ((audit.title || '').toLowerCase().includes(q)) return true;
  if ((audit.description || '').toLowerCase().includes(q)) return true;
  if (groupTitle.toLowerCase().includes(q)) return true;
  const itemsText = audit.details?.items ? JSON.stringify(audit.details.items).toLowerCase() : '';
  return itemsText.includes(q);
}

function renderStackAdviceHtml(
  auditId: string,
  activePacks: ResolvedStackPack[],
): string {
  const adviceList = getAuditStackAdvice(auditId, activePacks);
  if (!adviceList.length) return '';
  return adviceList
    .map(
      ({ pack, advice }) => `
      <div class="lh-stack-advice-box">
        <div class="lh-stack-advice-head">
          ${
            isSafeStackIconUri(pack.iconDataURL)
              ? `<span class="lh-stack-icon-wrap"><img src="${esc(pack.iconDataURL)}" alt="" width="16" height="16" /></span>`
              : ''
          }
          <strong>${esc(pack.title)} Stack Guidance</strong>
        </div>
        <p class="lh-stack-advice-body">${renderLhDescriptionHtml(advice)}</p>
      </div>`,
    )
    .join('');
}

export function renderAuditItemHtml(
  audit: LighthouseAudit,
  options: {
    weight?: number;
    groupTitle?: string;
    badgeOverride?: { label: string; cls: string };
    openByDefault?: boolean;
    activePacks?: ResolvedStackPack[];
  } = {},
): string {
  const band = options.badgeOverride || getLighthouseScoreBand(audit.score);
  const activePacks = options.activePacks || [];
  const stackAdvice = getAuditStackAdvice(audit.id, activePacks);
  const hasDetails = Boolean(
    audit.description ||
      audit.explanation ||
      stackAdvice.length > 0 ||
      (audit.details?.headings?.length && audit.details?.items?.length),
  );
  const weightTag =
    options.weight && options.weight > 0
      ? `<span class="lh-pill-weight mono">wt ${options.weight}</span>`
      : '';
  const stackTag = stackAdvice.length
    ? `<span class="lh-pill-stack">${esc(stackAdvice.map((s) => s.pack.title).join(' + '))} ${stackAdvice.length > 1 ? 'tips' : 'tip'}</span>`
    : '';

  return `
    <details class="lh-audit-row" data-lh-audit-id="${esc(audit.id)}" ${options.openByDefault ? 'open' : ''}>
      <summary class="lh-audit-summary">
        <span class="lh-audit-dot ${esc(band.cls)}" aria-hidden="true"></span>
        <span class="lh-audit-title">${renderLhDescriptionHtml(audit.title)}</span>
        ${stackTag}
        ${audit.displayValue ? `<span class="lh-audit-val mono">${esc(audit.displayValue)}</span>` : ''}
        ${weightTag}
        <span class="lh-audit-id mono">${esc(audit.id)}</span>
        ${hasDetails ? '<span class="lh-audit-chev" aria-hidden="true">›</span>' : ''}
      </summary>
      ${
        hasDetails
          ? `<div class="lh-audit-body">
              ${audit.description ? `<p class="lh-audit-desc">${renderLhDescriptionHtml(audit.description)}</p>` : ''}
              ${audit.explanation ? `<p class="lh-audit-expl">${esc(audit.explanation)}</p>` : ''}
              ${renderStackAdviceHtml(audit.id, activePacks)}
              ${renderLhAuditDetailsHtml(audit.details)}
            </div>`
          : ''
      }
    </details>
  `;
}

function renderStackPlaybookEntryHtml(
  entry: StackPackGuidanceEntry,
  showInspectBtn: boolean,
): string {
  const dotCls =
    entry.status === 'passed'
      ? 'lh-good'
      : entry.status === 'reference'
        ? 'lh-neutral'
        : getLighthouseScoreBand(entry.score).cls;
  return `
    <article class="lh-stack-tip-item">
      <div class="lh-stack-tip-head">
        <span class="lh-audit-dot ${esc(dotCls)}" aria-hidden="true"></span>
        <strong class="lh-stack-tip-title">${esc(entry.auditTitle)}</strong>
        <span class="lh-pill-stack">${esc(entry.pack.title)}</span>
        ${entry.displayValue ? `<span class="lh-audit-val mono">${esc(entry.displayValue)}</span>` : ''}
        ${
          entry.status === 'reference'
            ? '<span class="lh-pill-weight mono">Catalog tip</span>'
            : entry.status === 'passed'
              ? '<span class="crux-badge crux-badge-good">Passed</span>'
              : ''
        }
        <span class="spacer"></span>
        ${
          showInspectBtn
            ? `<button type="button" class="btn btn-xs lh-jump-audit-btn" data-lh-jump-audit="${esc(entry.auditId)}">Inspect audit ↑</button>`
            : `<span class="lh-audit-id mono">${esc(entry.auditId)}</span>`
        }
      </div>
      <p class="lh-stack-advice-body">${renderLhDescriptionHtml(entry.advice)}</p>
    </article>
  `;
}

export function renderStackBannerHtml(
  lhr: LighthouseLhr,
  activePacks: ResolvedStackPack[],
): string {
  if (!activePacks.length) {
    return `
      <section class="lh-stack-banner is-empty">
        <div class="lh-stack-banner-head" style="margin-bottom:0">
          <div>
            <div class="crux-section-kicker">Technology Stack &amp; Recommendations</div>
            <h4>No Stack Pack Auto-Detected for This Scan</h4>
          </div>
          <span class="muted small">Pick a platform from <b>Stack: Auto-detect</b> above or load a <b>Sample Build</b> to inspect platform-tailored recommendations.</span>
        </div>
      </section>
    `;
  }

  const summary = summarizeStackPackGuidance(lhr, activePacks);
  const catalogExtras = [...summary.passed, ...summary.reference];

  return `
    <section class="lh-stack-banner">
      <div class="lh-stack-banner-head">
        <div>
          <div class="crux-section-kicker">Detected Technology Stack &amp; Recommendations</div>
          <h4>Active Lighthouse Stack Packs (${activePacks.length})</h4>
        </div>
        <span class="muted small">${summary.actionable.length} actionable fix(es) shown below · ${summary.passed.length} passed · ${summary.reference.length} playbook rule(s)</span>
      </div>
      <div class="lh-stack-cards">
        ${activePacks
          .map((pack) => {
            const packSummary = summarizeStackPackGuidance(lhr, [pack]);
            const modeLabel =
              pack.source === 'manual'
                ? 'Manual Stack Preview'
                : pack.source === 'lhr'
                  ? 'Detected by Lighthouse'
                  : 'Detected via Page Assets';
            return `
              <div class="lh-stack-card">
                ${
                  isSafeStackIconUri(pack.iconDataURL)
                    ? `<span class="lh-stack-icon-wrap"><img src="${esc(pack.iconDataURL)}" alt="" width="20" height="20" /></span>`
                    : ''
                }
                <div class="lh-stack-card-meta">
                  <div class="lh-stack-card-title">${esc(pack.title)}</div>
                  <div class="muted small">${esc(modeLabel)} · ${packSummary.actionable.length} actionable · ${packSummary.passed.length} passed</div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      ${
        summary.actionable.length
          ? `<div class="lh-stack-tips-section">
              <div class="lh-audit-group-title is-fail">Actionable Stack Fixes for This Page (${summary.actionable.length})</div>
              <div class="lh-stack-tips-list">
                ${summary.actionable.map((e) => renderStackPlaybookEntryHtml(e, true)).join('')}
              </div>
            </div>`
          : `<div class="lh-all-good-note" style="margin-top:10px">No failing or warning audits matched active Stack Pack rules on this page — inspect the passed &amp; reference playbook tips below.</div>`
      }

      ${
        catalogExtras.length
          ? `<details class="lh-stack-catalog-drawer" ${summary.actionable.length === 0 ? 'open' : ''}>
              <summary class="lh-passed-summary">View ${summary.passed.length} Passed Check(s) &amp; ${summary.reference.length} Additional Playbook Tip(s)</summary>
              <div class="lh-stack-tips-list">
                ${catalogExtras.map((e) => renderStackPlaybookEntryHtml(e, e.status === 'passed')).join('')}
              </div>
            </details>`
          : ''
      }
    </section>
  `;
}

export function renderCategorySectionHtml(
  lhr: LighthouseLhr,
  cat: ExtractedCategorySummary,
  activePacks: ResolvedStackPack[],
  q: string,
): string {
  const buckets = extractCategoryAudits(lhr, cat.id);
  const failing = buckets.failing.filter((x) => auditMatchesSearch(x.audit, x.groupTitle, q));
  const diagnostics = buckets.diagnostics.filter((x) => auditMatchesSearch(x.audit, x.groupTitle, q));
  const passed = buckets.passed.filter((x) => auditMatchesSearch(x.audit, x.groupTitle, q));
  const other = buckets.other.filter((x) => auditMatchesSearch(x.audit, x.groupTitle, q));

  const band = getLighthouseScoreBand(cat.score);
  return `
    <section class="lh-cat-section" data-lh-cat="${esc(cat.id)}">
      <div class="lh-cat-section-head">
        <div class="lh-cat-title-wrap">
          ${renderLhScoreGaugeSvg(cat.pct, band.cls, 46)}
          <div>
            <h3>${esc(cat.title)}</h3>
            <p class="muted small">${cat.passedCount} passed · ${cat.failedCount} needing attention · ${cat.informativeCount} diagnostics</p>
          </div>
        </div>
        <span class="crux-badge ${cat.cls === 'lh-good' ? 'crux-badge-good' : cat.cls === 'lh-average' ? 'crux-badge-warn' : cat.cls === 'lh-poor' ? 'crux-badge-poor' : 'crux-badge-neutral'}">
          ${cat.pct != null ? `${cat.pct}/100` : 'N/A'}
        </span>
      </div>

      ${
        failing.length
          ? `<div class="lh-audit-group">
              <div class="lh-audit-group-title is-fail">Action Required &amp; Warnings (${failing.length})</div>
              <div class="lh-audit-list">
                ${failing
                  .map((item, idx) =>
                    renderAuditItemHtml(item.audit, {
                      weight: item.weight,
                      groupTitle: item.groupTitle,
                      openByDefault: idx < 3 || Boolean(q),
                      activePacks,
                    }),
                  )
                  .join('')}
              </div>
            </div>`
          : `<div class="lh-all-good-note">No failing weighted audits in ${esc(cat.title)}.</div>`
      }

      ${
        diagnostics.length
          ? `<div class="lh-audit-group">
              <div class="lh-audit-group-title">Diagnostics &amp; Resource Breakdown (${diagnostics.length})</div>
              <div class="lh-audit-list">
                ${diagnostics
                  .map((item) =>
                    renderAuditItemHtml(item.audit, {
                      weight: item.weight,
                      groupTitle: item.groupTitle,
                      badgeOverride: { label: 'Info', cls: 'lh-info' },
                      openByDefault: Boolean(q),
                      activePacks,
                    }),
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }

      ${
        passed.length
          ? `<details class="lh-passed-accordion" ${q ? 'open' : ''}>
              <summary class="lh-passed-summary">Passed Audits (${passed.length})</summary>
              <div class="lh-audit-list">
                ${passed
                  .map((item) =>
                    renderAuditItemHtml(item.audit, {
                      weight: item.weight,
                      groupTitle: item.groupTitle,
                      activePacks,
                    }),
                  )
                  .join('')}
              </div>
            </details>`
          : ''
      }

      ${
        other.length
          ? `<details class="lh-passed-accordion">
              <summary class="lh-passed-summary muted">Not Applicable &amp; Manual Checks (${other.length})</summary>
              <div class="lh-audit-list">
                ${other
                  .map((item) =>
                    renderAuditItemHtml(item.audit, {
                      weight: item.weight,
                      groupTitle: item.groupTitle,
                      badgeOverride: { label: 'N/A', cls: 'lh-neutral' },
                      activePacks,
                    }),
                  )
                  .join('')}
              </div>
            </details>`
          : ''
      }
    </section>
  `;
}

export function renderEntitiesSectionHtml(lhr: LighthouseLhr): string {
  const entities = lhr.entities || [];
  const env = lhr.environment;
  const cfg = lhr.configSettings;
  const warnings = lhr.runWarnings || [];

  return `
    <section class="lh-cat-section">
      <div class="lh-cat-section-head">
        <div>
          <h3>Environment, Entities &amp; Runtime Profile</h3>
          <p class="muted small">Emulation device, throttling constraints, third-party origins and Lighthouse runtime metadata</p>
        </div>
        ${lhr.timing?.total ? `<span class="crux-pill-meta mono">Audit time ${formatMsCompact(lhr.timing.total)}</span>` : ''}
      </div>

      ${
        warnings.length
          ? `<div class="lh-warnings-box">${warnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join('')}</div>`
          : ''
      }

      <div class="lh-env-grid">
        <div class="lh-env-card">
          <div class="lh-env-label">Form Factor &amp; Viewport</div>
          <div class="lh-env-val mono">${esc(cfg?.formFactor || 'mobile')}${
            cfg?.screenEmulation
              ? ` · ${esc(cfg.screenEmulation.width)}×${esc(cfg.screenEmulation.height)} (${esc(cfg.screenEmulation.deviceScaleFactor)}x)`
              : ''
          }</div>
        </div>
        <div class="lh-env-card">
          <div class="lh-env-label">Network &amp; CPU Throttling</div>
          <div class="lh-env-val mono">${
            cfg?.throttling
              ? `RTT ${esc(cfg.throttling.rttMs ?? '–')} ms · ${esc(Math.round(Number(cfg.throttling.throughputKbps ?? 0)))} Kbps · CPU ${esc(cfg.throttling.cpuSlowdownMultiplier ?? 1)}x`
              : esc(cfg?.throttlingMethod || 'simulated')
          }</div>
        </div>
        <div class="lh-env-card">
          <div class="lh-env-label">Lighthouse &amp; Benchmark</div>
          <div class="lh-env-val mono">v${esc(lhr.lighthouseVersion || '–')}${
            env?.benchmarkIndex != null ? ` · Bench ${esc(env.benchmarkIndex)}` : ''
          }</div>
        </div>
      </div>

      ${
        entities.length
          ? `<div class="lh-detail-table-wrap" style="margin-top:12px">
              <table class="lh-detail-table">
                <thead>
                  <tr>
                    <th>Detected Entity / Origin</th>
                    <th>Classification</th>
                    <th>Category</th>
                    <th class="num">Main-Thread Wasted / Blocked</th>
                  </tr>
                </thead>
                <tbody>
                  ${entities
                    .map(
                      (e) => `
                    <tr>
                      <td><b>${esc(e.name)}</b></td>
                      <td>${
                        e.isFirstParty
                          ? '<span class="crux-badge crux-badge-good">1st Party</span>'
                          : '<span class="crux-badge crux-badge-neutral">3rd Party</span>'
                      }</td>
                      <td class="mono">${esc(e.category || '–')}</td>
                      <td class="num mono">${e.wastedMs != null ? formatMsCompact(e.wastedMs) : '–'}</td>
                    </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : ''
      }

      ${
        lhr.userAgent
          ? `<div class="lh-ua-line mono muted small">User Agent: ${esc(lhr.userAgent)}</div>`
          : ''
      }
    </section>
  `;
}

