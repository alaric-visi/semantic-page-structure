import type { SectionEntry } from '../lib/types';
import { JSONGrid } from '../lib/json-grid';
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

  function currentOutlineText(): string {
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

  function renderText(): void {
    const out = $('#textOut');
    const dlBtn = $<HTMLButtonElement>('#dlTxt');
    const hintEl = $('#textFormatHint');
    const isJson = state.textFormat === 'json';
    const isGrid = isJson && state.jsonViewMode === 'grid';

    if (dlBtn) {
      dlBtn.textContent = isJson ? 'Download .json' : 'Download .txt';
    }
    if (hintEl) {
      hintEl.textContent = !isJson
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
    if (out) out.hidden = isGrid;
    if (jsonGridWrap) jsonGridWrap.hidden = !isGrid;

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
      state.textFormat = btn.dataset.v === 'json' ? 'json' : 'text';
      renderText();
    });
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
