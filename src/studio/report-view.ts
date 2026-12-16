import * as d3 from 'd3';
import {
  CRUX_METRICS,
  buildCruxMarkdown,
  formatCruxDate,
  formatCruxMetricValue,
  getCruxRating,
  getCwvVerdict,
  toNum,
} from '../lib/crux-service';
import {
  buildLighthouseMarkdown,
  extractCategoryAudits,
  extractLabMetrics,
  extractLighthouseCategories,
  extractOpportunities,
  formatBytesCompact,
  formatMsCompact,
  renderLhDescriptionHtml,
} from '../lib/lighthouse-service';
import {
  resolveLighthouseStackPacks,
  summarizeStackPackGuidance,
} from '../lib/lighthouse-stack-packs';
import type { SectionEntry } from '../lib/types';
import type { Studio } from './context';
import { download, slug } from './utils';

export function createReportView(studio: Studio) {
  const { $, esc, fmt, state } = studio;

  // ------------------------------------------------------------------ Report View
  const q = (s: string) => `“${s}”`;
  const listJoin = (a: string[]) =>
    a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  function sectionSentence(s: SectionEntry, md = false): string {
    const kw = (x: string) => (md ? `**${x}**` : `<span class="kw">${esc(x)}</span>`);
    const sup = s.supporting_keywords
      .slice(0, 5)
      .map((h) => `${md ? h.keyword : esc(h.keyword)} (${h.mentions}×)`);
    const hk = s.heading_keywords;
    let t: string;
    if (hk.length) {
      t = `This section has ${listJoin(hk.map((h) => kw(h.keyword)))} in the heading`;
      t += sup.length
        ? `, which is supported by ${listJoin(sup)} in the copy.`
        : `, but there is little copy to support it.`;
      const rep = hk
        .map((h) =>
          h.copy_mentions
            ? `${md ? q(h.keyword) : esc(q(h.keyword))} is repeated ${h.copy_mentions}× in the copy`
            : null
        )
        .filter((x): x is string => Boolean(x));
      if (rep.length) t += ` ${listJoin(rep)}.`;
    } else {
      t =
        `The heading doesn't contain any of the page's ranking keywords` +
        (sup.length ? `; the copy focuses on ${listJoin(sup)}.` : '.');
    }
    return t;
  }

  function reportModel() {
    const d = state.data!;
    const m = d.meta;
    const main = d.keywords[0];
    const secs = d.sections.filter((s) => s.level > 0);
    const avg = secs.length
      ? Math.round(d3.mean(secs, (s) => s.alignment ?? 0) ?? 0)
      : 0;
    const clusters = d.clusters.filter((c) => c.id !== 'c_other');
    return { d, m, main, secs, avg, clusters };
  }

  function renderCruxAuditSectionHtml(): string {
    const res = state.cruxData?.record ? state.cruxData : state.cruxCompare?.resA;
    if (!res?.record) {
      const msg = state.cruxData?.error?.message
        ? `CrUX query notice: ${esc(state.cruxData.error.message)}`
        : 'No CrUX real-user UX data is loaded yet. Open UX Report (CrUX) to query live Google CrUX metrics or load a sample fixture.';
      return `
        <h2>UX Report (CrUX) findings</h2>
        <p class="muted">${msg}</p>
      `;
    }

    const rec = res.record;
    const verdict = getCwvVerdict(rec.metrics);
    const target = rec.key.url || rec.key.origin || res.meta?.requestedTarget || state.data?.url || '';
    const scope = rec.key.origin ? 'Origin' : 'URL';
    const device = rec.key.formFactor || 'All Devices';
    const period = rec.collectionPeriod
      ? `${formatCruxDate(rec.collectionPeriod.firstDate)} to ${formatCruxDate(rec.collectionPeriod.lastDate)}`
      : '28-day collection window';

    const rowsHtml = CRUX_METRICS.map((def) => {
      const metricData = rec.metrics?.[def.key];
      const p75 = metricData?.percentiles?.p75;
      const rating = getCruxRating(def.key, p75);
      const bins = metricData?.histogram || [];
      const shareStr =
        bins.length >= 3
          ? `${((bins[0]?.density || 0) * 100).toFixed(0)}% Good · ${((bins[1]?.density || 0) * 100).toFixed(0)}% Needs Work · ${((bins[2]?.density || 0) * 100).toFixed(0)}% Poor`
          : '–';
      return `<tr>
        <td><b>${esc(def.shortName)}</b> · ${esc(def.name)}</td>
        <td class="num"><b>${esc(formatCruxMetricValue(p75, def.key))}</b></td>
        <td><span class="crux-badge ${esc(rating.cls)}">${esc(rating.label)}</span></td>
        <td class="muted">${esc(shareStr)}</td>
      </tr>`;
    }).join('');

    const lcpPhases = [
      ['TTFB', rec.metrics?.largest_contentful_paint_image_time_to_first_byte?.percentiles?.p75],
      ['Load Delay', rec.metrics?.largest_contentful_paint_image_resource_load_delay?.percentiles?.p75],
      ['Load Duration', rec.metrics?.largest_contentful_paint_image_resource_load_duration?.percentiles?.p75],
      ['Render Delay', rec.metrics?.largest_contentful_paint_image_element_render_delay?.percentiles?.p75],
    ]
      .map(([lbl, val]) => {
        const ms = toNum(val as number | string | undefined);
        return ms !== null ? `${lbl}: ${Math.round(ms)} ms` : null;
      })
      .filter((x): x is string => Boolean(x));

    return `
      <h2>UX Report (CrUX) findings</h2>
      <p><span class="crux-badge ${esc(verdict.cls)}">${esc(verdict.label)}</span> · ${esc(scope)} scope (${esc(device)}) for <b>${esc(target)}</b> across ${esc(period)}${res.isTestFixture ? ' (Synthetic test fixture)' : ''}.</p>
      <table class="mini">
        <thead>
          <tr><th>Metric</th><th class="num">p75</th><th>Status</th><th>Distribution Share</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${lcpPhases.length ? `<p class="small muted"><b>LCP Sub-Part Breakdown (p75):</b> ${esc(lcpPhases.join(' · '))}</p>` : ''}
    `;
  }

  function renderLighthouseAuditSectionHtml(): string {
    const res = state.lighthouseData;
    const lhr = res?.lighthouseResult;
    if (!lhr) {
      const msg = res?.error?.message
        ? `Lighthouse audit notice: ${esc(res.error.message)}`
        : 'No Lighthouse report is loaded yet. Open Lighthouse to run a live PageSpeed Insights audit, import a .lhr.json file, or load a Sample Build.';
      return `
        <h2>Lighthouse &amp; Stack Pack findings</h2>
        <p class="muted">${msg}</p>
      `;
    }

    const activePacks = resolveLighthouseStackPacks(lhr, state.lighthouseStackPack);
    const stackSummary = summarizeStackPackGuidance(lhr, activePacks);
    const cats = extractLighthouseCategories(lhr);
    const metrics = extractLabMetrics(lhr);
    const opps = extractOpportunities(lhr);
    const targetUrl =
      lhr.finalDisplayedUrl || lhr.finalUrl || lhr.requestedUrl || res.requestedUrl || '';
    const strategy = (res.strategy || lhr.configSettings?.formFactor || 'mobile').toUpperCase();
    const captured = (lhr.fetchTime || res.analyzedAt || '').slice(0, 19).replace('T', ' ');

    const catRows = cats
      .map(
        (c) => `<tr>
          <td><b>${esc(c.title)}</b></td>
          <td class="num"><b>${c.pct != null ? `${c.pct}/100` : 'N/A'}</b></td>
          <td class="num">${c.passedCount}</td>
          <td class="num">${c.failedCount}</td>
        </tr>`,
      )
      .join('');

    const metricRows = metrics
      .map(
        (m) => `<tr>
          <td><b>${esc(m.shortName)}</b> · ${esc(m.title)}</td>
          <td class="num"><b>${esc(m.displayValue)}</b></td>
          <td class="num">${m.score != null ? `${Math.round(m.score * 100)}` : '–'}</td>
          <td class="num">${m.weight > 0 ? `${m.weight}%` : 'Diagnostic'}</td>
        </tr>`,
      )
      .join('');

    const oppIssuesHtml = opps
      .slice(0, 8)
      .map((o) => {
        const savings: string[] = [];
        if (o.wastedMs > 0) savings.push(`${formatMsCompact(o.wastedMs)} estimated savings`);
        if (o.wastedBytes > 0) savings.push(formatBytesCompact(o.wastedBytes));
        return `<div class="issue"><span class="sev Medium">OPPORTUNITY</span><b>${renderLhDescriptionHtml(o.audit.title)}</b>${savings.length ? ` — ${esc(savings.join(', '))}` : ''}</div>`;
      })
      .join('');

    const nonPerfFailingHtml = ['accessibility', 'best-practices', 'seo']
      .flatMap((catId) => {
        const title = lhr.categories?.[catId]?.title || catId;
        return extractCategoryAudits(lhr, catId).failing.map((f) => ({ title, audit: f.audit }));
      })
      .slice(0, 8)
      .map(
        (item) =>
          `<div class="issue"><span class="sev High">${esc(item.title)}</span><b>${renderLhDescriptionHtml(item.audit.title)}</b>${item.audit.displayValue ? ` (${esc(item.audit.displayValue)})` : ''}</div>`,
      )
      .join('');

    const stackFixesHtml = stackSummary.actionable
      .slice(0, 10)
      .map(
        (entry) =>
          `<div class="issue" style="border-left-color:#9cc14a;background:rgba(156,193,74,0.06)"><span class="lh-pill-stack">${esc(entry.pack.title)}</span> <b>${esc(entry.auditTitle)}</b>${entry.displayValue ? ` (${esc(entry.displayValue)})` : ''}<div class="small muted" style="margin-top:4px">${renderLhDescriptionHtml(entry.advice)}</div></div>`,
      )
      .join('');

    const stackNames = activePacks.length
      ? activePacks
          .map((p) => `${p.title} (${p.source === 'manual' ? 'Manual preview' : p.source === 'lhr' ? 'Lighthouse' : 'Page assets'})`)
          .join(', ')
      : 'None detected';

    return `
      <h2>Lighthouse &amp; Stack Pack findings</h2>
      <p><b>${esc(strategy)}</b> emulation${lhr.lighthouseVersion ? ` (Lighthouse v${esc(lhr.lighthouseVersion)})` : ''} for <b>${esc(targetUrl)}</b>${captured ? ` · ${esc(captured)} UTC` : ''}${res.isTestFixture ? ' (Synthetic test fixture)' : ''}.<br><span class="small muted">Active Stack Packs: ${esc(stackNames)}</span></p>
      <table class="mini">
        <thead>
          <tr><th>Category</th><th class="num">Score</th><th class="num">Passed</th><th class="num">Issues</th></tr>
        </thead>
        <tbody>${catRows}</tbody>
      </table>
      <h3>Lab Performance Metrics</h3>
      <table class="mini">
        <thead>
          <tr><th>Metric</th><th class="num">Value</th><th class="num">Score</th><th class="num">Weight</th></tr>
        </thead>
        <tbody>${metricRows}</tbody>
      </table>
      ${oppIssuesHtml || nonPerfFailingHtml ? `<h3>Key Opportunities &amp; Failing Audits</h3>${oppIssuesHtml}${nonPerfFailingHtml}` : ''}
      ${stackFixesHtml ? `<h3>Stack Pack Recommendations</h3>${stackFixesHtml}` : ''}
    `;
  }

  function renderReport(): void {
    const reportOut = $('#reportOut');
    if (!reportOut || !state.data || !state.data.keywords.length) return;
    const { d, m, main, secs, avg, clusters } = reportModel();
    const checks: Array<[string, boolean]> = [
      ['Title', main.in_title],
      ['H1', main.in_h1],
      ['URL slug', main.in_url],
      ['Meta description', main.in_meta],
      [
        'Opening copy (first 10%)',
        main.first_position != null && main.first_position <= 10,
      ],
      ['Subheadings (H2/H3)', main.h2_count + main.h3_count > 0],
    ];
    const sup = d.keywords
      .filter((k) => k.tier !== 'Long-tail')
      .slice(1, 9)
      .map((k) => k.keyword);
    const page = d.sections.find((s) => s.level === 0)!;

    const rows = (s: SectionEntry): string => {
      const kids = s.children
        .map((c) => d.sections.find((x) => x.id === c))
        .filter((x): x is SectionEntry => Boolean(x));
      const self =
        s.level === 0
          ? ''
          : `<div class="sec ${esc(s.alignment_label)}" style="margin-left:${Math.max(0, s.level - 1) * 18}px">
        <span class="score">${esc(s.alignment_label)} support · ${s.alignment}/100 · ${s.cumulative_word_count} words</span>
        <h3><span class="lvl">${esc(s.tag.toUpperCase())}</span>${esc(s.heading)}</h3>
        <p>${sectionSentence(s)}</p>
        ${s.notes.length ? `<ul>${s.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>`;
      return self + kids.map(rows).join('');
    };

    reportOut.innerHTML = `
      <h2>Page Structure report</h2>
      <p class="lede">${esc(m.title || d.url)}<br><span class="small muted">${esc(d.url)} · analysed ${esc(d.analyzed_at.replace('T', ' ').replace('+00:00', ' UTC'))}</span></p>
      <p>The page's main topic is <span class="kw">${esc(main.keyword)}</span>. It is supported by ${clusters.length} sub-topic cluster${clusters.length === 1 ? '' : 's'}${clusters.length ? ` (${listJoin(clusters.slice(0, 6).map((c) => esc(c.label)))})` : ''}
        across ${secs.length} sections and ${fmt(m.word_count)} words of body copy. ${sup.length ? `The strongest secondary signals are ${listJoin(sup.map(esc))}.` : ''}
        On average, headings are backed up by their copy at <b>${avg}/100</b>.</p>

      <h2>Main topic placement</h2>
      <p>Where <span class="kw">${esc(main.keyword)}</span> appears in the page's most important positions:</p>
      <div class="checks">${checks.map(([l, ok]) => `<div class="check"><b style="color:${ok ? 'var(--ok)' : 'var(--danger)'}">${ok ? '✓ Present' : '✗ Missing'}</b>${l}</div>`).join('')}</div>
      <p class="small muted">Frequency ${main.frequency} · density ${main.density}% · appears in ${main.section_count} sections.</p>

      <h2>Top keywords</h2>
      <table class="mini"><thead><tr><th>Keyword</th><th class="num">Relevance</th>${d.keywords.some((k) => k.search_volume != null) ? `<th class="num">Search Vol. <span class="tag-bing">Bing</span></th>` : ''}${d.keywords.some((k) => k.seodata_volume != null) ? `<th class="num">Monthly Vol. <span class="tag-seodata">seodata</span></th>` : ''}<th>Tier</th><th>Cluster</th><th class="num">Freq.</th><th>Key placements</th></tr></thead><tbody>
      ${d.keywords
        .slice(0, 15)
        .map(
          (k) => `<tr><td>${esc(k.keyword)}</td><td class="num"><b>${k.relevance}</b></td>${d.keywords.some((x) => x.search_volume != null) ? `<td class="num font-mono">${k.search_volume != null ? `<b>${fmt(k.search_volume)}</b> <span class="tag-bing">Bing</span>` : '–'}</td>` : ''}${d.keywords.some((x) => x.seodata_volume != null) ? `<td class="num font-mono">${k.seodata_volume != null ? `<b>${fmt(k.seodata_volume)}</b> <span class="tag-seodata">seodata</span>` : '–'}</td>` : ''}<td><span class="tier ${esc(k.tier)}">${esc(k.tier)}</span></td><td>${esc(k.cluster)}</td><td class="num">${k.frequency}</td>
        <td>${[k.in_title && 'Title', k.in_h1 && 'H1', k.in_url && 'URL', k.in_meta && 'Meta', k.h2_count && `H2×${k.h2_count}`, k.h3_count && `H3×${k.h3_count}`].filter(Boolean).join(', ') || 'Copy only'}</td></tr>`
        )
        .join('')}
      </tbody></table>

      <h2>Topic clusters</h2>
      ${
        clusters
          .slice(0, 10)
          .map((c) => {
            const ks = c.keywords
              .slice(0, 7)
              .map((id) => state.kwById[id])
              .filter(Boolean);
            return `<p><span class="kw">${esc(c.label)}</span> (${c.keywords.length} terms, avg relevance ${c.avg_relevance}): ${ks.map((k) => `${esc(k.keyword)} <span class="muted mono">${k.relevance}</span>`).join(', ')}.</p>`;
          })
          .join('') || '<p>No distinct sub-topic clusters were detected.</p>'
      }

      <h2>Section-by-section</h2>
      <p class="small muted">For each heading: the keywords it targets, and the copy terms beneath it that support it (mentions in that section, including its sub-sections). Support score blends whether heading keywords recur in the copy (50%), related supporting terms (30%) and section depth (20%).</p>
      ${page.heading_keywords.length ? `<div class="sec"><h3><span class="lvl">TITLE</span>${esc(m.title)}</h3><p>The title targets ${listJoin(page.heading_keywords.map((h) => `<span class="kw">${esc(h.keyword)}</span>`))}.</p></div>` : ''}
      ${rows(page)}

      <h2>Issues &amp; recommendations</h2>
      ${d.issues.map((i) => `<div class="issue"><span class="sev ${esc(i.severity)}">${esc(i.severity)}</span>${esc(i.message)}</div>`).join('') || '<p>No on-page issues detected.</p>'}

      <h2>Data Sources &amp; Citations</h2>
      <div class="issue" style="border-left-color:var(--accent);background:rgba(0,229,255,0.06);margin-bottom:10px">
        <span class="sev" style="background:rgba(0,229,255,0.18);color:var(--accent);border-color:rgba(0,229,255,0.4)">CITATION</span>
        Bing search volume data cited in this report is sourced from the <b>Microsoft Bing Webmaster Tools API</b> (<code>GetKeywordStats</code>). Metrics reflect organic search query impressions across the Bing network.
      </div>
      <div class="issue" style="border-left-color:var(--ok);background:rgba(156,193,74,0.06);margin-bottom:16px">
        <span class="sev" style="background:rgba(156,193,74,0.16);color:#b5d27a;border-color:rgba(156,193,74,0.4)">CITATION</span>
        Monthly search volume, USD CPC, and competition metrics labelled <code>seodata</code> are sourced from the <b>seodata.dev API</b> (<code>GET /v1/keyword</code>).
      </div>

      <h2>How relevance is estimated</h2>
      <p class="method">Every 1–4 word phrase on the page is a candidate. Its score adds placement weights (title 10, H1 8, URL 6, H2 5, meta description 5, H3 3, H4–H6 2, bold and alt text 1.5, anchor text 1) to body frequency with diminishing returns, plus bonuses for appearing early in the copy, being spread across many sections and being an exact match for the title/H1. Longer phrases get a specificity multiplier, and fragments that only appear inside a longer phrase are discounted. Scores are normalised so the strongest keyword is 100. Tiers: Primary ≥ 65, Secondary ≥ 45, Supporting ≥ 25, Long-tail below. Scores are on-page estimates only and don't include search volume or competition.</p>

      ${renderCruxAuditSectionHtml()}

      ${renderLighthouseAuditSectionHtml()}`;
  }

  function buildMarkdown(): string {
    if (!state.data || !state.data.keywords.length) return '';
    const { d, m, main, secs, avg, clusters } = reportModel();
    const L: string[] = [
      `# Page Structure report: ${m.title || d.url}`,
      '',
      `- URL: ${d.url}`,
      `- Analysed: ${d.analyzed_at}`,
      `- Main topic: **${main.keyword}**`,
      `- ${fmt(m.word_count)} words · ${secs.length} sections · ${d.keywords.length} keywords · heading support ${avg}/100`,
      '',
      '## Main topic placement',
      '',
      ...(
        [
          ['Title', main.in_title],
          ['H1', main.in_h1],
          ['URL', main.in_url],
          ['Meta description', main.in_meta],
          ['Opening copy', main.first_position != null && main.first_position <= 10],
        ] as Array<[string, boolean]>
      ).map(([l, ok]) => `- [${ok ? 'x' : ' '}] ${l}`),
      '',
      '## Top keywords',
      '',
      d.keywords.some((k) => k.search_volume != null) || d.keywords.some((k) => k.seodata_volume != null)
        ? `| Keyword | Relevance |${d.keywords.some((k) => k.search_volume != null) ? ' Bing Search Vol. |' : ''}${d.keywords.some((k) => k.seodata_volume != null) ? ' Seodata Vol. |' : ''} Tier | Cluster | Freq |`
        : '| Keyword | Relevance | Tier | Cluster | Freq |',
      d.keywords.some((k) => k.search_volume != null) || d.keywords.some((k) => k.seodata_volume != null)
        ? `|---|---:|${d.keywords.some((k) => k.search_volume != null) ? '---:|' : ''}${d.keywords.some((k) => k.seodata_volume != null) ? '---:|' : ''}---|---|---:|`
        : '|---|---:|---|---|---:|',
      ...d.keywords
        .slice(0, 20)
        .map((k) => {
          const hasBingCol = d.keywords.some((x) => x.search_volume != null);
          const hasSeodataCol = d.keywords.some((x) => x.seodata_volume != null);
          const bingCol = hasBingCol
            ? ` ${k.search_volume != null ? `${fmt(k.search_volume)} (Source: Microsoft Bing API)` : '–'} |`
            : '';
          const seodataCol = hasSeodataCol
            ? ` ${k.seodata_volume != null ? `${fmt(k.seodata_volume)}/mo (Source: seodata.dev API)` : '–'} |`
            : '';
          return `| ${k.keyword} | ${k.relevance} |${bingCol}${seodataCol} ${k.tier} | ${k.cluster} | ${k.frequency} |`;
        }),
      '',
      '## Topic clusters',
      '',
      ...clusters.map(
        (c) =>
          `- **${c.label}** (${c.keywords.length}): ${c.keywords
            .slice(0, 8)
            .map((id) => state.kwById[id]?.keyword || id)
            .join(', ')}`
      ),
      '',
      '## Section-by-section',
      '',
    ];
    secs.forEach((s) => {
      L.push(
        `### ${s.tag.toUpperCase()}: ${s.heading}`,
        '',
        `*${s.alignment_label} support (${s.alignment}/100) · ${s.cumulative_word_count} words*`,
        '',
        sectionSentence(s, true),
        ''
      );
      s.notes.forEach((n) => L.push(`- ${n}`));
      if (s.notes.length) L.push('');
    });
    L.push(
      '## Issues',
      '',
      ...d.issues.map((i) => `- **${i.severity}**: ${i.message}`)
    );
    if (d.keywords.some((k) => k.search_volume != null)) {
      L.push(
        '',
        '---',
        '*Bing search volume data source: Microsoft Bing API (Webmaster Tools GetKeywordStats) - Organic search query impressions.*'
      );
    }
    if (d.keywords.some((k) => k.seodata_volume != null)) {
      L.push(
        '',
        '*Seodata keyword volume data source: seodata.dev API (GET /v1/keyword) - Monthly search volume, CPC & competition.*'
      );
    }

    const cruxRes = state.cruxData?.record ? state.cruxData : state.cruxCompare?.resA;
    L.push('');
    if (cruxRes?.record) {
      L.push(buildCruxMarkdown(cruxRes));
    } else {
      L.push('## UX Report (CrUX) findings', '', 'No CrUX real-user UX data loaded for this report.');
    }

    L.push('');
    if (state.lighthouseData?.lighthouseResult) {
      const lhMd = buildLighthouseMarkdown(state.lighthouseData, state.lighthouseStackPack).replace(
        /^# /m,
        '### ',
      );
      L.push('## Lighthouse & Stack Pack findings', '', lhMd);
    } else {
      L.push('## Lighthouse & Stack Pack findings', '', 'No Lighthouse audit report loaded for this report.');
    }
    return L.join('\n');
  }

  $('#dlMd')?.addEventListener('click', () => {
    download(
      buildMarkdown(),
      `${slug(state.data?.url)}-page-structure-report.md`,
      'text/markdown'
    );
  });

  $('#printRep')?.addEventListener('click', () => window.print());

  return { renderReport };
}
