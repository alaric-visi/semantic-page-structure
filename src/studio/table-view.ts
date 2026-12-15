import { getBingConfig, getSeodataConfig } from '../lib/api-keys';
import { fetchKeywordVolumeBatch } from '../lib/bing-service';
import { fetchSeodataVolumeBatch } from '../lib/seodata-service';
import { type ClientKeyword } from './context';
import { download, slug } from './utils';
import type { Studio } from './context';

export function createTableView(studio: Studio) {
  const { $, $$, esc, fmt, state } = studio;

  // ------------------------------------------------------------------ Data Table & CSV Exports
  const COLS: Array<[string, string, string?]> = [
    ['rank', '#', 'num'],
    ['keyword', 'Keyword'],
    ['search_volume', 'Bing Search Vol.', 'num'],
    ['seodata_volume', 'Seodata Vol.', 'num'],
    ['relevance', 'Relevance', 'num'],
    ['tier', 'Tier'],
    ['cluster', 'Cluster'],
    ['words', 'Words', 'num'],
    ['frequency', 'Freq.', 'num'],
    ['density', 'Density %', 'num'],
    ['section_count', 'Sections', 'num'],
    ['in_title', 'Title'],
    ['in_h1', 'H1'],
    ['in_url', 'URL'],
    ['in_meta', 'Meta'],
    ['h2_count', 'H2', 'num'],
    ['h3_count', 'H3', 'num'],
    ['emphasis_count', 'Bold', 'num'],
    ['first_position', 'First seen %', 'num'],
  ];

  const btnFetchBingVol = $<HTMLButtonElement>('#btnFetchBingVol');
  const bingVolStatus = $('#bingVolStatus');
  // Status lines on the API Keys page, used to prompt for a missing key.
  const bingTestFeedback = $('#bingTestFeedback');
  const seodataTestFeedback = $('#seodataTestFeedback');

  async function triggerFetchBingVolume(silent = false): Promise<void> {
    if (!state.data || !state.data.keywords.length) {
      if (!silent) studio.showErr('Analyze a page first before fetching keyword volumes.');
      return;
    }

    const bing = getBingConfig();
    if (!bing || !bing.key) {
      if (!silent) {
        studio.openApiKeysPage();
        if (bingTestFeedback) {
          bingTestFeedback.hidden = false;
          bingTestFeedback.className = 'api-test-feedback is-loading';
          bingTestFeedback.textContent =
            'Please enter and save your Bing API key to fetch real search volume.';
        }
      }
      return;
    }

    const keywordsToFetch = state.data.keywords
      .slice(0, 40)
      .map((k) => k.keyword);
    if (!keywordsToFetch.length) return;

    if (btnFetchBingVol) btnFetchBingVol.disabled = true;
    if (bingVolStatus) {
      bingVolStatus.hidden = false;
      bingVolStatus.textContent = `Fetching Bing volume (0/${keywordsToFetch.length})…`;
    }

    try {
      const volMap = await fetchKeywordVolumeBatch(
        keywordsToFetch,
        bing,
        (done, total) => {
          if (bingVolStatus) {
            bingVolStatus.textContent = `Fetching Bing volume (${done}/${total})…`;
          }
        }
      );

      let updatedCount = 0;
      state.data.keywords.forEach((k) => {
        const v = volMap[k.keyword];
        if (v != null) {
          k.search_volume = v;
          if (state.kwById[k.id]) {
            state.kwById[k.id].search_volume = v;
          }
          updatedCount++;
        }
      });

      renderTable();
      studio.renderSummary();
      studio.renderText();
      studio.renderReport();
      if (state.selected) {
        const selNode = state.kwById[state.selected];
        if (selNode) studio.renderDetail({ type: 'kw', ref: selNode });
      }

      const banner = $('#bingCitationBanner');
      if (banner && updatedCount > 0) banner.hidden = false;

      if (bingVolStatus) {
        bingVolStatus.textContent = `✓ ${updatedCount} keyword search volumes cited from Microsoft Bing API`;
        setTimeout(() => {
          if (bingVolStatus) bingVolStatus.hidden = true;
        }, 5000);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (bingVolStatus) {
        bingVolStatus.textContent = `Bing volume error: ${msg}`;
      }
    } finally {
      if (btnFetchBingVol) btnFetchBingVol.disabled = false;
    }
  }

  btnFetchBingVol?.addEventListener('click', () => {
    triggerFetchBingVolume(false);
  });

  const btnFetchSeodataVol = $<HTMLButtonElement>('#btnFetchSeodataVol');
  const seodataVolStatus = $('#seodataVolStatus');

  async function triggerFetchSeodataVolume(silent = false): Promise<void> {
    if (!state.data || !state.data.keywords.length) {
      if (!silent) studio.showErr('Analyze a page first before fetching keyword volumes.');
      return;
    }

    const seodata = getSeodataConfig();
    if (!seodata) {
      if (!silent) {
        studio.openApiKeysPage();
        if (seodataTestFeedback) {
          seodataTestFeedback.hidden = false;
          seodataTestFeedback.className = 'api-test-feedback is-loading';
          seodataTestFeedback.textContent =
            'Please configure your seodata.dev API key (or anonymous tier) to fetch search volume.';
        }
      }
      return;
    }

    const keywordsToFetch = state.data.keywords
      .slice(0, 25)
      .map((k) => k.keyword);
    if (!keywordsToFetch.length) return;

    if (btnFetchSeodataVol) btnFetchSeodataVol.disabled = true;
    if (seodataVolStatus) {
      seodataVolStatus.hidden = false;
      seodataVolStatus.textContent = `Fetching seodata.dev (0/${keywordsToFetch.length})…`;
    }

    try {
      const { metrics, warning } = await fetchSeodataVolumeBatch(
        keywordsToFetch,
        seodata,
        (done, total) => {
          if (seodataVolStatus) {
            seodataVolStatus.textContent = `Fetching seodata.dev (${done}/${total})…`;
          }
        }
      );

      let updatedCount = 0;
      state.data.keywords.forEach((k) => {
        const m = metrics[k.keyword];
        if (m && m.volume != null) {
          k.seodata_volume = m.volume;
          k.seodata_cpc = m.cpc ?? null;
          k.seodata_competition = m.competition ?? null;
          k.seodata_country = m.country ?? null;
          if (state.kwById[k.id]) {
            state.kwById[k.id].seodata_volume = m.volume;
            state.kwById[k.id].seodata_cpc = m.cpc ?? null;
            state.kwById[k.id].seodata_competition = m.competition ?? null;
            state.kwById[k.id].seodata_country = m.country ?? null;
          }
          updatedCount++;
        }
      });

      renderTable();
      studio.renderSummary();
      studio.renderText();
      studio.renderReport();
      if (state.selected) {
        const selNode = state.kwById[state.selected];
        if (selNode) studio.renderDetail({ type: 'kw', ref: selNode });
      }

      const banner = $('#seodataCitationBanner');
      if (banner && updatedCount > 0) banner.hidden = false;

      if (seodataVolStatus) {
        seodataVolStatus.textContent = warning
          ? `${updatedCount} loaded · ${warning}`
          : `✓ ${updatedCount} keyword volumes cited from seodata.dev API`;
        setTimeout(() => {
          if (seodataVolStatus) seodataVolStatus.hidden = true;
        }, 5000);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (seodataVolStatus) {
        seodataVolStatus.textContent = `seodata.dev error: ${msg}`;
      }
    } finally {
      if (btnFetchSeodataVol) btnFetchSeodataVol.disabled = false;
    }
  }

  btnFetchSeodataVol?.addEventListener('click', () => {
    triggerFetchSeodataVolume(false);
  });

  $<HTMLInputElement>('#filter')?.addEventListener('input', (e) => {
    state.filter = (e.target as HTMLInputElement).value.toLowerCase();
    renderTable();
  });
  $<HTMLSelectElement>('#tierSel')?.addEventListener('change', (e) => {
    state.tier = (e.target as HTMLSelectElement).value;
    renderTable();
  });
  $<HTMLSelectElement>('#clusterSel')?.addEventListener('change', (e) => {
    state.cluster = (e.target as HTMLSelectElement).value;
    renderTable();
  });

  function filteredKeywords(): ClientKeyword[] {
    if (!state.data) return [];
    const { filter, tier, cluster, sort } = state;
    return state.data.keywords
      .map((k) => state.kwById[k.id] || (k as ClientKeyword))
      .filter(
        (k) =>
          (!filter || k.keyword.toLowerCase().includes(filter)) &&
          (tier === 'all' || k.tier === tier) &&
          (cluster === 'all' || k.cluster === cluster)
      )
      .sort((a, b) => {
        const x = (a as any)[sort.key];
        const y = (b as any)[sort.key];
        if ((x == null) !== (y == null)) return x == null ? 1 : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
      });
  }

  function renderTable(): void {
    if (!state.data) return;
    const rows = filteredKeywords();
    const countEl = $('#count');
    if (countEl) {
      countEl.textContent = `${rows.length} of ${state.data.keywords.length} keywords`;
    }
    const cell = (k: ClientKeyword, [key, , cls]: [string, string, string?]) => {
      const v = (k as any)[key];
      if (key === 'search_volume') {
        const bing = getBingConfig();
        if (v != null && typeof v === 'number') {
          return `<td class="num font-mono" title="Source: Microsoft Bing API"><b>${fmt(v)}</b> <span class="tag-bing" title="Source: Microsoft Bing API">Bing</span></td>`;
        }
        if (bing && bing.key) {
          return `<td class="num"><button type="button" class="btn-table-fetch-kw" data-action="fetch-one" data-kw="${esc(k.keyword)}" data-id="${esc(k.id)}" title="Fetch search volume from Microsoft Bing API"><span class="muted">–</span> <span class="tag-bing tag-bing-ghost">Bing</span></button></td>`;
        }
        return `<td class="num"><button type="button" class="btn-table-key-link" data-action="open-keys" title="Enter Bing Webmaster API key to fetch real volume">+ Connect Bing</button></td>`;
      }
      if (key === 'seodata_volume') {
        const seodata = getSeodataConfig();
        if (v != null && typeof v === 'number') {
          const extra =
            k.seodata_cpc != null ? ` · CPC $${k.seodata_cpc.toFixed(2)}` : '';
          return `<td class="num font-mono" title="Source: seodata.dev API${extra}"><b>${fmt(v)}</b> <span class="tag-seodata" title="Source: seodata.dev API${extra}">seodata</span></td>`;
        }
        if (seodata) {
          return `<td class="num"><button type="button" class="btn-table-fetch-kw" data-action="fetch-one-seodata" data-kw="${esc(k.keyword)}" data-id="${esc(k.id)}" title="Fetch monthly search volume from seodata.dev API"><span class="muted">–</span> <span class="tag-seodata tag-seodata-ghost">seodata</span></button></td>`;
        }
        return `<td class="num"><button type="button" class="btn-table-key-link" data-action="open-keys" title="Configure seodata.dev API to fetch monthly volume & CPC">+ Connect Seodata</button></td>`;
      }
      if (key === 'relevance') {
        return `<td class="num"><b>${v}</b><span class="bar" style="width:${Number(v) * 0.5}px"></span></td>`;
      }
      if (key === 'tier') {
        return `<td><span class="tier ${esc(v)}">${esc(v)}</span></td>`;
      }
      if (typeof v === 'boolean') {
        return `<td>${v ? '<span class="yes">✓</span>' : '<span class="no">–</span>'}</td>`;
      }
      return `<td class="${cls || ''}">${v == null ? '–' : esc(v)}</td>`;
    };

    const tblEl = $('#tbl');
    if (!tblEl) return;
    tblEl.innerHTML = `<thead><tr>${COLS.map(
      (c) =>
        `<th class="${c[2] || ''}" data-k="${c[0]}">${c[1]}${state.sort.key === c[0] ? ` <span class="arr">${state.sort.dir < 0 ? '↓' : '↑'}</span>` : ''}</th>`
    ).join('')}</tr></thead>
      <tbody>${rows.map((k) => `<tr>${COLS.map((c) => cell(k, c)).join('')}</tr>`).join('')}</tbody>`;

    const hasBingVol = state.data.keywords.some((k) => k.search_volume != null);
    const citationBanner = $('#bingCitationBanner');
    if (citationBanner) {
      citationBanner.hidden = !hasBingVol;
    }

    const hasSeodataVol = state.data.keywords.some((k) => k.seodata_volume != null);
    const seodataBanner = $('#seodataCitationBanner');
    if (seodataBanner) {
      seodataBanner.hidden = !hasSeodataVol;
    }

    $$<HTMLTableCellElement>('#tbl th').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.k!;
        state.sort = {
          key: k,
          dir:
            state.sort.key === k
              ? (-state.sort.dir as 1 | -1)
              : ['keyword', 'tier', 'cluster', 'rank', 'first_position'].includes(k)
                ? 1
                : -1,
        };
        renderTable();
      });
    });
  }

  const csvCell = (v: unknown): string => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const toCsv = (head: string[], rows: unknown[][]): string =>
    '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');

  $('#csvKw')?.addEventListener('click', () => {
    const head = [
      'rank',
      'keyword',
      'bing_search_volume_impressions',
      'bing_data_source_citation',
      'seodata_monthly_volume',
      'seodata_cpc_usd',
      'seodata_competition',
      'seodata_data_source_citation',
      'relevance',
      'tier',
      'cluster',
      'words',
      'frequency',
      'body_count',
      'density_pct',
      'section_count',
      'in_title',
      'in_h1',
      'in_url',
      'in_meta_description',
      'h2_count',
      'h3_count',
      'heading_count',
      'emphasis_count',
      'alt_count',
      'anchor_count',
      'first_position_pct',
      'targeted_by_headings',
      'supports_sections',
    ];
    const rows = filteredKeywords().map((k) => [
      k.rank,
      k.keyword,
      k.search_volume ?? '',
      k.search_volume != null ? 'Source: Microsoft Bing API' : '',
      k.seodata_volume ?? '',
      k.seodata_cpc ?? '',
      k.seodata_competition ?? '',
      k.seodata_volume != null ? 'Source: seodata.dev API' : '',
      k.relevance,
      k.tier,
      k.cluster,
      k.words,
      k.frequency,
      k.body_count,
      k.density,
      k.section_count,
      k.in_title,
      k.in_h1,
      k.in_url,
      k.in_meta,
      k.h2_count,
      k.h3_count,
      k.heading_count,
      k.emphasis_count,
      k.alt_count,
      k.anchor_count,
      k.first_position,
      k._inHeadings.map((id) => state.secById[id]?.heading || '').join(' | '),
      k._supports.map((id) => state.secById[id]?.heading || '').join(' | '),
    ]);
    download(toCsv(head, rows), `${slug(state.data?.url)}-keywords.csv`, 'text/csv');
  });

  $('#csvSec')?.addEventListener('click', () => {
    if (!state.data) return;
    const head = [
      'section_id',
      'level',
      'heading',
      'parent_heading',
      'words',
      'words_incl_subsections',
      'heading_keywords',
      'supporting_keywords',
      'alignment_score',
      'alignment',
      'notes',
    ];
    const rows = state.data.sections.map((s) => [
      s.id,
      s.level === 0 ? 'page' : s.tag.toUpperCase(),
      s.heading,
      s.parent != null ? state.secById[s.parent]?.heading || '' : '',
      s.word_count,
      s.cumulative_word_count,
      s.heading_keywords
        .map((h) => `${h.keyword} (${h.copy_mentions}x)`)
        .join('; '),
      s.supporting_keywords
        .map((h) => `${h.keyword} (${h.mentions}x)`)
        .join('; '),
      s.alignment ?? '',
      s.alignment_label ?? '',
      s.notes.join(' '),
    ]);
    download(toCsv(head, rows), `${slug(state.data?.url)}-sections.csv`, 'text/csv');
  });

  return { triggerFetchBingVolume, triggerFetchSeodataVolume, renderTable };
}
