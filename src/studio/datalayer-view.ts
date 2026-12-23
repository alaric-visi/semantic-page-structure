import { JSONGrid } from '../lib/json-grid';
import {
  findMatches,
  formatPath,
  getAtPath,
  isContainer,
  primitiveText,
  stringifyJson,
  toCsv as jgToCsv,
  type JsonArray,
  type JsonPath,
  type JsonValue,
  type PathFormat,
} from '../lib/json-tools';
import {
  auditDataLayerHtml,
  buildDataLayerMarkdown,
  type DataLayerAuditResult,
} from '../lib/datalayer-service';
import {
  DATALAYER_TEST_PRESETS,
  getTestDataLayerAudit,
} from '../lib/test-datalayer-data';
import type { AnalysisResult } from '../lib/types';
import type { Studio } from './context';
import { download, slug } from './utils';

type DataLayerTab = 'issues' | 'schema' | 'tracking' | 'pushes' | 'json' | 'export';

export function createDataLayerView(studio: Studio) {
  const { $, esc, state } = studio;

  let activeTab: DataLayerTab = 'issues';
  let activeSource: string = 'scan';
  let showPasteBox = false;
  let pasteHtml = '';
  let pushJsonMode: 'raw' | 'grid' = 'raw';
  let jsonViewMode: 'raw' | 'grid' = 'raw';
  let jgPathFormat: PathFormat = 'js';
  let jgSelectedPath: JsonPath | null = null;
  let jgMatches: ReturnType<typeof findMatches>['matches'] = [];
  let jgMatchIdx = -1;
  let jgSearchQuery = '';

  function highlightJsonHtml(jsonText: string): string {
    return esc(jsonText).replace(
      /(&quot;(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
      (match) => {
        let cls = 'json-num';
        if (match.startsWith('&quot;')) {
          cls = match.endsWith(':') ? 'json-key' : 'json-str';
        } else if (match === 'true' || match === 'false') {
          cls = 'json-bool';
        } else if (match === 'null') {
          cls = 'json-null';
        }
        return `<span class="${cls}">${match}</span>`;
      }
    );
  }

  function resetDataLayerForPage(result: AnalysisResult): void {
    activeSource = 'scan';
    jgSelectedPath = null;
    jgMatches = [];
    jgMatchIdx = -1;
    jgSearchQuery = '';
    state.datalayerData = result.datalayer ?? null;
  }

  function currentAudit(): DataLayerAuditResult | null {
    return state.datalayerData;
  }

  function renderTabBody(res: DataLayerAuditResult): string {
    if (activeTab === 'issues') {
      if (!res.issues.length) {
        return `<div class="jina-notice-bar">No issues detected across Schema.org structured data, Consent Mode v2, Google tags or dataLayer payloads.</div>`;
      }
      return `
        <div class="dl-issues-list">
          ${res.issues
            .map(
              (iss) => `
              <article class="dl-issue-card is-${iss.severity}">
                <div class="dl-issue-head">
                  <span class="dl-sev-pill is-${iss.severity}">${iss.severity}</span>
                  <span class="rs-chip">${esc(iss.area)}</span>
                  ${iss.line ? `<span class="rs-chip">line ${iss.line}</span>` : ''}
                  ${iss.path ? `<span class="rs-chip mono">${esc(iss.path)}</span>` : ''}
                </div>
                <div class="dl-issue-title">${esc(iss.title)}</div>
                <p class="dl-issue-detail">${esc(iss.detail)}</p>
                ${iss.fix ? `<div class="dl-issue-fix"><strong>Fix:</strong> ${esc(iss.fix)}</div>` : ''}
              </article>`
            )
            .join('')}
        </div>
      `;
    }

    if (activeTab === 'schema') {
      const entityCards = res.entities.length
        ? res.entities
            .map(
              (ent) => `
              <article class="dl-entity-card">
                <div class="dl-entity-head">
                  <div>
                    <strong>${esc(ent.primaryType)}</strong>
                    <span class="rs-chip">${esc(ent.format.toUpperCase())}</span>
                    <span class="rs-chip">line ${ent.line}</span>
                  </div>
                  <span class="dl-rich-pill is-${ent.richResultStatus}">${esc(ent.richResultStatus)}</span>
                </div>
                <p class="muted small">${esc(ent.richResultNote)}</p>
                ${
                  ent.repairedSyntax?.length
                    ? `<div class="dl-repair-note">Repaired syntax: ${esc(ent.repairedSyntax.join('; '))}</div>`
                    : ''
                }
                <pre class="rs-output-pre dl-json-pre">${esc(JSON.stringify(ent.raw, null, 2))}</pre>
              </article>`
            )
            .join('')
        : `<div class="jina-notice-bar">No JSON-LD, Microdata or RDFa entities were found in this HTML source.</div>`;

      const suggestionBlock = res.suggestedJsonLd
        ? `
          <div class="jina-panel-card">
            <div class="bento-card-head">
              <h4>Suggested Starter JSON-LD</h4>
              <button type="button" class="btn btn-xs" id="dlCopySuggestBtn">Copy JSON-LD</button>
            </div>
            <p class="muted small">Placeholder fields are marked <code>REPLACE_*</code>. Reviews and ratings are never fabricated.</p>
            <pre class="rs-output-pre dl-json-pre">${esc(JSON.stringify(res.suggestedJsonLd, null, 2))}</pre>
          </div>`
        : '';

      return `<div class="dl-entities-wrap">${entityCards}${suggestionBlock}</div>`;
    }

    if (activeTab === 'tracking') {
      const consentSignals = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization'];
      return `
        <div class="dl-tracking-grid">
          <div class="jina-panel-card">
            <h4>Detected Google Tag IDs (${res.tagIds.length})</h4>
            ${
              res.tagIds.length
                ? `<div class="jina-table-scroll">
                    <table class="jina-summary-table">
                      <thead><tr><th>ID</th><th>Platform</th><th>Source</th><th>Line</th><th>Notes</th></tr></thead>
                      <tbody>
                        ${res.tagIds
                          .map(
                            (t) => `<tr>
                              <td class="mono"><strong>${esc(t.id)}</strong></td>
                              <td>${esc(t.label)}</td>
                              <td><span class="rs-chip">${esc(t.source)}</span></td>
                              <td>${t.line}</td>
                              <td class="small muted">${[
                                t.retired ? 'Retired' : '',
                                t.firstPartyHost ? `1st-party host: ${t.firstPartyHost}` : '',
                                t.customDataLayerName ? `dataLayer: ${t.customDataLayerName}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Standard'}</td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
                : '<p class="muted small">No GTM, GA4, Google Ads, Floodlight or UA IDs detected in the HTML source.</p>'
            }
          </div>

          <div class="jina-panel-card">
            <h4>Google Consent Mode v2</h4>
            <div class="dl-consent-meta">
              <span class="dl-rich-pill is-${res.consent.v2Complete ? 'eligible' : res.consent.detected ? 'warnings' : 'invalid'}">${
                res.consent.v2Complete
                  ? 'v2 Complete'
                  : res.consent.detected
                    ? 'Incomplete'
                    : 'Not Detected'
              }</span>
              <span class="rs-chip">${res.consent.orderedBeforeTags ? 'Ordered before tags' : 'Declared AFTER tag loader'}</span>
            </div>
            <div class="dl-consent-signals">
              ${consentSignals
                .map((sig) => {
                  const val = res.consent.defaults[sig];
                  return `<div class="dl-sig-row"><code>${sig}</code><span class="rs-chip">${val ? esc(val) : 'missing'}</span></div>`;
                })
                .join('')}
            </div>
            <div class="dl-vendors-row">
              <strong>Detected CMPs:</strong>
              <span>${res.consent.cmpsDetected.length ? res.consent.cmpsDetected.map((c) => `<span class="rs-chip">${esc(c)}</span>`).join(' ') : '<span class="muted small">None detected</span>'}</span>
            </div>
            <div class="dl-vendors-row">
              <strong>3rd-Party Pixels / Vendors:</strong>
              <span>${res.vendors.length ? res.vendors.map((v) => `<span class="rs-chip">${esc(v)}</span>`).join(' ') : '<span class="muted small">None detected</span>'}</span>
            </div>
          </div>
        </div>
      `;
    }

    if (activeTab === 'pushes') {
      if (!res.pushes.length) {
        return `<div class="jina-notice-bar">No static <code>dataLayer.push(...)</code> or <code>gtag(...)</code> calls were found in inline scripts.</div>`;
      }
      return `
        <div class="toolbar jg-subbar">
          <div class="seg" id="dlPushModeSeg">
            <button type="button" data-dl-pm="raw" class="${pushJsonMode === 'raw' ? 'on' : ''}">Push Timeline</button>
            <button type="button" data-dl-pm="grid" class="${pushJsonMode === 'grid' ? 'on' : ''}">JSON Grid View</button>
          </div>
        </div>
        ${
          pushJsonMode === 'grid'
            ? `<div class="jg-view-wrap"><div class="jg-scroll"><div id="dlPushGridMount" class="json-grid-container"></div></div></div>`
            : `<div class="dl-pushes-list">
                ${res.pushes
                  .map(
                    (p) => `
                    <article class="dl-push-card${p.piiFlags.length ? ' is-pii' : ''}">
                      <div class="dl-entity-head">
                        <div>
                          <span class="rs-source-idx">#${p.index}</span>
                          <strong>${esc(p.eventName || p.callType)}</strong>
                          <span class="rs-chip">${esc(p.variableName)}</span>
                          <span class="rs-chip">${esc(p.timing)}</span>
                          <span class="rs-chip">line ${p.line}</span>
                          ${p.ecommerceType ? `<span class="rs-chip">GA4: ${esc(p.ecommerceType)}</span>` : ''}
                        </div>
                        ${
                          p.piiFlags.length
                            ? `<span class="dl-sev-pill is-error">PII: ${esc(p.piiFlags.join(', '))}</span>`
                            : ''
                        }
                      </div>
                      <pre class="rs-output-pre dl-json-pre">${esc(JSON.stringify(p.payload, null, 2))}</pre>
                    </article>`
                  )
                  .join('')}
              </div>`
        }
      `;
    }

    if (activeTab === 'json') {
      const jsonText = JSON.stringify(res, null, 2);
      return `
        <div class="toolbar jg-subbar" id="dlJsonSubToolbar">
          <div class="seg" id="dlJsonViewModeSeg" role="group" aria-label="JSON Display Mode">
            <button type="button" data-dl-jm="raw" class="${jsonViewMode === 'raw' ? 'on' : ''}">Raw JSON</button>
            <button type="button" data-dl-jm="grid" class="${jsonViewMode === 'grid' ? 'on' : ''}">JSON Grid View</button>
          </div>
          ${
            jsonViewMode === 'grid'
              ? `
            <div class="jg-controls" id="dlJsonGridControls">
              <div class="jg-search-box">
                <input type="search" id="dlJgSearchInput" class="text-input jg-search-input" placeholder="Search keys or values…" aria-label="Search JSON tree" value="${esc(jgSearchQuery)}" />
                <span class="muted mono small jg-search-count" id="dlJgSearchCount"></span>
                <button type="button" class="btn btn-xs" id="dlJgSearchPrev" title="Previous match">&uarr;</button>
                <button type="button" class="btn btn-xs" id="dlJgSearchNext" title="Next match">&darr;</button>
              </div>
              <button type="button" class="btn btn-xs" id="dlJgExpandAll">Expand all</button>
              <button type="button" class="btn btn-xs" id="dlJgCollapseAll">Collapse</button>
              <button type="button" class="btn btn-xs" id="dlJgOpenDepth">2 levels</button>
            </div>`
              : ''
          }
          <span class="spacer"></span>
          <button type="button" class="btn btn-xs" id="dlCopyJsonBtn">Copy JSON</button>
          <button type="button" class="btn btn-xs" id="dlDownloadJsonBtn">Download .json</button>
        </div>
        ${
          jsonViewMode === 'raw'
            ? `<pre class="rs-output-pre dl-json-pre is-json">${highlightJsonHtml(jsonText)}</pre>`
            : `
          <div class="jg-view-wrap" id="dlJsonGridWrap">
            <div class="jg-scroll">
              <div id="dlJsonGridMount" class="json-grid-container"></div>
            </div>
            <div class="jg-path-bar" id="dlJgPathBar">
              <select id="dlJgPathFormatSel" class="select-input select-compact" aria-label="Path syntax">
                <option value="js"${jgPathFormat === 'js' ? ' selected' : ''}>JS Path</option>
                <option value="jsonpath"${jgPathFormat === 'jsonpath' ? ' selected' : ''}>JSONPath</option>
                <option value="jq"${jgPathFormat === 'jq' ? ' selected' : ''}>jq</option>
              </select>
              <code id="dlJgSelectedPath" class="jg-selected-path muted">Click any key, index or value in the grid to inspect its path…</code>
              <span class="spacer"></span>
              <button type="button" class="btn btn-xs" id="dlJgCopyPath" disabled>Copy path</button>
              <button type="button" class="btn btn-xs" id="dlJgCopyVal" disabled>Copy value</button>
              <button type="button" class="btn btn-xs" id="dlJgExportSelectedCsv" hidden>Export CSV</button>
            </div>
          </div>`
        }
      `;
    }

    // Export tab
    const md = buildDataLayerMarkdown(res);
    return `
      <div class="jina-panel-card">
        <div class="md-topbar">
          <button type="button" class="btn btn-xs" id="dlCopyMdBtn">Copy Markdown</button>
          <button type="button" class="btn btn-xs btn-primary-action" id="dlExportMdBtn">Download .md</button>
          <button type="button" class="btn btn-xs" id="dlExportJsonBtn">Download .json</button>
          <button type="button" class="btn btn-xs" id="dlExportCsvBtn">Download Issues .csv</button>
        </div>
        <pre class="rs-output-pre">${esc(md)}</pre>
      </div>
    `;
  }

  function renderDataLayer(): void {
    const mount = $('#datalayer-content');
    if (!mount) return;

    const res = currentAudit();
    const errCount = res?.issues.filter((i) => i.severity === 'error').length ?? 0;
    const warnCount = res?.issues.filter((i) => i.severity === 'warning').length ?? 0;

    mount.innerHTML = `
      <div class="dl-wrap">
        <div class="dl-toolbar bento-card">
          <div class="dl-toolbar-row">
            <div>
              <h2 class="dl-title">DataLayer &amp; Structured Data Audit</h2>
            </div>
            <span class="spacer"></span>
            <label class="rs-inline-field">
              <span>Test Preset</span>
              <select id="dlPresetSel" class="select-input select-compact">
                <option value="scan"${activeSource === 'scan' ? ' selected' : ''}>Current Page Scan</option>
                ${DATALAYER_TEST_PRESETS.map(
                  (p) => `<option value="${esc(p.id)}"${activeSource === p.id ? ' selected' : ''}>Sample: ${esc(p.label)}</option>`
                ).join('')}
              </select>
            </label>
            <button type="button" class="btn btn-xs" id="dlTogglePasteBtn">${showPasteBox ? 'Hide Paste HTML' : 'Audit Pasted HTML'}</button>
          </div>
          ${
            showPasteBox
              ? `
            <div class="dl-paste-box">
              <textarea id="dlPasteArea" class="text-input font-mono" rows="5" placeholder="Paste raw HTML containing JSON-LD, GTM, gtag() or dataLayer.push() scripts…">${esc(pasteHtml)}</textarea>
              <div class="dl-paste-actions">
                <button type="button" class="btn btn-xs btn-primary-action" id="dlRunPasteBtn">Audit Pasted HTML</button>
              </div>
            </div>`
              : ''
          }
        </div>

        ${
          res
            ? `
          <section class="rs-stats-strip">
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Audit Health Score</div>
              <div class="rs-stat-val">${res.score} / 100</div>
              <div class="rs-stat-sub">${errCount} error(s) · ${warnCount} warning(s)</div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Schema.org Entities</div>
              <div class="rs-stat-val">${res.entities.length}</div>
              <div class="rs-stat-sub">${res.entities.filter((e) => e.richResultStatus === 'eligible').length} eligible</div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Google Tag IDs</div>
              <div class="rs-stat-val">${res.tagIds.length}</div>
              <div class="rs-stat-sub">${res.tagIds.map((t) => t.kind).join(', ') || 'None'}</div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">dataLayer / gtag Pushes</div>
              <div class="rs-stat-val">${res.pushes.length}</div>
              <div class="rs-stat-sub">${res.isMock ? 'Offline Test Fixture' : 'Live Page Source'}</div>
            </div>
          </section>

          <section class="bento-card rs-results-card">
            <div class="toolbar rs-results-toolbar">
              <div class="seg" id="dlTabSeg" role="group" aria-label="DataLayer audit sections">
                <button type="button" data-dl-tab="issues" class="${activeTab === 'issues' ? 'on' : ''}">Issues (${res.issues.length})</button>
                <button type="button" data-dl-tab="schema" class="${activeTab === 'schema' ? 'on' : ''}">Structured Data (${res.entities.length})</button>
                <button type="button" data-dl-tab="tracking" class="${activeTab === 'tracking' ? 'on' : ''}">Tracking &amp; Consent (${res.tagIds.length})</button>
                <button type="button" data-dl-tab="pushes" class="${activeTab === 'pushes' ? 'on' : ''}">dataLayer Pushes (${res.pushes.length})</button>
                <button type="button" data-dl-tab="json" class="${activeTab === 'json' ? 'on' : ''}">JSON</button>
                <button type="button" data-dl-tab="export" class="${activeTab === 'export' ? 'on' : ''}">Report &amp; Export</button>
              </div>
            </div>
            ${renderTabBody(res)}
          </section>
        `
            : `<div class="bento-card"><p class="muted">Run a scan in <strong>New Analysis</strong> or pick a <strong>Test Preset</strong> above to inspect Schema.org, GTM, GA4, Consent Mode v2 and dataLayer pushes.</p></div>`
        }
      </div>
    `;

    // Wire events
    $<HTMLSelectElement>('#dlPresetSel')?.addEventListener('change', (e) => {
      const v = (e.target as HTMLSelectElement).value;
      activeSource = v;
      if (v === 'scan') {
        state.datalayerData = state.data?.datalayer ?? null;
      } else {
        state.datalayerData = getTestDataLayerAudit(v);
      }
      renderDataLayer();
    });

    $('#dlTogglePasteBtn')?.addEventListener('click', () => {
      showPasteBox = !showPasteBox;
      renderDataLayer();
    });

    $<HTMLTextAreaElement>('#dlPasteArea')?.addEventListener('input', (e) => {
      pasteHtml = (e.target as HTMLTextAreaElement).value;
    });

    $('#dlRunPasteBtn')?.addEventListener('click', () => {
      if (!pasteHtml.trim()) return;
      activeSource = 'paste';
      state.datalayerData = auditDataLayerHtml(pasteHtml, 'pasted-html');
      showPasteBox = false;
      renderDataLayer();
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-dl-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = (btn.dataset.dlTab as DataLayerTab) || 'issues';
        renderDataLayer();
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-dl-pm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pushJsonMode = btn.dataset.dlPm === 'grid' ? 'grid' : 'raw';
        renderDataLayer();
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-dl-jm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        jsonViewMode = btn.dataset.dlJm === 'grid' ? 'grid' : 'raw';
        renderDataLayer();
      });
    });

    const gridMount = $('#dlPushGridMount');
    if (res && activeTab === 'pushes' && pushJsonMode === 'grid' && gridMount) {
      const grid = new JSONGrid(gridMount);
      grid.setData(JSON.parse(JSON.stringify(res.pushes)) as JsonValue, { preserveState: false });
    }

    if (res && activeTab === 'json') {
      const payload = JSON.parse(JSON.stringify(res)) as JsonValue;

      $('#dlCopyJsonBtn')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(JSON.stringify(res, null, 2));
        const b = $('#dlCopyJsonBtn');
        if (b) {
          b.textContent = 'Copied ✓';
          setTimeout(() => {
            const cur = $('#dlCopyJsonBtn');
            if (cur) cur.textContent = 'Copy JSON';
          }, 1200);
        }
      });

      $('#dlDownloadJsonBtn')?.addEventListener('click', () => {
        download(JSON.stringify(res, null, 2), `${slug(res.url || 'datalayer')}-audit.json`, 'application/json;charset=utf-8');
      });

      const fullGridMount = $('#dlJsonGridMount');
      if (jsonViewMode === 'grid' && fullGridMount) {
        const searchInput = $<HTMLInputElement>('#dlJgSearchInput');
        const searchCount = $('#dlJgSearchCount');
        const pathSel = $<HTMLSelectElement>('#dlJgPathFormatSel');
        const selectedPathEl = $('#dlJgSelectedPath');
        const copyPathBtn = $<HTMLButtonElement>('#dlJgCopyPath');
        const copyValBtn = $<HTMLButtonElement>('#dlJgCopyVal');
        const exportCsvBtn = $<HTMLButtonElement>('#dlJgExportSelectedCsv');

        const updatePathBar = () => {
          if (!selectedPathEl || !copyPathBtn || !copyValBtn || !exportCsvBtn) return;
          if (!jgSelectedPath) {
            selectedPathEl.textContent =
              'Click any key, index or value in the grid to inspect its path…';
            selectedPathEl.classList.add('muted');
            copyPathBtn.disabled = true;
            copyValBtn.disabled = true;
            exportCsvBtn.hidden = true;
            return;
          }
          selectedPathEl.textContent = formatPath(jgSelectedPath, jgPathFormat);
          selectedPathEl.classList.remove('muted');
          copyPathBtn.disabled = false;
          copyValBtn.disabled = false;
          const val = getAtPath(payload, jgSelectedPath);
          exportCsvBtn.hidden = !(Array.isArray(val) && val.length > 0);
        };

        const exportPathCsv = (path: JsonPath) => {
          const target = getAtPath(payload, path);
          if (!Array.isArray(target) || target.length === 0) return;
          const suffix = path.length ? `-${String(path[path.length - 1])}` : '';
          download(
            jgToCsv(target as JsonArray),
            `${slug(res.url || 'datalayer')}${suffix}.csv`,
            'text/csv'
          );
        };

        const fullGrid = new JSONGrid(fullGridMount, {
          onSelect: (path) => {
            jgSelectedPath = path;
            updatePathBar();
          },
          onExportCsv: (path) => {
            exportPathCsv(path);
          },
        });
        fullGrid.setData(payload, { preserveState: false });
        updatePathBar();

        const applySearch = (stepDelta = 0) => {
          jgSearchQuery = (searchInput?.value || '').trim();
          if (!jgSearchQuery) {
            jgMatches = [];
            jgMatchIdx = -1;
            fullGrid.setMatches([]);
            fullGrid.setActiveMatch(null);
            if (searchCount) searchCount.textContent = '';
            return;
          }
          if (stepDelta === 0) {
            const { matches, truncated } = findMatches(payload, jgSearchQuery, 500);
            jgMatches = matches;
            jgMatchIdx = matches.length > 0 ? 0 : -1;
            fullGrid.setMatches(matches);
            if (searchCount) {
              searchCount.textContent = matches.length
                ? `1/${matches.length}${truncated ? '+' : ''}`
                : '0/0';
            }
          } else if (jgMatches.length > 0) {
            jgMatchIdx = (jgMatchIdx + stepDelta + jgMatches.length) % jgMatches.length;
            if (searchCount) {
              searchCount.textContent = `${jgMatchIdx + 1}/${jgMatches.length}`;
            }
          }
          const active = jgMatchIdx >= 0 ? jgMatches[jgMatchIdx] : null;
          fullGrid.setActiveMatch(active);
          if (active) {
            const elNode = fullGrid.reveal(active.path, active.kind);
            elNode?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        };

        if (jgSearchQuery) applySearch(0);

        searchInput?.addEventListener('input', () => applySearch(0));
        searchInput?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            applySearch(e.shiftKey ? -1 : 1);
          } else if (e.key === 'Escape') {
            if (searchInput) searchInput.value = '';
            applySearch(0);
          }
        });
        $('#dlJgSearchPrev')?.addEventListener('click', () => applySearch(-1));
        $('#dlJgSearchNext')?.addEventListener('click', () => applySearch(1));
        $('#dlJgExpandAll')?.addEventListener('click', () => fullGrid.expandAll());
        $('#dlJgCollapseAll')?.addEventListener('click', () => fullGrid.collapseAll());
        $('#dlJgOpenDepth')?.addEventListener('click', () => fullGrid.expandToDepth(2));

        pathSel?.addEventListener('change', () => {
          jgPathFormat = (pathSel.value as PathFormat) || 'js';
          updatePathBar();
        });

        copyPathBtn?.addEventListener('click', async () => {
          if (!jgSelectedPath) return;
          await navigator.clipboard.writeText(formatPath(jgSelectedPath, jgPathFormat));
          const prev = copyPathBtn.textContent;
          copyPathBtn.textContent = 'Copied ✓';
          setTimeout(() => {
            copyPathBtn.textContent = prev || 'Copy path';
          }, 1200);
        });

        copyValBtn?.addEventListener('click', async () => {
          if (!jgSelectedPath) return;
          const val = getAtPath(payload, jgSelectedPath);
          if (val === undefined) return;
          const text = isContainer(val) ? stringifyJson(val, 2) : primitiveText(val);
          await navigator.clipboard.writeText(text);
          const prev = copyValBtn.textContent;
          copyValBtn.textContent = 'Copied ✓';
          setTimeout(() => {
            copyValBtn.textContent = prev || 'Copy value';
          }, 1200);
        });

        exportCsvBtn?.addEventListener('click', () => {
          if (jgSelectedPath) exportPathCsv(jgSelectedPath);
        });
      }
    }

    $('#dlCopySuggestBtn')?.addEventListener('click', async () => {
      if (!res?.suggestedJsonLd) return;
      await navigator.clipboard.writeText(JSON.stringify(res.suggestedJsonLd, null, 2));
      const b = $('#dlCopySuggestBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#dlCopySuggestBtn');
          if (cur) cur.textContent = 'Copy JSON-LD';
        }, 1200);
      }
    });

    $('#dlCopyMdBtn')?.addEventListener('click', async () => {
      if (!res) return;
      await navigator.clipboard.writeText(buildDataLayerMarkdown(res));
      const b = $('#dlCopyMdBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#dlCopyMdBtn');
          if (cur) cur.textContent = 'Copy Markdown';
        }, 1200);
      }
    });

    $('#dlExportMdBtn')?.addEventListener('click', () => {
      if (!res) return;
      download(buildDataLayerMarkdown(res), `${slug(res.url || 'datalayer')}-audit.md`, 'text/markdown;charset=utf-8');
    });

    $('#dlExportJsonBtn')?.addEventListener('click', () => {
      if (!res) return;
      download(JSON.stringify(res, null, 2), `${slug(res.url || 'datalayer')}-audit.json`, 'application/json;charset=utf-8');
    });

    $('#dlExportCsvBtn')?.addEventListener('click', () => {
      if (!res) return;
      const escCsv = (v: unknown) => {
        const s = v == null ? '' : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const head = ['severity', 'area', 'line', 'path', 'title', 'detail', 'fix'];
      const rows = res.issues.map((i) => [i.severity, i.area, i.line ?? '', i.path ?? '', i.title, i.detail, i.fix ?? '']);
      const csv = '\uFEFF' + [head, ...rows].map((r) => r.map(escCsv).join(',')).join('\r\n');
      download(csv, `${slug(res.url || 'datalayer')}-issues.csv`, 'text/csv;charset=utf-8');
    });
  }

  return { renderDataLayer, resetDataLayerForPage };
}
