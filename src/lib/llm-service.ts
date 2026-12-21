/**
 * Multi-LLM provider registry, prompt composer, token counting and client proxy
 * helpers adapted from https://github.com/alaric-visi/jina-ai-fetch-website.
 */

export type LlmProviderId = 'claude' | 'openai' | 'deepseek' | 'kimi';

export interface LlmModelOption {
  id: string;
  label: string;
  reasoning: boolean;
}

export interface LlmProviderSpec {
  id: LlmProviderId;
  name: string;
  shortName: string;
  endpointHost: string;
  chatUrl: string;
  countUrl?: string;
  docsUrl: string;
  defaultModel: string;
  placeholder: string;
  models: LlmModelOption[];
}

export const LLM_PROVIDERS: Record<LlmProviderId, LlmProviderSpec> = {
  claude: {
    id: 'claude',
    name: 'Claude (Anthropic)',
    shortName: 'Claude',
    endpointHost: 'api.anthropic.com',
    chatUrl: 'https://api.anthropic.com/v1/messages',
    countUrl: 'https://api.anthropic.com/v1/messages/count_tokens',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    defaultModel: 'claude-sonnet-5-5',
    placeholder: 'sk-ant-...',
    models: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', reasoning: true },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', reasoning: true },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', reasoning: false },
      { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', reasoning: true },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', reasoning: true },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6', reasoning: true },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', reasoning: false },
    ],
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    endpointHost: 'api.openai.com',
    chatUrl: 'https://api.openai.com/v1/chat/completions',
    docsUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-6.2-sol',
    placeholder: 'sk-...',
    models: [
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', reasoning: true },
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', reasoning: true },
      { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol', reasoning: true },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', reasoning: false },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', reasoning: false },
      { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol', reasoning: true },
      { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra', reasoning: false },
      { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna', reasoning: false },
      { id: 'gpt-5.4', label: 'GPT-5.4', reasoning: false },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini', reasoning: false },
    ],
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    endpointHost: 'api.deepseek.com',
    chatUrl: 'https://api.deepseek.com/chat/completions',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    defaultModel: 'deepseek-flash',
    placeholder: 'sk-...',
    models: [
      { id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash', reasoning: true },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', reasoning: true },
    ],
  },
  kimi: {
    id: 'kimi',
    name: 'Kimi (Moonshot)',
    shortName: 'Kimi',
    endpointHost: 'api.moonshot.ai',
    chatUrl: 'https://api.moonshot.ai/v1/chat/completions',
    countUrl: 'https://api.moonshot.ai/v1/tokenizers/estimate-token-count',
    docsUrl: 'https://platform.moonshot.ai/console/api-keys',
    defaultModel: 'kimi-k3.1-pro',
    placeholder: 'sk-...',
    models: [
      { id: 'kimi-k3.1-pro', label: 'Kimi K3.1 Pro', reasoning: true },
      { id: 'kimi-k3.1-pro-highspeed', label: 'Kimi K3.1 Pro Highspeed', reasoning: true },
      { id: 'kimi-k3', label: 'Kimi K3', reasoning: true },
    ],
  },
};

export const LLM_PROVIDER_IDS: LlmProviderId[] = ['claude', 'openai', 'deepseek', 'kimi'];

export type PromptTemplateId =
  | 'summarise'
  | 'key_facts'
  | 'flashcards'
  | 'translate'
  | 'ask'
  | 'custom';

export interface PromptTemplate {
  id: PromptTemplateId;
  label: string;
  body: string;
}

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'summarise',
    label: 'Summarise',
    body: 'Summarise "{{title}}" ({{url}}) in 5 clear bullet points for a technical SEO reader. Lead with the main takeaway and preserve any specific numbers or recommendations.',
  },
  {
    id: 'key_facts',
    label: 'Extract key facts',
    body: 'Extract the key facts, entities, definitions and claims from "{{title}}" ({{url}}) as a concise structured list. Flag any statements that lack supporting evidence or citations.',
  },
  {
    id: 'flashcards',
    label: 'Q&A flashcards',
    body: 'Create 8 high-value Q&A flashcards based strictly on "{{title}}" ({{url}}). Keep answers factual and grounded in the source text.',
  },
  {
    id: 'translate',
    label: 'Translate',
    body: 'Translate the content of "{{title}}" into {{language}}. Preserve Markdown headings, lists, links and code blocks accurately.',
  },
  {
    id: 'ask',
    label: 'Ask a question',
    body: 'Answer the following question using only the provided document ("{{title}}", {{url}}). Quote relevant phrases and note if the document does not cover the answer.\n\nQuestion: {{question}}',
  },
  {
    id: 'custom',
    label: 'Custom',
    body: 'Analyse "{{title}}" ({{url}}) and highlight semantic structure gaps, missing subtopics and opportunities to improve clarity for both readers and search engines.',
  },
];

export function getPromptTemplate(id: PromptTemplateId): PromptTemplate {
  return PROMPT_TEMPLATES.find((t) => t.id === id) ?? PROMPT_TEMPLATES[0];
}

export function composePrompt(opts: {
  templateText: string;
  content: string;
  title: string;
  url: string;
  question?: string;
  language?: string;
  order?: 'doc_first' | 'instr_first';
  wrapXml?: boolean;
}): string {
  const instructions = opts.templateText
    .replace(/\{\{title\}\}/g, opts.title || 'Untitled Page')
    .replace(/\{\{url\}\}/g, opts.url || '')
    .replace(/\{\{question\}\}/g, opts.question?.trim() || 'What are the main recommendations?')
    .replace(/\{\{language\}\}/g, opts.language?.trim() || 'Spanish')
    .trim();

  const escAttr = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const docBlock = opts.wrapXml !== false
    ? `<document title="${escAttr(opts.title || 'Untitled Page')}" source="${escAttr(opts.url || '')}">\n${opts.content}\n</document>`
    : opts.content;

  return opts.order === 'instr_first'
    ? `${instructions}\n\n${docBlock}`
    : `${docBlock}\n\n${instructions}`;
}

export interface LlmRunResponse {
  ok: boolean;
  provider: LlmProviderId;
  model: string;
  text: string;
  reasoning?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  isDemo?: boolean;
  error?: string;
}

export interface LlmCountResponse {
  ok: boolean;
  tokens?: number;
  exact?: boolean;
  error?: string;
}

export async function testLlmProviderKey(params: {
  provider: LlmProviderId;
  apiKey: string;
  model?: string;
}): Promise<{ ok: boolean; message: string; latencyMs?: number }> {
  try {
    const res = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        provider: params.provider,
        apiKey: params.apiKey,
        model: params.model || LLM_PROVIDERS[params.provider].defaultModel,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string; message?: string; latencyMs?: number };
    if (!res.ok || !data.ok) {
      return { ok: false, message: data.error || data.message || `HTTP ${res.status}` };
    }
    return {
      ok: true,
      message: data.message || `Connected to ${LLM_PROVIDERS[params.provider].name}.`,
      latencyMs: data.latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error verifying LLM API key.',
    };
  }
}

export async function countLlmTokens(params: {
  provider: LlmProviderId;
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<LlmCountResponse> {
  try {
    const res = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'count',
        provider: params.provider,
        apiKey: params.apiKey,
        model: params.model,
        prompt: params.prompt,
      }),
    });
    const data = (await res.json()) as LlmCountResponse;
    if (!res.ok || !data.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Token count failed.' };
  }
}

export async function runLlmPrompt(params: {
  provider: LlmProviderId;
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<LlmRunResponse> {
  const res = await fetch('/api/llm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'run',
      provider: params.provider,
      apiKey: params.apiKey,
      model: params.model,
      prompt: params.prompt,
    }),
  });
  const data = (await res.json()) as LlmRunResponse;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `LLM request failed (HTTP ${res.status}).`);
  }
  return data;
}

/** Offline demo output so users can test the Prompt Composer without API keys. */
export function buildDemoLlmResponse(params: {
  provider: LlmProviderId;
  model: string;
  templateId: PromptTemplateId;
  title: string;
  content: string;
}): LlmRunResponse {
  const headings = [...params.content.matchAll(/^#{1,3}\s+(.+)$/gm)]
    .map((m) => m[1].trim())
    .slice(0, 6);
  const words = params.content.trim().split(/\s+/).filter(Boolean).length;
  const estIn = Math.max(1, Math.ceil(params.content.length / 4));
  const headingBullets = headings.length
    ? headings.map((h) => `- **${h}**`).join('\n')
    : '- Core document overview and primary recommendations';

  let text = '';
  if (params.templateId === 'flashcards') {
    text = `### Demo Q&A Flashcards — ${params.title}\n\n1. **Q:** What is the main subject of this page?\n   **A:** ${params.title} (approx. ${words} words extracted via Jina Reader).\n2. **Q:** Which key sections appear in the document outline?\n   **A:** ${headings.slice(0, 3).join(', ') || 'Main content body'}.\n\n_Offline demo response — connect a ${LLM_PROVIDERS[params.provider].shortName} API key in Integrations for live generation._`;
  } else if (params.templateId === 'key_facts') {
    text = `### Demo Key Facts — ${params.title}\n\n- **Word count:** ~${words.toLocaleString()} words\n- **Sections detected:** ${headings.length}\n${headingBullets}\n\n_Offline demo response — connect a ${LLM_PROVIDERS[params.provider].shortName} API key in Integrations for live generation._`;
  } else {
    text = `### Demo Summary — ${params.title}\n\nThis offline preview simulates **${LLM_PROVIDERS[params.provider].name}** (\`${params.model}\`). Key sections covered in the extracted Markdown:\n\n${headingBullets}\n\n- Approximate input size: **${estIn.toLocaleString()} tokens** across **${words.toLocaleString()} words**.\n\n_Connect an API key for Claude, OpenAI, DeepSeek or Kimi in Integrations to run this prompt live._`;
  }

  return {
    ok: true,
    provider: params.provider,
    model: params.model,
    text,
    reasoning:
      LLM_PROVIDERS[params.provider].models.find((m) => m.id === params.model)?.reasoning
        ? 'Offline simulation: scanned Markdown headings and word count to assemble a preview response without calling an external LLM API.'
        : undefined,
    inputTokens: estIn,
    outputTokens: Math.max(1, Math.ceil(text.length / 4)),
    latencyMs: 120,
    isDemo: true,
  };
}
