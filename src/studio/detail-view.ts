import type { ClusterEntry, KeywordEntry, SectionEntry } from '../lib/types';
import { getBingConfig, getSeodataConfig } from '../lib/api-keys';
import { fetchKeywordVolumeBatch } from '../lib/bing-service';
import { fetchSeodataVolumeBatch } from '../lib/seodata-service';
import { type ClientKeyword } from './context';
import { trunc } from './utils';
import { gaugeRingSvg } from './charts';
import type { Studio } from './context';

export function createDetailView(studio: Studio) {
  const { $, $$, esc, fmt, state } = studio;

  // ------------------------------------------------------------------ Tooltip & Detail Inspector
  const tipEl = $('#tip');

  function tip(e: MouseEvent, n: { type: string; label: string; ref: any }): void {
    if (!tipEl) return;
    let h = `<b>${esc(n.label)}</b>`;
    if (n.type === 'kw' && n.ref) {
      const bingBadge =
        n.ref.search_volume != null
          ? ` · <span class="tag-bing" title="Source: Microsoft Bing API">Bing: ${fmt(n.ref.search_volume)}</span>`
          : '';
      const seodataBadge =
        n.ref.seodata_volume != null
          ? ` · <span class="tag-seodata" title="Source: seodata.dev API">Seodata: ${fmt(n.ref.seodata_volume)}/mo</span>`
          : '';
      h += `<br>Relevance ${n.ref.relevance} · ${esc(n.ref.tier)}${bingBadge}${seodataBadge}<br>${n.ref.frequency}× in copy & headings · ${n.ref.section_count} sections`;
    } else if (n.type === 'cluster' && n.ref) {
      h += `<br>${n.ref.keywords.length} keywords · strength ${n.ref.strength}`;
    } else if (n.type === 'section' && n.ref) {
      h += `<br>${esc(n.ref.tag.toUpperCase())} · ${n.ref.cumulative_word_count} words · support ${n.ref.alignment ?? '–'}/100`;
    }
    tipEl.innerHTML = h;
    tipEl.style.display = 'block';
    moveTip(e);
  }

  function moveTip(e: MouseEvent): void {
    if (!tipEl) return;
    tipEl.style.left = Math.min(window.innerWidth - 290, e.clientX + 14) + 'px';
    tipEl.style.top = e.clientY + 14 + 'px';
  }

  function hideTip(): void {
    if (tipEl) tipEl.style.display = 'none';
  }

  function placements(k: KeywordEntry): string {
    const items: Array<[string, boolean]> = [
      ['Title', k.in_title],
      ['H1', k.in_h1],
      ['URL', k.in_url],
      ['Meta desc.', k.in_meta],
      [`H2 ×${k.h2_count}`, k.h2_count > 0],
      [`H3 ×${k.h3_count}`, k.h3_count > 0],
      [`Bold ×${k.emphasis_count}`, k.emphasis_count > 0],
      [`Alt ×${k.alt_count}`, k.alt_count > 0],
      [`Anchor ×${k.anchor_count}`, k.anchor_count > 0],
    ];
    return items
      .map(
        ([l, on]) =>
          `<span class="tag ${on ? 'on' : ''}">${on ? '✓' : '–'} ${l}</span>`
      )
      .join('');
  }

  function renderDetail(d: { type: string; ref: any } | null): void {
    const el = $('#detail');
    const data = state.data;
    if (!el || !data) return;

    if (!d || (d.type === 'root' && state.mode === 'clusters' && !d.ref)) {
      d = null;
    }
    if (!d) {
      const top = data.keywords.slice(0, 12);
      el.innerHTML = `<h3>${esc(data.main_topic?.keyword || 'Page')}</h3><div class="muted small">Main topic of ${esc(data.meta.title || data.url)}</div>
        <h4>Strongest signals</h4>${top
          .map(
            (k) =>
              `<div class="signal-row">
                <div class="signal-row-top"><span>${esc(k.keyword)}</span><span>${k.search_volume != null ? `<span class="tag-bing" title="Source: Microsoft Bing API">Bing: ${fmt(k.search_volume)}</span> ` : ''}${k.seodata_volume != null ? `<span class="tag-seodata" title="Source: seodata.dev API">Seodata: ${fmt(k.seodata_volume)}</span> ` : ''}<span class="mono muted">${k.relevance}</span></span></div>
                <div class="signal-bar-track"><div class="signal-bar-fill" style="width:${Math.max(4, k.relevance)}%"></div></div>
              </div>`
          )
          .join('')}
        <h4>How to read this</h4><p class="muted small">Node size is relevance (0–100). Click any node for its signals. Switch to <b>Heading hierarchy</b> to see which headings target which keywords, and which copy terms back them up.</p>`;
      return;
    }

    if (d.type === 'kw' || (d.type === 'root' && d.ref?.relevance != null)) {
      const k: ClientKeyword = state.kwById[d.ref.id] || d.ref;
      const co = data.cooccurrence
        .filter((e) => e.source === k.id || e.target === k.id)
        .slice(0, 10)
        .map((e) => state.kwById[e.source === k.id ? e.target : e.source])
        .filter(Boolean);
      const secName = (id: number) =>
        esc(trunc(state.secById[id]?.heading || '', 40));
      const bing = getBingConfig();
      const citeSource =
        bing?.serviceType === 'azure'
          ? 'Microsoft Bing Web Search API v7'
          : 'Microsoft Bing Webmaster Tools API (GetKeywordStats)';
      const volText =
        k.search_volume != null
          ? `<b>${fmt(k.search_volume)}</b> search impressions <span class="tag-bing" title="Source: ${citeSource}">Bing</span><div class="cite-meta">Source: ${citeSource}</div>`
          : bing?.key
            ? `<span class="muted">Awaiting fetch</span> · <button type="button" class="btn-table-key-link" id="btnDetailFetchThisKw">Fetch from Bing</button>`
            : `<button type="button" class="btn-table-key-link" data-action="open-keys">+ Connect Bing API</button>`;

      const seodata = getSeodataConfig();
      const seodataMetaParts: string[] = [];
      if (k.seodata_cpc != null) seodataMetaParts.push(`$${k.seodata_cpc.toFixed(2)} CPC`);
      if (k.seodata_competition != null) {
        seodataMetaParts.push(`Comp ${Math.round(k.seodata_competition * 100)}%`);
      }
      if (k.seodata_country) seodataMetaParts.push(k.seodata_country.toUpperCase());
      const seodataVolText =
        k.seodata_volume != null
          ? `<b>${fmt(k.seodata_volume)}</b>/mo <span class="tag-seodata" title="Source: seodata.dev API">seodata</span><div class="cite-meta">Source: seodata.dev API${seodataMetaParts.length ? ` · ${seodataMetaParts.join(' · ')}` : ''}</div>`
          : seodata
            ? `<span class="muted">Awaiting fetch</span> · <button type="button" class="btn-table-key-link" id="btnDetailFetchThisKwSeodata">Fetch from seodata.dev</button>`
            : `<button type="button" class="btn-table-key-link" data-action="open-keys">+ Connect seodata.dev</button>`;

      el.innerHTML = `<div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
          ${gaugeRingSvg(k.relevance, String(Math.round(k.relevance)), 'g-det-kw')}
          <div style="min-width:0;flex:1">
            <h3>${esc(k.keyword)}</h3>
            <span class="tier ${esc(k.tier)}">${esc(k.tier)}</span> <span class="muted small">Rank #${k.rank} · ${esc(k.cluster)}</span>
          </div>
        </div>
        <dl><dt>Relevance</dt><dd><b>${k.relevance}</b> / 100</dd>
        <dt>Bing Search Vol.</dt><dd>${volText}</dd>
        <dt>Seodata Vol.</dt><dd>${seodataVolText}</dd>
        <dt>Frequency</dt><dd>${k.frequency} (${k.body_count} in body copy)</dd>
        <dt>Density</dt><dd>${k.density}%</dd><dt>Sections</dt><dd>${k.section_count}</dd>
        <dt>First seen</dt><dd>${k.first_position == null ? 'headings only' : k.first_position + '% into the copy'}</dd></dl>
        <h4>Placements</h4>${placements(k)}
        ${k._inHeadings?.length ? `<h4>Targeted by headings</h4>${k._inHeadings.map((id) => `<span class="tag">${secName(id)}</span>`).join('')}` : ''}
        ${k._supports?.length ? `<h4>Supports sections</h4>${k._supports.map((id) => `<span class="tag">${secName(id)}</span>`).join('')}` : ''}
        ${co.length ? `<h4>Co-occurs with</h4>${co.map((c) => `<span class="tag">${esc(c.keyword)}</span>`).join('')}` : ''}`;

      $('#btnDetailFetchThisKw')?.addEventListener('click', async () => {
        const b = getBingConfig();
        if (!b) return;
        const btn = $<HTMLButtonElement>('#btnDetailFetchThisKw');
        if (btn) btn.textContent = 'Fetching…';
        try {
          const res = await fetchKeywordVolumeBatch([k.keyword], b);
          if (res[k.keyword] != null) {
            k.search_volume = res[k.keyword];
            if (state.data) {
              const found = state.data.keywords.find((x) => x.id === k.id);
              if (found) found.search_volume = res[k.keyword];
            }
            renderDetail({ type: 'kw', ref: k });
            studio.renderTable();
            studio.renderSummary();
            studio.renderReport();
          }
        } finally {
          if (btn) btn.textContent = 'Fetch from Bing';
        }
      });

      $('#btnDetailFetchThisKwSeodata')?.addEventListener('click', async () => {
        const sd = getSeodataConfig();
        if (!sd) return;
        const btn = $<HTMLButtonElement>('#btnDetailFetchThisKwSeodata');
        if (btn) btn.textContent = 'Fetching…';
        try {
          const { metrics } = await fetchSeodataVolumeBatch([k.keyword], sd);
          const m = metrics[k.keyword];
          if (m && m.volume != null) {
            k.seodata_volume = m.volume;
            k.seodata_cpc = m.cpc ?? null;
            k.seodata_competition = m.competition ?? null;
            k.seodata_country = m.country ?? null;
            if (state.data) {
              const found = state.data.keywords.find((x) => x.id === k.id);
              if (found) {
                found.seodata_volume = m.volume;
                found.seodata_cpc = m.cpc ?? null;
                found.seodata_competition = m.competition ?? null;
                found.seodata_country = m.country ?? null;
              }
            }
            renderDetail({ type: 'kw', ref: k });
            studio.renderTable();
            studio.renderSummary();
            studio.renderReport();
          }
        } finally {
          if (btn) btn.textContent = 'Fetch from seodata.dev';
        }
      });
      return;
    }

    if (d.type === 'cluster') {
      const c: ClusterEntry = d.ref;
      el.innerHTML = `<div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
          ${gaugeRingSvg(c.avg_relevance, String(Math.round(c.avg_relevance)), 'g-det-cl')}
          <div style="min-width:0;flex:1">
            <h3>${esc(c.label)}</h3>
            <div class="muted small">Topic cluster · ${c.keywords.length} keywords · avg ${c.avg_relevance}</div>
          </div>
        </div>
        <h4>Keywords</h4>${c.keywords
          .map((id) => state.kwById[id])
          .filter(Boolean)
          .map(
            (k) =>
              `<div class="signal-row">
                <div class="signal-row-top"><span>${esc(k.keyword)}</span><span>${k.search_volume != null ? `<span class="tag-bing" title="Source: Microsoft Bing API">Bing: ${fmt(k.search_volume)}</span> ` : ''}${k.seodata_volume != null ? `<span class="tag-seodata" title="Source: seodata.dev API">Seodata: ${fmt(k.seodata_volume)}</span> ` : ''}<span class="mono muted">${k.relevance}</span></span></div>
                <div class="signal-bar-track"><div class="signal-bar-fill" style="width:${Math.max(4, k.relevance)}%"></div></div>
              </div>`
          )
          .join('')}`;
      return;
    }

    const s: SectionEntry = d.ref;
    el.innerHTML = `<div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
        ${s.alignment != null ? gaugeRingSvg(s.alignment, `${s.alignment}%`, 'g-det-sec') : ''}
        <div style="min-width:0;flex:1">
          <h3>${esc(s.heading)}</h3>
          <div class="muted small">${s.level === 0 ? 'Page' : esc(s.tag.toUpperCase())} · ${s.cumulative_word_count} words${s.alignment != null ? ` · ${esc(s.alignment_label)} support (${s.alignment}/100)` : ''}</div>
        </div>
      </div>
      <h4>Heading keywords</h4>${s.heading_keywords.length ? s.heading_keywords.map((h) => `<span class="tag on">${esc(h.keyword)} · ${h.copy_mentions}× in copy</span>`).join('') : `<span class="muted small">None</span>`}
      <h4>Supported by</h4>${
        s.supporting_keywords
          .map(
            (h) =>
              `<div class="signal-row">
                <div class="signal-row-top"><span>${esc(h.keyword)}${h.related_to_heading ? ' ●' : ''}</span><span class="mono muted">${h.mentions}× · ${h.support}</span></div>
                <div class="signal-bar-track"><div class="signal-bar-fill" style="width:${Math.max(6, Math.min(100, h.support))}%"></div></div>
              </div>`
          )
          .join('') || `<span class="muted small">No supporting copy</span>`
      }
      ${s.notes.length ? `<h4>Notes</h4>${s.notes.map((n) => `<p class="muted small" style="margin:0 0 4px">${esc(n)}</p>`).join('')}` : ''}
      ${s.excerpt ? `<h4>Excerpt</h4><p class="muted small">${esc(s.excerpt)}…</p>` : ''}`;
  }

  return { tip, moveTip, hideTip, renderDetail };
}
