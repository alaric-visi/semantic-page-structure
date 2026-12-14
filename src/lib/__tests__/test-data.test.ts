import { describe, it, expect } from 'vitest';
import { getTestAnalysisData, TEST_ANALYSIS_DATA } from '../test-data';

describe('Offline Test Data Fixture', () => {
  it('provides complete valid AnalysisResult structure', () => {
    const data = getTestAnalysisData();

    expect(data.url).toBe(TEST_ANALYSIS_DATA.url);
    expect(data.main_topic?.id).toBe(data.keywords[0].id);
    expect(data.keywords.length).toBeGreaterThanOrEqual(20);
    expect(data.sections.length).toBeGreaterThanOrEqual(8);
    expect(data.clusters.length).toBeGreaterThanOrEqual(4);
    expect(data.cooccurrence.length).toBeGreaterThan(0);
    expect(data.issues.length).toBeGreaterThan(0);
  });

  it('references valid keyword IDs across sections and clusters', () => {
    const data = getTestAnalysisData();
    const kwIds = new Set(data.keywords.map((k) => k.id));

    for (const cluster of data.clusters) {
      for (const kid of cluster.keywords) {
        expect(kwIds.has(kid)).toBe(true);
      }
    }

    for (const section of data.sections) {
      for (const hk of section.heading_keywords) {
        expect(kwIds.has(hk.id)).toBe(true);
      }
      for (const sk of section.supporting_keywords) {
        expect(kwIds.has(sk.id)).toBe(true);
      }
    }
  });

  it('returns an isolated clone so mutations do not affect the fixture', () => {
    const first = getTestAnalysisData();
    first.keywords[0].search_volume = 12345;

    const second = getTestAnalysisData();
    expect(second.keywords[0].search_volume).toBeUndefined();
  });
});
