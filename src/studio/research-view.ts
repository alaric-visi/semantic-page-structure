import { getJinaConfig } from '../lib/api-keys';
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
  type SearchMatch,
} from '../lib/json-tools';
import {
  buildLlmSearchOutput,
  cleanContent,
  estimateTokens,
  LLM_BUDGET_PRESETS,
  LLM_SOURCE_CAP_PRESETS,
  parseSites,
  runJinaLlmSearch,
  type LlmPromptPreset,
  type LlmSearchFormat,
  type LlmSearchResult,
} from '../lib/jina-search-service';
import {
  getTestLlmSearchResult,
  LLM_SEARCH_FIXTURES,
} from '../lib/test-llm-search-data';
import { isHttpUrl } from '../lib/url';
import type { Studio } from './context';
import { download, slug } from './utils';

const HISTORY_KEY = 'ps_llm_search_history_v1';
const HISTORY_LIMIT = 15;

interface SearchHistoryEntry {
  id: string;
  query: string;
  mode: 'search' | 'read';
  sites: string[];
  savedAt: string;
  sourceCount: number;
  isMock?: boolean;
  result: LlmSearchResult;
}

function loadHistory(): SearchHistoryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(items: SearchHistoryEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function createResearchView(studio: Studio) {
  const { $, esc, fmt, state } = studio;
  let rsJsonGrid: JSONGrid | null = null;
  let rsJgPayload: JsonValue | null = null;
  let rsJgSelectedPath: JsonPath | null = null;
  let rsJgPathFormat: PathFormat = 'js';
  let rsJgMatches: SearchMatch[] = [];
  let rsJgMatchIdx = -1;
  let rsJgSearch = '';

  function updateRsJgPathBar(): void {
    const pathEl = $('#rsJgSelectedPath');
    const copyPathBtn = $<HTMLButtonElement>('#rsJgCopyPath');
    const copyValBtn = $<HTMLButtonElement>('#rsJgCopyVal');
    const exportCsvBtn = $<HTMLButtonElement>('#rsJgExportSelectedCsv');
    if (!pathEl) return;

    if (!rsJgSelectedPath || !rsJgPayload) {
      pathEl.textContent = 'Click any key, index or value in the grid to inspect its path…';
      pathEl.classList.add('muted');
      if (copyPathBtn) copyPathBtn.disabled = true;
      if (copyValBtn) copyValBtn.disabled = true;
      if (exportCsvBtn) exportCsvBtn.hidden = true;
      return;
    }

    pathEl.textContent = formatPath(rsJgSelectedPath, rsJgPathFormat);
    pathEl.classList.remove('muted');
    if (copyPathBtn) copyPathBtn.disabled = false;
    if (copyValBtn) copyValBtn.disabled = false;
    if (exportCsvBtn) {
      const target = getAtPath(rsJgPayload, rsJgSelectedPath);
      exportCsvBtn.hidden = !(Array.isArray(target) && target.length > 0);
    }
  }

  function exportRsJsonPathCsv(path: JsonPath): void {
    if (!rsJgPayload) return;
    const target = getAtPath(rsJgPayload, path);
    if (!Array.isArray(target) || target.length === 0) return;
    const suffix = path.length ? `-${String(path[path.length - 1])}` : '';
    download(
      jgToCsv(target as JsonArray),
      `${slug(state.llmSearchResult?.query || 'llm-search')}${suffix}.csv`,
      'text/csv'
    );
  }

  function applyRsJsonGridSearch(stepDelta = 0): void {
    if (!rsJsonGrid) return;
    const countEl = $('#rsJgSearchCount');
    const q = rsJgSearch.trim();
    if (!rsJgPayload || !q) {
      rsJgMatches = [];
      rsJgMatchIdx = -1;
      rsJsonGrid.setMatches([]);
      rsJsonGrid.setActiveMatch(null);
      if (countEl) countEl.textContent = '';
      return;
    }
    if (stepDelta === 0) {
      const { matches, truncated } = findMatches(rsJgPayload, q, 500);
      rsJgMatches = matches;
      rsJgMatchIdx = matches.length > 0 ? 0 : -1;
      rsJsonGrid.setMatches(matches);
      if (countEl) {
        countEl.textContent = matches.length
          ? `1/${matches.length}${truncated ? '+' : ''}`
          : '0/0';
      }
    } else if (rsJgMatches.length > 0) {
      rsJgMatchIdx = (rsJgMatchIdx + stepDelta + rsJgMatches.length) % rsJgMatches.length;
      if (countEl) {
        countEl.textContent = `${rsJgMatchIdx + 1}/${rsJgMatches.length}`;
      }
    }
    const active = rsJgMatchIdx >= 0 ? rsJgMatches[rsJgMatchIdx] : null;
    rsJsonGrid.setActiveMatch(active);
    if (active) {
      const elNode = rsJsonGrid.reveal(active.path, active.kind);
      elNode?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function pushHistory(result: LlmSearchResult): void {
    const current = loadHistory();
    const entry: SearchHistoryEntry = {
      id: `${Date.now()}`,
      query: result.query,
      mode: result.mode,
      sites: result.sites,
      savedAt: result.fetchedAt,
      sourceCount: result.sources.length,
      isMock: result.isMock,
      result,
    };
    const deduped = current.filter(
      (h) => !(h.query.toLowerCase() === entry.query.toLowerCase() && h.isMock === entry.isMock)
    );
    saveHistory([entry, ...deduped]);
  }

  function highlightMatches(text: string, needle: string): string {
    const safe = esc(text);
    const q = needle.trim();
    if (!q) return safe;
    const escapedNeedle = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(
        new RegExp(`(${escapedNeedle})`, 'gi'),
        '<mark class="rs-find-mark">$1</mark>'
      );
    } catch {
      return safe;
    }
  }

  function renderBudgetOptions(selected: number): string {
    return LLM_BUDGET_PRESETS.map((v) => {
      const lbl = v >= 1000000 ? '1M' : `${v / 1000}k`;
      return `<option value="${v}"${selected === v ? ' selected' : ''}>${lbl} tokens</option>`;
    }).join('');
  }

  function renderCapOptions(selected: number): string {
    return LLM_SOURCE_CAP_PRESETS.map((v) => {
      const lbl = v === 0 ? 'Unlimited' : v >= 1000 ? `${v / 1000}k` : String(v);
      return `<option value="${v}"${selected === v ? ' selected' : ''}>${lbl}</option>`;
    }).join('');
  }

  async function executeLiveSearch(): Promise<void> {
    const q = state.llmSearchQuery.trim();
    if (!q) {
      state.llmSearchError = 'Enter a search query or paste a public URL to read.';
      renderResearch();
      return;
    }
    const cfg = getJinaConfig();
    if (!cfg?.key) {
      state.llmSearchError =
        'Connect your Jina AI API key in Integrations to run live s.jina.ai searches, or pick a Test Data preset below.';
      renderResearch();
      return;
    }

    state.llmSearchLoading = true;
    state.llmSearchError = null;
    renderResearch();

    try {
      const sites = parseSites(state.llmSearchSites);
      const res = await runJinaLlmSearch({
        query: q,
        config: cfg,
        sites,
        noCache: state.llmSearchNoCache,
        noContent: state.llmSearchNoContent,
      });
      state.llmSearchResult = res;
      state.llmSearchError = null;
      state.llmSearchExpandedId = res.sources[0]?.id ?? null;
      pushHistory(res);
    } catch (err) {
      state.llmSearchError = err instanceof Error ? err.message : String(err);
    } finally {
      state.llmSearchLoading = false;
      renderResearch();
    }
  }

  function loadFixture(fixtureId: string): void {
    const res = getTestLlmSearchResult(fixtureId);
    state.llmSearchResult = res;
    state.llmSearchQuery = res.query;
    state.llmSearchError = null;
    state.llmSearchLoading = false;
    state.llmSearchExpandedId = res.sources[0]?.id ?? null;
    pushHistory(res);
    renderResearch();
  }

  function renderSourcesList(result: LlmSearchResult): string {
    const needle = state.llmSearchFind.trim().toLowerCase();
    const filtered = result.sources.filter((s) => {
      if (!needle) return true;
      return (
        s.title.toLowerCase().includes(needle) ||
        s.url.toLowerCase().includes(needle) ||
        s.content.toLowerCase().includes(needle)
      );
    });

    if (!filtered.length) {
      return `<div class="rs-empty-inline">No sources match &ldquo;${esc(state.llmSearchFind)}&rdquo;.</div>`;
    }

    return filtered
      .map((s, idx) => {
        const rawTok = estimateTokens(s.content);
        const body = state.llmSearchCleanup ? cleanContent(s.content) : s.content;
        const cleanTok = estimateTokens(body);
        const isOpen = state.llmSearchExpandedId === s.id;
        const savedPct =
          state.llmSearchCleanup && rawTok > 0
            ? Math.max(0, Math.round(((rawTok - cleanTok) / rawTok) * 100))
            : 0;

        return `
          <article class="rs-source-card${s.included ? '' : ' is-excluded'}" data-rs-card="${esc(s.id)}">
            <header class="rs-source-head">
              <label class="rs-source-check">
                <input type="checkbox" data-rs-toggle="${esc(s.id)}"${s.included ? ' checked' : ''} />
                <span class="rs-source-idx">[${idx + 1}]</span>
              </label>
              <div class="rs-source-meta">
                <div class="rs-source-title">${highlightMatches(s.title, state.llmSearchFind)}</div>
                <div class="rs-source-sub">
                  ${
                    s.url && isHttpUrl(s.url)
                      ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="link-external">${esc(s.domain || s.url)}</a>`
                      : `<span>${esc(s.domain || 'Local')}</span>`
                  }
                  <span class="rs-chip">${fmt(cleanTok)} tokens${savedPct > 0 ? ` (−${savedPct}%)` : ''}</span>
                </div>
              </div>
              <div class="rs-source-actions">
                ${
                  s.url && isHttpUrl(s.url)
                    ? `<button type="button" class="btn btn-xs" data-rs-analyse="${esc(s.url)}" title="Send this URL to New Analysis">Analyse URL</button>`
                    : ''
                }
                <button type="button" class="btn btn-xs" data-rs-expand="${esc(s.id)}">${
                  isOpen ? 'Collapse' : 'Inspect'
                }</button>
              </div>
            </header>
            ${
              s.description && !isOpen
                ? `<p class="rs-source-desc">${highlightMatches(s.description, state.llmSearchFind)}</p>`
                : ''
            }
            ${
              isOpen
                ? `<pre class="rs-source-pre">${highlightMatches(body, state.llmSearchFind)}</pre>`
                : ''
            }
          </article>
        `;
      })
      .join('');
  }

  function renderResearch(): void {
    const mount = $('#research-content');
    if (!mount) return;

    const jina = getJinaConfig();
    const res = state.llmSearchResult;
    const output = res
      ? buildLlmSearchOutput({
          result: res,
          format: state.llmSearchFormat,
          cleanup: state.llmSearchCleanup,
          demoteLevels: state.llmSearchDemote ? 2 : 0,
          perSourceCap: state.llmSearchPerSourceCap,
          totalBudget: state.llmSearchBudget,
          promptPreset: state.llmSearchPromptPreset,
        })
      : null;
    const history = loadHistory();

    const pct =
      output && state.llmSearchBudget > 0
        ? Math.min(100, Math.round((output.outputTokens / state.llmSearchBudget) * 100))
        : 0;
    const savingsPct =
      output && output.rawTokens > 0
        ? Math.max(0, Math.round(((output.rawTokens - output.cleanedTokens) / output.rawTokens) * 100))
        : 0;

    mount.innerHTML = `
      <div class="rs-wrap">
        <div class="rs-hero">
          <div>
            <div class="analyze-kicker">Standalone Research Tool &middot; Jina AI (<code>s.jina.ai</code> / <code>r.jina.ai</code>)</div>
            <h1 class="rs-title">LLM Search</h1>
            <p class="rs-lead">Search the live web or read any URL into clean, boilerplate-stripped, token-budgeted Markdown, XML or JSON ready for AI prompts.</p>
          </div>
          <div class="rs-key-pill-wrap">
            <button type="button" class="btn btn-sm" id="rsOpenKeysBtn">
              <span class="status-dot ${jina?.key ? 'dot-active' : 'dot-inactive'}"></span>
              <span>${jina?.key ? 'Jina AI Key Connected' : 'Configure Jina AI Key'}</span>
            </button>
          </div>
        </div>

        <section class="bento-card rs-search-card">
          <form id="rsSearchForm" class="rs-search-form">
            <div class="rs-input-row">
              <input
                type="text"
                id="rsQueryInput"
                class="text-input rs-query-input"
                placeholder="Ask a research query or paste a full https:// URL to read…"
                value="${esc(state.llmSearchQuery)}"
                autocomplete="off"
                spellcheck="false"
              />
              <button type="submit" class="btn-primary-action rs-go-btn" id="rsRunBtn"${
                state.llmSearchLoading ? ' disabled' : ''
              }>${state.llmSearchLoading ? 'Searching…' : 'Search Web'}</button>
            </div>
            <div class="rs-opts-row">
              <input
                type="text"
                id="rsSitesInput"
                class="text-input rs-sites-input"
                placeholder="Filter sites (e.g. web.dev, github.com)"
                value="${esc(state.llmSearchSites)}"
                autocomplete="off"
                spellcheck="false"
              />
              <label class="checkbox-label rs-opt-check">
                <input type="checkbox" id="rsNoContentCheck"${state.llmSearchNoContent ? ' checked' : ''} />
                <span>Quick mode (<code>no-content</code>)</span>
              </label>
              <label class="checkbox-label rs-opt-check">
                <input type="checkbox" id="rsNoCacheCheck"${state.llmSearchNoCache ? ' checked' : ''} />
                <span>Bypass cache</span>
              </label>
            </div>
          </form>

          <div class="rs-samples-row">
            <span class="samples-label">Load test data (offline):</span>
            ${LLM_SEARCH_FIXTURES.map(
              (f) =>
                `<button type="button" class="sample-pill sample-pill-offline" data-rs-fixture="${esc(f.id)}">${esc(f.label)}</button>`
            ).join('')}
          </div>

          ${
            state.llmSearchError
              ? `<div class="banner rs-err-banner" style="display:block">${esc(state.llmSearchError)}</div>`
              : ''
          }
        </section>

        ${
          res && output
            ? `
          <section class="rs-stats-strip">
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Included Sources</div>
              <div class="rs-stat-val">${output.includedCount} / ${res.sources.length}</div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Output Tokens</div>
              <div class="rs-stat-val${output.overBudget ? ' is-warn' : ''}">${fmt(output.outputTokens)}</div>
              <div class="rs-budget-track"><div class="rs-budget-fill${output.overBudget ? ' is-warn' : ''}" style="width:${pct}%"></div></div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Cleanup Savings</div>
              <div class="rs-stat-val">${state.llmSearchCleanup ? `−${savingsPct}%` : 'Off'}</div>
            </div>
            <div class="bento-card rs-stat-card">
              <div class="rs-stat-label">Source Attribution</div>
              <div class="rs-stat-sub">${res.isMock ? 'Offline Test Fixture' : esc(res.citation)}</div>
            </div>
          </section>

          <section class="bento-card rs-results-card">
            <div class="toolbar rs-results-toolbar">
              <div class="seg" id="rsTabSeg" role="group" aria-label="Research view mode">
                <button type="button" data-rs-tab="sources" class="${state.llmSearchTab === 'sources' ? 'on' : ''}">Sources (${res.sources.length})</button>
                <button type="button" data-rs-tab="output" class="${state.llmSearchTab === 'output' ? 'on' : ''}">Output Builder</button>
              </div>
              <input
                type="search"
                id="rsFindInput"
                class="text-input rs-find-input"
                placeholder="Find in results…"
                value="${esc(state.llmSearchFind)}"
              />
              <label class="checkbox-label rs-opt-check">
                <input type="checkbox" id="rsCleanupCheck"${state.llmSearchCleanup ? ' checked' : ''} />
                <span>Clean boilerplate</span>
              </label>
              <span class="spacer"></span>
              <button type="button" class="btn btn-xs" id="rsCopyOutBtn">Copy ${state.llmSearchFormat.toUpperCase()}</button>
              <button type="button" class="btn btn-xs btn-primary-action" id="rsDownloadOutBtn">Download .${output.ext}</button>
            </div>

            ${
              state.llmSearchTab === 'sources'
                ? `<div class="rs-sources-list">${renderSourcesList(res)}</div>`
                : `
                <div class="rs-builder-controls">
                  <div class="seg" id="rsFormatSeg" role="group" aria-label="Output Format">
                    <button type="button" data-rs-fmt="markdown" class="${state.llmSearchFormat === 'markdown' ? 'on' : ''}">Markdown</button>
                    <button type="button" data-rs-fmt="xml" class="${state.llmSearchFormat === 'xml' ? 'on' : ''}">XML Tags</button>
                    <button type="button" data-rs-fmt="json" class="${state.llmSearchFormat === 'json' ? 'on' : ''}">JSON</button>
                  </div>
                  <label class="rs-inline-field">
                    <span>Budget</span>
                    <select id="rsBudgetSel" class="select-input select-compact">${renderBudgetOptions(state.llmSearchBudget)}</select>
                  </label>
                  <label class="rs-inline-field">
                    <span>Per-source cap</span>
                    <select id="rsCapSel" class="select-input select-compact">${renderCapOptions(state.llmSearchPerSourceCap)}</select>
                  </label>
                  <label class="rs-inline-field">
                    <span>Prompt preset</span>
                    <select id="rsPresetSel" class="select-input select-compact">
                      <option value="none"${state.llmSearchPromptPreset === 'none' ? ' selected' : ''}>None</option>
                      <option value="citations"${state.llmSearchPromptPreset === 'citations' ? ' selected' : ''}>Answer with citations</option>
                      <option value="quote_first"${state.llmSearchPromptPreset === 'quote_first' ? ' selected' : ''}>Quote first, then answer</option>
                      <option value="summarise"${state.llmSearchPromptPreset === 'summarise' ? ' selected' : ''}>Summarise sources</option>
                    </select>
                  </label>
                  <label class="checkbox-label rs-opt-check">
                    <input type="checkbox" id="rsDemoteCheck"${state.llmSearchDemote ? ' checked' : ''} />
                    <span>Demote headings</span>
                  </label>
                </div>
                ${
                  state.llmSearchFormat === 'json'
                    ? `
                  <div class="toolbar jg-subbar" id="rsJsonSubToolbar">
                    <div class="seg" id="rsJsonViewModeSeg" role="group" aria-label="JSON Display Mode">
                      <button type="button" data-rs-jv="raw" class="${state.llmSearchJsonViewMode === 'raw' ? 'on' : ''}">Raw JSON</button>
                      <button type="button" data-rs-jv="grid" class="${state.llmSearchJsonViewMode === 'grid' ? 'on' : ''}">JSON Grid View</button>
                    </div>
                    ${
                      state.llmSearchJsonViewMode === 'grid'
                        ? `
                      <div class="jg-controls" id="rsJsonGridControls">
                        <div class="jg-search-box">
                          <input type="search" id="rsJgSearchInput" class="text-input jg-search-input" placeholder="Search keys or values…" value="${esc(rsJgSearch)}" aria-label="Search JSON tree" />
                          <span class="muted mono small jg-search-count" id="rsJgSearchCount"></span>
                          <button type="button" class="btn btn-xs" id="rsJgSearchPrev" title="Previous match">&uarr;</button>
                          <button type="button" class="btn btn-xs" id="rsJgSearchNext" title="Next match">&darr;</button>
                        </div>
                        <button type="button" class="btn btn-xs" id="rsJgExpandAll">Expand all</button>
                        <button type="button" class="btn btn-xs" id="rsJgCollapseAll">Collapse</button>
                        <button type="button" class="btn btn-xs" id="rsJgOpenDepth">2 levels</button>
                      </div>
                    `
                        : ''
                    }
                  </div>
                `
                    : ''
                }
                ${
                  output.overBudget
                    ? `<div class="banner rs-err-banner" style="display:block">Output (${fmt(output.outputTokens)} tokens) exceeds your ${fmt(state.llmSearchBudget)} token budget. Lower the per-source cap or exclude sources.</div>`
                    : output.truncatedCount > 0
                      ? `<p class="muted small">${output.truncatedCount} source(s) truncated cleanly at paragraph/line boundaries (code fences preserved).</p>`
                      : ''
                }
                ${
                  state.llmSearchFormat === 'json' && state.llmSearchJsonViewMode === 'grid'
                    ? `
                  <div class="jg-view-wrap" id="rsJsonGridWrap">
                    <div class="jg-scroll">
                      <div id="rsJsonGridMount" class="json-grid-container"></div>
                    </div>
                    <div class="jg-path-bar" id="rsJgPathBar">
                      <select id="rsJgPathFormatSel" class="select-input select-compact" aria-label="Path syntax">
                        <option value="js"${rsJgPathFormat === 'js' ? ' selected' : ''}>JS Path</option>
                        <option value="jsonpath"${rsJgPathFormat === 'jsonpath' ? ' selected' : ''}>JSONPath</option>
                        <option value="jq"${rsJgPathFormat === 'jq' ? ' selected' : ''}>jq</option>
                      </select>
                      <code id="rsJgSelectedPath" class="jg-selected-path muted">Click any key, index or value in the grid to inspect its path…</code>
                      <span class="spacer"></span>
                      <button type="button" class="btn btn-xs" id="rsJgCopyPath" disabled>Copy path</button>
                      <button type="button" class="btn btn-xs" id="rsJgCopyVal" disabled>Copy value</button>
                      <button type="button" class="btn btn-xs" id="rsJgExportSelectedCsv" hidden>Export CSV</button>
                    </div>
                  </div>
                `
                    : `<pre class="rs-output-pre">${highlightMatches(output.text, state.llmSearchFind)}</pre>`
                }
              `
            }
          </section>
        `
            : `
          <section class="bento-card rs-empty-card">
            <h3>Start a standalone LLM Search session</h3>
            <p class="muted">Enter any query or webpage URL above with your Jina AI API key, or click one of the offline test data presets above to explore source curation, boilerplate cleanup and token-budgeted output building right away.</p>
          </section>
        `
        }

        ${
          history.length
            ? `
          <section class="bento-card rs-history-card">
            <div class="bento-card-head">
              <h3>Recent Research (${history.length})</h3>
              <button type="button" class="btn btn-xs" id="rsClearHistoryBtn">Clear History</button>
            </div>
            <div class="rs-history-list">
              ${history
                .map(
                  (h) => `
                <button type="button" class="rs-history-item" data-rs-hist="${esc(h.id)}">
                  <span class="rs-history-query">${esc(h.query)}</span>
                  <span class="rs-chip">${h.sourceCount} src${h.isMock ? ' · demo' : ''}</span>
                </button>`
                )
                .join('')}
            </div>
          </section>
        `
            : ''
        }
      </div>
    `;

    // Wire events cleanly
    $('#rsOpenKeysBtn')?.addEventListener('click', () => studio.openApiKeysPage());

    const queryInput = $<HTMLInputElement>('#rsQueryInput');
    const sitesInput = $<HTMLInputElement>('#rsSitesInput');
    queryInput?.addEventListener('input', () => {
      state.llmSearchQuery = queryInput.value;
    });
    sitesInput?.addEventListener('input', () => {
      state.llmSearchSites = sitesInput.value;
    });

    $('#rsSearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.llmSearchQuery = queryInput?.value.trim() || '';
      state.llmSearchSites = sitesInput?.value.trim() || '';
      void executeLiveSearch();
    });

    $('#rsNoContentCheck')?.addEventListener('change', (e) => {
      state.llmSearchNoContent = (e.target as HTMLInputElement).checked;
    });
    $('#rsNoCacheCheck')?.addEventListener('change', (e) => {
      state.llmSearchNoCache = (e.target as HTMLInputElement).checked;
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-fixture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        loadFixture(btn.dataset.rsFixture || 'cwv-inp');
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.llmSearchTab = btn.dataset.rsTab === 'output' ? 'output' : 'sources';
        renderResearch();
      });
    });

    const findInput = $<HTMLInputElement>('#rsFindInput');
    findInput?.addEventListener('input', () => {
      const pos = findInput.selectionStart ?? findInput.value.length;
      state.llmSearchFind = findInput.value;
      renderResearch();
      const again = $<HTMLInputElement>('#rsFindInput');
      if (again) {
        again.focus();
        again.setSelectionRange(pos, pos);
      }
    });

    $('#rsCleanupCheck')?.addEventListener('change', (e) => {
      state.llmSearchCleanup = (e.target as HTMLInputElement).checked;
      renderResearch();
    });

    mount.querySelectorAll<HTMLInputElement>('[data-rs-toggle]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (!state.llmSearchResult) return;
        const target = state.llmSearchResult.sources.find((s) => s.id === chk.dataset.rsToggle);
        if (target) target.included = chk.checked;
        renderResearch();
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-expand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.rsExpand || null;
        state.llmSearchExpandedId = state.llmSearchExpandedId === id ? null : id;
        renderResearch();
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-analyse]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetUrl = btn.dataset.rsAnalyse || '';
        const urlInput = $<HTMLInputElement>('#url');
        if (urlInput && targetUrl) urlInput.value = targetUrl;
        studio.setActiveNav('analyze');
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.rsFmt as LlmSearchFormat | undefined;
        if (v) {
          state.llmSearchFormat = v;
          renderResearch();
        }
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-jv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.rsJv;
        state.llmSearchJsonViewMode = v === 'grid' ? 'grid' : 'raw';
        renderResearch();
      });
    });

    // Mount JSON Grid View when JSON + Grid mode are active
    const rsJsonGridMount = $('#rsJsonGridMount');
    if (
      state.llmSearchTab === 'output' &&
      state.llmSearchFormat === 'json' &&
      state.llmSearchJsonViewMode === 'grid' &&
      rsJsonGridMount &&
      output
    ) {
      try {
        rsJgPayload = JSON.parse(output.text) as JsonValue;
      } catch {
        rsJgPayload = null;
      }
      rsJsonGrid = new JSONGrid(rsJsonGridMount, {
        onSelect: (path) => {
          rsJgSelectedPath = path;
          updateRsJgPathBar();
        },
        onExportCsv: (path) => {
          exportRsJsonPathCsv(path);
        },
      });
      if (rsJgPayload !== null) {
        rsJsonGrid.setData(rsJgPayload, { preserveState: false });
        if (rsJgSearch.trim()) applyRsJsonGridSearch(0);
      }
      updateRsJgPathBar();

      const rsJgSearchInput = $<HTMLInputElement>('#rsJgSearchInput');
      rsJgSearchInput?.addEventListener('input', () => {
        rsJgSearch = rsJgSearchInput.value;
        applyRsJsonGridSearch(0);
      });
      rsJgSearchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyRsJsonGridSearch(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          rsJgSearch = '';
          rsJgSearchInput.value = '';
          applyRsJsonGridSearch(0);
        }
      });
      $('#rsJgSearchPrev')?.addEventListener('click', () => applyRsJsonGridSearch(-1));
      $('#rsJgSearchNext')?.addEventListener('click', () => applyRsJsonGridSearch(1));
      $('#rsJgExpandAll')?.addEventListener('click', () => rsJsonGrid?.expandAll());
      $('#rsJgCollapseAll')?.addEventListener('click', () => rsJsonGrid?.collapseAll());
      $('#rsJgOpenDepth')?.addEventListener('click', () => rsJsonGrid?.expandToDepth(2));

      const pathFmtSel = $<HTMLSelectElement>('#rsJgPathFormatSel');
      pathFmtSel?.addEventListener('change', () => {
        rsJgPathFormat = (pathFmtSel.value as PathFormat) || 'js';
        updateRsJgPathBar();
      });

      $('#rsJgCopyPath')?.addEventListener('click', async () => {
        if (!rsJgSelectedPath) return;
        await navigator.clipboard.writeText(formatPath(rsJgSelectedPath, rsJgPathFormat));
        const b = $('#rsJgCopyPath');
        if (b) {
          b.textContent = 'Copied ✓';
          setTimeout(() => {
            const cur = $('#rsJgCopyPath');
            if (cur) cur.textContent = 'Copy path';
          }, 1200);
        }
      });

      $('#rsJgCopyVal')?.addEventListener('click', async () => {
        if (!rsJgSelectedPath || !rsJgPayload) return;
        const val = getAtPath(rsJgPayload, rsJgSelectedPath);
        if (val === undefined) return;
        const text = isContainer(val) ? stringifyJson(val) : primitiveText(val);
        await navigator.clipboard.writeText(text);
        const b = $('#rsJgCopyVal');
        if (b) {
          b.textContent = 'Copied ✓';
          setTimeout(() => {
            const cur = $('#rsJgCopyVal');
            if (cur) cur.textContent = 'Copy value';
          }, 1200);
        }
      });

      $('#rsJgExportSelectedCsv')?.addEventListener('click', () => {
        if (rsJgSelectedPath) exportRsJsonPathCsv(rsJgSelectedPath);
      });
    } else {
      rsJsonGrid = null;
      rsJgPayload = null;
    }

    $('#rsBudgetSel')?.addEventListener('change', (e) => {
      state.llmSearchBudget = Number((e.target as HTMLSelectElement).value) || 32000;
      renderResearch();
    });
    $('#rsCapSel')?.addEventListener('change', (e) => {
      state.llmSearchPerSourceCap = Number((e.target as HTMLSelectElement).value) || 0;
      renderResearch();
    });
    $('#rsPresetSel')?.addEventListener('change', (e) => {
      state.llmSearchPromptPreset =
        ((e.target as HTMLSelectElement).value as LlmPromptPreset) || 'none';
      renderResearch();
    });
    $('#rsDemoteCheck')?.addEventListener('change', (e) => {
      state.llmSearchDemote = (e.target as HTMLInputElement).checked;
      renderResearch();
    });

    $('#rsCopyOutBtn')?.addEventListener('click', async () => {
      if (!output) return;
      await navigator.clipboard.writeText(output.text);
      const btn = $('#rsCopyOutBtn');
      if (btn) {
        btn.textContent = 'Copied ✓';
        setTimeout(() => renderResearch(), 1200);
      }
    });

    $('#rsDownloadOutBtn')?.addEventListener('click', () => {
      if (!output || !res) return;
      download(
        output.text,
        `${slug(res.query || 'llm-search')}-sources.${output.ext}`,
        output.mime
      );
    });

    $('#rsClearHistoryBtn')?.addEventListener('click', () => {
      saveHistory([]);
      renderResearch();
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-rs-hist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = loadHistory().find((h) => h.id === btn.dataset.rsHist);
        if (!hit) return;
        state.llmSearchResult = JSON.parse(JSON.stringify(hit.result)) as LlmSearchResult;
        state.llmSearchQuery = hit.query;
        state.llmSearchSites = hit.sites.join(', ');
        state.llmSearchError = null;
        state.llmSearchExpandedId = state.llmSearchResult.sources[0]?.id ?? null;
        renderResearch();
      });
    });
  }

  return { renderResearch, loadFixture };
}
