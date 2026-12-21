import { getJinaConfig } from '../lib/api-keys';
import { JSONGrid } from '../lib/json-grid';
import type { JsonValue } from '../lib/json-tools';
import {
  buildClassifierSnippets,
  CLASSIFIER_MODELS,
  classifierRunToCsv,
  evaluatePredictions,
  getClassifierPreset,
  parseClassifierInputs,
  runJinaClassifier,
  SEO_CLASSIFIER_PRESETS,
  type ClassifierEngine,
  type ClassifierItemResult,
  type ClassifierLabelDef,
  type ClassifierModelId,
  type ClassifierRunSnapshot,
} from '../lib/jina-classifier-service';
import type { Studio } from './context';
import { download } from './utils';

const HISTORY_KEY = 'ps_classifier_history_v1';
const HISTORY_LIMIT = 5;

type ResultTab = 'items' | 'heatmap' | 'distribution' | 'table' | 'json' | 'evaluate' | 'code';
type SortMode = 'order' | 'score_desc' | 'score_asc' | 'closest';

function loadClassifierHistory(): ClassifierRunSnapshot[] {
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

function saveClassifierHistory(runs: ClassifierRunSnapshot[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, HISTORY_LIMIT)));
  } catch {
    // Ignore storage quota errors
  }
}

export function createClassifierView(studio: Studio) {
  const { $, esc, fmt, state } = studio;

  const defaultPreset = SEO_CLASSIFIER_PRESETS[0];
  let engine: ClassifierEngine = 'classify';
  let model: ClassifierModelId = 'jina-embeddings-v3';
  let labels: ClassifierLabelDef[] = defaultPreset.labels.map((l) => ({ ...l }));
  let inputsText = defaultPreset.inputs.map((i) => `${i.text}\t${i.expected ?? ''}`.trimEnd()).join('\n');
  let run: ClassifierRunSnapshot | null = null;
  let running = false;
  let errorMsg: string | null = null;
  let seedNotice: string | null = null;

  let activeTab: ResultTab = 'items';
  let filterLabel = 'all';
  let sortMode: SortMode = 'order';
  let minScore = 0.5;
  let closeCallMargin = 0.1;
  let jsonMode: 'raw' | 'grid' = 'raw';
  let codeLang: 'curl' | 'python' | 'javascript' = 'curl';

  function pushRunHistory(snap: ClassifierRunSnapshot): void {
    const next = [snap, ...loadClassifierHistory().filter((r) => r.id !== snap.id)];
    saveClassifierHistory(next);
  }

  function itemStatus(it: ClassifierItemResult): 'clear' | 'close' | 'low' {
    if (it.score < minScore) return 'low';
    if (it.lead < closeCallMargin) return 'close';
    return 'clear';
  }

  function loadClassifierPreset(presetId: string): void {
    const preset = getClassifierPreset(presetId);
    labels = preset.labels.map((l) => ({ ...l }));
    inputsText = preset.inputs
      .map((i) => (i.expected ? `${i.text}\t${i.expected}` : i.text))
      .join('\n');
    run = JSON.parse(JSON.stringify(preset.demoSnapshot)) as ClassifierRunSnapshot;
    errorMsg = null;
    seedNotice = `Loaded offline preset: ${preset.label}`;
    renderClassifier();
  }

  function seedFromTitleMetaH1(): void {
    const d = state.data;
    if (!d) return;
    const rows: string[] = [];
    if (d.meta.title) rows.push(`[Title] ${d.meta.title}`);
    if (d.meta.description) rows.push(`[Meta] ${d.meta.description}`);
    const h1 = d.sections.find((s) => s.level === 1);
    if (h1?.heading) rows.push(`[H1] ${h1.heading}`);
    if (!rows.length) {
      errorMsg = 'Current scan has no Title, Meta Description or H1.';
      renderClassifier();
      return;
    }
    inputsText = rows.join('\n');
    seedNotice = `Seeded ${rows.length} items from Title, Meta Description & H1 (${d.url}).`;
    errorMsg = null;
    renderClassifier();
  }

  function seedFromHeadings(): void {
    const d = state.data;
    if (!d) return;
    const headings = d.sections
      .filter((s) => s.level >= 1 && s.level <= 3 && s.heading?.trim())
      .map((s) => `[H${s.level}] ${s.heading.trim()}`);
    if (!headings.length) {
      errorMsg = 'Current scan has no H1–H3 headings.';
      renderClassifier();
      return;
    }
    inputsText = headings.join('\n');
    seedNotice = `Seeded ${headings.length} page headings (H1–H3) from ${d.url}.`;
    errorMsg = null;
    renderClassifier();
  }

  function seedFromKeywords(): void {
    const d = state.data;
    if (!d || !d.keywords.length) return;
    const kws = d.keywords.slice(0, 100).map((k) => k.keyword);
    inputsText = kws.join('\n');
    seedNotice = `Seeded ${kws.length} extracted keywords from ${d.url}.`;
    errorMsg = null;
    renderClassifier();
  }

  function seedFromLlmSearch(): void {
    const res = state.llmSearchResult;
    if (!res || !res.sources.length) return;
    const rows = res.sources.map((s) =>
      s.description ? `${s.title} — ${s.description}` : s.title
    );
    inputsText = rows.join('\n');
    seedNotice = `Seeded ${rows.length} SERP titles & descriptions from LLM Search ("${res.query}").`;
    errorMsg = null;
    renderClassifier();
  }

  async function executeClassification(): Promise<void> {
    const cfg = getJinaConfig();
    if (!cfg?.key) {
      errorMsg = 'Connect your Jina AI API key in Integrations to run live classification, or pick an offline SEO preset above.';
      renderClassifier();
      return;
    }
    const parsedInputs = parseClassifierInputs(inputsText, 5000);
    const validLabels = labels.filter((l) => l.name.trim());
    if (!parsedInputs.length) {
      errorMsg = 'Enter at least one text line to classify.';
      renderClassifier();
      return;
    }
    if (validLabels.length < 2) {
      errorMsg = 'Provide at least two candidate labels.';
      renderClassifier();
      return;
    }

    running = true;
    errorMsg = null;
    seedNotice = null;
    renderClassifier();
    try {
      const snap = await runJinaClassifier({
        config: cfg,
        engine,
        model,
        inputs: parsedInputs,
        labels: validLabels,
      });
      run = snap;
      pushRunHistory(snap);
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      running = false;
      renderClassifier();
    }
  }

  function renderResultsBody(snap: ClassifierRunSnapshot): string {
    const labelNames = snap.labels.map((l) => l.name);

    if (activeTab === 'items') {
      let rows = snap.items.filter((it) => filterLabel === 'all' || it.prediction === filterLabel);
      if (sortMode === 'score_desc') rows = [...rows].sort((a, b) => b.score - a.score);
      else if (sortMode === 'score_asc') rows = [...rows].sort((a, b) => a.score - b.score);
      else if (sortMode === 'closest') rows = [...rows].sort((a, b) => a.lead - b.lead);

      return `
        <div class="cl-items-toolbar">
          <label class="rs-inline-field">
            <span>Filter label</span>
            <select id="clFilterLabelSel" class="select-input select-compact">
              <option value="all"${filterLabel === 'all' ? ' selected' : ''}>All labels (${snap.items.length})</option>
              ${labelNames
                .map((n) => `<option value="${esc(n)}"${filterLabel === n ? ' selected' : ''}>${esc(n)}</option>`)
                .join('')}
            </select>
          </label>
          <label class="rs-inline-field">
            <span>Sort</span>
            <select id="clSortSel" class="select-input select-compact">
              <option value="order"${sortMode === 'order' ? ' selected' : ''}>Input order</option>
              <option value="score_desc"${sortMode === 'score_desc' ? ' selected' : ''}>Highest score</option>
              <option value="score_asc"${sortMode === 'score_asc' ? ' selected' : ''}>Lowest score</option>
              <option value="closest"${sortMode === 'closest' ? ' selected' : ''}>Closest calls</option>
            </select>
          </label>
        </div>
        <div class="cl-items-list">
          ${rows
            .map((it) => {
              const st = itemStatus(it);
              const sorted = Object.entries(it.scores).sort((a, b) => b[1] - a[1]);
              return `
                <article class="cl-item-card is-${st}">
                  <div class="cl-item-head">
                    <span class="rs-source-idx">#${it.index + 1}</span>
                    <div class="cl-item-text">${esc(it.text)}</div>
                    <span class="cl-status-pill is-${st}">${
                      st === 'clear' ? 'Clear' : st === 'close' ? 'Close call' : 'Low score'
                    }</span>
                  </div>
                  <div class="cl-bars">
                    ${sorted
                      .map(([lbl, sc], idx) => {
                        const pct = Math.round(sc * 100);
                        return `
                          <div class="cl-bar-row${idx === 0 ? ' is-win' : ''}">
                            <span class="cl-bar-lbl">${esc(lbl)}</span>
                            <div class="cl-bar-track"><div class="cl-bar-fill" style="width:${pct}%"></div></div>
                            <span class="cl-bar-pct">${pct}%</span>
                          </div>`;
                      })
                      .join('')}
                  </div>
                  <div class="cl-item-foot muted small">
                    Lead over <strong>${esc(it.runnerUp || '—')}</strong>: +${Math.round(it.lead * 100)}%
                    ${it.expected ? ` · Expected: <strong>${esc(it.expected)}</strong>` : ''}
                  </div>
                </article>`;
            })
            .join('')}
        </div>
      `;
    }

    if (activeTab === 'heatmap') {
      return `
        <div class="jina-table-scroll">
          <table class="cl-heat-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Input Text</th>
                ${labelNames.map((n) => `<th>${esc(n)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${snap.items
                .map(
                  (it) => `
                  <tr>
                    <td class="muted">${it.index + 1}</td>
                    <td class="cl-heat-text">${esc(it.text)}</td>
                    ${labelNames
                      .map((n) => {
                        const sc = it.scores[n] ?? 0;
                        const alpha = Math.max(0.06, Math.min(0.85, sc)).toFixed(2);
                        const isWin = it.prediction === n;
                        return `<td class="cl-heat-cell${isWin ? ' is-win' : ''}" style="background:rgba(63,179,166,${alpha})">${Math.round(sc * 100)}%</td>`;
                      })
                      .join('')}
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (activeTab === 'distribution') {
      const clearCount = snap.items.filter((i) => itemStatus(i) === 'clear').length;
      const closeCount = snap.items.filter((i) => itemStatus(i) === 'close').length;
      const lowCount = snap.items.filter((i) => itemStatus(i) === 'low').length;

      const winCounts = new Map<string, number>();
      const pairCounts = new Map<string, number>();
      for (const n of labelNames) winCounts.set(n, 0);
      for (const it of snap.items) {
        winCounts.set(it.prediction, (winCounts.get(it.prediction) || 0) + 1);
        if (it.runnerUp && it.lead < closeCallMargin) {
          const pair = [it.prediction, it.runnerUp].sort().join(' ↔ ');
          pairCounts.set(pair, (pairCounts.get(pair) || 0) + 1);
        }
      }
      const pairs = [...pairCounts.entries()].sort((a, b) => b[1] - a[1]);

      return `
        <div class="rs-stats-strip">
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Clear Winners</div><div class="rs-stat-val">${clearCount}</div></div>
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Close Calls (&lt;${Math.round(closeCallMargin * 100)}%)</div><div class="rs-stat-val">${closeCount}</div></div>
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Low Score (&lt;${Math.round(minScore * 100)}%)</div><div class="rs-stat-val">${lowCount}</div></div>
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Total Items</div><div class="rs-stat-val">${snap.items.length}</div></div>
        </div>
        <div class="cl-dist-grid">
          <div class="jina-panel-card">
            <h4>Predicted Label Distribution</h4>
            <div class="cl-bars">
              ${labelNames
                .map((n) => {
                  const cnt = winCounts.get(n) || 0;
                  const pct = snap.items.length ? Math.round((cnt / snap.items.length) * 100) : 0;
                  return `<div class="cl-bar-row is-win"><span class="cl-bar-lbl">${esc(n)}</span><div class="cl-bar-track"><div class="cl-bar-fill" style="width:${pct}%"></div></div><span class="cl-bar-pct">${cnt} (${pct}%)</span></div>`;
                })
                .join('')}
            </div>
          </div>
          <div class="jina-panel-card">
            <h4>Most Confused Runner-Up Pairs</h4>
            ${
              pairs.length
                ? `<div class="cl-pairs-list">${pairs
                    .map(([p, c]) => `<div class="cl-pair-row"><span>${esc(p)}</span><span class="rs-chip">${c} close call(s)</span></div>`)
                    .join('')}</div>`
                : '<p class="muted small">No close-call pairs at the current margin threshold.</p>'
            }
          </div>
        </div>
      `;
    }

    if (activeTab === 'table') {
      return `
        <div class="jina-table-scroll">
          <table class="jina-summary-table">
            <thead>
              <tr><th>#</th><th>Input</th><th>Prediction</th><th>Score</th><th>Runner-up</th><th>Lead</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${snap.items
                .map((it) => {
                  const st = itemStatus(it);
                  return `<tr>
                    <td>${it.index + 1}</td>
                    <td>${esc(it.text)}</td>
                    <td><strong>${esc(it.prediction)}</strong></td>
                    <td class="mono">${Math.round(it.score * 100)}%</td>
                    <td>${esc(it.runnerUp)} (${Math.round(it.runnerUpScore * 100)}%)</td>
                    <td class="mono">+${Math.round(it.lead * 100)}%</td>
                    <td><span class="cl-status-pill is-${st}">${st}</span></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (activeTab === 'json') {
      const pretty = JSON.stringify(snap, null, 2);
      return `
        <div class="toolbar jg-subbar">
          <div class="seg" id="clJsonModeSeg" role="group" aria-label="JSON View Mode">
            <button type="button" data-cl-jm="raw" class="${jsonMode === 'raw' ? 'on' : ''}">Raw JSON</button>
            <button type="button" data-cl-jm="grid" class="${jsonMode === 'grid' ? 'on' : ''}">JSON Grid View</button>
          </div>
        </div>
        ${
          jsonMode === 'grid'
            ? `<div class="jg-view-wrap"><div class="jg-scroll"><div id="clJsonGridMount" class="json-grid-container"></div></div></div>`
            : `<pre class="rs-output-pre">${esc(pretty)}</pre>`
        }
      `;
    }

    if (activeTab === 'evaluate') {
      const evalRes = evaluatePredictions(snap.items, labelNames);
      if (!evalRes.total) {
        return `<div class="jina-notice-bar">No expected labels found in this run. Include a second tab-separated column (<code>text&lt;TAB&gt;ExpectedLabel</code>) or load one of the SEO presets to compute Accuracy, Macro F1 and the Confusion Matrix.</div>`;
      }
      return `
        <div class="rs-stats-strip">
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Accuracy</div><div class="rs-stat-val">${Math.round(evalRes.accuracy * 100)}%</div></div>
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Macro F1</div><div class="rs-stat-val">${Math.round(evalRes.macroF1 * 100)}%</div></div>
          <div class="bento-card rs-stat-card"><div class="rs-stat-label">Correct</div><div class="rs-stat-val">${evalRes.correct} / ${evalRes.total}</div></div>
        </div>
        <div class="jina-table-scroll">
          <table class="jina-summary-table">
            <thead><tr><th>Expected \\ Predicted</th>${labelNames.map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead>
            <tbody>
              ${labelNames
                .map(
                  (exp) =>
                    `<tr><td><strong>${esc(exp)}</strong></td>${labelNames
                      .map((pred) => {
                        const v = evalRes.matrix[exp]?.[pred] || 0;
                        return `<td class="${exp === pred && v > 0 ? 'cl-cm-diag' : ''}">${v}</td>`;
                      })
                      .join('')}</tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Code Generator
    const parsedInputs = parseClassifierInputs(inputsText, 50);
    const snippets = buildClassifierSnippets({
      engine,
      model,
      inputs: parsedInputs.map((i) => i.text),
      labels: labels.filter((l) => l.name.trim()),
    });
    return `
      <div class="toolbar">
        <div class="seg" id="clCodeLangSeg">
          <button type="button" data-cl-lang="curl" class="${codeLang === 'curl' ? 'on' : ''}">cURL</button>
          <button type="button" data-cl-lang="python" class="${codeLang === 'python' ? 'on' : ''}">Python</button>
          <button type="button" data-cl-lang="javascript" class="${codeLang === 'javascript' ? 'on' : ''}">JavaScript</button>
        </div>
        <span class="spacer"></span>
        <button type="button" class="btn btn-xs" id="clCopySnippetBtn">Copy Snippet</button>
      </div>
      <pre class="rs-output-pre">${esc(snippets[codeLang])}</pre>
    `;
  }

  function renderClassifier(): void {
    const mount = $('#classifier-content');
    if (!mount) return;

    const jina = getJinaConfig();
    const compatibleModels = CLASSIFIER_MODELS.filter((m) =>
      engine === 'classify' ? m.supportsClassify : m.supportsEmbeddings
    );
    if (!compatibleModels.some((m) => m.id === model)) {
      model = compatibleModels[0].id;
    }

    const parsedCount = parseClassifierInputs(inputsText, 5000).length;
    const hasScan = Boolean(state.data);
    const hasLlmSearch = Boolean(state.llmSearchResult?.sources?.length);
    const history = loadClassifierHistory();

    mount.innerHTML = `
      <div class="rs-wrap">
        <div class="rs-hero">
          <div>
            <div class="analyze-kicker">Standalone Research Tool &middot; Jina AI (<code>api.jina.ai/v1/classify</code> &amp; <code>/v1/embeddings</code>)</div>
            <h1 class="rs-title">Intent Classifier</h1>
            <p class="rs-lead">Zero-shot text classification for search intent, funnel stage and SERP page types across titles, meta descriptions, headings and keyword lists.</p>
          </div>
          <div class="rs-key-pill-wrap">
            <button type="button" class="btn btn-sm" id="clOpenKeysBtn">
              <span class="status-dot ${jina?.key ? 'dot-active' : 'dot-inactive'}"></span>
              <span>${jina?.key ? 'Jina AI Key Connected' : 'Configure Jina AI Key'}</span>
            </button>
          </div>
        </div>

        <section class="bento-card rs-search-card">
          <div class="cl-seed-bar">
            <span class="samples-label">Seed inputs from workspace:</span>
            <button type="button" class="sample-pill" id="clSeedMetaBtn"${hasScan ? '' : ' disabled title="Run a New Analysis scan first"'}>Title, Meta &amp; H1</button>
            <button type="button" class="sample-pill" id="clSeedHeadingsBtn"${hasScan ? '' : ' disabled title="Run a New Analysis scan first"'}>Page Headings (H1–H3)</button>
            <button type="button" class="sample-pill" id="clSeedKeywordsBtn"${hasScan ? '' : ' disabled title="Run a New Analysis scan first"'}>Extracted Keywords</button>
            <button type="button" class="sample-pill" id="clSeedSearchBtn"${hasLlmSearch ? '' : ' disabled title="Run an LLM Search first"'}>LLM Search Results</button>
          </div>

          <div class="rs-samples-row">
            <span class="samples-label">SEO Presets (with offline demo):</span>
            ${SEO_CLASSIFIER_PRESETS.map(
              (p) =>
                `<button type="button" class="sample-pill sample-pill-offline" data-cl-preset="${esc(p.id)}">${esc(p.label)}</button>`
            ).join('')}
          </div>

          <div class="cl-config-row">
            <label class="rs-inline-field">
              <span>Scoring Engine</span>
              <select id="clEngineSel" class="select-input select-compact">
                <option value="classify"${engine === 'classify' ? ' selected' : ''}>Classifier API (/v1/classify)</option>
                <option value="embeddings"${engine === 'embeddings' ? ' selected' : ''}>Embeddings + Cosine Softmax (/v1/embeddings)</option>
              </select>
            </label>
            <label class="rs-inline-field">
              <span>Model</span>
              <select id="clModelSel" class="select-input select-compact">
                ${compatibleModels
                  .map((m) => `<option value="${m.id}"${model === m.id ? ' selected' : ''}>${m.label}</option>`)
                  .join('')}
              </select>
            </label>
            <span class="spacer"></span>
            <label class="btn btn-xs cl-file-btn">
              Import CSV / JSON
              <input type="file" id="clFileInput" accept=".csv,.tsv,.json,.jsonl,.txt,.md" hidden />
            </label>
            <button type="button" class="btn-primary-action rs-go-btn" id="clRunBtn"${running ? ' disabled' : ''}>
              ${running ? 'Classifying…' : `Classify ${parsedCount} Item(s)`}
            </button>
          </div>

          <div class="cl-editor-grid">
            <div class="cl-editor-col">
              <div class="cl-col-head">
                <label class="form-label" for="clInputsArea">Texts to Classify (${parsedCount})</label>
                <span class="muted small">One per line (optional <code>&lt;TAB&gt;ExpectedLabel</code>)</span>
              </div>
              <textarea id="clInputsArea" class="text-input font-mono cl-inputs-area" rows="8" placeholder="Paste keywords, titles, meta descriptions or headings…">${esc(inputsText)}</textarea>
            </div>
            <div class="cl-editor-col">
              <div class="cl-col-head">
                <span class="form-label">Candidate Labels (${labels.length})</span>
                <button type="button" class="btn btn-xs" id="clAddLabelBtn">+ Add Label</button>
              </div>
              <div class="cl-labels-list">
                ${labels
                  .map(
                    (l, i) => `
                    <div class="cl-label-row">
                      <input type="text" class="text-input cl-lbl-name" data-cl-lbl-name="${i}" value="${esc(l.name)}" placeholder="Label name" />
                      <input type="text" class="text-input cl-lbl-desc" data-cl-lbl-desc="${i}" value="${esc(l.description || '')}" placeholder="Optional description (improves zero-shot accuracy)" />
                      <button type="button" class="btn btn-xs btn-danger-subtle" data-cl-lbl-rm="${i}" title="Remove label">&times;</button>
                    </div>`
                  )
                  .join('')}
              </div>
            </div>
          </div>

          ${seedNotice ? `<div class="jina-notice-bar">${esc(seedNotice)}</div>` : ''}
          ${errorMsg ? `<div class="banner rs-err-banner" style="display:block">${esc(errorMsg)}</div>` : ''}
        </section>

        ${
          run
            ? `
          <section class="bento-card rs-results-card">
            <div class="toolbar rs-results-toolbar">
              <div class="seg" id="clTabSeg" role="group" aria-label="Classifier Results View">
                <button type="button" data-cl-tab="items" class="${activeTab === 'items' ? 'on' : ''}">Items (${run.items.length})</button>
                <button type="button" data-cl-tab="heatmap" class="${activeTab === 'heatmap' ? 'on' : ''}">Heatmap</button>
                <button type="button" data-cl-tab="distribution" class="${activeTab === 'distribution' ? 'on' : ''}">Distribution</button>
                <button type="button" data-cl-tab="table" class="${activeTab === 'table' ? 'on' : ''}">Table</button>
                <button type="button" data-cl-tab="json" class="${activeTab === 'json' ? 'on' : ''}">JSON</button>
                <button type="button" data-cl-tab="evaluate" class="${activeTab === 'evaluate' ? 'on' : ''}">Evaluate</button>
                <button type="button" data-cl-tab="code" class="${activeTab === 'code' ? 'on' : ''}">Code</button>
              </div>
              <span class="spacer"></span>
              <button type="button" class="btn btn-xs" id="clDownloadCsvBtn">Download .csv</button>
              <button type="button" class="btn btn-xs" id="clDownloadJsonBtn">Download .json</button>
            </div>

            <div class="cl-thresh-row">
              <label class="rs-inline-field">
                <span>Min score: <strong>${Math.round(minScore * 100)}%</strong></span>
                <input type="range" id="clMinScoreRange" min="0" max="95" step="5" value="${Math.round(minScore * 100)}" />
              </label>
              <label class="rs-inline-field">
                <span>Close call margin</span>
                <select id="clCloseCallSel" class="select-input select-compact">
                  ${[0.05, 0.1, 0.2, 0.3]
                    .map(
                      (v) =>
                        `<option value="${v}"${Math.abs(closeCallMargin - v) < 0.001 ? ' selected' : ''}>${Math.round(v * 100)}%</option>`
                    )
                    .join('')}
                </select>
              </label>
              <span class="spacer"></span>
              <span class="rs-chip">${esc(run.model)} · ${run.engine}</span>
              <span class="rs-chip">${esc(run.citation)}</span>
            </div>

            ${renderResultsBody(run)}
          </section>
        `
            : `
          <section class="bento-card rs-empty-card">
            <h3>Classify titles, meta descriptions, headings or keywords</h3>
            <p class="muted">Click one of the <strong>SEO Presets</strong> above to inspect pre-computed intent classifications, heatmaps and confusion matrices offline, or seed items directly from your current page scan and run live via your Jina AI key.</p>
          </section>
        `
        }

        ${
          history.length
            ? `
          <section class="bento-card rs-history-card">
            <div class="bento-card-head">
              <h3>Recent Classification Runs (${history.length})</h3>
              <button type="button" class="btn btn-xs" id="clClearHistBtn">Clear History</button>
            </div>
            <div class="rs-history-list">
              ${history
                .map(
                  (h) => `
                  <button type="button" class="rs-history-item" data-cl-hist="${esc(h.id)}">
                    <span class="rs-history-query">${esc(h.labels.map((l) => l.name).join(' / '))}</span>
                    <span class="rs-chip">${h.items.length} items · ${esc(h.model)}</span>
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

    // Wire events
    $('#clOpenKeysBtn')?.addEventListener('click', () => studio.openApiKeysPage());
    $('#clSeedMetaBtn')?.addEventListener('click', seedFromTitleMetaH1);
    $('#clSeedHeadingsBtn')?.addEventListener('click', seedFromHeadings);
    $('#clSeedKeywordsBtn')?.addEventListener('click', seedFromKeywords);
    $('#clSeedSearchBtn')?.addEventListener('click', seedFromLlmSearch);

    mount.querySelectorAll<HTMLButtonElement>('[data-cl-preset]').forEach((btn) => {
      btn.addEventListener('click', () => loadClassifierPreset(btn.dataset.clPreset || 'search-intent'));
    });

    $<HTMLSelectElement>('#clEngineSel')?.addEventListener('change', (e) => {
      engine = (e.target as HTMLSelectElement).value === 'embeddings' ? 'embeddings' : 'classify';
      renderClassifier();
    });
    $<HTMLSelectElement>('#clModelSel')?.addEventListener('change', (e) => {
      model = (e.target as HTMLSelectElement).value as ClassifierModelId;
    });

    $<HTMLTextAreaElement>('#clInputsArea')?.addEventListener('input', (e) => {
      inputsText = (e.target as HTMLTextAreaElement).value;
      const runBtn = $<HTMLButtonElement>('#clRunBtn');
      if (runBtn && !running) {
        runBtn.textContent = `Classify ${parseClassifierInputs(inputsText, 5000).length} Item(s)`;
      }
    });

    $<HTMLInputElement>('#clFileInput')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      inputsText = text;
      seedNotice = `Imported ${parseClassifierInputs(text, 5000).length} row(s) from ${file.name}.`;
      renderClassifier();
    });

    $('#clAddLabelBtn')?.addEventListener('click', () => {
      labels.push({ name: `Label ${labels.length + 1}`, description: '' });
      renderClassifier();
    });
    mount.querySelectorAll<HTMLInputElement>('[data-cl-lbl-name]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.clLblName);
        if (labels[idx]) labels[idx].name = inp.value;
      });
    });
    mount.querySelectorAll<HTMLInputElement>('[data-cl-lbl-desc]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.clLblDesc);
        if (labels[idx]) labels[idx].description = inp.value;
      });
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-cl-lbl-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.clLblRm);
        if (labels.length > 2) {
          labels.splice(idx, 1);
          renderClassifier();
        }
      });
    });

    $('#clRunBtn')?.addEventListener('click', () => void executeClassification());

    mount.querySelectorAll<HTMLButtonElement>('[data-cl-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = (btn.dataset.clTab as ResultTab) || 'items';
        renderClassifier();
      });
    });

    $<HTMLInputElement>('#clMinScoreRange')?.addEventListener('input', (e) => {
      minScore = Number((e.target as HTMLInputElement).value) / 100;
      renderClassifier();
    });
    $<HTMLSelectElement>('#clCloseCallSel')?.addEventListener('change', (e) => {
      closeCallMargin = Number((e.target as HTMLSelectElement).value) || 0.1;
      renderClassifier();
    });

    $<HTMLSelectElement>('#clFilterLabelSel')?.addEventListener('change', (e) => {
      filterLabel = (e.target as HTMLSelectElement).value || 'all';
      renderClassifier();
    });
    $<HTMLSelectElement>('#clSortSel')?.addEventListener('change', (e) => {
      sortMode = ((e.target as HTMLSelectElement).value as SortMode) || 'order';
      renderClassifier();
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-cl-jm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        jsonMode = btn.dataset.clJm === 'grid' ? 'grid' : 'raw';
        renderClassifier();
      });
    });

    // Mount JSON Grid View when JSON + Grid is active
    const gridMount = $('#clJsonGridMount');
    if (run && activeTab === 'json' && jsonMode === 'grid' && gridMount) {
      const grid = new JSONGrid(gridMount);
      grid.setData(JSON.parse(JSON.stringify(run)) as JsonValue, { preserveState: false });
    }

    mount.querySelectorAll<HTMLButtonElement>('[data-cl-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.clLang;
        codeLang = v === 'python' || v === 'javascript' ? v : 'curl';
        renderClassifier();
      });
    });

    $('#clCopySnippetBtn')?.addEventListener('click', async () => {
      const snippets = buildClassifierSnippets({
        engine,
        model,
        inputs: parseClassifierInputs(inputsText, 50).map((i) => i.text),
        labels: labels.filter((l) => l.name.trim()),
      });
      await navigator.clipboard.writeText(snippets[codeLang]);
      const b = $('#clCopySnippetBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#clCopySnippetBtn');
          if (cur) cur.textContent = 'Copy Snippet';
        }, 1200);
      }
    });

    $('#clDownloadCsvBtn')?.addEventListener('click', () => {
      if (!run) return;
      download(classifierRunToCsv(run), `intent-classifier-${Date.now()}.csv`, 'text/csv;charset=utf-8');
    });

    $('#clDownloadJsonBtn')?.addEventListener('click', () => {
      if (!run) return;
      download(JSON.stringify(run, null, 2), `intent-classifier-${Date.now()}.json`, 'application/json;charset=utf-8');
    });

    $('#clClearHistBtn')?.addEventListener('click', () => {
      saveClassifierHistory([]);
      renderClassifier();
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-cl-hist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = loadClassifierHistory().find((h) => h.id === btn.dataset.clHist);
        if (!hit) return;
        run = hit;
        labels = hit.labels.map((l) => ({ ...l }));
        renderClassifier();
      });
    });
  }

  return { renderClassifier, loadClassifierPreset };
}
