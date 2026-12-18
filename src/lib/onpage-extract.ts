/**
 * Hardened parse5 extraction helpers shared between initial page scraping
 * (Analyzer) and On-Page Keyword Analysis. Collects untouched <head>,
 * Schema.org, Open Graph, image, CTA, and link signals before boilerplate removal,
 * then extracts clean content blocks using semantic selectors and a
 * Readability-lite fallback.
 */
import type { DefaultTreeAdapterMap } from 'parse5';
import type {
  OnPageBlock,
  OnPageExtractedPage,
  OnPageLinkSummary,
  OnPageSchemaInfo,
} from './types';
import { SKIP_TAGS } from './vocab';

export type PNode = DefaultTreeAdapterMap['node'];
export type PElement = DefaultTreeAdapterMap['element'];
export type PParent = DefaultTreeAdapterMap['parentNode'];
export type PText = DefaultTreeAdapterMap['textNode'];

const PLACEHOLDER_BASE = 'https://page.invalid/';

export function isElement(n: PNode): n is PElement {
  return 'tagName' in n && typeof (n as PElement).tagName === 'string';
}

export function isText(n: PNode): n is PText {
  return n.nodeName === '#text';
}

export function isComment(n: PNode): boolean {
  return n.nodeName === '#comment';
}

export function isParent(n: PNode): n is PParent {
  return 'childNodes' in n && Array.isArray((n as PParent).childNodes);
}

export function getAttr(el: PElement, name: string): string | undefined {
  const lower = name.toLowerCase();
  const found = el.attrs?.find((a) => a.name.toLowerCase() === lower);
  return found ? found.value : undefined;
}

export function hasAttr(el: PElement, name: string): boolean {
  const lower = name.toLowerCase();
  return Boolean(el.attrs?.some((a) => a.name.toLowerCase() === lower));
}

export function classTokens(el: PElement): string[] {
  const cls = getAttr(el, 'class') ?? '';
  return cls ? cls.trim().split(/\s+/).filter(Boolean) : [];
}

const NON_VISIBLE_STRING_PARENTS = new Set(['script', 'style', 'template', 'noscript']);

function collectStrings(node: PNode, strip: boolean, out: string[]): void {
  if (isComment(node)) return;
  if (isText(node)) {
    const val = strip ? node.value.trim() : node.value;
    if (strip ? val.length > 0 : true) {
      out.push(val);
    }
    return;
  }
  if (isElement(node) && NON_VISIBLE_STRING_PARENTS.has(node.tagName)) {
    return;
  }
  if (isParent(node)) {
    for (const child of node.childNodes) {
      collectStrings(child, strip, out);
    }
  }
}

export function getText(node: PNode, sep = '', strip = false): string {
  const parts: string[] = [];
  collectStrings(node, strip, parts);
  return parts.join(sep);
}

export function collapseWs(s: string | undefined | null): string {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

export function findAllElements(
  root: PNode,
  predicate?: (el: PElement) => boolean,
  includeRoot = false
): PElement[] {
  const out: PElement[] = [];
  function visit(n: PNode, isTop: boolean) {
    if (isElement(n)) {
      if (!isTop || includeRoot) {
        if (!predicate || predicate(n)) {
          out.push(n);
        }
      }
    }
    if (isParent(n)) {
      for (const c of n.childNodes) {
        visit(c, false);
      }
    }
  }
  visit(root, true);
  return out;
}

export function findElement(
  root: PNode,
  predicate: (el: PElement) => boolean
): PElement | null {
  function visit(n: PNode, isTop: boolean): PElement | null {
    if (isElement(n) && !isTop && predicate(n)) {
      return n;
    }
    if (isParent(n)) {
      for (const c of n.childNodes) {
        const hit = visit(c, false);
        if (hit) return hit;
      }
    }
    return null;
  }
  return visit(root, true);
}

export function hasAncestor(
  node: PNode,
  predicate: (el: PElement) => boolean
): boolean {
  let cur: PNode | null | undefined = (node as PElement).parentNode;
  while (cur) {
    if (isElement(cur) && predicate(cur)) return true;
    cur = (cur as PElement).parentNode;
  }
  return false;
}

export function decomposeNode(node: PNode, decomposed?: WeakSet<PNode>): void {
  const parent = (node as PElement).parentNode;
  if (parent && Array.isArray(parent.childNodes)) {
    const idx = parent.childNodes.indexOf(node as never);
    if (idx !== -1) {
      parent.childNodes.splice(idx, 1);
    }
  }
  if (!decomposed) return;
  const set = decomposed;
  function mark(n: PNode) {
    set.add(n);
    if (isParent(n)) {
      for (const c of n.childNodes) {
        mark(c);
      }
      n.childNodes = [];
    }
  }
  mark(node);
}

function safeUrl(href: string, base = PLACEHOLDER_BASE): URL | null {
  try {
    return new URL(href, base);
  } catch {
    return null;
  }
}

function hostKey(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

const GENERIC_ANCHORS = new Set([
  'click here',
  'click',
  'here',
  'read more',
  'more',
  'learn more',
  'this link',
  'link',
  'this page',
  'continue',
  'continue reading',
  'go',
  'find out more',
  'see more',
  'details',
  'more info',
  'more information',
  'this',
  'view more',
]);

function rawTextContent(node: PNode): string {
  if (isText(node)) return node.value;
  if (!isParent(node)) return '';
  let out = '';
  for (const child of node.childNodes) {
    out += rawTextContent(child);
  }
  return out;
}

export function collectSchema(doc: PNode): OnPageSchemaInfo {
  const types = new Set<string>();
  let invalid = 0;

  const addType = (t: unknown) => {
    if (typeof t === 'string' && t.trim()) {
      types.add(t.trim().replace(/^https?:\/\/schema\.org\//i, ''));
    }
  };

  const addNode = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(addNode);
      return;
    }
    const rec = node as Record<string, unknown>;
    const t = rec['@type'];
    if (Array.isArray(t)) t.forEach(addType);
    else addType(t);
    if (rec['@graph']) addNode(rec['@graph']);
    if (rec.mainEntity && typeof rec.mainEntity === 'object') {
      addNode(rec.mainEntity);
    }
  };

  for (const s of findAllElements(
    doc,
    (el) =>
      el.tagName === 'script' &&
      (getAttr(el, 'type') ?? '').toLowerCase().trim() === 'application/ld+json'
  )) {
    const raw = rawTextContent(s).trim();
    if (!raw) continue;
    try {
      addNode(JSON.parse(raw));
    } catch {
      invalid += 1;
    }
  }

  for (const el of findAllElements(doc, (e) => hasAttr(e, 'itemtype'))) {
    if (hasAncestor(el, (anc) => hasAttr(anc, 'itemscope'))) continue;
    const val = getAttr(el, 'itemtype') ?? '';
    for (const part of val.split(/\s+/)) {
      const seg = part.split('/').pop();
      if (seg) addType(seg);
    }
  }

  return { types: Array.from(types), invalid };
}

function metaByName(doc: PNode, name: string): string[] {
  const lower = name.toLowerCase();
  return findAllElements(
    doc,
    (el) =>
      el.tagName === 'meta' &&
      (getAttr(el, 'name') ?? '').toLowerCase().trim() === lower
  ).map((el) => collapseWs(getAttr(el, 'content')));
}

function metaByProperty(doc: PNode, prop: string): string {
  const lower = prop.toLowerCase();
  const el = findElement(
    doc,
    (e) =>
      e.tagName === 'meta' &&
      (getAttr(e, 'property') ?? '').toLowerCase().trim() === lower
  );
  return el ? collapseWs(getAttr(el, 'content')) : '';
}

function linksWithRel(doc: PNode, rel: string): PElement[] {
  const lower = rel.toLowerCase();
  return findAllElements(doc, (el) => {
    if (el.tagName !== 'link') return false;
    const attr = (getAttr(el, 'rel') ?? '').toLowerCase();
    return attr.split(/\s+/).includes(lower);
  });
}

function isCtaElement(el: PElement): boolean {
  if (el.tagName === 'button') return true;
  if ((getAttr(el, 'role') ?? '').toLowerCase() === 'button') return true;
  if (el.tagName === 'input') {
    const t = (getAttr(el, 'type') ?? '').toLowerCase();
    return t === 'submit' || t === 'button';
  }
  if (el.tagName === 'a') {
    const cls = (getAttr(el, 'class') ?? '').toLowerCase();
    return cls.includes('btn') || cls.includes('button');
  }
  return false;
}

/** Count word-like tokens across visible elements (ignoring skip tags). */
export function countVisibleWords(root: PNode): number {
  const parts: string[] = [];
  function walk(n: PNode) {
    if (isComment(n)) return;
    if (isText(n)) {
      parts.push(n.value);
      return;
    }
    if (isElement(n) && SKIP_TAGS.has(n.tagName)) return;
    if (isParent(n)) {
      for (const c of n.childNodes) walk(c);
    }
  }
  walk(root);
  const matches = parts
    .join(' ')
    .match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

/**
 * Collect metadata from the untouched parse5 AST prior to furniture removal.
 */
export function collectUntouchedPageData(
  doc: PNode,
  rawHtml: string,
  url: string | null
): OnPageExtractedPage {
  const base = url || PLACEHOLDER_BASE;
  const headAvailable = /<head[\s>]|<title[\s>]|<meta\s/i.test(
    rawHtml.slice(0, 300_000)
  );

  const titles = findAllElements(
    doc,
    (el) => el.tagName === 'title' && !hasAncestor(el, (a) => a.tagName === 'svg')
  );
  const titleText = titles.length ? collapseWs(getText(titles[0], '', false)) : '';
  const descriptions = metaByName(doc, 'description');
  const robotsContent = metaByName(doc, 'robots')
    .concat(metaByName(doc, 'googlebot'))
    .filter(Boolean)
    .join(', ')
    .toLowerCase();

  const canonicals = linksWithRel(doc, 'canonical');
  const canonicalHref = canonicals.length
    ? collapseWs(getAttr(canonicals[0], 'href'))
    : '';
  const canonicalUrl = canonicalHref ? safeUrl(canonicalHref, base) : null;

  const images = findAllElements(doc, (el) => {
    if (el.tagName !== 'img') return false;
    if (hasAncestor(el, (a) => a.tagName === 'noscript')) return false;
    const w = getAttr(el, 'width');
    const h = getAttr(el, 'height');
    return !(w === '0' || w === '1' || h === '0' || h === '1');
  });
  const decorative = (img: PElement) =>
    getAttr(img, 'role') === 'presentation' ||
    getAttr(img, 'aria-hidden') === 'true';
  const missingAlt = images.filter(
    (img) => !hasAttr(img, 'alt') && !decorative(img)
  );
  const fileName = (img: PElement) => {
    const src = getAttr(img, 'src') ?? getAttr(img, 'data-src') ?? '';
    const u = safeUrl(src, base);
    let name = src;
    if (u) {
      try {
        name = decodeURIComponent(u.pathname.split('/').pop() || '');
      } catch {
        name = u.pathname.split('/').pop() || '';
      }
    }
    return name.slice(0, 60) || '(no src)';
  };

  const ctaTexts = findAllElements(doc, isCtaElement)
    .slice(0, 300)
    .map((el) =>
      collapseWs(
        el.tagName === 'input' ? getAttr(el, 'value') : getText(el, ' ', true)
      )
    )
    .filter(Boolean);

  const htmlEl = findElement(doc, (el) => el.tagName === 'html');
  const bodyEl = findElement(doc, (el) => el.tagName === 'body') ?? doc;

  return {
    url: url || null,
    headAvailable,
    title: { text: titleText, count: titles.length },
    metaDescription: { text: descriptions[0] ?? '', count: descriptions.length },
    robots: {
      content: robotsContent,
      noindex: /\b(noindex|none)\b/.test(robotsContent),
      nofollow: /\b(nofollow|none)\b/.test(robotsContent),
    },
    canonical: {
      count: canonicals.length,
      href: canonicalUrl ? canonicalUrl.href : canonicalHref,
    },
    lang: htmlEl ? collapseWs(getAttr(htmlEl, 'lang')) : '',
    viewport: metaByName(doc, 'viewport').length > 0,
    og: {
      title: metaByProperty(doc, 'og:title'),
      description: metaByProperty(doc, 'og:description'),
      image: metaByProperty(doc, 'og:image'),
    },
    twitterCard: metaByName(doc, 'twitter:card')[0] ?? '',
    hreflangCount: linksWithRel(doc, 'alternate').filter((l) =>
      hasAttr(l, 'hreflang')
    ).length,
    schema: collectSchema(doc),
    images: {
      total: images.length,
      missingAlt: missingAlt.length,
      emptyAlt: images.filter((img) => getAttr(img, 'alt') === '').length,
      missingExamples: missingAlt.slice(0, 3).map(fileName),
      alts: images.map((img) => collapseWs(getAttr(img, 'alt'))).filter(Boolean),
    },
    h1: findAllElements(doc, (el) => el.tagName === 'h1')
      .map((h) => collapseWs(getText(h, ' ', true)))
      .filter(Boolean),
    ctaTexts,
    hasPasswordField: Boolean(
      findElement(
        doc,
        (el) =>
          el.tagName === 'input' &&
          (getAttr(el, 'type') ?? '').toLowerCase() === 'password'
      )
    ),
    pageWords: countVisibleWords(bodyEl),
    links: null,
  };
}

/** Matchers mirroring CONTENT_SELECTORS from on-page-keyword-analysis in priority order. */
const CONTENT_ROOT_PREDICATES: Array<(el: PElement) => boolean> = [
  (el) => classTokens(el).includes('mw-parser-output'),
  (el) => getAttr(el, 'id') === 'mw-content-text',
  (el) => getAttr(el, 'itemprop') === 'articleBody',
  (el) => el.tagName === 'article',
  (el) => getAttr(el, 'role') === 'main',
  (el) => el.tagName === 'main',
  (el) => classTokens(el).includes('post-content'),
  (el) => classTokens(el).includes('entry-content'),
  (el) => classTokens(el).includes('article-body'),
  (el) => classTokens(el).includes('article-content'),
  (el) => classTokens(el).includes('post-body'),
  (el) => getAttr(el, 'id') === 'content',
  (el) => classTokens(el).includes('content'),
  (el) => getAttr(el, 'id') === 'main-content',
  (el) => getAttr(el, 'id') === 'main',
];

/**
 * Readability-lite fallback: pick the container that directly holds the most
 * substantial paragraph/quote/pre text, climbing if sibling sections share a parent.
 */
export function densestParagraphContainer(rootEl: PNode): PNode | null {
  const scores = new Map<PNode, number>();
  for (const p of findAllElements(
    rootEl,
    (el) => el.tagName === 'p' || el.tagName === 'pre' || el.tagName === 'blockquote'
  )) {
    const len = collapseWs(getText(p, ' ', true)).length;
    if (len < 40) continue;
    const parent = (p as PElement).parentNode;
    if (!parent) continue;
    scores.set(parent, (scores.get(parent) ?? 0) + len);
    const grand = (parent as PElement).parentNode;
    if (grand) scores.set(grand, (scores.get(grand) ?? 0) + len / 2);
  }

  let best: PNode | null = null;
  let bestScore = 0;
  for (const [el, s] of scores.entries()) {
    if (s > bestScore) {
      best = el;
      bestScore = s;
    }
  }
  if (!best || bestScore < 200) return null;

  for (let i = 0; i < 2; i++) {
    const up: PNode | null | undefined = (best as PElement).parentNode;
    if (up && (scores.get(up) ?? 0) > bestScore * 0.6) {
      best = up;
    } else {
      break;
    }
  }
  return best;
}

/**
 * Select the primary article/main content node using semantic selectors and
 * a Readability-lite dense paragraph fallback when main/article are absent.
 */
export function pickHardenedContentRoot(doc: PNode): PNode {
  const body = findElement(doc, (el) => el.tagName === 'body') ?? doc;

  // Preserve original <main> / <article> fast path when clearly populated
  const main =
    findElement(body, (el) => el.tagName === 'main') ??
    findElement(body, (el) => getAttr(el, 'role') === 'main');
  if (main && getText(main, ' ', true).length > 200) {
    return main;
  }

  const articles = findAllElements(body, (el) => el.tagName === 'article');
  if (articles.length > 0) {
    let biggest = articles[0];
    let biggestLen = getText(biggest, ' ', true).length;
    for (let i = 1; i < articles.length; i++) {
      const len = getText(articles[i], ' ', true).length;
      if (len > biggestLen) {
        biggest = articles[i];
        biggestLen = len;
      }
    }
    if (biggestLen > 400) {
      return biggest;
    }
  }

  const bodyLen = collapseWs(getText(body, ' ', true)).length;
  for (const pred of CONTENT_ROOT_PREDICATES) {
    const matches = findAllElements(body, pred);
    let best: PElement | null = null;
    let bestLen = 0;
    for (const el of matches) {
      const len = collapseWs(getText(el, ' ', true)).length;
      if (len > bestLen) {
        best = el;
        bestLen = len;
      }
    }
    if (best && bestLen >= 200 && bestLen >= bodyLen * 0.2) {
      return best;
    }
  }

  return densestParagraphContainer(body) ?? body;
}

const FURNITURE_CLASS_SET = new Set([
  'mw-editsection',
  'reflist',
  'references',
  'mw-references-wrap',
  'navbox',
  'navbox-styles',
  'vertical-navbox',
  'infobox',
  'sidebar',
  'metadata',
  'ambox',
  'hatnote',
  'shortdescription',
  'toc',
  'mw-jump-link',
  'noprint',
  'catlinks',
  'mw-empty-elt',
  'mw-cite-backlink',
  'printfooter',
  'mw-indicators',
  'vector-header',
  'cookie-banner',
  'cookie-consent',
  'breadcrumb',
  'breadcrumbs',
  'share',
  'social-share',
  'related-posts',
  'comments',
]);

const FURNITURE_ID_SET = new Set([
  'toc',
  'siteSub',
  'contentSub',
  'mw-navigation',
  'mw-panel',
  'cookie-banner',
  'comments',
]);

/** Remove MediaWiki/comment/hidden furniture nodes while preserving <h1> subtrees. */
export function isHardenedFurniture(el: PElement): boolean {
  if (el.tagName === 'button' || el.tagName === 'select' || el.tagName === 'textarea' || el.tagName === 'input' || el.tagName === 'dialog') {
    return true;
  }
  if (hasAttr(el, 'hidden') || getAttr(el, 'aria-hidden') === 'true') {
    return true;
  }
  const role = (getAttr(el, 'role') ?? '').toLowerCase();
  if (role === 'search') return true;
  const id = getAttr(el, 'id') ?? '';
  if (id && FURNITURE_ID_SET.has(id)) return true;
  const cls = classTokens(el);
  if (el.tagName === 'sup' && cls.includes('reference')) return true;
  return cls.some((c) => FURNITURE_CLASS_SET.has(c));
}

const BOILERPLATE_HEADING_SET = new Set([
  'references',
  'notes',
  'notes and references',
  'external links',
  'see also',
  'further reading',
  'bibliography',
  'sources',
  'citations',
  'footnotes',
  'works cited',
  'explanatory notes',
  'general and cited references',
  'cited works',
  'general references',
  'reference list',
]);

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'main', 'li', 'ul', 'ol', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'blockquote',
  'pre', 'figure', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'hr',
  'address', 'details', 'summary', 'header', 'footer', 'aside', 'nav', 'center',
  'form', 'fieldset', 'legend',
]);

const CITATION_RE =
  /\[(?:\d+|[a-z]|[ivxlc]+|note \d+|nb \d+|citation needed|edit|clarification needed|when\?|who\?|which\?|according to whom\?|dubious(?: [–-] discuss)?|verification needed|better source needed)\]/gi;

/**
 * Walk clean content root into typed OnPageBlock records (heading, para, list, cell),
 * stripping MediaWiki citation markers like [1] or [edit].
 */
export function collectContentBlocks(rootEl: PNode): OnPageBlock[] {
  const blocks: OnPageBlock[] = [];
  let buf = '';
  let bufType: OnPageBlock['type'] = 'para';
  let bufLevel = 0;

  let skipHeadingLevel = 0;

  const flush = () => {
    const text = collapseWs(buf.replace(CITATION_RE, ' '));
    buf = '';
    if (!text || !/[\p{L}\p{N}]/u.test(text)) return;
    if (bufType === 'heading' && bufLevel >= 2 && bufLevel <= 4) {
      const cleanLabel = text.toLowerCase().replace(/\s*\[edit\]$/, '');
      if (BOILERPLATE_HEADING_SET.has(cleanLabel)) {
        skipHeadingLevel = bufLevel;
        return;
      }
      if (skipHeadingLevel && bufLevel <= skipHeadingLevel) {
        skipHeadingLevel = 0;
      }
    }
    if (skipHeadingLevel) return;
    blocks.push({ type: bufType, level: bufLevel, text });
  };

  const walk = (
    node: PNode,
    ctxType: OnPageBlock['type'],
    ctxLevel: number
  ) => {
    if (!isParent(node)) return;
    for (const child of node.childNodes) {
      if (isText(child)) {
        if (!buf.trim()) {
          bufType = ctxType;
          bufLevel = ctxLevel;
        }
        buf += child.value;
      } else if (isElement(child)) {
        const tag = child.tagName.toLowerCase();
        if (NON_VISIBLE_STRING_PARENTS.has(tag) || SKIP_TAGS.has(tag)) continue;
        if (tag === 'br' || tag === 'hr') {
          flush();
          continue;
        }
        if (!BLOCK_TAGS.has(tag)) {
          walk(child, ctxType, ctxLevel);
          continue;
        }
        flush();
        let nextType = ctxType;
        let nextLevel = ctxLevel;
        if (/^h[1-6]$/.test(tag)) {
          nextType = 'heading';
          nextLevel = Number(tag[1]);
        } else if (tag === 'li' || tag === 'dt' || tag === 'dd') {
          nextType = 'list';
        } else if (tag === 'td' || tag === 'th' || tag === 'caption') {
          nextType = 'cell';
        } else if (
          ctxType !== 'list' &&
          ctxType !== 'cell' &&
          ctxType !== 'heading'
        ) {
          nextType = 'para';
        }
        walk(child, nextType, nextLevel);
        flush();
      }
    }
  };

  walk(rootEl, 'para', 0);
  flush();
  return blocks;
}

export function collectRootLinks(
  rootEl: PNode,
  url: string | null
): OnPageLinkSummary {
  const base = url || PLACEHOLDER_BASE;
  const parsedBase = safeUrl(base) ?? new URL(PLACEHOLDER_BASE);
  const pageHost = hostKey(parsedBase.hostname);
  const out: OnPageLinkSummary = {
    total: 0,
    internal: 0,
    external: 0,
    nofollow: 0,
    empty: 0,
    generic: [],
  };

  for (const a of findAllElements(
    rootEl,
    (el) => el.tagName === 'a' && hasAttr(el, 'href')
  )) {
    const href = (getAttr(a, 'href') ?? '').trim();
    if (
      !href ||
      href[0] === '#' ||
      /^(javascript|mailto|tel|sms|data):/i.test(href)
    ) {
      continue;
    }
    out.total += 1;
    const u = safeUrl(href, base);
    if (u && hostKey(u.hostname) === pageHost) out.internal += 1;
    else out.external += 1;

    if (/\bnofollow\b/i.test(getAttr(a, 'rel') ?? '')) {
      out.nofollow += 1;
    }
    const img = findElement(a, (el) => el.tagName === 'img' && hasAttr(el, 'alt'));
    const text =
      collapseWs(getText(a, ' ', true)) ||
      collapseWs(getAttr(a, 'aria-label')) ||
      (img ? collapseWs(getAttr(img, 'alt')) : '');
    if (!text) {
      out.empty += 1;
    } else if (
      GENERIC_ANCHORS.has(text.toLowerCase().replace(/[\s.…!:»›→>]+$/, ''))
    ) {
      out.generic.push(text);
    }
  }
  return out;
}
