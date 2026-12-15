export interface BingApiConfig {
  key: string;
  serviceType: 'azure' | 'webmaster' | 'custom';
  customEndpoint?: string;
  market?: string;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
  autoFetch?: boolean;
}

export interface CruxApiConfig {
  key: string;
  defaultScope?: 'url' | 'origin';
  defaultDevice?: '' | 'PHONE' | 'DESKTOP' | 'TABLET';
  autoFetch?: boolean;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
}

export interface SeodataApiConfig {
  key: string;
  country?: string;
  customEndpoint?: string;
  autoFetch?: boolean;
  useAnonymousFree?: boolean;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
}

export interface StoredApiKeys {
  bing?: BingApiConfig;
  crux?: CruxApiConfig;
  seodata?: SeodataApiConfig;
  google?: { key: string };
  openai?: { key: string };
}

const STORAGE_KEY = 'ps_api_keys_v1';

export function getStoredApiKeys(): StoredApiKeys {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredApiKeys;
  } catch {
    return {};
  }
}

export function saveStoredApiKeys(keys: StoredApiKeys): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch (err) {
    console.error('Failed to save API keys to localStorage:', err);
  }
}

export function getBingConfig(): BingApiConfig | null {
  const keys = getStoredApiKeys();
  if (keys.bing && keys.bing.key && keys.bing.key.trim()) {
    return keys.bing;
  }
  return null;
}

export function saveBingConfig(cfg: Partial<BingApiConfig>): StoredApiKeys {
  const current = getStoredApiKeys();
  const existing = current.bing || {
    key: '',
    serviceType: 'webmaster',
    market: 'en-US',
    autoFetch: true,
  };
  const updated: BingApiConfig = {
    ...existing,
    ...cfg,
    key: (cfg.key ?? existing.key).trim(),
  };
  current.bing = updated;
  saveStoredApiKeys(current);
  return current;
}

export function removeBingConfig(): StoredApiKeys {
  const current = getStoredApiKeys();
  delete current.bing;
  saveStoredApiKeys(current);
  return current;
}

export function getCruxConfig(): CruxApiConfig | null {
  const keys = getStoredApiKeys();
  if (keys.crux && keys.crux.key && keys.crux.key.trim()) {
    return keys.crux;
  }
  return null;
}

export function saveCruxConfig(cfg: Partial<CruxApiConfig>): StoredApiKeys {
  const current = getStoredApiKeys();
  const existing = current.crux || {
    key: '',
    defaultScope: 'url',
    defaultDevice: '',
    autoFetch: true,
  };
  const updated: CruxApiConfig = {
    ...existing,
    ...cfg,
    key: (cfg.key ?? existing.key).trim(),
  };
  current.crux = updated;
  saveStoredApiKeys(current);
  return current;
}

export function removeCruxConfig(): StoredApiKeys {
  const current = getStoredApiKeys();
  delete current.crux;
  saveStoredApiKeys(current);
  return current;
}

export function getSeodataConfig(): SeodataApiConfig | null {
  const keys = getStoredApiKeys();
  if (
    keys.seodata &&
    ((keys.seodata.key && keys.seodata.key.trim()) ||
      keys.seodata.useAnonymousFree)
  ) {
    return keys.seodata;
  }
  return null;
}

export function saveSeodataConfig(cfg: Partial<SeodataApiConfig>): StoredApiKeys {
  const current = getStoredApiKeys();
  const existing = current.seodata || {
    key: '',
    country: 'us',
    autoFetch: true,
    useAnonymousFree: false,
  };
  const updated: SeodataApiConfig = {
    ...existing,
    ...cfg,
    key: (cfg.key ?? existing.key).trim(),
  };
  current.seodata = updated;
  saveStoredApiKeys(current);
  return current;
}

export function removeSeodataConfig(): StoredApiKeys {
  const current = getStoredApiKeys();
  delete current.seodata;
  saveStoredApiKeys(current);
  return current;
}

export function clearAllApiKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

