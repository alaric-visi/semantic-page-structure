import { createZip, diffLines } from '../lib/fetch-studio-helpers';
import {
  applyMarkdownCleanup,
  buildHtmlExport,
  computeMarkdownStats,
  csvToMarkdownTable,
  CUSTOM_CSS_PRESETS,
  extractMarkdownOutline,
  htmlToMarkdown,
  renderMarkdownToHtml,
  STARTER_MARKDOWN,
  type HtmlCodeTheme,
  type HtmlExportTheme,
  type MarkdownCleanupOp,
  type MarkdownDoc,
} from '../lib/markdown-editor-service';
import type { Studio } from './context';
import { download, slug } from './utils';

const LIBRARY_KEY = 'ps_md_library_v1';
const CUSTOM_CSS_KEY = 'ps_md_custom_css_v1';
const MAX_SNAPSHOTS = 50;

type EditorLayoutMode = 'split' | 'editor' | 'preview' | 'html';
type SidePanelMode = 'none' | 'library' | 'outline' | 'snapshots';
type HtmlPreviewWidth = '100%' | '768px' | '390px';

function loadLibrary(): MarkdownDoc[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [makeStarterDoc()];
  }
  try {
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    if (!raw) return [makeStarterDoc()];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as MarkdownDoc[];
  } catch {
    // Fall back to starter doc
  }
  return [makeStarterDoc()];
}

function saveLibrary(docs: MarkdownDoc[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(docs));
  } catch {
    // Ignore quota errors
  }
}

function makeStarterDoc(): MarkdownDoc {
  return {
    id: 'doc-starter',
    name: 'Technical SEO Content Brief',
    content: STARTER_MARKDOWN,
    updatedAt: new Date().toISOString(),
    snapshots: [],
  };
}

export function createMarkdownEditorView(studio: Studio) {
  const { $, esc, fmt, state } = studio;

  let docs: MarkdownDoc[] = loadLibrary();
  let activeDocId = docs[0].id;
  let layout: EditorLayoutMode = 'split';
  let sidePanel: SidePanelMode = 'outline';
  let findText = '';
  let replaceText = '';
  let showFindBar = false;
  let statusNotice = '';

  // HTML Converter state
  let htmlMode: 'full' | 'fragment' = 'full';
  let htmlBaseTheme: HtmlExportTheme = 'dark';
  let htmlCodeTheme: HtmlCodeTheme = 'one-dark';
  let htmlLineNumbers = true;
  let htmlPreviewWidth: HtmlPreviewWidth = '100%';
  let customCss =
    (typeof window !== 'undefined' && window.localStorage?.getItem(CUSTOM_CSS_KEY)) || '';

  // Snapshot diff state
  let diffSnapshotId: string | null = null;

  function activeDoc(): MarkdownDoc {
    const hit = docs.find((d) => d.id === activeDocId);
    if (hit) return hit;
    activeDocId = docs[0].id;
    return docs[0];
  }

  function updateActiveContent(next: string, rerenderAll = false): void {
    const doc = activeDoc();
    doc.content = next;
    doc.updatedAt = new Date().toISOString();
    saveLibrary(docs);

    const previewEl = $('#mdPreviewPane');
    const statsEl = $('#mdStatsStrip');
    if (!rerenderAll && previewEl && statsEl) {
      previewEl.innerHTML = renderMarkdownToHtml(next);
      const st = computeMarkdownStats(next);
      statsEl.innerHTML = renderStatsHtml(st);
      if (sidePanel === 'outline') {
        const outlineEl = $('#mdSideBody');
        if (outlineEl) outlineEl.innerHTML = renderOutlineHtml(next);
        wireOutlineClicks();
      }
      return;
    }
    renderMarkdownEditor();
  }

  function renderStatsHtml(st: ReturnType<typeof computeMarkdownStats>): string {
    return `
      <span class="jina-meta-chip">${fmt(st.words)} words</span>
      <span class="jina-meta-chip">${fmt(st.chars)} chars</span>
      <span class="jina-meta-chip">${st.headings} headings</span>
      <span class="jina-meta-chip">${st.readingMinutes} min read</span>
      <span class="jina-meta-chip">~${fmt(st.estTokens)} tokens</span>
    `;
  }

  function renderOutlineHtml(md: string): string {
    const items = extractMarkdownOutline(md);
    if (!items.length) return '<p class="muted small">No headings detected yet.</p>';
    return `<div class="md-outline-list">${items
      .map(
        (h) =>
          `<button type="button" class="md-outline-item md-ol-l${h.level}" data-md-line="${h.line}"><span>H${h.level}</span> ${esc(h.text)}</button>`
      )
      .join('')}</div>`;
  }

  function wireOutlineClicks(): void {
    const mount = $('#editor-content');
    mount?.querySelectorAll<HTMLButtonElement>('[data-md-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetLine = Number(btn.dataset.mdLine) || 1;
        const ta = $<HTMLTextAreaElement>('#mdEditorArea');
        if (!ta) return;
        const lines = ta.value.split('\n');
        const offset = lines.slice(0, targetLine - 1).reduce((s, l) => s + l.length + 1, 0);
        ta.focus();
        ta.setSelectionRange(offset, offset + (lines[targetLine - 1]?.length || 0));
      });
    });
  }

  function wrapSelection(before: string, after = '', fallback = 'text'): void {
    const ta = $<HTMLTextAreaElement>('#mdEditorArea');
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = ta.value.slice(start, end) || fallback;
    const next = ta.value.slice(0, start) + before + selected + after + ta.value.slice(end);
    ta.value = next;
    ta.focus();
    ta.setSelectionRange(start + before.length, start + before.length + selected.length);
    updateActiveContent(next, false);
  }

  function insertLinePrefix(prefix: string): void {
    const ta = $<HTMLTextAreaElement>('#mdEditorArea');
    if (!ta) return;
    const start = ta.selectionStart;
    const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
    const next = ta.value.slice(0, lineStart) + prefix + ta.value.slice(lineStart);
    ta.value = next;
    ta.focus();
    ta.setSelectionRange(start + prefix.length, start + prefix.length);
    updateActiveContent(next, false);
  }

  function saveSnapshot(reason = 'Manual snapshot'): void {
    const doc = activeDoc();
    doc.snapshots.unshift({
      id: `snap-${Date.now()}`,
      createdAt: new Date().toISOString(),
      reason,
      content: doc.content,
    });
    doc.snapshots = doc.snapshots.slice(0, MAX_SNAPSHOTS);
    saveLibrary(docs);
    statusNotice = `Saved snapshot (${doc.snapshots.length} total).`;
    renderMarkdownEditor();
  }

  function renderSidePanelBody(doc: MarkdownDoc): string {
    if (sidePanel === 'outline') {
      return renderOutlineHtml(doc.content);
    }
    if (sidePanel === 'library') {
      return `
        <div class="md-lib-actions">
          <button type="button" class="btn btn-xs btn-primary-action" id="mdNewDocBtn">+ New Doc</button>
          <button type="button" class="btn btn-xs" id="mdBackupZipBtn">Backup .zip</button>
        </div>
        <div class="md-lib-list">
          ${docs
            .map(
              (d) => `
              <div class="md-lib-row${d.id === doc.id ? ' is-active' : ''}">
                <button type="button" class="md-lib-pick" data-md-pick="${esc(d.id)}">${esc(d.name)}</button>
                ${
                  docs.length > 1
                    ? `<button type="button" class="btn btn-xs btn-danger-subtle" data-md-del="${esc(d.id)}" title="Delete document">&times;</button>`
                    : ''
                }
              </div>`
            )
            .join('')}
        </div>
      `;
    }
    if (sidePanel === 'snapshots') {
      const diffSnap = diffSnapshotId ? doc.snapshots.find((s) => s.id === diffSnapshotId) : null;
      const diffHtml = diffSnap
        ? (() => {
            const d = diffLines(diffSnap.content, doc.content);
            return `<div class="md-snap-diff"><div class="muted small">Diff vs ${esc(diffSnap.reason)}: +${d.added} / −${d.removed}</div></div>`;
          })()
        : '';
      return `
        <div class="md-lib-actions">
          <button type="button" class="btn btn-xs btn-primary-action" id="mdSaveSnapBtn">Save Snapshot</button>
        </div>
        ${diffHtml}
        ${
          doc.snapshots.length
            ? `<div class="md-lib-list">${doc.snapshots
                .map(
                  (s) => `
                  <div class="md-snap-row">
                    <div>
                      <div class="small"><strong>${esc(s.reason)}</strong></div>
                      <div class="muted small">${new Date(s.createdAt).toLocaleTimeString()}</div>
                    </div>
                    <div class="md-snap-btns">
                      <button type="button" class="btn btn-xs" data-md-diff="${esc(s.id)}">Diff</button>
                      <button type="button" class="btn btn-xs" data-md-restore="${esc(s.id)}">Restore</button>
                    </div>
                  </div>`
                )
                .join('')}</div>`
            : '<p class="muted small">No snapshots saved yet. Click Save Snapshot to record a restore point.</p>'
        }
      `;
    }
    return '';
  }

  function renderHtmlStudio(doc: MarkdownDoc): string {
    const exported = buildHtmlExport(doc.content, {
      mode: htmlMode,
      baseTheme: htmlBaseTheme,
      codeTheme: htmlCodeTheme,
      lineNumbers: htmlLineNumbers,
      customCss,
      title: doc.name,
    });
    const iframeDoc =
      htmlMode === 'full'
        ? exported
        : buildHtmlExport(doc.content, {
            mode: 'full',
            baseTheme: htmlBaseTheme,
            codeTheme: htmlCodeTheme,
            lineNumbers: htmlLineNumbers,
            customCss,
            title: doc.name,
          });

    return `
      <div class="md-html-studio">
        <div class="md-html-controls">
          <label class="rs-inline-field">
            <span>Output</span>
            <select id="mdHtmlModeSel" class="select-input select-compact">
              <option value="full"${htmlMode === 'full' ? ' selected' : ''}>Full HTML Document</option>
              <option value="fragment"${htmlMode === 'fragment' ? ' selected' : ''}>HTML Fragment</option>
            </select>
          </label>
          <label class="rs-inline-field">
            <span>Base Style</span>
            <select id="mdHtmlBaseSel" class="select-input select-compact">
              <option value="dark"${htmlBaseTheme === 'dark' ? ' selected' : ''}>Dark Document</option>
              <option value="light"${htmlBaseTheme === 'light' ? ' selected' : ''}>Light Document</option>
              <option value="none"${htmlBaseTheme === 'none' ? ' selected' : ''}>None (Custom CSS only)</option>
            </select>
          </label>
          <label class="rs-inline-field">
            <span>Code Theme</span>
            <select id="mdHtmlCodeSel" class="select-input select-compact">
              <option value="one-dark"${htmlCodeTheme === 'one-dark' ? ' selected' : ''}>One Dark</option>
              <option value="dracula"${htmlCodeTheme === 'dracula' ? ' selected' : ''}>Dracula</option>
              <option value="github-light"${htmlCodeTheme === 'github-light' ? ' selected' : ''}>GitHub Light</option>
              <option value="nord"${htmlCodeTheme === 'nord' ? ' selected' : ''}>Nord</option>
              <option value="synthwave84"${htmlCodeTheme === 'synthwave84' ? ' selected' : ''}>Synthwave '84</option>
            </select>
          </label>
          <label class="checkbox-label rs-opt-check">
            <input type="checkbox" id="mdHtmlLnCheck"${htmlLineNumbers ? ' checked' : ''} />
            <span>Line numbers</span>
          </label>
          <span class="spacer"></span>
          <div class="seg" id="mdViewportSeg">
            <button type="button" data-md-vp="100%" class="${htmlPreviewWidth === '100%' ? 'on' : ''}">Desktop</button>
            <button type="button" data-md-vp="768px" class="${htmlPreviewWidth === '768px' ? 'on' : ''}">Tablet</button>
            <button type="button" data-md-vp="390px" class="${htmlPreviewWidth === '390px' ? 'on' : ''}">Mobile</button>
          </div>
          <button type="button" class="btn btn-xs" id="mdCopyHtmlSrcBtn">Copy HTML</button>
          <button type="button" class="btn btn-xs btn-primary-action" id="mdDlHtmlBtn">Download .html</button>
        </div>

        <div class="md-custom-css-box">
          <div class="md-css-head">
            <span class="form-label">Custom CSS (saved locally)</span>
            <div class="md-css-presets">
              ${Object.entries(CUSTOM_CSS_PRESETS)
                .map(([k, v]) => `<button type="button" class="btn btn-xs" data-md-css-preset="${k}">${esc(v.label)}</button>`)
                .join('')}
              <button type="button" class="btn btn-xs" id="mdClearCssBtn">Clear</button>
            </div>
          </div>
          <textarea id="mdCustomCssArea" class="text-input font-mono" rows="3" placeholder="/* Optional custom CSS rules injected into exported HTML */">${esc(customCss)}</textarea>
        </div>

        <div class="md-html-split">
          <div class="md-html-pane">
            <div class="form-label">HTML Source</div>
            <pre class="rs-output-pre md-html-pre">${esc(exported)}</pre>
          </div>
          <div class="md-html-pane">
            <div class="form-label">Sandboxed Live Preview (${htmlPreviewWidth})</div>
            <div class="md-iframe-stage">
              <iframe class="md-preview-iframe" style="width:${htmlPreviewWidth}" sandbox="allow-same-origin" srcdoc="${esc(iframeDoc)}" title="Exported HTML preview"></iframe>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderMarkdownEditor(): void {
    const mount = $('#editor-content');
    if (!mount) return;

    const doc = activeDoc();
    const stats = computeMarkdownStats(doc.content);
    const hasJina = Boolean(state.jinaData?.content);
    const hasLlmSearch = Boolean(state.llmSearchResult?.sources?.length);

    mount.innerHTML = `
      <div class="md-wrap">
        <div class="rs-hero">
          <div>
            <div class="analyze-kicker">Standalone Writing Studio &middot; Local-First GFM Editor &amp; HTML Converter</div>
            <h1 class="rs-title">Markdown Editor</h1>
            <p class="rs-lead">Draft and clean GitHub Flavored Markdown with live split preview, version snapshots, HTML/CSS export and one-click semantic auditing.</p>
          </div>
          <div class="md-hero-actions">
            <button type="button" class="btn btn-sm btn-primary-action" id="mdAnalyseDraftBtn" title="Send rendered HTML of this draft into New Analysis">Analyse Draft in Studio</button>
          </div>
        </div>

        <section class="bento-card md-studio-card">
          <div class="md-topbar">
            <input type="text" id="mdDocNameInput" class="text-input md-doc-title-input" value="${esc(doc.name)}" aria-label="Document title" />
            <div class="seg" id="mdLayoutSeg" role="group" aria-label="Editor layout">
              <button type="button" data-md-layout="split" class="${layout === 'split' ? 'on' : ''}">Split</button>
              <button type="button" data-md-layout="editor" class="${layout === 'editor' ? 'on' : ''}">Editor</button>
              <button type="button" data-md-layout="preview" class="${layout === 'preview' ? 'on' : ''}">Preview</button>
              <button type="button" data-md-layout="html" class="${layout === 'html' ? 'on' : ''}">HTML Export</button>
            </div>
            <div class="seg" id="mdSideSeg" role="group" aria-label="Side panel">
              <button type="button" data-md-side="library" class="${sidePanel === 'library' ? 'on' : ''}">Library (${docs.length})</button>
              <button type="button" data-md-side="outline" class="${sidePanel === 'outline' ? 'on' : ''}">Outline</button>
              <button type="button" data-md-side="snapshots" class="${sidePanel === 'snapshots' ? 'on' : ''}">Snapshots (${doc.snapshots.length})</button>
            </div>
            <span class="spacer"></span>
            <label class="btn btn-xs cl-file-btn">
              Import File
              <input type="file" id="mdImportFile" accept=".md,.markdown,.txt,.html,.htm,.csv,.tsv" hidden />
            </label>
            <button type="button" class="btn btn-xs" id="mdCopyMdBtn">Copy .md</button>
            <button type="button" class="btn btn-xs" id="mdDlMdBtn">Download .md</button>
          </div>

          <div class="md-workspace-seed-row">
            <span class="samples-label">Import from workspace:</span>
            <button type="button" class="sample-pill" id="mdSeedJinaBtn"${hasJina ? '' : ' disabled title="Fetch Jina Markdown in Text Outline first"'}>Jina Markdown</button>
            <button type="button" class="sample-pill" id="mdSeedSearchBtn"${hasLlmSearch ? '' : ' disabled title="Run an LLM Search first"'}>LLM Search Sources</button>
            <span class="spacer"></span>
            <div class="md-stats-strip" id="mdStatsStrip">${renderStatsHtml(stats)}</div>
          </div>

          ${
            layout !== 'html'
              ? `
            <div class="md-fmt-bar">
              ${
                sidePanel === 'none'
                  ? `<button type="button" class="btn btn-xs btn-primary-action" id="mdReopenOutlineBtn" title="Show Document Outline panel">+ Show Outline</button>`
                  : ''
              }
              <button type="button" class="btn btn-xs" data-md-fmt="h1">H1</button>
              <button type="button" class="btn btn-xs" data-md-fmt="h2">H2</button>
              <button type="button" class="btn btn-xs" data-md-fmt="h3">H3</button>
              <button type="button" class="btn btn-xs" data-md-fmt="bold"><strong>B</strong></button>
              <button type="button" class="btn btn-xs" data-md-fmt="italic"><em>I</em></button>
              <button type="button" class="btn btn-xs" data-md-fmt="strike"><s>S</s></button>
              <button type="button" class="btn btn-xs" data-md-fmt="code">&lt;/&gt;</button>
              <button type="button" class="btn btn-xs" data-md-fmt="fence">Code Block</button>
              <button type="button" class="btn btn-xs" data-md-fmt="quote">Quote</button>
              <button type="button" class="btn btn-xs" data-md-fmt="ul">List</button>
              <button type="button" class="btn btn-xs" data-md-fmt="task">Task</button>
              <button type="button" class="btn btn-xs" data-md-fmt="link">Link</button>
              <button type="button" class="btn btn-xs" data-md-fmt="table">Table</button>
              <span class="spacer"></span>
              <select id="mdCleanupSel" class="select-input select-compact" aria-label="Cleanup and AI Prep">
                <option value="">Cleanup / AI Prep…</option>
                <option value="strip_images">Strip images</option>
                <option value="strip_links">Strip link URLs (keep text)</option>
                <option value="strip_emphasis">Strip bold / italic / strike</option>
                <option value="normalise_headings">Normalise heading hierarchy</option>
                <option value="collapse_blanks">Collapse blank lines</option>
              </select>
              <button type="button" class="btn btn-xs${showFindBar ? ' btn-primary-action' : ''}" id="mdToggleFindBtn">Find &amp; Replace</button>
            </div>
            ${
              showFindBar
                ? `
              <div class="md-find-bar">
                <input type="text" id="mdFindInput" class="text-input" placeholder="Find…" value="${esc(findText)}" />
                <input type="text" id="mdReplaceInput" class="text-input" placeholder="Replace with…" value="${esc(replaceText)}" />
                <button type="button" class="btn btn-xs" id="mdReplaceAllBtn">Replace All</button>
              </div>
            `
                : ''
            }
          `
              : ''
          }

          ${statusNotice ? `<div class="jina-notice-bar">${esc(statusNotice)}</div>` : ''}

          <div class="md-body-shell${sidePanel !== 'none' && layout !== 'html' ? ' has-side' : ''}">
            ${
              sidePanel !== 'none' && layout !== 'html'
                ? `
              <aside class="md-side-pane">
                <div class="md-side-head">
                  <strong class="small">${sidePanel === 'library' ? 'Document Library' : sidePanel === 'outline' ? 'Document Outline' : 'Version Snapshots'}</strong>
                  <button type="button" class="btn btn-xs" id="mdCloseSideBtn">&times;</button>
                </div>
                <div id="mdSideBody">${renderSidePanelBody(doc)}</div>
              </aside>
            `
                : ''
            }

            ${
              layout === 'html'
                ? renderHtmlStudio(doc)
                : `
              <div class="md-panes is-${layout}">
                ${
                  layout !== 'preview'
                    ? `<textarea id="mdEditorArea" class="text-input font-mono md-textarea" spellcheck="true" aria-label="Markdown editor">${esc(doc.content)}</textarea>`
                    : ''
                }
                ${
                  layout !== 'editor'
                    ? `<article id="mdPreviewPane" class="md-preview-pane">${renderMarkdownToHtml(doc.content)}</article>`
                    : ''
                }
              </div>
            `
            }
          </div>
        </section>
      </div>
    `;

    // Wire events
    $<HTMLInputElement>('#mdDocNameInput')?.addEventListener('input', (e) => {
      doc.name = (e.target as HTMLInputElement).value || 'Untitled Document';
      doc.updatedAt = new Date().toISOString();
      saveLibrary(docs);
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-md-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        layout = (btn.dataset.mdLayout as EditorLayoutMode) || 'split';
        statusNotice = '';
        renderMarkdownEditor();
      });
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-md-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = (btn.dataset.mdSide as SidePanelMode) || 'none';
        sidePanel = sidePanel === next ? 'none' : next;
        renderMarkdownEditor();
      });
    });
    $('#mdCloseSideBtn')?.addEventListener('click', () => {
      sidePanel = 'none';
      renderMarkdownEditor();
    });
    $('#mdReopenOutlineBtn')?.addEventListener('click', () => {
      sidePanel = 'outline';
      renderMarkdownEditor();
    });

    const ta = $<HTMLTextAreaElement>('#mdEditorArea');
    ta?.addEventListener('input', () => {
      updateActiveContent(ta.value, false);
    });

    mount.querySelectorAll<HTMLButtonElement>('[data-md-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = btn.dataset.mdFmt;
        if (op === 'h1') insertLinePrefix('# ');
        else if (op === 'h2') insertLinePrefix('## ');
        else if (op === 'h3') insertLinePrefix('### ');
        else if (op === 'bold') wrapSelection('**', '**', 'bold text');
        else if (op === 'italic') wrapSelection('*', '*', 'italic text');
        else if (op === 'strike') wrapSelection('~~', '~~', 'strikethrough');
        else if (op === 'code') wrapSelection('`', '`', 'code');
        else if (op === 'fence') wrapSelection('\n```ts\n', '\n```\n', '// code');
        else if (op === 'quote') insertLinePrefix('> ');
        else if (op === 'ul') insertLinePrefix('- ');
        else if (op === 'task') insertLinePrefix('- [ ] ');
        else if (op === 'link') wrapSelection('[', '](https://example.com)', 'link text');
        else if (op === 'table') {
          wrapSelection('\n| Column 1 | Column 2 | Column 3 |\n| :--- | :--- | :--- |\n| Value 1 | Value 2 | Value 3 |\n', '', '');
        }
      });
    });

    $<HTMLSelectElement>('#mdCleanupSel')?.addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      const op = sel.value as MarkdownCleanupOp | '';
      if (!op) return;
      saveSnapshot(`Before ${op}`);
      const cleaned = applyMarkdownCleanup(doc.content, op);
      sel.value = '';
      statusNotice = `Applied cleanup transform (${op}). Previous version saved to Snapshots.`;
      updateActiveContent(cleaned, true);
    });

    $('#mdToggleFindBtn')?.addEventListener('click', () => {
      showFindBar = !showFindBar;
      renderMarkdownEditor();
    });
    $<HTMLInputElement>('#mdFindInput')?.addEventListener('input', (e) => {
      findText = (e.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>('#mdReplaceInput')?.addEventListener('input', (e) => {
      replaceText = (e.target as HTMLInputElement).value;
    });
    $('#mdReplaceAllBtn')?.addEventListener('click', () => {
      if (!findText) return;
      const next = doc.content.split(findText).join(replaceText);
      statusNotice = `Replaced all occurrences of "${findText}".`;
      updateActiveContent(next, true);
    });

    // File importer (.md, .html, .csv, .tsv, .txt)
    $<HTMLInputElement>('#mdImportFile')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const raw = await file.text();
      const lower = file.name.toLowerCase();
      let converted = raw;
      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        converted = htmlToMarkdown(raw);
      } else if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
        converted = csvToMarkdownTable(raw);
      }
      const newDoc: MarkdownDoc = {
        id: `doc-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        content: converted,
        updatedAt: new Date().toISOString(),
        snapshots: [],
      };
      docs.unshift(newDoc);
      activeDocId = newDoc.id;
      saveLibrary(docs);
      statusNotice = `Imported ${file.name} into library.`;
      renderMarkdownEditor();
    });

    // Workspace bridges
    $('#mdSeedJinaBtn')?.addEventListener('click', () => {
      if (!state.jinaData?.content) return;
      saveSnapshot('Before Jina import');
      doc.name = state.jinaData.title || doc.name;
      statusNotice = `Imported Jina Markdown from ${state.jinaData.url}.`;
      updateActiveContent(state.jinaData.content, true);
    });

    $('#mdSeedSearchBtn')?.addEventListener('click', () => {
      const res = state.llmSearchResult;
      if (!res?.sources?.length) return;
      saveSnapshot('Before LLM Search import');
      const compiled = [
        `# Research Notes: ${res.query}`,
        ...res.sources
          .filter((s) => s.included)
          .map((s) => `\n## ${s.title}\n\nSource: ${s.url}\n\n${s.content}`),
      ].join('\n');
      doc.name = `Research: ${res.query}`;
      statusNotice = `Imported ${res.sources.filter((s) => s.included).length} LLM Search source(s).`;
      updateActiveContent(compiled, true);
    });

    $('#mdAnalyseDraftBtn')?.addEventListener('click', () => {
      const renderedHtml = buildHtmlExport(doc.content, {
        mode: 'full',
        baseTheme: 'none',
        codeTheme: 'one-dark',
        lineNumbers: false,
        customCss: '',
        title: doc.name,
      });
      const htmlEl = $<HTMLTextAreaElement>('#html');
      const htmlBox = $('#htmlBox');
      const urlEl = $<HTMLInputElement>('#url');
      if (urlEl) urlEl.value = '';
      if (htmlBox) htmlBox.hidden = false;
      if (htmlEl) htmlEl.value = renderedHtml;
      studio.setActiveNav('analyze');
      $<HTMLButtonElement>('#go')?.click();
    });

    // Copy & Download Markdown
    $('#mdCopyMdBtn')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(doc.content);
      const b = $('#mdCopyMdBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#mdCopyMdBtn');
          if (cur) cur.textContent = 'Copy .md';
        }, 1200);
      }
    });
    $('#mdDlMdBtn')?.addEventListener('click', () => {
      download(doc.content, `${slug(doc.name || 'document')}.md`, 'text/markdown;charset=utf-8');
    });

    // Library / Snapshots / Outline actions
    wireOutlineClicks();
    $('#mdNewDocBtn')?.addEventListener('click', () => {
      const created: MarkdownDoc = {
        id: `doc-${Date.now()}`,
        name: `Untitled Draft ${docs.length + 1}`,
        content: '# New Document\n\nStart writing…\n',
        updatedAt: new Date().toISOString(),
        snapshots: [],
      };
      docs.unshift(created);
      activeDocId = created.id;
      saveLibrary(docs);
      renderMarkdownEditor();
    });
    $('#mdBackupZipBtn')?.addEventListener('click', () => {
      const files: Array<{ name: string; data: string }> = [
        { name: 'library.json', data: JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), docs }, null, 2) },
        ...docs.map((d) => ({ name: `documents/${slug(d.name || d.id)}.md`, data: d.content })),
      ];
      const zip = createZip(files);
      const blob = new Blob([zip], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `markdown-library-backup-${Date.now()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-md-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDocId = btn.dataset.mdPick || docs[0].id;
        diffSnapshotId = null;
        renderMarkdownEditor();
      });
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-md-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (docs.length <= 1) return;
        docs = docs.filter((d) => d.id !== btn.dataset.mdDel);
        activeDocId = docs[0].id;
        saveLibrary(docs);
        renderMarkdownEditor();
      });
    });

    $('#mdSaveSnapBtn')?.addEventListener('click', () => saveSnapshot('Manual snapshot'));
    mount.querySelectorAll<HTMLButtonElement>('[data-md-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        diffSnapshotId = btn.dataset.mdDiff || null;
        renderMarkdownEditor();
      });
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-md-restore]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = doc.snapshots.find((s) => s.id === btn.dataset.mdRestore);
        if (!hit) return;
        statusNotice = `Restored snapshot (${hit.reason}).`;
        updateActiveContent(hit.content, true);
      });
    });

    // HTML Studio controls
    $<HTMLSelectElement>('#mdHtmlModeSel')?.addEventListener('change', (e) => {
      htmlMode = (e.target as HTMLSelectElement).value === 'fragment' ? 'fragment' : 'full';
      renderMarkdownEditor();
    });
    $<HTMLSelectElement>('#mdHtmlBaseSel')?.addEventListener('change', (e) => {
      htmlBaseTheme = (e.target as HTMLSelectElement).value as HtmlExportTheme;
      renderMarkdownEditor();
    });
    $<HTMLSelectElement>('#mdHtmlCodeSel')?.addEventListener('change', (e) => {
      htmlCodeTheme = (e.target as HTMLSelectElement).value as HtmlCodeTheme;
      renderMarkdownEditor();
    });
    $<HTMLInputElement>('#mdHtmlLnCheck')?.addEventListener('change', (e) => {
      htmlLineNumbers = (e.target as HTMLInputElement).checked;
      renderMarkdownEditor();
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-md-vp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        htmlPreviewWidth = (btn.dataset.mdVp as HtmlPreviewWidth) || '100%';
        renderMarkdownEditor();
      });
    });
    $<HTMLTextAreaElement>('#mdCustomCssArea')?.addEventListener('change', (e) => {
      customCss = (e.target as HTMLTextAreaElement).value;
      window.localStorage?.setItem(CUSTOM_CSS_KEY, customCss);
      renderMarkdownEditor();
    });
    mount.querySelectorAll<HTMLButtonElement>('[data-md-css-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.mdCssPreset || '';
        if (CUSTOM_CSS_PRESETS[key]) {
          customCss = CUSTOM_CSS_PRESETS[key].css;
          window.localStorage?.setItem(CUSTOM_CSS_KEY, customCss);
          renderMarkdownEditor();
        }
      });
    });
    $('#mdClearCssBtn')?.addEventListener('click', () => {
      customCss = '';
      window.localStorage?.setItem(CUSTOM_CSS_KEY, '');
      renderMarkdownEditor();
    });
    $('#mdCopyHtmlSrcBtn')?.addEventListener('click', async () => {
      const out = buildHtmlExport(doc.content, {
        mode: htmlMode,
        baseTheme: htmlBaseTheme,
        codeTheme: htmlCodeTheme,
        lineNumbers: htmlLineNumbers,
        customCss,
        title: doc.name,
      });
      await navigator.clipboard.writeText(out);
      const b = $('#mdCopyHtmlSrcBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#mdCopyHtmlSrcBtn');
          if (cur) cur.textContent = 'Copy HTML';
        }, 1200);
      }
    });
    $('#mdDlHtmlBtn')?.addEventListener('click', () => {
      const out = buildHtmlExport(doc.content, {
        mode: htmlMode,
        baseTheme: htmlBaseTheme,
        codeTheme: htmlCodeTheme,
        lineNumbers: htmlLineNumbers,
        customCss,
        title: doc.name,
      });
      download(out, `${slug(doc.name || 'document')}.html`, 'text/html;charset=utf-8');
    });
  }

  return { renderMarkdownEditor };
}
