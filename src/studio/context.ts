/**
 * Shared context for the studio views. initStudio() (main.ts) creates one
 * Studio and passes it to each createXView(studio) factory in src/studio/.
 *
 * Views call each other only through the hook methods on Studio (for example
 * studio.renderTable()). main.ts assigns each hook once the view that provides it
 * has been created, so there are no import cycles between views.
 */
import type * as d3 from 'd3';
import type {
  AnalysisResult,
  KeywordEntry,
  OnPageScrapeSource,
  SectionEntry,
} from '../lib/types';
import type { DataLayerAuditResult } from '../lib/datalayer-service';
import type { OnPageAnalysisResult } from '../lib/onpage-keyword-service';
import { getCruxConfig, getJinaConfig, getLighthouseConfig } from '../lib/api-keys';
import type { JinaExtractResult, JinaWrapperMode } from '../lib/jina-service';
import type {
  LlmPromptPreset,
  LlmSearchFormat,
  LlmSearchResult,
} from '../lib/jina-search-service';
import { escHtml } from '../lib/html';
import {
  type CruxApiResponse,
  type CruxFormFactor,
  type CruxScope,
  type CruxViewMode,
} from '../lib/crux-service';
import type {
  LighthouseReportResponse,
  LighthouseStrategy,
  LighthouseViewFilter,
} from '../lib/lighthouse-service';
import type { JsonPath, PathFormat, SearchMatch } from '../lib/json-tools';

export interface ClientKeyword extends KeywordEntry {
  _inHeadings: number[];
  _supports: number[];
}

export interface GraphNode extends d3.SimulationNodeDatum {
  id: string;
  type: 'root' | 'cluster' | 'section' | 'kw';
  other?: boolean;
  label: string;
  r: number;
  dup?: boolean;
  ref: any;
  // 3D layout (Network + Heading hierarchy only)
  z?: number;
  vz?: number;
  _px?: number;
  _py?: number;
  _pz?: number;
  _ps?: number;
}

export interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  source: string | GraphNode;
  target: string | GraphNode;
  kind: 'tree' | 'heading' | 'support' | 'cooc';
  dist: number;
  w?: number;
}

export type StudioState = {
  data: AnalysisResult | null;
  kwById: Record<string, ClientKeyword>;
  secById: Record<number, SectionEntry>;
  mode: 'clusters' | 'structure';
  layout: 'network' | 'tree';
  limit: number;
  cooc: boolean;
  allLabels: boolean;
  textFormat: 'text' | 'json' | 'jina';
  jsonViewMode: 'raw' | 'grid';
  jinaWrapper: JinaWrapperMode;
  jinaData: JinaExtractResult | null;
  jinaLoading: boolean;
  jinaError: string | null;
  jinaChunkTokens: number;
  jgPathFormat: PathFormat;
  jgSelectedPath: JsonPath | null;
  jgMatches: SearchMatch[];
  jgMatchIdx: number;
  sort: { key: string; dir: 1 | -1 };
  filter: string;
  tier: string;
  cluster: string;
  selected: string | null;
  zoom: d3.ZoomBehavior<SVGSVGElement, unknown> | null;
  _graph: {
    node?: d3.Selection<SVGGElement, GraphNode, SVGGElement, unknown>;
    link?: d3.Selection<SVGLineElement, GraphLink, SVGGElement, unknown>;
    links: GraphLink[];
    onHighlight?: () => void;
  } | null;
  cruxMode: CruxViewMode;
  cruxScope: CruxScope;
  cruxDevice: CruxFormFactor;
  cruxLoading: boolean;
  cruxData: CruxApiResponse | null;
  cruxCompare: {
    labelA: string;
    labelB: string;
    resA: CruxApiResponse;
    resB: CruxApiResponse;
  } | null;
  lighthouseStrategy: LighthouseStrategy;
  lighthouseFilter: LighthouseViewFilter;
  lighthouseStackPack: string;
  lighthouseSearch: string;
  lighthouseLoading: boolean;
  lighthouseData: LighthouseReportResponse | null;
  datalayerData: DataLayerAuditResult | null;
  onPageSource: OnPageScrapeSource | null;
  onPageResult: OnPageAnalysisResult | null;
  onPageError: string | null;
  onPageTarget: string;
  onPageSecondary: string;
  onPageGraphNodes: number;
  onPageSubTab: 'audit' | 'keywords' | 'placement' | 'source' | 'compare';
  onPageTermSet: 'frequency' | 'phrase' | 'related' | 'entities';
  onPageKwDisplay: 'table' | 'graph';
  onPageKwFilter: string;
  onPageKwSort: { key: 'rank' | 'term' | 'freq' | 'density' | 'tfidf' | 'first'; dir: 'asc' | 'desc' };
  onPageRemoveStopwords: boolean;
  onPageStemWords: boolean;
  onPageMinPhraseWords: number;
  onPageMaxKeywords: number;
  onPageShowAllRecs: boolean;
  onPageHighlightLong: boolean;
  onPageSelectedTerm: { word: string; key: string; also?: string[] } | null;
  onPageCompetitors: Array<{ source: OnPageScrapeSource; label: string }>;
  onPageCompareLoading: boolean;
  onPageCompareError: string | null;
  onPageCompareGapTerm: string | null;
  llmSearchQuery: string;
  llmSearchSites: string;
  llmSearchNoCache: boolean;
  llmSearchNoContent: boolean;
  llmSearchLoading: boolean;
  llmSearchError: string | null;
  llmSearchResult: LlmSearchResult | null;
  llmSearchTab: 'sources' | 'output';
  llmSearchFormat: LlmSearchFormat;
  llmSearchJsonViewMode: 'raw' | 'grid';
  llmSearchCleanup: boolean;
  llmSearchDemote: boolean;
  llmSearchPerSourceCap: number;
  llmSearchBudget: number;
  llmSearchPromptPreset: LlmPromptPreset;
  llmSearchFind: string;
  llmSearchExpandedId: string | null;
};

export type NavRoute =
  | 'analyze'
  | 'overview'
  | 'onpage'
  | 'graph'
  | 'data'
  | 'text'
  | 'report'
  | 'ux'
  | 'lighthouse'
  | 'datalayer'
  | 'research'
  | 'classifier'
  | 'editor'
  | 'methodology'
  | 'keys';

export const NAV_TITLES: Record<NavRoute, string> = {
  analyze: 'New Analysis',
  overview: 'Overview',
  onpage: 'On-Page Analysis',
  graph: 'Knowledge Graph',
  data: 'Keywords & Volume',
  text: 'Text Outline',
  report: 'Audit Report',
  ux: 'UX Report (CrUX)',
  lighthouse: 'Lighthouse Audit',
  datalayer: 'DataLayer',
  research: 'LLM Search',
  classifier: 'Intent Classifier',
  editor: 'Markdown Editor',
  methodology: 'Methodology',
  keys: 'Integrations',
};

/** Hooks provided by individual views; see the comment at the top of this file. */
export interface StudioHooks {
  // report-view
  renderReport(): void;
  // graph-view
  renderGraph(): void;
  // detail-view
  renderDetail(d: { type: string; ref: any } | null): void;
  tip(e: MouseEvent, n: { type: string; label: string; ref: any }): void;
  moveTip(e: MouseEvent): void;
  hideTip(): void;
  // table-view
  renderTable(): void;
  triggerFetchBingVolume(silent?: boolean): Promise<void>;
  triggerFetchSeodataVolume(silent?: boolean): Promise<void>;
  // text-view
  renderText(): void;
  fetchJinaForCurrentPage?(silent?: boolean): Promise<void>;
  // crux-view
  runCruxAnalysis(overrideScope?: CruxScope): Promise<void>;
  renderCruxReport(): void;
  applyCruxDefaults(): void;
  resetCruxForPage(url: string, testCrux: CruxApiResponse | null): void;
  // lighthouse-view
  runLighthouseAudit(): Promise<void>;
  renderLighthouseReport(): void;
  applyLighthouseDefaults(): void;
  resetLighthouseForPage(url: string, testLighthouse: LighthouseReportResponse | null): void;
  // datalayer-view
  renderDataLayer(): void;
  resetDataLayerForPage(result: AnalysisResult): void;
  // keys-view
  openApiKeysPage(): void;
  closeApiKeysPage(): void;
  syncBingFormFromStorage(): void;
  syncCruxFormFromStorage(): void;
  syncSeodataFormFromStorage(): void;
  syncLighthouseFormFromStorage(): void;
  syncJinaFormFromStorage(): void;
  // overview-view
  renderSummary(): void;
  // onpage-view
  renderOnPage(): void;
  resetOnPageForPage(result: AnalysisResult): void;
  // research-view
  renderResearch(): void;
  loadFixture(fixtureId: string): void;
  // classifier-view
  renderClassifier(): void;
  loadClassifierPreset(presetId: string): void;
  // markdown-editor-view
  renderMarkdownEditor(): void;
  // shell (main.ts)
  setActiveNav(route: NavRoute, opts?: { replace?: boolean; skipHistory?: boolean }): void;
  showErr(message: string): void;
}

/** Shared values every view gets: DOM helpers and the studio state. */
export interface StudioCore {
  rootEl: HTMLElement;
  /** querySelector scoped to the studio root. */
  $: <T extends Element = HTMLElement>(selector: string) => T | null;
  /** querySelectorAll scoped to the studio root, as an array. */
  $$: <T extends Element = HTMLElement>(selector: string) => T[];
  esc: (s: unknown) => string;
  /** Reads a CSS custom property from the studio root. */
  css: (name: string) => string;
  fmt: (n: unknown) => string;
  state: StudioState;
}

export interface Studio extends StudioCore, StudioHooks {}

export function createInitialState(): StudioState {
  return {
    data: null,
    kwById: {},
    secById: {},
    mode: 'clusters',
    layout: 'network',
    limit: 50,
    cooc: false,
    allLabels: false,
    textFormat: 'text',
    jsonViewMode: 'raw',
    jinaWrapper: 'raw',
    jinaData: null,
    jinaLoading: false,
    jinaError: null,
    jinaChunkTokens: 350,
    jgPathFormat: 'js',
    jgSelectedPath: null,
    jgMatches: [],
    jgMatchIdx: -1,
    sort: { key: 'relevance', dir: -1 },
    filter: '',
    tier: 'all',
    cluster: 'all',
    selected: null,
    zoom: null,
    _graph: null,
    cruxMode: 'single',
    cruxScope: getCruxConfig()?.defaultScope || 'url',
    cruxDevice: getCruxConfig()?.defaultDevice || '',
    cruxLoading: false,
    cruxData: null,
    cruxCompare: null,
    lighthouseStrategy: getLighthouseConfig()?.defaultStrategy || 'mobile',
    lighthouseFilter: 'overview',
    lighthouseStackPack: 'auto',
    lighthouseSearch: '',
    lighthouseLoading: false,
    lighthouseData: null,
    datalayerData: null,
    onPageSource: null,
    onPageResult: null,
    onPageError: null,
    onPageTarget: '',
    onPageSecondary: '',
    onPageGraphNodes: 30,
    onPageSubTab: 'audit',
    onPageTermSet: 'frequency',
    onPageKwDisplay: 'table',
    onPageKwFilter: '',
    onPageKwSort: { key: 'rank', dir: 'desc' },
    onPageRemoveStopwords: true,
    onPageStemWords: false,
    onPageMinPhraseWords: 1,
    onPageMaxKeywords: 40,
    onPageShowAllRecs: false,
    onPageHighlightLong: true,
    onPageSelectedTerm: null,
    onPageCompetitors: [],
    onPageCompareLoading: false,
    onPageCompareError: null,
    onPageCompareGapTerm: null,
    llmSearchQuery: '',
    llmSearchSites: '',
    llmSearchNoCache: false,
    llmSearchNoContent: false,
    llmSearchLoading: false,
    llmSearchError: null,
    llmSearchResult: null,
    llmSearchTab: 'sources',
    llmSearchFormat: 'markdown',
    llmSearchJsonViewMode: 'raw',
    llmSearchCleanup: true,
    llmSearchDemote: true,
    llmSearchPerSourceCap: 2000,
    llmSearchBudget: 32000,
    llmSearchPromptPreset: 'citations',
    llmSearchFind: '',
    llmSearchExpandedId: null,
  };
}

export function createStudio(rootEl: HTMLElement): Studio {
  const core: StudioCore = {
    rootEl,
    $: <T extends Element = HTMLElement>(selector: string) =>
      rootEl.querySelector<T>(selector),
    $$: <T extends Element = HTMLElement>(selector: string) =>
      Array.from(rootEl.querySelectorAll<T>(selector)),
    esc: escHtml,
    css: (name) => getComputedStyle(rootEl).getPropertyValue(name).trim(),
    fmt: (n) => Number(n ?? 0).toLocaleString(),
    state: createInitialState(),
  };
  // Hooks are attached by main.ts (attachHooks) as each view is created.
  return core as Studio;
}

/** Attaches the hook functions a view returns onto the shared context. */
export function attachHooks(studio: Studio, hooks: Partial<StudioHooks>): void {
  Object.assign(studio, hooks);
}
