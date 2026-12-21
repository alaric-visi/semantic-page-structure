/**
 * Pure Markdown Editor & Document Studio helpers adapted from
 * https://github.com/alaric-visi/markdown-text-editor:
 * - XSS-safe GFM Markdown-to-HTML renderer (headings, tables, task lists, code blocks)
 * - Outline extraction & document telemetry (words, reading time, tokens)
 * - Code-fence-safe Cleanup & AI Prep transforms
 * - HTML & CSV/TSV to Markdown converters
 * - Self-contained Markdown-to-HTML exporter with 5 code themes & Custom CSS presets
 * - Local-first document library & version snapshots
 */

import { escHtml } from './html';
import { isHttpUrl } from './url';

export interface MarkdownOutlineItem {
  level: number;
  text: string;
  slug: string;
  line: number;
}

export interface MarkdownStats {
  words: number;
  chars: number;
  lines: number;
  headings: number;
  readingMinutes: number;
  estTokens: number;
}

export type MarkdownCleanupOp =
  | 'strip_images'
  | 'strip_links'
  | 'strip_emphasis'
  | 'normalise_headings'
  | 'collapse_blanks';

export type HtmlExportTheme = 'dark' | 'light' | 'none';
export type HtmlCodeTheme = 'one-dark' | 'dracula' | 'github-light' | 'nord' | 'synthwave84';

export interface HtmlExportOptions {
  mode: 'full' | 'fragment';
  baseTheme: HtmlExportTheme;
  codeTheme: HtmlCodeTheme;
  lineNumbers: boolean;
  customCss: string;
  title?: string;
}

export interface MarkdownSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  content: string;
}

export interface MarkdownDoc {
  id: string;
  name: string;
  content: string;
  updatedAt: string;
  snapshots: MarkdownSnapshot[];
}

export const CUSTOM_CSS_PRESETS: Record<string, { label: string; css: string }> = {
  editorial: {
    label: 'Editorial Serif',
    css: `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.75; }\nh1, h2, h3 { letter-spacing: -0.015em; }`,
  },
  compact: {
    label: 'Compact Docs',
    css: `body { font-size: 14px; line-height: 1.5; max-width: 960px; }\nh2 { border-bottom: 1px solid rgba(128,128,128,0.25); padding-bottom: 4px; }`,
  },
  accent: {
    label: 'Accent Headings',
    css: `h1, h2 { color: #3fb3a6; }\nblockquote { border-left: 4px solid #3fb3a6; padding-left: 14px; opacity: 0.9; }`,
  },
};

export const STARTER_MARKDOWN = `# Technical SEO Content Brief

Use this **Markdown Editor** to draft, clean and convert articles, briefs and documentation before publishing or running a semantic structure audit.

## Key Objectives

- Establish a clear \`<h1>\` headline aligned with primary search intent
- Support every \`<h2>\` and \`<h3>\` section with semantically related copy
- Keep paragraphs concise and scannable for both readers and AI systems

## Checklist

- [x] Verify heading hierarchy (\`H1\` -> \`H2\` -> \`H3\`)
- [x] Validate Core Web Vitals field metrics (LCP, INP, CLS)
- [ ] Run **Analyse Draft** to audit keyword placement and alignment

## Placement Weight Summary

| Zone | Weight | Role |
| :--- | :---: | :--- |
| Title Tag | 10.0 | Primary intent signal |
| Main Heading (H1) | 8.0 | Editorial focus |
| Subheadings (H2) | 5.0 | Thematic sectioning |

> Tip: Switch to **HTML Export** above to style this document with code themes and Custom CSS, or click **Analyse Draft** to audit your rendered HTML inside Semantic Page Structure Studio.

\`\`\`typescript
import { analyzeHtml } from './src/lib/analyzer';

const report = analyzeHtml('<h1>Technical SEO Guide</h1><p>Structured content wins.</p>', 'https://example.com');
console.log(report.main_topic?.keyword);
\`\`\`
`;

function headingSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section'
  );
}

/** Extracts H1-H6 headings (ignoring fenced code blocks) with 1-based line numbers. */
export function extractMarkdownOutline(md: string): MarkdownOutlineItem[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: MarkdownOutlineItem[] = [];
  let inFence = false;
  lines.forEach((line, idx) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (m) {
      const text = m[2].trim();
      out.push({ level: m[1].length, text, slug: headingSlug(text), line: idx + 1 });
    }
  });
  return out;
}

/** Computes words, chars, lines, headings, reading time (238 WPM) and ~tokens. */
export function computeMarkdownStats(md: string): MarkdownStats {
  const norm = md.replace(/\r\n/g, '\n');
  const trimmed = norm.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  return {
    words,
    chars: norm.length,
    lines: norm ? norm.split('\n').length : 0,
    headings: extractMarkdownOutline(norm).length,
    readingMinutes: words ? Math.max(1, Math.ceil(words / 238)) : 0,
    estTokens: trimmed ? Math.max(1, Math.ceil(trimmed.length / 4)) : 0,
  };
}

/** Renders inline Markdown formatting safely (HTML-escaped first). */
function renderInline(raw: string): string {
  // Protect inline code spans first
  const codeSpans: string[] = [];
  let s = raw.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  s = escHtml(s);

  // Images ![alt](url)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt: string, url: string) => {
    const cleanUrl = url.replace(/&amp;/g, '&');
    if (!cleanUrl.startsWith('data:image/') && !isHttpUrl(cleanUrl)) {
      return `[image: ${alt || 'blocked'}]`;
    }
    return `<img src="${escHtml(cleanUrl)}" alt="${alt}" loading="lazy" />`;
  });

  // Links [text](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => {
    const cleanUrl = url.replace(/&amp;/g, '&');
    if (!cleanUrl.startsWith('#') && !cleanUrl.startsWith('mailto:') && !isHttpUrl(cleanUrl)) {
      return label;
    }
    return `<a href="${escHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bold, italic, strikethrough
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');

  // Restore inline code spans
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i: string) => codeSpans[Number(i)] || '');
  return s;
}

/**
 * XSS-safe GitHub Flavored Markdown renderer supporting headings, paragraphs,
 * fenced code blocks, blockquotes, unordered/ordered/task lists, tables and HRs.
 */
export function renderMarkdownToHtml(md: string, opts: { lineNumbers?: boolean } = {}): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_+-]*)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const lang = fenceMatch[2] || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !new RegExp(`^\\s*${marker}{3,}\\s*$`).test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const body = opts.lineNumbers
        ? codeLines
            .map(
              (cl, idx) =>
                `<span class="md-code-line"><span class="md-code-ln">${idx + 1}</span><span>${escHtml(cl) || ' '}</span></span>`
            )
            .join('\n')
        : escHtml(codeLines.join('\n'));
      html.push(
        `<pre class="md-code-block" data-lang="${escHtml(lang)}"><code class="language-${escHtml(lang)}">${body}</code></pre>`
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      html.push('<hr />');
      i++;
      continue;
    }

    // Heading
    const hMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      const text = hMatch[2].trim();
      html.push(`<h${lvl} id="${escHtml(headingSlug(text))}">${renderInline(text)}</h${lvl}>`);
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${renderMarkdownToHtml(qLines.join('\n'), opts)}</blockquote>`);
      continue;
    }

    // GFM Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((r) => `<tr>${headers.map((_, idx) => `<td>${renderInline(r[idx] || '')}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered / Task list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const rawItem = lines[i].replace(/^\s*[-*+]\s+/, '');
        const task = rawItem.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) {
          const checked = task[1].toLowerCase() === 'x';
          items.push(
            `<li class="md-task-item"><input type="checkbox" disabled${checked ? ' checked' : ''} /> <span>${renderInline(task[2])}</span></li>`
          );
        } else {
          items.push(`<li>${renderInline(rawItem)}</li>`);
        }
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (gather consecutive prose lines)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|>\s?|[-*+]\s|\d+\.\s|\s*(`{3,}|~{3,})|\s*([-*_])\s*\1\s*\1)/.test(lines[i]) &&
      !(
        lines[i].includes('|') &&
        i + 1 < lines.length &&
        /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(lines[i + 1])
      )
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${renderInline(pLines.join(' '))}</p>`);
  }

  return html.join('\n');
}

/** Code-fence-safe Markdown cleanup & AI prep transformations. */
export function applyMarkdownCleanup(md: string, op: MarkdownCleanupOp): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let seenH1 = false;

  const transformed = lines.map((line) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;

    if (op === 'strip_images') {
      return line.replace(/!\[([^\]]*)\]\([^)]+\)/g, '').trimEnd();
    }
    if (op === 'strip_links') {
      return line.replace(/(^|[^!])\[([^\]]+)\]\([^)]+\)/g, '$1$2');
    }
    if (op === 'strip_emphasis') {
      return line.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/~~([^~]+)~~/g, '$1').replace(/(^|[^*])\*([^*]+)\*/g, '$1$2');
    }
    if (op === 'normalise_headings') {
      const m = line.match(/^(#{1,6})\s+(.+)$/);
      if (m) {
        if (m[1].length === 1) {
          if (seenH1) return `## ${m[2]}`;
          seenH1 = true;
        }
      }
      return line;
    }
    return line;
  });

  const joined = transformed.join('\n');
  return op === 'collapse_blanks' ? joined.replace(/\n{3,}/g, '\n\n').trim() : joined;
}

/** Converts pasted or uploaded HTML into clean GitHub Flavored Markdown. */
export function htmlToMarkdown(html: string): string {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\r\n/g, '\n');

  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl: string, inner: string) => {
    return `\n\n${'#'.repeat(Number(lvl))} ${inner.replace(/<[^>]+>/g, '').trim()}\n\n`;
  });
  s = s.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) => {
    const label = text.replace(/<[^>]+>/g, '').trim() || href;
    return `[${label}](${href})`;
  });
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => `- ${inner.replace(/<[^>]+>/g, '').trim()}\n`);
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner: string) => {
    return `\n> ${inner.replace(/<[^>]+>/g, '').trim()}\n`;
  });
  s = s.replace(/<(p|div|section|article|tr|br)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/** Converts CSV or TSV text into an escaped GitHub Flavored Markdown table. */
export function csvToMarkdownTable(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
  if (!lines.length) return '';
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const parseLine = (line: string): string[] => {
    if (delim === '\t') return line.split('\t').map((c) => c.trim());
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"' && inQuotes) {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };
  const rows = lines.map(parseLine);
  const escCell = (c: string) => c.replace(/\|/g, '\\|');
  const head = rows[0];
  const sep = head.map(() => '---');
  const body = rows.slice(1);
  return [
    `| ${head.map(escCell).join(' | ')} |`,
    `| ${sep.join(' | ')} |`,
    ...body.map((r) => `| ${head.map((_, idx) => escCell(r[idx] || '')).join(' | ')} |`),
  ].join('\n');
}

const CODE_THEME_CSS: Record<HtmlCodeTheme, string> = {
  'one-dark': 'pre.md-code-block{background:#282c34;color:#abb2bf;border:1px solid #3e4451;}',
  dracula: 'pre.md-code-block{background:#282a36;color:#f8f8f2;border:1px solid #44475a;}',
  'github-light': 'pre.md-code-block{background:#f6f8fa;color:#24292f;border:1px solid #d0d7de;}',
  nord: 'pre.md-code-block{background:#2e3440;color:#d8dee9;border:1px solid #434c5e;}',
  synthwave84: 'pre.md-code-block{background:#262335;color:#ff7edb;border:1px solid #495495;}',
};

/** Builds either a standalone HTML document or embeddable HTML fragment with self-contained CSS. */
export function buildHtmlExport(md: string, opts: HtmlExportOptions): string {
  const bodyHtml = renderMarkdownToHtml(md, { lineNumbers: opts.lineNumbers });
  if (opts.mode === 'fragment') return bodyHtml;

  const baseCss =
    opts.baseTheme === 'dark'
      ? `body{margin:0 auto;max-width:860px;padding:36px 24px;background:#141517;color:#ece8df;font-family:system-ui,-apple-system,sans-serif;line-height:1.65;}a{color:#3fb3a6;}table{width:100%;border-collapse:collapse;margin:16px 0;}th,td{border:1px solid rgba(236,232,223,0.14);padding:8px 10px;text-align:left;}blockquote{border-left:3px solid #3fb3a6;margin:14px 0;padding:4px 14px;color:#a19d95;}`
      : opts.baseTheme === 'light'
        ? `body{margin:0 auto;max-width:860px;padding:36px 24px;background:#ffffff;color:#1f2328;font-family:system-ui,-apple-system,sans-serif;line-height:1.65;}a{color:#0969da;}table{width:100%;border-collapse:collapse;margin:16px 0;}th,td{border:1px solid #d0d7de;padding:8px 10px;text-align:left;}blockquote{border-left:3px solid #d0d7de;margin:14px 0;padding:4px 14px;color:#57606a;}`
        : '';

  const sharedCodeCss = `pre.md-code-block{padding:14px 16px;border-radius:8px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13.5px;line-height:1.5;}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:0.9em;}.md-code-line{display:grid;grid-template-columns:36px minmax(0,1fr);gap:10px;}.md-code-ln{opacity:0.45;text-align:right;user-select:none;}`;

  const safeTitle = escHtml(opts.title || 'Markdown Document');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
${baseCss}
${sharedCodeCss}
${CODE_THEME_CSS[opts.codeTheme] || ''}
${opts.customCss || ''}
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}
