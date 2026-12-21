import { describe, expect, it } from 'vitest';
import {
  buildClassifierSnippets,
  classifierRunToCsv,
  cosineSimilarity,
  evaluatePredictions,
  parseClassifierInputs,
  scoreFromEmbeddings,
  SEO_CLASSIFIER_PRESETS,
  softmax,
} from '../jina-classifier-service';
import { handleJinaClassifyRequest } from '../jina-classifier-handler';

describe('jina-classifier service & handler', () => {
  it('computes cosine similarity, softmax and embedding-based scores accurately', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);

    const probs = softmax([2, 1, 0]);
    expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(probs[0]).toBeGreaterThan(probs[1]);

    const scored = scoreFromEmbeddings(
      [{ text: 'Buy SEO tool now', expected: 'Transactional' }],
      [{ name: 'Informational' }, { name: 'Transactional' }],
      [[0.1, 0.99]],
      [
        [0.98, 0.05],
        [0.05, 0.99],
      ]
    );
    expect(scored[0].prediction).toBe('Transactional');
    expect(scored[0].score).toBeGreaterThan(0.9);
  });

  it('parses line-delimited, TSV (with expected labels) and JSON inputs', () => {
    const tsv = parseClassifierInputs('text\texpected\nHow to fix INP\tInformational\nPricing plans\tTransactional');
    expect(tsv).toEqual([
      { text: 'How to fix INP', expected: 'Informational' },
      { text: 'Pricing plans', expected: 'Transactional' },
    ]);

    const json = parseClassifierInputs('[{"text":"Guide to Core Web Vitals","expected":"Informational"}]');
    expect(json).toEqual([{ text: 'Guide to Core Web Vitals', expected: 'Informational' }]);
  });

  it('evaluates accuracy, Macro F1 and confusion matrix on SEO presets', () => {
    const preset = SEO_CLASSIFIER_PRESETS[0];
    const evalRes = evaluatePredictions(
      preset.demoSnapshot.items,
      preset.labels.map((l) => l.name)
    );
    expect(evalRes.total).toBe(preset.demoSnapshot.items.length);
    expect(evalRes.accuracy).toBe(1);
    expect(evalRes.macroF1).toBe(1);

    const csv = classifierRunToCsv(preset.demoSnapshot);
    expect(csv).toContain('index,text,prediction,score,runner_up,lead,expected');
    expect(csv).toContain('Informational');
  });

  it('generates cURL, Python and JavaScript snippets', () => {
    const snips = buildClassifierSnippets({
      engine: 'classify',
      model: 'jina-embeddings-v3',
      inputs: ['Best technical SEO crawler'],
      labels: [{ name: 'Commercial', description: 'Tool comparisons' }],
    });
    expect(snips.curl).toContain('https://api.jina.ai/v1/classify');
    expect(snips.python).toContain('requests.post');
    expect(snips.javascript).toContain('fetch("https://api.jina.ai/v1/classify"');
  });

  it('validates method, API key, inputs and labels on /api/jina-classify', async () => {
    const res405 = await handleJinaClassifyRequest(new Request('http://localhost/api/jina-classify', { method: 'GET' }));
    expect(res405.status).toBe(405);

    const resNoKey = await handleJinaClassifyRequest(
      new Request('http://localhost/api/jina-classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs: [{ text: 'hello' }], labels: [{ name: 'A' }, { name: 'B' }] }),
      })
    );
    expect(resNoKey.status).toBe(400);

    const resFewLabels = await handleJinaClassifyRequest(
      new Request('http://localhost/api/jina-classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: 'jina_test', inputs: [{ text: 'hello' }], labels: [{ name: 'OnlyOne' }] }),
      })
    );
    expect(resFewLabels.status).toBe(400);
  });
});
