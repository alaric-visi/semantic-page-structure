/**
 * Shared behaviour for one provider card on the API Keys page: the status
 * badge, the feedback line, show/hide and clear for the key field, and the
 * Test button's loading state. Each card's elements follow one id pattern,
 * e.g. for prefix "bing": #bingApiKeyInput, #btnToggleBingKeyVis,
 * #btnClearBingKeyInput, #btnSaveBingKey, #btnTestBingKey, #btnRemoveBingKey,
 * #bingTestFeedback and #bingCardStatus.
 */
import type { StudioCore } from './context';

export type CardStatus = 'connected' | 'inactive' | 'testing' | 'error';
export type FeedbackKind = 'info' | 'success' | 'error' | 'loading';

export interface CardLabels {
  connected: string;
  error: string;
  inactive: string;
}

const DEFAULT_LABELS: CardLabels = {
  connected: 'Connected & Ready',
  error: 'Key error',
  inactive: 'Not configured',
};

const DOT_CLASS: Record<CardStatus, string> = {
  connected: 'dot-active',
  testing: 'dot-testing',
  inactive: 'dot-inactive',
  error: 'dot-inactive',
};

export function createKeyCard(
  $: StudioCore['$'],
  prefix: string,
  labels: Partial<CardLabels> = {},
) {
  const Cap = prefix[0].toUpperCase() + prefix.slice(1);
  const input = $<HTMLInputElement>(`#${prefix}ApiKeyInput`);
  const btnToggle = $<HTMLButtonElement>(`#btnToggle${Cap}KeyVis`);
  const btnClear = $<HTMLButtonElement>(`#btnClear${Cap}KeyInput`);
  const btnSave = $<HTMLButtonElement>(`#btnSave${Cap}Key`);
  const btnTest = $<HTMLButtonElement>(`#btnTest${Cap}Key`);
  const btnRemove = $<HTMLButtonElement>(`#btnRemove${Cap}Key`);
  const feedbackEl = $(`#${prefix}TestFeedback`);
  const statusEl = $(`#${prefix}CardStatus`);
  const text = { ...DEFAULT_LABELS, ...labels };

  btnToggle?.addEventListener('click', () => {
    if (!input) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btnToggle.setAttribute('title', isPass ? 'Hide key' : 'Show key');
  });

  btnClear?.addEventListener('click', () => {
    if (!input) return;
    input.value = '';
    input.focus();
  });

  function setStatus(status: CardStatus, label?: string): void {
    if (!statusEl) return;
    const dot = statusEl.querySelector('.status-dot');
    const labelEl = statusEl.querySelector('.status-label');
    if (dot) dot.className = `status-dot ${DOT_CLASS[status]}`;
    if (labelEl) {
      labelEl.textContent =
        label || (status === 'testing' ? 'Testing connection…' : text[status]);
    }
  }

  function feedback(kind: FeedbackKind, message: string): void {
    if (!feedbackEl) return;
    feedbackEl.hidden = false;
    feedbackEl.className = `api-test-feedback${kind === 'info' ? '' : ` is-${kind}`}`;
    feedbackEl.textContent = message;
  }

  function hideFeedback(): void {
    if (!feedbackEl) return;
    feedbackEl.hidden = true;
    feedbackEl.className = 'api-test-feedback';
    feedbackEl.textContent = '';
  }

  /**
   * Runs a connection test with the button disabled and a loading message.
   * On success, `onOk` saves whatever it needs and returns the success text.
   */
  async function runTest<R extends { ok: boolean; message: string }>(
    loadingText: string,
    test: () => Promise<R>,
    onOk: (res: R) => string,
  ): Promise<void> {
    setStatus('testing');
    if (btnTest) btnTest.disabled = true;
    feedback('loading', loadingText);
    try {
      const res = await test();
      if (res.ok) {
        setStatus('connected', 'Verified & Working');
        feedback('success', onOk(res));
      } else {
        setStatus('error', 'Connection failed');
        feedback('error', `✗ ${res.message}`);
      }
    } finally {
      if (btnTest) btnTest.disabled = false;
    }
  }

  return {
    input,
    keyValue: () => input?.value.trim() || '',
    onSave: (fn: () => void) => btnSave?.addEventListener('click', fn),
    onTest: (fn: () => void) => btnTest?.addEventListener('click', fn),
    onRemove: (fn: () => void) => btnRemove?.addEventListener('click', fn),
    setStatus,
    feedback,
    hideFeedback,
    runTest,
  };
}
