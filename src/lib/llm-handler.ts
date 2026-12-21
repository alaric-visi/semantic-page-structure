/**
 * Stateless server-side proxy for multi-LLM prompt execution, key tests and
 * exact token counting (Claude, OpenAI, DeepSeek, Kimi) so strict CSP stays intact.
 */

import { jsonResponse, upstreamStatus } from './http-json';
import { LLM_PROVIDERS, type LlmProviderId } from './llm-service';

const ANTHROPIC_VERSION = '2023-06-01';
const LLM_TIMEOUT_MS = 45_000;

interface LlmProxyPayload {
  action?: 'test' | 'run' | 'count';
  provider?: LlmProviderId;
  apiKey?: string;
  model?: string;
  prompt?: string;
}

function isProviderId(val: unknown): val is LlmProviderId {
  return val === 'claude' || val === 'openai' || val === 'deepseek' || val === 'kimi';
}

function extractErrorMessage(rawText: string, status: number, providerName: string): string {
  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string } | string;
      message?: string;
    };
    const msg =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error?.message || parsed.message || '';
    if (msg) return `${providerName} (${status}): ${msg}`;
  } catch {
    // Fall back to raw text slice
  }
  const snippet = rawText.slice(0, 180).trim();
  return `${providerName} returned HTTP ${status}${snippet ? `: ${snippet}` : ''}`;
}

export async function handleLlmRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'POST only.' }, 405);
  }

  let payload: LlmProxyPayload;
  try {
    payload = (await request.json()) as LlmProxyPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Request body must be valid JSON.' }, 400);
  }

  if (!isProviderId(payload.provider)) {
    return jsonResponse({ ok: false, error: 'Unsupported LLM provider.' }, 400);
  }

  const provider = LLM_PROVIDERS[payload.provider];
  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: `Please provide your ${provider.name} API key on the Integrations page.` },
      400
    );
  }

  const model = (payload.model || '').trim() || provider.defaultModel;
  const action = payload.action || 'run';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);
  const t0 = Date.now();

  try {
    if (action === 'count') {
      const prompt = (payload.prompt || '').trim();
      if (!prompt) return jsonResponse({ ok: true, tokens: 0, exact: true }, 200);

      if (provider.id === 'claude' && provider.countUrl) {
        const res = await fetch(provider.countUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': ANTHROPIC_VERSION,
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
          }),
          signal: controller.signal,
        });
        const raw = await res.text();
        if (!res.ok) {
          return jsonResponse(
            { ok: false, error: extractErrorMessage(raw, res.status, provider.name) },
            upstreamStatus(res.status)
          );
        }
        const parsed = JSON.parse(raw) as { input_tokens?: number };
        return jsonResponse({ ok: true, tokens: parsed.input_tokens ?? 0, exact: true }, 200);
      }

      if (provider.id === 'kimi' && provider.countUrl) {
        const res = await fetch(provider.countUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
          }),
          signal: controller.signal,
        });
        const raw = await res.text();
        if (!res.ok) {
          return jsonResponse(
            { ok: false, error: extractErrorMessage(raw, res.status, provider.name) },
            upstreamStatus(res.status)
          );
        }
        const parsed = JSON.parse(raw) as { data?: { total_tokens?: number }; total_tokens?: number };
        const total = parsed.data?.total_tokens ?? parsed.total_tokens ?? 0;
        return jsonResponse({ ok: true, tokens: total, exact: true }, 200);
      }

      // OpenAI / DeepSeek fall back to fast approximate token estimate
      return jsonResponse(
        { ok: true, tokens: Math.max(1, Math.ceil(prompt.length / 4)), exact: false },
        200
      );
    }

    const prompt = action === 'test' ? 'Reply with the single word OK.' : (payload.prompt || '').trim();
    if (!prompt) {
      return jsonResponse({ ok: false, error: 'Prompt text is required.' }, 400);
    }

    if (provider.id === 'claude') {
      const res = await fetch(provider.chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model,
          max_tokens: action === 'test' ? 16 : 2048,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      const latencyMs = Date.now() - t0;
      if (!res.ok) {
        return jsonResponse(
          { ok: false, error: extractErrorMessage(raw, res.status, provider.name) },
          upstreamStatus(res.status)
        );
      }
      const parsed = JSON.parse(raw) as {
        content?: Array<{ type?: string; text?: string; thinking?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (parsed.content || [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('\n')
        .trim();
      const reasoning = (parsed.content || [])
        .filter((c) => c.type === 'thinking' && typeof c.thinking === 'string')
        .map((c) => c.thinking)
        .join('\n')
        .trim();
      return jsonResponse(
        {
          ok: true,
          provider: provider.id,
          model,
          message: action === 'test' ? `Connected to ${provider.name} (${model}).` : undefined,
          text,
          ...(reasoning ? { reasoning } : {}),
          inputTokens: parsed.usage?.input_tokens,
          outputTokens: parsed.usage?.output_tokens,
          latencyMs,
        },
        200
      );
    }

    // OpenAI-compatible chat completions (OpenAI, DeepSeek, Kimi)
    const res = await fetch(provider.chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: action === 'test' ? 16 : 2048,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    const raw = await res.text();
    const latencyMs = Date.now() - t0;
    if (!res.ok) {
      return jsonResponse(
        { ok: false, error: extractErrorMessage(raw, res.status, provider.name) },
        upstreamStatus(res.status)
      );
    }
    const parsed = JSON.parse(raw) as {
      choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const msg = parsed.choices?.[0]?.message;
    const text = (msg?.content || '').trim();
    const reasoning = (msg?.reasoning_content || '').trim();
    return jsonResponse(
      {
        ok: true,
        provider: provider.id,
        model,
        message: action === 'test' ? `Connected to ${provider.name} (${model}).` : undefined,
        text,
        ...(reasoning ? { reasoning } : {}),
        inputTokens: parsed.usage?.prompt_tokens,
        outputTokens: parsed.usage?.completion_tokens,
        latencyMs,
      },
      200
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse({ ok: false, error: `${provider.name} request timed out.` }, 504);
    }
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : `Failed to reach ${provider.name}.` },
      502
    );
  } finally {
    clearTimeout(timer);
  }
}
