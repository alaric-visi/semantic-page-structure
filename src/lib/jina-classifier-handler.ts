/**
 * Stateless server-side proxy for Jina AI Classifier (`api.jina.ai/v1/classify`)
 * and Embeddings (`api.jina.ai/v1/embeddings` with cosine-softmax scoring).
 * Splits large batches into chunks of 64 items and enforces a 30s per-batch timeout.
 */

import { jsonResponse, upstreamStatus } from './http-json';
import {
  buildItemResult,
  CLASSIFIER_MODELS,
  scoreFromEmbeddings,
  type ClassifierEngine,
  type ClassifierItemResult,
  type ClassifierLabelDef,
  type ClassifierModelId,
} from './jina-classifier-service';

const JINA_CLASSIFY_URL = 'https://api.jina.ai/v1/classify';
const JINA_EMBEDDINGS_URL = 'https://api.jina.ai/v1/embeddings';
const BATCH_SIZE = 64;
const BATCH_TIMEOUT_MS = 30_000;

interface ClassifyProxyPayload {
  apiKey?: string;
  engine?: ClassifierEngine;
  model?: ClassifierModelId;
  inputs?: Array<{ text: string; expected?: string }>;
  labels?: ClassifierLabelDef[];
}

function mapUpstreamError(status: number, body: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(body) as { detail?: string; message?: string; error?: string };
    detail = parsed.detail || parsed.message || parsed.error || '';
  } catch {
    detail = body.slice(0, 180).trim();
  }
  if (status === 401 || status === 403) {
    return `Jina AI rejected the API key (${status}). ${detail || 'Check your Jina key in Integrations.'}`;
  }
  if (status === 429) {
    return `Jina AI rate limit exceeded (429). Wait briefly or reduce batch size.`;
  }
  return `Jina Classifier returned HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

async function postJinaJson(url: string, apiKey: string, body: unknown): Promise<{ raw: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BATCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return { raw: await res.text(), status: res.status };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleJinaClassifyRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'POST only.' }, 405);
  }

  let payload: ClassifyProxyPayload;
  try {
    payload = (await request.json()) as ClassifyProxyPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Request body must be valid JSON.' }, 400);
  }

  const apiKey = (payload.apiKey || '').trim();
  if (!apiKey) {
    return jsonResponse(
      { ok: false, error: 'Connect your Jina AI API key in Integrations to run live classification.' },
      400
    );
  }

  const inputs = Array.isArray(payload.inputs)
    ? payload.inputs
        .map((it) => ({
          text: typeof it?.text === 'string' ? it.text.trim() : '',
          ...(typeof it?.expected === 'string' && it.expected.trim() ? { expected: it.expected.trim() } : {}),
        }))
        .filter((it) => Boolean(it.text))
        .slice(0, 5000)
    : [];

  const labels = Array.isArray(payload.labels)
    ? payload.labels
        .map((l) => ({
          name: typeof l?.name === 'string' ? l.name.trim() : '',
          ...(typeof l?.description === 'string' && l.description.trim()
            ? { description: l.description.trim() }
            : {}),
        }))
        .filter((l) => Boolean(l.name))
        .slice(0, 50)
    : [];

  if (!inputs.length) {
    return jsonResponse({ ok: false, error: 'Provide at least one text item to classify.' }, 400);
  }
  if (labels.length < 2) {
    return jsonResponse({ ok: false, error: 'Provide at least two candidate labels.' }, 400);
  }

  const engine: ClassifierEngine = payload.engine === 'embeddings' ? 'embeddings' : 'classify';
  const modelSpec =
    CLASSIFIER_MODELS.find((m) => m.id === payload.model) ??
    CLASSIFIER_MODELS.find((m) => (engine === 'classify' ? m.supportsClassify : m.supportsEmbeddings)) ??
    CLASSIFIER_MODELS[0];

  const labelPayloads = labels.map((l) => (l.description ? `${l.name}: ${l.description}` : l.name));
  const payloadToName = new Map<string, string>();
  labels.forEach((l, i) => payloadToName.set(labelPayloads[i], l.name));

  const t0 = Date.now();
  let tokensUsed = 0;

  try {
    if (engine === 'classify') {
      const items: ClassifierItemResult[] = [];
      for (let start = 0; start < inputs.length; start += BATCH_SIZE) {
        const chunk = inputs.slice(start, start + BATCH_SIZE);
        const { raw, status } = await postJinaJson(JINA_CLASSIFY_URL, apiKey, {
          model: modelSpec.id,
          input: chunk.map((c) => c.text),
          labels: labelPayloads,
        });
        if (status < 200 || status >= 300) {
          return jsonResponse({ ok: false, error: mapUpstreamError(status, raw) }, upstreamStatus(status));
        }
        const parsed = JSON.parse(raw) as {
          data?: Array<{
            index?: number;
            predictions?: Array<{ label: string; score: number }>;
          }>;
          usage?: { total_tokens?: number };
        };
        tokensUsed += parsed.usage?.total_tokens ?? 0;
        const rows = parsed.data || [];
        chunk.forEach((item, offset) => {
          const entry = rows[offset];
          const scoreMap: Record<string, number> = {};
          for (const lbl of labels) scoreMap[lbl.name] = 0;
          for (const p of entry?.predictions || []) {
            const mappedName = payloadToName.get(p.label) ?? p.label;
            scoreMap[mappedName] = Number(p.score.toFixed(4));
          }
          items.push(buildItemResult(start + offset, item.text, scoreMap, item.expected));
        });
      }
      return jsonResponse(
        { ok: true, items, tokensUsed, latencyMs: Date.now() - t0 },
        200
      );
    }

    // Embeddings + cosine similarity softmax
    const labelRes = await postJinaJson(JINA_EMBEDDINGS_URL, apiKey, {
      model: modelSpec.id,
      ...(modelSpec.taskAdapter ? { task: modelSpec.taskAdapter } : {}),
      input: labelPayloads,
    });
    if (labelRes.status < 200 || labelRes.status >= 300) {
      return jsonResponse(
        { ok: false, error: mapUpstreamError(labelRes.status, labelRes.raw) },
        upstreamStatus(labelRes.status)
      );
    }
    const labelParsed = JSON.parse(labelRes.raw) as {
      data?: Array<{ embedding: number[] }>;
      usage?: { total_tokens?: number };
    };
    tokensUsed += labelParsed.usage?.total_tokens ?? 0;
    const labelVectors = (labelParsed.data || []).map((d) => d.embedding || []);

    const inputVectors: number[][] = [];
    for (let start = 0; start < inputs.length; start += BATCH_SIZE) {
      const chunk = inputs.slice(start, start + BATCH_SIZE);
      const inRes = await postJinaJson(JINA_EMBEDDINGS_URL, apiKey, {
        model: modelSpec.id,
        ...(modelSpec.taskAdapter ? { task: modelSpec.taskAdapter } : {}),
        input: chunk.map((c) => c.text),
      });
      if (inRes.status < 200 || inRes.status >= 300) {
        return jsonResponse(
          { ok: false, error: mapUpstreamError(inRes.status, inRes.raw) },
          upstreamStatus(inRes.status)
        );
      }
      const inParsed = JSON.parse(inRes.raw) as {
        data?: Array<{ embedding: number[] }>;
        usage?: { total_tokens?: number };
      };
      tokensUsed += inParsed.usage?.total_tokens ?? 0;
      for (const d of inParsed.data || []) inputVectors.push(d.embedding || []);
    }

    const items = scoreFromEmbeddings(inputs, labels, inputVectors, labelVectors);
    return jsonResponse(
      { ok: true, items, tokensUsed, latencyMs: Date.now() - t0 },
      200
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return jsonResponse({ ok: false, error: 'Jina Classifier batch timed out (30s).' }, 504);
    }
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Jina Classifier request failed.' },
      502
    );
  }
}
