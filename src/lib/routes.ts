/**
 * Canonical path-based URLs for every Semantic Page Structure tool.
 * Keeps History API navigation, deep links and legacy query/hash URLs in sync.
 */
import type { NavRoute } from '../studio/context';

export const ROUTE_PATHS: Record<NavRoute, string> = {
  analyze: '/',
  overview: '/overview',
  onpage: '/on-page-analysis',
  graph: '/knowledge-graph',
  data: '/keywords',
  ux: '/ux-report',
  lighthouse: '/lighthouse',
  datalayer: '/datalayer',
  text: '/text-outline',
  report: '/audit-report',
  research: '/research/llm-search',
  classifier: '/research/intent-classifier',
  editor: '/writing/markdown-editor',
  keys: '/integrations',
  methodology: '/methodology',
};

const PATH_TO_ROUTE: Record<string, NavRoute> = {
  '/': 'analyze',
  '/new-analysis': 'analyze',
  '/analyze': 'analyze',
  '/overview': 'overview',
  '/on-page-analysis': 'onpage',
  '/onpage': 'onpage',
  '/knowledge-graph': 'graph',
  '/graph': 'graph',
  '/keywords': 'data',
  '/data': 'data',
  '/ux-report': 'ux',
  '/crux': 'ux',
  '/ux': 'ux',
  '/lighthouse': 'lighthouse',
  '/datalayer': 'datalayer',
  '/data-layer': 'datalayer',
  '/text-outline': 'text',
  '/text': 'text',
  '/audit-report': 'report',
  '/report': 'report',
  '/research/llm-search': 'research',
  '/llm-search': 'research',
  '/research': 'research',
  '/research/intent-classifier': 'classifier',
  '/intent-classifier': 'classifier',
  '/classifier': 'classifier',
  '/writing/markdown-editor': 'editor',
  '/markdown-editor': 'editor',
  '/writing': 'editor',
  '/editor': 'editor',
  '/integrations': 'keys',
  '/api-keys': 'keys',
  '/keys': 'keys',
  '/methodology': 'methodology',
};

const VALID_ROUTES = new Set<string>(Object.keys(ROUTE_PATHS));

export function isNavRoute(value: string | null | undefined): value is NavRoute {
  return Boolean(value && VALID_ROUTES.has(value));
}

export function routeToPath(route: NavRoute): string {
  return ROUTE_PATHS[route] || '/';
}

export function pathToRoute(pathname: string): NavRoute | null {
  const clean = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return PATH_TO_ROUTE[clean] ?? null;
}

/**
 * Resolves the initial route from a URL-like object.
 * Precedence: explicit ?nav= query param -> clean pathname -> legacy hash.
 */
export function resolveInitialRoute(loc: {
  pathname: string;
  search: string;
  hash: string;
}): NavRoute | null {
  const params = new URLSearchParams(loc.search || '');
  const navParam = params.get('nav');
  if (isNavRoute(navParam)) return navParam;

  const fromPath = pathToRoute(loc.pathname || '/');
  if (fromPath && fromPath !== 'analyze') return fromPath;

  if (loc.hash === '#api-keys') return 'keys';
  if (loc.hash === '#about-semantic-page-structure') return 'methodology';

  return fromPath;
}

/**
 * Builds the canonical URL string (pathname + search without legacy `nav` param)
 * for History API `pushState` / `replaceState`.
 */
export function buildRouteUrl(route: NavRoute, currentSearch: string): string {
  const path = routeToPath(route);
  const params = new URLSearchParams(currentSearch || '');
  params.delete('nav');
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
