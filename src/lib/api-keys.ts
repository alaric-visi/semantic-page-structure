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

export interface LighthouseApiConfig {
  key: string;
  defaultStrategy?: 'mobile' | 'desktop';
  autoFetch?: boolean;
  reuseCruxKey?: boolean;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
}

export interface JinaApiConfig {
  key: string;
  engine?: 'auto' | 'browser' | 'direct';
  returnFormat?: 'markdown' | 'text' | 'html';
  retainImages?: 'all' | 'alt' | 'none';
  linkStyle?: 'inline' | 'referenced' | 'none';
  removeOverlay?: boolean;
  useForAnalyzeFallback?: boolean;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
}

import type { LlmProviderId } from './llm-service';

export interface LlmApiConfig {
  key: string;
  model: string;
  lastTested?: string;
  isValid?: boolean;
  lastError?: string;
}

export interface StoredApiKeys {
  bing?: BingApiConfig;
  crux?: CruxApiConfig;
  seodata?: SeodataApiConfig;
  lighthouse?: LighthouseApiConfig;
  jina?: JinaApiConfig;
  llm?: Partial<Record<LlmProviderId, LlmApiConfig>>;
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

type ProviderId = 'bing' | 'crux' | 'seodata' | 'lighthouse' | 'jina';
type ConfigOf<K extends ProviderId> = NonNullable<StoredApiKeys[K]>;

const hasKey = (cfg: { key?: string }): boolean => Boolean(cfg.key?.trim());

/**
 * get/save/remove for one provider's settings inside the shared localStorage
 * entry. `isUsable` decides when get() reports the provider as configured;
 * `defaults` fill in a first save.
 */
function providerStore<K extends ProviderId>(
  id: K,
  defaults: Omit<ConfigOf<K>, 'key'>,
  isUsable: (cfg: ConfigOf<K>) => boolean,
) {
  return {
    get(): ConfigOf<K> | null {
      const cfg = getStoredApiKeys()[id] as ConfigOf<K> | undefined;
      return cfg && isUsable(cfg) ? cfg : null;
    },
    save(patch: Partial<ConfigOf<K>>): StoredApiKeys {
      const current = getStoredApiKeys();
      const existing = (current[id] ?? { ...defaults, key: '' }) as ConfigOf<K>;
      current[id] = {
        ...existing,
        ...patch,
        key: (patch.key ?? existing.key).trim(),
      } as StoredApiKeys[K];
      saveStoredApiKeys(current);
      return current;
    },
    remove(): StoredApiKeys {
      const current = getStoredApiKeys();
      delete current[id];
      saveStoredApiKeys(current);
      return current;
    },
  };
}

const bing = providerStore(
  'bing',
  { serviceType: 'webmaster', market: 'en-US', autoFetch: true },
  hasKey,
);
export const getBingConfig = bing.get;
export const saveBingConfig = bing.save;
export const removeBingConfig = bing.remove;

const crux = providerStore(
  'crux',
  { defaultScope: 'url', defaultDevice: '', autoFetch: true },
  hasKey,
);
export const getCruxConfig = crux.get;
export const saveCruxConfig = crux.save;
export const removeCruxConfig = crux.remove;

// seodata.dev also works without a key on its anonymous free tier.
const seodata = providerStore(
  'seodata',
  { country: 'us', autoFetch: true, useAnonymousFree: false },
  (cfg) => hasKey(cfg) || Boolean(cfg.useAnonymousFree),
);
export const getSeodataConfig = seodata.get;
export const saveSeodataConfig = seodata.save;
export const removeSeodataConfig = seodata.remove;

// Lighthouse works without a key (anonymous PageSpeed quota, or the CrUX key),
// so any saved settings count as configured.
const lighthouse = providerStore(
  'lighthouse',
  { defaultStrategy: 'mobile', autoFetch: false, reuseCruxKey: true },
  () => true,
);
export const getLighthouseConfig = lighthouse.get;
export const saveLighthouseConfig = lighthouse.save;
export const removeLighthouseConfig = lighthouse.remove;

const jina = providerStore(
  'jina',
  {
    engine: 'auto',
    returnFormat: 'markdown',
    retainImages: 'all',
    linkStyle: 'inline',
    removeOverlay: false,
    useForAnalyzeFallback: false,
  },
  hasKey,
);
export const getJinaConfig = jina.get;
export const saveJinaConfig = jina.save;
export const removeJinaConfig = jina.remove;

export function getLlmConfig(provider: LlmProviderId): LlmApiConfig | null {
  const cfg = getStoredApiKeys().llm?.[provider];
  return cfg && cfg.key?.trim() ? cfg : null;
}

export function saveLlmConfig(
  provider: LlmProviderId,
  patch: Partial<LlmApiConfig> & { model: string }
): StoredApiKeys {
  const current = getStoredApiKeys();
  const existing = current.llm?.[provider] ?? { key: '', model: patch.model };
  current.llm = {
    ...(current.llm ?? {}),
    [provider]: {
      ...existing,
      ...patch,
      key: (patch.key ?? existing.key).trim(),
    },
  };
  saveStoredApiKeys(current);
  return current;
}

export function removeLlmConfig(provider: LlmProviderId): StoredApiKeys {
  const current = getStoredApiKeys();
  if (current.llm) {
    delete current.llm[provider];
    saveStoredApiKeys(current);
  }
  return current;
}

export function clearAllApiKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

