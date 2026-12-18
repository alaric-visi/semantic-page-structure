/**
 * On-Page Keyword Analysis engine ported cleanly to strict TypeScript ES modules
 * from alaric-visi/on-page-keyword-analysis:
 * - Snowball Porter2 stemmer, Unicode tokeniser & sentence splitter
 * - Flesch Reading Ease, US Grade Level, MATTR lexical diversity & reading time (238 WPM)
 * - Zipf-calibrated TF-IDF against top 19,846 English words
 * - Dunning's log-likelihood (G²) co-occurrence related terms (±5-word window)
 * - Weighted 3-group scorecard (Content 40%, On-Page 35%, Target Keyword 25%)
 * - 7-zone keyword placement matrix, KWIC sentence concordance, entity extraction & competitor gaps
 */
import KeywordBackground from './wordfreq-en';
import type {
  OnPageBlock,
  OnPageExtractedPage,
  OnPageHttpTelemetry,
  OnPageLinkSummary,
  OnPageScrapeSource,
} from './types';

export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'can', 'could', 'i', 'you', 'he',
  'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his',
  'its', 'our', 'their', 'this', 'that', 'these', 'those', 'am', 'what', 'which', 'who',
  'whom', 'whose', 'where', 'when', 'why', 'how', 'all', 'any', 'both', 'each', 'few',
  'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
  'so', 'than', 'too', 'very', 's', 't', 'just', 'don', 'now', 'also', 'about', 'after',
  'before', 'between', 'into', 'through', 'during', 'above', 'below', 'from', 'up', 'down',
  'out', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'here', 'there',
  'because', 'if', 'while', 'as', 'until', 'although', 'unless', 'since', 'like', 'get',
  'got', 'use', 'used', 'using', 'make', 'made', 'take', 'took', 'see', 'saw', 'go', 'went',
  'come', 'came', 'know', 'knew', 'think', 'thought', 'say', 'said', 'tell', 'told',
  'one', 'two', 'three', 'well', 'way', 'even', 'new', 'want', 'first', 'look', 'time',
  "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "weren't", "won't", "wouldn't",
  "can't", "couldn't", "shouldn't", "hasn't", "haven't", "hadn't", "mustn't", "i'm", "i've",
  "i'd", "i'll", "you're", "you've", "you'll", "you'd", "we're", "we've", "we'll", "we'd",
  "they're", "they've", "they'll", "they'd", "he'd", "he'll", "she'd", "she'll", "it'll",
]);

export const INTENT_PATTERNS: Record<string, string[]> = {
  transactional: [
    'buy', 'purchase', 'order', 'shop', 'price', 'cheap', 'discount', 'deal', 'coupon',
    'sale', 'cost', 'pricing', 'subscription', 'checkout', 'cart', 'payment', 'shipping',
    'download', 'get', 'free', 'trial', 'demo', 'quote', 'book', 'reserve', 'hire',
  ],
  commercial: [
    'best', 'top', 'review', 'reviews', 'compare', 'comparison', 'vs', 'versus',
    'alternative', 'alternatives', 'recommended', 'rating', 'ratings', 'ranked',
    'affordable', 'premium', 'professional', 'enterprise', 'features', 'benefits',
  ],
  navigational: [
    'login', 'sign in', 'signup', 'register', 'account', 'dashboard', 'portal',
    'official', 'website', 'homepage', 'contact', 'support', 'help', 'faq',
    'about', 'location', 'address', 'phone', 'email', 'hours',
  ],
  informational: [
    'what', 'how', 'why', 'when', 'where', 'who', 'which', 'guide', 'tutorial',
    'learn', 'understand', 'explain', 'definition', 'meaning', 'example', 'examples',
    'tips', 'ideas', 'ways', 'steps', 'process', 'method', 'technique', 'strategy',
  ],
};

export const GRAPH_NODE_LIMIT = 30;
export const GRAPH_NODES = { default: 30, min: 10, max: 60 } as const;
export const MAX_SECONDARY = 4;
export const MAX_LONG_SENTENCES = 5;
export const LONG_SENTENCE_WORDS = 25;
export const READING_WPM = 238;
export const SPREAD_BINS = 40;
const LATENT_WINDOW = 5;
const CANONICAL_MIN_WORD_LENGTH = 2;

export const PLACEMENT_COLUMNS = [
  { id: 'title', label: 'Title' },
  { id: 'meta', label: 'Meta description' },
  { id: 'url', label: 'URL' },
  { id: 'h1', label: 'H1' },
  { id: 'subheadings', label: 'Subheadings' },
  { id: 'intro', label: 'First 100 words' },
  { id: 'alt', label: 'Image alt text' },
] as const;

export type PlacementColumnId = (typeof PLACEMENT_COLUMNS)[number]['id'];
export type CheckStatus = 'good' | 'warning' | 'poor' | 'info' | 'na';
export type CheckGroupName = 'content' | 'onPage' | 'target';
export type PlacementStatus = 'exact' | 'variant' | 'partial' | 'none' | 'na';

export interface OnPageCheckScale {
  value: number;
  min: number;
  max: number;
  bands: Array<[number, number, 'good' | 'warning' | 'poor']>;
  unit: string;
}

export interface OnPageCheck {
  group: CheckGroupName;
  id: string;
  label: string;
  status: CheckStatus;
  value: string;
  detail: string;
  recommendation: string | null;
  weight: number;
  scale?: OnPageCheckScale;
}

export interface OnPageScoreGroup {
  score: number | null;
  checks: OnPageCheck[];
}

export interface OnPageRecommendation {
  group: CheckGroupName;
  checkId: string;
  status: CheckStatus;
  text: string;
}

export interface OnPageScoreResult {
  overall: number;
  groups: {
    content: OnPageScoreGroup | null;
    onPage: OnPageScoreGroup | null;
    target: OnPageScoreGroup | null;
  };
  recommendations: OnPageRecommendation[];
}

export interface OnPageTermSpread {
  bins: number[];
  first: number;
  coverage: number;
}

export interface OnPageTerm {
  word: string;
  key: string;
  freq: number;
  intent: string | null;
  intentSignals?: string[];
  forms?: string[];
  density?: number;
  tfidf?: number | null;
  lift?: number;
  total?: number;
  places?: PlacementColumnId[];
  spread?: OnPageTermSpread;
}

export interface OnPageEntity {
  word: string;
  key: string;
  type: 'Acronym' | 'Place' | 'Organisation' | 'Person' | 'Name';
  freq: number;
  intent: null;
  forms?: string[];
  also?: string[];
  spread: OnPageTermSpread;
}

export interface OnPageTargetAnalysis {
  term: string;
  uses: number;
  exact: number;
  variant: number;
  variants: string[];
  density: number;
  intent: string | null;
  intentSignals: string[];
  placements: Record<PlacementColumnId, PlacementStatus>;
  checks: OnPageCheck[];
}

export type PlacementKind = 'target' | 'secondary' | 'keyword';

export interface OnPagePlacementMatrix {
  columns: ReadonlyArray<{ id: PlacementColumnId; label: string }>;
  rows: Array<{
    term: string;
    kind: PlacementKind;
    isTarget: boolean;
    cells: Record<PlacementColumnId, PlacementStatus>;
  }>;
}

export interface OnPageKeywordUse {
  term: string;
  uses: number;
  exact: number;
  variant: number;
  density: number;
  placements: Record<PlacementColumnId, PlacementStatus>;
}

export interface OnPageLongSentence {
  text: string;
  words: number;
}

export type OnPageTermSet = 'frequency' | 'phrase' | 'related' | 'entities';

export interface OnPageGraphEdge {
  a: number;
  b: number;
  shared: number;
  strength: number;
}

export interface OnPageGraphTopic {
  name: string;
  members: number[];
}

export interface OnPageTermGraph {
  nodes: number;
  edges: OnPageGraphEdge[];
  clusters: number[];
  topics: OnPageGraphTopic[];
}

export interface OnPageAnalysisOptions {
  removeStopwords?: boolean;
  stemWords?: boolean;
  maxKeywords?: number;
  minWordLength?: number;
  minPhraseWords?: number;
  graphNodes?: number;
  target?: string;
  secondary?: string | string[];
}

export interface OnPageStats {
  wordsProcessed: number;
  uniqueWords: number;
  contentWords: number;
  uniqueContentWords: number;
  repeatedPhrases: number;
  extractionTime: number;
  readingScore: number;
  readingLevel: string;
  gradeLevel: number;
  avgSentenceLength: number;
  longSentences: number;
  wordVariety: number;
  avgWordLength: number;
  sentenceCount: number;
  readingMinutes: number;
  pageWords: number | null;
}

export interface ReadingLevelResult {
  score: number;
  level: string;
  grade: number;
  sentences: number;
  avgSentenceLength: number;
  longSentences: number;
  syllablesPerWord: number;
}

export interface SearchIntentResult {
  intent: string;
  confidence: number;
  signals: string[];
}

export interface PageIntentResult {
  intent: string;
  confidence: number;
  evidence: string[];
  scores: Record<string, number>;
}

export interface OnPageSerpPreview {
  title: string;
  description: string;
  fallbackSnippet: string;
  displayUrl: string;
  headAvailable: boolean;
}

export interface NormalisedOnPageOptions {
  removeStopwords: boolean;
  stemWords: boolean;
  maxKeywords: number;
  minWordLength: number;
  minPhraseWords: number;
  graphNodes: number;
  target: string;
  secondary: string[];
}

export interface OnPageAnalysisResult {
  url: string;
  title: string;
  via: string | null;
  timestamp: string;
  options: NormalisedOnPageOptions;
  stats: OnPageStats;
  score: OnPageScoreResult;
  pageIntent: PageIntentResult;
  onPage: {
    headAvailable: boolean;
    serp: OnPageSerpPreview;
    outline: Array<{ level: number; text: string }>;
    schemaTypes: string[];
    images: { total: number; missingAlt: number };
    links: OnPageLinkSummary | null;
    pageWords: number;
  } | null;
  placement: OnPagePlacementMatrix | null;
  target: OnPageTargetAnalysis | null;
  secondary: OnPageKeywordUse[];
  longSentences: OnPageLongSentence[];
  highFrequencyKeywords: OnPageTerm[];
  keyPhrases: OnPageTerm[];
  relatedTerms: OnPageTerm[];
  entities: OnPageEntity[];
  http: OnPageHttpTelemetry | null;
  graphs: Record<OnPageTermSet, OnPageTermGraph>;
  clusters: Record<OnPageTermSet, number[]>;
}

export interface ConcordanceResult {
  total: number;
  sentences: number;
  items: Array<{ text: string; marks: Array<[number, number]> }>;
}

export interface OnPageComparisonResult {
  competitorCount: number;
  need: number;
  pages: Array<{
    label: string;
    url: string;
    title: string;
    words: number;
    score: number;
    readability: number;
    intent: string;
    entities: number;
    distinctive: string[];
  }>;
  gaps: Array<{
    term: string;
    key: string;
    competitors: number[];
    theirRate: number;
    yours: number;
    yourRate: number;
    status: 'missing' | 'underused';
  }>;
  strengths: Array<{ term: string; key: string; yours: number }>;
  entityGaps: Array<{
    name: string;
    type: string;
    competitors: number[];
    mentions: number;
  }>;
}

// ---------------------------------------------------------------------------
// Porter2 (Snowball English v3.1.1) Stemmer
// ---------------------------------------------------------------------------
const P2_VOWELS = 'aeiouy';
const isV = (c: string | undefined): boolean =>
  c !== undefined && P2_VOWELS.indexOf(c) !== -1;

const P2_EXCEPTIONS = new Map<string, string>([
  ['skis', 'ski'], ['skies', 'sky'], ['idly', 'idl'], ['gently', 'gentl'], ['ugly', 'ugli'],
  ['early', 'earli'], ['only', 'onli'], ['singly', 'singl'], ['sky', 'sky'], ['news', 'news'],
  ['howe', 'howe'], ['atlas', 'atlas'], ['cosmos', 'cosmos'], ['bias', 'bias'], ['andes', 'andes'],
]);

const P2_R1_PREFIXES = ['gener', 'commun', 'arsen', 'past', 'univers', 'later', 'emerg', 'organ', 'inter'];

const P2_STEP2: Array<[string, string]> = (
  [
    ['ization', 'ize'], ['ational', 'ate'], ['fulness', 'ful'], ['ousness', 'ous'], ['iveness', 'ive'],
    ['tional', 'tion'], ['biliti', 'ble'], ['lessli', 'less'], ['entli', 'ent'], ['ation', 'ate'],
    ['alism', 'al'], ['aliti', 'al'], ['ousli', 'ous'], ['iviti', 'ive'], ['fulli', 'ful'],
    ['enci', 'ence'], ['anci', 'ance'], ['abli', 'able'], ['izer', 'ize'], ['ator', 'ate'],
    ['alli', 'al'], ['ogist', 'og'], ['bli', 'ble'], ['ogi', 'og'], ['li', ''],
  ] as Array<[string, string]>
).sort((a, b) => b[0].length - a[0].length);

const P2_STEP3: Array<[string, string]> = (
  [
    ['ational', 'ate'], ['tional', 'tion'], ['alize', 'al'], ['icate', 'ic'], ['iciti', 'ic'],
    ['ative', ''], ['ical', 'ic'], ['ness', ''], ['ful', ''],
  ] as Array<[string, string]>
).sort((a, b) => b[0].length - a[0].length);

const P2_STEP4 = [
  'ement', 'ance', 'ence', 'able', 'ible', 'ment', 'ant', 'ent', 'ism', 'ate', 'iti', 'ous',
  'ive', 'ize', 'ion', 'al', 'er', 'ic',
].sort((a, b) => b.length - a.length);

function longestSuffix(word: string, suffixes: string[]): string | null {
  for (const s of suffixes) if (word.endsWith(s)) return s;
  return null;
}

function p2RegionStart(w: string, start: number): number {
  let i = start;
  while (i < w.length && !isV(w[i])) i++;
  while (i < w.length && isV(w[i])) i++;
  return i < w.length ? i + 1 : w.length;
}

function p2ShortV(w: string): boolean {
  const n = w.length;
  if (n >= 3 && !isV(w[n - 3]) && isV(w[n - 2]) && 'aeiouywxY'.indexOf(w[n - 1]) === -1) return true;
  if (n === 2 && isV(w[0]) && !isV(w[1])) return true;
  return w.endsWith('past');
}

export function porter2(input: string): string {
  let w = String(input).toLowerCase();
  const exc = P2_EXCEPTIONS.get(w);
  if (exc !== undefined) return exc;
  if (w.length < 3) return w;

  if (w[0] === "'") w = w.slice(1);
  const chars = w.split('');
  if (chars[0] === 'y') chars[0] = 'Y';
  for (let i = 1; i < chars.length; i++) {
    if (chars[i] === 'y' && isV(chars[i - 1])) chars[i] = 'Y';
  }
  w = chars.join('');

  const prefix = P2_R1_PREFIXES.find((p) => w.startsWith(p));
  const p1 = prefix ? prefix.length : p2RegionStart(w, 0);
  const p2 = p2RegionStart(w, p1);
  const inR1 = (suffixLen: number) => w.length - suffixLen >= p1;
  const inR2 = (suffixLen: number) => w.length - suffixLen >= p2;

  const apos = longestSuffix(w, ["'s'", "'s", "'"]);
  if (apos) w = w.slice(0, -apos.length);
  const s1a = longestSuffix(w, ['sses', 'ied', 'ies', 'us', 'ss', 's']);
  if (s1a === 'sses') {
    w = w.slice(0, -2);
  } else if (s1a === 'ied' || s1a === 'ies') {
    const pre = w.slice(0, -3);
    w = pre + (pre.length >= 2 ? 'i' : 'ie');
  } else if (s1a === 's') {
    const pre = w.slice(0, -1);
    if (pre.length >= 2 && pre.slice(0, -1).split('').some(isV)) w = pre;
  }

  const s1b = longestSuffix(w, ['eedly', 'ingly', 'edly', 'eed', 'ing', 'ed']);
  if (s1b === 'eed' || s1b === 'eedly') {
    const pre = w.slice(0, -s1b.length);
    if (pre.length >= p1 && pre !== 'proc' && pre !== 'exc' && pre !== 'succ') w = pre + 'ee';
  } else if (s1b) {
    const pre = w.slice(0, -s1b.length);
    let handled = false;
    if (s1b === 'ing') {
      if (pre.length === 2 && pre[1] === 'y' && !isV(pre[0])) {
        w = pre[0] + 'ie';
        handled = true;
      } else if (['inn', 'out', 'cann', 'herr', 'earr', 'even'].indexOf(pre) !== -1) {
        handled = true;
      }
    }
    if (!handled && pre.split('').some(isV)) {
      w = pre;
      if (/(at|bl|iz)$/.test(w)) {
        w += 'e';
      } else if (/(bb|dd|ff|gg|mm|nn|pp|rr|tt)$/.test(w)) {
        if (!(w.length === 3 && 'aeo'.indexOf(w[0]) !== -1)) w = w.slice(0, -1);
      } else if (w.length === p1 && p2ShortV(w)) {
        w += 'e';
      }
    }
  }

  {
    const n = w.length;
    if (n >= 3 && (w[n - 1] === 'y' || w[n - 1] === 'Y') && !isV(w[n - 2])) {
      w = w.slice(0, -1) + 'i';
    }
  }

  {
    const hit = P2_STEP2.find(([s]) => w.endsWith(s));
    if (hit && inR1(hit[0].length)) {
      const [suf, rep] = hit;
      const before = w[w.length - suf.length - 1];
      if (suf === 'ogi') {
        if (before === 'l') w = w.slice(0, -suf.length) + rep;
      } else if (suf === 'li') {
        if (before !== undefined && 'cdeghkmnrt'.indexOf(before) !== -1) w = w.slice(0, -2);
      } else {
        w = w.slice(0, -suf.length) + rep;
      }
    }
  }

  {
    const hit = P2_STEP3.find(([s]) => w.endsWith(s));
    if (hit && inR1(hit[0].length)) {
      const [suf, rep] = hit;
      if (suf === 'ative') {
        if (inR2(suf.length)) w = w.slice(0, -suf.length);
      } else {
        w = w.slice(0, -suf.length) + rep;
      }
    }
  }

  {
    const suf = longestSuffix(w, P2_STEP4);
    if (suf && inR2(suf.length)) {
      if (suf === 'ion') {
        const before = w[w.length - 4];
        if (before === 's' || before === 't') w = w.slice(0, -3);
      } else {
        w = w.slice(0, -suf.length);
      }
    }
  }

  if (w.endsWith('e')) {
    if (inR2(1) || (inR1(1) && !p2ShortV(w.slice(0, -1)))) w = w.slice(0, -1);
  } else if (w.endsWith('l')) {
    if (inR2(1) && w[w.length - 2] === 'l') w = w.slice(0, -1);
  }

  return w.replace(/Y/g, 'y');
}

// ---------------------------------------------------------------------------
// Tokenising & sentence splitting
// ---------------------------------------------------------------------------
const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'fig', 'figs',
  'no', 'nos', 'vol', 'vols', 'approx', 'inc', 'ltd', 'co', 'corp', 'dept', 'est', 'al', 'cf',
  'ca', 'c', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'mt', 'ft', 'gen', 'gov', 'rev', 'ed', 'eds', 'pp', 'p',
]);

const SENTENCE_END = /([.!?…]+)(["'”’)\]]*)\s+(?=["'“‘(\[]?[\p{Lu}\p{N}])/gu;
const WORD_RE = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu;
const collapse = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  SENTENCE_END.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SENTENCE_END.exec(text)) !== null) {
    if (m[1] === '.') {
      const before = text.slice(start, m.index);
      const lastWord = (before.match(/(\S+)$/) || ['', ''])[1].replace(/^["'“‘(\[]+/, '');
      const lower = lastWord.toLowerCase();
      if (
        ABBREVIATIONS.has(lower) ||
        /^\p{Lu}$/u.test(lastWord) ||
        /^(\p{L}\.)+\p{L}$/u.test(lastWord)
      ) {
        continue;
      }
    }
    const end = m.index + m[1].length + m[2].length;
    const sentence = text.slice(start, end).trim();
    if (sentence) out.push(sentence);
    start = SENTENCE_END.lastIndex;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export function wordsOf(text: string): string[] {
  const s = String(text)
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u00AD/g, '')
    .replace(/[\u2018\u2019\u02BC`\u00B4]/g, "'")
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/[\u2012-\u2015]/g, ' ');
  const out: string[] = [];
  for (const m of s.matchAll(WORD_RE)) {
    const w = m[0].replace(/'s$/, '');
    if (w) out.push(w);
  }
  return out;
}

interface Token {
  readonly w: string;
  readonly len: number;
  readonly num: boolean;
  readonly stop: boolean;
}

interface SentenceRecord {
  text: string;
  toks: Token[];
  prose: boolean;
  keys: Array<string | null>;
  content: number[];
}

const tokenCache = new Map<string, Token>();
function makeToken(w: string): Token {
  let t = tokenCache.get(w);
  if (t) return t;
  t = Object.freeze({
    w,
    len: /[\uD800-\uDFFF]/.test(w) ? Array.from(w).length : w.length,
    num: !/\p{L}/u.test(w),
    stop: STOP_WORDS.has(w),
  });
  if (tokenCache.size > 100_000) tokenCache.clear();
  tokenCache.set(w, t);
  return t;
}

const stemCache = new Map<string, string>();
function stemWord(w: string): string {
  let s = stemCache.get(w);
  if (s === undefined) {
    s = porter2(w);
    if (stemCache.size > 100_000) stemCache.clear();
    stemCache.set(w, s);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Plain text block builder (for quick in-UI text snippets)
// ---------------------------------------------------------------------------
export function blocksFromPlainText(text: string): OnPageBlock[] {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map(collapse)
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .map((line) => {
      const listMatch = line.match(/^(?:[-*•–]|\d+[.)])\s+/);
      if (listMatch) {
        return { type: 'list' as const, level: 0, text: line.slice(listMatch[0].length) };
      }
      const wordCount = line.split(' ').length;
      const isHeading = wordCount <= 10 && !/[.!?:;,"”’)]$/.test(line);
      return { type: isHeading ? ('heading' as const) : ('para' as const), level: 0, text: line };
    });
}

// ---------------------------------------------------------------------------
// Readability & Lexical Diversity
// ---------------------------------------------------------------------------
const syllableCache = new Map<string, number>();

function countSyllablesUncached(word: string): number {
  const parts = String(word).split('-');
  if (parts.length > 1) return parts.reduce((sum, p) => sum + countSyllablesUncached(p), 0);
  const w = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const clean = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = clean.match(/[aeiouy]{1,2}/g);
  return matches ? matches.length : 1;
}

export function countSyllables(word: string): number {
  let n = syllableCache.get(word);
  if (n === undefined) {
    n = countSyllablesUncached(word);
    if (syllableCache.size > 100_000) syllableCache.clear();
    syllableCache.set(word, n);
  }
  return n;
}

function readingLevelLabel(score: number): string {
  if (score >= 90) return 'Very Easy';
  if (score >= 80) return 'Easy';
  if (score >= 70) return 'Fairly Easy';
  if (score >= 60) return 'Standard';
  if (score >= 50) return 'Fairly Difficult';
  if (score >= 30) return 'Difficult';
  return 'Very Difficult';
}

export function analyzeReadingLevel(
  sentences: Array<{ toks: Token[]; prose?: boolean }>
): ReadingLevelResult {
  const prose = sentences.filter((s) => s.prose && s.toks.length);
  const set = prose.length ? prose : sentences.filter((s) => s.toks.length);
  let words = 0;
  let syllables = 0;
  let longSentences = 0;
  for (const s of set) {
    words += s.toks.length;
    if (s.toks.length > LONG_SENTENCE_WORDS) longSentences += 1;
    for (const t of s.toks) syllables += countSyllables(t.w);
  }
  if (!set.length || !words) {
    return {
      score: 0,
      level: 'N/A',
      grade: 0,
      sentences: 0,
      avgSentenceLength: 0,
      longSentences: 0,
      syllablesPerWord: 0,
    };
  }
  const wps = words / set.length;
  const spw = syllables / words;
  const score = Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * wps - 84.6 * spw)));
  const grade = Math.max(0, 0.39 * wps + 11.8 * spw - 15.59);
  return {
    score,
    level: readingLevelLabel(score),
    grade: Math.round(grade * 10) / 10,
    sentences: set.length,
    avgSentenceLength: Math.round(wps * 10) / 10,
    longSentences,
    syllablesPerWord: Math.round(spw * 100) / 100,
  };
}

export function movingTTR(tokens: string[], size = 50): number {
  if (!tokens.length) return 0;
  if (tokens.length < size) return new Set(tokens).size / tokens.length;
  const counts = new Map<string, number>();
  let unique = 0;
  let sum = 0;
  for (let i = 0; i < tokens.length; i++) {
    const c = (counts.get(tokens[i]) ?? 0) + 1;
    counts.set(tokens[i], c);
    if (c === 1) unique += 1;
    if (i >= size) {
      const old = tokens[i - size];
      const oc = (counts.get(old) ?? 1) - 1;
      counts.set(old, oc);
      if (oc === 0) unique -= 1;
    }
    if (i >= size - 1) sum += unique / size;
  }
  return sum / (tokens.length - size + 1);
}

// ---------------------------------------------------------------------------
// Search & page intent
// ---------------------------------------------------------------------------
export function classifySearchIntent(keyword: string): SearchIntentResult {
  const words = String(keyword).toLowerCase().split(/[\s-]+/).filter(Boolean);
  const padded = ` ${words.join(' ')} `;
  const scores: Record<string, { score: number; signals: string[] }> = {};
  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS)) {
    scores[intent] = { score: 0, signals: [] };
    for (const pat of patterns) {
      const hit =
        pat.indexOf(' ') !== -1 ? padded.indexOf(` ${pat} `) !== -1 : words.indexOf(pat) !== -1;
      if (hit) {
        scores[intent].score += 1;
        scores[intent].signals.push(pat);
      }
    }
  }
  let maxIntent = 'informational';
  let maxScore = 0;
  for (const [intent, data] of Object.entries(scores)) {
    if (data.score > maxScore) {
      maxScore = data.score;
      maxIntent = intent;
    }
  }
  const total = Object.values(scores).reduce((sum, d) => sum + d.score, 0);
  const confidence = total > 0 ? maxScore / total : 0.35;
  return {
    intent: maxIntent,
    confidence: Math.max(0.3, Math.min(1, confidence)),
    signals: scores[maxIntent].signals,
  };
}

const QUESTION_HEADING = /^(what|how|why|when|where|who|which|can|could|does|do|did|is|are|should|will)\b/i;
const INFO_TITLE = /\b(guide|tutorial|how to|tips|steps|explained|overview|introduction|history|definition|what is|what are|examples?)\b/i;
const COMMERCIAL_TITLE = /\b(best|top \d+|top-rated|vs\.?|versus|reviews?|compared|comparison|alternatives?|buyer'?s guide)\b/i;
const COMMERCIAL_HEADING = /\b(pros|cons|verdict|our pick|ratings?|winner|runner-up|how we tested)\b/i;
const TRANSACTIONAL_CTA = /\b(add to (cart|basket|bag)|buy now|buy it now|checkout|book now|order now|shop now|get a quote|request a quote|free trial|subscribe now|pre-?order)\b/i;
const NAV_TITLE = /\b(log ?in|sign ?in|contact us|about us|my account)\b/i;
const NAV_PATH = /\/(about|about-us|contact|contact-us|login|log-in|signin|sign-in|account|my-account|support)\/?$/i;
const PRICE_RE = /(?:[£$€¥]\s?\d[\d,]*(?:\.\d{1,2})?|\b\d[\d,]*(?:\.\d{2})?\s?(?:USD|GBP|EUR)\b)/g;

const SCHEMA_INTENT: Record<string, string[]> = {
  informational: ['Article', 'NewsArticle', 'BlogPosting', 'TechArticle', 'ScholarlyArticle', 'HowTo', 'FAQPage', 'QAPage', 'Recipe', 'Course', 'DefinedTerm'],
  commercial: ['Review', 'AggregateRating', 'ItemList'],
  transactional: ['Product', 'ProductGroup', 'Offer', 'AggregateOffer'],
  navigational: ['Organization', 'LocalBusiness', 'ContactPage', 'AboutPage', 'ProfilePage', 'WebSite'],
};
const INTENT_PREFERENCE = ['transactional', 'commercial', 'navigational', 'informational'];

const safeUrl = (href: string, base?: string): URL | null => {
  try {
    return base ? new URL(href, base) : new URL(href);
  } catch {
    return null;
  }
};
const hostKey = (host: string): string => String(host).toLowerCase().replace(/^www\./, '');

export function classifyPageIntent(ctx: {
  page: OnPageExtractedPage | null;
  blocks: OnPageBlock[];
  url: string | null;
  title: string;
  contentWords: number;
  text: string;
}): PageIntentResult {
  const score: Record<string, number> = {
    informational: 0,
    commercial: 0,
    transactional: 0,
    navigational: 0,
  };
  const evidence: Record<string, string[]> = {
    informational: [],
    commercial: [],
    transactional: [],
    navigational: [],
  };
  const add = (intent: string, points: number, why: string) => {
    score[intent] += points;
    evidence[intent].push(why);
  };
  const page = ctx.page;
  const headings = ctx.blocks.filter((b) => b.type === 'heading');
  const h1s = page ? page.h1 : headings.filter((h) => h.level === 1).map((h) => h.text);
  const main = [ctx.title || ''].concat(h1s).filter(Boolean).join(' | ');
  const sub = headings.filter((h) => h.level !== 1).map((h) => h.text);

  if (page) {
    let specificSchema = false;
    for (const intent of ['informational', 'commercial', 'transactional']) {
      const hit = page.schema.types.filter((t) => SCHEMA_INTENT[intent].includes(t));
      if (hit.length) {
        add(intent, intent === 'transactional' ? 3 : 2, `${hit.join(', ')} schema`);
        specificSchema = true;
      }
    }
    const nav = page.schema.types.filter((t) => SCHEMA_INTENT.navigational.includes(t));
    if (nav.length && !specificSchema) add('navigational', 1, `${nav.join(', ')} schema`);
    if (page.hasPasswordField) add('navigational', 3, 'a password field');
    const cta = page.ctaTexts.find((t) => TRANSACTIONAL_CTA.test(t));
    if (cta) add('transactional', 2, `a “${cta.slice(0, 30)}” button`);
  }
  if (ctx.url) {
    const u = safeUrl(ctx.url);
    if (u && (u.pathname === '/' || u.pathname === '')) add('navigational', 2, 'homepage URL');
    else if (u && NAV_PATH.test(u.pathname)) add('navigational', 2, `${u.pathname} URL`);
  }
  const commercialTitle = main.match(COMMERCIAL_TITLE);
  if (commercialTitle) add('commercial', 3, `title or H1 contains “${commercialTitle[0]}”`);
  const infoTitle = main.match(INFO_TITLE);
  if (infoTitle) add('informational', 2, `title or H1 contains “${infoTitle[0]}”`);
  const navTitle = main.match(NAV_TITLE);
  if (navTitle) add('navigational', 1, `title or H1 contains “${navTitle[0]}”`);

  const questions = sub.filter((h) => QUESTION_HEADING.test(h) || /\?$/.test(h)).length;
  if (questions) add('informational', Math.min(3, questions), `${questions} question-style heading${questions === 1 ? '' : 's'}`);
  const reviewHeads = sub.filter((h) => COMMERCIAL_HEADING.test(h)).length;
  if (reviewHeads) add('commercial', Math.min(2, reviewHeads), `${reviewHeads} review-style heading${reviewHeads === 1 ? '' : 's'}`);
  const prices = (String(ctx.text || '').match(PRICE_RE) || []).length;
  if (prices >= 3) add('transactional', 2, `${prices} prices mentioned`);
  if (ctx.contentWords > 800) add('informational', 1, 'long-form content');

  let best = 'informational';
  let bestScore = 0;
  for (const intent of INTENT_PREFERENCE) {
    if (score[intent] > bestScore) {
      best = intent;
      bestScore = score[intent];
    }
  }
  const total = Object.values(score).reduce((a, b) => a + b, 0);
  if (!bestScore) {
    return ctx.contentWords >= 300
      ? { intent: 'informational', confidence: 0.4, evidence: ['text with no commercial, transactional or navigational signals'], scores: score }
      : { intent: 'unclear', confidence: 0, evidence: [], scores: score };
  }
  return {
    intent: best,
    confidence: Math.round((bestScore / total) * 100) / 100,
    evidence: evidence[best].slice(0, 4),
    scores: score,
  };
}

// ---------------------------------------------------------------------------
// Zipf Background Frequencies & IDF
// ---------------------------------------------------------------------------
function zipfOf(word: string): number {
  const z = KeywordBackground.zipf(word);
  if (z !== undefined) return z;
  if (word.indexOf('-') !== -1) {
    const vals = word
      .split('-')
      .filter(Boolean)
      .map((p) => KeywordBackground.zipf(p) ?? KeywordBackground.floor);
    if (vals.length) return Math.min(...vals);
  }
  return KeywordBackground.floor;
}

export function idfOf(surface: string): number | null {
  const all = String(surface).split(' ').filter(Boolean);
  const parts = all.filter((p) => !STOP_WORDS.has(p));
  const use = parts.length ? parts : all;
  if (!use.length) return null;
  return use.reduce((sum, p) => sum + (9 - zipfOf(p)), 0) / use.length;
}

// ---------------------------------------------------------------------------
// Checks & Scoring
// ---------------------------------------------------------------------------
export const THRESHOLDS = {
  readability: { good: 50, warning: 30 },
  depth: { good: 600, warning: 300 },
  repetition: { good: 0.78, warning: 0.68 },
  stuffing: { warning: 4, poor: 6 },
  title: { min: 30, max: 60 },
  description: { min: 70, max: 160 },
  altMissing: 0.2,
};
const STATUS_POINTS: Record<string, number | undefined> = { good: 100, warning: 60, poor: 20 };
const STATUS_ORDER: Record<CheckStatus, number> = { poor: 0, warning: 1, good: 2, info: 3, na: 4 };
const GROUP_WEIGHTS: Record<CheckGroupName, number> = { content: 0.4, onPage: 0.35, target: 0.25 };
const HTTP_THRESHOLDS = { ttfbGood: 600, ttfbWarning: 1500, uncompressedBytes: 20_000 };

function makeCheck(
  group: CheckGroupName,
  id: string,
  label: string,
  status: CheckStatus,
  value: string,
  detail: string,
  recommendation: string | null,
  weight: number
): OnPageCheck {
  const scored = STATUS_POINTS[status] !== undefined;
  return {
    group,
    id,
    label,
    status,
    value,
    detail,
    recommendation: (status === 'warning' || status === 'poor') && recommendation ? recommendation : null,
    weight: scored ? weight : 0,
  };
}

const fmt = (n: number) => Number(n).toLocaleString('en-GB');
const pct1 = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;
const plural = (n: number, word: string, many?: string) => `${fmt(n)} ${n === 1 ? word : many || `${word}s`}`;
const quote = (s: unknown, max = 70) => {
  const t = collapse(s);
  return `“${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}”`;
};
const stuffingStatus = (d: number): 'poor' | 'warning' | 'good' =>
  d > THRESHOLDS.stuffing.poor ? 'poor' : d >= THRESHOLDS.stuffing.warning ? 'warning' : 'good';

function contentChecks(m: {
  reading: ReadingLevelResult;
  words: number;
  mattr: number;
  topWord: string;
  topDensity: number;
  topWords: string[];
}): OnPageCheck[] {
  const G: CheckGroupName = 'content';
  const T = THRESHOLDS;
  const r = m.reading;
  const out: OnPageCheck[] = [];

  const readStatus: CheckStatus =
    r.score >= T.readability.good ? 'good' : r.score >= T.readability.warning ? 'warning' : 'poor';
  out.push(
    makeCheck(
      G,
      'readability',
      'Readability',
      readStatus,
      `${r.score} (${r.level})`,
      `Flesch Reading Ease on paragraph text (headings and tables excluded), based on sentence length and syllables per word. Higher is easier; 50+ suits a general web audience. US grade level ${r.grade}.`,
      r.longSentences > 0
        ? `${plural(r.longSentences, 'sentence')} run${r.longSentences === 1 ? 's' : ''} over ${LONG_SENTENCE_WORDS} words, and the average is ${r.avgSentenceLength} words. Splitting the longest sentences is the quickest way to make the text easier to read.`
        : `Words average ${r.syllablesPerWord} syllables. Plainer alternatives to long words would make the text easier to read.`,
      3
    )
  );

  const depthStatus: CheckStatus =
    m.words >= T.depth.good ? 'good' : m.words >= T.depth.warning ? 'warning' : 'poor';
  out.push(
    makeCheck(
      G,
      'depth',
      'Depth',
      depthStatus,
      plural(m.words, 'word'),
      'Words in the main content. There’s no ideal length, but very short pages can struggle to cover a topic fully.',
      `The main content is ${plural(m.words, 'word')}. If searchers need more detail on this topic, consider expanding it; if the page already answers the question, it can stay short.`,
      2
    )
  );

  const variety = Math.round(m.mattr * 100);
  const repStatus: CheckStatus =
    m.mattr >= T.repetition.good ? 'good' : m.mattr >= T.repetition.warning ? 'warning' : 'poor';
  out.push(
    makeCheck(
      G,
      'repetition',
      'Word variety',
      repStatus,
      `${variety}%`,
      'Share of distinct words in each 50-word stretch of content words, averaged (a moving-average type–token ratio). Unlike a simple unique-words ratio, it doesn’t fall as text gets longer.',
      `Wording is repetitive: ${variety}% distinct words per 50-word stretch, where most published prose scores 80% or more. The most repeated words are ${m.topWords.slice(0, 3).map((w) => `“${w}”`).join(', ')}; vary them where it reads naturally.`,
      2
    )
  );

  out.push(
    makeCheck(
      G,
      'stuffing',
      'Keyword repetition',
      m.topWord ? stuffingStatus(m.topDensity) : 'na',
      m.topWord ? `“${m.topWord}” ${pct1(m.topDensity)}` : '—',
      'Share of all words taken by the most frequent content word. Keyword density isn’t a ranking factor; this only flags unusually heavy repetition.',
      `“${m.topWord}” makes up ${pct1(m.topDensity)} of all words, which is unusually high and can read as keyword stuffing. Replace some uses with synonyms or pronouns where it reads naturally.`,
      2
    )
  );

  const scales: Record<string, OnPageCheckScale> = {
    readability: {
      value: r.score,
      min: 0,
      max: 100,
      bands: [[0, T.readability.warning, 'poor'], [T.readability.warning, T.readability.good, 'warning'], [T.readability.good, 100, 'good']],
      unit: '',
    },
    depth: {
      value: m.words,
      min: 0,
      max: 1500,
      bands: [[0, T.depth.warning, 'poor'], [T.depth.warning, T.depth.good, 'warning'], [T.depth.good, 1500, 'good']],
      unit: ' words',
    },
    repetition: {
      value: variety,
      min: 50,
      max: 100,
      bands: [[50, T.repetition.warning * 100, 'poor'], [T.repetition.warning * 100, T.repetition.good * 100, 'warning'], [T.repetition.good * 100, 100, 'good']],
      unit: '%',
    },
    stuffing: {
      value: Math.round(m.topDensity * 10) / 10,
      min: 0,
      max: 10,
      bands: [[0, T.stuffing.warning, 'good'], [T.stuffing.warning, T.stuffing.poor, 'warning'], [T.stuffing.poor, 10, 'poor']],
      unit: '%',
    },
  };
  for (const c of out) {
    if (scales[c.id] && c.status !== 'na') c.scale = scales[c.id];
  }
  return out;
}

const sameUrl = (a: string, b: string): boolean => {
  const norm = (x: string) => {
    const u = safeUrl(x);
    if (!u) return String(x);
    const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname;
    return `${hostKey(u.hostname)}${path}${u.search}`;
  };
  return norm(a) === norm(b);
};

function canonicalFromLinkHeader(link: string, base: string | null): string {
  const m = String(link || '').match(/<([^>]+)>\s*;[^,]*rel="?canonical"?/i);
  if (!m) return '';
  const u = safeUrl(m[1], base || undefined);
  return u ? u.href : m[1];
}

function httpChecks(h: OnPageHttpTelemetry): OnPageCheck[] {
  const G: CheckGroupName = 'onPage';
  const out: OnPageCheck[] = [];
  const statusText = `${h.status}${h.statusText ? ` ${h.statusText}` : ''}`;
  out.push(
    h.status >= 200 && h.status < 300 && h.status !== 204
      ? makeCheck(G, 'status', 'HTTP status', h.status === 200 ? 'good' : 'warning', statusText, 'The status code the server returned for the final URL.', `The page returned ${statusText} rather than 200 OK. Check that this is intended.`, 3)
      : makeCheck(G, 'status', 'HTTP status', 'poor', statusText, 'The status code the server returned for the final URL.', `The page returned ${statusText}. Search engines won’t index a page that doesn’t return 200 OK.`, 5)
  );

  const hops = h.redirects || [];
  const redirDetail = 'Redirects between the URL you entered and the page that was analysed. Each hop adds delay; temporary redirects (302, 307) don’t tell search engines the move is permanent.';
  if (!hops.length) {
    out.push(makeCheck(G, 'redirects', 'Redirects', 'good', 'None', redirDetail, null, 2));
  } else {
    const chain = hops.map((r) => r.status).join(' → ');
    const temporary = hops.find((r) => r.status === 302 || r.status === 307);
    if (hops.length >= 2) {
      out.push(makeCheck(G, 'redirects', 'Redirects', 'warning', `${hops.length} hops (${chain})`, redirDetail, `The URL goes through ${hops.length} redirects (${chain}) before reaching ${h.finalUrl}. Link to the final URL directly.`, 2));
    } else if (temporary) {
      out.push(makeCheck(G, 'redirects', 'Redirects', 'warning', `1 temporary (${temporary.status})`, redirDetail, `The URL uses a temporary ${temporary.status} redirect to ${h.finalUrl}. If the move is permanent, use 301 or 308.`, 2));
    } else {
      out.push(makeCheck(G, 'redirects', 'Redirects', 'info', `1 permanent (${hops[0].status})`, `${redirDetail} One permanent redirect is fine, but internal links should point at ${h.finalUrl} directly.`, null, 0));
    }
  }

  const finalUrl = safeUrl(h.finalUrl);
  out.push(
    finalUrl && finalUrl.protocol === 'https:'
      ? makeCheck(G, 'https', 'HTTPS', 'good', 'Yes', 'Whether the final page is served over a secure connection.', null, 2)
      : makeCheck(G, 'https', 'HTTPS', 'poor', 'No', 'Whether the final page is served over a secure connection.', 'The page is served over plain HTTP. Serve it over HTTPS and redirect HTTP to HTTPS.', 3)
  );

  const ms = h.timing && typeof h.timing.ttfbMs === 'number' ? h.timing.ttfbMs : null;
  if (ms !== null) {
    const st: CheckStatus = ms < HTTP_THRESHOLDS.ttfbGood ? 'good' : ms < HTTP_THRESHOLDS.ttfbWarning ? 'warning' : 'poor';
    out.push(makeCheck(G, 'ttfb', 'Server response time', st, `${fmt(ms)} ms`, 'Time to first byte measured during initial page fetch. Under 600 ms is good.', `The server took ${fmt(ms)} ms to start responding. Page caching, a CDN or faster hosting would help visitors and crawlers.`, 1));
  }

  const enc = (h.headers && h.headers['content-encoding']) || '';
  const kb = Math.round((h.bytes || 0) / 1024);
  if (enc) {
    out.push(makeCheck(G, 'compression', 'Compression', 'good', enc, 'Whether the HTML is compressed in transit (gzip, Brotli or zstd).', null, 1));
  } else if ((h.bytes || 0) > HTTP_THRESHOLDS.uncompressedBytes) {
    out.push(makeCheck(G, 'compression', 'Compression', 'warning', 'None', 'Whether the HTML is compressed in transit (gzip, Brotli or zstd).', `The ${fmt(kb)} KB of HTML is sent uncompressed. Turning on gzip or Brotli compression would make it download several times faster.`, 1));
  }
  return out;
}

function onPageChecks(
  page: OnPageExtractedPage,
  ctx: {
    blocks: OnPageBlock[];
    contentWords: number;
    url: string | null;
    target: string;
    http: OnPageHttpTelemetry | null;
  }
): OnPageCheck[] {
  const G: CheckGroupName = 'onPage';
  const T = THRESHOLDS;
  const out: OnPageCheck[] = ctx.http ? httpChecks(ctx.http) : [];
  const head = page.headAvailable;
  const naHead = (id: string, label: string) =>
    makeCheck(G, id, label, 'na', 'Not available', 'This source didn’t include the page’s <head>, so this can’t be checked.', null, 0);

  if (!head) {
    out.push(naHead('title', 'Title tag'));
  } else {
    const t = page.title.text;
    const len = Array.from(t).length;
    const detail = `Shown as the clickable headline in search results, which display roughly the first ${T.title.max} characters.`;
    if (!t) {
      out.push(makeCheck(G, 'title', 'Title tag', 'poor', 'Missing', detail, `Add a <title> tag that describes the page in about ${T.title.min}–${T.title.max} characters${ctx.target ? ` and includes “${ctx.target}”` : ''}.`, 3));
    } else if (page.title.count > 1) {
      out.push(makeCheck(G, 'title', 'Title tag', 'warning', `${page.title.count} title tags`, detail, `The page has ${page.title.count} <title> tags. Keep one; only one is used.`, 3));
    } else if (len > T.title.max) {
      out.push(makeCheck(G, 'title', 'Title tag', 'warning', `${len} characters`, detail, `The title is ${len} characters, so ${quote(t, 90)} may be cut off in results. Put the most important words first or shorten it.`, 3));
    } else if (len < T.title.min) {
      out.push(makeCheck(G, 'title', 'Title tag', 'warning', `${len} characters`, detail, `The title ${quote(t)} is only ${len} characters. A more descriptive title of ${T.title.min}–${T.title.max} characters gives searchers more reason to click.`, 3));
    } else {
      out.push(makeCheck(G, 'title', 'Title tag', 'good', `${len} characters`, detail, null, 3));
    }
  }

  if (!head) {
    out.push(naHead('description', 'Meta description'));
  } else {
    const d = page.metaDescription.text;
    const len = Array.from(d).length;
    const detail = `Often used as the snippet under the headline in results. About ${T.description.min}–${T.description.max} characters fits.`;
    if (!d) {
      out.push(makeCheck(G, 'description', 'Meta description', 'warning', 'Missing', detail, `Add a meta description of roughly ${T.description.min}–${T.description.max} characters that summarises the page${ctx.target ? ` and includes “${ctx.target}”` : ''}.`, 2));
    } else if (page.metaDescription.count > 1) {
      out.push(makeCheck(G, 'description', 'Meta description', 'warning', `${page.metaDescription.count} tags`, detail, `The page has ${page.metaDescription.count} meta descriptions. Keep one.`, 2));
    } else if (len > T.description.max) {
      out.push(makeCheck(G, 'description', 'Meta description', 'warning', `${len} characters`, detail, `The meta description is ${len} characters and will likely be cut off around ${T.description.max}. Front-load the key message.`, 2));
    } else if (len < T.description.min) {
      out.push(makeCheck(G, 'description', 'Meta description', 'warning', `${len} characters`, detail, `The meta description is only ${len} characters. A fuller summary (${T.description.min}–${T.description.max} characters) gives searchers more reason to click.`, 2));
    } else {
      out.push(makeCheck(G, 'description', 'Meta description', 'good', `${len} characters`, detail, null, 2));
    }
  }

  {
    const n = page.h1.length;
    const detail = 'The main heading on the page. One clear H1 helps readers, assistive technology and search engines identify the topic.';
    if (n === 0) {
      out.push(makeCheck(G, 'h1', 'H1 heading', 'poor', 'Missing', detail, `Add one H1 heading that states what the page is about${ctx.target ? `, ideally including “${ctx.target}”` : ''}.`, 3));
    } else if (n > 1) {
      out.push(makeCheck(G, 'h1', 'H1 heading', 'warning', `${n} H1s`, detail, `The page has ${n} H1 headings (${page.h1.slice(0, 2).map((h) => quote(h, 40)).join(', ')}${n > 2 ? ', …' : ''}). Use a single clear H1.`, 2));
    } else {
      out.push(makeCheck(G, 'h1', 'H1 heading', 'good', quote(page.h1[0], 50), detail, null, 3));
    }
  }

  {
    const hs = ctx.blocks.filter((b) => b.type === 'heading' && b.level > 0);
    const subCount = hs.filter((h) => h.level >= 2).length;
    let skip: [OnPageBlock, OnPageBlock] | null = null;
    for (let i = 1; i < hs.length; i++) {
      if (hs[i].level > hs[i - 1].level + 1) {
        skip = [hs[i - 1], hs[i]];
        break;
      }
    }
    const detail = 'Subheadings in the main content and whether their levels nest without gaps (H2, then H3, and so on).';
    if (ctx.contentWords > 600 && subCount === 0) {
      out.push(makeCheck(G, 'headings', 'Heading structure', 'warning', 'No subheadings', detail, `The content runs to ${plural(ctx.contentWords, 'word')} with no subheadings. Break it up with H2/H3 headings.`, 2));
    } else if (skip) {
      out.push(makeCheck(G, 'headings', 'Heading structure', 'warning', `H${skip[0].level} → H${skip[1].level}`, detail, `Heading levels skip from H${skip[0].level} ${quote(skip[0].text, 40)} to H${skip[1].level} ${quote(skip[1].text, 40)}.`, 2));
    } else {
      out.push(makeCheck(G, 'headings', 'Heading structure', 'good', plural(subCount, 'subheading'), detail, null, 2));
    }
  }

  const headerRobots = ctx.http?.headers ? String(ctx.http.headers['x-robots-tag'] || '').toLowerCase() : '';
  const headerNoindex = /\b(noindex|none)\b/.test(headerRobots);
  const headerNofollow = /\b(nofollow|none)\b/.test(headerRobots);
  if (!head && !ctx.http) {
    out.push(naHead('indexable', 'Indexable'));
  } else {
    const detail = ctx.http
      ? 'Checks the robots meta tag and the X-Robots-Tag HTTP header.'
      : 'Checks the robots meta tag.';
    const metaNoindex = head && page.robots.noindex;
    const metaNofollow = head && page.robots.nofollow;
    if (metaNoindex || headerNoindex) {
      const where = metaNoindex && headerNoindex
        ? 'Both the robots meta tag and the X-Robots-Tag header'
        : metaNoindex ? `The robots meta tag (“${page.robots.content}”)` : `The X-Robots-Tag header (“${headerRobots}”)`;
      out.push(makeCheck(G, 'indexable', 'Indexable', 'poor', 'noindex', detail, `${where} asks search engines not to index this page.`, 5));
    } else if (metaNofollow || headerNofollow) {
      out.push(makeCheck(G, 'indexable', 'Indexable', 'warning', 'nofollow', detail, `${metaNofollow ? 'The robots meta tag' : 'The X-Robots-Tag header'} says “nofollow”, so search engines won’t follow links.`, 3));
    } else {
      out.push(makeCheck(G, 'indexable', 'Indexable', 'good', 'Yes', detail, null, 5));
    }
  }

  const headerCanonical = ctx.http?.headers ? canonicalFromLinkHeader(ctx.http.headers.link || '', ctx.url) : '';
  if (!head && !headerCanonical) {
    out.push(naHead('canonical', 'Canonical URL'));
  } else if (!page.canonical.count && headerCanonical) {
    const detail = 'Tells search engines which URL is the preferred version of this page. Set here by an HTTP Link header.';
    out.push(
      ctx.url && !sameUrl(headerCanonical, ctx.url)
        ? makeCheck(G, 'canonical', 'Canonical URL', 'warning', 'Header points elsewhere', detail, `The Link header’s canonical points to ${headerCanonical}, so search engines will probably index that URL instead.`, 2)
        : makeCheck(G, 'canonical', 'Canonical URL', 'good', 'Set by HTTP header', detail, null, 2)
    );
  } else {
    const detail = 'Tells search engines which URL is the preferred version of this page, so duplicates consolidate.';
    if (!page.canonical.count) {
      out.push(makeCheck(G, 'canonical', 'Canonical URL', 'warning', 'Missing', detail, 'Add a canonical link (<link rel="canonical" href="…">) pointing to the preferred URL of this page.', 2));
    } else if (page.canonical.count > 1) {
      out.push(makeCheck(G, 'canonical', 'Canonical URL', 'warning', `${page.canonical.count} tags`, detail, `The page has ${page.canonical.count} canonical links. Keep one.`, 2));
    } else if (ctx.url && !sameUrl(page.canonical.href, ctx.url)) {
      out.push(makeCheck(G, 'canonical', 'Canonical URL', 'warning', 'Points elsewhere', detail, `The canonical link points to ${page.canonical.href}, so search engines will probably index that URL instead.`, 2));
    } else {
      out.push(makeCheck(G, 'canonical', 'Canonical URL', 'good', ctx.url ? 'Points to this page' : 'Present', detail, null, 2));
    }
  }

  if (!head) {
    out.push(naHead('lang', 'Language'));
    out.push(naHead('viewport', 'Mobile viewport'));
  } else {
    out.push(
      page.lang
        ? makeCheck(G, 'lang', 'Language', 'good', page.lang, 'The lang attribute on <html> tells browsers, screen readers and search engines the page’s language.', null, 1)
        : makeCheck(G, 'lang', 'Language', 'warning', 'Missing', 'The lang attribute on <html> tells browsers, screen readers and search engines the page’s language.', 'Add a lang attribute to the <html> tag, e.g. <html lang="en">.', 1)
    );
    out.push(
      page.viewport
        ? makeCheck(G, 'viewport', 'Mobile viewport', 'good', 'Present', 'A viewport meta tag lets the page scale properly on phones.', null, 2)
        : makeCheck(G, 'viewport', 'Mobile viewport', 'warning', 'Missing', 'A viewport meta tag lets the page scale properly on phones.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> so the page displays properly on mobile.', 2)
    );
  }

  {
    const im = page.images;
    const detail = 'Images without an alt attribute. Informative images need descriptive alt text; decorative ones should use alt="".';
    if (!im.total) {
      out.push(makeCheck(G, 'alt', 'Image alt text', 'info', 'No images', detail, null, 0));
    } else if (!im.missingAlt) {
      out.push(makeCheck(G, 'alt', 'Image alt text', 'good', `All ${plural(im.total, 'image')} have alt`, detail, null, 2));
    } else {
      const share = im.missingAlt / im.total;
      out.push(
        makeCheck(
          G,
          'alt',
          'Image alt text',
          share > THRESHOLDS.altMissing ? 'poor' : 'warning',
          `${im.missingAlt} of ${im.total} missing`,
          detail,
          `${im.missingAlt} of ${plural(im.total, 'image')} have no alt attribute${im.missingExamples.length ? ` (e.g. ${im.missingExamples.join(', ')})` : ''}.`,
          2
        )
      );
    }
  }

  {
    const l = page.links || { total: 0, internal: 0, external: 0, nofollow: 0, empty: 0, generic: [] };
    const detail = 'Links in the main content: vague link text (“click here”), empty links and internal linking.';
    const value = `${l.internal} internal, ${l.external} external`;
    if (l.generic.length) {
      const examples = Array.from(new Set(l.generic.map((g) => g.toLowerCase()))).slice(0, 3).map((g) => `“${g}”`).join(', ');
      out.push(makeCheck(G, 'links', 'Links', 'warning', value, detail, `${plural(l.generic.length, 'link')} ${l.generic.length === 1 ? 'uses' : 'use'} vague anchor text such as ${examples}.`, 1));
    } else if (l.empty) {
      out.push(makeCheck(G, 'links', 'Links', 'warning', value, detail, `${plural(l.empty, 'link')} in the content have no text or aria-label.`, 1));
    } else if (!l.internal && ctx.contentWords > 300) {
      out.push(makeCheck(G, 'links', 'Links', 'warning', value, detail, 'The main content doesn’t link to any other page on the same site.', 1));
    } else {
      out.push(makeCheck(G, 'links', 'Links', 'good', value, detail, null, 1));
    }
  }

  {
    const sc = page.schema;
    const detail = 'Schema.org markup (JSON-LD or microdata) enables rich results eligibility.';
    if (sc.invalid) {
      out.push(makeCheck(G, 'schema', 'Structured data', 'warning', `${sc.invalid} invalid block${sc.invalid === 1 ? '' : 's'}`, detail, `${plural(sc.invalid, 'JSON-LD block')} contain invalid JSON.`, 1));
    } else if (sc.types.length) {
      out.push(makeCheck(G, 'schema', 'Structured data', 'good', sc.types.slice(0, 4).join(', '), detail, null, 1));
    } else {
      out.push(makeCheck(G, 'schema', 'Structured data', 'info', 'None found', detail, null, 0));
    }
  }

  if (!head) {
    out.push(naHead('social', 'Social previews'));
  } else {
    const ogRecord = page.og as Record<string, string>;
    const missing = ['title', 'description', 'image'].filter((k) => !ogRecord[k]).map((k) => `og:${k}`);
    const detail = 'Open Graph tags control preview cards when shared on social media.';
    out.push(
      missing.length
        ? makeCheck(G, 'social', 'Social previews', 'warning', missing.length === 3 ? 'No Open Graph tags' : `Missing ${missing.join(', ')}`, detail, `Add ${missing.join(', ')} for rich link previews.`, 1)
        : makeCheck(G, 'social', 'Social previews', 'good', 'Open Graph complete', detail, null, 1)
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Term matching & 7-Zone Placement
// ---------------------------------------------------------------------------
const MATCH_RANK: Record<PlacementStatus, number> = { exact: 3, variant: 2, partial: 1, none: 0, na: -1 };

interface TermMatcher {
  exact: string[];
  stems: string[];
  content: string[];
}

function termMatcher(term: string): TermMatcher | null {
  const toks = wordsOf(term).map(makeToken);
  if (!toks.length) return null;
  const exact = toks.map((t) => t.w);
  return {
    exact,
    stems: exact.map(stemWord),
    content: toks.filter((t) => !t.stop && !t.num).map((t) => stemWord(t.w)),
  };
}

const seqAt = (arr: readonly string[], i: number, seq: readonly string[]): boolean => {
  for (let k = 0; k < seq.length; k++) if (arr[i + k] !== seq[k]) return false;
  return true;
};
const seqIn = (arr: readonly string[], seq: readonly string[]): boolean => {
  for (let i = 0; i + seq.length <= arr.length; i++) if (seqAt(arr, i, seq)) return true;
  return false;
};

function matchText(m: TermMatcher, text: string): PlacementStatus {
  const words = wordsOf(text);
  if (!words.length) return 'none';
  if (seqIn(words, m.exact)) return 'exact';
  const stems = words.map(stemWord);
  if (seqIn(stems, m.stems)) return 'variant';
  if (m.content.length > 1) {
    const set = new Set(stems);
    if (m.content.every((s) => set.has(s))) return 'partial';
  }
  return 'none';
}

function matchField(m: TermMatcher, field: string | string[] | null | undefined): PlacementStatus {
  if (field === null || field === undefined) return 'na';
  if (Array.isArray(field)) {
    if (!field.length) return 'na';
    let best: PlacementStatus = 'none';
    for (const f of field) {
      const r = matchText(m, f);
      if (MATCH_RANK[r] > MATCH_RANK[best]) best = r;
      if (best === 'exact') break;
    }
    return best;
  }
  return matchText(m, field);
}

type PlacementFieldsMap = Record<PlacementColumnId, string | string[] | null>;

function placementFields(source: OnPageScrapeSource, blocks: OnPageBlock[]): PlacementFieldsMap {
  const page = source.page;
  const head = Boolean(page && page.headAvailable);
  const headings = blocks.filter((b) => b.type === 'heading');
  const intro: string[] = [];
  for (const b of blocks) {
    if (b.type !== 'para' && b.type !== 'list') continue;
    for (const w of wordsOf(b.text)) {
      intro.push(w);
      if (intro.length >= 100) break;
    }
    if (intro.length >= 100) break;
  }
  let urlText: string | null = null;
  const u = source.url ? safeUrl(source.url) : null;
  if (u) {
    let path = u.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // keep raw path
    }
    urlText = path.replace(/[/_\-.+~]+/g, ' ').trim();
  }
  const h1Blocks = headings.filter((h) => h.level === 1).map((h) => h.text);
  let h1: string | string[] | null = null;
  if (page) h1 = page.h1.length ? page.h1 : '';
  else if (h1Blocks.length) h1 = h1Blocks;

  let alt: string | string[] | null = null;
  if (page && page.images.total) alt = page.images.alts.length ? page.images.alts : '';

  return {
    title: head && page ? page.title.text : source.title || null,
    meta: head && page ? page.metaDescription.text : null,
    url: urlText,
    h1,
    subheadings: headings.filter((h) => h.level !== 1).map((h) => h.text),
    intro: intro.length ? intro.join(' ') : null,
    alt,
  };
}

type PreparedFields = Record<PlacementColumnId, Array<{ words: string[]; stems: string[] }> | null>;

function prepareFields(fields: PlacementFieldsMap): PreparedFields {
  const prep = {} as PreparedFields;
  for (const c of PLACEMENT_COLUMNS) {
    const f = fields[c.id];
    if (f === null || f === undefined) {
      prep[c.id] = null;
      continue;
    }
    const items = Array.isArray(f) ? f : [f];
    prep[c.id] = items.map((text) => {
      const words = wordsOf(text);
      return { words, stems: words.map(stemWord) };
    });
  }
  return prep;
}

function placesFor(term: string, prepared: PreparedFields): PlacementColumnId[] {
  const m = termMatcher(term);
  if (!m) return [];
  const out: PlacementColumnId[] = [];
  for (const c of PLACEMENT_COLUMNS) {
    const items = prepared[c.id];
    if (items && items.some((it) => seqIn(it.words, m.exact) || seqIn(it.stems, m.stems))) {
      out.push(c.id);
    }
  }
  return out;
}

function buildPlacement(
  fields: PlacementFieldsMap,
  terms: OnPageTerm[],
  target: string,
  secondary: readonly string[] = []
): OnPagePlacementMatrix {
  const rows: OnPagePlacementMatrix['rows'] = [];
  const seen = new Set<string>();
  const addRow = (term: string, kind: PlacementKind): boolean => {
    const m = termMatcher(term);
    if (!m || seen.has(m.exact.join(' '))) return false;
    seen.add(m.exact.join(' '));
    const cells = {} as Record<PlacementColumnId, PlacementStatus>;
    for (const c of PLACEMENT_COLUMNS) cells[c.id] = matchField(m, fields[c.id]);
    rows.push({ term, kind, isTarget: kind === 'target', cells });
    return true;
  };
  if (target) addRow(target, 'target');
  for (const sec of secondary) addRow(sec, 'secondary');
  let kwCount = 0;
  for (const t of terms) {
    if (kwCount >= 5) break;
    if (addRow(t.word, 'keyword')) kwCount += 1;
  }
  return { columns: PLACEMENT_COLUMNS, rows };
}

function countTermUses(
  m: TermMatcher,
  sentences: readonly SentenceRecord[]
): { exact: number; variant: number; forms: Map<string, number> } {
  const n = m.exact.length;
  let exact = 0;
  let variant = 0;
  const forms = new Map<string, number>();

  for (const s of sentences) {
    if (s.toks.length < n) continue;
    const ws = s.toks.map((t) => t.w);
    const ss = ws.map(stemWord);
    for (let i = 0; i + n <= ws.length; i++) {
      if (!seqAt(ss, i, m.stems)) continue;
      if (seqAt(ws, i, m.exact)) {
        exact += 1;
      } else {
        variant += 1;
        const f = ws.slice(i, i + n).join(' ');
        forms.set(f, (forms.get(f) ?? 0) + 1);
      }
    }
  }
  return { exact, variant, forms };
}

function keywordUse(
  term: string,
  sentences: readonly SentenceRecord[],
  totalWords: number,
  fields: PlacementFieldsMap
): OnPageKeywordUse | null {
  const m = termMatcher(term);
  if (!m) return null;
  const { exact, variant } = countTermUses(m, sentences);
  const uses = exact + variant;
  const placements = {} as Record<PlacementColumnId, PlacementStatus>;
  for (const c of PLACEMENT_COLUMNS) placements[c.id] = matchField(m, fields[c.id]);
  return {
    term,
    uses,
    exact,
    variant,
    density: (uses / totalWords) * 100,
    placements,
  };
}

const INTENT_EXPECTATION: Record<string, string> = {
  transactional: 'to be able to buy, book or sign up',
  commercial: 'comparisons, reviews or recommendations',
  navigational: 'a specific site or page',
  informational: 'an explanation or guide',
};

function analyseTarget(
  target: string,
  ctx: {
    sentences: SentenceRecord[];
    totalWords: number;
    fields: PlacementFieldsMap;
    pageIntent: PageIntentResult;
    topWord: string;
  }
): OnPageTargetAnalysis | null {
  const m = termMatcher(target);
  if (!m) return null;
  const n = m.exact.length;
  let exact = 0;
  let variant = 0;
  const forms = new Map<string, number>();

  for (const s of ctx.sentences) {
    if (s.toks.length < n) continue;
    const ws = s.toks.map((t) => t.w);
    const ss = ws.map(stemWord);
    for (let i = 0; i + n <= ws.length; i++) {
      if (!seqAt(ss, i, m.stems)) continue;
      if (seqAt(ws, i, m.exact)) {
        exact += 1;
      } else {
        variant += 1;
        const f = ws.slice(i, i + n).join(' ');
        forms.set(f, (forms.get(f) ?? 0) + 1);
      }
    }
  }

  const uses = exact + variant;
  const density = (uses / ctx.totalWords) * 100;
  const placements = {} as Record<PlacementColumnId, PlacementStatus>;
  for (const c of PLACEMENT_COLUMNS) placements[c.id] = matchField(m, ctx.fields[c.id]);
  const intentInfo = classifySearchIntent(target);

  const G: CheckGroupName = 'target';
  const q = quote(target, 50);
  const f = ctx.fields;
  const checks: OnPageCheck[] = [];
  const pageElementMissing: Partial<Record<PlacementColumnId, boolean>> = {
    title: f.title === '',
    meta: f.meta === '',
    h1: f.h1 === '',
  };

  const place = (
    id: PlacementColumnId,
    label: string,
    weight: number,
    o: { detail: string; na: string; noneStatus?: 'poor' | 'warning'; noneRec: string }
  ) => {
    const r = placements[id];
    if (r === 'na') return makeCheck(G, id, label, 'na', 'Not available', o.na, null, 0);
    if (pageElementMissing[id]) {
      return makeCheck(G, id, label, 'info', 'Page has none', `${o.detail} The page doesn’t have one yet.`, null, 0);
    }
    if (r === 'exact' || r === 'variant') {
      return makeCheck(G, id, label, 'good', r === 'exact' ? 'Exact match' : 'Variant', o.detail, null, weight);
    }
    if (r === 'partial') {
      return makeCheck(G, id, label, 'warning', 'Words present, not as a phrase', o.detail, `The ${label.toLowerCase()} contains the words of ${q} but not as a contiguous phrase.`, weight);
    }
    return makeCheck(G, id, label, o.noneStatus ?? 'poor', 'Missing', o.detail, o.noneRec, weight);
  };

  checks.push(
    place('title', 'Title', 4, {
      detail: 'The title tag is the strongest on-page signal of what a page is about.',
      na: 'No title is available for this source.',
      noneRec: `Add ${q} to the title tag${f.title ? ` (currently ${quote(f.title, 60)})` : ''}, ideally near the start.`,
    })
  );
  checks.push(
    place('h1', 'H1', 3, {
      detail: 'The main heading readers see first.',
      na: 'No H1 is available for this source.',
      noneRec: `Use ${q} in the H1${Array.isArray(f.h1) && f.h1.length ? ` (currently ${quote(f.h1[0], 60)})` : ''}.`,
    })
  );
  checks.push(
    place('intro', 'First 100 words', 2, {
      detail: 'Mentioning the topic early confirms to readers that they’re in the right place.',
      na: 'No paragraph text found.',
      noneStatus: 'warning',
      noneRec: `${q} doesn’t appear in the first 100 words.`,
    })
  );
  checks.push(
    place('meta', 'Meta description', 2, {
      detail: 'Search engines bold matching query terms in the snippet.',
      na: 'The meta description isn’t available for this source.',
      noneStatus: 'warning',
      noneRec: `Include ${q} in the meta description.`,
    })
  );
  checks.push(
    place('url', 'URL', 1, {
      detail: 'Descriptive URLs help clarity and click-through.',
      na: 'No URL for pasted content.',
      noneStatus: 'warning',
      noneRec: `${q} isn’t in the URL slug.`,
    })
  );
  checks.push(
    place('subheadings', 'Subheadings', 1, {
      detail: 'Using the keyword or a close variant in a subheading reinforces page structure.',
      na: 'The content has no subheadings.',
      noneStatus: 'warning',
      noneRec: `None of the ${plural((Array.isArray(f.subheadings) ? f.subheadings : []).length, 'subheading')} mention ${q}.`,
    })
  );
  checks.push(
    place('alt', 'Image alt text', 1, {
      detail: 'Alt text describes images; include the keyword where an image depicts it.',
      na: 'No images on the page.',
      noneStatus: 'warning',
      noneRec: `No image alt text mentions ${q}.`,
    })
  );

  const variantList = Array.from(forms.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([form]) => form);
  const usesDetail = 'Exact and variant uses in the main content.';
  if (uses >= 2) {
    checks.push(makeCheck(G, 'body', 'Use in content', 'good', plural(uses, 'use'), usesDetail, null, 3));
  } else if (uses === 1) {
    checks.push(makeCheck(G, 'body', 'Use in content', 'warning', '1 use', usesDetail, `${q} appears only once in the content.`, 3));
  } else {
    checks.push(makeCheck(G, 'body', 'Use in content', 'poor', 'Not used', usesDetail, `${q} doesn’t appear in the main content.`, 3));
  }

  const sameAsTopWord = m.exact.length === 1 && m.exact[0] === ctx.topWord;
  checks.push(
    uses && !sameAsTopWord
      ? makeCheck(G, 'density', 'Keyword repetition', stuffingStatus(density), pct1(density), 'Share of all words taken by the keyword.', `${q} makes up ${pct1(density)} of all words, which may read as stuffing.`, 2)
      : makeCheck(G, 'density', 'Keyword repetition', sameAsTopWord ? 'info' : 'na', sameAsTopWord ? pct1(density) : '—', 'Share of all words taken by the keyword.', null, 0)
  );

  const pageIntent = ctx.pageIntent;
  const intentDetail = 'Compares search intent of the keyword with what the page offers.';
  if (!intentInfo.signals.length || pageIntent.intent === 'unclear') {
    checks.push(makeCheck(G, 'intent', 'Search intent match', 'info', 'No clear signal in the keyword', intentDetail, null, 0));
  } else if (intentInfo.intent === pageIntent.intent) {
    checks.push(makeCheck(G, 'intent', 'Search intent match', 'good', `Both ${intentInfo.intent}`, intentDetail, null, 1));
  } else {
    checks.push(
      makeCheck(
        G,
        'intent',
        'Search intent match',
        'warning',
        `${intentInfo.intent} keyword, ${pageIntent.intent} page`,
        intentDetail,
        `${q} suggests ${intentInfo.intent} intent, while the page reads as ${pageIntent.intent} (searchers likely expect ${INTENT_EXPECTATION[intentInfo.intent]}).`,
        1
      )
    );
  }

  return {
    term: target,
    uses,
    exact,
    variant,
    variants: variantList,
    density,
    intent: intentInfo.signals.length ? intentInfo.intent : null,
    intentSignals: intentInfo.signals,
    placements,
    checks,
  };
}

function groupScore(checks: OnPageCheck[]): number | null {
  let weight = 0;
  let total = 0;
  for (const c of checks) {
    const pts = STATUS_POINTS[c.status];
    if (pts === undefined || !c.weight) continue;
    weight += c.weight;
    total += c.weight * pts;
  }
  return weight ? Math.round(total / weight) : null;
}

function buildScore(groups: {
  content: OnPageCheck[];
  onPage: OnPageCheck[] | null;
  target: OnPageCheck[] | null;
}): OnPageScoreResult {
  const out: OnPageScoreResult = {
    overall: 0,
    groups: { content: null, onPage: null, target: null },
    recommendations: [],
  };
  let weightSum = 0;
  let scoreSum = 0;
  (Object.keys(GROUP_WEIGHTS) as CheckGroupName[]).forEach((name) => {
    const checks = groups[name];
    if (!checks) {
      out.groups[name] = null;
      return;
    }
    const score = groupScore(checks);
    out.groups[name] = { score, checks };
    if (score !== null) {
      weightSum += GROUP_WEIGHTS[name];
      scoreSum += GROUP_WEIGHTS[name] * score;
    }
  });
  out.overall = weightSum ? Math.round(scoreSum / weightSum) : 0;

  const actionable: OnPageCheck[] = [];
  for (const g of Object.values(out.groups)) {
    if (g) g.checks.forEach((c) => c.recommendation && actionable.push(c));
  }
  actionable.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.weight - a.weight);
  out.recommendations = actionable.slice(0, 8).map((c) => ({
    group: c.group,
    checkId: c.id,
    status: c.status,
    text: c.recommendation ?? '',
  }));
  return out;
}

function serpPreview(source: OnPageScrapeSource, blocks: OnPageBlock[]): OnPageSerpPreview {
  const page = source.page;
  const head = Boolean(page && page.headAvailable);
  const firstPara = blocks.find((b) => b.type === 'para' && b.text.length > 40);
  let displayUrl = '';
  const u = source.url ? safeUrl(source.url) : null;
  if (u) {
    const parts = u.pathname
      .split('/')
      .filter(Boolean)
      .map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return p;
        }
      });
    displayUrl = [u.hostname].concat(parts).join(' › ');
  }
  return {
    title: head && page ? page.title.text : source.title || '',
    description: head && page ? page.metaDescription.text : '',
    fallbackSnippet: firstPara ? firstPara.text.slice(0, 200) : '',
    displayUrl,
    headAvailable: head,
  };
}

// ---------------------------------------------------------------------------
// Term Counting, Log-Likelihood, Spread & Clustering
// ---------------------------------------------------------------------------
function secondaryKeywordsList(input: unknown, target: string): string[] {
  const items = Array.isArray(input) ? input : String(input ?? '').split(/[,;\n]+/);
  const seen = new Set([target.toLowerCase()]);
  const out: string[] = [];
  for (const item of items) {
    const term = collapse(item).slice(0, 100);
    if (!term || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    out.push(term);
    if (out.length === MAX_SECONDARY) break;
  }
  return out;
}

export function normaliseOnPageOptions(opts: OnPageAnalysisOptions = {}): NormalisedOnPageOptions {
  const clampInt = (v: unknown, lo: number, hi: number, dflt: number) => {
    const n = Number.parseInt(String(v ?? ''), 10);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
  };
  const target = collapse(opts.target || '').slice(0, 100);
  return {
    removeStopwords: opts.removeStopwords !== false,
    stemWords: Boolean(opts.stemWords),
    maxKeywords: clampInt(opts.maxKeywords, 5, 100, 20),
    minWordLength: clampInt(opts.minWordLength, 1, 10, 2),
    minPhraseWords: clampInt(opts.minPhraseWords, 1, 3, 1),
    graphNodes: clampInt(opts.graphNodes, GRAPH_NODES.min, GRAPH_NODES.max, GRAPH_NODES.default),
    target,
    secondary: secondaryKeywordsList(opts.secondary, target),
  };
}

class TermCounter {
  public counts = new Map<string, number>();
  private firstSurface = new Map<string, string>();
  private surfaces = new Map<string, Map<string, number>>();

  add(key: string, surface: string): void {
    const c = this.counts.get(key);
    if (c === undefined) {
      this.counts.set(key, 1);
      if (surface !== key) this.firstSurface.set(key, surface);
      return;
    }
    this.counts.set(key, c + 1);
    const m = this.surfaces.get(key);
    if (m) {
      m.set(surface, (m.get(surface) ?? 0) + 1);
      return;
    }
    const known = this.firstSurface.get(key) ?? key;
    if (surface !== known) this.surfaces.set(key, new Map([[known, c], [surface, 1]]));
  }

  count(key: string): number {
    return this.counts.get(key) ?? 0;
  }

  forms(key: string): string[] {
    const m = this.surfaces.get(key);
    if (!m) return [this.firstSurface.get(key) ?? key];
    return Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([form]) => form);
  }

  ranked(minCount = 1): Array<[string, number]> {
    const out: Array<[string, number]> = [];
    this.counts.forEach((n, key) => {
      if (n >= minCount) out.push([key, n]);
    });
    return out.sort((a, b) => b[1] - a[1]);
  }
}

const countInto = <K>(map: Map<K, number>, key: K): void => {
  map.set(key, (map.get(key) ?? 0) + 1);
};

function logLikelihood(a: number, b: number, c: number, d: number): number {
  const n = a + b + c + d;
  const term = (o: number, e: number) => (o > 0 && e > 0 ? o * Math.log(o / e) : 0);
  return (
    2 *
    (term(a, ((a + b) * (a + c)) / n) +
      term(b, ((a + b) * (b + d)) / n) +
      term(c, ((c + d) * (a + c)) / n) +
      term(d, ((c + d) * (b + d)) / n))
  );
}

function withoutSubsumed<T extends { key: string; count: number; n: number }>(
  cands: T[],
  trigramCounts: TermCounter
): T[] {
  const containing = new Map<string, number>();
  trigramCounts.counts.forEach((count, key) => {
    if (count < 2) return;
    const parts = key.split(' ');
    for (const sub of [`${parts[0]} ${parts[1]}`, `${parts[1]} ${parts[2]}`]) {
      if ((containing.get(sub) ?? 0) < count) containing.set(sub, count);
    }
  });
  return cands.filter((c) => c.n !== 2 || (containing.get(c.key) ?? 0) < 0.8 * c.count);
}

function attachSpread(
  lists: OnPageTerm[][],
  sentences: SentenceRecord[],
  totalWords: number
): void {
  const lookup = new Map<string, { bins: number[]; first: number; deciles: Set<number> }>();
  const lengths = new Set<number>();
  const phraseStarts = new Set<string>();

  for (const list of lists) {
    for (const term of list) {
      if (!lookup.has(term.key)) {
        lookup.set(term.key, { bins: new Array(SPREAD_BINS).fill(0), first: -1, deciles: new Set() });
      }
      const parts = term.key.split(' ');
      lengths.add(parts.length);
      if (parts.length > 1) phraseStarts.add(parts[0]);
    }
  }

  let pos = 0;
  for (const s of sentences) {
    const keys = s.keys;
    for (const n of lengths) {
      for (let i = 0; i + n <= keys.length; i++) {
        let key = keys[i];
        if (key === null) continue;
        if (n > 1) {
          if (!phraseStarts.has(key) || keys[i + 1] === null || (n === 3 && keys[i + 2] === null)) continue;
          key = n === 2 ? `${key} ${keys[i + 1]}` : `${key} ${keys[i + 1]} ${keys[i + 2]}`;
        }
        const acc = lookup.get(key);
        if (!acc) continue;
        const at = (pos + i) / totalWords;
        acc.bins[Math.min(SPREAD_BINS - 1, Math.floor(at * SPREAD_BINS))] += 1;
        acc.deciles.add(Math.min(9, Math.floor(at * 10)));
        if (acc.first < 0) acc.first = at;
      }
    }
    pos += keys.length;
  }

  for (const list of lists) {
    for (const term of list) {
      const acc = lookup.get(term.key)!;
      term.spread = {
        bins: acc.bins,
        first: Math.round(Math.max(0, acc.first) * 100),
        coverage: acc.deciles.size,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Ochiai Association & Deterministic Louvain Topic Clustering
// ---------------------------------------------------------------------------
const GRAPH_PAIR_BASE = 1000;
const GRAPH_MIN_SHARED = 2;
const GRAPH_LINKS_PER_TERM = 3;
const GRAPH_RESOLUTION = 1;
const GRAPH_MAX_NAME_LEN = 36;

interface PairCounts {
  sentences: number[];
  shared: Map<number, number>;
}

function countPairNodes(counts: Map<number, number>, nodes: Iterable<number>): void {
  const ids = Array.from(nodes).sort((a, b) => a - b);
  for (let a = 0; a < ids.length; a++) {
    for (let b = a + 1; b < ids.length; b++) countInto(counts, ids[a] * GRAPH_PAIR_BASE + ids[b]);
  }
}

function termPairs(
  lists: OnPageTerm[][],
  sentences: readonly SentenceRecord[],
  limit: number
): PairCounts[] {
  const lookup = new Map<string, Array<[number, number]>>();
  const lengths = new Set<number>();
  const phraseStarts = new Set<string>();

  lists.forEach((list, li) => {
    list.slice(0, limit).forEach((term, ni) => {
      if (!lookup.has(term.key)) lookup.set(term.key, []);
      lookup.get(term.key)!.push([li, ni]);
      const parts = term.key.split(' ');
      lengths.add(parts.length);
      if (parts.length > 1) phraseStarts.add(parts[0]);
    });
  });

  const out: PairCounts[] = lists.map((list) => ({
    sentences: new Array(Math.min(limit, list.length)).fill(0),
    shared: new Map<number, number>(),
  }));

  for (const s of sentences) {
    const present = lists.map(() => new Set<number>());
    const keys = s.keys;
    for (const n of lengths) {
      for (let i = 0; i + n <= keys.length; i++) {
        let key = keys[i];
        if (key === null) continue;
        if (n > 1) {
          if (!phraseStarts.has(key) || keys[i + 1] === null || (n === 3 && keys[i + 2] === null)) continue;
          key = n === 2 ? `${key} ${keys[i + 1]}` : `${key} ${keys[i + 1]} ${keys[i + 2]}`;
        }
        const hits = lookup.get(key);
        if (hits) for (const [li, ni] of hits) present[li].add(ni);
      }
    }
    present.forEach((set, li) => {
      for (const ni of set) out[li].sentences[ni] += 1;
      if (set.size >= 2) countPairNodes(out[li].shared, set);
    });
  }
  return out;
}

function entityPairs(entities: InternalEntity[], limit: number): PairCounts {
  const sets = entities.slice(0, limit).map((e) => new Set(e.sentences));
  const shared = new Map<number, number>();
  for (let a = 0; a < sets.length; a++) {
    for (let b = a + 1; b < sets.length; b++) {
      let n = 0;
      for (const si of sets[b]) if (sets[a].has(si)) n += 1;
      if (n) shared.set(a * GRAPH_PAIR_BASE + b, n);
    }
  }
  return { sentences: sets.map((s) => s.size), shared };
}

function associations({ sentences, shared }: PairCounts): OnPageGraphEdge[] {
  let repeated = 0;
  for (const n of shared.values()) if (n >= GRAPH_MIN_SHARED) repeated += 1;
  const minShared = repeated >= sentences.length ? GRAPH_MIN_SHARED : 1;
  const edges: OnPageGraphEdge[] = [];
  for (const [code, n] of shared) {
    if (n < minShared) continue;
    const a = Math.floor(code / GRAPH_PAIR_BASE);
    const b = code % GRAPH_PAIR_BASE;
    const denom = Math.sqrt(sentences[a] * sentences[b]);
    const strength = denom ? Math.round((n / denom) * 1000) / 1000 : 0;
    edges.push({ a, b, shared: n, strength });
  }
  return edges.sort((x, y) => y.strength - x.strength || y.shared - x.shared || x.a - y.a || x.b - y.b);
}

function strongestLinks(edges: readonly OnPageGraphEdge[], size: number): OnPageGraphEdge[] {
  const kept = new Array<number>(size).fill(0);
  const keep = new Set<OnPageGraphEdge>();
  for (const e of edges) {
    if (kept[e.a] < GRAPH_LINKS_PER_TERM || kept[e.b] < GRAPH_LINKS_PER_TERM) {
      keep.add(e);
      kept[e.a] += 1;
      kept[e.b] += 1;
    }
  }
  return edges.filter((e) => keep.has(e));
}

export function louvainClusters(
  size: number,
  edges: readonly OnPageGraphEdge[],
  resolution = GRAPH_RESOLUTION
): number[] {
  let membership = Array.from({ length: size }, (_, i) => i);
  let adj: Array<Map<number, number>> = Array.from({ length: size }, () => new Map());
  let inner: number[] = new Array(size).fill(0);
  for (const { a, b, strength: w } of edges) {
    adj[a].set(b, (adj[a].get(b) || 0) + w);
    adj[b].set(a, (adj[b].get(a) || 0) + w);
  }
  const total = edges.reduce((sum, e) => sum + e.strength, 0) * 2;
  if (!total) return membership;

  for (let level = 0; level < 20; level++) {
    const n = adj.length;
    const degree = adj.map((m, i) => 2 * inner[i] + Array.from(m.values()).reduce((s, w) => s + w, 0));
    const community = Array.from({ length: n }, (_, i) => i);
    const tot = degree.slice();
    let movedAtAll = false;
    for (let pass = 0; pass < 50; pass++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        const own = community[i];
        tot[own] -= degree[i];
        const links = new Map<number, number>();
        for (const [j, w] of adj[i]) links.set(community[j], (links.get(community[j]) || 0) + w);
        const gain = (c: number) => (links.get(c) || 0) - (resolution * tot[c] * degree[i]) / total;
        let best = own;
        let bestGain = gain(own);
        for (const c of [...links.keys()].sort((x, y) => x - y)) {
          const g = gain(c);
          if (g > bestGain + 1e-12) {
            best = c;
            bestGain = g;
          }
        }
        tot[best] += degree[i];
        if (best !== own) {
          community[i] = best;
          moved = true;
          movedAtAll = true;
        }
      }
      if (!moved) break;
    }
    if (!movedAtAll) break;

    const renumber = new Map<number, number>();
    for (const c of community) if (!renumber.has(c)) renumber.set(c, renumber.size);
    const next: Array<Map<number, number>> = Array.from({ length: renumber.size }, () => new Map());
    const nextInner: number[] = new Array(renumber.size).fill(0);
    for (let i = 0; i < n; i++) {
      const ci = renumber.get(community[i])!;
      nextInner[ci] += inner[i];
      for (const [j, w] of adj[i]) {
        const cj = renumber.get(community[j])!;
        if (ci === cj) nextInner[ci] += w / 2;
        else next[ci].set(cj, (next[ci].get(cj) || 0) + w);
      }
    }
    membership = membership.map((m) => renumber.get(community[m])!);
    adj = next;
    inner = nextInner;
  }
  return membership;
}

const graphTermOverlaps = (x: string, y: string) => ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);

function topicName(words: readonly string[], ranked: number[]): string {
  const chosen: string[] = [];
  for (const i of ranked) {
    if (chosen.some((w) => graphTermOverlaps(w, words[i]))) continue;
    if (chosen.length === 2 && (ranked.length <= 3 || [...chosen, words[i]].join(' · ').length > GRAPH_MAX_NAME_LEN)) break;
    chosen.push(words[i]);
    if (chosen.length === 3) break;
  }
  return chosen.join(' · ');
}

function buildTopics(
  words: readonly string[],
  sentences: readonly number[],
  edges: readonly OnPageGraphEdge[],
  membership: number[]
): { clusters: number[]; topics: OnPageGraphTopic[] } {
  const centrality = new Array<number>(words.length).fill(0);
  for (const e of edges) {
    if (membership[e.a] !== membership[e.b]) continue;
    centrality[e.a] += e.strength;
    centrality[e.b] += e.strength;
  }
  const weight = centrality.map((c, i) => c * Math.sqrt(sentences[i] || 0));
  const groups = new Map<number, number[]>();
  membership.forEach((c, i) => {
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c)!.push(i);
  });
  const ordered = Array.from(groups.values())
    .filter((m) => m.length > 1)
    .sort((x, y) => y.length - x.length || x[0] - y[0]);
  const clusters = new Array<number>(words.length).fill(-1);
  const out = ordered.map((members, ci) => {
    for (const i of members) clusters[i] = ci;
    const ranked = members.slice().sort((x, y) => weight[y] - weight[x] || x - y);
    return { name: topicName(words, ranked), members: ranked };
  });
  return { clusters, topics: out };
}

function buildTermGraph(terms: ReadonlyArray<{ word: string }>, pairs: PairCounts): OnPageTermGraph {
  const size = pairs.sentences.length;
  const words = terms.slice(0, size).map((t) => t.word);
  const all = associations(pairs);
  const { clusters, topics } = buildTopics(words, pairs.sentences, all, louvainClusters(size, all));
  return { nodes: size, edges: strongestLinks(all, size), clusters, topics };
}

// ---------------------------------------------------------------------------
// Heuristic Named Entities
// ---------------------------------------------------------------------------
const ENTITY_CONNECTORS = new Set(['of', 'the', 'de', 'da', 'du', 'van', 'von', 'der', 'del', 'la', 'le', 'di']);
const HONORIFICS = new Set([
  'mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'professor', 'sir', 'dame', 'lord', 'lady', 'president', 'king',
  'queen', 'prince', 'princess', 'pope', 'rev', 'reverend', 'senator', 'governor', 'mayor', 'chancellor',
  'minister', 'judge', 'captain', 'general', 'saint',
]);
const ORG_SUFFIXES = new Set([
  'inc', 'ltd', 'llc', 'plc', 'corp', 'corporation', 'company', 'co', 'group', 'university', 'college', 'school',
  'institute', 'institution', 'association', 'foundation', 'society', 'council', 'agency', 'ministry',
  'department', 'committee', 'commission', 'bank', 'museum', 'hospital', 'trust', 'labs', 'laboratory',
  'laboratories', 'press', 'network', 'federation', 'union', 'party', 'club', 'fc', 'gmbh', 'ag', 'academy',
  'authority', 'board', 'office', 'service', 'services', 'systems', 'technologies', 'partners', 'consortium',
  'organisation', 'organization', 'times', 'post', 'journal', 'review', 'magazine', 'news',
]);
const PLACE_SUFFIXES = new Set([
  'city', 'county', 'river', 'mountain', 'mountains', 'street', 'road', 'avenue', 'lake', 'island', 'islands',
  'kingdom', 'republic', 'valley', 'bay', 'sea', 'ocean', 'province', 'state', 'states', 'region', 'park',
  'square', 'bridge', 'district', 'borough', 'village', 'town', 'coast', 'desert', 'forest', 'peninsula', 'gulf',
  'strait', 'canal', 'airport', 'station', 'hills', 'falls', 'heights', 'shire',
]);
const LOCATIVES = new Set(['in', 'at', 'from', 'near', 'across', 'throughout', 'around', 'into', 'within', 'outside', 'towards']);
const SPEECH_VERBS = new Set([
  'said', 'says', 'told', 'wrote', 'writes', 'argued', 'argues', 'founded', 'proposed', 'invented', 'described',
  'noted', 'explained', 'believed', 'claimed', 'suggested', 'developed', 'published', 'introduced', 'coined',
  'predicted', 'designed', 'discovered',
]);
const NOT_ENTITIES = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november',
  'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'i', 'ok', 'yes',
  'however', 'although', 'therefore', 'meanwhile', 'today', 'yesterday', 'tomorrow',
]);
const PLACE_NAMES = new Set(
  (
    'afghanistan albania algeria andorra angola argentina armenia australia austria azerbaijan ' +
    'bahamas bahrain bangladesh barbados belarus belgium belize benin bhutan bolivia bosnia botswana brazil brunei ' +
    'bulgaria burundi cambodia cameroon canada chad chile china colombia comoros congo croatia cuba cyprus czechia ' +
    'denmark djibouti dominica ecuador egypt eritrea estonia eswatini ethiopia fiji finland france gabon gambia ' +
    'georgia germany ghana greece grenada guatemala guinea guyana haiti honduras hungary iceland india indonesia iran ' +
    'iraq ireland israel italy jamaica japan jordan kazakhstan kenya kiribati kosovo kuwait kyrgyzstan laos latvia ' +
    'lebanon lesotho liberia libya liechtenstein lithuania luxembourg madagascar malawi malaysia maldives mali malta ' +
    'mauritania mauritius mexico micronesia moldova monaco mongolia montenegro morocco mozambique myanmar namibia ' +
    'nauru nepal netherlands nicaragua niger nigeria norway oman pakistan palau palestine panama paraguay peru ' +
    'philippines poland portugal qatar romania russia rwanda samoa senegal serbia seychelles singapore slovakia ' +
    'slovenia somalia spain sudan suriname sweden switzerland syria taiwan tajikistan tanzania thailand togo tonga ' +
    'tunisia turkey turkmenistan tuvalu uganda ukraine uruguay uzbekistan vanuatu venezuela vietnam yemen zambia ' +
    'zimbabwe england scotland wales britain europe asia africa america antarctica oceania australasia arctic ' +
    'london paris berlin madrid rome tokyo beijing shanghai delhi mumbai moscow sydney melbourne toronto chicago ' +
    'boston seattle dublin edinburgh manchester birmingham glasgow cardiff belfast amsterdam brussels vienna ' +
    'stockholm oslo copenhagen helsinki lisbon athens istanbul cairo nairobi lagos singapore seoul bangkok jakarta ' +
    'dubai hollywood california texas florida oxford cambridge bristol liverpool leeds york'
  )
    .split(' ')
    .concat([
      'united states', 'united kingdom', 'new zealand', 'south africa', 'south korea', 'north korea', 'saudi arabia',
      'sri lanka', 'costa rica', 'el salvador', 'czech republic', 'dominican republic', 'united arab emirates',
      'new york', 'los angeles', 'san francisco', 'hong kong', 'new delhi', 'rio de janeiro', 'buenos aires',
      'mexico city', 'cape town', 'north america', 'south america', 'latin america', 'middle east', 'east asia',
      'southeast asia', 'western europe', 'eastern europe', 'silicon valley', 'great britain', 'northern ireland',
      'washington', 'washington dc', 'the netherlands', 'european union',
    ])
);

const CASED_TOKEN = /[\p{L}\p{N}]+(?:['’.&-][\p{L}\p{N}]+)*/gu;
const isCapitalised = (t: string) => /^\p{Lu}/u.test(t);
const isAcronym = (t: string) =>
  /^[\p{Lu}\p{N}.&-]{2,7}$/u.test(t) && /\p{Lu}.*\p{Lu}|\p{Lu}\p{N}/u.test(t) && !/^\p{N}+$/u.test(t);
const lowerKey = (t: string) => t.toLowerCase().replace(/[’]/g, "'");

interface EntityMention {
  si: number;
  at: number;
  sentenceStart: boolean;
  honorific: boolean;
  locative: boolean;
  speech: boolean;
}

interface InternalEntity extends OnPageEntity {
  sentences: number[];
}

function extractEntities(sentences: SentenceRecord[], totalWords: number): InternalEntity[] {
  const lowerUses = new Map<string, number>();
  for (const s of sentences) {
    if (!s.prose) continue;
    for (const m of s.text.matchAll(CASED_TOKEN)) {
      if (!isCapitalised(m[0])) countInto(lowerUses, lowerKey(m[0]));
    }
  }

  const cands = new Map<string, { forms: Map<string, number>; mentions: EntityMention[] }>();
  let pos = 0;
  sentences.forEach((s, si) => {
    const base = pos;
    pos += s.toks.length;
    if (!s.prose) return;
    const matches = Array.from(s.text.matchAll(CASED_TOKEN));
    const toks = matches.map((m) => m[0]);
    const joined = (a: number, b: number) =>
      /^\s+$/.test(s.text.slice((matches[a].index ?? 0) + matches[a][0].length, matches[b].index ?? 0));

    let i = 0;
    while (i < toks.length) {
      if (!isCapitalised(toks[i])) {
        i += 1;
        continue;
      }
      let j = i;
      for (;;) {
        if (j + 1 < toks.length && isCapitalised(toks[j + 1]) && joined(j, j + 1)) {
          j += 1;
          continue;
        }
        let k = j + 1;
        let connectors = 0;
        while (k < toks.length && connectors < 2 && ENTITY_CONNECTORS.has(toks[k].toLowerCase()) && joined(k - 1, k)) {
          k += 1;
          connectors += 1;
        }
        if (connectors && toks[j + 1].toLowerCase() !== 'the' && k < toks.length && isCapitalised(toks[k]) && joined(k - 1, k)) {
          j = k;
          continue;
        }
        break;
      }
      let parts = toks.slice(i, j + 1);
      let start = i;
      let honorific = i > 0 && HONORIFICS.has(toks[i - 1].toLowerCase().replace(/\.$/, ''));
      while (parts.length > 1) {
        const lead = parts[0].toLowerCase().replace(/\.$/, '');
        if (HONORIFICS.has(lead)) honorific = true;
        else if (!STOP_WORDS.has(lead)) break;
        parts = parts.slice(1);
        start += 1;
      }
      const name = parts.join(' ');
      const key = lowerKey(name);
      const prev = start > 0 ? toks[start - 1].toLowerCase() : '';
      const next = j + 1 < toks.length ? toks[j + 1].toLowerCase() : '';
      if (!cands.has(key)) cands.set(key, { forms: new Map(), mentions: [] });
      const c = cands.get(key)!;
      c.forms.set(name, (c.forms.get(name) ?? 0) + 1);
      c.mentions.push({
        si,
        at: Math.min(1, (base + start) / Math.max(1, totalWords)),
        sentenceStart: start === 0,
        honorific,
        locative: LOCATIVES.has(prev),
        speech: SPEECH_VERBS.has(next),
      });
      i = j + 1;
    }
  });

  const fullNames = Array.from(cands.keys()).filter((k) => {
    const w = k.split(' ');
    return w.length >= 2 && w.length <= 3 && !ORG_SUFFIXES.has(w[w.length - 1]) && !PLACE_SUFFIXES.has(w[w.length - 1]) && !PLACE_NAMES.has(k);
  });
  const surnames = new Map<string, string>();
  cands.forEach((c, key) => {
    if (key.indexOf(' ') !== -1 || STOP_WORDS.has(key) || NOT_ENTITIES.has(key) || ORG_SUFFIXES.has(key) || PLACE_SUFFIXES.has(key)) return;
    const owners = fullNames.filter((k) => k.endsWith(` ${key}`));
    if (owners.length !== 1) return;
    const owner = cands.get(owners[0])!;
    owner.mentions = owner.mentions.concat(c.mentions);
    c.forms.forEach((n, f) => owner.forms.set(f, (owner.forms.get(f) ?? 0) + n));
    surnames.set(owners[0], key);
    cands.delete(key);
  });

  const keep = new Map<string, { key: string; forms: Map<string, number>; mentions: EntityMention[]; words: string[]; surname?: string }>();
  cands.forEach((c, key) => {
    const words = key.split(' ');
    if (NOT_ENTITIES.has(key) || (words.length === 1 && STOP_WORDS.has(key))) return;
    const mentions = c.mentions;
    if (words.length === 1) {
      const mid = mentions.filter((m) => !m.sentenceStart);
      if (!mid.length) return;
      if ((lowerUses.get(key) ?? 0) > mid.length) return;
    } else if (mentions.every((m) => m.sentenceStart) && words.every((w) => (lowerUses.get(w) ?? 0) > 0)) {
      return;
    }
    keep.set(key, { key, forms: c.forms, mentions, words, surname: surnames.get(key) });
  });

  const typeOf = (e: { key: string; forms: Map<string, number>; mentions: EntityMention[]; words: string[]; surname?: string }): OnPageEntity['type'] => {
    const last = e.words[e.words.length - 1];
    const display = Array.from(e.forms.keys())[0];
    if (e.words.length === 1 && isAcronym(display)) return 'Acronym';
    if (PLACE_NAMES.has(e.key) || PLACE_NAMES.has(e.key.replace(/^the /, ''))) return 'Place';
    if (ORG_SUFFIXES.has(last) || e.words.includes('&')) return 'Organisation';
    if (PLACE_SUFFIXES.has(last)) return 'Place';
    const honorific = e.mentions.some((m) => m.honorific);
    const speech = e.mentions.some((m) => m.speech);
    if (honorific || (e.surname && e.words.length <= 3) || (speech && e.words.length >= 2 && e.words.length <= 3)) return 'Person';
    const locative = e.mentions.filter((m) => m.locative).length;
    if (locative >= Math.max(1, e.mentions.length / 2)) return 'Place';
    return 'Name';
  };

  return Array.from(keep.values())
    .filter((e) => e.mentions.length >= 2)
    .map((e) => {
      const forms = Array.from(e.forms.entries()).sort((a, b) => b[1] - a[1]).map(([f]) => f);
      const longest = forms.slice().sort((a, b) => b.split(' ').length - a.split(' ').length || (e.forms.get(b) ?? 0) - (e.forms.get(a) ?? 0))[0];
      const bins = new Array(SPREAD_BINS).fill(0);
      const deciles = new Set<number>();
      let first = 1;
      for (const m of e.mentions) {
        bins[Math.min(SPREAD_BINS - 1, Math.floor(m.at * SPREAD_BINS))] += 1;
        deciles.add(Math.min(9, Math.floor(m.at * 10)));
        first = Math.min(first, m.at);
      }
      return {
        word: longest,
        key: `entity:${e.key}`,
        type: typeOf(e),
        freq: e.mentions.length,
        intent: null,
        forms: forms.length > 1 ? forms : undefined,
        also: e.surname ? [e.surname] : undefined,
        sentences: Array.from(new Set(e.mentions.map((m) => m.si))),
        spread: { bins, first: Math.round(first * 100), coverage: deciles.size },
      };
    })
    .sort((a, b) => b.freq - a.freq || a.spread.first - b.spread.first)
    .slice(0, 40);
}

// ---------------------------------------------------------------------------
// Main On-Page Analysis Entrypoint
// ---------------------------------------------------------------------------
const sentenceCache = new WeakMap<object, SentenceRecord[]>();

function sentencesOf(source: OnPageScrapeSource): SentenceRecord[] {
  let cached = sentenceCache.get(source);
  if (!cached) {
    cached = [];
    for (const b of source.blocks || []) {
      for (const text of splitSentences(b.text)) {
        const toks = wordsOf(text).map(makeToken);
        if (toks.length) {
          cached.push({ text, toks, prose: b.type === 'para', keys: [], content: [] });
        }
      }
    }
    sentenceCache.set(source, cached);
  }
  return cached;
}

export function analyseOnPage(
  source: OnPageScrapeSource,
  opts: OnPageAnalysisOptions = {}
): OnPageAnalysisResult {
  const options = normaliseOnPageOptions(opts);
  const blocks = source.blocks || [];
  const charCount = blocks.reduce((n, b) => n + b.text.length, 0);
  if (charCount < 120) {
    throw new Error(`Not enough readable content to analyse (${charCount} characters found).`);
  }

  const { removeStopwords, stemWords, minWordLength, minPhraseWords, maxKeywords, graphNodes, target, secondary } = options;
  const keyOf = stemWords ? stemWord : (w: string) => w;
  const displayEdge = (t: Token) => !t.num && !t.stop && t.len >= minWordLength;
  const canonEdge = (t: Token) => !t.num && !t.stop && t.len >= CANONICAL_MIN_WORD_LENGTH;

  const sentences: SentenceRecord[] = [];
  for (const b of blocks) {
    const blockWords = b.text.split(' ').length;
    const prose = b.type === 'para' || (b.type === 'list' && blockWords >= 5);
    for (const text of splitSentences(b.text)) {
      const toks = wordsOf(text).map(makeToken);
      if (!toks.length) continue;
      sentences.push({
        text,
        toks,
        prose,
        keys: toks.map((t) => (t.num ? null : keyOf(t.w))),
        content: [],
      });
    }
  }
  sentenceCache.set(source, sentences);

  let totalWords = 0;
  let lettersTotal = 0;
  let letterTokens = 0;
  const allWords = new Set<string>();
  const canonUni = new Map<string, number>();
  const canonSeq: string[] = [];
  const uni = new TermCounter();
  const ngrams = { 2: new TermCounter(), 3: new TermCounter() };
  const shareCanonPhrases = !stemWords && minWordLength === CANONICAL_MIN_WORD_LENGTH;
  const canonPhrases = shareCanonPhrases ? null : new Map<string, number>();

  for (const s of sentences) {
    const { toks, keys } = s;
    s.content = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      totalWords += 1;
      allWords.add(t.w);
      if (!t.num) {
        lettersTotal += t.len;
        letterTokens += 1;
      }
      if (canonEdge(t)) {
        countInto(canonUni, t.w);
        canonSeq.push(t.w);
      }
      if (!t.num && t.len >= minWordLength && (!removeStopwords || !t.stop) && keys[i] !== null) {
        uni.add(keys[i]!, t.w);
      }
      if (displayEdge(t)) s.content.push(i);
    }
    for (let i = 0; i + 1 < toks.length; i++) {
      const a = toks[i];
      const b = toks[i + 1];
      const aDisplay = displayEdge(a);
      if (aDisplay && displayEdge(b) && keys[i] !== null && keys[i + 1] !== null) {
        ngrams[2].add(`${keys[i]} ${keys[i + 1]}`, `${a.w} ${b.w}`);
      }
      if (canonPhrases && canonEdge(a) && canonEdge(b)) {
        countInto(canonPhrases, `${a.w} ${b.w}`);
      }
      if (i + 2 < toks.length && !b.num) {
        const c = toks[i + 2];
        if (aDisplay && displayEdge(c) && keys[i] !== null && keys[i + 1] !== null && keys[i + 2] !== null) {
          ngrams[3].add(`${keys[i]} ${keys[i + 1]} ${keys[i + 2]}`, `${a.w} ${b.w} ${c.w}`);
        }
        if (canonPhrases && canonEdge(a) && canonEdge(c)) {
          countInto(canonPhrases, `${a.w} ${b.w} ${c.w}`);
        }
      }
    }
  }

  let contentWords = 0;
  canonUni.forEach((n) => {
    contentWords += n;
  });
  if (contentWords < 10) {
    throw new Error(`Not enough meaningful words to analyse (${contentWords} found).`);
  }

  const toTerm = (key: string, freq: number, counter: TermCounter, withMetrics: boolean): OnPageTerm => {
    const forms = counter.forms(key);
    const word = forms[0];
    const intentInfo = classifySearchIntent(word);
    const term: OnPageTerm = { word, key, freq, intent: null };
    if (intentInfo.signals.length) {
      term.intent = intentInfo.intent;
      term.intentSignals = intentInfo.signals;
    }
    if (forms.length > 1) term.forms = forms;
    if (withMetrics) {
      term.density = (freq / totalWords) * 100;
      const idf = idfOf(word);
      term.tfidf = idf === null ? null : (freq / totalWords) * idf;
    }
    return term;
  };

  let highFrequencyKeywords: OnPageTerm[];
  if (minPhraseWords <= 1) {
    highFrequencyKeywords = uni.ranked().slice(0, maxKeywords).map(([key, n]) => toTerm(key, n, uni, true));
  } else {
    const merged: Array<{ key: string; count: number; n: 2 | 3; rank: number }> = [];
    for (const n of [2, 3] as const) {
      if (n < minPhraseWords) continue;
      ngrams[n].ranked().forEach(([key, count], rank) => merged.push({ key, count, n, rank }));
    }
    highFrequencyKeywords = withoutSubsumed(merged, ngrams[3])
      .sort((x, y) => y.count - x.count || x.n - y.n || x.rank - y.rank)
      .slice(0, maxKeywords)
      .map((m) => toTerm(m.key, m.count, ngrams[m.n], true));
  }

  const phraseCandidates: Array<{ key: string; count: number; n: 2 | 3; rank: number }> = [];
  for (const n of [2, 3] as const) {
    if (n < Math.max(2, minPhraseWords)) continue;
    ngrams[n].ranked(2).forEach(([key, count], rank) => phraseCandidates.push({ key, count, n, rank }));
  }
  const keyPhrases = withoutSubsumed(phraseCandidates, ngrams[3])
    .sort((x, y) => y.count - x.count || x.n - y.n || x.rank - y.rank)
    .slice(0, Math.floor(maxKeywords / 2))
    .map((m) => toTerm(m.key, m.count, ngrams[m.n], true));

  const seeds = new Set<string>();
  for (const t of highFrequencyKeywords.slice(0, 15)) {
    const wordParts = t.word.split(' ');
    t.key.split(' ').forEach((k, i) => {
      if (!STOP_WORDS.has(wordParts[i])) seeds.add(k);
    });
  }
  const near = new Map<string, number>();
  const totals = new Map<string, number>();
  const nearForms = new TermCounter();
  let positions = 0;
  let windowPositions = 0;
  for (const s of sentences) {
    const idx = s.content;
    const inWindow = new Uint8Array(idx.length);
    for (let i = 0; i < idx.length; i++) {
      const k = s.keys[idx[i]];
      if (!k || !seeds.has(k)) continue;
      const hi = Math.min(idx.length - 1, i + LATENT_WINDOW);
      for (let j = Math.max(0, i - LATENT_WINDOW); j <= hi; j++) inWindow[j] = 1;
    }
    for (let j = 0; j < idx.length; j++) {
      const key = s.keys[idx[j]];
      if (!key || seeds.has(key)) continue;
      positions += 1;
      countInto(totals, key);
      if (inWindow[j]) {
        windowPositions += 1;
        countInto(near, key);
        nearForms.add(key, s.toks[idx[j]].w);
      }
    }
  }
  const related: Array<{ key: string; a: number; f: number; g2: number; lift: number }> = [];
  if (windowPositions > 0 && windowPositions < positions) {
    near.forEach((a, key) => {
      if (a < 2) return;
      const f = totals.get(key) ?? a;
      const expected = (windowPositions * f) / positions;
      if (a <= expected) return;
      const g2 = logLikelihood(a, windowPositions - a, f - a, positions - windowPositions - (f - a));
      related.push({ key, a, f, g2, lift: a / expected });
    });
  }
  const relatedTerms: OnPageTerm[] = related
    .sort((x, y) => y.g2 - x.g2 || y.a - x.a)
    .slice(0, 20)
    .map((r) => {
      const term = toTerm(r.key, r.a, uni.count(r.key) ? uni : nearForms, false);
      term.lift = Math.round(r.lift * 10) / 10;
      term.total = r.f;
      return term;
    });

  const reading = analyzeReadingLevel(sentences);
  const topContent = Array.from(canonUni.entries()).sort((a, b) => b[1] - a[1]);
  const topWord = topContent.length ? topContent[0][0] : '';
  const topDensity = topContent.length ? (topContent[0][1] / totalWords) * 100 : 0;
  let repeatedPhrases = 0;
  if (canonPhrases) {
    canonPhrases.forEach((n) => {
      if (n >= 2) repeatedPhrases += 1;
    });
  } else {
    repeatedPhrases = ngrams[2].ranked(2).length + ngrams[3].ranked(2).length;
  }
  const mattr = movingTTR(canonSeq, 50);

  const stats: OnPageStats = {
    wordsProcessed: totalWords,
    uniqueWords: allWords.size,
    contentWords,
    uniqueContentWords: canonUni.size,
    repeatedPhrases,
    extractionTime: 0,
    readingScore: reading.score,
    readingLevel: reading.level,
    gradeLevel: reading.grade,
    avgSentenceLength: reading.avgSentenceLength,
    longSentences: reading.longSentences,
    wordVariety: Math.round(mattr * 1000) / 1000,
    avgWordLength: letterTokens ? lettersTotal / letterTokens : 0,
    sentenceCount: reading.sentences,
    readingMinutes: Math.round((totalWords / READING_WPM) * 10) / 10,
    pageWords: source.page ? source.page.pageWords : null,
  };

  const page = source.page ?? null;
  const url = source.url ?? null;
  const pageIntent = classifyPageIntent({
    page,
    blocks,
    url,
    title: page && page.headAvailable ? page.title.text : source.title || '',
    contentWords: totalWords,
    text: blocks.map((b) => b.text).join('\n'),
  });

  const fields = placementFields(source, blocks);
  const targetResult = target
    ? analyseTarget(target, { sentences, totalWords, fields, pageIntent, topWord })
    : null;
  const secondaryResults = secondary
    .map((term) => keywordUse(term, sentences, totalWords, fields))
    .filter((k): k is OnPageKeywordUse => k !== null);

  const contentGroup = contentChecks({
    reading,
    words: totalWords,
    mattr,
    topWord,
    topDensity,
    topWords: topContent.slice(0, 3).map(([w]) => w),
  });
  const http = source.http ?? null;
  const onPageGroup = page ? onPageChecks(page, { blocks, contentWords: totalWords, url, target, http }) : null;
  const score = buildScore({
    content: contentGroup,
    onPage: onPageGroup,
    target: targetResult ? targetResult.checks : null,
  });

  const prepared = prepareFields(fields);
  for (const t of highFrequencyKeywords.concat(keyPhrases)) t.places = placesFor(t.word, prepared);
  attachSpread([highFrequencyKeywords, keyPhrases, relatedTerms], sentences, totalWords);

  const [frequencyPairs, phrasePairs, relatedPairs] = termPairs(
    [highFrequencyKeywords, keyPhrases, relatedTerms],
    sentences,
    graphNodes
  );
  const entitiesFull = extractEntities(sentences, totalWords);
  const graphs: Record<OnPageTermSet, OnPageTermGraph> = {
    frequency: buildTermGraph(highFrequencyKeywords, frequencyPairs),
    phrase: buildTermGraph(keyPhrases, phrasePairs),
    related: buildTermGraph(relatedTerms, relatedPairs),
    entities: buildTermGraph(entitiesFull, entityPairs(entitiesFull, graphNodes)),
  };

  const proseSet = sentences.filter((s) => s.prose && s.toks.length);
  const readableSentences = proseSet.length ? proseSet : sentences.filter((s) => s.toks.length);
  const longSentences: OnPageLongSentence[] = readableSentences
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.toks.length > LONG_SENTENCE_WORDS)
    .sort((a, b) => b.s.toks.length - a.s.toks.length || a.i - b.i)
    .slice(0, MAX_LONG_SENTENCES)
    .map(({ s }) => ({ text: s.text, words: s.toks.length }));

  return {
    url: source.label || 'Pasted Text',
    title: source.title || '',
    via: source.via ?? null,
    timestamp: new Date().toISOString(),
    options,
    stats,
    score,
    pageIntent,
    onPage: page
      ? {
          headAvailable: page.headAvailable,
          serp: serpPreview(source, blocks),
          outline: blocks.filter((b) => b.type === 'heading' && b.level > 0).map((b) => ({ level: b.level, text: b.text })),
          schemaTypes: page.schema.types,
          images: { total: page.images.total, missingAlt: page.images.missingAlt },
          links: page.links,
          pageWords: page.pageWords,
        }
      : null,
    placement: page || targetResult || secondaryResults.length
      ? buildPlacement(fields, highFrequencyKeywords, targetResult ? target : '', secondaryResults.map((k) => k.term))
      : null,
    target: targetResult,
    secondary: secondaryResults,
    longSentences,
    highFrequencyKeywords,
    keyPhrases,
    relatedTerms,
    entities: entitiesFull.map(({ sentences: _s, ...e }) => e),
    http,
    graphs,
    clusters: {
      frequency: graphs.frequency.clusters,
      phrase: graphs.phrase.clusters,
      related: graphs.related.clusters,
      entities: graphs.entities.clusters,
    },
  };
}

// ---------------------------------------------------------------------------
// Concordance (Keyword in Context) & Competitor Gap Analysis
// ---------------------------------------------------------------------------
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordPattern = (w: string) => escapeRe(w).replace(/'/g, "['’ʼ]").replace(/-/g, '[-‐‑]');

function trimSnippet(text: string, marks: Array<[number, number]>, max = 260) {
  if (text.length <= max || !marks.length) return { text, marks };
  let start = Math.max(0, marks[0][0] - 100);
  let end = Math.min(text.length, start + max);
  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space !== -1 && space < marks[0][0]) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space > marks[0][1]) end = space;
  }
  const prefix = start > 0 ? '… ' : '';
  const shift = prefix.length - start;
  return {
    text: `${prefix}${text.slice(start, end)}${end < text.length ? ' …' : ''}`,
    marks: marks
      .filter(([a, b]) => a >= start && b <= end)
      .map(([a, b]): [number, number] => [a + shift, b + shift]),
  };
}

function sentenceMarksForPattern(
  text: string,
  ws: readonly string[],
  m: TermMatcher,
  alternatives: TermMatcher[],
  stemMatch: boolean
): Array<[number, number]> | null {
  const n = m.exact.length;
  const ss = stemMatch ? ws.map(stemWord) : null;
  const found = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) {
    if (seqAt(ws, i, m.exact) || (ss && seqAt(ss, i, m.stems))) {
      found.add(ws.slice(i, i + n).join(' '));
    }
  }
  for (const alt of alternatives) {
    for (let i = 0; i + alt.exact.length <= ws.length; i++) {
      if (seqAt(ws, i, alt.exact)) found.add(alt.exact.join(' '));
    }
  }
  if (!found.size) return null;
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${Array.from(found)
      .map((f) => f.split(' ').map(wordPattern).join('[^\\p{L}\\p{N}]+'))
      .join('|')})(?![\\p{L}\\p{N}])`,
    'giu'
  );
  const marks: Array<[number, number]> = [];
  for (const hit of text.matchAll(re)) {
    if (hit.index !== undefined) marks.push([hit.index, hit.index + hit[0].length]);
  }
  return marks;
}

export function markTerm(
  text: string,
  term: string,
  opts: { stem?: boolean; also?: string[] } = {}
): Array<[number, number]> {
  const m = termMatcher(term);
  if (!m) return [];
  const alternatives = (opts.also || []).map(termMatcher).filter((x): x is TermMatcher => Boolean(x));
  return sentenceMarksForPattern(text, wordsOf(text), m, alternatives, Boolean(opts.stem)) ?? [];
}

export function concordance(
  source: OnPageScrapeSource,
  term: string,
  opts: { stem?: boolean; limit?: number; also?: string[] } = {}
): ConcordanceResult {
  const m = termMatcher(term);
  const empty: ConcordanceResult = { total: 0, sentences: 0, items: [] };
  if (!m || !source) return empty;
  const alternatives = (opts.also || []).map(termMatcher).filter((x): x is TermMatcher => Boolean(x));
  const limit = opts.limit || 10;
  const n = m.exact.length;
  let total = 0;
  let sentenceCount = 0;
  const items: Array<{ text: string; marks: Array<[number, number]> }> = [];

  for (const s of sentencesOf(source)) {
    if (s.toks.length < n) continue;
    const marks = sentenceMarksForPattern(s.text, s.toks.map((t) => t.w), m, alternatives, Boolean(opts.stem));
    if (!marks) continue;
    sentenceCount += 1;
    total += Math.max(1, marks.length);
    if (items.length < limit) items.push(trimSnippet(s.text, marks));
  }
  return { total, sentences: sentenceCount, items };
}

const PLACE_MD_LABELS: Record<PlacementColumnId, string> = {
  title: 'Title',
  meta: 'Meta',
  url: 'URL',
  h1: 'H1',
  subheadings: 'Subheadings',
  intro: 'Intro',
  alt: 'Alt',
};

const MATCH_MD: Record<PlacementStatus, string> = {
  exact: 'Exact',
  variant: 'Variant',
  partial: 'Words only',
  none: 'Missing',
  na: '—',
};

export function toOnPageMarkdown(
  r: OnPageAnalysisResult,
  cmp: OnPageComparisonResult | null = null
): string {
  const escCell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const head = (cols: string[]) => `| ${cols.join(' | ')} |\n|${cols.map(() => '---').join('|')}|\n`;
  const row = (cols: unknown[]) => `| ${cols.join(' | ')} |\n`;
  const groupLabels: Record<CheckGroupName, string> = { content: 'Content', onPage: 'On-Page', target: 'Target keyword' };

  const groups = (['content', 'onPage', 'target'] as CheckGroupName[]).flatMap((g) => {
    const s = r.score.groups[g]?.score;
    return typeof s === 'number' ? [`${groupLabels[g]} ${s}`] : [];
  });

  const overview = `# On-Page Keyword Analysis Report\n\n` + [
    `- **Source:** ${r.url}${r.via ? ` (fetched via ${r.via})` : ''}`,
    r.title ? `- **Page title:** ${r.title}` : '',
    `- **Score:** ${r.score.overall}/100 (${groups.join(', ')})`,
    `- **Intent:** ${r.pageIntent.intent}${r.pageIntent.evidence.length ? ` (${r.pageIntent.evidence.join('; ')})` : ''}`,
    `- **Words:** ${fmt(r.stats.wordsProcessed)} (${Math.max(1, Math.round(r.stats.readingMinutes))} min read)`,
    `- **Readability:** ${r.stats.readingLevel} (Flesch ${r.stats.readingScore}, grade ${r.stats.gradeLevel})`,
  ].filter(Boolean).join('\n') + '\n\n';

  const recs = r.score.recommendations.length
    ? `## What to fix first\n${r.score.recommendations.map((rec, i) => `${i + 1}. **${groupLabels[rec.group]}:** ${rec.text}`).join('\n')}\n\n`
    : '';

  const placementSection = r.placement
    ? `## Keyword placement\n${head(['Term', ...r.placement.columns.map((c) => c.label)])}` +
      r.placement.rows.map((rw) => row([`${escCell(rw.term)}${rw.kind === 'keyword' ? '' : ` (${rw.kind})`}`, ...r.placement!.columns.map((c) => MATCH_MD[rw.cells[c.id]])])).join('') + '\n'
    : '';

  const kwSection = `## Top keywords\n${head(['Keyword', 'Count', 'Density', 'Appears in'])}` +
    r.highFrequencyKeywords.slice(0, 15).map((k) =>
      row([escCell(k.word), k.freq, `${(k.density ?? 0).toFixed(2)}%`, (k.places || []).map((p) => PLACE_MD_LABELS[p]).join(', ') || '—'])
    ).join('') + '\n';

  const topics = r.graphs.frequency.topics.length
    ? `## Topics\n${r.graphs.frequency.topics.map((t, i) => `${i + 1}. **${t.name}**: ${t.members.map((m) => r.highFrequencyKeywords[m]?.word).filter(Boolean).join(', ')}`).join('\n')}\n\n`
    : '';

  const cmpSection = cmp
    ? `## Competitor comparison\n${head(['Page', 'Words', 'Score', 'Readability', 'Intent'])}${cmp.pages.map((p) => row([escCell(p.label), p.words, p.score, p.readability, p.intent])).join('')}\n`
    : '';

  return overview + recs + placementSection + kwSection + topics + cmpSection;
}

function termProfile(source: OnPageScrapeSource) {
  const counts = new Map<string, number>();
  const surfaces = new Map<string, Map<string, number>>();
  let total = 0;
  const add = (key: string, surface: string) => {
    countInto(counts, key);
    if (!surfaces.has(key)) surfaces.set(key, new Map());
    const m = surfaces.get(key)!;
    m.set(surface, (m.get(surface) ?? 0) + 1);
  };
  for (const s of sentencesOf(source)) {
    const toks = s.toks;
    total += toks.length;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const content = !t.num && !t.stop && t.len >= 3;
      if (!content) continue;
      add(stemWord(t.w), t.w);
      const n = toks[i + 1];
      if (n && !n.num && !n.stop && n.len >= 3) add(`${stemWord(t.w)} ${stemWord(n.w)}`, `${t.w} ${n.w}`);
    }
  }
  return { counts, surfaces, total: Math.max(1, total) };
}

const isGenericWord = (surface: string): boolean => {
  if (surface.indexOf(' ') !== -1) return false;
  const z = KeywordBackground.zipf(surface);
  return z !== undefined && z >= 5.3;
};

export function compareOnPageSources(
  main: { source: OnPageScrapeSource; results: OnPageAnalysisResult },
  competitors: Array<{ source: OnPageScrapeSource; results: OnPageAnalysisResult; label?: string }>
): OnPageComparisonResult | null {
  const n = competitors.length;
  if (!n) return null;
  const need = n === 1 ? 1 : Math.max(2, Math.ceil(n / 2));
  const mine = termProfile(main.source);
  const theirs = competitors.map((c) => termProfile(c.source));
  const allSurfaces = new Map<string, Map<string, number>>();
  for (const p of [mine].concat(theirs)) {
    p.surfaces.forEach((m, key) => {
      if (!allSurfaces.has(key)) allSurfaces.set(key, new Map());
      const all = allSurfaces.get(key)!;
      m.forEach((count, surface) => all.set(surface, (all.get(surface) ?? 0) + count));
    });
  }
  const displayOf = (key: string) =>
    Array.from(allSurfaces.get(key)!.entries()).sort((a, b) => b[1] - a[1])[0][0];
  const rate = (p: ReturnType<typeof termProfile>, key: string) =>
    ((p.counts.get(key) ?? 0) / p.total) * 1000;
  const median = (xs: number[]) => {
    const s = xs.slice().sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };

  const candidates = new Set<string>();
  theirs.forEach((p) => p.counts.forEach((count, key) => count >= 2 && candidates.add(key)));
  const gaps: OnPageComparisonResult['gaps'] = [];
  candidates.forEach((key) => {
    const using: number[] = [];
    theirs.forEach((p, i) => {
      if ((p.counts.get(key) ?? 0) >= 2) using.push(i);
    });
    if (using.length < need) return;
    const term = displayOf(key);
    if (isGenericWord(term)) return;
    const theirRate = median(using.map((i) => rate(theirs[i], key)));
    const yours = mine.counts.get(key) ?? 0;
    const yourRate = rate(mine, key);
    let status: 'missing' | 'underused' | null = null;
    if (!yours) status = 'missing';
    else if (yourRate < theirRate / 3) status = 'underused';
    if (!status) return;
    gaps.push({
      term,
      key,
      competitors: using,
      theirRate: Math.round(theirRate * 10) / 10,
      yours,
      yourRate: Math.round(yourRate * 10) / 10,
      status,
    });
  });
  gaps.sort((a, b) => b.competitors.length - a.competitors.length || b.theirRate - a.theirRate || a.term.localeCompare(b.term));

  const phraseWords = new Set<string>();
  gaps.forEach((g) => {
    if (g.key.indexOf(' ') !== -1) g.key.split(' ').forEach((k) => phraseWords.add(`${k}|${g.competitors.join(',')}`));
  });
  const nameWords = new Set<string>();
  competitors.forEach((c) =>
    (c.results.entities || []).forEach((e) => e.word.toLowerCase().split(/\s+/).forEach((w) => nameWords.add(w)))
  );
  const topGaps = gaps
    .filter((g) => g.key.indexOf(' ') !== -1 || !phraseWords.has(`${g.key}|${g.competitors.join(',')}`))
    .filter((g) => !g.term.split(' ').every((w) => nameWords.has(w)))
    .slice(0, 25);

  const strengths: Array<{ term: string; key: string; yours: number }> = [];
  mine.counts.forEach((count, key) => {
    if (count < 3 || theirs.some((p) => p.counts.has(key))) return;
    const term = displayOf(key);
    if (!isGenericWord(term)) strengths.push({ term, key, yours: count });
  });
  strengths.sort((a, b) => b.yours - a.yours || a.term.localeCompare(b.term));

  const foldWords = <T>(items: T[], pick: (it: T) => string): T[] => {
    const pw = new Set<string>();
    items.forEach((it) => {
      const t = pick(it);
      if (t.indexOf(' ') !== -1) t.split(' ').forEach((w) => pw.add(w));
    });
    return items.filter((it) => pick(it).indexOf(' ') !== -1 || !pw.has(pick(it)));
  };

  const profiles = [mine].concat(theirs);
  const df = new Map<string, number>();
  profiles.forEach((p) => p.counts.forEach((_, key) => countInto(df, key)));
  const distinctive = profiles.map((p) => {
    const scored: Array<[string, number]> = [];
    p.counts.forEach((count, key) => {
      const d = df.get(key) ?? 0;
      if (count < 2 || d === profiles.length) return;
      const term = displayOf(key);
      if (isGenericWord(term)) return;
      scored.push([term, (count / p.total) * Math.log(profiles.length / d)]);
    });
    return foldWords(scored.sort((a, b) => b[1] - a[1]).slice(0, 12), (x) => x[0])
      .slice(0, 5)
      .map(([term]) => term);
  });

  const mainEntities = new Set((main.results.entities || []).map((e) => e.key));
  const entityUse = new Map<string, { name: string; type: string; competitors: number[]; mentions: number }>();
  competitors.forEach((c, i) => {
    for (const e of c.results.entities || []) {
      if (!entityUse.has(e.key)) entityUse.set(e.key, { name: e.word, type: e.type, competitors: [], mentions: 0 });
      const u = entityUse.get(e.key)!;
      u.competitors.push(i);
      u.mentions += e.freq;
    }
  });
  const entityGaps: OnPageComparisonResult['entityGaps'] = [];
  entityUse.forEach((u, key) => {
    if (u.competitors.length < need || mainEntities.has(key)) return;
    if (concordance(main.source, u.name, { limit: 1 }).total) return;
    entityGaps.push(u);
  });
  entityGaps.sort((a, b) => b.competitors.length - a.competitors.length || b.mentions - a.mentions);

  const summary = (r: OnPageAnalysisResult, label: string) => ({
    label,
    url: r.url,
    title: r.title,
    words: r.stats.wordsProcessed,
    score: r.score.overall,
    readability: r.stats.readingScore,
    intent: r.pageIntent.intent,
    entities: (r.entities || []).length,
  });

  return {
    competitorCount: n,
    need,
    pages: [summary(main.results, 'Your page')]
      .concat(competitors.map((c, i) => summary(c.results, c.label || `Competitor ${i + 1}`)))
      .map((p, i) => ({ ...p, distinctive: distinctive[i] })),
    gaps: topGaps,
    strengths: foldWords(strengths, (x) => x.term).slice(0, 12),
    entityGaps: entityGaps.slice(0, 15),
  };
}
