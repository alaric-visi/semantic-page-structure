import type { SectionEntry } from '../lib/types';
import { JSONGrid } from '../lib/json-grid';
import { getJinaConfig, getLlmConfig } from '../lib/api-keys';
import {
  analyseJinaQuality,
  collapseRows,
  createZip,
  diffLines,
  extractBatchUrls,
} from '../lib/fetch-studio-helpers';
import {
  buildDemoLlmResponse,
  composePrompt,
  countLlmTokens,
  getPromptTemplate,
  LLM_PROVIDER_IDS,
  LLM_PROVIDERS,
  PROMPT_TEMPLATES,
  runLlmPrompt,
  type LlmProviderId,
  type LlmRunResponse,
  type PromptTemplateId,
} from '../lib/llm-service';
import {
  estimateTokens,
  fetchJinaExtract,
  formatJinaText,
  packChunks,
  toChunksJsonl,
  type JinaEngine,
  type JinaExtractResult,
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
  const jinaQualityBar = $('#jinaQualityBar');
  const jinaNoticeBar = $('#jinaNoticeBar');
  const jinaPreOut = $('#jinaPreOut');
  const jinaChunksWrap = $('#jinaChunksWrap');
  const jinaLinksWrap = $('#jinaLinksWrap');
  const jinaPromptWrap = $('#jinaPromptWrap');
  const jinaCompareWrap = $('#jinaCompareWrap');
  const jinaBatchWrap = $('#jinaBatchWrap');
  const jinaFetchBtn = $<HTMLButtonElement>('#jinaFetchBtn');
  const jinaDemoBtn = $<HTMLButtonElement>('#jinaDemoBtn');
  const jinaRunEngineSel = $<HTMLSelectElement>('#jinaRunEngineSel');
  const jinaTargetSelInput = $<HTMLInputElement>('#jinaTargetSelInput');
  const jinaRemoveSelInput = $<HTMLInputElement>('#jinaRemoveSelInput');
  const jinaFindInput = $<HTMLInputElement>('#jinaFindInput');
  const jinaStripOverlayInput = $<HTMLInputElement>('#jinaStripOverlayInput');
  const jinaWaitSelInput = $<HTMLInputElement>('#jinaWaitSelInput');
  const jinaTimeoutInput = $<HTMLInputElement>('#jinaTimeoutInput');
  const jinaRetainImagesSel = $<HTMLSelectElement>('#jinaRetainImagesSel');
  const jinaLinkStyleSel = $<HTMLSelectElement>('#jinaLinkStyleSel');
  const jinaMaxTokensInput = $<HTMLInputElement>('#jinaMaxTokensInput');
  const jinaNoCacheInput = $<HTMLInputElement>('#jinaNoCacheInput');
  const jinaChunkTokensLabel = $('#jinaChunkTokensLabel');
  const jinaChunkTokensInput = $<HTMLInputElement>('#jinaChunkTokensInput');

  // Jina Studio local UI state (snapshots, prompt composer, batch runner)
  let jinaPrevSnapshot: JinaExtractResult | null = null;
  let jinaFindQuery = '';
  let promptProvider: LlmProviderId =
    LLM_PROVIDER_IDS.find((id) => Boolean(getLlmConfig(id)?.key)) || 'claude';
  let promptModel =
    getLlmConfig(promptProvider)?.model || LLM_PROVIDERS[promptProvider].defaultModel;
  let promptTemplateId: PromptTemplateId = 'summarise';
  let promptTemplateBody = getPromptTemplate('summarise').body;
  let promptQuestion = '';
  let promptLanguage = 'Spanish';
  let promptOrder: 'doc_first' | 'instr_first' = 'doc_first';
  let promptWrapXml = true;
  let promptRunning = false;
  let promptResult: LlmRunResponse | null = null;
  let promptError: string | null = null;
  let promptTokenLabel = '';
  let batchInput = '';
  let batchRunning = false;
  let batchResults: Array<{ url: string; ok: boolean; data?: JinaExtractResult; error?: string }> = [];

  function highlightJinaFind(text: string): string {
    const safe = esc(text);
    const q = jinaFindQuery.trim();
    if (!q) return safe;
    const escaped = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      return safe.replace(new RegExp(`(${escaped})`, 'gi'), '<mark class="rs-find-mark">$1</mark>');
    } catch {
      return safe;
    }
  }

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
    if (mode === 'prompt') {
      return {
        text: composePrompt({
          templateText: promptTemplateBody,
          content: res.content,
          title: res.title,
          url: res.url,
          question: promptQuestion,
          language: promptLanguage,
          order: promptOrder,
          wrapXml: promptWrapXml,
        }),
        ext: 'txt',
        mime: 'text/plain;charset=utf-8',
      };
    }
    if (mode === 'compare' || mode === 'batch') {
      return {
        text: res.content,
        ext: 'md',
        mime: 'text/markdown;charset=utf-8',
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

  async function runJinaExtraction(silent = false, override?: { noCache?: boolean; stripNav?: boolean }): Promise<void> {
    if (!state.data) return;
    const cfg = getJinaConfig();
    if (!cfg?.key) {
      if (!silent) {
        state.jinaError = 'Connect a Jina AI Reader API key in Integrations to fetch live URLs or pasted HTML via r.jina.ai.';
        renderText();
      }
      return;
    }

    const url = isHttpUrl(state.data.url) ? state.data.url : '';
    const htmlInput = $<HTMLTextAreaElement>('#html')?.value.trim() || '';
    if (!url && !htmlInput) {
      if (!silent) {
        state.jinaError = 'No public HTTP URL or pasted HTML is available for live Jina extraction. Try Sample Output instead.';
        renderText();
      }
      return;
    }

    if (override?.stripNav && jinaRemoveSelInput) {
      const cur = jinaRemoveSelInput.value.trim();
      const extra = 'nav, header, footer, aside';
      jinaRemoveSelInput.value = cur ? `${cur}, ${extra}` : extra;
    }

    if (state.jinaData && !state.jinaData.isMock) {
      jinaPrevSnapshot = state.jinaData;
    }

    state.jinaLoading = true;
    state.jinaError = null;
    if (!silent || state.textFormat === 'jina') renderText();

    try {
      const engine = (jinaRunEngineSel?.value as JinaEngine) || cfg.engine || 'auto';
      const timeoutSec = Number(jinaTimeoutInput?.value) || undefined;
      const maxTokens = Number(jinaMaxTokensInput?.value) || 0;
      const extracted = await fetchJinaExtract({
        url,
        html: url ? '' : htmlInput,
        config: cfg,
        options: {
          engine,
          returnFormat: cfg.returnFormat || 'markdown',
          targetSelector: jinaTargetSelInput?.value.trim() || undefined,
          removeSelector: jinaRemoveSelInput?.value.trim() || undefined,
          waitForSelector: jinaWaitSelInput?.value.trim() || undefined,
          retainImages: (jinaRetainImagesSel?.value as 'all' | 'alt' | 'none') || cfg.retainImages || 'all',
          linkStyle: (jinaLinkStyleSel?.value as 'inline' | 'referenced' | 'none') || cfg.linkStyle || 'inline',
          removeOverlay: Boolean(jinaStripOverlayInput?.checked),
          noCache: override?.noCache ?? Boolean(jinaNoCacheInput?.checked),
          timeoutSec: timeoutSec && timeoutSec >= 1 ? timeoutSec : undefined,
          maxTokens: maxTokens >= 500 ? maxTokens : undefined,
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

  function renderJinaPromptPanel(res: JinaExtractResult): void {
    if (!jinaPromptWrap) return;
    const spec = LLM_PROVIDERS[promptProvider];
    const keyCfg = getLlmConfig(promptProvider);
    const composed = composePrompt({
      templateText: promptTemplateBody,
      content: res.content,
      title: res.title,
      url: res.url,
      question: promptQuestion,
      language: promptLanguage,
      order: promptOrder,
      wrapXml: promptWrapXml,
    });
    const estTok = estimateTokens(composed);

    jinaPromptWrap.innerHTML = `
      <div class="jina-panel-card">
        <div class="jina-prompt-row">
          <label class="jina-inline-field">
            <span>Provider</span>
            <select id="jpProviderSel" class="select-input select-compact">
              ${LLM_PROVIDER_IDS.map((id) => {
                const has = Boolean(getLlmConfig(id)?.key);
                return `<option value="${id}"${promptProvider === id ? ' selected' : ''}>${LLM_PROVIDERS[id].name}${has ? ' ✓' : ''}</option>`;
              }).join('')}
            </select>
          </label>
          <label class="jina-inline-field">
            <span>Model</span>
            <select id="jpModelSel" class="select-input select-compact">
              ${spec.models
                .map(
                  (m) =>
                    `<option value="${m.id}"${promptModel === m.id ? ' selected' : ''}>${m.label}${m.reasoning ? ' (R)' : ''}</option>`
                )
                .join('')}
            </select>
          </label>
          <label class="jina-inline-field">
            <span>Template</span>
            <select id="jpTemplateSel" class="select-input select-compact">
              ${PROMPT_TEMPLATES.map(
                (t) => `<option value="${t.id}"${promptTemplateId === t.id ? ' selected' : ''}>${t.label}</option>`
              ).join('')}
            </select>
          </label>
          <label class="jina-inline-field">
            <span>Order</span>
            <select id="jpOrderSel" class="select-input select-compact">
              <option value="doc_first"${promptOrder === 'doc_first' ? ' selected' : ''}>Document first</option>
              <option value="instr_first"${promptOrder === 'instr_first' ? ' selected' : ''}>Instructions first</option>
            </select>
          </label>
          <label class="checkbox-label jina-inline-check">
            <input type="checkbox" id="jpWrapXmlCheck"${promptWrapXml ? ' checked' : ''} />
            <span>&lt;document&gt; XML</span>
          </label>
        </div>

        ${
          promptTemplateId === 'ask'
            ? `<input type="text" id="jpQuestionInput" class="text-input" placeholder="Enter your question about this page…" value="${esc(promptQuestion)}" />`
            : promptTemplateId === 'translate'
              ? `<input type="text" id="jpLanguageInput" class="text-input" placeholder="Target language (e.g. Spanish, French, German)" value="${esc(promptLanguage)}" />`
              : ''
        }

        <textarea id="jpTemplateArea" class="text-input font-mono jina-prompt-area" rows="3">${esc(promptTemplateBody)}</textarea>

        <div class="jina-prompt-actions">
          <span class="jina-meta-chip">${promptTokenLabel || `~${fmt(estTok)} tokens (est)`}</span>
          <button type="button" class="btn btn-xs" id="jpCountBtn">Count Tokens</button>
          <button type="button" class="btn btn-xs" id="jpCopyBtn">Copy Prompt</button>
          <button type="button" class="btn btn-xs" id="jpDemoBtn">Demo Run (Offline)</button>
          <button type="button" class="btn btn-xs btn-primary-action" id="jpRunBtn"${promptRunning ? ' disabled' : ''}>${
            promptRunning ? 'Running…' : `Run via ${spec.shortName}`
          }</button>
          ${
            !keyCfg?.key
              ? `<button type="button" class="btn-link-subtle" id="jpOpenKeysBtn">Add ${spec.shortName} key in Integrations</button>`
              : ''
          }
        </div>

        ${promptError ? `<div class="jina-notice-bar is-error">${esc(promptError)}</div>` : ''}

        ${
          promptResult
            ? `
          <div class="jina-prompt-output">
            <div class="jina-meta-bar">
              <span class="jina-meta-title">${LLM_PROVIDERS[promptResult.provider].name} · ${esc(promptResult.model)}</span>
              ${promptResult.isDemo ? '<span class="jina-meta-chip">Offline Demo</span>' : ''}
              ${promptResult.inputTokens != null ? `<span class="jina-meta-chip">In: ${fmt(promptResult.inputTokens)}</span>` : ''}
              ${promptResult.outputTokens != null ? `<span class="jina-meta-chip">Out: ${fmt(promptResult.outputTokens)}</span>` : ''}
              ${promptResult.latencyMs != null ? `<span class="jina-meta-chip">${promptResult.latencyMs}ms</span>` : ''}
            </div>
            ${
              promptResult.reasoning
                ? `<details class="jina-adv-details"><summary class="jina-adv-summary">Reasoning trace</summary><pre class="jina-pre-out">${esc(promptResult.reasoning)}</pre></details>`
                : ''
            }
            <pre class="jina-pre-out">${esc(promptResult.text)}</pre>
          </div>
        `
            : ''
        }
      </div>
    `;

    $('#jpOpenKeysBtn')?.addEventListener('click', () => studio.openApiKeysPage());
    $<HTMLSelectElement>('#jpProviderSel')?.addEventListener('change', (e) => {
      promptProvider = (e.target as HTMLSelectElement).value as LlmProviderId;
      promptModel = getLlmConfig(promptProvider)?.model || LLM_PROVIDERS[promptProvider].defaultModel;
      promptTokenLabel = '';
      renderJinaPromptPanel(res);
    });
    $<HTMLSelectElement>('#jpModelSel')?.addEventListener('change', (e) => {
      promptModel = (e.target as HTMLSelectElement).value;
      promptTokenLabel = '';
    });
    $<HTMLSelectElement>('#jpTemplateSel')?.addEventListener('change', (e) => {
      promptTemplateId = (e.target as HTMLSelectElement).value as PromptTemplateId;
      promptTemplateBody = getPromptTemplate(promptTemplateId).body;
      renderJinaPromptPanel(res);
    });
    $<HTMLSelectElement>('#jpOrderSel')?.addEventListener('change', (e) => {
      promptOrder = (e.target as HTMLSelectElement).value === 'instr_first' ? 'instr_first' : 'doc_first';
    });
    $<HTMLInputElement>('#jpWrapXmlCheck')?.addEventListener('change', (e) => {
      promptWrapXml = (e.target as HTMLInputElement).checked;
    });
    $<HTMLInputElement>('#jpQuestionInput')?.addEventListener('input', (e) => {
      promptQuestion = (e.target as HTMLInputElement).value;
    });
    $<HTMLInputElement>('#jpLanguageInput')?.addEventListener('input', (e) => {
      promptLanguage = (e.target as HTMLInputElement).value;
    });
    $<HTMLTextAreaElement>('#jpTemplateArea')?.addEventListener('input', (e) => {
      promptTemplateBody = (e.target as HTMLTextAreaElement).value;
      promptTokenLabel = '';
    });

    $('#jpCopyBtn')?.addEventListener('click', async () => {
      const txt = composePrompt({
        templateText: promptTemplateBody,
        content: res.content,
        title: res.title,
        url: res.url,
        question: promptQuestion,
        language: promptLanguage,
        order: promptOrder,
        wrapXml: promptWrapXml,
      });
      await navigator.clipboard.writeText(txt);
      const b = $('#jpCopyBtn');
      if (b) {
        b.textContent = 'Copied ✓';
        setTimeout(() => {
          const cur = $('#jpCopyBtn');
          if (cur) cur.textContent = 'Copy Prompt';
        }, 1200);
      }
    });

    $('#jpCountBtn')?.addEventListener('click', async () => {
      const txt = composePrompt({
        templateText: promptTemplateBody,
        content: res.content,
        title: res.title,
        url: res.url,
        question: promptQuestion,
        language: promptLanguage,
        order: promptOrder,
        wrapXml: promptWrapXml,
      });
      const cfg = getLlmConfig(promptProvider);
      if (!cfg?.key || !LLM_PROVIDERS[promptProvider].countUrl) {
        promptTokenLabel = `~${fmt(estimateTokens(txt))} tokens (est)`;
        renderJinaPromptPanel(res);
        return;
      }
      promptTokenLabel = 'Counting…';
      renderJinaPromptPanel(res);
      const counted = await countLlmTokens({
        provider: promptProvider,
        apiKey: cfg.key,
        model: promptModel,
        prompt: txt,
      });
      promptTokenLabel = counted.ok && counted.tokens != null
        ? `${fmt(counted.tokens)} tokens${counted.exact ? ' (exact)' : ' (est)'}`
        : `~${fmt(estimateTokens(txt))} tokens (est)`;
      renderJinaPromptPanel(res);
    });

    $('#jpDemoBtn')?.addEventListener('click', () => {
      promptError = null;
      promptResult = buildDemoLlmResponse({
        provider: promptProvider,
        model: promptModel,
        templateId: promptTemplateId,
        title: res.title,
        content: res.content,
      });
      renderJinaPromptPanel(res);
    });

    $('#jpRunBtn')?.addEventListener('click', async () => {
      const cfg = getLlmConfig(promptProvider);
      if (!cfg?.key) {
        promptError = `Connect a ${LLM_PROVIDERS[promptProvider].name} API key in Integrations first, or click Demo Run (Offline).`;
        renderJinaPromptPanel(res);
        return;
      }
      const txt = composePrompt({
        templateText: promptTemplateBody,
        content: res.content,
        title: res.title,
        url: res.url,
        question: promptQuestion,
        language: promptLanguage,
        order: promptOrder,
        wrapXml: promptWrapXml,
      });
      promptRunning = true;
      promptError = null;
      renderJinaPromptPanel(res);
      try {
        promptResult = await runLlmPrompt({
          provider: promptProvider,
          apiKey: cfg.key,
          model: promptModel,
          prompt: txt,
        });
      } catch (err) {
        promptError = err instanceof Error ? err.message : String(err);
      } finally {
        promptRunning = false;
        renderJinaPromptPanel(res);
      }
    });
  }

  function renderJinaComparePanel(res: JinaExtractResult): void {
    if (!jinaCompareWrap) return;
    if (!jinaPrevSnapshot) {
      jinaCompareWrap.innerHTML = `
        <div class="jina-notice-bar">
          Fetch this page again (for example after changing CSS selectors or bypassing cache) to run a line &amp; word Myers diff against the previous snapshot.
        </div>
      `;
      return;
    }
    const diff = diffLines(jinaPrevSnapshot.content, res.content);
    if (diff.tooLarge) {
      jinaCompareWrap.innerHTML = `<div class="jina-notice-bar is-error">Snapshot diff exceeds the edit budget (2,000 changes).</div>`;
      return;
    }
    const rows = collapseRows(diff.rows, 3);
    const htmlRows = rows
      .map((r) => {
        if (r.type === 'skip') {
          return `<div class="diff-row diff-skip">… ${r.count} unchanged line(s) hidden …</div>`;
        }
        const cls = r.type === 'insert' ? 'diff-ins' : r.type === 'delete' ? 'diff-del' : 'diff-eq';
        const marker = r.type === 'insert' ? '+' : r.type === 'delete' ? '−' : ' ';
        const body = r.parts
          ? r.parts.map((p) => (p.changed ? `<mark class="diff-word">${esc(p.text)}</mark>` : esc(p.text))).join('')
          : esc(r.text);
        return `<div class="diff-row ${cls}"><span class="diff-ln">${r.oldNo ?? ''}</span><span class="diff-ln">${r.newNo ?? ''}</span><span class="diff-mk">${marker}</span><span class="diff-tx">${body}</span></div>`;
      })
      .join('');

    jinaCompareWrap.innerHTML = `
      <div class="jina-panel-card">
        <div class="jina-meta-bar">
          <span class="jina-meta-title">Myers Diff vs Previous Snapshot</span>
          <span class="jina-meta-chip">+${diff.added} added</span>
          <span class="jina-meta-chip">−${diff.removed} removed</span>
        </div>
        <div class="diff-view">${htmlRows || '<div class="jina-notice-bar">Both snapshots are identical.</div>'}</div>
      </div>
    `;
  }

  function renderJinaBatchPanel(): void {
    if (!jinaBatchWrap) return;
    const parsed = extractBatchUrls(batchInput, 100);
    const okResults = batchResults.filter((r) => r.ok && r.data);
    jinaBatchWrap.innerHTML = `
      <div class="jina-panel-card">
        <p class="muted small">Paste URLs (one per line) or sitemap XML (<code>&lt;loc&gt;…&lt;/loc&gt;</code>) to extract up to 100 pages via Jina Reader and export as combined Markdown or a <code>.zip</code> archive.</p>
        <textarea id="jbInputArea" class="text-input font-mono jina-prompt-area" rows="4" placeholder="https://example.com/page-1&#10;https://example.com/page-2">${esc(batchInput)}</textarea>
        <div class="jina-prompt-actions">
          <span class="jina-meta-chip">${parsed.urls.length} URL(s)${parsed.fromSitemap ? ' · sitemap XML' : ''}${parsed.duplicates ? ` · ${parsed.duplicates} dup` : ''}</span>
          <button type="button" class="btn btn-xs btn-primary-action" id="jbRunBtn"${batchRunning || !parsed.urls.length ? ' disabled' : ''}>${
            batchRunning ? 'Fetching batch…' : 'Fetch Batch (concurrency 2)'
          }</button>
          <button type="button" class="btn btn-xs" id="jbCopyBtn"${okResults.length ? '' : ' disabled'}>Copy Combined</button>
          <button type="button" class="btn btn-xs" id="jbZipBtn"${okResults.length ? '' : ' disabled'}>Download .zip</button>
        </div>
        ${
          batchResults.length
            ? `<div class="jina-batch-list">${batchResults
                .map(
                  (r) =>
                    `<div class="jina-batch-row ${r.ok ? 'is-ok' : 'is-err'}"><span>${esc(r.url)}</span><span class="jina-meta-chip">${
                      r.ok && r.data ? `${fmt(r.data.tokens ?? 0)} tokens` : esc(r.error || 'Failed')
                    }</span></div>`
                )
                .join('')}</div>`
            : ''
        }
      </div>
    `;

    $<HTMLTextAreaElement>('#jbInputArea')?.addEventListener('input', (e) => {
      batchInput = (e.target as HTMLTextAreaElement).value;
      const info = extractBatchUrls(batchInput, 100);
      const runBtn = $<HTMLButtonElement>('#jbRunBtn');
      if (runBtn) runBtn.disabled = batchRunning || info.urls.length === 0;
    });

    $('#jbRunBtn')?.addEventListener('click', async () => {
      const cfg = getJinaConfig();
      if (!cfg?.key) {
        state.jinaError = 'Connect a Jina AI key in Integrations before running a batch extraction.';
        renderJinaPanel();
        return;
      }
      const urls = extractBatchUrls(batchInput, 100).urls;
      if (!urls.length) return;
      batchRunning = true;
      batchResults = [];
      renderJinaBatchPanel();

      let nextIdx = 0;
      const worker = async () => {
        while (nextIdx < urls.length) {
          const i = nextIdx++;
          const u = urls[i];
          try {
            const data = await fetchJinaExtract({
              url: u,
              config: cfg,
              options: {
                engine: (jinaRunEngineSel?.value as JinaEngine) || cfg.engine || 'auto',
                returnFormat: cfg.returnFormat || 'markdown',
                removeOverlay: Boolean(jinaStripOverlayInput?.checked),
              },
            });
            batchResults.push({ url: u, ok: true, data });
          } catch (err) {
            batchResults.push({ url: u, ok: false, error: err instanceof Error ? err.message : String(err) });
          }
          renderJinaBatchPanel();
        }
      };
      await Promise.all([worker(), worker()]);
      batchRunning = false;
      renderJinaBatchPanel();
    });

    $('#jbCopyBtn')?.addEventListener('click', async () => {
      const combined = okResults
        .map((r) => formatJinaText(r.data!, 'document'))
        .join('\n\n');
      if (combined) await navigator.clipboard.writeText(combined);
    });

    $('#jbZipBtn')?.addEventListener('click', () => {
      const files = okResults.map((r) => ({
        name: `${slug(r.url)}.md`,
        data: formatJinaText(r.data!, 'frontmatter'),
      }));
      if (!files.length) return;
      const zipBytes = createZip(files);
      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `jina-batch-${Date.now()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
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
      } else if (!state.jinaData && !state.jinaLoading && state.jinaWrapper !== 'batch') {
        jinaNoticeBar.hidden = false;
        jinaNoticeBar.className = 'jina-notice-bar';
        jinaNoticeBar.innerHTML = cfg?.key
          ? `<span>Click <strong>Fetch via Jina</strong> to extract clean LLM-ready Markdown, YAML frontmatter, chunks and link summaries for this URL via <code>r.jina.ai</code>.</span>`
          : `<span>Connect a Jina AI key in <button type="button" class="btn-link-subtle" id="jinaOpenKeysInline">Integrations</button> for live extraction, or click <strong>Sample Output</strong> to explore Markdown, Chunks, Prompt, Compare and Link views offline.</span>`;
        $('#jinaOpenKeysInline')?.addEventListener('click', () => studio.openApiKeysPage());
      } else {
        jinaNoticeBar.hidden = true;
      }
    }

    const res = state.jinaData;
    if (jinaQualityBar) {
      if (res && state.jinaWrapper !== 'batch') {
        const issues = analyseJinaQuality(res);
        if (issues.length) {
          jinaQualityBar.hidden = false;
          jinaQualityBar.innerHTML = issues
            .map(
              (iss) => `
              <div class="jina-quality-item">
                <div><strong>${esc(iss.title)}:</strong> ${esc(iss.detail)}</div>
                ${
                  iss.action
                    ? `<button type="button" class="btn btn-xs" data-jq-action="${iss.action}">${esc(iss.actionLabel || 'Retry')}</button>`
                    : ''
                }
              </div>`
            )
            .join('');
          jinaQualityBar.querySelectorAll<HTMLButtonElement>('[data-jq-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const act = btn.dataset.jqAction;
              if (act === 'strip_nav') void runJinaExtraction(false, { stripNav: true });
              else if (act === 'bypass_cache') void runJinaExtraction(false, { noCache: true });
            });
          });
        } else {
          jinaQualityBar.hidden = true;
        }
      } else {
        jinaQualityBar.hidden = true;
      }
    }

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

    if (jinaPreOut) jinaPreOut.hidden = true;
    if (jinaChunksWrap) jinaChunksWrap.hidden = true;
    if (jinaLinksWrap) jinaLinksWrap.hidden = true;
    if (jinaPromptWrap) jinaPromptWrap.hidden = true;
    if (jinaCompareWrap) jinaCompareWrap.hidden = true;
    if (jinaBatchWrap) jinaBatchWrap.hidden = true;

    if (state.jinaWrapper === 'batch') {
      if (jinaBatchWrap) {
        jinaBatchWrap.hidden = false;
        renderJinaBatchPanel();
      }
      return;
    }

    if (!res) return;

    if (state.jinaWrapper === 'links') {
      if (jinaLinksWrap) {
        jinaLinksWrap.hidden = false;
        jinaLinksWrap.innerHTML = renderJinaLinksPanel(res);
      }
    } else if (state.jinaWrapper === 'chunks') {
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
    } else if (state.jinaWrapper === 'prompt') {
      if (jinaPromptWrap) {
        jinaPromptWrap.hidden = false;
        renderJinaPromptPanel(res);
      }
    } else if (state.jinaWrapper === 'compare') {
      if (jinaCompareWrap) {
        jinaCompareWrap.hidden = false;
        renderJinaComparePanel(res);
      }
    } else {
      if (jinaPreOut) {
        jinaPreOut.hidden = false;
        jinaPreOut.innerHTML = highlightJinaFind(currentJinaOutput().text);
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

  jinaFindInput?.addEventListener('input', () => {
    jinaFindQuery = jinaFindInput.value;
    if (state.textFormat === 'jina') renderJinaPanel();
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

  return {
    renderText,
    fetchJinaForCurrentPage: (silent = false) => runJinaExtraction(silent),
  };
}
