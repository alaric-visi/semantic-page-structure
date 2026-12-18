import { lookup } from 'node:dns/promises';
import type { LookupAddress, LookupOptions } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { Readable } from 'node:stream';
import zlib from 'node:zlib';
import type { OnPageHttpTelemetry, OnPageRedirectHop } from './types';
import { UA } from './vocab';

export class FetchError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FetchError';
    this.statusCode = statusCode;
  }
}

const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_PORTS = new Set(['', '80', '443']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const BLOCKED_RANGES = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  BLOCKED_RANGES.addSubnet(address, prefix, 'ipv4');
}

for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  BLOCKED_RANGES.addSubnet(address, prefix, 'ipv6');
}

function unwrapMappedIPv4(ip: string): string | undefined {
  const m = /^::ffff:(.+)$/i.exec(ip);
  if (!m) return undefined;
  if (net.isIPv4(m[1])) return m[1];
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(m[1]);
  if (!hex) return undefined;
  const hi = parseInt(hex[1], 16);
  const lo = parseInt(hex[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

export function isPublicIp(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, '');
  const v4 = net.isIPv4(bare) ? bare : unwrapMappedIPv4(bare);
  if (v4) {
    return !BLOCKED_RANGES.check(v4, 'ipv4');
  }
  if (net.isIPv6(bare)) {
    return !BLOCKED_RANGES.check(bare, 'ipv6');
  }
  return false;
}

type ResolveHost = (
  host: string
) => Promise<Array<{ address: string; family: number }>>;

const defaultResolveHost: ResolveHost = (h) =>
  lookup(h, { all: true, verbatim: true });

/**
 * Validates URL syntax, scheme, credentials, port, hostname, and resolved IP addresses.
 */
export async function validateSafeUrl(
  rawUrl: string,
  resolveHost: ResolveHost = defaultResolveHost
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new FetchError('Only valid http(s) URLs are supported.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new FetchError('Only http(s) URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new FetchError('URLs with embedded credentials are not allowed.');
  }

  if (!ALLOWED_PORTS.has(parsed.port)) {
    throw new FetchError('Only standard ports (80 and 443) are allowed.');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) {
    throw new FetchError('Invalid hostname.');
  }

  if (net.isIP(host)) {
    if (!isPublicIp(host)) {
      throw new FetchError(
        'Refusing to fetch private, loopback, or reserved network addresses.',
        403
      );
    }
    return parsed;
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !host.includes('.')
  ) {
    throw new FetchError(
      'Refusing to fetch private, local, or internal hostnames.',
      403
    );
  }

  // Reject numeric-only or hex/octal-like host labels that failed normalization
  if (/^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+))*$/i.test(host)) {
    throw new FetchError(
      'Refusing to fetch numeric or obfuscated IP literals.',
      403
    );
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await resolveHost(host);
  } catch {
    throw new FetchError(`Could not resolve hostname: ${host}`);
  }

  if (!addresses.length || addresses.some((a) => !isPublicIp(a.address))) {
    throw new FetchError(
      'Hostname resolves to a private, loopback, or reserved IP address.',
      403
    );
  }

  return parsed;
}

const PASSED_HTTP_HEADERS = [
  'content-type',
  'content-encoding',
  'content-language',
  'content-length',
  'cache-control',
  'last-modified',
  'etag',
  'x-robots-tag',
  'link',
  'strict-transport-security',
  'server',
  'vary',
  'age',
] as const;

function pickHttpHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of PASSED_HTTP_HEADERS) {
    const val = headers.get(key);
    if (val !== null) {
      out[key] = val;
    }
  }
  return out;
}

function decodeHtmlBytes(
  bytes: Uint8Array,
  contentType: string
): { text: string; charset: string } {
  let charset = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType)?.[1];
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    charset = 'utf-8';
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    charset = 'utf-16le';
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    charset = 'utf-16be';
  }
  if (!charset) {
    const headAscii = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
    charset =
      /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(headAscii)?.[1] ??
      /<meta[^>]+content\s*=\s*["'][^"']*charset=([\w.:-]+)/i.exec(
        headAscii
      )?.[1];
  }
  let encoding = (charset || 'utf-8').toLowerCase();
  try {
    return { text: new TextDecoder(encoding).decode(bytes), charset: encoding };
  } catch {
    encoding = 'utf-8';
    return { text: new TextDecoder('utf-8').decode(bytes), charset: encoding };
  }
}

/** Detect common WAF / anti-bot interstitial pages returned with HTTP 200. */
export function looksBlockedHtml(html: string): boolean {
  const head = String(html).slice(0, 8000).toLowerCase();
  const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  if (
    /^(just a moment|attention required|access denied|are you a robot|security check|one more step|please verify|request blocked|403 forbidden|captcha|ddos-guard|checking your browser|verifying you are human)/.test(
      title
    )
  ) {
    return true;
  }
  return /cf-browser-verification|_cf_chl_opt|id="px-captcha"|ddos-guard/.test(
    String(html).slice(0, 40000).toLowerCase()
  );
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

export class BlockedAddressError extends Error {
  public readonly code = 'EBLOCKEDADDRESS';
  constructor() {
    super('Hostname resolves to a private, loopback, or reserved IP address.');
    this.name = 'BlockedAddressError';
  }
}

/**
 * DNS lookup used for the actual socket connection. It re-checks every
 * resolved address at connect time, so a hostname that passed
 * validateSafeUrl cannot be re-pointed at an internal IP between the check
 * and the request (DNS rebinding).
 */
export function createPinnedLookup(resolveHost: ResolveHost = defaultResolveHost) {
  return (
    hostname: string,
    options: LookupOptions,
    callback: LookupCallback
  ): void => {
    resolveHost(hostname).then(
      (addresses) => {
        if (!addresses.length || addresses.some((a) => !isPublicIp(a.address))) {
          callback(new BlockedAddressError(), '', 0);
          return;
        }
        const wanted =
          options.family === 4 || options.family === 'IPv4'
            ? 4
            : options.family === 6 || options.family === 'IPv6'
              ? 6
              : 0;
        const usable = wanted
          ? addresses.filter((a) => a.family === wanted)
          : addresses;
        if (!usable.length) {
          const err: NodeJS.ErrnoException = new Error(
            `No IPv${wanted} address for ${hostname}`
          );
          err.code = 'ENOTFOUND';
          callback(err, '', 0);
          return;
        }
        if (options.all) {
          callback(null, usable);
        } else {
          callback(null, usable[0].address, usable[0].family);
        }
      },
      (err) => callback(err, '', 0)
    );
  };
}

const pinnedLookup = createPinnedLookup();

interface PinnedResponse {
  status: number;
  statusText: string;
  headers: Headers;
  body: Uint8Array<ArrayBuffer>;
  transferBytes: number;
  ttfbMs: number;
}

/**
 * Single HTTP(S) request (no redirects followed) whose socket can only
 * connect to public IPs, with an overall timeout, streaming gzip/br/deflate
 * decompression, and both transfer and decompressed response size caps.
 */
export function pinnedRequest(
  url: URL,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
    lookupFn?: ReturnType<typeof createPinnedLookup>;
  } = {}
): Promise<PinnedResponse> {
  const timeoutMs = init.timeoutMs ?? TIMEOUT_MS;
  const maxBytes = init.maxBytes ?? MAX_BYTES;
  const transport = url.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const started = Date.now();
    let settled = false;
    let activeStream: Readable | null = null;
    const finish = (err: Error | null, value?: PinnedResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        if (activeStream && typeof activeStream.destroy === 'function') {
          activeStream.destroy();
        }
        req.destroy();
        reject(err);
      } else {
        resolve(value!);
      }
    };

    const req = transport.request(
      url,
      {
        method: init.method ?? 'GET',
        headers: init.headers,
        lookup: init.lookupFn ?? pinnedLookup,
      },
      (res) => {
        const ttfbMs = Date.now() - started;
        const headers = new Headers();
        for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
          headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
        }
        if (Number(headers.get('content-length') ?? '0') > maxBytes) {
          finish(
            new FetchError(
              `Response exceeds the ${maxBytes / 1024 / 1024} MB size limit.`,
              413
            )
          );
          return;
        }

        let transferBytes = 0;
        res.on('data', (chunk: Buffer) => {
          transferBytes += chunk.byteLength;
          if (transferBytes > maxBytes) {
            finish(
              new FetchError(
                `Response exceeds the ${maxBytes / 1024 / 1024} MB size limit.`,
                413
              )
            );
          }
        });

        let stream: Readable = res;
        const encoding = (headers.get('content-encoding') ?? '')
          .trim()
          .toLowerCase();
        if (!REDIRECT_STATUSES.has(res.statusCode ?? 0)) {
          if (encoding === 'gzip' || encoding === 'x-gzip') {
            stream = res.pipe(zlib.createGunzip());
          } else if (encoding === 'br') {
            stream = res.pipe(zlib.createBrotliDecompress());
          } else if (encoding === 'deflate') {
            stream = res.pipe(zlib.createInflate());
          }
        }
        activeStream = stream;

        const chunks: Buffer[] = [];
        let total = 0;
        stream.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            finish(
              new FetchError(
                `Response exceeds the ${maxBytes / 1024 / 1024} MB size limit.`,
                413
              )
            );
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () =>
          finish(null, {
            status: res.statusCode ?? 0,
            statusText: res.statusMessage ?? (http.STATUS_CODES[res.statusCode ?? 0] || ''),
            headers,
            body: new Uint8Array(Buffer.concat(chunks)),
            transferBytes,
            ttfbMs,
          })
        );
        stream.on('error', (err) => finish(err));
        if (stream !== res) {
          res.on('error', (err) => finish(err));
        }
      }
    );

    const timer = setTimeout(
      () => finish(new FetchError(`Request timed out after ${timeoutMs / 1000}s.`, 504)),
      timeoutMs
    );

    req.on('error', (err) => {
      finish(
        err instanceof BlockedAddressError
          ? new FetchError(err.message, 403)
          : err
      );
    });
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}

export async function safeFetch(
  rawUrl: string
): Promise<{
  html: string;
  finalUrl: string;
  status: number;
  http: OnPageHttpTelemetry;
}> {
  const started = Date.now();
  let currentUrl = await validateSafeUrl(rawUrl);
  const redirects: OnPageRedirectHop[] = [];

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: PinnedResponse;
    try {
      res = await pinnedRequest(currentUrl, {
        method: 'GET',
        headers: {
          'User-Agent': UA,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,en;q=0.9',
          'Accept-Encoding': 'gzip, deflate, br',
        },
      });
    } catch (err) {
      if (err instanceof FetchError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      throw new FetchError(`Could not fetch the page: ${msg}`, 502);
    }

    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get('location');
      if (!location) {
        throw new FetchError(
          `Redirect response (${res.status}) missing Location header.`,
          502
        );
      }
      if (hop === MAX_REDIRECTS) {
        throw new FetchError(`Too many redirects (>${MAX_REDIRECTS}).`, 400);
      }
      redirects.push({ url: currentUrl.href, status: res.status });
      currentUrl = await validateSafeUrl(new URL(location, currentUrl).href);
      continue;
    }

    const ctype = (res.headers.get('content-type') ?? '').toLowerCase();
    if (res.status >= 400) {
      throw new FetchError(
        `The server responded with HTTP ${res.status}. If the site blocks scrapers, paste the page HTML instead.`,
        400
      );
    }
    if (ctype && !ctype.includes('html') && !ctype.includes('xml')) {
      throw new FetchError(
        `URL did not return HTML (content-type: ${ctype}).`,
        400
      );
    }

    const { text, charset } = decodeHtmlBytes(res.body, ctype);
    if (looksBlockedHtml(text)) {
      throw new FetchError(
        'The target site returned a bot-check or CAPTCHA challenge page. Copy outerHTML from DevTools and paste HTML instead.',
        403
      );
    }

    return {
      html: text,
      finalUrl: currentUrl.href,
      status: res.status,
      http: {
        status: res.status,
        statusText: res.statusText,
        requestedUrl: rawUrl,
        finalUrl: currentUrl.href,
        redirects,
        headers: pickHttpHeaders(res.headers),
        timing: {
          ttfbMs: res.ttfbMs,
          totalMs: Date.now() - started,
        },
        bytes: res.body.byteLength,
        transferBytes: res.transferBytes,
        charset,
        truncated: false,
      },
    };
  }

  throw new FetchError(`Too many redirects (>${MAX_REDIRECTS}).`, 400);
}

const API_MAX_BYTES = 1024 * 1024; // 1 MB
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

/**
 * fetch()-compatible call for user-supplied API endpoints. The URL must pass
 * validateSafeUrl, the socket is pinned to public IPs, and redirects are
 * refused rather than followed.
 */
export async function safeApiFetch(
  rawUrl: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<Response> {
  const url = await validateSafeUrl(rawUrl);
  const res = await pinnedRequest(url, { ...init, maxBytes: API_MAX_BYTES });
  if (REDIRECT_STATUSES.has(res.status)) {
    throw new FetchError('Custom API endpoints must not redirect.', 502);
  }
  return new Response(NULL_BODY_STATUSES.has(res.status) ? null : res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}
