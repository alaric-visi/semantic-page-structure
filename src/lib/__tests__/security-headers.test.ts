import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from '../security-headers';

const root = new URL('../../../', import.meta.url);

/** Reads the `[headers.values]` key = "value" lines from netlify.toml. */
function netlifyHeaderValues(): Record<string, string> {
  const toml = readFileSync(new URL('netlify.toml', root), 'utf8');
  const section = toml.split('[headers.values]')[1] ?? '';
  return Object.fromEntries(
    [...section.matchAll(/^\s*([A-Za-z-]+)\s*=\s*"(.*)"\s*$/gm)].map((m) => [m[1], m[2]])
  );
}

describe('security headers', () => {
  it('netlify.toml sends exactly the same headers as the Node and Vite servers', () => {
    expect(netlifyHeaderValues()).toEqual(SECURITY_HEADERS);
  });

  it('CSP forbids inline and third-party script and limits fetches to our origin', () => {
    const directives = Object.fromEntries(
      CONTENT_SECURITY_POLICY.split('; ').map((d) => {
        const [name, ...values] = d.split(' ');
        return [name, values];
      })
    );
    expect(directives['script-src']).toEqual(["'self'"]);
    // Only our own API, plus Google PageSpeed (Lighthouse runs from the browser).
    expect(directives['connect-src']).toEqual(["'self'", 'https://www.googleapis.com']);
    expect(directives['object-src']).toEqual(["'none'"]);
  });

  it('index.html has no inline event handlers or inline executable scripts', () => {
    const html = readFileSync(new URL('index.html', root), 'utf8');
    expect(html).not.toMatch(/\son[a-z]+\s*=\s*["']/i);
    const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/gi)].map((m) => m[1]);
    for (const attrs of inlineScripts) {
      expect(attrs).toMatch(/type="application\/ld\+json"/);
    }
  });
});
