/**
 * Pure algorithmic helpers ported cleanly from alaric-visi/jina-ai-fetch-website:
 * - Myers line/word diff with collapsible context rows
 * - Stored UTF-8 ZIP archive writer (CRC-32)
 * - Batch URL / sitemap XML extractor
 * - Extraction quality diagnostics (bot walls, low yield, nav-heavy ratio)
 */

import type { JinaExtractResult } from './jina-service';

// ---------------------------------------------------------------------------
// Myers Diff (line + word level)
// ---------------------------------------------------------------------------

export interface WordDiffPart {
  changed: boolean;
  text: string;
}

export interface DiffRow {
  type: 'equal' | 'delete' | 'insert' | 'skip';
  oldNo: number | null;
  newNo: number | null;
  text: string;
  parts?: WordDiffPart[] | null;
  count?: number;
  key?: string;
}

interface DiffOp {
  type: 'equal' | 'delete' | 'insert';
  items: string[];
}

function groupOps(flat: Array<{ type: 'equal' | 'delete' | 'insert'; item: string }>): DiffOp[] {
  const ops: DiffOp[] = [];
  for (const entry of flat) {
    const last = ops[ops.length - 1];
    if (last && last.type === entry.type) last.items.push(entry.item);
    else ops.push({ type: entry.type, items: [entry.item] });
  }
  return ops;
}

function backtrack(trace: Int32Array[], a: string[], b: string[], dEnd: number): DiffOp[] {
  let x = a.length;
  let y = b.length;
  const flat: Array<{ type: 'equal' | 'delete' | 'insert'; item: string }> = [];
  for (let d = dEnd; d > 0; d--) {
    const prev = trace[d - 1];
    const at = (k: number) => prev[k + d - 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      flat.push({ type: 'equal', item: a[x - 1] });
      x--;
      y--;
    }
    if (x === prevX) {
      flat.push({ type: 'insert', item: b[y - 1] });
      y--;
    } else {
      flat.push({ type: 'delete', item: a[x - 1] });
      x--;
    }
  }
  while (x > 0 && y > 0) {
    flat.push({ type: 'equal', item: a[x - 1] });
    x--;
    y--;
  }
  return groupOps(flat.reverse());
}

function myers(a: string[], b: string[], maxEdits: number): DiffOp[] | null {
  const n = a.length;
  const m = b.length;
  if (!n && !m) return [];
  if (!n) return [{ type: 'insert', items: b.slice() }];
  if (!m) return [{ type: 'delete', items: a.slice() }];

  const limit = Math.min(n + m, maxEdits);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= limit; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        trace.push(v.slice(offset - d, offset + d + 1));
        return backtrack(trace, a, b, d);
      }
    }
    trace.push(v.slice(offset - d, offset + d + 1));
  }
  return null;
}

export function diffSequences(a: string[], b: string[], maxEdits = 2000): DiffOp[] | null {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const core = myers(a.slice(start, endA), b.slice(start, endB), maxEdits);
  if (core === null) return null;
  const flat: Array<{ type: 'equal' | 'delete' | 'insert'; item: string }> = [];
  for (let i = 0; i < start; i++) flat.push({ type: 'equal', item: a[i] });
  for (const op of core) for (const item of op.items) flat.push({ type: op.type, item });
  for (let i = endA; i < a.length; i++) flat.push({ type: 'equal', item: a[i] });
  return groupOps(flat);
}

function diffWords(oldLine: string, newLine: string): { oldParts: WordDiffPart[]; newParts: WordDiffPart[] } | null {
  const ops = diffSequences(
    oldLine.match(/\s+|[^\s]+/g) || [],
    newLine.match(/\s+|[^\s]+/g) || [],
    400
  );
  if (!ops) return null;
  let same = 0;
  for (const op of ops) {
    if (op.type === 'equal') same += op.items.join('').trim().length;
  }
  const longest = Math.max(oldLine.trim().length, newLine.trim().length, 1);
  if (same / longest < 0.3) return null;
  const oldParts: WordDiffPart[] = [];
  const newParts: WordDiffPart[] = [];
  for (const op of ops) {
    const text = op.items.join('');
    if (op.type !== 'insert') oldParts.push({ changed: op.type === 'delete', text });
    if (op.type !== 'delete') newParts.push({ changed: op.type === 'insert', text });
  }
  return { oldParts, newParts };
}

export function diffLines(
  oldText: string,
  newText: string,
  maxEdits = 2000
): { tooLarge: boolean; rows: DiffRow[]; added: number; removed: number } {
  const ops = diffSequences(oldText.split('\n'), newText.split('\n'), maxEdits);
  if (!ops) return { tooLarge: true, rows: [], added: 0, removed: 0 };

  const rows: DiffRow[] = [];
  let oldNo = 1;
  let newNo = 1;
  let added = 0;
  let removed = 0;

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.type === 'equal') {
      for (const text of op.items) {
        rows.push({ type: 'equal', oldNo: oldNo++, newNo: newNo++, text });
      }
    } else if (op.type === 'delete' && ops[i + 1]?.type === 'insert') {
      const ins = ops[i + 1];
      const pairs = Math.min(op.items.length, ins.items.length);
      const details = Array.from({ length: pairs }, (_, p) => diffWords(op.items[p], ins.items[p]));
      op.items.forEach((text, p) =>
        rows.push({ type: 'delete', oldNo: oldNo++, newNo: null, text, parts: details[p]?.oldParts ?? null })
      );
      ins.items.forEach((text, p) =>
        rows.push({ type: 'insert', oldNo: null, newNo: newNo++, text, parts: details[p]?.newParts ?? null })
      );
      removed += op.items.length;
      added += ins.items.length;
      i++;
    } else if (op.type === 'delete') {
      for (const text of op.items) {
        rows.push({ type: 'delete', oldNo: oldNo++, newNo: null, text, parts: null });
      }
      removed += op.items.length;
    } else {
      for (const text of op.items) {
        rows.push({ type: 'insert', oldNo: null, newNo: newNo++, text, parts: null });
      }
      added += op.items.length;
    }
  }

  return { tooLarge: false, rows, added, removed };
}

export function collapseRows(rows: DiffRow[], context = 3): DiffRow[] {
  const out: DiffRow[] = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type !== 'equal') {
      out.push(rows[i]);
      i++;
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j].type === 'equal') j++;
    const runLen = j - i;
    const keepStart = i === 0 ? 0 : context;
    const keepEnd = j === rows.length ? 0 : context;
    if (runLen > keepStart + keepEnd + 1) {
      for (let k = i; k < i + keepStart; k++) out.push(rows[k]);
      out.push({
        type: 'skip',
        oldNo: null,
        newNo: null,
        text: '',
        count: runLen - keepStart - keepEnd,
        key: String(rows[i].oldNo),
      });
      for (let k = j - keepEnd; k < j; k++) out.push(rows[k]);
    } else {
      for (let k = i; k < j; k++) out.push(rows[k]);
    }
    i = j;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Minimal stored ZIP writer (UTF-8 filenames + CRC-32)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function createZip(files: Array<{ name: string; data: string | Uint8Array }>, date = new Date()): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const seen = new Map<string, number>();
  const deduped = files.map((file) => {
    let name = file.name;
    if (seen.has(name)) {
      const next = (seen.get(name) || 1) + 1;
      seen.set(file.name, next);
      const dot = name.lastIndexOf('.');
      name = dot > 0 ? `${name.slice(0, dot)}-${next}${name.slice(dot)}` : `${name}-${next}`;
    } else {
      seen.set(name, 1);
    }
    return { name, data: typeof file.data === 'string' ? encoder.encode(file.data) : file.data };
  });

  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)) & 0xffff;
  const day = (((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const file of deduped) {
    const nameBytes = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, day, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  const centralSize = central.reduce((sum, p) => sum + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, deduped.length, true);
  end.setUint16(10, deduped.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, p) => sum + p.length, 0));
  let pos = 0;
  for (const part of all) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Batch URL / sitemap XML extraction
// ---------------------------------------------------------------------------

function decodeXml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function cleanUrl(raw: string): string {
  let url = raw.trim().replace(/[),.;:!?'"\]>]+$/, '');
  if (/\([^)]*$/.test(url) && raw.trim().slice(url.length).startsWith(')')) url += ')';
  return url;
}

export function extractBatchUrls(text: string, maxUrls = 100): {
  urls: string[];
  duplicates: number;
  invalid: number;
  fromSitemap: boolean;
} {
  const candidates: string[] = [];
  const locs = [...text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => decodeXml(m[1]));
  if (locs.length) {
    candidates.push(...locs);
  } else {
    for (const line of text.split(/\r?\n/)) {
      const found = line.match(/https?:\/\/[^\s<>"'`]+/gi);
      if (found) candidates.push(...found.map(cleanUrl));
      else if (/^\s*[\w-]+(\.[\w-]+)+(\/\S*)?\s*$/.test(line)) candidates.push(`https://${line.trim()}`);
    }
  }

  const urls: string[] = [];
  let duplicates = 0;
  let invalid = 0;
  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        invalid++;
        continue;
      }
      if (urls.includes(parsed.href)) {
        duplicates++;
      } else if (urls.length < maxUrls) {
        urls.push(parsed.href);
      }
    } catch {
      invalid++;
    }
  }
  return { urls, duplicates, invalid, fromSitemap: locs.length > 0 };
}

// ---------------------------------------------------------------------------
// Extraction quality diagnostics
// ---------------------------------------------------------------------------

export interface JinaQualityIssue {
  id: 'bot_wall' | 'low_yield' | 'nav_heavy';
  title: string;
  detail: string;
  action?: 'strip_nav' | 'bypass_cache';
  actionLabel?: string;
}

const BOT_WALL_PATTERN =
  /\b(cloudflare|just a moment|verify you are human|captcha|recaptcha|access denied|attention required|checking your browser|enable javascript and cookies)\b/i;

export function analyseJinaQuality(res: JinaExtractResult): JinaQualityIssue[] {
  const issues: JinaQualityIssue[] = [];
  const text = res.content || '';
  const words = text.trim().split(/\s+/).filter(Boolean).length;

  if (words < 500 && BOT_WALL_PATTERN.test(text.slice(0, 4000))) {
    issues.push({
      id: 'bot_wall',
      title: 'Possible bot check or access block',
      detail: 'The extracted text contains challenge/access-denied phrasing. Try retrying with Bypass Cache or the Browser (JS) engine.',
      action: 'bypass_cache',
      actionLabel: 'Retry without cache',
    });
  }

  if (words < 80) {
    issues.push({
      id: 'low_yield',
      title: `Low content yield (${words} words)`,
      detail: 'Very little text was returned. Clear narrow CSS target selectors or specify a Wait-for selector for dynamic pages.',
    });
  } else if (res.format === 'markdown') {
    const linkMatches = [...text.matchAll(/\[([^\]]+)\]\([^)]+\)/g)];
    const linkChars = linkMatches.reduce((sum, m) => sum + (m[1]?.length || 0), 0);
    const ratio = text.length > 0 ? linkChars / text.length : 0;
    if (ratio > 0.55) {
      issues.push({
        id: 'nav_heavy',
        title: `Navigation-heavy extraction (${Math.round(ratio * 100)}% link text)`,
        detail: 'More than half of the Markdown consists of hyperlinks. Remove layout chrome for cleaner LLM context.',
        action: 'strip_nav',
        actionLabel: 'Retry removing nav/header/footer/aside',
      });
    }
  }

  return issues;
}
