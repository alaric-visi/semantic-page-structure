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
  clearAllApiKeys,
  type BingApiConfig,
  type CruxApiConfig,
  type SeodataApiConfig,
} from '../lib/api-keys';
import { testBingKey } from '../lib/bing-service';
import { testSeodataKey } from '../lib/seodata-service';
import {
  testCruxKey,
  type CruxFormFactor,
  type CruxScope,
} from '../lib/crux-service';
import type { Studio } from './context';

export function createKeysView(studio: Studio) {
  const { rootEl, $, $$, fmt, state } = studio;

  // ------------------------------------------------------------------ Dedicated API Keys Page Controller
  const btnApiKeys = $<HTMLButtonElement>('#btn-api-keys');
  const btnBackToStudio = $<HTMLButtonElement>('#btn-back-to-studio');
  const headerKeyDot = $('#header-key-dot');
  const sidebarKeyDot = $('#sidebar-key-dot');
  const headerKeyBadge = $('#header-key-badge');

  // Form elements inside Bing card
  const bingApiKeyInput = $<HTMLInputElement>('#bingApiKeyInput');
  const btnToggleBingKeyVis = $<HTMLButtonElement>('#btnToggleBingKeyVis');
  const btnClearBingKeyInput = $<HTMLButtonElement>('#btnClearBingKeyInput');
  const bingServiceType = $<HTMLSelectElement>('#bingServiceType');
  const bingMarket = $<HTMLSelectElement>('#bingMarket');
  const bingCustomEndpointGroup = $('#bingCustomEndpointGroup');
  const bingCustomEndpointInput = $<HTMLInputElement>('#bingCustomEndpointInput');
  const bingAutoFetchCheck = $<HTMLInputElement>('#bingAutoFetchCheck');
  const btnSaveBingKey = $<HTMLButtonElement>('#btnSaveBingKey');
  const btnTestBingKey = $<HTMLButtonElement>('#btnTestBingKey');
  const btnRemoveBingKey = $<HTMLButtonElement>('#btnRemoveBingKey');
  const bingTestFeedback = $('#bingTestFeedback');
  const bingCardStatus = $('#bingCardStatus');
  const btnClearAllKeys = $<HTMLButtonElement>('#btnClearAllKeys');

  // Form elements inside Google CrUX API card
  const cruxApiKeyInput = $<HTMLInputElement>('#cruxApiKeyInput');
  const btnToggleCruxKeyVis = $<HTMLButtonElement>('#btnToggleCruxKeyVis');
  const btnClearCruxKeyInput = $<HTMLButtonElement>('#btnClearCruxKeyInput');
  const cruxDefaultScope = $<HTMLSelectElement>('#cruxDefaultScope');
  const cruxDefaultDevice = $<HTMLSelectElement>('#cruxDefaultDevice');
  const cruxAutoFetchCheck = $<HTMLInputElement>('#cruxAutoFetchCheck');
  const btnSaveCruxKey = $<HTMLButtonElement>('#btnSaveCruxKey');
  const btnTestCruxKey = $<HTMLButtonElement>('#btnTestCruxKey');
  const btnRemoveCruxKey = $<HTMLButtonElement>('#btnRemoveCruxKey');
  const cruxTestFeedback = $('#cruxTestFeedback');
  const cruxCardStatus = $('#cruxCardStatus');

  // Form elements inside seodata.dev API card
  const seodataApiKeyInput = $<HTMLInputElement>('#seodataApiKeyInput');
  const btnToggleSeodataKeyVis = $<HTMLButtonElement>('#btnToggleSeodataKeyVis');
  const btnClearSeodataKeyInput = $<HTMLButtonElement>('#btnClearSeodataKeyInput');
  const seodataCountry = $<HTMLSelectElement>('#seodataCountry');
  const seodataCustomEndpointInput = $<HTMLInputElement>('#seodataCustomEndpointInput');
  const seodataAutoFetchCheck = $<HTMLInputElement>('#seodataAutoFetchCheck');
  const seodataAnonymousCheck = $<HTMLInputElement>('#seodataAnonymousCheck');
  const btnSaveSeodataKey = $<HTMLButtonElement>('#btnSaveSeodataKey');
  const btnTestSeodataKey = $<HTMLButtonElement>('#btnTestSeodataKey');
  const btnRemoveSeodataKey = $<HTMLButtonElement>('#btnRemoveSeodataKey');
  const seodataTestFeedback = $('#seodataTestFeedback');
  const seodataCardStatus = $('#seodataCardStatus');

  function updateKeyIndicator(): void {
    const bing = getBingConfig();
    const crux = getCruxConfig();
    const seodata = getSeodataConfig();
    const hasBing = Boolean(bing?.key);
    const hasCrux = Boolean(crux?.key);
    const hasSeodata = Boolean(seodata);
    const hasKey = hasBing || hasCrux || hasSeodata;

    headerKeyDot?.classList.toggle('dot-active', hasKey);
    sidebarKeyDot?.classList.toggle('dot-active', hasKey);

    const activeShort: string[] = [];
    if (hasBing) activeShort.push('Bing');
    if (hasSeodata) activeShort.push('Seodata');
    if (hasCrux) activeShort.push('CrUX');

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

  function updateBingCardStatus(
    status: 'connected' | 'inactive' | 'testing' | 'error',
    text?: string
  ): void {
    if (!bingCardStatus) return;
    const dot = bingCardStatus.querySelector('.status-dot');
    const label = bingCardStatus.querySelector('.status-label');
    if (dot) {
      dot.className = `status-dot ${
        status === 'connected'
          ? 'dot-active'
          : status === 'testing'
            ? 'dot-testing'
            : 'dot-inactive'
      }`;
    }
    if (label) {
      label.textContent =
        text ||
        (status === 'connected'
          ? 'Connected & Ready'
          : status === 'testing'
            ? 'Testing connection…'
            : status === 'error'
              ? 'Key error'
              : 'Not configured');
    }
  }

  function syncBingFormFromStorage(): void {
    const bing = getBingConfig();
    if (bingApiKeyInput) bingApiKeyInput.value = bing?.key || '';
    if (bingServiceType) bingServiceType.value = bing?.serviceType || 'webmaster';
    if (bingMarket) bingMarket.value = bing?.market || 'en-US';
    if (bingCustomEndpointInput) {
      bingCustomEndpointInput.value = bing?.customEndpoint || '';
    }
    if (bingCustomEndpointGroup) {
      bingCustomEndpointGroup.hidden = bing?.serviceType !== 'custom';
    }
    if (bingAutoFetchCheck) {
      bingAutoFetchCheck.checked = bing?.autoFetch !== false;
    }
    updateBingCardStatus(bing?.key ? 'connected' : 'inactive');
    if (bingTestFeedback) {
      bingTestFeedback.hidden = true;
      bingTestFeedback.className = 'api-test-feedback';
      bingTestFeedback.textContent = '';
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

  btnToggleBingKeyVis?.addEventListener('click', () => {
    if (!bingApiKeyInput) return;
    const isPass = bingApiKeyInput.type === 'password';
    bingApiKeyInput.type = isPass ? 'text' : 'password';
    btnToggleBingKeyVis.setAttribute(
      'title',
      isPass ? 'Hide key' : 'Show key'
    );
  });

  btnClearBingKeyInput?.addEventListener('click', () => {
    if (bingApiKeyInput) {
      bingApiKeyInput.value = '';
      bingApiKeyInput.focus();
    }
  });

  bingServiceType?.addEventListener('change', () => {
    if (bingCustomEndpointGroup) {
      bingCustomEndpointGroup.hidden = bingServiceType.value !== 'custom';
    }
  });

  btnSaveBingKey?.addEventListener('click', () => {
    const key = bingApiKeyInput?.value.trim() || '';
    if (!key) {
      removeBingConfig();
      updateBingCardStatus('inactive', 'Not configured');
      updateKeyIndicator();
      if (bingTestFeedback) {
        bingTestFeedback.hidden = false;
        bingTestFeedback.className = 'api-test-feedback is-error';
        bingTestFeedback.textContent = 'Bing API key cleared.';
      }
      return;
    }

    const cfg: Partial<BingApiConfig> = {
      key,
      serviceType: (bingServiceType?.value as any) || 'webmaster',
      market: bingMarket?.value || 'en-US',
      customEndpoint: bingCustomEndpointInput?.value.trim(),
      autoFetch: bingAutoFetchCheck?.checked ?? true,
    };
    saveBingConfig(cfg);
    updateBingCardStatus('connected', 'Saved & Connected');
    updateKeyIndicator();

    if (bingTestFeedback) {
      bingTestFeedback.hidden = false;
      bingTestFeedback.className = 'api-test-feedback is-success';
      bingTestFeedback.textContent =
        '✓ Bing API key saved safely. Real search volumes will be automatically fetched and cited as Source: Microsoft Bing API.';
    }
  });

  btnTestBingKey?.addEventListener('click', async () => {
    const key = bingApiKeyInput?.value.trim() || '';
    if (!key) {
      if (bingTestFeedback) {
        bingTestFeedback.hidden = false;
        bingTestFeedback.className = 'api-test-feedback is-error';
        bingTestFeedback.textContent = 'Please enter an API key to test.';
      }
      return;
    }

    const cfg: BingApiConfig = {
      key,
      serviceType: (bingServiceType?.value as any) || 'webmaster',
      market: bingMarket?.value || 'en-US',
      customEndpoint: bingCustomEndpointInput?.value.trim(),
    };

    updateBingCardStatus('testing');
    if (btnTestBingKey) btnTestBingKey.disabled = true;
    if (bingTestFeedback) {
      bingTestFeedback.hidden = false;
      bingTestFeedback.className = 'api-test-feedback is-loading';
      bingTestFeedback.textContent = 'Connecting to Microsoft Bing API…';
    }

    try {
      const res = await testBingKey(cfg);
      if (res.ok) {
        updateBingCardStatus('connected', 'Verified & Working');
        saveBingConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        if (bingTestFeedback) {
          bingTestFeedback.className = 'api-test-feedback is-success';
          const sampleText =
            res.sampleVolume != null
              ? ` Sample search test query ("seo") found ${fmt(res.sampleVolume)} estimated matches.`
              : '';
          bingTestFeedback.textContent = `✓ Success: ${res.message} (latency ${res.latencyMs}ms).${sampleText}`;
        }
      } else {
        updateBingCardStatus('error', 'Connection failed');
        if (bingTestFeedback) {
          bingTestFeedback.className = 'api-test-feedback is-error';
          bingTestFeedback.textContent = `✗ ${res.message}`;
        }
      }
    } finally {
      if (btnTestBingKey) btnTestBingKey.disabled = false;
    }
  });

  btnRemoveBingKey?.addEventListener('click', () => {
    removeBingConfig();
    if (bingApiKeyInput) bingApiKeyInput.value = '';
    updateBingCardStatus('inactive');
    updateKeyIndicator();
    if (bingTestFeedback) {
      bingTestFeedback.hidden = false;
      bingTestFeedback.className = 'api-test-feedback';
      bingTestFeedback.textContent =
        'Bing API key removed from browser storage.';
    }
  });

  function updateCruxCardStatus(
    status: 'connected' | 'inactive' | 'testing' | 'error',
    text?: string
  ): void {
    if (!cruxCardStatus) return;
    const dot = cruxCardStatus.querySelector('.status-dot');
    const label = cruxCardStatus.querySelector('.status-label');
    if (dot) {
      dot.className = `status-dot ${
        status === 'connected'
          ? 'dot-active'
          : status === 'testing'
            ? 'dot-testing'
            : 'dot-inactive'
      }`;
    }
    if (label) {
      label.textContent =
        text ||
        (status === 'connected'
          ? 'Connected & Ready'
          : status === 'testing'
            ? 'Testing connection…'
            : status === 'error'
              ? 'Key error'
              : 'Not configured');
    }
  }

  function syncCruxFormFromStorage(): void {
    const crux = getCruxConfig();
    if (cruxApiKeyInput) cruxApiKeyInput.value = crux?.key || '';
    if (cruxDefaultScope) cruxDefaultScope.value = crux?.defaultScope || 'url';
    if (cruxDefaultDevice) {
      cruxDefaultDevice.value = crux?.defaultDevice || '';
    }
    if (cruxAutoFetchCheck) {
      cruxAutoFetchCheck.checked = crux?.autoFetch !== false;
    }
    updateCruxCardStatus(crux?.key ? 'connected' : 'inactive');
    if (cruxTestFeedback) {
      cruxTestFeedback.hidden = true;
      cruxTestFeedback.className = 'api-test-feedback';
      cruxTestFeedback.textContent = '';
    }
  }

  btnToggleCruxKeyVis?.addEventListener('click', () => {
    if (!cruxApiKeyInput) return;
    const isPass = cruxApiKeyInput.type === 'password';
    cruxApiKeyInput.type = isPass ? 'text' : 'password';
    btnToggleCruxKeyVis.setAttribute(
      'title',
      isPass ? 'Hide key' : 'Show key'
    );
  });

  btnClearCruxKeyInput?.addEventListener('click', () => {
    if (cruxApiKeyInput) {
      cruxApiKeyInput.value = '';
      cruxApiKeyInput.focus();
    }
  });

  btnSaveCruxKey?.addEventListener('click', () => {
    const key = cruxApiKeyInput?.value.trim() || '';
    if (!key) {
      removeCruxConfig();
      updateCruxCardStatus('inactive', 'Not configured');
      updateKeyIndicator();
      if (cruxTestFeedback) {
        cruxTestFeedback.hidden = false;
        cruxTestFeedback.className = 'api-test-feedback is-error';
        cruxTestFeedback.textContent = 'Google CrUX API key cleared.';
      }
      return;
    }

    const cfg: Partial<CruxApiConfig> = {
      key,
      defaultScope: (cruxDefaultScope?.value as CruxScope) || 'url',
      defaultDevice: (cruxDefaultDevice?.value as CruxFormFactor) || '',
      autoFetch: cruxAutoFetchCheck?.checked ?? true,
    };
    saveCruxConfig(cfg);
    state.cruxScope = cfg.defaultScope || 'url';
    state.cruxDevice = cfg.defaultDevice || '';
    studio.applyCruxDefaults();
    updateCruxCardStatus('connected', 'Saved & Ready');
    updateKeyIndicator();

    if (cruxTestFeedback) {
      cruxTestFeedback.hidden = false;
      cruxTestFeedback.className = 'api-test-feedback is-success';
      cruxTestFeedback.textContent =
        '✓ Google CrUX API key saved in browser storage. Real field vitals will be cited as Source: Google Chrome UX Report (CrUX) API.';
    }
  });

  btnTestCruxKey?.addEventListener('click', async () => {
    const key = cruxApiKeyInput?.value.trim() || '';
    if (!key) {
      if (cruxTestFeedback) {
        cruxTestFeedback.hidden = false;
        cruxTestFeedback.className = 'api-test-feedback is-error';
        cruxTestFeedback.textContent = 'Please enter a Google CrUX API key to test.';
      }
      return;
    }

    const cfg: CruxApiConfig = {
      key,
      defaultScope: (cruxDefaultScope?.value as CruxScope) || 'url',
      defaultDevice: (cruxDefaultDevice?.value as CruxFormFactor) || '',
      autoFetch: cruxAutoFetchCheck?.checked ?? true,
    };

    updateCruxCardStatus('testing');
    if (btnTestCruxKey) btnTestCruxKey.disabled = true;
    if (cruxTestFeedback) {
      cruxTestFeedback.hidden = false;
      cruxTestFeedback.className = 'api-test-feedback is-loading';
      cruxTestFeedback.textContent = 'Querying Google Chrome UX Report API (web.dev test)…';
    }

    try {
      const res = await testCruxKey(cfg);
      if (res.ok) {
        updateCruxCardStatus('connected', 'Verified & Working');
        saveCruxConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        if (cruxTestFeedback) {
          cruxTestFeedback.className = 'api-test-feedback is-success';
          const lcpText =
            res.lcpMs != null
              ? ` Sample p75 LCP (web.dev): ${(res.lcpMs / 1000).toFixed(2)} s.`
              : '';
          cruxTestFeedback.textContent = `✓ ${res.message} (latency ${res.latencyMs ?? 0}ms).${lcpText}`;
        }
      } else {
        updateCruxCardStatus('error', 'Connection failed');
        if (cruxTestFeedback) {
          cruxTestFeedback.className = 'api-test-feedback is-error';
          cruxTestFeedback.textContent = `✗ ${res.message}`;
        }
      }
    } finally {
      if (btnTestCruxKey) btnTestCruxKey.disabled = false;
    }
  });

  btnRemoveCruxKey?.addEventListener('click', () => {
    removeCruxConfig();
    if (cruxApiKeyInput) cruxApiKeyInput.value = '';
    updateCruxCardStatus('inactive');
    updateKeyIndicator();
    if (cruxTestFeedback) {
      cruxTestFeedback.hidden = false;
      cruxTestFeedback.className = 'api-test-feedback';
      cruxTestFeedback.textContent =
        'Google CrUX API key removed from browser storage.';
    }
  });

  function updateSeodataCardStatus(
    status: 'connected' | 'inactive' | 'testing' | 'error',
    text?: string
  ): void {
    if (!seodataCardStatus) return;
    const dot = seodataCardStatus.querySelector('.status-dot');
    const label = seodataCardStatus.querySelector('.status-label');
    if (dot) {
      dot.className = `status-dot ${
        status === 'connected'
          ? 'dot-active'
          : status === 'testing'
            ? 'dot-testing'
            : 'dot-inactive'
      }`;
    }
    if (label) {
      label.textContent =
        text ||
        (status === 'connected'
          ? 'Connected & Ready'
          : status === 'testing'
            ? 'Testing connection…'
            : status === 'error'
              ? 'Connection error'
              : 'Not configured');
    }
  }

  function syncSeodataFormFromStorage(): void {
    const sd = getSeodataConfig();
    if (seodataApiKeyInput) seodataApiKeyInput.value = sd?.key || '';
    if (seodataCountry) seodataCountry.value = sd?.country || 'us';
    if (seodataCustomEndpointInput) {
      seodataCustomEndpointInput.value = sd?.customEndpoint || '';
    }
    if (seodataAutoFetchCheck) {
      seodataAutoFetchCheck.checked = sd?.autoFetch !== false;
    }
    if (seodataAnonymousCheck) {
      seodataAnonymousCheck.checked = Boolean(sd?.useAnonymousFree);
    }
    updateSeodataCardStatus(
      sd ? 'connected' : 'inactive',
      sd
        ? sd.key
          ? 'Connected & Ready'
          : 'Anonymous Free Tier Ready'
        : undefined
    );
    if (seodataTestFeedback) {
      seodataTestFeedback.hidden = true;
      seodataTestFeedback.className = 'api-test-feedback';
      seodataTestFeedback.textContent = '';
    }
  }

  btnToggleSeodataKeyVis?.addEventListener('click', () => {
    if (!seodataApiKeyInput) return;
    const isPass = seodataApiKeyInput.type === 'password';
    seodataApiKeyInput.type = isPass ? 'text' : 'password';
    btnToggleSeodataKeyVis.setAttribute(
      'title',
      isPass ? 'Hide key' : 'Show key'
    );
  });

  btnClearSeodataKeyInput?.addEventListener('click', () => {
    if (seodataApiKeyInput) {
      seodataApiKeyInput.value = '';
      seodataApiKeyInput.focus();
    }
  });

  btnSaveSeodataKey?.addEventListener('click', () => {
    const key = seodataApiKeyInput?.value.trim() || '';
    const useAnonymousFree = seodataAnonymousCheck?.checked ?? false;
    if (!key && !useAnonymousFree) {
      removeSeodataConfig();
      updateSeodataCardStatus('inactive', 'Not configured');
      updateKeyIndicator();
      if (seodataTestFeedback) {
        seodataTestFeedback.hidden = false;
        seodataTestFeedback.className = 'api-test-feedback is-error';
        seodataTestFeedback.textContent =
          'seodata.dev configuration cleared (enter a Bearer key or enable anonymous free tier).';
      }
      return;
    }

    const cfg: Partial<SeodataApiConfig> = {
      key,
      country: seodataCountry?.value || 'us',
      customEndpoint: seodataCustomEndpointInput?.value.trim(),
      autoFetch: seodataAutoFetchCheck?.checked ?? true,
      useAnonymousFree,
    };
    saveSeodataConfig(cfg);
    updateSeodataCardStatus(
      'connected',
      key ? 'Saved & Connected' : 'Anonymous Tier Enabled'
    );
    updateKeyIndicator();

    if (seodataTestFeedback) {
      seodataTestFeedback.hidden = false;
      seodataTestFeedback.className = 'api-test-feedback is-success';
      seodataTestFeedback.textContent = key
        ? '✓ seodata.dev API key saved locally. Search volumes will be displayed beside Bing volume and cited as Source: seodata.dev API.'
        : '✓ seodata.dev free anonymous mode saved. Volumes will display beside Bing volume and cite Source: seodata.dev API.';
    }
  });

  btnTestSeodataKey?.addEventListener('click', async () => {
    const key = seodataApiKeyInput?.value.trim() || '';
    const useAnonymousFree = seodataAnonymousCheck?.checked ?? false;
    if (!key && !useAnonymousFree) {
      if (seodataTestFeedback) {
        seodataTestFeedback.hidden = false;
        seodataTestFeedback.className = 'api-test-feedback is-error';
        seodataTestFeedback.textContent =
          'Please enter a seodata.dev API key or enable the anonymous free tier checkbox.';
      }
      return;
    }

    const cfg: SeodataApiConfig = {
      key,
      country: seodataCountry?.value || 'us',
      customEndpoint: seodataCustomEndpointInput?.value.trim(),
      autoFetch: seodataAutoFetchCheck?.checked ?? true,
      useAnonymousFree,
    };

    updateSeodataCardStatus('testing');
    if (btnTestSeodataKey) btnTestSeodataKey.disabled = true;
    if (seodataTestFeedback) {
      seodataTestFeedback.hidden = false;
      seodataTestFeedback.className = 'api-test-feedback is-loading';
      seodataTestFeedback.textContent = 'Connecting to api.seodata.dev…';
    }

    try {
      const res = await testSeodataKey(cfg);
      if (res.ok) {
        updateSeodataCardStatus('connected', 'Verified & Working');
        saveSeodataConfig({ ...cfg, isValid: true });
        updateKeyIndicator();
        if (seodataTestFeedback) {
          seodataTestFeedback.className = 'api-test-feedback is-success';
          const volTxt =
            res.sampleVolume != null
              ? ` Sample query ("seo"): ${fmt(res.sampleVolume)}/mo`
              : '';
          const cpcTxt =
            res.sampleCpc != null ? ` · $${res.sampleCpc.toFixed(2)} CPC` : '';
          seodataTestFeedback.textContent = `✓ ${res.message} (latency ${res.latencyMs ?? 0}ms).${volTxt}${cpcTxt}`;
        }
      } else {
        updateSeodataCardStatus('error', 'Connection failed');
        if (seodataTestFeedback) {
          seodataTestFeedback.className = 'api-test-feedback is-error';
          seodataTestFeedback.textContent = `✗ ${res.message}`;
        }
      }
    } finally {
      if (btnTestSeodataKey) btnTestSeodataKey.disabled = false;
    }
  });

  btnRemoveSeodataKey?.addEventListener('click', () => {
    removeSeodataConfig();
    if (seodataApiKeyInput) seodataApiKeyInput.value = '';
    if (seodataAnonymousCheck) seodataAnonymousCheck.checked = false;
    updateSeodataCardStatus('inactive');
    updateKeyIndicator();
    if (seodataTestFeedback) {
      seodataTestFeedback.hidden = false;
      seodataTestFeedback.className = 'api-test-feedback';
      seodataTestFeedback.textContent =
        'seodata.dev configuration removed from browser storage.';
    }
  });

  btnClearAllKeys?.addEventListener('click', () => {
    if (confirm('Clear all stored API keys from this browser?')) {
      clearAllApiKeys();
      syncBingFormFromStorage();
      syncCruxFormFromStorage();
      syncSeodataFormFromStorage();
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
  };
}
