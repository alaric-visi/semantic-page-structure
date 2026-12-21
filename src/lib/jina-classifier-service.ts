/**
 * Zero-shot text & intent classifier service, cosine-softmax embedding scorer,
 * SEO-tailored presets (with label descriptions), evaluation metrics and code
 * generator adapted from https://github.com/alaric-visi/jina-ai-classifier.
 */

import type { JinaApiConfig } from './api-keys';

export type ClassifierEngine = 'classify' | 'embeddings';

export type ClassifierModelId =
  | 'jina-embeddings-v3'
  | 'jina-embeddings-v4'
  | 'jina-embeddings-v5-text-small'
  | 'jina-embeddings-v5-text-nano';

export interface ClassifierModelSpec {
  id: ClassifierModelId;
  label: string;
  supportsClassify: boolean;
  supportsEmbeddings: boolean;
  taskAdapter?: string;
}

export const CLASSIFIER_MODELS: ClassifierModelSpec[] = [
  {
    id: 'jina-embeddings-v3',
    label: 'jina-embeddings-v3',
    supportsClassify: true,
    supportsEmbeddings: true,
    taskAdapter: 'classification',
  },
  {
    id: 'jina-embeddings-v4',
    label: 'jina-embeddings-v4',
    supportsClassify: true,
    supportsEmbeddings: false,
  },
  {
    id: 'jina-embeddings-v5-text-small',
    label: 'jina-embeddings-v5-text-small',
    supportsClassify: false,
    supportsEmbeddings: true,
    taskAdapter: 'classification',
  },
  {
    id: 'jina-embeddings-v5-text-nano',
    label: 'jina-embeddings-v5-text-nano',
    supportsClassify: false,
    supportsEmbeddings: true,
    taskAdapter: 'classification',
  },
];

export interface ClassifierLabelDef {
  name: string;
  description?: string;
}

export interface ClassifierItemResult {
  index: number;
  text: string;
  expected?: string;
  prediction: string;
  score: number;
  runnerUp: string;
  runnerUpScore: number;
  lead: number;
  scores: Record<string, number>;
}

export interface ClassifierRunSnapshot {
  id: string;
  createdAt: string;
  engine: ClassifierEngine;
  model: ClassifierModelId;
  labels: ClassifierLabelDef[];
  items: ClassifierItemResult[];
  tokensUsed?: number;
  latencyMs?: number;
  isDemo?: boolean;
  presetId?: string;
  citation: string;
}

export interface ClassifierPreset {
  id: string;
  label: string;
  description: string;
  labels: ClassifierLabelDef[];
  inputs: Array<{ text: string; expected?: string }>;
  demoSnapshot: ClassifierRunSnapshot;
}

export const CLASSIFIER_CITATION = 'Source: Jina AI Classifier / Embeddings API (api.jina.ai)';

/** Computes cosine similarity between two equal-length numeric vectors. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/** Numerically stable softmax with temperature scaling (T = 1 by default). */
export function softmax(values: readonly number[], temperature = 1): number[] {
  if (!values.length) return [];
  const t = temperature > 0 ? temperature : 1;
  const scaled = values.map((v) => v / t);
  const max = Math.max(...scaled);
  const exps = scaled.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/** Builds a normalized ClassifierItemResult from raw label->score map. */
export function buildItemResult(
  index: number,
  text: string,
  scoreMap: Record<string, number>,
  expected?: string
): ClassifierItemResult {
  const entries = Object.entries(scoreMap).sort((a, b) => b[1] - a[1]);
  const [prediction = '', score = 0] = entries[0] ?? ['', 0];
  const [runnerUp = '', runnerUpScore = 0] = entries[1] ?? ['', 0];
  return {
    index,
    text,
    ...(expected ? { expected } : {}),
    prediction,
    score,
    runnerUp,
    runnerUpScore,
    lead: Math.max(0, score - runnerUpScore),
    scores: scoreMap,
  };
}

/** Scores inputs against labels from embedding vectors using cosine similarity + softmax. */
export function scoreFromEmbeddings(
  inputs: ReadonlyArray<{ text: string; expected?: string }>,
  labels: ReadonlyArray<ClassifierLabelDef>,
  inputVectors: readonly number[][],
  labelVectors: readonly number[][]
): ClassifierItemResult[] {
  return inputs.map((item, idx) => {
    const iv = inputVectors[idx] || [];
    const sims = labels.map((_, lIdx) => cosineSimilarity(iv, labelVectors[lIdx] || []));
    // Scale cosine similarity (~[-1,1]) by 10 before softmax to yield crisp probabilities
    const probs = softmax(sims.map((s) => s * 10), 1);
    const map: Record<string, number> = {};
    labels.forEach((lbl, lIdx) => {
      map[lbl.name] = Number((probs[lIdx] ?? 0).toFixed(4));
    });
    return buildItemResult(idx, item.text, map, item.expected);
  });
}

/** Parses pasted text lines, CSV/TSV or JSON into classification inputs. */
export function parseClassifierInputs(raw: string, maxRows = 5000): Array<{ text: string; expected?: string }> {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Try JSON array first
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .slice(0, maxRows)
          .map((row) => {
            if (typeof row === 'string') return { text: row.trim() };
            if (row && typeof row === 'object') {
              const r = row as Record<string, unknown>;
              const text = String(r.text ?? r.input ?? r.keyword ?? r.title ?? r.query ?? '').trim();
              const expected = r.expected ?? r.label ?? r.intent;
              return { text, ...(typeof expected === 'string' && expected.trim() ? { expected: expected.trim() } : {}) };
            }
            return { text: '' };
          })
          .filter((r) => Boolean(r.text));
      }
    } catch {
      // Fall through to line/CSV parsing
    }
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];

  // Detect tab-separated or two-column CSV with optional header
  const hasTab = lines[0].includes('\t');
  const out: Array<{ text: string; expected?: string }> = [];
  for (let i = 0; i < lines.length && out.length < maxRows; i++) {
    const line = lines[i];
    if (hasTab) {
      const [t, exp] = line.split('\t').map((s) => s.trim());
      if (i === 0 && /^text|input|query|keyword|title$/i.test(t || '')) continue;
      if (t) out.push({ text: t, ...(exp ? { expected: exp } : {}) });
    } else {
      if (i === 0 && /^"?(text|input|query|keyword|title)"?(,|$)/i.test(line)) continue;
      out.push({ text: line.replace(/^"|"$/g, '') });
    }
  }
  return out;
}

/** Computes accuracy, Macro F1 and confusion matrix for items with expected labels. */
export function evaluatePredictions(
  items: ReadonlyArray<ClassifierItemResult>,
  labelNames: readonly string[]
): {
  total: number;
  correct: number;
  accuracy: number;
  macroF1: number;
  perLabel: Array<{ label: string; support: number; precision: number; recall: number; f1: number }>;
  matrix: Record<string, Record<string, number>>;
} {
  const labeled = items.filter((it) => Boolean(it.expected?.trim()));
  const matrix: Record<string, Record<string, number>> = {};
  for (const a of labelNames) {
    matrix[a] = {};
    for (const b of labelNames) matrix[a][b] = 0;
  }

  let correct = 0;
  for (const it of labeled) {
    const exp = it.expected!.trim();
    const pred = it.prediction;
    if (exp.toLowerCase() === pred.toLowerCase()) correct++;
    if (!matrix[exp]) matrix[exp] = {};
    matrix[exp][pred] = (matrix[exp][pred] || 0) + 1;
  }

  const perLabel = labelNames.map((lbl) => {
    const tp = matrix[lbl]?.[lbl] || 0;
    const fp = labelNames.reduce((s, other) => s + (other === lbl ? 0 : matrix[other]?.[lbl] || 0), 0);
    const fn = labelNames.reduce((s, other) => s + (other === lbl ? 0 : matrix[lbl]?.[other] || 0), 0);
    const support = tp + fn;
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { label: lbl, support, precision, recall, f1 };
  });

  const activeLabels = perLabel.filter((l) => l.support > 0);
  const macroF1 = activeLabels.length
    ? activeLabels.reduce((s, l) => s + l.f1, 0) / activeLabels.length
    : 0;

  return {
    total: labeled.length,
    correct,
    accuracy: labeled.length ? correct / labeled.length : 0,
    macroF1,
    perLabel,
    matrix,
  };
}

/** Generates copyable cURL, Python and JavaScript snippets for the current config. */
export function buildClassifierSnippets(params: {
  engine: ClassifierEngine;
  model: ClassifierModelId;
  inputs: readonly string[];
  labels: ReadonlyArray<ClassifierLabelDef>;
}): { curl: string; python: string; javascript: string } {
  const sampleInputs = params.inputs.slice(0, 5);
  const labelPayloads = params.labels.map((l) =>
    l.description ? `${l.name}: ${l.description}` : l.name
  );
  const endpoint =
    params.engine === 'classify'
      ? 'https://api.jina.ai/v1/classify'
      : 'https://api.jina.ai/v1/embeddings';

  const bodyObj =
    params.engine === 'classify'
      ? { model: params.model, input: sampleInputs, labels: labelPayloads }
      : {
          model: params.model,
          task: 'classification',
          input: [...sampleInputs, ...labelPayloads],
        };
  const bodyJson = JSON.stringify(bodyObj, null, 2);

  const curl = `curl -X POST "${endpoint}" \\\n  -H "Authorization: Bearer $JINA_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${bodyJson}'`;

  const python = `import os, requests\n\nres = requests.post(\n    "${endpoint}",\n    headers={"Authorization": f"Bearer {os.environ['JINA_API_KEY']}"},\n    json=${bodyJson},\n)\nprint(res.json())`;

  const javascript = `const res = await fetch("${endpoint}", {\n  method: "POST",\n  headers: {\n    "Authorization": \`Bearer \${process.env.JINA_API_KEY}\`,\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${bodyJson}),\n});\nconsole.log(await res.json());`;

  return { curl, python, javascript };
}

/** Exports classification run results to RFC 4180 CSV. */
export function classifierRunToCsv(run: ClassifierRunSnapshot): string {
  const labelCols = run.labels.map((l) => l.name);
  const escCsv = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['index', 'text', 'prediction', 'score', 'runner_up', 'lead', 'expected', ...labelCols];
  const rows = run.items.map((it) => [
    it.index + 1,
    it.text,
    it.prediction,
    it.score.toFixed(4),
    it.runnerUp,
    it.lead.toFixed(4),
    it.expected ?? '',
    ...labelCols.map((l) => (it.scores[l] ?? 0).toFixed(4)),
  ]);
  return [header, ...rows].map((r) => r.map(escCsv).join(',')).join('\n');
}

// ---------------------------------------------------------------------------
// SEO-tailored presets with offline pre-computed demo results
// ---------------------------------------------------------------------------

function makeDemoPreset(
  id: string,
  label: string,
  description: string,
  labels: ClassifierLabelDef[],
  rows: Array<{ text: string; expected: string; scores: Record<string, number> }>
): ClassifierPreset {
  const items = rows.map((r, i) => buildItemResult(i, r.text, r.scores, r.expected));
  return {
    id,
    label,
    description,
    labels,
    inputs: rows.map((r) => ({ text: r.text, expected: r.expected })),
    demoSnapshot: {
      id: `demo-${id}`,
      createdAt: '2026-12-20T00:00:00.000Z',
      engine: 'classify',
      model: 'jina-embeddings-v3',
      labels,
      items,
      tokensUsed: 412,
      latencyMs: 145,
      isDemo: true,
      presetId: id,
      citation: 'Offline Demo Fixture (pre-computed Jina Classifier scores)',
    },
  };
}

export const SEO_CLASSIFIER_PRESETS: ClassifierPreset[] = [
  makeDemoPreset(
    'search-intent',
    'Search Intent (4-way)',
    'Classify keywords, titles or meta descriptions into Informational, Commercial, Transactional or Navigational intent.',
    [
      { name: 'Informational', description: 'Learning, definitions, how-to guides and technical explanations' },
      { name: 'Commercial', description: 'Comparing tools, reviews, best-of lists and vendor evaluation' },
      { name: 'Transactional', description: 'Pricing, sign-up, buy, free trial or direct purchase action' },
      { name: 'Navigational', description: 'Finding a specific brand login, docs portal or named product page' },
    ],
    [
      {
        text: 'How to fix Interaction to Next Paint (INP) in React apps',
        expected: 'Informational',
        scores: { Informational: 0.89, Commercial: 0.06, Transactional: 0.02, Navigational: 0.03 },
      },
      {
        text: 'Best enterprise technical SEO crawlers compared (2026)',
        expected: 'Commercial',
        scores: { Informational: 0.14, Commercial: 0.78, Transactional: 0.06, Navigational: 0.02 },
      },
      {
        text: 'Start your 14-day free trial — Automated site audit pricing',
        expected: 'Transactional',
        scores: { Informational: 0.03, Commercial: 0.12, Transactional: 0.82, Navigational: 0.03 },
      },
      {
        text: 'Google Search Console login and property verification portal',
        expected: 'Navigational',
        scores: { Informational: 0.11, Commercial: 0.03, Transactional: 0.04, Navigational: 0.82 },
      },
      {
        text: 'Core Web Vitals audit checklist vs Lighthouse scoring guide',
        expected: 'Informational',
        scores: { Informational: 0.51, Commercial: 0.43, Transactional: 0.03, Navigational: 0.03 },
      },
      {
        text: 'Buy API credits for Jina Reader and zero-shot classification',
        expected: 'Transactional',
        scores: { Informational: 0.04, Commercial: 0.11, Transactional: 0.79, Navigational: 0.06 },
      },
    ]
  ),
  makeDemoPreset(
    'funnel-stage',
    'Content Funnel Stage',
    'Map page headings (H1–H3) or article titles to TOFU, MOFU, BOFU or Support / Docs.',
    [
      { name: 'TOFU (Awareness)', description: 'Problem education, industry trends and foundational concepts' },
      { name: 'MOFU (Consideration)', description: 'Methodology comparisons, architectures and solution evaluation' },
      { name: 'BOFU (Decision)', description: 'Pricing, ROI proof, case studies, migration steps and demos' },
      { name: 'Support / Docs', description: 'API reference, troubleshooting, configuration and changelog' },
    ],
    [
      {
        text: 'Why semantic heading hierarchy matters for AI search visibility',
        expected: 'TOFU (Awareness)',
        scores: { 'TOFU (Awareness)': 0.84, 'MOFU (Consideration)': 0.11, 'BOFU (Decision)': 0.02, 'Support / Docs': 0.03 },
      },
      {
        text: 'Comparing CrUX field data vs synthetic Lighthouse lab audits',
        expected: 'MOFU (Consideration)',
        scores: { 'TOFU (Awareness)': 0.21, 'MOFU (Consideration)': 0.71, 'BOFU (Decision)': 0.04, 'Support / Docs': 0.04 },
      },
      {
        text: 'Enterprise plan pricing, SLA guarantees and security compliance',
        expected: 'BOFU (Decision)',
        scores: { 'TOFU (Awareness)': 0.02, 'MOFU (Consideration)': 0.10, 'BOFU (Decision)': 0.85, 'Support / Docs': 0.03 },
      },
      {
        text: 'POST /v1/classify request headers, rate limits and error codes',
        expected: 'Support / Docs',
        scores: { 'TOFU (Awareness)': 0.02, 'MOFU (Consideration)': 0.05, 'BOFU (Decision)': 0.03, 'Support / Docs': 0.90 },
      },
    ]
  ),
  makeDemoPreset(
    'serp-type',
    'SERP / Page Type',
    'Classify competitor titles and snippets from LLM Search into Guide, Comparison, Product or Reference.',
    [
      { name: 'Guide / Tutorial', description: 'Step-by-step walkthroughs, tutorials and educational articles' },
      { name: 'Comparison / Listicle', description: 'Ranked roundups, X vs Y comparisons and benchmarks' },
      { name: 'Product / Landing', description: 'Commercial product pages, feature overviews and sign-up pages' },
      { name: 'Reference / Docs', description: 'Specifications, API docs, glossaries and official standards' },
    ],
    [
      {
        text: 'Optimize Interaction to Next Paint (INP) — web.dev',
        expected: 'Guide / Tutorial',
        scores: { 'Guide / Tutorial': 0.81, 'Comparison / Listicle': 0.05, 'Product / Landing': 0.04, 'Reference / Docs': 0.10 },
      },
      {
        text: 'Top 10 AI search visibility platforms benchmarked',
        expected: 'Comparison / Listicle',
        scores: { 'Guide / Tutorial': 0.08, 'Comparison / Listicle': 0.84, 'Product / Landing': 0.06, 'Reference / Docs': 0.02 },
      },
      {
        text: 'Model Context Protocol Specification (2025-11-25)',
        expected: 'Reference / Docs',
        scores: { 'Guide / Tutorial': 0.09, 'Comparison / Listicle': 0.02, 'Product / Landing': 0.03, 'Reference / Docs': 0.86 },
      },
      {
        text: 'Jina AI Reader — Turn any URL into LLM-friendly Markdown',
        expected: 'Product / Landing',
        scores: { 'Guide / Tutorial': 0.07, 'Comparison / Listicle': 0.04, 'Product / Landing': 0.82, 'Reference / Docs': 0.07 },
      },
    ]
  ),
];

export function getClassifierPreset(id: string): ClassifierPreset {
  return SEO_CLASSIFIER_PRESETS.find((p) => p.id === id) ?? SEO_CLASSIFIER_PRESETS[0];
}

/** Runs live classification via our stateless /api/jina-classify proxy (batches of 64). */
export async function runJinaClassifier(params: {
  config: JinaApiConfig;
  engine: ClassifierEngine;
  model: ClassifierModelId;
  inputs: ReadonlyArray<{ text: string; expected?: string }>;
  labels: ReadonlyArray<ClassifierLabelDef>;
}): Promise<ClassifierRunSnapshot> {
  const res = await fetch('/api/jina-classify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiKey: params.config.key,
      engine: params.engine,
      model: params.model,
      inputs: params.inputs,
      labels: params.labels,
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    items?: ClassifierItemResult[];
    tokensUsed?: number;
    latencyMs?: number;
  };
  if (!res.ok || !data.ok || !data.items) {
    throw new Error(data.error || `Jina Classifier returned HTTP ${res.status}.`);
  }
  return {
    id: `run-${Date.now()}`,
    createdAt: new Date().toISOString(),
    engine: params.engine,
    model: params.model,
    labels: [...params.labels],
    items: data.items,
    tokensUsed: data.tokensUsed,
    latencyMs: data.latencyMs,
    isDemo: false,
    citation: CLASSIFIER_CITATION,
  };
}
