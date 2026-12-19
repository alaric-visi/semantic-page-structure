import type { SectionEntry } from '../lib/types';
import { JSONGrid } from '../lib/json-grid';
import { getJinaConfig } from '../lib/api-keys';
import {
  fetchJinaExtract,
  formatJinaText,
  packChunks,
  toChunksJsonl,
  type JinaEngine,
  type JinaWrapperMode,
} from '../lib/jina-service';
import { isHttpUrl } from '../lib/url';
import { download, slug } from './utils';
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
import type { Studio } from './context';

export function createTextView(studio: Studio) {
  const { $, $$, esc, fmt, state } = studio;

  // ------------------------------------------------------------------ Text Outline View
  function buildText(): string {
    const d = state.data;
    if (!d) return '';
    const m = d.meta;
    const L: string[] = [];
    const rule = '='.repeat(72);
    L.push(
      'PAGE STRUCTURE',
      rule,
      `Page:        ${m.title}`,
      `URL:         ${d.url}`,
      `Analysed:    ${d.analyzed_at}`,
      `Main topic:  ${d.main_topic?.keyword || '–'}`,
      `Body copy:   ${fmt(m.word_count)} words · ${d.sections.filter((s) => s.level > 0).length} sections · ${d.keywords.length} keywords`,
      ''
    );
    L.push('TOP KEYWORDS (relevance 0-100)', '-'.repeat(72));
    d.keywords
      .slice(0, 25)
      .forEach((k) =>
        L.push(
          `  ${String(k.relevance).padStart(5)}  ${k.keyword.padEnd(38)} ${k.tier}`
        )
      );
    L.push(
      '',
      'TOPIC CLUSTERS',
      '-'.repeat(72),
      `${d.main_topic?.keyword || '–'}  [main topic]`
    );
    d.clusters.forEach((c, i) => {
      const last = i === d.clusters.length - 1;
      L.push(
        `${last ? '└──' : '├──'} ${c.label}  (${c.keywords.length} terms, strength ${c.strength})`
      );
      const ks = c.keywords
        .slice(0, c.id === 'c_other' ? 12 : 20)
        .map((id) => state.kwById[id])
        .filter(Boolean);
      ks.forEach((k, j) =>
        L.push(
          `${last ? '    ' : '│   '}${j === ks.length - 1 ? '└──' : '├──'} ${k.keyword} [${k.relevance}]`
        )
      );
      if (c.keywords.length > ks.length) {
        L.push(
          `${last ? '    ' : '│   '}    … ${c.keywords.length - ks.length} more`
        );
      }
    });
    L.push(
      '',
      'HEADING HIERARCHY  (heading → heading keywords → supporting copy keywords)',
      '-'.repeat(72)
    );
    const walk = (s: SectionEntry, depth: number) => {
      const ind = '    '.repeat(depth);
      if (s.level === 0) {
        L.push(
          `PAGE  ${s.heading}`,
          `  title keywords: ${s.heading_keywords.map((h) => h.keyword).join(', ') || '—'}`
        );
      } else {
        L.push(
          `${ind}${s.tag.toUpperCase()}  ${s.heading}${s.alignment != null ? `   [${s.alignment_label} support ${s.alignment}/100, ${s.cumulative_word_count} words]` : ''}`
        );
        L.push(
          `${ind}    heading keywords: ${s.heading_keywords.map((h) => `${h.keyword} (${h.copy_mentions}× in copy)`).join(', ') || '— none —'}`
        );
        L.push(
          `${ind}    supported by:     ${s.supporting_keywords.slice(0, 8).map((h) => `${h.keyword} (${h.mentions}×)`).join(', ') || '— no copy —'}`
        );
      }
      s.children
        .map((c) => state.secById[c])
        .filter(Boolean)
        .forEach((c) => walk(c, s.level === 0 ? 0 : depth + 1));
    };
    const rootSec = d.sections.find((s) => s.level === 0);
    if (rootSec) walk(rootSec, 0);
    if (d.issues.length) {
      L.push('', 'ISSUES', '-'.repeat(72));
      d.issues.forEach((i) =>
        L.push(`  [${i.severity.toUpperCase()}] ${i.message}`)
      );
    }
    return L.join('\n');
  }

  function buildTextJsonPayload(): JsonValue | null {
    const d = state.data;
    if (!d) return null;
    const m = d.meta;

    const buildSectionNode = (s: SectionEntry): { [key: string]: JsonValue } => ({
      id: s.id,
      tag: s.level === 0 ? 'PAGE' : s.tag.toUpperCase(),
      level: s.level,
      heading: s.heading,
      word_count: s.word_count,
      cumulative_word_count: s.cumulative_word_count,
      alignment: s.alignment,
      alignment_label: s.alignment_label,
      heading_keywords: s.heading_keywords.map((h) => ({
        keyword: h.keyword,
        relevance: h.relevance,
        copy_mentions: h.copy_mentions,
      })),
      supporting_keywords: s.supporting_keywords.slice(0, 8).map((h) => ({
        keyword: h.keyword,
        mentions: h.mentions,
        support: h.support,
        relevance: h.relevance,
      })),
      children: s.children
        .map((cid) => state.secById[cid])
        .filter(Boolean)
        .map(buildSectionNode),
    });

    const rootSec = d.sections.find((s) => s.level === 0);

    return {
      page: {
        title: m.title,
        url: d.url,
        analyzed_at: d.analyzed_at,
        main_topic: d.main_topic?.keyword || null,
        word_count: m.word_count,
        section_count: d.sections.filter((s) => s.level > 0).length,
        keyword_count: d.keywords.length,
      },
      top_keywords: d.keywords.slice(0, 25).map((k) => {
        const entry: { [key: string]: JsonValue } = {
          keyword: k.keyword,
          relevance: k.relevance,
          tier: k.tier,
          cluster: k.cluster || null,
          frequency: k.frequency,
          density: k.density,
        };
        if (k.search_volume != null) {
          entry.bing_search_volume = k.search_volume;
          entry.bing_source = 'Microsoft Bing API';
        }
        if (k.seodata_volume != null) {
          entry.seodata_volume = k.seodata_volume;
          entry.seodata_cpc_usd = k.seodata_cpc ?? null;
          entry.seodata_competition = k.seodata_competition ?? null;
          entry.seodata_source = 'seodata.dev API';
        }
        return entry;
      }),
      topic_clusters: d.clusters.map((c) => ({
        id: c.id,
        label: c.label,
        strength: c.strength,
        keyword_count: c.keywords.length,
        keywords: c.keywords
          .slice(0, c.id === 'c_other' ? 12 : 20)
          .map((id) => state.kwById[id])
          .filter(Boolean)
          .map((k) => ({ keyword: k.keyword, relevance: k.relevance })),
      })),
      heading_hierarchy: rootSec ? buildSectionNode(rootSec) : null,
      issues: d.issues.map((i) => ({
        severity: i.severity,
        message: i.message,
      })),
    };
  }

  function buildTextJson(): string {
    const payload = buildTextJsonPayload();
    return payload ? JSON.stringify(payload, null, 2) : '';
  }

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

  const jinaSubToolbar = $('#jinaSubToolbar');
  const jinaWrap = $('#jinaWrap');
  const jinaMetaBar = $('#jinaMetaBar');
  const jinaNoticeBar = $('#jinaNoticeBar');
  const jinaPreOut = $('#jinaPreOut');
  const jinaChunksWrap = $('#jinaChunksWrap');
  const jinaLinksWrap = $('#jinaLinksWrap');
  const jinaFetchBtn = $<HTMLButtonElement>('#jinaFetchBtn');
  const jinaDemoBtn = $<HTMLButtonElement>('#jinaDemoBtn');
  const jinaRunEngineSel = $<HTMLSelectElement>('#jinaRunEngineSel');
  const jinaTargetSelInput = $<HTMLInputElement>('#jinaTargetSelInput');
  const jinaRemoveSelInput = $<HTMLInputElement>('#jinaRemoveSelInput');
  const jinaStripOverlayInput = $<HTMLInputElement>('#jinaStripOverlayInput');
  const jinaChunkTokensLabel = $('#jinaChunkTokensLabel');
  const jinaChunkTokensInput = $<HTMLInputElement>('#jinaChunkTokensInput');

  function currentJinaOutput(): { text: string; ext: string; mime: string } {
    const res = state.jinaData;
    if (!res) return { text: '', ext: 'md', mime: 'text/markdown;charset=utf-8' };
    const mode = state.jinaWrapper;
    if (mode === 'chunks') {
      const chunks = packChunks(res.content, state.jinaChunkTokens);
      return {
        text: toChunksJsonl(chunks, res.url, res.title),
        ext: 'jsonl',
        mime: 'application/x-ndjson;charset=utf-8',
      };
    }
    if (mode === 'links') {
      return {
        text: JSON.stringify({ url: res.url, links: res.links, images: res.images }, null, 2),
        ext: 'json',
        mime: 'application/json;charset=utf-8',
      };
    }
    return {
      text: formatJinaText(res, mode),
      ext: mode === 'document' ? 'xml' : 'md',
      mime: mode === 'document' ? 'application/xml;charset=utf-8' : 'text/markdown;charset=utf-8',
    };
  }

  function currentOutlineText(): string {
    if (state.textFormat === 'jina') return currentJinaOutput().text;
    return state.textFormat === 'json' ? buildTextJson() : buildText();
  }

  const jsonSubToolbar = $('#jsonSubToolbar');
  const jsonGridControls = $('#jsonGridControls');
  const jsonGridWrap = $('#jsonGridWrap');
  const jsonGridMount = $('#jsonGridMount');
  const jgSearchInput = $<HTMLInputElement>('#jgSearchInput');
  const jgSearchCount = $('#jgSearchCount');
  const jgSearchPrev = $<HTMLButtonElement>('#jgSearchPrev');
  const jgSearchNext = $<HTMLButtonElement>('#jgSearchNext');
  const jgExpandAll = $<HTMLButtonElement>('#jgExpandAll');
  const jgCollapseAll = $<HTMLButtonElement>('#jgCollapseAll');
  const jgOpenDepth = $<HTMLButtonElement>('#jgOpenDepth');
  const jgPathFormatSel = $<HTMLSelectElement>('#jgPathFormatSel');
  const jgSelectedPathEl = $('#jgSelectedPath');
  const jgCopyPathBtn = $<HTMLButtonElement>('#jgCopyPath');
  const jgCopyValBtn = $<HTMLButtonElement>('#jgCopyVal');
  const jgExportSelectedCsvBtn = $<HTMLButtonElement>('#jgExportSelectedCsv');

  function updateJgPathBar(): void {
    const path = state.jgSelectedPath;
    const payload = buildTextJsonPayload();
    if (!jgSelectedPathEl || !jgCopyPathBtn || !jgCopyValBtn || !jgExportSelectedCsvBtn) {
      return;
    }
    if (!path || !payload) {
      jgSelectedPathEl.textContent =
        'Click any key, index or value in the grid to inspect its path…';
      jgSelectedPathEl.classList.add('muted');
      jgCopyPathBtn.disabled = true;
      jgCopyValBtn.disabled = true;
      jgExportSelectedCsvBtn.hidden = true;
      return;
    }
    jgSelectedPathEl.textContent = formatPath(path, state.jgPathFormat);
    jgSelectedPathEl.classList.remove('muted');
    jgCopyPathBtn.disabled = false;
    jgCopyValBtn.disabled = false;
    const val = getAtPath(payload, path);
    jgExportSelectedCsvBtn.hidden = !(Array.isArray(val) && val.length > 0);
  }

  function exportJsonPathCsv(path: JsonPath): void {
    const payload = buildTextJsonPayload();
    if (!payload) return;
    const target = getAtPath(payload, path);
    if (!Array.isArray(target) || target.length === 0) return;
    const suffix = path.length ? `-${String(path[path.length - 1])}` : '';
    download(
      jgToCsv(target as JsonArray),
      `${slug(state.data?.url)}${suffix}.csv`,
      'text/csv'
    );
  }

  const jsonGridInstance = jsonGridMount
    ? new JSONGrid(jsonGridMount, {
        onSelect: (path) => {
          state.jgSelectedPath = path;
          updateJgPathBar();
        },
        onExportCsv: (path) => {
          exportJsonPathCsv(path);
        },
      })
    : null;

  function applyJsonGridSearch(stepDelta = 0): void {
    if (!jsonGridInstance) return;
    const payload = buildTextJsonPayload();
    const q = (jgSearchInput?.value || '').trim();
    if (!payload || !q) {
      state.jgMatches = [];
      state.jgMatchIdx = -1;
      jsonGridInstance.setMatches([]);
      jsonGridInstance.setActiveMatch(null);
      if (jgSearchCount) jgSearchCount.textContent = '';
      return;
    }
    if (stepDelta === 0) {
      const { matches, truncated } = findMatches(payload, q, 500);
      state.jgMatches = matches;
      state.jgMatchIdx = matches.length > 0 ? 0 : -1;
      jsonGridInstance.setMatches(matches);
      if (jgSearchCount) {
        jgSearchCount.textContent = matches.length
          ? `1/${matches.length}${truncated ? '+' : ''}`
          : '0/0';
      }
    } else if (state.jgMatches.length > 0) {
      state.jgMatchIdx =
        (state.jgMatchIdx + stepDelta + state.jgMatches.length) %
        state.jgMatches.length;
      if (jgSearchCount) {
        jgSearchCount.textContent = `${state.jgMatchIdx + 1}/${state.jgMatches.length}`;
      }
    }

    const active =
      state.jgMatchIdx >= 0 ? state.jgMatches[state.jgMatchIdx] : null;
    jsonGridInstance.setActiveMatch(active);
    if (active) {
      const elNode = jsonGridInstance.reveal(active.path, active.kind);
      elNode?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  jgSearchInput?.addEventListener('input', () => applyJsonGridSearch(0));
  jgSearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyJsonGridSearch(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      if (jgSearchInput) jgSearchInput.value = '';
      applyJsonGridSearch(0);
    }
  });
  jgSearchPrev?.addEventListener('click', () => applyJsonGridSearch(-1));
  jgSearchNext?.addEventListener('click', () => applyJsonGridSearch(1));
  jgExpandAll?.addEventListener('click', () => {
    jsonGridInstance?.expandAll();
  });
  jgCollapseAll?.addEventListener('click', () => {
    jsonGridInstance?.collapseAll();
  });
  jgOpenDepth?.addEventListener('click', () => {
    jsonGridInstance?.expandToDepth(2);
  });

  jgPathFormatSel?.addEventListener('change', () => {
    state.jgPathFormat = (jgPathFormatSel.value as PathFormat) || 'js';
    updateJgPathBar();
  });

  jgCopyPathBtn?.addEventListener('click', async () => {
    if (!state.jgSelectedPath) return;
    await navigator.clipboard.writeText(
      formatPath(state.jgSelectedPath, state.jgPathFormat)
    );
    const prev = jgCopyPathBtn.textContent;
    jgCopyPathBtn.textContent = 'Copied ✓';
    setTimeout(() => {
      jgCopyPathBtn.textContent = prev || 'Copy path';
    }, 1200);
  });

  jgCopyValBtn?.addEventListener('click', async () => {
    const payload = buildTextJsonPayload();
    if (!state.jgSelectedPath || !payload) return;
    const val = getAtPath(payload, state.jgSelectedPath);
    if (val === undefined) return;
    const text = isContainer(val) ? stringifyJson(val, 2) : primitiveText(val);
    await navigator.clipboard.writeText(text);
    const prev = jgCopyValBtn.textContent;
    jgCopyValBtn.textContent = 'Copied ✓';
    setTimeout(() => {
      jgCopyValBtn.textContent = prev || 'Copy value';
    }, 1200);
  });

  jgExportSelectedCsvBtn?.addEventListener('click', () => {
    if (state.jgSelectedPath) {
      exportJsonPathCsv(state.jgSelectedPath);
    }
  });

  async function runJinaExtraction(): Promise<void> {
    if (!state.data) return;
    const cfg = getJinaConfig();
    if (!cfg?.key) {
      state.jinaError = 'Connect a Jina AI Reader API key in Integrations to fetch live URLs or pasted HTML via r.jina.ai.';
      renderText();
      return;
    }

    const url = isHttpUrl(state.data.url) ? state.data.url : '';
    const htmlInput = $<HTMLTextAreaElement>('#html')?.value.trim() || '';
    if (!url && !htmlInput) {
      state.jinaError = 'No public HTTP URL or pasted HTML is available for live Jina extraction. Try Sample Output instead.';
      renderText();
      return;
    }

    state.jinaLoading = true;
    state.jinaError = null;
    renderText();

    try {
      const engine = (jinaRunEngineSel?.value as JinaEngine) || cfg.engine || 'auto';
      const extracted = await fetchJinaExtract({
        url,
        html: url ? '' : htmlInput,
        config: cfg,
        options: {
          engine,
          returnFormat: cfg.returnFormat || 'markdown',
          targetSelector: jinaTargetSelInput?.value.trim() || undefined,
          removeSelector: jinaRemoveSelInput?.value.trim() || undefined,
          removeOverlay: Boolean(jinaStripOverlayInput?.checked),
        },
      });
      state.jinaData = extracted;
      state.jinaError = null;
    } catch (err) {
      state.jinaError = err instanceof Error ? err.message : String(err);
    } finally {
      state.jinaLoading = false;
      renderText();
    }
  }

  /** Tokenises JSON with PrismJS-style spans and line numbers for readable Chunks display. */
  function highlightPrismJsonLines(prettyJson: string): string {
    const highlighted = esc(prettyJson).replace(
      /(&quot;(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|[{}\[\],:])/g,
      (match) => {
        if (/^[{}\[\],:]$/.test(match)) {
          return `<span class="prism-tok-punct">${match}</span>`;
        }
        if (match.startsWith('&quot;')) {
          return match.endsWith(':')
            ? `<span class="prism-tok-prop">${match.slice(0, -1)}</span><span class="prism-tok-punct">:</span>`
            : `<span class="prism-tok-str">${match}</span>`;
        }
        if (match === 'true' || match === 'false') {
          return `<span class="prism-tok-bool">${match}</span>`;
        }
        if (match === 'null') {
          return `<span class="prism-tok-null">${match}</span>`;
        }
        return `<span class="prism-tok-num">${match}</span>`;
      }
    );
    return highlighted
      .split('\n')
      .map(
        (line, idx) =>
          `<div class="prism-line"><span class="prism-ln" aria-hidden="true">${idx + 1}</span><span class="prism-code">${line || ' '}</span></div>`
      )
      .join('');
  }

  function renderJinaChunksPanel(resNonNull: NonNullable<typeof state.jinaData>): string {
    const chunks = packChunks(resNonNull.content, state.jinaChunkTokens);
    if (!chunks.length) {
      return '<div class="jina-notice-bar">No text chunks available for this document.</div>';
    }
    return chunks
      .map((chunk, i) => {
        const record = {
          id: `${resNonNull.title || resNonNull.url}#chunk-${chunk.index + 1}`,
          url: resNonNull.url,
          title: resNonNull.title,
          chunk_index: chunk.index,
          heading: chunk.heading,
          tokens: chunk.tokens,
          text: chunk.text,
        };
        const pretty = JSON.stringify(record, null, 2);
        return `
          <article class="jina-chunk-card">
            <header class="jina-chunk-head">
              <div class="jina-chunk-title-row">
                <span class="jina-chunk-badge">Chunk ${i + 1} of ${chunks.length}</span>
                <strong class="jina-chunk-heading">${esc(chunk.heading)}</strong>
              </div>
              <div class="jina-chunk-stats">
                <span class="jina-meta-chip">${fmt(chunk.tokens)} tokens</span>
                <span class="jina-meta-chip">${fmt(chunk.chars)} chars</span>
                <button type="button" class="btn btn-xs jina-copy-chunk-btn" data-chunk-idx="${i}">Copy JSONL line</button>
              </div>
            </header>
            <div class="prism-json-block" role="region" aria-label="Chunk ${i + 1} JSON payload">${highlightPrismJsonLines(pretty)}</div>
          </article>
        `;
      })
      .join('');
  }

  function renderJinaLinksPanel(resNonNull: NonNullable<typeof state.jinaData>): string {
    const linkRows = resNonNull.links.length
      ? resNonNull.links
          .slice(0, 120)
          .map(
            (l) => `
              <tr>
                <td>${esc(l.text || 'Link')}</td>
                <td class="mono small">${
                  isHttpUrl(l.url)
                    ? `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" class="link-external">${esc(l.url)}</a>`
                    : esc(l.url)
                }</td>
              </tr>`
          )
          .join('')
      : `<tr><td colspan="2" class="muted">No links summarised for this document.</td></tr>`;

    const imageRows = resNonNull.images.length
      ? resNonNull.images
          .slice(0, 80)
          .map(
            (img) => `
              <tr>
                <td>${esc(img.alt || '—')}</td>
                <td class="mono small">${
                  isHttpUrl(img.url)
                    ? `<a href="${esc(img.url)}" target="_blank" rel="noopener noreferrer" class="link-external">${esc(img.url)}</a>`
                    : esc(img.url)
                }</td>
              </tr>`
          )
          .join('')
      : `<tr><td colspan="2" class="muted">No images summarised for this document.</td></tr>`;

    return `
      <div class="jina-links-grid">
        <div class="jina-links-card">
          <h4>Links Summary (${resNonNull.links.length})</h4>
          <div class="jina-table-scroll">
            <table class="jina-summary-table">
              <thead><tr><th>Anchor / Label</th><th>Target URL</th></tr></thead>
              <tbody>${linkRows}</tbody>
            </table>
          </div>
        </div>
        <div class="jina-links-card">
          <h4>Images Summary (${resNonNull.images.length})</h4>
          <div class="jina-table-scroll">
            <table class="jina-summary-table">
              <thead><tr><th>Alt Text</th><th>Image URL</th></tr></thead>
              <tbody>${imageRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderJinaPanel(): void {
    const cfg = getJinaConfig();
    if (jinaFetchBtn) {
      jinaFetchBtn.disabled = state.jinaLoading;
      jinaFetchBtn.textContent = state.jinaLoading
        ? 'Fetching via Jina…'
        : state.jinaData && !state.jinaData.isMock
          ? 'Refresh via Jina'
          : 'Fetch via Jina';
    }
    if (jinaChunkTokensLabel) {
      jinaChunkTokensLabel.hidden = state.jinaWrapper !== 'chunks';
    }
    $$<HTMLButtonElement>('#jinaWrapperSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === state.jinaWrapper);
    });

    if (jinaNoticeBar) {
      if (state.jinaError) {
        jinaNoticeBar.hidden = false;
        jinaNoticeBar.className = 'jina-notice-bar is-error';
        jinaNoticeBar.innerHTML =
          `<span>${esc(state.jinaError)}</span>` +
          (!cfg?.key
            ? ` <button type="button" class="btn btn-xs" id="jinaOpenKeysBtn">Open Integrations</button>`
            : '');
        $('#jinaOpenKeysBtn')?.addEventListener('click', () => studio.openApiKeysPage());
      } else if (!state.jinaData && !state.jinaLoading) {
        jinaNoticeBar.hidden = false;
        jinaNoticeBar.className = 'jina-notice-bar';
        jinaNoticeBar.innerHTML = cfg?.key
          ? `<span>Click <strong>Fetch via Jina</strong> to extract clean LLM-ready Markdown, YAML frontmatter, chunks and link summaries for this URL via <code>r.jina.ai</code>.</span>`
          : `<span>Connect a Jina AI key in <button type="button" class="btn-link-subtle" id="jinaOpenKeysInline">Integrations</button> for live extraction, or click <strong>Sample Output</strong> to explore Markdown, Chunks and Link views offline.</span>`;
        $('#jinaOpenKeysInline')?.addEventListener('click', () => studio.openApiKeysPage());
      } else {
        jinaNoticeBar.hidden = true;
      }
    }

    const res = state.jinaData;
    if (jinaMetaBar) {
      if (res) {
        const chunks = packChunks(res.content, state.jinaChunkTokens);
        jinaMetaBar.hidden = false;
        jinaMetaBar.innerHTML = `
          <span class="jina-meta-title">${esc(res.title)}</span>
          <span class="jina-meta-chip">${fmt(res.tokens ?? 0)} tokens</span>
          <span class="jina-meta-chip">${chunks.length} chunks</span>
          <span class="jina-meta-chip">${res.links.length} links · ${res.images.length} images</span>
          <span class="jina-meta-chip">${res.isMock ? 'Offline Sample Fixture' : esc(res.citation)}</span>
        `;
      } else {
        jinaMetaBar.hidden = true;
      }
    }

    if (!res) {
      if (jinaPreOut) jinaPreOut.hidden = true;
      if (jinaChunksWrap) jinaChunksWrap.hidden = true;
      if (jinaLinksWrap) jinaLinksWrap.hidden = true;
      return;
    }

    if (state.jinaWrapper === 'links') {
      if (jinaPreOut) jinaPreOut.hidden = true;
      if (jinaChunksWrap) jinaChunksWrap.hidden = true;
      if (jinaLinksWrap) {
        jinaLinksWrap.hidden = false;
        jinaLinksWrap.innerHTML = renderJinaLinksPanel(res);
      }
    } else if (state.jinaWrapper === 'chunks') {
      if (jinaPreOut) jinaPreOut.hidden = true;
      if (jinaLinksWrap) jinaLinksWrap.hidden = true;
      if (jinaChunksWrap) {
        jinaChunksWrap.hidden = false;
        jinaChunksWrap.innerHTML = renderJinaChunksPanel(res);
        jinaChunksWrap.querySelectorAll<HTMLButtonElement>('[data-chunk-idx]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const idx = Number(btn.dataset.chunkIdx);
            const chunks = packChunks(res.content, state.jinaChunkTokens);
            const target = chunks[idx];
            if (!target) return;
            const line = toChunksJsonl([target], res.url, res.title);
            await navigator.clipboard.writeText(line);
            const prev = btn.textContent;
            btn.textContent = 'Copied ✓';
            setTimeout(() => {
              btn.textContent = prev || 'Copy JSONL line';
            }, 1200);
          });
        });
      }
    } else {
      if (jinaChunksWrap) jinaChunksWrap.hidden = true;
      if (jinaLinksWrap) jinaLinksWrap.hidden = true;
      if (jinaPreOut) {
        jinaPreOut.hidden = false;
        jinaPreOut.textContent = currentJinaOutput().text;
      }
    }
  }

  function renderText(): void {
    const out = $('#textOut');
    const dlBtn = $<HTMLButtonElement>('#dlTxt');
    const hintEl = $('#textFormatHint');
    const isJson = state.textFormat === 'json';
    const isJina = state.textFormat === 'jina';
    const isGrid = isJson && state.jsonViewMode === 'grid';

    if (dlBtn) {
      if (isJina) {
        const { ext } = currentJinaOutput();
        dlBtn.textContent = `Download .${ext}`;
        dlBtn.disabled = !state.jinaData;
      } else {
        dlBtn.disabled = false;
        dlBtn.textContent = isJson ? 'Download .json' : 'Download .txt';
      }
    }
    if (hintEl) {
      hintEl.textContent = isJina
        ? 'Jina AI Reader (r.jina.ai) Markdown, LLM frontmatter, token chunks and link summaries.'
        : !isJson
          ? 'Plain-text topical outline. Paste it into a content brief, specification or ticket.'
          : isGrid
            ? 'Interactive JSON Grid View with sortable array tables, search, path copy and CSV export.'
            : 'Structured JSON outline of keywords, clusters, heading hierarchy and issues.';
    }
    $$<HTMLButtonElement>('#textFormatSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === state.textFormat);
    });
    $$<HTMLButtonElement>('#jsonViewModeSeg button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === state.jsonViewMode);
    });

    if (jsonSubToolbar) jsonSubToolbar.hidden = !isJson;
    if (jsonGridControls) jsonGridControls.hidden = !isGrid;
    if (jinaSubToolbar) jinaSubToolbar.hidden = !isJina;
    if (jinaWrap) jinaWrap.hidden = !isJina;
    if (out) out.hidden = isGrid || isJina;
    if (jsonGridWrap) jsonGridWrap.hidden = !isGrid;

    if (isJina) {
      renderJinaPanel();
      return;
    }

    if (isGrid) {
      const payload = buildTextJsonPayload();
      if (jsonGridInstance) {
        if (payload) {
          jsonGridInstance.setData(payload, { preserveState: true });
          if (jgSearchInput?.value.trim()) applyJsonGridSearch(0);
        } else {
          jsonGridInstance.clear();
        }
      }
      updateJgPathBar();
      return;
    }

    if (!out) return;
    if (isJson) {
      out.innerHTML = highlightJsonHtml(buildTextJson());
    } else {
      out.textContent = buildText();
    }
  }

  $$<HTMLButtonElement>('#textFormatSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.v;
      state.textFormat = v === 'json' || v === 'jina' ? v : 'text';
      if (v === 'jina' && !state.jinaData && !state.jinaLoading && getJinaConfig()?.key) {
        void runJinaExtraction();
        return;
      }
      renderText();
    });
  });

  $$<HTMLButtonElement>('#jinaWrapperSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.v as JinaWrapperMode | undefined;
      if (v) {
        state.jinaWrapper = v;
        renderText();
      }
    });
  });

  jinaFetchBtn?.addEventListener('click', () => {
    void runJinaExtraction();
  });

  jinaDemoBtn?.addEventListener('click', async () => {
    const { getTestJinaData } = await import('../lib/test-data');
    state.jinaData = getTestJinaData(state.data?.url);
    state.jinaError = null;
    renderText();
  });

  jinaChunkTokensInput?.addEventListener('input', () => {
    const val = Number(jinaChunkTokensInput.value);
    if (Number.isFinite(val) && val >= 80 && val <= 4000) {
      state.jinaChunkTokens = Math.round(val);
      if (state.textFormat === 'jina' && state.jinaWrapper === 'chunks') {
        renderJinaPanel();
      }
    }
  });

  $$<HTMLButtonElement>('#jsonViewModeSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.jsonViewMode = btn.dataset.v === 'grid' ? 'grid' : 'raw';
      renderText();
    });
  });

  const copyTxtBtn = $<HTMLButtonElement>('#copyTxt');
  copyTxtBtn?.addEventListener('click', async () => {
    const content = currentOutlineText();
    if (!content) return;
    await navigator.clipboard.writeText(content);
    copyTxtBtn.textContent = 'Copied';
    setTimeout(() => {
      copyTxtBtn.textContent = 'Copy';
    }, 1200);
  });

  $('#dlTxt')?.addEventListener('click', () => {
    if (state.textFormat === 'jina') {
      const out = currentJinaOutput();
      if (!out.text) return;
      download(
        out.text,
        `${slug(state.data?.url)}-jina.${out.ext}`,
        out.mime
      );
      return;
    }
    const isJson = state.textFormat === 'json';
    download(
      currentOutlineText(),
      isJson
        ? `${slug(state.data?.url)}-page-structure.json`
        : `${slug(state.data?.url)}-page-structure.txt`,
      isJson ? 'application/json' : 'text/plain'
    );
  });

  return { renderText };
}
