/**
 * Response headers for every page and API response. Applied by server.mjs and
 * the Vite dev/preview servers; netlify.toml repeats them (TOML cannot import
 * code) and security-headers.test.ts keeps the two in sync.
 */

/**
 * - Scripts: only our own bundle. No inline script or eval, so injected markup
 *   cannot run code.
 * - Styles: inline style attributes are used throughout the rendered views,
 *   hence 'unsafe-inline' for styles only. Google Fonts CSS and font files.
 * - connect-src 'self': the browser only talks to our own /api routes. All
 *   third-party APIs are called server-side.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
