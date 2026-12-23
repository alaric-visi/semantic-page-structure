import './styles.css';
import type { AnalysisResult } from './lib/types';
import {
  getBingConfig,
  getCruxConfig,
  getJinaConfig,
  getLighthouseConfig,
  getSeodataConfig,
} from './lib/api-keys';
import { fetchKeywordVolumeBatch } from './lib/bing-service';
import { fetchSeodataVolumeBatch } from './lib/seodata-service';
import type { CruxApiResponse } from './lib/crux-service';
import type { LighthouseReportResponse } from './lib/lighthouse-service';
import {
  NAV_TITLES,
  attachHooks,
  createStudio,
  type ClientKeyword,
  type NavRoute,
} from './studio/context';
import { createReportView } from './studio/report-view';
import { createCruxView } from './studio/crux-view';
import { createLighthouseView } from './studio/lighthouse-view';
import { createDataLayerView } from './studio/datalayer-view';
import { createTextView } from './studio/text-view';
import { createTableView } from './studio/table-view';
import { createDetailView } from './studio/detail-view';
import { createGraphView } from './studio/graph-view';
import { createOverviewView } from './studio/overview-view';
import { createOnPageView } from './studio/onpage-view';
import { createResearchView } from './studio/research-view';
import { createClassifierView } from './studio/classifier-view';
import { createMarkdownEditorView } from './studio/markdown-editor-view';
import { createKeysView } from './studio/keys-view';
import { SAMPLE_HTML, SAMPLE_URL } from './studio/sample-page';
import { isHttpUrl } from './lib/url';
import { buildRouteUrl, resolveInitialRoute } from './lib/routes';

// The offline fixture is large and only needed for "Load Test Data" and the
// CrUX demo, so it is loaded on demand and kept out of the main bundle.
const loadTestFixtures = () => import('./lib/test-data');

function initStudio(): void {
  const rootEl = document.getElementById('page-structure-studio');
  if (!rootEl) return;

  const studio = createStudio(rootEl);
  const { $, $$, esc, fmt, state } = studio;

  // Functions still defined in this file that views call through studio.
  // (Function declarations are hoisted, so they can be attached up front.)
  attachHooks(studio, { setActiveNav, showErr });

  // The API key forms are saved/tested by their buttons; stop Enter from
  // submitting them (which would reload the page with the key in the URL).
  // Done here rather than with inline onsubmit so the CSP can forbid inline script.
  document.querySelectorAll<HTMLFormElement>('form.api-card-form').forEach((form) =>
    form.addEventListener('submit', (e) => e.preventDefault())
  );

  // ------------------------------------------------------------------ Unified Navigation & Fullscreen

  const panelInputEl = $('#panel-input');
  const panelOutputEl = $('#panel-output');
  const pageResearch = $('#page-research');
  const pageClassifier = $('#page-classifier');
  const pageEditor = $('#page-editor');
  const pageMethodology = $('#page-methodology');
  const pageApiKeys = $('#page-api-keys');
  const topbarTitleEl = $('#topbar-title');
  const btnMobileMenu = $<HTMLButtonElement>('#btn-mobile-menu');
  const btnSidebarCollapse = $<HTMLButtonElement>('#btn-sidebar-collapse');
  const btnTopbarAnalyze = $<HTMLButtonElement>('#btn-topbar-analyze');
  const SIDEBAR_COLLAPSED_KEY = 'ps_sidebar_collapsed_v1';

  const isMobileViewport = () => window.matchMedia('(max-width: 1024px)').matches;

  function applyDesktopSidebarCollapsed(collapsed: boolean, persist = true): void {
    rootEl!.classList.toggle('sidebar-collapsed', collapsed);
    btnMobileMenu?.setAttribute('aria-expanded', String(!collapsed));
    if (persist) {
      try {
        window.localStorage?.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
      } catch {
        // Ignore storage quota errors
      }
    }
    if (state.data && rootEl!.getAttribute('data-nav') === 'graph') {
      requestAnimationFrame(() => studio.renderGraph());
    }
  }

  function toggleLeftSidebar(): void {
    if (isMobileViewport()) {
      const isOpen = rootEl!.classList.toggle('sidebar-open');
      btnMobileMenu?.setAttribute('aria-expanded', String(isOpen));
    } else {
      const nextCollapsed = !rootEl!.classList.contains('sidebar-collapsed');
      applyDesktopSidebarCollapsed(nextCollapsed, true);
    }
  }

  // Restore saved desktop collapse preference
  try {
    if (!isMobileViewport() && window.localStorage?.getItem(SIDEBAR_COLLAPSED_KEY) === '1') {
      applyDesktopSidebarCollapsed(true, false);
    }
  } catch {
    // Ignore storage read errors
  }

  const graphPanelEl = $('#p-graph');
  const graphFullscreenBtn = $<HTMLButtonElement>('#graphFullscreenBtn');
  const graphExitFullscreenBtn = $<HTMLButtonElement>('#graphExitFullscreenBtn');

  function setGraphFullscreen(on: boolean, moveFocus = false): void {
    if (!graphPanelEl) return;
    const wasOn = graphPanelEl.classList.contains('is-fullscreen');
    if (wasOn === on) return;
    graphPanelEl.classList.toggle('is-fullscreen', on);
    rootEl!.classList.toggle('is-graph-fullscreen', on);
    graphFullscreenBtn?.setAttribute('aria-pressed', String(on));
    if (moveFocus) {
      (on ? graphExitFullscreenBtn : graphFullscreenBtn)?.focus();
    }
    if (state.data && graphPanelEl.classList.contains('on')) {
      requestAnimationFrame(() => studio.renderGraph());
    }
  }

  function setActiveNav(
    route: NavRoute,
    opts: { replace?: boolean; skipHistory?: boolean } = {}
  ): void {
    const prevRoute = rootEl!.getAttribute('data-nav');
    let target: NavRoute = route;
    if (
      !state.data &&
      target !== 'analyze' &&
      target !== 'keys' &&
      target !== 'research' &&
      target !== 'classifier' &&
      target !== 'editor' &&
      target !== 'methodology'
    ) {
      target = 'analyze';
    }

    if (target !== 'graph') setGraphFullscreen(false);

    rootEl!.setAttribute('data-nav', target);
    rootEl!.classList.remove('sidebar-open');
    btnMobileMenu?.setAttribute('aria-expanded', 'false');

    if (target === 'keys') {
      rootEl!.setAttribute('data-active-page', 'keys');
      pageApiKeys?.removeAttribute('hidden');
      pageResearch?.setAttribute('hidden', '');
      pageClassifier?.setAttribute('hidden', '');
      pageEditor?.setAttribute('hidden', '');
      pageMethodology?.setAttribute('hidden', '');
      if (panelInputEl) panelInputEl.hidden = true;
      if (panelOutputEl) panelOutputEl.hidden = true;
      studio.syncBingFormFromStorage();
      studio.syncCruxFormFromStorage();
      studio.syncSeodataFormFromStorage();
      studio.syncLighthouseFormFromStorage();
      studio.syncJinaFormFromStorage();
    } else if (target === 'research') {
      rootEl!.setAttribute('data-active-page', 'research');
      pageApiKeys?.setAttribute('hidden', '');
      pageResearch?.removeAttribute('hidden');
      pageClassifier?.setAttribute('hidden', '');
      pageEditor?.setAttribute('hidden', '');
      pageMethodology?.setAttribute('hidden', '');
      if (panelInputEl) panelInputEl.hidden = true;
      if (panelOutputEl) panelOutputEl.hidden = true;
      studio.renderResearch();
    } else if (target === 'classifier') {
      rootEl!.setAttribute('data-active-page', 'classifier');
      pageApiKeys?.setAttribute('hidden', '');
      pageResearch?.setAttribute('hidden', '');
      pageClassifier?.removeAttribute('hidden');
      pageEditor?.setAttribute('hidden', '');
      pageMethodology?.setAttribute('hidden', '');
      if (panelInputEl) panelInputEl.hidden = true;
      if (panelOutputEl) panelOutputEl.hidden = true;
      studio.renderClassifier();
    } else if (target === 'editor') {
      rootEl!.setAttribute('data-active-page', 'editor');
      pageApiKeys?.setAttribute('hidden', '');
      pageResearch?.setAttribute('hidden', '');
      pageClassifier?.setAttribute('hidden', '');
      pageEditor?.removeAttribute('hidden');
      pageMethodology?.setAttribute('hidden', '');
      if (panelInputEl) panelInputEl.hidden = true;
      if (panelOutputEl) panelOutputEl.hidden = true;
      studio.renderMarkdownEditor();
    } else if (target === 'methodology') {
      rootEl!.setAttribute('data-active-page', 'methodology');
      pageApiKeys?.setAttribute('hidden', '');
      pageResearch?.setAttribute('hidden', '');
      pageClassifier?.setAttribute('hidden', '');
      pageEditor?.setAttribute('hidden', '');
      pageMethodology?.removeAttribute('hidden');
      if (panelInputEl) panelInputEl.hidden = true;
      if (panelOutputEl) panelOutputEl.hidden = true;
    } else {
      rootEl!.removeAttribute('data-active-page');
      pageApiKeys?.setAttribute('hidden', '');
      pageResearch?.setAttribute('hidden', '');
      pageClassifier?.setAttribute('hidden', '');
      pageEditor?.setAttribute('hidden', '');
      pageMethodology?.setAttribute('hidden', '');

      if (target === 'analyze') {
        if (panelInputEl) panelInputEl.hidden = false;
        if (panelOutputEl) panelOutputEl.hidden = true;
      } else {
        if (panelInputEl) panelInputEl.hidden = true;
        if (panelOutputEl) panelOutputEl.hidden = false;
        $$('.view-panel').forEach((p) =>
          p.classList.toggle('on', p.id === `p-${target}`)
        );
        if (target === 'graph' && state.data) {
          requestAnimationFrame(() => studio.renderGraph());
        } else if (target === 'ux') {
          studio.renderCruxReport();
        } else if (target === 'lighthouse') {
          studio.renderLighthouseReport();
        }
      }
    }

    $$<HTMLButtonElement>('.nav-item[data-nav]').forEach((item) => {
      const isActive = item.dataset.nav === target;
      item.classList.toggle('is-active', isActive);
      if (item.hasAttribute('data-tab')) {
        item.setAttribute('aria-selected', String(isActive));
      }
    });

    const titleLabel = NAV_TITLES[target] || 'Overview';
    if (topbarTitleEl) {
      topbarTitleEl.textContent = titleLabel;
    }
    document.title =
      target === 'analyze'
        ? 'Semantic Page Structure: Topical Authority, Heading Hierarchy & Keyword Relevance'
        : `${titleLabel} | Semantic Page Structure`;

    if (!opts.skipHistory && typeof window !== 'undefined' && window.history) {
      const nextUrl = buildRouteUrl(target, window.location.search);
      const currentUrl = window.location.pathname + window.location.search;
      if (currentUrl !== nextUrl || window.location.hash) {
        if (opts.replace) {
          window.history.replaceState({ nav: target }, '', nextUrl);
        } else {
          window.history.pushState({ nav: target }, '', nextUrl);
        }
      }
    }

    if (prevRoute !== target) {
      window.scrollTo({ top: 0, left: 0 });
    }
  }

  window.addEventListener('popstate', () => {
    const resolved = resolveInitialRoute(window.location) || 'analyze';
    setActiveNav(resolved, { skipHistory: true });
  });

  btnMobileMenu?.addEventListener('click', toggleLeftSidebar);
  btnSidebarCollapse?.addEventListener('click', toggleLeftSidebar);

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
      e.preventDefault();
      toggleLeftSidebar();
    }
  });

  $$<HTMLElement>('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      const nav = el.dataset.nav as NavRoute | undefined;
      if (nav) setActiveNav(nav);
    });
  });

  const openAnalyzeFocus = () => {
    setActiveNav('analyze');
    setTimeout(() => $<HTMLInputElement>('#url')?.focus(), 40);
  };
  btnTopbarAnalyze?.addEventListener('click', openAnalyzeFocus);

  graphFullscreenBtn?.addEventListener('click', () => {
    setGraphFullscreen(true, true);
  });

  graphExitFullscreenBtn?.addEventListener('click', () => {
    setGraphFullscreen(false, true);
  });

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (rootEl?.getAttribute('data-active-page') === 'keys') {
        studio.closeApiKeysPage();
        return;
      }
      if (graphPanelEl?.classList.contains('is-fullscreen')) {
        setGraphFullscreen(false, true);
      }
    }
  });

  // ------------------------------------------------------------------ API Keys page (src/studio/keys-view.ts)
  attachHooks(studio, createKeysView(studio));

  // Global delegation for opening API keys, view jumps, and single keyword Bing fetch
  rootEl?.addEventListener('click', (e) => {
    const jumpTarget = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-jump-nav]'
    );
    if (jumpTarget) {
      e.preventDefault();
      const nav = jumpTarget.dataset.jumpNav as NavRoute | undefined;
      if (nav) setActiveNav(nav);
      return;
    }

    const target = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-action="open-keys"], .btn-table-key-link:not([id^="btnDetailFetch"]):not([id^="btnOverviewFetch"])'
    );
    if (target) {
      e.preventDefault();
      studio.openApiKeysPage();
      return;
    }

    const fetchBtn = (e.target as HTMLElement).closest<HTMLButtonElement>(
      '[data-action="fetch-one"]'
    );
    if (fetchBtn) {
      e.preventDefault();
      const kw = fetchBtn.dataset.kw;
      const id = fetchBtn.dataset.id;
      const bing = getBingConfig();
      if (!bing?.key) {
        studio.openApiKeysPage();
        return;
      }
      if (kw) {
        fetchBtn.disabled = true;
        const origHtml = fetchBtn.innerHTML;
        fetchBtn.innerHTML = `<span class="muted small">…</span> <span class="tag-bing">Bing</span>`;
        fetchKeywordVolumeBatch([kw], bing)
          .then((res) => {
            const vol = res[kw];
            if (vol != null && state.data) {
              const k = state.data.keywords.find(
                (x) => x.keyword === kw || x.id === id
              );
              if (k) k.search_volume = vol;
              if (id && state.kwById[id]) state.kwById[id].search_volume = vol;
              studio.renderTable();
              studio.renderSummary();
              studio.renderReport();
              if (state.selected) {
                const selNode = state.kwById[state.selected];
                if (selNode) studio.renderDetail({ type: 'kw', ref: selNode });
              }
            } else {
              fetchBtn.disabled = false;
              fetchBtn.innerHTML = origHtml;
            }
          })
          .catch(() => {
            fetchBtn.disabled = false;
            fetchBtn.innerHTML = origHtml;
          });
      }
      return;
    }

    const fetchSeodataBtn = (e.target as HTMLElement).closest<HTMLButtonElement>(
      '[data-action="fetch-one-seodata"]'
    );
    if (fetchSeodataBtn) {
      e.preventDefault();
      const kw = fetchSeodataBtn.dataset.kw;
      const id = fetchSeodataBtn.dataset.id;
      const seodata = getSeodataConfig();
      if (!seodata) {
        studio.openApiKeysPage();
        return;
      }
      if (kw) {
        fetchSeodataBtn.disabled = true;
        const origHtml = fetchSeodataBtn.innerHTML;
        fetchSeodataBtn.innerHTML = `<span class="muted small">…</span> <span class="tag-seodata">seodata</span>`;
        fetchSeodataVolumeBatch([kw], seodata)
          .then(({ metrics }) => {
            const m = metrics[kw];
            if (m && m.volume != null && state.data) {
              const k = state.data.keywords.find(
                (x) => x.keyword === kw || x.id === id
              );
              if (k) {
                k.seodata_volume = m.volume;
                k.seodata_cpc = m.cpc ?? null;
                k.seodata_competition = m.competition ?? null;
                k.seodata_country = m.country ?? null;
              }
              if (id && state.kwById[id]) {
                state.kwById[id].seodata_volume = m.volume;
                state.kwById[id].seodata_cpc = m.cpc ?? null;
                state.kwById[id].seodata_competition = m.competition ?? null;
                state.kwById[id].seodata_country = m.country ?? null;
              }
              studio.renderTable();
              studio.renderSummary();
              studio.renderReport();
              if (state.selected) {
                const selNode = state.kwById[state.selected];
                if (selNode) studio.renderDetail({ type: 'kw', ref: selNode });
              }
            } else {
              fetchSeodataBtn.disabled = false;
              fetchSeodataBtn.innerHTML = origHtml;
            }
          })
          .catch(() => {
            fetchSeodataBtn.disabled = false;
            fetchSeodataBtn.innerHTML = origHtml;
          });
      }
      return;
    }
  });

  // ------------------------------------------------------------------ Fetch & Input Controls
  const toggleHtmlBtn = $<HTMLButtonElement>('#toggleHtml');
  const htmlBox = $('#htmlBox');
  const inputModeBadge = $('#input-mode-badge');

  toggleHtmlBtn?.addEventListener('click', () => {
    if (!htmlBox || !toggleHtmlBtn) return;
    const open = htmlBox.style.display === 'flex';
    htmlBox.style.display = open ? 'none' : 'flex';
    toggleHtmlBtn.textContent = open ? 'Paste HTML instead' : 'Hide HTML box';
    if (inputModeBadge) {
      inputModeBadge.textContent = open ? 'URL Fetch' : 'Pasted HTML';
    }
  });

  $$<HTMLButtonElement>('.demo').forEach((b) => {
    b.addEventListener('click', () => {
      const urlInput = $<HTMLInputElement>('#url');
      if (urlInput && b.dataset.url) {
        urlInput.value = b.dataset.url;
        if (htmlBox && htmlBox.style.display === 'flex') {
          htmlBox.style.display = 'none';
          if (toggleHtmlBtn) toggleHtmlBtn.textContent = 'Paste HTML instead';
          if (inputModeBadge) inputModeBadge.textContent = 'URL Fetch';
        }
        analyze();
      }
    });
  });

  const runInstantSample = () => {
    const urlInput = $<HTMLInputElement>('#url');
    const htmlInput = $<HTMLTextAreaElement>('#html');
    if (urlInput) urlInput.value = SAMPLE_URL;
    if (htmlInput) htmlInput.value = SAMPLE_HTML;
    if (htmlBox) htmlBox.style.display = 'flex';
    if (toggleHtmlBtn) toggleHtmlBtn.textContent = 'Hide HTML box';
    if (inputModeBadge) inputModeBadge.textContent = 'Pasted HTML';
    void analyze(true);
  };

  async function loadTestData(lhBuildPreset = 'wordpress'): Promise<void> {
    const {
      getTestAnalysisData,
      getTestCruxData,
      getTestJinaData,
      getTestLighthouseData,
    } = await loadTestFixtures();
    const testData = getTestAnalysisData();
    const lhFixture = getTestLighthouseData(lhBuildPreset);
    const urlInput = $<HTMLInputElement>('#url');
    const lhDemoBuildSel = $<HTMLSelectElement>('#lhDemoBuildSel');
    const lhTargetUrl = $<HTMLInputElement>('#lhTargetUrl');
    if (urlInput) urlInput.value = testData.url;
    if (htmlBox && htmlBox.style.display === 'flex') {
      htmlBox.style.display = 'none';
      if (toggleHtmlBtn) toggleHtmlBtn.textContent = 'Paste HTML instead';
      if (inputModeBadge) inputModeBadge.textContent = 'URL Fetch';
    }
    showErr('');
    state.jinaData = getTestJinaData(testData.url);
    state.jinaError = null;
    load(testData, getTestCruxData(), lhFixture);
    if (lhDemoBuildSel) lhDemoBuildSel.value = lhBuildPreset;
    if (lhTargetUrl && lhFixture.requestedUrl) lhTargetUrl.value = lhFixture.requestedUrl;
  }

  $('#demoSampleHtml')?.addEventListener('click', runInstantSample);
  $('#emptySampleBtn')?.addEventListener('click', runInstantSample);
  $('#btnLoadTestData')?.addEventListener('click', () => void loadTestData());
  $('#navLoadTestData')?.addEventListener('click', () => void loadTestData());

  const useJinaAnalyzeCheck = $<HTMLInputElement>('#useJinaAnalyzeCheck');
  const analyzeJinaSetupLink = $<HTMLButtonElement>('#analyzeJinaSetupLink');

  function syncAnalyzeJinaControl(): void {
    const jina = getJinaConfig();
    if (useJinaAnalyzeCheck) {
      useJinaAnalyzeCheck.checked = Boolean(jina?.key && jina?.useForAnalyzeFallback);
    }
    if (analyzeJinaSetupLink) {
      analyzeJinaSetupLink.textContent = jina?.key
        ? 'Jina Key Active · Settings'
        : 'Connect Jina Key ↗';
    }
  }
  syncAnalyzeJinaControl();

  analyzeJinaSetupLink?.addEventListener('click', () => {
    studio.openApiKeysPage();
  });

  // Synchronise Jina Analyze option whenever keys change via Integrations
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('#btnSaveJinaKey, #btnTestJinaKey, #btnRemoveJinaKey, #btnClearAllKeys, #btn-back-to-studio')
    ) {
      setTimeout(syncAnalyzeJinaControl, 0);
    }
  });

  const form = $<HTMLFormElement>('#f');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    analyze();
  });

  function showErr(m: string): void {
    const b = $('#err');
    if (!b) return;
    b.textContent = m;
    b.style.display = m ? 'block' : 'none';
  }

  async function analyze(loadSampleTelemetry = false): Promise<void> {
    const urlInput = $<HTMLInputElement>('#url');
    const htmlInput = $<HTMLTextAreaElement>('#html');
    const goBtn = $<HTMLButtonElement>('#go');
    const loadingEl = $('#loading');

    const url = urlInput?.value.trim() || '';
    const html =
      htmlBox?.style.display === 'flex' ? htmlInput?.value || '' : '';
    const wantsJina = Boolean(useJinaAnalyzeCheck?.checked && !html);
    const jina = getJinaConfig();

    if (!url && !html.trim()) {
      showErr('Enter a URL (or paste HTML) to analyse.');
      return;
    }

    if (wantsJina && !jina?.key) {
      showErr('Connect your Jina AI Reader API key in Integrations to use the Jina browser engine.');
      return;
    }

    showErr('');
    if (goBtn) goBtn.disabled = true;
    if (loadingEl) loadingEl.style.display = 'inline-flex';

    try {
      const r = await fetch('/api/page-structure/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          wantsJina && jina
            ? {
                url,
                html,
                useJina: true,
                jinaApiKey: jina.key,
                jinaEngine: jina.engine || 'browser',
                jinaRemoveOverlay: Boolean(jina.removeOverlay),
              }
            : { url, html }
        ),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      if (loadSampleTelemetry) {
        const { getTestCruxData, getTestJinaData, getTestLighthouseData } = await loadTestFixtures();
        state.jinaData = getTestJinaData((j as AnalysisResult).url);
        load(j as AnalysisResult, getTestCruxData(), getTestLighthouseData());
      } else {
        load(j as AnalysisResult);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setActiveNav('analyze');
      showErr(msg);
    } finally {
      if (goBtn) goBtn.disabled = false;
      if (loadingEl) loadingEl.style.display = 'none';
    }
  }

  /** Renders an analysis. Passing testCrux/testLighthouse marks it as offline test data: no live API calls. */
  function load(
    d: AnalysisResult,
    testCrux?: CruxApiResponse,
    testLighthouse?: LighthouseReportResponse,
  ): void {
    const skipAutoFetch = testCrux !== undefined;
    state.data = d;
    if (!skipAutoFetch) {
      state.jinaData = null;
    }
    state.jinaError = null;
    state.jinaLoading = false;
    state.selected = null;
    const kwEntries: [string, ClientKeyword][] = d.keywords.map((k) => [
      k.id,
      { ...k, _inHeadings: [], _supports: [] },
    ]);
    state.kwById = Object.fromEntries(kwEntries);
    state.secById = Object.fromEntries(d.sections.map((s) => [s.id, s]));

    d.sections.forEach((s) => {
      s.heading_keywords.forEach((h) => {
        if (state.kwById[h.id]) state.kwById[h.id]._inHeadings.push(s.id);
      });
      s.supporting_keywords.forEach((h) => {
        if (state.kwById[h.id]) state.kwById[h.id]._supports.push(s.id);
      });
    });

    const emptyEl = $('#empty');
    const resultsEl = $('#results');
    const summaryWrap = $('#summaryWrap');
    if (emptyEl) emptyEl.hidden = true;
    if (resultsEl) resultsEl.hidden = false;
    if (summaryWrap) summaryWrap.hidden = false;

    const cs = $<HTMLSelectElement>('#clusterSel');
    if (cs) {
      cs.innerHTML =
        `<option value="all">All clusters</option>` +
        ['Main topic', ...d.clusters.map((c) => c.label)]
          .map((l) => `<option value="${esc(l)}">${esc(l)}</option>`)
          .join('');
    }
    state.cluster = 'all';

    // Update top studio header pills
    const headerActiveUrl = $('#header-active-url');
    const metricTopic = $('#metric-topic');
    const metricKeywords = $('#metric-keywords');
    const metricSections = $('#metric-sections');
    const secs = d.sections.filter((s) => s.level > 0);
    if (headerActiveUrl) headerActiveUrl.hidden = false;
    if (metricTopic) {
      metricTopic.textContent = `Topic: ${d.main_topic?.keyword || '–'}`;
    }
    if (metricKeywords) {
      metricKeywords.hidden = false;
      metricKeywords.textContent = `${d.keywords.length} keywords`;
    }
    if (metricSections) {
      metricSections.hidden = false;
      metricSections.textContent = `${secs.length} sections`;
    }

    studio.resetCruxForPage(d.url, testCrux ?? null);
    studio.resetLighthouseForPage(d.url, testLighthouse ?? null);
    studio.resetDataLayerForPage(d);
    studio.resetOnPageForPage(d);

    studio.renderSummary();
    studio.renderOnPage();
    studio.renderGraph();
    studio.renderDetail(null);
    studio.renderTable();
    studio.renderText();
    studio.renderReport();
    studio.renderDataLayer();

    if (rootEl?.getAttribute('data-active-page') !== 'keys') {
      setActiveNav('overview');
    }

    const bing = getBingConfig();
    if (!skipAutoFetch && bing?.key && bing?.autoFetch !== false) {
      setTimeout(() => {
        studio.triggerFetchBingVolume(true);
      }, 300);
    }

    const seodata = getSeodataConfig();
    if (!skipAutoFetch && seodata && seodata.autoFetch !== false) {
      setTimeout(() => {
        studio.triggerFetchSeodataVolume(true);
      }, 380);
    }

    const crux = getCruxConfig();
    if (
      !skipAutoFetch &&
      crux?.key &&
      crux?.autoFetch !== false &&
      isHttpUrl(d.url)
    ) {
      setTimeout(() => {
        studio.runCruxAnalysis();
      }, 450);
    }

    const lh = getLighthouseConfig();
    if (
      !skipAutoFetch &&
      lh?.autoFetch === true &&
      isHttpUrl(d.url)
    ) {
      setTimeout(() => {
        studio.runLighthouseAudit();
      }, 650);
    }

    const jina = getJinaConfig();
    if (
      !skipAutoFetch &&
      jina?.key &&
      isHttpUrl(d.url)
    ) {
      setTimeout(() => {
        void studio.fetchJinaForCurrentPage?.(true);
      }, 500);
    }
  }

  // ------------------------------------------------------------------ Result views
  // Created in the same order as when this was one file, so event listeners
  // and start-up work run in the same order. Each view lives in src/studio/.
  attachHooks(studio, createOverviewView(studio));
  attachHooks(studio, createOnPageView(studio));
  attachHooks(studio, createResearchView(studio));
  attachHooks(studio, createClassifierView(studio));
  attachHooks(studio, createMarkdownEditorView(studio));
  attachHooks(studio, createGraphView(studio));
  attachHooks(studio, createDetailView(studio));
  attachHooks(studio, createTableView(studio));
  attachHooks(studio, createTextView(studio));
  attachHooks(studio, createReportView(studio));
  attachHooks(studio, createCruxView(studio));
  attachHooks(studio, createLighthouseView(studio));
  attachHooks(studio, createDataLayerView(studio));

  // ------------------------------------------------------------------ Utilities & Auto-Run
  let rz: ReturnType<typeof setTimeout>;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => studio.renderGraph(), 250);
  });

  const params = new URLSearchParams(window.location.search);
  const qs = params.get('url');
  if (qs) {
    const urlInput = $<HTMLInputElement>('#url');
    if (urlInput) {
      urlInput.value = qs;
      analyze();
    }
  } else if (params.get('test') === '1' || params.get('demo') === 'test') {
    const modeParam = params.get('mode');
    if (modeParam === 'clusters' || modeParam === 'structure') {
      state.mode = modeParam;
      $$('#modeSeg button').forEach((b) =>
        b.classList.toggle('on', (b as HTMLElement).dataset.v === modeParam)
      );
    }
    const layoutParam = params.get('layout');
    if (layoutParam === 'network' || layoutParam === 'tree') {
      state.layout = layoutParam;
      $$('#layoutSeg button').forEach((b) =>
        b.classList.toggle('on', (b as HTMLElement).dataset.v === layoutParam)
      );
    }
    if (params.get('cooc') === '1') {
      state.cooc = true;
      const coocEl = $<HTMLInputElement>('#cooc');
      if (coocEl) coocEl.checked = true;
    }
    if (params.get('labels') === '1') {
      state.allLabels = true;
      const lblEl = $<HTMLInputElement>('#allLabels');
      if (lblEl) lblEl.checked = true;
    }
    const textFmt = params.get('textFormat');
    if (textFmt === 'json' || textFmt === 'text' || textFmt === 'jina') {
      state.textFormat = textFmt;
    }
    const jsonMode = params.get('jsonView');
    if (jsonMode === 'grid' || jsonMode === 'raw') {
      state.jsonViewMode = jsonMode;
    }
    const jinaWrapParam = params.get('jinaWrapper');
    if (
      jinaWrapParam === 'raw' ||
      jinaWrapParam === 'frontmatter' ||
      jinaWrapParam === 'document' ||
      jinaWrapParam === 'chunks' ||
      jinaWrapParam === 'links' ||
      jinaWrapParam === 'prompt' ||
      jinaWrapParam === 'compare' ||
      jinaWrapParam === 'batch'
    ) {
      state.jinaWrapper = jinaWrapParam;
    }
    const opSubParam = params.get('opSub');
    if (
      opSubParam === 'audit' ||
      opSubParam === 'keywords' ||
      opSubParam === 'placement' ||
      opSubParam === 'source' ||
      opSubParam === 'compare'
    ) {
      state.onPageSubTab = opSubParam;
    }
    const opDispParam = params.get('opDisplay');
    if (opDispParam === 'table' || opDispParam === 'graph') {
      state.onPageKwDisplay = opDispParam;
    }
    // load() switches to the overview page, so apply initial path/?nav= and ?lhFilter= after it finishes.
    const initialRoute = resolveInitialRoute(window.location);
    const lhBuildParam = params.get('lhBuild') || 'wordpress';
    const lhFilterParam = params.get('lhFilter');
    void loadTestData(lhBuildParam).then(() => {
      if (
        lhFilterParam === 'overview' ||
        lhFilterParam === 'performance' ||
        lhFilterParam === 'accessibility' ||
        lhFilterParam === 'best-practices' ||
        lhFilterParam === 'seo' ||
        lhFilterParam === 'diagnostics'
      ) {
        state.lighthouseFilter = lhFilterParam;
        studio.renderLighthouseReport();
      }
      if (initialRoute) setActiveNav(initialRoute, { replace: true });
    });
  } else {
    const initialRoute = resolveInitialRoute(window.location) || 'analyze';
    if (initialRoute === 'research' && params.get('demo') === '1') {
      studio.loadFixture('cwv-inp');
    }
    if (initialRoute === 'classifier' && params.get('demo') === '1') {
      studio.loadClassifierPreset('search-intent');
    }
    setActiveNav(initialRoute, { replace: true });
  }
}

initStudio();

