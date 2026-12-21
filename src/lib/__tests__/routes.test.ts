import { describe, expect, it } from 'vitest';
import {
  buildRouteUrl,
  pathToRoute,
  resolveInitialRoute,
  ROUTE_PATHS,
  routeToPath,
} from '../routes';
import type { NavRoute } from '../../studio/context';

describe('tool URL routing (routes.ts)', () => {
  it('maps every NavRoute to a unique path and round-trips cleanly', () => {
    const entries = Object.entries(ROUTE_PATHS) as Array<[NavRoute, string]>;
    const uniquePaths = new Set(entries.map(([, p]) => p));
    expect(uniquePaths.size).toBe(entries.length);

    for (const [route, path] of entries) {
      expect(routeToPath(route)).toBe(path);
      expect(pathToRoute(path)).toBe(route);
      expect(pathToRoute(`${path}/`)).toBe(route);
    }
  });

  it('resolves clean paths, legacy ?nav= params and legacy hashes', () => {
    expect(
      resolveInitialRoute({ pathname: '/research/llm-search', search: '?demo=1', hash: '' })
    ).toBe('research');
    expect(
      resolveInitialRoute({ pathname: '/research/intent-classifier', search: '', hash: '' })
    ).toBe('classifier');
    expect(
      resolveInitialRoute({ pathname: '/methodology', search: '', hash: '' })
    ).toBe('methodology');
    expect(
      resolveInitialRoute({ pathname: '/integrations', search: '', hash: '' })
    ).toBe('keys');
    expect(
      resolveInitialRoute({ pathname: '/', search: '?nav=lighthouse&test=1', hash: '' })
    ).toBe('lighthouse');
    expect(
      resolveInitialRoute({ pathname: '/', search: '', hash: '#api-keys' })
    ).toBe('keys');
    expect(
      resolveInitialRoute({ pathname: '/', search: '', hash: '#about-semantic-page-structure' })
    ).toBe('methodology');
  });

  it('builds canonical History API URLs while stripping legacy nav query param', () => {
    expect(buildRouteUrl('research', '?nav=research&demo=1')).toBe('/research/llm-search?demo=1');
    expect(buildRouteUrl('methodology', '?nav=methodology')).toBe('/methodology');
    expect(buildRouteUrl('analyze', '')).toBe('/');
  });
});
