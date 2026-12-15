/**
 * Data utilities for JSON Grid View. No DOM access, so everything here can be
 * unit-tested or reused on a server.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A number that cannot be stored in a JavaScript number without changing it
 * (integers above 2^53, more than 15 significant digits, or out of range).
 * The original text is kept so the grid, Prettify, Minify and Copy show it exactly.
 */
export class LosslessNumber {
    readonly raw: string;

    constructor(raw: string) {
        this.raw = raw;
    }

    toString(): string {
        return this.raw;
    }

    valueOf(): number {
        return Number(this.raw);
    }
}

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | LosslessNumber | JsonObject | JsonArray;
export interface JsonObject { [key: string]: JsonValue }
export type JsonArray = JsonValue[];
export type JsonPath = (string | number)[];

export function isContainer(value: JsonValue | undefined): value is JsonObject | JsonArray {
    return value !== null && typeof value === 'object' && !(value instanceof LosslessNumber);
}

export function isPlainObject(value: JsonValue | undefined): value is JsonObject {
    return isContainer(value) && !Array.isArray(value);
}

export function hasOwn(obj: object, key: string): boolean {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export function lineColumn(text: string, position: number): { line: number; column: number } {
    let line = 1;
    let lineStart = 0;
    const end = Math.min(position, text.length);
    for (let i = 0; i < end; i++) {
        if (text.charCodeAt(i) === 10) {
            line++;
            lineStart = i + 1;
        }
    }
    return { line, column: end - lineStart + 1 };
}

export class JsonParseError extends Error {
    /** The problem, without the location. */
    readonly reason: string;
    /** Character offset into the parsed text. */
    readonly position: number;
    readonly line: number;
    readonly column: number;

    constructor(reason: string, text: string, position: number) {
        const { line, column } = lineColumn(text, position);
        super(`${reason} (line ${line}, column ${column})`);
        this.name = 'JsonParseError';
        this.reason = reason;
        this.position = position;
        this.line = line;
        this.column = column;
    }
}

const MAX_DEPTH = 2000;

// Native JSON.parse is much faster, so it is used unless the text contains a
// long run of digits or a 3-digit exponent: the only places precision can be lost.
// False positives (long digit runs inside strings) only cost speed.
const MAY_LOSE_PRECISION = /[0-9][0-9.]{15}|[eE][+-]?[0-9]{3}/;

function isDigit(code: number): boolean {
    return code >= 48 && code <= 57;
}

function toNumber(raw: string, isInteger: boolean): number | LosslessNumber {
    const n = Number(raw);
    if (!Number.isFinite(n)) return new LosslessNumber(raw);
    if (isInteger) return Number.isSafeInteger(n) ? n : new LosslessNumber(raw);
    const significant = raw.replace(/^-/, '').split(/[eE]/)[0].replace('.', '').replace(/^0+/, '');
    // Long decimals that a double still reproduces exactly (typical CTRs) stay plain numbers.
    if (significant.length > 15 && String(n) !== raw) return new LosslessNumber(raw);
    return n;
}

function setProperty(obj: JsonObject, key: string, value: JsonValue): void {
    if (key === '__proto__') {
        // Plain assignment would change the object's prototype instead of storing data.
        Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
    } else {
        obj[key] = value;
    }
}

class Parser {
    private pos = 0;
    private depth = 0;
    private readonly text: string;

    constructor(text: string) {
        this.text = text;
    }

    parse(): JsonValue {
        if (this.text.charCodeAt(0) === 0xfeff) this.pos = 1; // byte order mark from some editors
        this.skipWhitespace();
        if (this.pos >= this.text.length) this.fail('The input is empty');
        const value = this.parseValue();
        this.skipWhitespace();
        if (this.pos < this.text.length) {
            this.fail(`Unexpected ${this.describe(this.pos)} after the end of the JSON. Check for a missing comma, an extra closing bracket, or two documents pasted together`);
        }
        return value;
    }

    private fail(reason: string, at: number = this.pos): never {
        throw new JsonParseError(reason, this.text, at);
    }

    private describe(at: number): string {
        if (at >= this.text.length) return 'end of input';
        return `character "${this.text[at]}"`;
    }

    private skipWhitespace(): void {
        const t = this.text;
        for (;;) {
            const c = t.charCodeAt(this.pos);
            if (c === 32 || c === 10 || c === 13 || c === 9) {
                this.pos++;
            } else if (c === 47 && (t.charCodeAt(this.pos + 1) === 47 || t.charCodeAt(this.pos + 1) === 42)) {
                this.fail('Comments are not allowed in JSON. Remove the // or /* */ comment');
            } else {
                return;
            }
        }
    }

    private enter(at: number): void {
        this.depth++;
        if (this.depth > MAX_DEPTH) this.fail(`The JSON is nested more than ${MAX_DEPTH} levels deep, which is too deep to display`, at);
    }

    private parseValue(): JsonValue {
        const c = this.text.charCodeAt(this.pos);
        switch (c) {
            case 123: return this.parseObject(); // {
            case 91: return this.parseArray(); // [
            case 34: return this.parseString(); // "
            case 39: return this.fail('Strings must use double quotes, not single quotes'); // '
        }
        if (c === 45 || isDigit(c)) return this.parseNumber();
        if (Number.isNaN(c)) this.fail('Unexpected end of input. A value, bracket or brace is missing');

        const word = /^[A-Za-z_$][\w$]*/.exec(this.text.slice(this.pos, this.pos + 64))?.[0];
        if (word === 'true') { this.pos += 4; return true; }
        if (word === 'false') { this.pos += 5; return false; }
        if (word === 'null') { this.pos += 4; return null; }
        if (word === 'undefined' || word === 'NaN' || word === 'Infinity') {
            this.fail(`"${word}" is not valid in JSON. Use null or a number instead`);
        }
        if (word) this.fail(`Unexpected word "${word}". Text values must be wrapped in double quotes`);
        return this.fail(`Unexpected ${this.describe(this.pos)}`);
    }

    private parseObject(): JsonObject {
        const start = this.pos;
        this.enter(start);
        this.pos++;
        const obj: JsonObject = {};
        this.skipWhitespace();
        if (this.text.charCodeAt(this.pos) === 125) {
            this.pos++;
            this.depth--;
            return obj;
        }
        for (;;) {
            this.skipWhitespace();
            const c = this.text.charCodeAt(this.pos);
            if (c !== 34) {
                if (c === 125) this.fail('Trailing comma before "}". Remove the last comma in the object');
                if (c === 39) this.fail('Property names must use double quotes, not single quotes');
                if (Number.isNaN(c)) this.unclosed(start, '}');
                this.fail('Expected a property name in double quotes');
            }
            const key = this.parseString();
            this.skipWhitespace();
            if (this.text.charCodeAt(this.pos) !== 58) this.fail(`Expected ":" after the property name "${key}"`);
            this.pos++;
            this.skipWhitespace();
            setProperty(obj, key, this.parseValue());
            this.skipWhitespace();
            const next = this.text.charCodeAt(this.pos);
            if (next === 44) { this.pos++; continue; }
            if (next === 125) { this.pos++; break; }
            if (Number.isNaN(next)) this.unclosed(start, '}');
            if (next === 34) this.fail('Missing comma between properties');
            this.fail('Expected a comma or "}" after the property value');
        }
        this.depth--;
        return obj;
    }

    private parseArray(): JsonArray {
        const start = this.pos;
        this.enter(start);
        this.pos++;
        const arr: JsonArray = [];
        this.skipWhitespace();
        if (this.text.charCodeAt(this.pos) === 93) {
            this.pos++;
            this.depth--;
            return arr;
        }
        for (;;) {
            this.skipWhitespace();
            const c = this.text.charCodeAt(this.pos);
            if (c === 93) this.fail('Trailing comma before "]". Remove the last comma in the list');
            if (Number.isNaN(c)) this.unclosed(start, ']');
            arr.push(this.parseValue());
            this.skipWhitespace();
            const next = this.text.charCodeAt(this.pos);
            if (next === 44) { this.pos++; continue; }
            if (next === 93) { this.pos++; break; }
            if (Number.isNaN(next)) this.unclosed(start, ']');
            if (next === 34 || next === 123 || next === 91 || isDigit(next)) this.fail('Missing comma between list items');
            this.fail('Expected a comma or "]" after the list item');
        }
        this.depth--;
        return arr;
    }

    private unclosed(start: number, closer: string): never {
        const { line, column } = lineColumn(this.text, start);
        return this.fail(`Unexpected end of input. A "${closer}" is missing to close the one opened at line ${line}, column ${column}`);
    }

    private parseString(): string {
        const t = this.text;
        const start = this.pos;
        let i = start + 1;
        let chunkStart = i;
        let out = '';
        for (;;) {
            if (i >= t.length) this.fail('Unterminated string. A closing double quote is missing', start);
            const c = t.charCodeAt(i);
            if (c === 34) {
                out += t.slice(chunkStart, i);
                this.pos = i + 1;
                return out;
            }
            if (c === 92) {
                out += t.slice(chunkStart, i);
                const e = t.charCodeAt(i + 1);
                switch (e) {
                    case 34: out += '"'; break;
                    case 92: out += '\\'; break;
                    case 47: out += '/'; break;
                    case 98: out += '\b'; break;
                    case 102: out += '\f'; break;
                    case 110: out += '\n'; break;
                    case 114: out += '\r'; break;
                    case 116: out += '\t'; break;
                    case 117: {
                        const hex = t.slice(i + 2, i + 6);
                        if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('Invalid \\u escape. It needs exactly four hex digits', i);
                        out += String.fromCharCode(parseInt(hex, 16));
                        i += 4;
                        break;
                    }
                    default:
                        this.fail(`Invalid escape "\\${t[i + 1] ?? ''}" in a string. Use \\\\ for a literal backslash`, i);
                }
                i += 2;
                chunkStart = i;
                continue;
            }
            if (c < 0x20) {
                this.fail(c === 10 || c === 13
                    ? 'Line break inside a string. Close the string, or write the line break as \\n'
                    : 'Control character inside a string. Tabs must be written as \\t', i);
            }
            i++;
        }
    }

    private parseNumber(): number | LosslessNumber {
        const t = this.text;
        const start = this.pos;
        let i = start;
        if (t.charCodeAt(i) === 45) i++;
        if (t.charCodeAt(i) === 48) {
            i++;
            if (isDigit(t.charCodeAt(i))) this.fail('Numbers cannot start with a leading zero', start);
        } else if (isDigit(t.charCodeAt(i))) {
            while (isDigit(t.charCodeAt(i))) i++;
        } else {
            this.fail('Expected a digit after "-"', i);
        }
        let isInteger = true;
        if (t.charCodeAt(i) === 46) {
            isInteger = false;
            i++;
            if (!isDigit(t.charCodeAt(i))) this.fail('Expected a digit after the decimal point', i);
            while (isDigit(t.charCodeAt(i))) i++;
        }
        const e = t.charCodeAt(i);
        if (e === 101 || e === 69) {
            isInteger = false;
            i++;
            const sign = t.charCodeAt(i);
            if (sign === 43 || sign === 45) i++;
            if (!isDigit(t.charCodeAt(i))) this.fail('Expected a digit in the exponent', i);
            while (isDigit(t.charCodeAt(i))) i++;
        }
        this.pos = i;
        return toNumber(t.slice(start, i), isInteger);
    }
}

/**
 * Parses JSON without losing precision on large numbers, and throws a
 * JsonParseError with a readable reason and line/column on failure.
 */
export function parseJson(text: string): JsonValue {
    if (!MAY_LOSE_PRECISION.test(text)) {
        try {
            return JSON.parse(text) as JsonValue;
        } catch {
            // Fall through: the parser below produces a readable error with a location.
        }
    }
    return new Parser(text).parse();
}

// ---------------------------------------------------------------------------
// Stringifying
// ---------------------------------------------------------------------------

/** Like JSON.stringify(value, null, indent), but writes LosslessNumbers exactly. */
export function stringifyJson(value: JsonValue, indent: number | string = 2): string {
    const unit = typeof indent === 'number' ? ' '.repeat(indent) : indent;
    const out: string[] = [];

    const write = (v: JsonValue, current: string): void => {
        if (v === null || v === undefined) { out.push('null'); return; }
        switch (typeof v) {
            case 'string': out.push(JSON.stringify(v)); return;
            case 'number': out.push(Number.isFinite(v) ? String(v) : 'null'); return;
            case 'boolean': out.push(v ? 'true' : 'false'); return;
        }
        if (v instanceof LosslessNumber) { out.push(v.raw); return; }

        const inner = current + unit;
        if (Array.isArray(v)) {
            if (v.length === 0) { out.push('[]'); return; }
            out.push('[');
            for (let i = 0; i < v.length; i++) {
                if (i) out.push(',');
                if (unit) out.push('\n', inner);
                write(v[i], inner);
            }
            if (unit) out.push('\n', current);
            out.push(']');
            return;
        }

        const keys = Object.keys(v);
        if (keys.length === 0) { out.push('{}'); return; }
        out.push('{');
        keys.forEach((key, i) => {
            if (i) out.push(',');
            if (unit) out.push('\n', inner);
            out.push(JSON.stringify(key), unit ? ': ' : ':');
            write(v[key], inner);
        });
        if (unit) out.push('\n', current);
        out.push('}');
    };

    write(value, '');
    return out.join('');
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

export type PathFormat = 'js' | 'jsonpath' | 'jq';

export const PATH_FORMAT_LABELS: Record<PathFormat, string> = {
    js: 'JavaScript',
    jsonpath: 'JSONPath',
    jq: 'jq',
};

const JS_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const JQ_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Formats a path, e.g. data["@graph"][2].offers.price or $['@graph'][2].offers.price */
export function formatPath(path: JsonPath, format: PathFormat, rootName = 'data'): string {
    if (format === 'jsonpath') {
        let s = '$';
        for (const seg of path) {
            if (typeof seg === 'number') s += `[${seg}]`;
            else if (JS_IDENTIFIER.test(seg)) s += `.${seg}`;
            else s += `['${seg.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
        }
        return s;
    }
    if (format === 'jq') {
        if (path.length === 0) return '.';
        let s = '';
        for (const seg of path) {
            if (typeof seg === 'number') s += s ? `[${seg}]` : `.[${seg}]`;
            else if (JQ_IDENTIFIER.test(seg)) s += `.${seg}`;
            else s += `.${JSON.stringify(seg)}`;
        }
        return s;
    }
    let s = rootName;
    for (const seg of path) {
        if (typeof seg === 'number') s += `[${seg}]`;
        else if (JS_IDENTIFIER.test(seg)) s += `.${seg}`;
        else s += `[${JSON.stringify(seg)}]`;
    }
    return s;
}

/** Returns the value at a path, or undefined if the path no longer exists. */
export function getAtPath(root: JsonValue, path: JsonPath): JsonValue | undefined {
    let current: JsonValue | undefined = root;
    for (const seg of path) {
        if (Array.isArray(current) && typeof seg === 'number') {
            current = current[seg];
        } else if (isPlainObject(current) && typeof seg === 'string' && hasOwn(current, seg)) {
            current = current[seg];
        } else {
            return undefined;
        }
    }
    return current;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchMatch {
    path: JsonPath;
    kind: 'key' | 'value';
}

export function primitiveText(value: JsonValue): string {
    if (value === null) return 'null';
    if (value instanceof LosslessNumber) return value.raw;
    return String(value);
}

/** Case-insensitive search of keys and primitive values, in document order. */
export function findMatches(root: JsonValue, query: string, limit = 2000): { matches: SearchMatch[]; truncated: boolean } {
    const q = query.trim().toLowerCase();
    const matches: SearchMatch[] = [];
    if (!q) return { matches, truncated: false };

    const path: JsonPath = [];
    let truncated = false;

    const visit = (v: JsonValue): void => {
        if (truncated) return;
        if (Array.isArray(v)) {
            for (let i = 0; i < v.length && !truncated; i++) {
                path.push(i);
                visit(v[i]);
                path.pop();
            }
        } else if (isPlainObject(v)) {
            for (const key of Object.keys(v)) {
                if (truncated) return;
                path.push(key);
                if (key.toLowerCase().includes(q)) add('key');
                visit(v[key]);
                path.pop();
            }
        } else if (primitiveText(v).toLowerCase().includes(q)) {
            add('value');
        }
    };

    const add = (kind: SearchMatch['kind']): void => {
        if (matches.length >= limit) {
            truncated = true;
            return;
        }
        matches.push({ path: path.slice(), kind });
    };

    visit(root);
    return { matches, truncated };
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

export interface JsonStats {
    values: number;
    maxDepth: number;
}

export function computeStats(root: JsonValue): JsonStats {
    let values = 0;
    let maxDepth = 0;
    const stack: [JsonValue, number][] = [[root, 0]];
    while (stack.length) {
        const [v, depth] = stack.pop()!;
        values++;
        if (depth > maxDepth) maxDepth = depth;
        if (Array.isArray(v)) {
            for (const child of v) stack.push([child, depth + 1]);
        } else if (isPlainObject(v)) {
            for (const key of Object.keys(v)) stack.push([v[key], depth + 1]);
        }
    }
    return { values, maxDepth };
}

/** Size in bytes when saved as UTF-8, without allocating an encoded copy. */
export function utf8Length(text: string): number {
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c < 0x80) bytes += 1;
        else if (c < 0x800) bytes += 2;
        else if (c >= 0xd800 && c <= 0xdbff) { bytes += 4; i++; }
        else bytes += 3;
    }
    return bytes;
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Value hints
// ---------------------------------------------------------------------------

const TIME_KEY_WORDS = /(time|date|created|updated|modified|published|expire|timestamp|last_?seen)/i;
const TIME_KEY_ENDINGS = /(_at|At|^ts)$/;
const SECONDS_MIN = 946684800; // 2000-01-01
const SECONDS_MAX = 4102444800; // 2100-01-01

/**
 * If a number under a time-like key looks like a Unix timestamp (seconds,
 * milliseconds or microseconds), returns it as a readable UTC date.
 */
export function describeTimestamp(key: string | number | undefined, value: number): string | null {
    if (typeof key !== 'string' || !(TIME_KEY_WORDS.test(key) || TIME_KEY_ENDINGS.test(key))) return null;
    let ms: number | null = null;
    if (value >= SECONDS_MIN && value <= SECONDS_MAX) ms = value * 1000;
    else if (value >= SECONDS_MIN * 1e3 && value <= SECONDS_MAX * 1e3) ms = value;
    else if (value >= SECONDS_MIN * 1e6 && value <= SECONDS_MAX * 1e6) ms = value / 1000;
    if (ms === null) return null;
    return new Date(ms).toISOString().replace('T', ' ').replace(/\.000Z$|Z$/, '') + ' UTC';
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

const MAX_INDEXED_ARRAY = 10;

function csvText(value: JsonValue): string {
    if (value === null) return '';
    if (value instanceof LosslessNumber) return value.raw;
    if (isContainer(value)) return stringifyJson(value, 0);
    if (typeof value === 'string') {
        // Spreadsheets run cells that start with = + - @ as formulas. Data from the web
        // (or a phone number like +44...) could do something unexpected, so neutralise it.
        if (/^[=+\-@\t\r]/.test(value) && !/^[+-]?\d+(\.\d+)?$/.test(value)) return `'${value}`;
        return value;
    }
    return String(value);
}

function flattenInto(row: Map<string, string>, obj: JsonObject, prefix: string): void {
    for (const key of Object.keys(obj)) {
        const column = prefix ? `${prefix}.${key}` : key;
        const v = obj[key];
        if (isPlainObject(v)) {
            if (Object.keys(v).length) flattenInto(row, v, column);
            else row.set(column, '');
        } else if (Array.isArray(v)) {
            const allPrimitive = v.every((item) => !isContainer(item));
            if (allPrimitive && v.length <= MAX_INDEXED_ARRAY) {
                v.forEach((item, i) => row.set(`${column}[${i}]`, csvText(item)));
            } else if (allPrimitive) {
                row.set(column, v.map(csvText).join('; '));
            } else {
                row.set(column, stringifyJson(v, 0));
            }
        } else {
            row.set(column, csvText(v));
        }
    }
}

function csvCell(text: string): string {
    return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Converts a list to CSV. Nested objects become dotted columns (offers.price),
 * short lists become indexed columns (keys[0], keys[1]) and anything deeper is
 * written as compact JSON. Starts with a byte order mark so Excel reads UTF-8.
 */
export function toCsv(items: JsonArray): string {
    const columns: string[] = [];
    const seen = new Set<string>();
    const rows = items.map((item) => {
        const row = new Map<string, string>();
        if (isPlainObject(item)) flattenInto(row, item, '');
        else row.set('value', csvText(item));
        for (const column of row.keys()) {
            if (!seen.has(column)) {
                seen.add(column);
                columns.push(column);
            }
        }
        return row;
    });
    const lines = [columns.map(csvCell).join(',')];
    for (const row of rows) lines.push(columns.map((c) => csvCell(row.get(c) ?? '')).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// JSON-LD in HTML
// ---------------------------------------------------------------------------

const JSON_LD_SCRIPT = /<script\b[^>]*\btype\s*=\s*["']?\s*application\/ld\+json\b[^>]*>([\s\S]*?)<\/script\s*>/gi;

export interface JsonLdBlock {
    /** 1-based position of the block in the page. */
    index: number;
    value?: JsonValue;
    error?: JsonParseError;
    /** Where the error is in the page source (not just inside the block). */
    errorLine?: number;
    errorColumn?: number;
    /** The schema.org types the block declares, e.g. ["Product", "BreadcrumbList"]. */
    types: string[];
}

export function countJsonLdBlocks(text: string): number {
    if (!/application\/ld\+json/i.test(text)) return 0;
    return text.match(new RegExp(JSON_LD_SCRIPT.source, 'gi'))?.length ?? 0;
}

function typesOf(value: JsonValue): string[] {
    const types: string[] = [];
    const add = (node: JsonValue) => {
        if (!isPlainObject(node)) return;
        const t = node['@type'];
        if (typeof t === 'string') types.push(t);
        else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && types.push(x));
    };
    const visitTop = (node: JsonValue) => {
        if (Array.isArray(node)) node.forEach(visitTop);
        else if (isPlainObject(node)) {
            add(node);
            const graph = node['@graph'];
            if (Array.isArray(graph)) graph.forEach(add);
        }
    };
    visitTop(value);
    return [...new Set(types)];
}

/** Pulls every <script type="application/ld+json"> block out of an HTML page. */
export function extractJsonLd(html: string): JsonLdBlock[] {
    const blocks: JsonLdBlock[] = [];
    const re = new RegExp(JSON_LD_SCRIPT.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(html))) {
        // Track where the JSON starts in the page so errors can point at the page source.
        let offset = match.index + match[0].indexOf('>') + 1;
        let body = match[1];
        for (const lead of [/^\s+/, /^<!--/, /^\s+/, /^(\/\/\s*)?<!\[CDATA\[/]) {
            const m = lead.exec(body);
            if (m) {
                offset += m[0].length;
                body = body.slice(m[0].length);
            }
        }
        body = body.replace(/\s*-->\s*$/, '').replace(/\s*(\/\/\s*)?\]\]>\s*$/, '').trimEnd();

        const index = blocks.length + 1;
        try {
            const value = parseJson(body);
            blocks.push({ index, value, types: typesOf(value) });
        } catch (e) {
            const error = e instanceof JsonParseError ? e : new JsonParseError(String(e), body, 0);
            const at = lineColumn(html, offset + error.position);
            blocks.push({ index, error, errorLine: at.line, errorColumn: at.column, types: [] });
        }
    }
    return blocks;
}

// ---------------------------------------------------------------------------
// JSON Lines (BigQuery and GA4 exports, log files)
// ---------------------------------------------------------------------------

/** Returns the records if every non-empty line is a JSON value, otherwise null. */
export function parseJsonLines(text: string): JsonArray | null {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return null;
    const records: JsonArray = [];
    for (const line of lines) {
        try {
            records.push(parseJson(line));
        } catch {
            return null;
        }
    }
    return records;
}
