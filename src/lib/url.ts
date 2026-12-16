/** URL helpers shared by the browser views and the server handlers. */

const HTTP_SCHEME = /^https?:\/\//i;

/** True when the string starts with http:// or https:// (case-insensitive). */
export function isHttpUrl(value: string | null | undefined): value is string {
  return typeof value === 'string' && HTTP_SCHEME.test(value);
}

/** Trims the input and adds https:// when the user typed a bare host. Empty stays empty. */
export function withHttpsScheme(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return HTTP_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
}
