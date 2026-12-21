import {
  getBingConfig,
  saveBingConfig,
  removeBingConfig,
  getCruxConfig,
  saveCruxConfig,
  removeCruxConfig,
  getSeodataConfig,
  saveSeodataConfig,
  removeSeodataConfig,
  getLighthouseConfig,
  saveLighthouseConfig,
  removeLighthouseConfig,
  getJinaConfig,
  saveJinaConfig,
  removeJinaConfig,
  getLlmConfig,
  saveLlmConfig,
  removeLlmConfig,
  clearAllApiKeys,
  type BingApiConfig,
  type CruxApiConfig,
  type SeodataApiConfig,
  type LighthouseApiConfig,
  type JinaApiConfig,
} from '../lib/api-keys';
import {
  LLM_PROVIDER_IDS,
  LLM_PROVIDERS,
  testLlmProviderKey,
  type LlmProviderId,
} from '../lib/llm-service';
import { testBingKey } from '../lib/bing-service';
import { testSeodataKey } from '../lib/seodata-service';
import {
  testJinaKey,
  type JinaEngine,
  type JinaReturnFormat,
} from '../lib/jina-service';
import {
  testCruxKey,
  type CruxFormFactor,
  type CruxScope,
} from '../lib/crux-service';
import {
  resolveEffectiveLighthouseKey,
  testLighthouseKey,
  type LighthouseStrategy,
} from '../lib/lighthouse-service';
import type { Studio } from './context';
import { createKeyCard } from './key-card';

export function createKeysView(studio: Studio) {
  const { rootEl, $, fmt, state } = studio;

  // ------------------------------------------------------------------ Dedicated API Keys Page Controller
  const btnApiKeys = $<HTMLButtonElement>('#btn-api-keys');
  const btnBackToStudio = $<HTMLButtonElement>('#btn-back-to-studio');
  const headerKeyDot = $('#header-key-dot');
  const sidebarKeyDot = $('#sidebar-key-dot');
  const headerKeyBadge = $('#header-key-badge');

  const btnClearAllKeys = $<HTMLButtonElement>('#btnClearAllKeys');

  function updateKeyIndicator(): void {
    const bing = getBingConfig();
    const crux = getCruxConfig();
    const seodata = getSeodataConfig();
    const lh = getLighthouseConfig();
    const jina = getJinaConfig();
    const effectiveLhKey = resolveEffectiveLighthouseKey(lh);
    const hasBing = Boolean(bing?.key);
    const hasCrux = Boolean(crux?.key);
    const hasSeodata = Boolean(seodata);
    const hasLh = Boolean(effectiveLhKey);
    const hasJina = Boolean(jina?.key);
    const activeLlm = LLM_PROVIDER_IDS.filter((id) => Boolean(getLlmConfig(id)?.key));
    const hasKey = hasBing || hasCrux || hasSeodata || hasLh || hasJina || activeLlm.length > 0;

    headerKeyDot?.classList.toggle('dot-active', hasKey);
    sidebarKeyDot?.classList.toggle('dot-active', hasKey);

    const activeShort: string[] = [];
    if (hasBing) activeShort.push('Bing');
    if (hasSeodata) activeShort.push('Seodata');
    if (hasCrux) activeShort.push('CrUX');
    if (lh?.key?.trim()) activeShort.push('Lighthouse');
    if (hasJina) activeShort.push('Jina');
    for (const id of activeLlm) activeShort.push(LLM_PROVIDERS[id].shortName);

    if (headerKeyBadge) {
      headerKeyBadge.textContent =
        activeShort.length === 0
          ? 'Setup'
          : activeShort.length === 1
            ? `${activeShort[0]} Active`
            : activeShort.length === 2
              ? `${activeShort[0]} + ${activeShort[1]}`
              : `${activeShort.length} APIs Active`;
      headerKeyBadge.classList.toggle('is-connected', hasKey);
    }

    const activeNames: string[] = [];
    if (hasBing) activeNames.push(`Bing (${bing?.serviceType || 'webmaster'})`);
    if (hasSeodata) {
      activeNames.push(
        `seodata.dev (${seodata?.key ? 'Bearer Key' : 'Anonymous Free'})`
      );
    }
    if (hasCrux) activeNames.push('Google CrUX API');
    if (hasLh) activeNames.push('Google Lighthouse API');
    if (hasJina) activeNames.push('Jina AI Reader API');
    for (const id of activeLlm) activeNames.push(LLM_PROVIDERS[id].name);
    headerKeyDot?.setAttribute(
      'title',
      activeNames.length ? activeNames.join(' · ') : 'No API keys set'
    );

    const fetchBtn = $<HTMLButtonElement>('#btnFetchBingVol');
    if (fetchBtn) {
      fetchBtn.title = hasBing
        ? 'Fetch real keyword search volume from Bing API'
        : 'Connect Bing API key to fetch real volume';
    }
    const fetchSeodataBtn = $<HTMLButtonElement>('#btnFetchSeodataVol');
    if (fetchSeodataBtn) {
      fetchSeodataBtn.title = hasSeodata
        ? 'Fetch keyword volume, CPC & competition from seodata.dev API'
        : 'Configure seodata.dev API in Integrations to fetch keyword volume';
    }
  }

  function openApiKeysPage(): void {
    studio.setActiveNav('keys');
  }

  function closeApiKeysPage(): void {
    updateKeyIndicator();
    studio.setActiveNav(state.data ? 'overview' : 'analyze');
    if (state.data) {
      studio.renderSummary();
      studio.renderTable();
      studio.renderDetail(null);
    }
  }

  btnApiKeys?.addEventListener('click', () => {
    if (rootEl!.getAttribute('data-active-page') === 'keys') {
      closeApiKeysPage();
    } else {
      openApiKeysPage();
    }
  });

  btnBackToStudio?.addEventListener('click', () => {
    closeApiKeysPage();
  });

  // ------------------------------------------------------------------ Bing card
  const bingCard = createKeyCard($, 'bing');
  const bingServiceType = $<HTMLSelectElement>('#bingServiceType');
  const bingMarket = $<HTMLSelectElement>('#bingMarket');
  const bingCustomEndpointGroup = $('#bingCustomEndpointGroup');
  const bingCustomEndpointInput = $<HTMLInputElement>('#bingCustomEndpointInput');
  const bingAutoFetchCheck = $<HTMLInputElement>('#bingAutoFetchCheck');

  function readBingForm(key: string): BingApiConfig {
    return {
      key,
      serviceType: (bingServiceType?.value as BingApiConfig['serviceType']) || 'webmaster',
      market: bingMarket?.value || 'en-US',
      customEndpoint: bingCustomEndpointInput?.value.trim(),
      autoFetch: bingAutoFetchCheck?.checked ?? true,
    };
  }

  function syncBingFormFromStorage(): void {
    const bing = getBingConfig();
    if (bingCard.input) bingCard.input.value = bing?.key || '';
    if (bingServiceType) bingServiceType.value = bing?.serviceType || 'webmaster';
    if (bingMarket) bingMarket.value = bing?.market || 'en-US';
    if (bingCustomEndpointInput) bingCustomEndpointInput.value = bing?.customEndpoint || '';
    if (bingCustomEndpointGroup) bingCustomEndpointGroup.hidden = bing?.serviceType !== 'custom';
    if (bingAutoFetchCheck) bingAutoFetchCheck.checked = bing?.autoFetch !== false;
    bingCard.setStatus(bing?.key ? 'connected' : 'inactive');
    bingCard.hideFeedback();
  }

  bingServiceType?.addEventListener('change', () => {
    if (bingCustomEndpointGroup) {
      bingCustomEndpointGroup.hidden = bingServiceType.value !== 'custom';
    }
  });

  bingCard.onSave(() => {
    const key = bingCard.keyValue();
    if (!key) {
      removeBingConfig();
      bingCard.setStatus('inactive', 'Not configured');
      updateKeyIndicator();
      bingCard.feedback('error', 'Bing API key cleared.');
      return;
    }
    saveBingConfig(readBingForm(key));
    bingCard.setStatus('connected', 'Saved & Connected');
    updateKeyIndicator();
    bingCard.feedback(
      'success',
      '✓ Bing API key saved safely. Real search volumes will be automatically fetched and cited as Source: Microsoft Bing API.',
    );
  });

  bingCard.onTest(() => {
    const key = bingCard.keyValue();
    if (!key) {
      bingCard.feedback('error', 'Please enter an API key to test.');
      return;
    }
    // The test does not change the saved auto-fetch preference.
    const { autoFetch: _autoFetch, ...cfg } = readBingForm(key);
    void bingCard.runTest('Connecting to Microsoft Bing API…', () => testBingKey(cfg), (res) => {
      saveBingConfig({ ...cfg, isValid: true });
      updateKeyIndicator();
      const sampleText =
        res.sampleVolume != null
          ? ` Sample search test query ("seo") found ${fmt(res.sampleVolume)} estimated matches.`
          : '';
      return `✓ Success: ${res.message} (latency ${res.latencyMs}ms).${sampleText}`;
    });
  });

  bingCard.onRemove(() => {
    removeBingConfig();
    if (bingCard.input) bingCard.input.value = '';
    bingCard.setStatus('inactive');
    updateKeyIndicator();
    bingCard.feedback('info', 'Bing API key removed from browser storage.');
  });

  // ------------------------------------------------------------------ Google CrUX card
  const cruxCard = createKeyCard($, 'crux');
  const cruxDefaultScope = $<HTMLSelectElement>('#cruxDefaultScope');
  const cruxDefaultDevice = $<HTMLSelectElement>('#cruxDefaultDevice');
  const cruxAutoFetchCheck = $<HTMLInputElement>('#cruxAutoFetchCheck');

  function readCruxForm(key: string): CruxApiConfig {
    return {
      key,
      defaultScope: (cruxDefaultScope?.value as CruxScope) || 'url',
      defaultDevice: (cruxDefaultDevice?.value as CruxFormFactor) || '',
      autoFetch: cruxAutoFetchCheck?.checked ?? true,
    };
  }

  function syncCruxFormFromStorage(): void {
    const crux = getCruxConfig();
    if (cruxCard.input) cruxCard.input.value = crux?.key || '';
    if (cruxDefaultScope) cruxDefaultScope.value = crux?.defaultScope || 'url';
    if (cruxDefaultDevice) cruxDefaultDevice.value = crux?.defaultDevice || '';
    if (cruxAutoFetchCheck) cruxAutoFetchCheck.checked = crux?.autoFetch !== false;
    cruxCard.setStatus(crux?.key ? 'connected' : 'inactive');
    cruxCard.hideFeedback();
  }

  cruxCard.onSave(() => {
    const key = cruxCard.keyValue();
    if (!key) {
      removeCruxConfig();
      cruxCard.setStatus('inactive', 'Not configured');
      updateKeyIndicator();
      cruxCard.feedback('error', 'Google CrUX API key cleared.');
      return;
    }
    const cfg = readCruxForm(key);
    saveCruxConfig(cfg);
    state.cruxScope = cfg.defaultScope || 'url';
    state.cruxDevice = cfg.defaultDevice || '';
    studio.applyCruxDefaults();
    cruxCard.setStatus('connected', 'Saved & Ready');
    updateKeyIndicator();
    cruxCard.feedback(
      'success',
      '✓ Google CrUX API key saved in browser storage. Real field vitals will be cited as Source: Google Chrome UX Report (CrUX) API.',
    );
  });

  cruxCard.onTest(() => {
    const key = cruxCard.keyValue();
    if (!key) {
      cruxCard.feedback('error', 'Please enter a Google CrUX API key to test.');
      return;
    }
    const cfg = readCruxForm(key);
    void cruxCard.runTest(
      'Querying Google Chrome UX Report API (web.dev test)…',
      () => testCruxKey(cfg),
      (res) => {
        saveCruxConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        const lcpText =
          res.lcpMs != null ? ` Sample p75 LCP (web.dev): ${(res.lcpMs / 1000).toFixed(2)} s.` : '';
        return `✓ ${res.message} (latency ${res.latencyMs ?? 0}ms).${lcpText}`;
      },
    );
  });

  cruxCard.onRemove(() => {
    removeCruxConfig();
    if (cruxCard.input) cruxCard.input.value = '';
    cruxCard.setStatus('inactive');
    updateKeyIndicator();
    cruxCard.feedback('info', 'Google CrUX API key removed from browser storage.');
  });

  // ------------------------------------------------------------------ seodata.dev card
  const seodataCard = createKeyCard($, 'seodata', { error: 'Connection error' });
  const seodataCountry = $<HTMLSelectElement>('#seodataCountry');
  const seodataCustomEndpointInput = $<HTMLInputElement>('#seodataCustomEndpointInput');
  const seodataAutoFetchCheck = $<HTMLInputElement>('#seodataAutoFetchCheck');
  const seodataAnonymousCheck = $<HTMLInputElement>('#seodataAnonymousCheck');

  function readSeodataForm(key: string): SeodataApiConfig {
    return {
      key,
      country: seodataCountry?.value || 'us',
      customEndpoint: seodataCustomEndpointInput?.value.trim(),
      autoFetch: seodataAutoFetchCheck?.checked ?? true,
      useAnonymousFree: seodataAnonymousCheck?.checked ?? false,
    };
  }

  function syncSeodataFormFromStorage(): void {
    const sd = getSeodataConfig();
    if (seodataCard.input) seodataCard.input.value = sd?.key || '';
    if (seodataCountry) seodataCountry.value = sd?.country || 'us';
    if (seodataCustomEndpointInput) seodataCustomEndpointInput.value = sd?.customEndpoint || '';
    if (seodataAutoFetchCheck) seodataAutoFetchCheck.checked = sd?.autoFetch !== false;
    if (seodataAnonymousCheck) seodataAnonymousCheck.checked = Boolean(sd?.useAnonymousFree);
    if (sd) {
      seodataCard.setStatus('connected', sd.key ? 'Connected & Ready' : 'Anonymous Free Tier Ready');
    } else {
      seodataCard.setStatus('inactive');
    }
    seodataCard.hideFeedback();
  }

  seodataCard.onSave(() => {
    const cfg = readSeodataForm(seodataCard.keyValue());
    if (!cfg.key && !cfg.useAnonymousFree) {
      removeSeodataConfig();
      seodataCard.setStatus('inactive', 'Not configured');
      updateKeyIndicator();
      seodataCard.feedback(
        'error',
        'seodata.dev configuration cleared (enter a Bearer key or enable anonymous free tier).',
      );
      return;
    }
    saveSeodataConfig(cfg);
    seodataCard.setStatus('connected', cfg.key ? 'Saved & Connected' : 'Anonymous Tier Enabled');
    updateKeyIndicator();
    seodataCard.feedback(
      'success',
      cfg.key
        ? '✓ seodata.dev API key saved locally. Search volumes will be displayed beside Bing volume and cited as Source: seodata.dev API.'
        : '✓ seodata.dev free anonymous mode saved. Volumes will display beside Bing volume and cite Source: seodata.dev API.',
    );
  });

  seodataCard.onTest(() => {
    const cfg = readSeodataForm(seodataCard.keyValue());
    if (!cfg.key && !cfg.useAnonymousFree) {
      seodataCard.feedback(
        'error',
        'Please enter a seodata.dev API key or enable the anonymous free tier checkbox.',
      );
      return;
    }
    void seodataCard.runTest('Connecting to api.seodata.dev…', () => testSeodataKey(cfg), (res) => {
      saveSeodataConfig({ ...cfg, isValid: true });
      updateKeyIndicator();
      const volTxt = res.sampleVolume != null ? ` Sample query ("seo"): ${fmt(res.sampleVolume)}/mo` : '';
      const cpcTxt = res.sampleCpc != null ? ` · $${res.sampleCpc.toFixed(2)} CPC` : '';
      return `✓ ${res.message} (latency ${res.latencyMs ?? 0}ms).${volTxt}${cpcTxt}`;
    });
  });

  seodataCard.onRemove(() => {
    removeSeodataConfig();
    if (seodataCard.input) seodataCard.input.value = '';
    if (seodataAnonymousCheck) seodataAnonymousCheck.checked = false;
    seodataCard.setStatus('inactive');
    updateKeyIndicator();
    seodataCard.feedback('info', 'seodata.dev configuration removed from browser storage.');
  });

  // ------------------------------------------------------------------ Google Lighthouse card
  const lhCard = createKeyCard($, 'lh', {
    connected: 'Key Saved',
    error: 'Connection error',
    inactive: 'Optional (Anonymous Ready)',
  });
  const lhDefaultStrategy = $<HTMLSelectElement>('#lhDefaultStrategy');
  const lhReuseCruxCheck = $<HTMLInputElement>('#lhReuseCruxCheck');
  const lhAutoFetchCheck = $<HTMLInputElement>('#lhAutoFetchCheck');

  function readLighthouseForm(): LighthouseApiConfig {
    return {
      key: lhCard.keyValue(),
      defaultStrategy: (lhDefaultStrategy?.value as LighthouseStrategy) || 'mobile',
      reuseCruxKey: lhReuseCruxCheck?.checked ?? true,
      autoFetch: Boolean(lhAutoFetchCheck?.checked),
    };
  }

  /** Status for a Lighthouse config: its own key, the CrUX key it borrows, or none. */
  function showLighthouseStatus(cfg: LighthouseApiConfig | null, ownKeyLabel: string, noKeyLabel?: string): void {
    if (cfg?.key) lhCard.setStatus('connected', ownKeyLabel);
    else if (resolveEffectiveLighthouseKey(cfg)) lhCard.setStatus('connected', 'Using CrUX Google Key');
    else lhCard.setStatus('inactive', noKeyLabel);
  }

  function syncLighthouseFormFromStorage(): void {
    const lh = getLighthouseConfig();
    if (lhCard.input) lhCard.input.value = lh?.key || '';
    if (lhDefaultStrategy) lhDefaultStrategy.value = lh?.defaultStrategy || 'mobile';
    if (lhReuseCruxCheck) lhReuseCruxCheck.checked = lh?.reuseCruxKey !== false;
    if (lhAutoFetchCheck) lhAutoFetchCheck.checked = Boolean(lh?.autoFetch);
    showLighthouseStatus(lh, 'Connected & Ready');
    lhCard.hideFeedback();
  }

  lhCard.onSave(() => {
    const cfg = readLighthouseForm();
    saveLighthouseConfig(cfg);
    state.lighthouseStrategy = cfg.defaultStrategy || 'mobile';
    studio.applyLighthouseDefaults();
    showLighthouseStatus(cfg, 'Saved & Connected', 'Anonymous Mode Saved');
    updateKeyIndicator();
    lhCard.feedback(
      'success',
      cfg.key
        ? '✓ Google Lighthouse API key saved locally.'
        : '✓ Lighthouse preferences saved (anonymous quota or CrUX key fallback enabled).',
    );
  });

  lhCard.onTest(() => {
    const cfg = readLighthouseForm();
    void lhCard.runTest(
      'Running Lighthouse probe on example.com via PageSpeed v5…',
      () => testLighthouseKey(cfg),
      (res) => {
        saveLighthouseConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        const verTxt = res.lighthouseVersion ? ` Lighthouse v${res.lighthouseVersion}` : '';
        const scoreTxt = res.seoScore != null ? ` (SEO test score ${res.seoScore}/100)` : '';
        return `✓ ${res.message}${verTxt}${scoreTxt} (${res.latencyMs ?? 0}ms).`;
      },
    );
  });

  lhCard.onRemove(() => {
    removeLighthouseConfig();
    if (lhCard.input) lhCard.input.value = '';
    lhCard.setStatus('inactive');
    updateKeyIndicator();
    lhCard.feedback('info', 'Lighthouse API configuration cleared from browser storage.');
  });

  // ------------------------------------------------------------------ Jina AI Reader card
  const jinaCard = createKeyCard($, 'jina');
  const jinaEngineSelect = $<HTMLSelectElement>('#jinaEngineSelect');
  const jinaFormatSelect = $<HTMLSelectElement>('#jinaFormatSelect');
  const jinaRetainImagesSelect = $<HTMLSelectElement>('#jinaRetainImagesSelect');
  const jinaLinkStyleSelect = $<HTMLSelectElement>('#jinaLinkStyleSelect');
  const jinaRemoveOverlayCheck = $<HTMLInputElement>('#jinaRemoveOverlayCheck');
  const jinaAnalyzeFallbackCheck = $<HTMLInputElement>('#jinaAnalyzeFallbackCheck');

  function readJinaForm(key = jinaCard.keyValue()): JinaApiConfig {
    return {
      key,
      engine: (jinaEngineSelect?.value as JinaEngine) || 'auto',
      returnFormat: (jinaFormatSelect?.value as JinaReturnFormat) || 'markdown',
      retainImages:
        (jinaRetainImagesSelect?.value as JinaApiConfig['retainImages']) || 'all',
      linkStyle:
        (jinaLinkStyleSelect?.value as JinaApiConfig['linkStyle']) || 'inline',
      removeOverlay: Boolean(jinaRemoveOverlayCheck?.checked),
      useForAnalyzeFallback: Boolean(jinaAnalyzeFallbackCheck?.checked),
    };
  }

  function syncJinaFormFromStorage(): void {
    const jina = getJinaConfig();
    if (jinaCard.input) jinaCard.input.value = jina?.key || '';
    if (jinaEngineSelect) jinaEngineSelect.value = jina?.engine || 'auto';
    if (jinaFormatSelect) jinaFormatSelect.value = jina?.returnFormat || 'markdown';
    if (jinaRetainImagesSelect) jinaRetainImagesSelect.value = jina?.retainImages || 'all';
    if (jinaLinkStyleSelect) jinaLinkStyleSelect.value = jina?.linkStyle || 'inline';
    if (jinaRemoveOverlayCheck) jinaRemoveOverlayCheck.checked = Boolean(jina?.removeOverlay);
    if (jinaAnalyzeFallbackCheck) {
      jinaAnalyzeFallbackCheck.checked = Boolean(jina?.useForAnalyzeFallback);
    }
    jinaCard.setStatus(jina?.key ? 'connected' : 'inactive');
    jinaCard.hideFeedback();
  }

  jinaCard.onSave(() => {
    const key = jinaCard.keyValue();
    if (!key) {
      jinaCard.feedback('error', 'Please enter a valid Jina AI API key (starts with jina_…).');
      return;
    }
    saveJinaConfig(readJinaForm(key));
    jinaCard.setStatus('connected', 'Saved & Ready');
    updateKeyIndicator();
    studio.renderText();
    jinaCard.feedback(
      'success',
      '✓ Jina AI Reader credentials saved locally on this device.',
    );
  });

  jinaCard.onTest(() => {
    const key = jinaCard.keyValue();
    if (!key) {
      jinaCard.feedback('error', 'Enter your Jina AI API key before testing.');
      return;
    }
    const cfg = readJinaForm(key);
    void jinaCard.runTest(
      'Probing Jina AI Reader (r.jina.ai) with your Bearer key…',
      () => testJinaKey(cfg),
      (res) => {
        saveJinaConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        studio.renderText();
        const tokTxt = res.tokens != null ? ` · ${fmt(res.tokens)} tokens` : '';
        return `✓ ${res.message} (${res.latencyMs ?? 0}ms${tokTxt}).`;
      },
    );
  });

  jinaCard.onRemove(() => {
    removeJinaConfig();
    if (jinaCard.input) jinaCard.input.value = '';
    jinaCard.setStatus('inactive');
    updateKeyIndicator();
    studio.renderText();
    jinaCard.feedback('info', 'Jina AI Reader API key removed from browser storage.');
  });

  // ------------------------------------------------------------------ Single AI Model (LLM) card
  const llmProviderSel = $<HTMLSelectElement>('#llmProviderSel');
  const llmModelSel = $<HTMLSelectElement>('#llmModelSel');
  const llmApiKeyInput = $<HTMLInputElement>('#llmApiKeyInput');
  const llmKeyToggleBtn = $<HTMLButtonElement>('#llmKeyToggleBtn');
  const llmDocsLink = $<HTMLAnchorElement>('#llmDocsLink');
  const llmCardStatus = $('#llm-card-status');
  const llmFeedback = $('#llmFeedback');
  const btnSaveLlm = $<HTMLButtonElement>('#btnSaveLlm');
  const btnTestLlm = $<HTMLButtonElement>('#btnTestLlm');
  const btnRemoveLlm = $<HTMLButtonElement>('#btnRemoveLlm');

  function setLlmFeedback(kind: 'ok' | 'error' | 'info', msg: string): void {
    if (!llmFeedback) return;
    llmFeedback.hidden = false;
    llmFeedback.className = `api-feedback feedback-${kind}`;
    llmFeedback.textContent = msg;
  }

  function populateLlmModels(id: LlmProviderId, selectedModel?: string): void {
    if (!llmModelSel) return;
    const spec = LLM_PROVIDERS[id];
    const target = selectedModel || spec.defaultModel;
    llmModelSel.innerHTML = spec.models
      .map(
        (m) =>
          `<option value="${m.id}"${target === m.id ? ' selected' : ''}>${m.label}${m.reasoning ? ' (Reasoning)' : ''}</option>`
      )
      .join('');
    if (llmApiKeyInput) llmApiKeyInput.placeholder = spec.placeholder;
    if (llmDocsLink) {
      llmDocsLink.href = spec.docsUrl;
      llmDocsLink.textContent = spec.endpointHost;
    }
  }

  function syncLlmCardFromStorage(preferredProvider?: LlmProviderId): void {
    const providerId: LlmProviderId =
      preferredProvider ||
      LLM_PROVIDER_IDS.find((id) => Boolean(getLlmConfig(id)?.key)) ||
      (llmProviderSel?.value as LlmProviderId) ||
      'claude';
    const saved = getLlmConfig(providerId);
    if (llmProviderSel) llmProviderSel.value = providerId;
    populateLlmModels(providerId, saved?.model);
    if (llmApiKeyInput) llmApiKeyInput.value = saved?.key || '';
    const active = Boolean(saved?.key);
    if (llmCardStatus) {
      llmCardStatus.className = `status-badge ${active ? 'badge-connected' : 'badge-inactive'}`;
      llmCardStatus.textContent = active ? `${LLM_PROVIDERS[providerId].shortName} Connected` : 'Not set';
    }
  }

  llmProviderSel?.addEventListener('change', () => {
    const id = (llmProviderSel.value as LlmProviderId) || 'claude';
    if (llmFeedback) llmFeedback.hidden = true;
    syncLlmCardFromStorage(id);
  });

  llmKeyToggleBtn?.addEventListener('click', () => {
    if (!llmApiKeyInput) return;
    llmApiKeyInput.type = llmApiKeyInput.type === 'password' ? 'text' : 'password';
  });

  btnSaveLlm?.addEventListener('click', () => {
    const id = (llmProviderSel?.value as LlmProviderId) || 'claude';
    const key = (llmApiKeyInput?.value || '').trim();
    const model = llmModelSel?.value || LLM_PROVIDERS[id].defaultModel;
    if (!key) {
      setLlmFeedback('error', `Enter your ${LLM_PROVIDERS[id].name} API key before saving.`);
      return;
    }
    // Keep one active AI model provider configured to match the single data card
    for (const other of LLM_PROVIDER_IDS) {
      if (other !== id) removeLlmConfig(other);
    }
    saveLlmConfig(id, { key, model });
    syncLlmCardFromStorage(id);
    setLlmFeedback('ok', `Saved ${LLM_PROVIDERS[id].name} (${model}).`);
    updateKeyIndicator();
    studio.renderText();
  });

  btnTestLlm?.addEventListener('click', async () => {
    const id = (llmProviderSel?.value as LlmProviderId) || 'claude';
    const key = (llmApiKeyInput?.value || '').trim();
    const model = llmModelSel?.value || LLM_PROVIDERS[id].defaultModel;
    if (!key) {
      setLlmFeedback('error', `Enter your ${LLM_PROVIDERS[id].name} API key before testing.`);
      return;
    }
    btnTestLlm.disabled = true;
    setLlmFeedback('info', `Testing ${LLM_PROVIDERS[id].name} (${model})…`);
    const res = await testLlmProviderKey({ provider: id, apiKey: key, model });
    btnTestLlm.disabled = false;
    if (res.ok) {
      for (const other of LLM_PROVIDER_IDS) {
        if (other !== id) removeLlmConfig(other);
      }
      saveLlmConfig(id, { key, model, isValid: true });
      syncLlmCardFromStorage(id);
      setLlmFeedback('ok', `✓ ${res.message} (${res.latencyMs ?? 0}ms)`);
      updateKeyIndicator();
      studio.renderText();
    } else {
      setLlmFeedback('error', res.message);
    }
  });

  btnRemoveLlm?.addEventListener('click', () => {
    const id = (llmProviderSel?.value as LlmProviderId) || 'claude';
    removeLlmConfig(id);
    syncLlmCardFromStorage(id);
    setLlmFeedback('info', `${LLM_PROVIDERS[id].name} API key removed.`);
    updateKeyIndicator();
    studio.renderText();
  });

  syncLlmCardFromStorage();

  // ------------------------------------------------------------------ Page-level controls
  btnClearAllKeys?.addEventListener('click', () => {
    if (confirm('Clear all stored API keys from this browser?')) {
      clearAllApiKeys();
      syncBingFormFromStorage();
      syncCruxFormFromStorage();
      syncSeodataFormFromStorage();
      syncLighthouseFormFromStorage();
      syncJinaFormFromStorage();
      syncLlmCardFromStorage('claude');
      updateKeyIndicator();
    }
  });

  // Check URL hash on startup for direct link to API keys page
  if (window.location.hash === '#api-keys') {
    openApiKeysPage();
  }
  updateKeyIndicator();

  return {
    syncBingFormFromStorage,
    openApiKeysPage,
    closeApiKeysPage,
    syncCruxFormFromStorage,
    syncSeodataFormFromStorage,
    syncLighthouseFormFromStorage,
    syncJinaFormFromStorage,
  };
}
