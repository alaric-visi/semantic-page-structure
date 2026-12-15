import {
    JsonArray,
    JsonObject,
    JsonPath,
    JsonValue,
    LosslessNumber,
    SearchMatch,
    describeTimestamp,
    hasOwn,
    isContainer,
    isPlainObject,
    primitiveText,
} from './json-tools';

export type { JsonValue, JsonPath } from './json-tools';

/** Rows shown per object or list before a "Show more" row. */
export const PAGE_SIZE = 100;
/** Most rows "Expand all" will open, so huge files don't freeze the tab. */
const EXPAND_BUDGET = 20000;
/** On first render, open levels until roughly this many rows are showing. */
const INITIAL_BUDGET = 120;
const INITIAL_DEPTH = 3;
/** Column used in table view for list items that aren't objects. */
const VALUE_COLUMN = '\u2063(value)';
const URL_PATTERN = /^https?:\/\/[^\s"<>]+$/i;

type ArrayView = 'cards' | 'table';

interface SortState {
    column: string;
    direction: 1 | -1;
}

/** The slice of a long object or list that is currently rendered. */
interface PageWindow {
    start: number;
    count: number;
}

const FIRST_PAGE: PageWindow = { start: 0, count: PAGE_SIZE };

interface NodeHandle {
    key: string;
    path: JsonPath;
    value: JsonObject | JsonArray;
    depth: number;
    toggle: HTMLButtonElement;
    body: HTMLElement;
    built: boolean;
}

export interface JSONGridOptions {
    /** Called when the user selects a key or value (null when cleared). */
    onSelect?: (path: JsonPath | null) => void;
    /** Called when the user asks to export a list as CSV. */
    onExportCsv?: (path: JsonPath) => void;
}

const pathKey = (path: JsonPath): string => JSON.stringify(path);
const matchKey = (m: SearchMatch): string => (m.kind === 'key' ? 'k' : 'v') + pathKey(m.path);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function plural(n: number, word: string): string {
    return `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
}

/** Short summary shown next to a collapsed node, e.g. its schema.org @type. */
function previewOf(value: JsonObject | JsonArray): string {
    if (Array.isArray(value)) {
        const types = new Set<string>();
        const parts: string[] = [];
        for (const item of value) {
            if (isPlainObject(item)) {
                const t = item['@type'];
                if (typeof t === 'string') types.add(t);
            } else if (!isContainer(item)) {
                parts.push(primitiveText(item));
            }
        }
        return types.size ? [...types].join(', ') : parts.join(', ');
    }
    const t = value['@type'];
    if (typeof t === 'string') return t;
    if (Array.isArray(t)) return t.filter((x) => typeof x === 'string').join(', ');
    for (const key of ['name', 'title', 'headline', '@id']) {
        const v = value[key];
        if (typeof v === 'string' && v) return v;
    }
    return Object.keys(value).join(', ');
}

/** Lists of similar, flat-ish objects default to a table; everything else to cards. */
function defaultArrayView(arr: JsonArray): ArrayView {
    const sample = arr.slice(0, 200);
    if (sample.length < 2 || !sample.every(isPlainObject)) return 'cards';
    const union = new Set<string>();
    let total = 0;
    for (const item of sample as JsonObject[]) {
        const keys = Object.keys(item);
        total += keys.length;
        keys.forEach((k) => union.add(k));
    }
    if (union.size === 0 || union.size > 15) return 'cards';
    return total / (sample.length * union.size) >= 0.6 ? 'table' : 'cards';
}

interface ColumnSizing {
    colClass: 'jg-col-compact' | 'jg-col-text' | 'jg-col-wide' | 'jg-col-nested';
    minWidthPx: number;
    maxWidthPx: number;
    isNumericLike: boolean;
}

export function measureColumnSizing(arr: JsonArray, column: string): ColumnSizing {
    const label = column === VALUE_COLUMN ? '(value)' : column;
    let maxTextLen = label.length + 2; // room for sort arrow
    let hasContainer = false;
    let hasUrl = false;
    let scalarCount = 0;
    let numericLikeCount = 0;

    const sample = arr.slice(0, 100);
    for (const item of sample) {
        let val: JsonValue | undefined;
        if (column === VALUE_COLUMN) {
            if (!isPlainObject(item)) val = item;
        } else if (isPlainObject(item) && hasOwn(item, column)) {
            val = item[column];
        }
        if (val === undefined) continue;

        if (isContainer(val)) {
            hasContainer = true;
            if (Array.isArray(val)) {
                maxTextLen = Math.max(maxTextLen, Math.min(48, previewOf(val).length + 10));
            } else {
                maxTextLen = Math.max(maxTextLen, Math.min(48, Object.keys(val).length * 8));
            }
            continue;
        }

        scalarCount++;
        const text = primitiveText(val);
        if (typeof val === 'number' || val instanceof LosslessNumber || typeof val === 'boolean' || val === null) {
            numericLikeCount++;
        }
        if (typeof val === 'string' && URL_PATTERN.test(val)) {
            hasUrl = true;
        }
        maxTextLen = Math.max(maxTextLen, text.length);
    }

    const headerPx = Math.round((label.length + 3) * 7.6 + 22);
    const contentPx = Math.round(maxTextLen * 7.5 + 22);

    if (hasContainer) {
        return {
            colClass: 'jg-col-nested',
            minWidthPx: Math.max(260, headerPx),
            maxWidthPx: 540,
            isNumericLike: false,
        };
    }

    const isNumericLike = scalarCount > 0 && numericLikeCount === scalarCount;
    if (isNumericLike || maxTextLen <= 12) {
        return {
            colClass: 'jg-col-compact',
            minWidthPx: Math.max(76, Math.min(180, Math.max(headerPx, contentPx))),
            maxWidthPx: 220,
            isNumericLike,
        };
    }

    if (hasUrl || maxTextLen > 34) {
        return {
            colClass: 'jg-col-wide',
            minWidthPx: Math.max(220, Math.min(340, Math.max(headerPx, contentPx))),
            maxWidthPx: 480,
            isNumericLike: false,
        };
    }

    return {
        colClass: 'jg-col-text',
        minWidthPx: Math.max(130, Math.min(260, Math.max(headerPx, contentPx))),
        maxWidthPx: 320,
        isNumericLike: false,
    };
}

function tableColumns(arr: JsonArray): string[] {
    const columns: string[] = [];
    const seen = new Set<string>();
    let hasNonObject = false;
    for (const item of arr) {
        if (!isPlainObject(item)) {
            hasNonObject = true;
            continue;
        }
        for (const key of Object.keys(item)) {
            if (!seen.has(key)) {
                seen.add(key);
                columns.push(key);
            }
        }
    }
    if (hasNonObject) columns.push(VALUE_COLUMN);
    return columns;
}

function typeRank(v: JsonValue): number {
    if (typeof v === 'number' || v instanceof LosslessNumber) return 0;
    if (typeof v === 'string') return 1;
    if (typeof v === 'boolean') return 2;
    return 3;
}

function compareValues(a: JsonValue, b: JsonValue): number {
    const ra = typeRank(a);
    const rb = typeRank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0) return Number(a) - Number(b);
    if (ra === 1) return collator.compare(a as string, b as string);
    if (ra === 2) return Number(a) - Number(b);
    return 0;
}

export class JSONGrid {
    private readonly container: HTMLElement;
    private readonly options: JSONGridOptions;
    private data: JsonValue = null;
    private hasData = false;

    // View state, kept across edits so typing doesn't collapse everything.
    private expanded = new Set<string>();
    private arrayViews = new Map<string, ArrayView>();
    private sorts = new Map<string, SortState>();
    private pages = new Map<string, PageWindow>();

    // Rendered elements, scoped to this instance (no global ids).
    private nodes = new Map<string, NodeHandle>();
    private keyEls = new Map<string, HTMLElement>();
    private valueEls = new Map<string, HTMLElement>();

    private selectedKey: string | null = null;
    private matchKeys = new Set<string>();
    private activeMatchKey: string | null = null;

    private readonly handleClick = (event: MouseEvent): void => {
        const target = event.target;
        if (!(target instanceof Element)) return;

        const toggle = target.closest<HTMLElement>('[data-jg-node]');
        if (toggle) {
            const handle = this.nodes.get(toggle.dataset.jgNode ?? '');
            if (handle) this.setExpanded(handle, !this.expanded.has(handle.key));
            return;
        }
        const action = target.closest<HTMLElement>('[data-jg-action]');
        if (action) {
            this.runAction(action);
            return;
        }
        if (target.closest('a')) return; // let links open
        const selectable = target.closest<HTMLElement>('[data-jg-value], [data-jg-key]');
        const key = selectable?.dataset.jgValue ?? selectable?.dataset.jgKey;
        if (key) this.select(JSON.parse(key) as JsonPath);
    };

    constructor(container: HTMLElement, options: JSONGridOptions = {}) {
        this.container = container;
        this.options = options;
        container.classList.add('json-grid-container');
        container.addEventListener('click', this.handleClick);
    }

    /**
     * Shows new data. With preserveState, open nodes, sorting, table/cards
     * choices and the selection carry over wherever the paths still exist.
     */
    setData(data: JsonValue, options: { preserveState?: boolean } = {}): void {
        const firstRender = !this.hasData;
        this.data = data;
        this.hasData = true;
        if (!options.preserveState || firstRender) {
            this.expanded.clear();
            this.arrayViews.clear();
            this.sorts.clear();
            this.pages.clear();
            this.selectedKey = null;
            this.matchKeys.clear();
            this.activeMatchKey = null;
            this.applyInitialExpansion();
        }
        this.render();
    }

    clear(): void {
        this.data = null;
        this.hasData = false;
        this.selectedKey = null;
        this.render();
    }

    destroy(): void {
        this.container.removeEventListener('click', this.handleClick);
        this.container.classList.remove('json-grid-container');
        this.container.replaceChildren();
    }

    // -- Expanding and collapsing -------------------------------------------

    /** Opens everything, up to a row budget. Returns truncated if the budget ran out. */
    expandAll(): { truncated: boolean } {
        return this.expandWithin(Infinity, EXPAND_BUDGET, true);
    }

    /** Opens the given number of levels (1 = top level only). */
    expandToDepth(levels: number): { truncated: boolean } {
        return this.expandWithin(levels, EXPAND_BUDGET, true);
    }

    collapseAll(): void {
        this.expanded = new Set([pathKey([])]);
        this.render();
    }

    /**
     * Makes the key or value at a path visible: opens its ancestors and pages
     * far enough into long lists. Returns the element so the caller can scroll.
     */
    reveal(path: JsonPath, kind: SearchMatch['kind'] = 'value'): HTMLElement | null {
        if (!this.hasData) return null;
        for (let i = 0; i < path.length; i++) {
            const handle = this.nodes.get(pathKey(path.slice(0, i)));
            if (!handle) continue; // list items in card and table views are always open
            this.ensureInPage(handle, path[i]);
            if (!this.expanded.has(handle.key)) this.setExpanded(handle, true);
        }
        const key = pathKey(path);
        return (kind === 'key' ? this.keyEls.get(key) : this.valueEls.get(key)) ?? this.keyEls.get(key) ?? null;
    }

    // -- Selection and search highlighting -----------------------------------

    select(path: JsonPath | null, notify = true): void {
        this.toggleStateClass(this.selectedKey, 'jg-selected', false);
        this.selectedKey = path ? pathKey(path) : null;
        this.toggleStateClass(this.selectedKey, 'jg-selected', true);
        if (notify) this.options.onSelect?.(path);
    }

    setMatches(matches: SearchMatch[]): void {
        for (const mk of this.matchKeys) this.matchElement(mk)?.classList.remove('jg-match', 'jg-match-active');
        this.matchKeys = new Set(matches.map(matchKey));
        if (this.activeMatchKey && !this.matchKeys.has(this.activeMatchKey)) this.activeMatchKey = null;
        for (const mk of this.matchKeys) this.matchElement(mk)?.classList.add('jg-match');
        if (this.activeMatchKey) this.matchElement(this.activeMatchKey)?.classList.add('jg-match-active');
    }

    setActiveMatch(match: SearchMatch | null): void {
        if (this.activeMatchKey) this.matchElement(this.activeMatchKey)?.classList.remove('jg-match-active');
        this.activeMatchKey = match ? matchKey(match) : null;
        if (this.activeMatchKey) this.matchElement(this.activeMatchKey)?.classList.add('jg-match-active');
    }

    // -- Internals ------------------------------------------------------------

    private matchElement(mk: string): HTMLElement | undefined {
        const key = mk.slice(1);
        return mk[0] === 'k' ? this.keyEls.get(key) : this.valueEls.get(key);
    }

    private toggleStateClass(key: string | null, className: string, on: boolean): void {
        if (key === null) return;
        this.keyEls.get(key)?.classList.toggle(className, on);
        this.valueEls.get(key)?.classList.toggle(className, on);
    }

    private applyInitialExpansion(): void {
        this.expandWithin(INITIAL_DEPTH, INITIAL_BUDGET, false);
        // Open chains of single-child wrappers like {"data": {"items": [...]}}.
        let value: JsonValue = this.data;
        const path: JsonPath = [];
        for (let guard = 0; guard < 100 && isContainer(value); guard++) {
            const keys: (string | number)[] = Array.isArray(value) ? value.map((_, i) => i) : Object.keys(value);
            if (keys.length !== 1) break;
            const child: JsonValue = Array.isArray(value) ? value[0] : value[keys[0] as string];
            if (!isContainer(child)) break;
            path.push(keys[0]);
            this.expanded.add(pathKey(path));
            value = child;
        }
    }

    private expandWithin(maxDepth: number, budget: number, rerender: boolean): { truncated: boolean } {
        const expanded = new Set<string>([pathKey([])]);
        let remaining = budget;
        let truncated = false;
        const queue: [JsonValue, JsonPath, number][] = [[this.data, [], 0]];

        for (let q = 0; q < queue.length; q++) {
            const [value, path, depth] = queue[q];
            if (!isContainer(value) || depth >= maxDepth) continue;
            const key = pathKey(path);
            const { start, count } = this.pages.get(key) ?? FIRST_PAGE;
            const children: [string | number, JsonValue][] = Array.isArray(value)
                ? value.slice(start, start + count).map((v, i) => [start + i, v])
                : Object.keys(value).slice(start, start + count).map((k) => [k, value[k]]);
            if (path.length > 0) {
                if (children.length > remaining) {
                    truncated = true;
                    continue;
                }
                expanded.add(key);
            }
            remaining -= children.length;
            for (const [seg, child] of children) {
                if (isContainer(child)) queue.push([child, [...path, seg], depth + 1]);
            }
        }

        this.expanded = expanded;
        if (rerender) this.render();
        return { truncated };
    }

    private render(): void {
        this.nodes.clear();
        this.keyEls.clear();
        this.valueEls.clear();
        if (!this.hasData) {
            this.container.replaceChildren();
            return;
        }
        const root = el('div', 'jg-root');
        root.append(this.renderValue(this.data, [], 0));
        this.container.replaceChildren(root);
    }

    private setExpanded(handle: NodeHandle, open: boolean): void {
        if (open) {
            this.expanded.add(handle.key);
            if (!handle.built) this.buildBody(handle);
            handle.body.hidden = false;
        } else {
            this.expanded.delete(handle.key);
            handle.body.hidden = true;
        }
        this.updateToggle(handle);
    }

    private updateToggle(handle: NodeHandle): void {
        const open = this.expanded.has(handle.key);
        handle.toggle.setAttribute('aria-expanded', String(open));
        const sign = handle.toggle.querySelector('.jg-sign');
        if (sign) sign.textContent = open ? '[-]' : '[+]';
    }

    private buildBody(handle: NodeHandle): void {
        handle.built = true;
        handle.body.replaceChildren(Array.isArray(handle.value) ? this.renderArray(handle) : this.renderObject(handle));
        handle.body.hidden = !this.expanded.has(handle.key);
    }

    private rebuild(handle: NodeHandle): void {
        const own = handle.key;
        const prefix = own.slice(0, -1) + (handle.path.length ? ',' : '');
        const purge = (map: Map<string, unknown>) => {
            for (const k of map.keys()) if (k !== own && k.startsWith(prefix)) map.delete(k);
        };
        purge(this.nodes);
        purge(this.keyEls);
        purge(this.valueEls);
        this.buildBody(handle);
    }

    private pageFor(handle: NodeHandle): PageWindow {
        return this.pages.get(handle.key) ?? FIRST_PAGE;
    }

    private viewFor(handle: NodeHandle): ArrayView {
        return this.arrayViews.get(handle.key) ?? defaultArrayView(handle.value as JsonArray);
    }

    private orderFor(arr: JsonArray, sort: SortState | undefined): number[] {
        const order = arr.map((_, i) => i);
        if (!sort) return order;
        const valueAt = (i: number): JsonValue | undefined => {
            const item = arr[i];
            if (sort.column === VALUE_COLUMN) return isPlainObject(item) ? undefined : item;
            return isPlainObject(item) && hasOwn(item, sort.column) ? item[sort.column] : undefined;
        };
        order.sort((a, b) => {
            const va = valueAt(a);
            const vb = valueAt(b);
            const missingA = va === undefined || va === null;
            const missingB = vb === undefined || vb === null;
            if (missingA || missingB) return missingA && missingB ? a - b : missingA ? 1 : -1; // blanks last
            return compareValues(va, vb) * sort.direction || a - b;
        });
        return order;
    }

    private ensureInPage(handle: NodeHandle, segment: string | number): void {
        let position: number;
        if (Array.isArray(handle.value)) {
            if (typeof segment !== 'number') return;
            const sort = this.sorts.get(handle.key);
            const sortedTable = sort && handle.value.some(isPlainObject) && this.viewFor(handle) === 'table';
            position = sortedTable ? this.orderFor(handle.value, sort).indexOf(segment) : segment;
        } else {
            position = Object.keys(handle.value).indexOf(String(segment));
        }
        const { start, count } = this.pageFor(handle);
        if (position >= start && position < start + count) return;
        // Jump to the page that holds the target instead of rendering everything before it.
        this.pages.set(handle.key, { start: Math.floor(position / PAGE_SIZE) * PAGE_SIZE, count: PAGE_SIZE });
        if (handle.built) this.rebuild(handle);
    }

    private runAction(button: HTMLElement): void {
        const handle = this.nodes.get(button.dataset.jgTarget ?? '');
        const action = button.dataset.jgAction;
        if (!handle || !action) return;
        const column = button.dataset.jgColumn;

        switch (action) {
            case 'view-cards':
            case 'view-table':
                this.arrayViews.set(handle.key, action === 'view-table' ? 'table' : 'cards');
                break;
            case 'sort': {
                if (column === undefined) return;
                const current = this.sorts.get(handle.key);
                if (!current || current.column !== column) this.sorts.set(handle.key, { column, direction: 1 });
                else if (current.direction === 1) this.sorts.set(handle.key, { column, direction: -1 });
                else this.sorts.delete(handle.key);
                this.pages.delete(handle.key); // a new order starts at the top
                break;
            }
            case 'more': {
                const page = this.pageFor(handle);
                this.pages.set(handle.key, { start: page.start, count: page.count + PAGE_SIZE });
                break;
            }
            case 'earlier': {
                const page = this.pageFor(handle);
                const start = Math.max(0, page.start - PAGE_SIZE);
                this.pages.set(handle.key, { start, count: page.count + (page.start - start) });
                break;
            }
            case 'first':
                this.pages.set(handle.key, FIRST_PAGE);
                break;
            case 'all':
                this.pages.set(handle.key, { start: 0, count: Infinity });
                break;
            case 'csv':
                this.options.onExportCsv?.(handle.path);
                return;
            default:
                return;
        }
        this.rebuild(handle);

        // The clicked button was replaced; keep keyboard focus in the same place.
        const replacement = Array.from(handle.body.querySelectorAll<HTMLElement>('[data-jg-action]')).find(
            (b) => b.dataset.jgTarget === handle.key && b.dataset.jgAction === action && b.dataset.jgColumn === column,
        );
        (replacement ?? handle.toggle).focus();
    }

    // -- Rendering ------------------------------------------------------------

    private renderValue(value: JsonValue, path: JsonPath, depth: number): HTMLElement {
        return isContainer(value) ? this.renderNode(value, path, depth) : this.renderPrimitive(value, path);
    }

    private renderNode(value: JsonObject | JsonArray, path: JsonPath, depth: number): HTMLElement {
        const isArray = Array.isArray(value);
        const count = isArray ? value.length : Object.keys(value).length;
        if (count === 0) {
            const empty = el('span', 'jg-value jg-empty', isArray ? '[]' : '{}');
            empty.title = isArray ? 'Empty list' : 'Empty object';
            return empty;
        }

        const key = pathKey(path);
        const wrap = el('div', 'jg-node');
        const toggle = el('button', 'jg-toggle');
        toggle.type = 'button';
        toggle.dataset.jgNode = key;
        toggle.append(el('span', 'jg-sign'), el('span', 'jg-count', plural(count, isArray ? 'item' : 'key')));
        const preview = previewOf(value);
        if (preview) toggle.append(el('span', 'jg-preview', preview));

        const body = el('div', 'jg-node-body');
        const handle: NodeHandle = { key, path, value, depth, toggle, body, built: false };
        this.nodes.set(key, handle);
        wrap.append(toggle, body);

        if (this.expanded.has(key)) this.buildBody(handle);
        else body.hidden = true;
        this.updateToggle(handle);
        return wrap;
    }

    private renderPrimitive(value: JsonValue, path: JsonPath): HTMLElement {
        const last = path[path.length - 1];
        const ownerKey = typeof last === 'number' ? path[path.length - 2] : last;
        let node: HTMLElement;
        let annotation: string | null = null;

        if (typeof value === 'string') {
            if (value === '') {
                node = el('span', 'jg-value jg-string jg-empty', '""');
                node.title = 'Empty string';
            } else if (ownerKey === '@type' && /^[A-Za-z][A-Za-z0-9]*$/.test(value)) {
                node = this.link(value, `https://schema.org/${value}`, `Open ${value} on schema.org`, 'jg-schema-type');
            } else if (value.length < 2048 && URL_PATTERN.test(value)) {
                node = this.link(value, value, 'Open in a new tab');
            } else {
                node = el('span', 'jg-value jg-string', value);
            }
        } else if (typeof value === 'number') {
            node = el('span', 'jg-value jg-number', String(value));
            annotation = describeTimestamp(typeof last === 'string' ? last : undefined, value);
        } else if (value instanceof LosslessNumber) {
            node = el('span', 'jg-value jg-number jg-exact', value.raw);
            node.title = 'Shown exactly as written. JavaScript would round this number, so it is kept as text.';
        } else if (typeof value === 'boolean') {
            node = el('span', 'jg-value jg-boolean', String(value));
        } else {
            node = el('span', 'jg-value jg-null', 'null');
        }

        this.registerValue(node, path);
        if (!annotation) return node;
        const wrap = el('span', 'jg-primitive');
        wrap.append(node, el('span', 'jg-annotation', annotation));
        return wrap;
    }

    private link(text: string, href: string, title: string, extraClass = ''): HTMLAnchorElement {
        const a = el('a', `jg-value jg-string jg-link ${extraClass}`.trim(), text);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.title = title;
        return a;
    }

    private registerKey(node: HTMLElement, path: JsonPath): void {
        const key = pathKey(path);
        node.dataset.jgKey = key;
        this.keyEls.set(key, node);
        this.applyStateClasses(node, key, 'k');
    }

    private registerValue(node: HTMLElement, path: JsonPath): void {
        const key = pathKey(path);
        node.dataset.jgValue = key;
        this.valueEls.set(key, node);
        this.applyStateClasses(node, key, 'v');
    }

    private applyStateClasses(node: HTMLElement, key: string, kind: 'k' | 'v'): void {
        if (this.selectedKey === key) node.classList.add('jg-selected');
        if (this.matchKeys.has(kind + key)) node.classList.add('jg-match');
        if (this.activeMatchKey === kind + key) node.classList.add('jg-match-active');
    }

    private keyButton(label: string, path: JsonPath, extraClass = ''): HTMLButtonElement {
        const button = el('button', `jg-key ${extraClass}`.trim(), label);
        button.type = 'button';
        this.registerKey(button, path);
        return button;
    }

    private actionButton(action: string, target: string, label: string, className: string): HTMLButtonElement {
        const button = el('button', className, label);
        button.type = 'button';
        button.dataset.jgAction = action;
        button.dataset.jgTarget = target;
        return button;
    }

    private indexHeader(index: number, path: JsonPath): HTMLTableCellElement {
        const th = el('th', 'jg-key-cell jg-index-cell');
        th.scope = 'row';
        th.append(this.keyButton(String(index), path, 'jg-index'));
        return th;
    }

    /** Rows above and below a paged object or list. Either may be null. */
    private pagerRows(handle: NodeHandle, total: number, colSpan: number): { before: HTMLTableRowElement | null; after: HTMLTableRowElement | null } {
        const { start, count } = this.pageFor(handle);
        const end = Math.min(total, start + count);
        const summary = `Showing ${(start + 1).toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()}.`;
        const row = (buttons: HTMLButtonElement[]) => {
            const tr = el('tr', 'jg-more-row');
            const td = el('td');
            td.colSpan = colSpan;
            td.append(el('span', 'jg-more-text', summary), ...buttons);
            tr.append(td);
            return tr;
        };
        const before = start > 0
            ? row([
                this.actionButton('earlier', handle.key, `Show ${Math.min(PAGE_SIZE, start).toLocaleString()} earlier`, 'jg-chip'),
                this.actionButton('first', handle.key, 'Back to start', 'jg-chip'),
            ])
            : null;
        const afterButtons = [this.actionButton('more', handle.key, `Show ${Math.min(PAGE_SIZE, total - end).toLocaleString()} more`, 'jg-chip')];
        if (total <= 5000) afterButtons.push(this.actionButton('all', handle.key, `Show all ${total.toLocaleString()}`, 'jg-chip'));
        const after = end < total ? row(afterButtons) : null;
        return { before, after };
    }

    /** Wraps body rows with the pager rows when the content is paged. */
    private appendPaged(tbody: HTMLElement, handle: NodeHandle, total: number, colSpan: number, rows: HTMLTableRowElement[]): void {
        const { before, after } = this.pagerRows(handle, total, colSpan);
        if (before) tbody.append(before);
        tbody.append(...rows);
        if (after) tbody.append(after);
    }

    /** The positions (0-based, in display order) that the current page shows. */
    private pageSlice<T>(handle: NodeHandle, items: T[]): T[] {
        const { start, count } = this.pageFor(handle);
        return items.slice(start, start + count);
    }

    private renderObject(handle: NodeHandle): HTMLElement {
        const obj = handle.value as JsonObject;
        const keys = Object.keys(obj);
        const table = el('table', 'jg-table');
        const tbody = el('tbody');
        const rows = this.pageSlice(handle, keys).map((key) => {
            const childPath = [...handle.path, key];
            const tr = el('tr');
            const th = el('th', 'jg-key-cell');
            th.scope = 'row';
            th.append(this.keyButton(key, childPath));
            const td = el('td', 'jg-value-cell');
            td.append(this.renderValue(obj[key], childPath, handle.depth + 1));
            tr.append(th, td);
            return tr;
        });
        this.appendPaged(tbody, handle, keys.length, 2, rows);
        table.append(tbody);
        return table;
    }

    private renderArray(handle: NodeHandle): HTMLElement {
        const arr = handle.value as JsonArray;
        if (!arr.some(isPlainObject)) return this.renderList(handle);

        const view = this.viewFor(handle);
        const wrap = el('div', 'jg-array');
        const toolbar = el('div', 'jg-array-toolbar');
        const group = el('div', 'jg-segmented');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', 'Show items as');
        for (const [mode, label] of [['cards', 'Cards'], ['table', 'Table']] as const) {
            const button = this.actionButton(`view-${mode}`, handle.key, label, 'jg-chip');
            button.setAttribute('aria-pressed', String(view === mode));
            group.append(button);
        }
        toolbar.append(group, this.actionButton('csv', handle.key, 'Export CSV', 'jg-chip'));
        wrap.append(toolbar, view === 'table' ? this.renderDataTable(handle) : this.renderCards(handle));
        return wrap;
    }

    /** Lists of plain values (or lists of lists). */
    private renderList(handle: NodeHandle): HTMLElement {
        const arr = handle.value as JsonArray;
        const table = el('table', 'jg-table');
        const tbody = el('tbody');
        const rows = this.pageSlice(handle, arr.map((_, i) => i)).map((i) => {
            const childPath = [...handle.path, i];
            const tr = el('tr');
            const td = el('td', 'jg-value-cell');
            td.append(this.renderValue(arr[i], childPath, handle.depth + 1));
            tr.append(this.indexHeader(i, childPath), td);
            return tr;
        });
        this.appendPaged(tbody, handle, arr.length, 2, rows);
        table.append(tbody);
        return table;
    }

    /** Each object as a vertical card of key/value rows. Good for wide objects. */
    private renderCards(handle: NodeHandle): HTMLElement {
        const arr = handle.value as JsonArray;
        const table = el('table', 'jg-table jg-cards');
        const tbody = el('tbody');
        const rows = this.pageSlice(handle, arr.map((_, i) => i)).map((i) => {
            const item = arr[i];
            const itemPath = [...handle.path, i];
            const tr = el('tr');
            const td = el('td', 'jg-card-cell');
            if (isPlainObject(item) && Object.keys(item).length) {
                const card = el('div', 'jg-card');
                for (const key of Object.keys(item)) {
                    const childPath = [...itemPath, key];
                    const row = el('div', 'jg-card-row');
                    const valueCell = el('div', 'jg-card-value');
                    valueCell.append(this.renderValue(item[key], childPath, handle.depth + 2));
                    row.append(this.keyButton(key, childPath, 'jg-card-key'), valueCell);
                    card.append(row);
                }
                td.append(card);
            } else {
                td.append(this.renderValue(item, itemPath, handle.depth + 1));
            }
            tr.append(this.indexHeader(i, itemPath), td);
            return tr;
        });
        this.appendPaged(tbody, handle, arr.length, 2, rows);
        table.append(tbody);
        return table;
    }

    /** Objects as rows, keys as sortable columns. Good for API rows and exports. */
    private renderDataTable(handle: NodeHandle): HTMLElement {
        const arr = handle.value as JsonArray;
        const columns = tableColumns(arr);
        const sort = this.sorts.get(handle.key);
        const sizingByCol = new Map<string, ColumnSizing>();
        for (const column of columns) {
            sizingByCol.set(column, measureColumnSizing(arr, column));
        }

        const scrollWrap = el('div', 'jg-table-scroll');
        const table = el('table', 'jg-table jg-data-table');
        const thead = el('thead');
        const headRow = el('tr');
        const corner = el('th', 'jg-index-head', '#');
        corner.scope = 'col';
        headRow.append(corner);
        for (const column of columns) {
            const sizing = sizingByCol.get(column)!;
            const th = el('th', sizing.colClass);
            th.scope = 'col';
            th.style.minWidth = `${sizing.minWidthPx}px`;
            th.style.maxWidth = `${sizing.maxWidthPx}px`;
            const direction = sort?.column === column ? sort.direction : 0;
            th.setAttribute('aria-sort', direction === 1 ? 'ascending' : direction === -1 ? 'descending' : 'none');
            const button = this.actionButton('sort', handle.key, column === VALUE_COLUMN ? '(value)' : column, 'jg-sort');
            button.dataset.jgColumn = column;
            button.title = 'Sort by this column';
            const icon = el('span', 'jg-sort-icon', direction === 1 ? '▲' : direction === -1 ? '▼' : '');
            icon.setAttribute('aria-hidden', 'true');
            button.append(icon);
            th.append(button);
            headRow.append(th);
        }
        thead.append(headRow);

        const tbody = el('tbody');
        const rows = this.pageSlice(handle, this.orderFor(arr, sort)).map((i) => {
            const item = arr[i];
            const tr = el('tr');
            tr.append(this.indexHeader(i, [...handle.path, i]));
            for (const column of columns) {
                const sizing = sizingByCol.get(column)!;
                const td = el('td', `jg-data-cell ${sizing.colClass}${sizing.isNumericLike ? ' jg-cell-num' : ''}`);
                td.style.minWidth = `${sizing.minWidthPx}px`;
                td.style.maxWidth = `${sizing.maxWidthPx}px`;
                if (column === VALUE_COLUMN && !isPlainObject(item)) {
                    td.append(this.renderValue(item, [...handle.path, i], handle.depth + 1));
                } else if (column !== VALUE_COLUMN && isPlainObject(item) && hasOwn(item, column)) {
                    const cellPath = [...handle.path, i, column];
                    this.registerKey(td, cellPath);
                    td.append(this.renderValue(item[column], cellPath, handle.depth + 2));
                } else {
                    td.classList.add('jg-missing');
                }
                tr.append(td);
            }
            return tr;
        });
        this.appendPaged(tbody, handle, arr.length, columns.length + 1, rows);
        table.append(thead, tbody);
        scrollWrap.append(table);
        return scrollWrap;
    }
}
