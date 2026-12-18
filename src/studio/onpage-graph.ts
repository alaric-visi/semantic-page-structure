/**
 * Interactive D3 + HTML5 Canvas Knowledge Graph for On-Page Analysis:
 * - Elliptical Louvain topic anchors + d3.forceSimulation layout
 * - d3.polygonHull smooth topic envelopes + Ochiai strength curved links
 * - Screen-space collision-avoiding labels
 * - d3.zoom pan/zoom, d3.drag node pinning, hover neighbourhood highlight,
 *   live term search, link-strength filter slider, cluster isolation, fullscreen & PNG export
 */
import * as d3 from 'd3';
import {
  clampNumber,
  compute2dContainmentWorldBox,
  ensureNodeInViewport2D,
} from './graph-bounds';
import type {
  OnPageTerm,
  OnPageTermGraph,
  OnPageTermSet,
} from '../lib/onpage-keyword-service';

interface GraphNode extends d3.SimulationNodeDatum {
  i: number;
  key: string;
  word: string;
  freq: number;
  density?: number;
  lift?: number;
  forms?: string[];
  also?: string[];
  intent: string | null;
  topic: number;
  r: number;
  pinned: boolean;
  links: GraphLink[];
  x: number;
  y: number;
}

interface GraphLink extends d3.SimulationLinkDatum<GraphNode> {
  source: GraphNode;
  target: GraphNode;
  strength: number;
  shared: number;
  inner: boolean;
}

interface GraphTopic {
  index: number;
  name: string;
  members: GraphNode[];
  anchor: { x: number; y: number };
}

interface GraphScene {
  nodes: GraphNode[];
  links: GraphLink[];
  topics: GraphTopic[];
}

export interface OnPageGraphMount {
  canvas: HTMLCanvasElement;
  frame: HTMLElement;
  tooltip: HTMLElement;
  legendEl: HTMLElement;
  summaryEl: HTMLElement;
  searchInput: HTMLInputElement;
  strengthInput: HTMLInputElement;
  strengthValEl: HTMLElement;
  labelsInput: HTMLInputElement;
  zoomInBtn: HTMLButtonElement;
  zoomOutBtn: HTMLButtonElement;
  fitBtn: HTMLButtonElement;
  expandBtn: HTMLButtonElement;
  pngBtn: HTMLButtonElement;
}

export interface OnPageGraphCallbacks {
  onSelectTerm: (term: { word: string; key: string; also?: string[] }) => void;
  titleLabel: () => string;
}

const TOPIC_PALETTE = [
  '#3fb3a6',
  '#e2775a',
  '#d0a035',
  '#c784d6',
  '#7fd8cc',
  '#9cc14a',
  '#63a4ff',
  '#f29e4c',
];

const SURFACE_BG = '#121315';
const TEXT_INK = '#ece8df';
const MUTED_INK = '#a19d95';
const LINK_OUTER = '#4c5260';
const FONT_FAMILY = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

const MIN_RADIUS = 5;
const MAX_RADIUS = 19;
const HULL_PAD = 18;
const HIT_RADIUS = 12;
const STATIC_TICKS = 260;

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function topicColour(index: number): string {
  return TOPIC_PALETTE[((index % TOPIC_PALETTE.length) + TOPIC_PALETTE.length) % TOPIC_PALETTE.length];
}

function topicAnchors(sizes: number[], aspect: number): Array<{ x: number; y: number }> {
  if (sizes.length <= 1) return sizes.map(() => ({ x: 0, y: 0 }));
  const ring = 62 + 24 * sizes.length + 8 * Math.sqrt(sizes.reduce((s, n) => s + n, 0));
  const wide = Math.min(2.2, Math.max(1, aspect));
  const tall = Math.min(2.2, Math.max(1, 1 / aspect));
  const start = aspect >= 1 ? Math.PI : -Math.PI / 2;
  return sizes.map((_, t) => {
    const angle = start + (t * 2 * Math.PI) / sizes.length;
    return { x: Math.cos(angle) * ring * wide, y: Math.sin(angle) * ring * tall };
  });
}

function otherEnd(l: GraphLink, n: GraphNode): GraphNode {
  return l.source === n ? l.target : l.source;
}

export class OnPageGraphController {
  private readonly dom: OnPageGraphMount;
  private readonly cb: OnPageGraphCallbacks;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly zoomBehavior: d3.ZoomBehavior<HTMLCanvasElement, unknown>;

  private scene: GraphScene | null = null;
  private sim: d3.Simulation<GraphNode, GraphLink> | null = null;
  private set: OnPageTermSet = 'frequency';
  private graphData: OnPageTermGraph | null = null;

  private transform: d3.ZoomTransform = d3.zoomIdentity;
  private width = 880;
  private height = 460;
  private dpr = 1;
  private hover: GraphNode | null = null;
  private selectedKey: string | null = null;
  private isolated: number | null = null;
  private searchQuery = '';
  private minStrength = 0;
  private showLabels = true;
  private expanded = false;
  private suppressClick = false;
  private resizeObs: ResizeObserver;

  constructor(mount: OnPageGraphMount, callbacks: OnPageGraphCallbacks) {
    this.dom = mount;
    this.cb = callbacks;
    const ctx = mount.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;

    this.zoomBehavior = d3
      .zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.25, 4])
      .filter((event: Event) => {
        if (event.type === 'wheel') return true;
        return !(event as MouseEvent).button;
      })
      .on('zoom', (event: d3.D3ZoomEvent<HTMLCanvasElement, unknown>) => {
        this.transform = event.transform;
        this.draw();
      });

    interface DragSubject {
      node: GraphNode;
      x: number;
      y: number;
    }

    let dragStartX = 0;
    let dragStartY = 0;
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    let didDrag = false;

    const dragBehavior = d3
      .drag<HTMLCanvasElement, unknown, DragSubject | undefined>()
      .container(mount.canvas)
      .filter((event: MouseEvent) => !event.ctrlKey && !event.button)
      .subject((event: d3.D3DragEvent<HTMLCanvasElement, unknown, DragSubject | undefined>) => {
        const hit = this.nodeAtScreen(event.x, event.y);
        return hit ? { node: hit, x: event.x, y: event.y } : undefined;
      })
      .on('start', (event) => {
        const sub = event.subject;
        if (!sub) return;
        dragStartX = event.x;
        dragStartY = event.y;
        grabOffsetX = event.x - this.transform.applyX(sub.node.x);
        grabOffsetY = event.y - this.transform.applyY(sub.node.y);
        didDrag = false;
        this.hideTooltip();
      })
      .on('drag', (event) => {
        const sub = event.subject;
        if (!sub) return;
        const { node } = sub;
        if (!didDrag && Math.hypot(event.x - dragStartX, event.y - dragStartY) < 4) {
          return;
        }
        if (!didDrag) {
          didDrag = true;
          this.suppressClick = true;
          node.pinned = true;
          mount.canvas.style.cursor = 'grabbing';
          this.sim?.alphaTarget(0.22).restart();
        }
        const safeSx = clampNumber(event.x - grabOffsetX, 28, Math.max(29, this.width - 28));
        const safeSy = clampNumber(event.y - grabOffsetY, 28, Math.max(29, this.height - 28));
        node.fx = this.transform.invertX(safeSx);
        node.fy = this.transform.invertY(safeSy);
        node.x = node.fx;
        node.y = node.fy;
        this.applyContainment();
        this.draw();
      })
      .on('end', () => {
        if (didDrag) {
          this.sim?.alphaTarget(0);
          this.updateZoomExtent();
          mount.canvas.style.cursor = this.hover ? 'pointer' : 'grab';
          didDrag = false;
          setTimeout(() => {
            this.suppressClick = false;
          }, 0);
        }
      });

    d3.select(mount.canvas).call(dragBehavior).call(this.zoomBehavior);
    mount.canvas.style.removeProperty('touch-action');

    this.bindEvents();
    this.resizeObs = new ResizeObserver(() => this.measureAndResize());
    this.resizeObs.observe(mount.canvas);
    this.measureAndResize();
  }

  destroy(): void {
    this.sim?.stop();
    this.resizeObs.disconnect();
  }

  setData(
    terms: ReadonlyArray<OnPageTerm & { also?: string[] }>,
    graph: OnPageTermGraph,
    set: OnPageTermSet,
    selectedKey: string | null
  ): void {
    this.set = set;
    this.graphData = graph;
    this.selectedKey = selectedKey;
    this.isolated = null;

    const aspect = Math.max(0.8, this.width / Math.max(1, this.height));
    const shown = terms.slice(0, graph.nodes);
    const maxFreq = Math.max(1, ...shown.map((t) => t.freq));
    const centres = topicAnchors(
      graph.topics.map((t) => t.members.length),
      aspect
    );
    const seen = new Map<number, number>();
    const prevByKey = new Map((this.scene?.nodes ?? []).map((n) => [n.key, n]));

    const nodes: GraphNode[] = shown.map((t, i) => {
      const topic = graph.clusters[i] ?? -1;
      const prior = prevByKey.get(t.key);
      const k = seen.get(topic) ?? 0;
      seen.set(topic, k + 1);
      const centre = topic >= 0 && centres[topic] ? centres[topic] : { x: 0, y: 0 };
      const spread = topic >= 0 ? 15 : 42;
      return {
        i,
        key: t.key,
        word: t.word,
        freq: t.freq,
        density: t.density,
        lift: t.lift,
        forms: t.forms,
        also: t.also,
        intent: t.intent,
        topic,
        r: MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * Math.sqrt(t.freq / maxFreq),
        pinned: prior?.pinned ?? false,
        links: [],
        x: prior?.x ?? centre.x + Math.cos(k * 2.39996) * spread * Math.sqrt(k + 1),
        y: prior?.y ?? centre.y + Math.sin(k * 2.39996) * spread * Math.sqrt(k + 1),
        fx: prior?.pinned ? prior.fx : undefined,
        fy: prior?.pinned ? prior.fy : undefined,
      };
    });

    const links: GraphLink[] = graph.edges
      .filter((e) => e.a < nodes.length && e.b < nodes.length)
      .map((e) => ({
        source: nodes[e.a],
        target: nodes[e.b],
        strength: e.strength,
        shared: e.shared,
        inner: nodes[e.a].topic >= 0 && nodes[e.a].topic === nodes[e.b].topic,
      }));
    for (const l of links) {
      l.source.links.push(l);
      l.target.links.push(l);
    }

    const topics: GraphTopic[] = graph.topics.map((t, index) => ({
      index,
      name: t.name,
      members: t.members.map((m) => nodes[m]).filter(Boolean),
      anchor: centres[index] ?? { x: 0, y: 0 },
    }));

    this.scene = { nodes, links, topics };
    this.sim?.stop();

    const anchorOf = (n: GraphNode) => topics[n.topic]?.anchor ?? { x: 0, y: 0 };
    const degree = (n: GraphNode) => Math.max(1, n.links.length);

    this.sim = d3
      .forceSimulation<GraphNode, GraphLink>(nodes)
      .force(
        'link',
        d3
          .forceLink<GraphNode, GraphLink>(links)
          .distance((l) => l.source.r + l.target.r + 28 + (1 - l.strength) * 70)
          .strength((l) => (0.25 + 0.75 * l.strength) / Math.min(degree(l.source), degree(l.target)))
      )
      .force('charge', d3.forceManyBody<GraphNode>().strength((n) => -95 - n.r * 5).distanceMax(420))
      .force('collide', d3.forceCollide<GraphNode>((n) => n.r + 8).strength(0.9))
      .force('x', d3.forceX<GraphNode>((n) => anchorOf(n).x).strength((n) => (n.topic >= 0 ? 0.09 : 0.025)))
      .force('y', d3.forceY<GraphNode>((n) => anchorOf(n).y).strength((n) => (n.topic >= 0 ? 0.09 : 0.025)))
      .stop();

    this.sim.tick(STATIC_TICKS);
    this.applyContainment();
    this.sim.on('tick', () => {
      this.applyContainment();
      this.draw();
    });

    this.renderLegend();
    this.updateZoomExtent();
    this.fit(false);
  }

  setSelectedKey(key: string | null): void {
    this.selectedKey = key;
    this.draw();
  }

  private applyContainment(): void {
    if (!this.scene || !this.scene.nodes.length) return;
    const nodes = this.scene.nodes;
    const avgRadius = nodes.reduce((s, n) => s + n.r, 0) / nodes.length;
    const { crowded, worldBox } = compute2dContainmentWorldBox({
      nodeCount: nodes.length,
      avgRadius,
      width: this.width,
      height: this.height,
    });
    if (crowded) return;
    for (const n of nodes) {
      if (n.pinned) continue;
      const minX = worldBox.minX + n.r;
      const maxX = worldBox.maxX - n.r;
      const minY = worldBox.minY + n.r;
      const maxY = worldBox.maxY - n.r;
      if (n.x < minX) {
        n.x = minX;
        if ((n.vx ?? 0) < 0) n.vx = 0;
      } else if (n.x > maxX) {
        n.x = maxX;
        if ((n.vx ?? 0) > 0) n.vx = 0;
      }
      if (n.y < minY) {
        n.y = minY;
        if ((n.vy ?? 0) < 0) n.vy = 0;
      } else if (n.y > maxY) {
        n.y = maxY;
        if ((n.vy ?? 0) > 0) n.vy = 0;
      }
    }
  }

  private updateZoomExtent(): void {
    if (!this.scene || !this.scene.nodes.length) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const n of this.scene.nodes) {
      x0 = Math.min(x0, n.x - n.r - 40);
      y0 = Math.min(y0, n.y - n.r - 40);
      x1 = Math.max(x1, n.x + n.r + 40);
      y1 = Math.max(y1, n.y + n.r + 40);
    }
    const padW = Math.max(120, this.width * 0.45);
    const padH = Math.max(100, this.height * 0.45);
    this.zoomBehavior.translateExtent([
      [x0 - padW, y0 - padH],
      [x1 + padW, y1 + padH],
    ]);
  }

  private ensureNodeInViewport(node: GraphNode): void {
    if (!this.scene || !this.scene.nodes.length) return;
    const avgRadius = this.scene.nodes.reduce((s, n) => s + n.r, 0) / this.scene.nodes.length;
    const { crowded } = compute2dContainmentWorldBox({
      nodeCount: this.scene.nodes.length,
      avgRadius,
      width: this.width,
      height: this.height,
    });

    // When not crowded and at normal overview zoom, if any nodes slipped outside the frame, fit all inside cleanly
    if (!crowded && this.transform.k <= 1.25) {
      const t = this.transform;
      const anyOutside = this.scene.nodes.some((n) => {
        const sx = t.applyX(n.x);
        const sy = t.applyY(n.y);
        const rPx = n.r * t.k;
        return (
          sx - rPx - 14 < 8 ||
          sx + rPx + 14 > this.width - 8 ||
          sy - rPx - 12 < 8 ||
          sy + rPx + 20 > this.height - 8
        );
      });
      if (anyOutside) {
        this.fit(true);
        return;
      }
    }

    const adj = ensureNodeInViewport2D({
      nodeX: node.x,
      nodeY: node.y,
      nodeR: node.r,
      transform: this.transform,
      width: this.width,
      height: this.height,
    });
    if (adj.changed) {
      const next = d3.zoomIdentity.translate(adj.x, adj.y).scale(adj.k);
      d3.select(this.dom.canvas).transition().duration(240).call(this.zoomBehavior.transform, next);
    }
  }

  private measureAndResize(): void {
    const rect = this.dom.frame.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || this.dom.canvas.clientWidth || 880));
    const h = this.expanded
      ? Math.max(460, window.innerHeight - 160)
      : Math.max(420, Math.round(rect.height || 460));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.dom.canvas.width = Math.round(w * this.dpr);
    this.dom.canvas.height = Math.round(h * this.dpr);
    this.dom.canvas.style.width = `${w}px`;
    this.dom.canvas.style.height = `${h}px`;
    this.updateZoomExtent();
    this.draw();
  }

  private nodeAtScreen(sx: number, sy: number): GraphNode | null {
    if (!this.scene) return null;
    const gx = this.transform.invertX(sx);
    const gy = this.transform.invertY(sy);
    const k = this.transform.k;
    let best: GraphNode | null = null;
    let bestDist = Infinity;
    for (const n of this.scene.nodes) {
      const d = Math.hypot(n.x - gx, n.y - gy);
      if (d <= Math.max(n.r + 2 / k, HIT_RADIUS / k) && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  private bindEvents(): void {
    const { canvas } = this.dom;

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = this.nodeAtScreen(sx, sy);
      if (hit !== this.hover) {
        this.hover = hit;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        this.draw();
      }
      if (hit) this.showTooltip(hit, sx, sy);
      else this.hideTooltip();
    });

    canvas.addEventListener('mouseleave', () => {
      this.hover = null;
      this.hideTooltip();
      this.draw();
    });

    canvas.addEventListener('click', (e) => {
      if (this.suppressClick) {
        this.suppressClick = false;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const hit = this.nodeAtScreen(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        this.selectedKey = hit.key;
        this.ensureNodeInViewport(hit);
        this.draw();
        this.cb.onSelectTerm({ word: hit.word, key: hit.key, also: hit.also });
      }
    });

    canvas.addEventListener('dblclick', (e) => {
      const rect = canvas.getBoundingClientRect();
      const hit = this.nodeAtScreen(e.clientX - rect.left, e.clientY - rect.top);
      if (hit && hit.pinned) {
        hit.pinned = false;
        hit.fx = undefined;
        hit.fy = undefined;
        this.sim?.alpha(0.3).restart();
      }
    });

    this.dom.searchInput.addEventListener('input', () => {
      this.searchQuery = this.dom.searchInput.value.trim().toLowerCase();
      this.draw();
    });

    this.dom.strengthInput.addEventListener('input', () => {
      this.minStrength = Number(this.dom.strengthInput.value) / 100;
      this.dom.strengthValEl.textContent = `${Math.round(this.minStrength * 100)}%`;
      this.draw();
    });

    this.dom.labelsInput.addEventListener('change', () => {
      this.showLabels = this.dom.labelsInput.checked;
      this.draw();
    });

    this.dom.zoomInBtn.addEventListener('click', () => {
      d3.select(canvas).transition().duration(220).call(this.zoomBehavior.scaleBy, 1.35);
    });

    this.dom.zoomOutBtn.addEventListener('click', () => {
      d3.select(canvas).transition().duration(220).call(this.zoomBehavior.scaleBy, 1 / 1.35);
    });

    this.dom.fitBtn.addEventListener('click', () => this.fit(true));

    this.dom.expandBtn.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.dom.frame.classList.toggle('is-fullscreen', this.expanded);
      this.dom.expandBtn.textContent = this.expanded ? 'Exit full screen' : 'Full screen';
      requestAnimationFrame(() => {
        this.measureAndResize();
        this.fit(false);
      });
    });

    this.dom.pngBtn.addEventListener('click', () => this.downloadPng());
  }

  private fit(animate: boolean): void {
    if (!this.scene || !this.scene.nodes.length) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const n of this.scene.nodes) {
      x0 = Math.min(x0, n.x - n.r - 24);
      y0 = Math.min(y0, n.y - n.r - 24);
      x1 = Math.max(x1, n.x + n.r + 24);
      y1 = Math.max(y1, n.y + n.r + 24);
    }
    const bw = Math.max(1, x1 - x0);
    const bh = Math.max(1, y1 - y0);
    const scale = Math.max(0.25, Math.min(1.4, Math.min((this.width - 40) / bw, (this.height - 40) / bh)));
    const tx = this.width / 2 - ((x0 + x1) / 2) * scale;
    const ty = this.height / 2 - ((y0 + y1) / 2) * scale;
    const next = d3.zoomIdentity.translate(tx, ty).scale(scale);
    const sel = d3.select(this.dom.canvas);
    if (animate) sel.transition().duration(300).call(this.zoomBehavior.transform, next);
    else sel.call(this.zoomBehavior.transform, next);
  }

  private showTooltip(n: GraphNode, sx: number, sy: number): void {
    const { tooltip } = this.dom;
    const meta =
      this.set === 'related'
        ? `${n.freq} near keywords · ${n.lift ?? '—'}× lift`
        : this.set === 'entities'
          ? `${n.freq} mentions`
          : `${n.freq} uses${typeof n.density === 'number' ? ` · ${n.density.toFixed(2)}%` : ''}`;
    const topicName = n.topic >= 0 && this.scene?.topics[n.topic] ? this.scene.topics[n.topic].name : 'Unclustered';
    tooltip.innerHTML = `<strong>${n.word}</strong><div>${meta}</div><div class="op-gtip-topic">${topicName}</div>`;
    tooltip.style.left = `${Math.min(this.width - 180, Math.max(10, sx + 14))}px`;
    tooltip.style.top = `${Math.max(10, sy - 14)}px`;
    tooltip.hidden = false;
  }

  private hideTooltip(): void {
    this.dom.tooltip.hidden = true;
  }

  private renderLegend(): void {
    if (!this.scene || !this.graphData) return;
    const { topics } = this.scene;
    const visibleLinks = this.graphData.edges.filter((e) => e.strength >= this.minStrength).length;
    this.dom.summaryEl.textContent = `${this.scene.nodes.length} terms · ${visibleLinks} Ochiai links · ${topics.length} Louvain topic clusters`;

    if (!topics.length) {
      this.dom.legendEl.innerHTML = '<span class="muted">No multi-term topic clusters formed at this sample size.</span>';
      return;
    }

    this.dom.legendEl.innerHTML = topics
      .map((t) => {
        const active = this.isolated === t.index;
        return `<button type="button" class="op-topic-pill ${active ? 'is-isolated' : ''}" data-topic-idx="${t.index}"><span class="op-topic-swatch" style="background:${topicColour(t.index)}"></span><span>${t.name} (${t.members.length})</span></button>`;
      })
      .join('');

    this.dom.legendEl.querySelectorAll<HTMLButtonElement>('[data-topic-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.topicIdx);
        this.isolated = this.isolated === idx ? null : idx;
        this.renderLegend();
        this.draw();
      });
    });
  }

  private downloadPng(): void {
    const out = document.createElement('canvas');
    out.width = this.dom.canvas.width;
    out.height = this.dom.canvas.height + Math.round(32 * this.dpr);
    const octx = out.getContext('2d');
    if (!octx) return;
    octx.fillStyle = SURFACE_BG;
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(this.dom.canvas, 0, 0);
    octx.fillStyle = MUTED_INK;
    octx.font = `${Math.round(12 * this.dpr)}px ${FONT_FAMILY}`;
    octx.fillText(
      `On-Page Knowledge Graph (${this.set}) — ${this.cb.titleLabel()}`,
      Math.round(14 * this.dpr),
      out.height - Math.round(10 * this.dpr)
    );
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `knowledge-graph-${this.set}.png`;
    a.click();
  }

  draw(): void {
    const { ctx } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = SURFACE_BG;
    ctx.fillRect(0, 0, this.width, this.height);

    if (!this.scene || !this.scene.nodes.length) {
      ctx.fillStyle = MUTED_INK;
      ctx.font = `14px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillText('No terms available for co-occurrence mapping.', this.width / 2, this.height / 2);
      return;
    }

    const t = this.transform;
    const k = t.k;
    const scene = this.scene;

    const matchSet = this.searchQuery
      ? new Set(scene.nodes.filter((n) => n.word.toLowerCase().includes(this.searchQuery)))
      : null;
    const active = this.hover;
    const near = active
      ? new Set([
          active,
          ...active.links
            .filter((l) => l.strength >= this.minStrength)
            .map((l) => otherEnd(l, active)),
        ])
      : null;

    const alphaOf = (n: GraphNode): number => {
      const outsideTopic = this.isolated !== null && n.topic !== this.isolated;
      const unmatched = near ? !near.has(n) : matchSet ? !matchSet.has(n) : false;
      return outsideTopic || unmatched ? 0.14 : 1;
    };

    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.scale(k, k);

    // 1. Curved convex hulls per Louvain topic
    const topicTops: Array<{ topic: GraphTopic; top: number; x: number }> = [];
    for (const topic of scene.topics) {
      if (topic.members.length < 2) continue;
      const pts: Array<[number, number]> = [];
      for (const n of topic.members) {
        const pad = n.r + HULL_PAD;
        for (let i = 0; i < 12; i++) {
          pts.push([n.x + Math.cos((i * Math.PI) / 6) * pad, n.y + Math.sin((i * Math.PI) / 6) * pad]);
        }
      }
      const hull = d3.polygonHull(pts);
      if (!hull) continue;
      const dim = this.isolated !== null && this.isolated !== topic.index ? 0.25 : active || matchSet ? 0.55 : 1;
      const colour = topicColour(topic.index);

      const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ctx.beginPath();
      const s = mid(hull[hull.length - 1], hull[0]);
      ctx.moveTo(s[0], s[1]);
      for (let i = 0; i < hull.length; i++) {
        const m = mid(hull[i], hull[(i + 1) % hull.length]);
        ctx.quadraticCurveTo(hull[i][0], hull[i][1], m[0], m[1]);
      }
      ctx.closePath();
      ctx.fillStyle = withAlpha(colour, 0.08 * dim);
      ctx.fill();
      ctx.lineWidth = 1.25 / k;
      ctx.strokeStyle = withAlpha(colour, 0.42 * dim);
      ctx.stroke();

      topicTops.push({
        topic,
        top: Math.min(...hull.map((p) => p[1])),
        x: topic.members.reduce((acc, n) => acc + n.x, 0) / topic.members.length,
      });
    }

    // 2. Curved Ochiai links
    const links = scene.links
      .filter((l) => l.strength >= this.minStrength)
      .sort((a, b) => a.strength - b.strength);
    ctx.lineCap = 'round';
    for (const l of links) {
      const endsAlpha = Math.min(alphaOf(l.source), alphaOf(l.target));
      const touches = Boolean(active && (l.source === active || l.target === active) && endsAlpha === 1);
      const a = touches ? 0.95 : (0.18 + 0.52 * l.strength) * endsAlpha;
      const { x: x1, y: y1 } = l.source;
      const { x: x2, y: y2 } = l.target;
      const bend = 0.12;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2 - (y2 - y1) * bend, (y1 + y2) / 2 + (x2 - x1) * bend, x2, y2);
      ctx.lineWidth = (0.9 + 2.6 * l.strength) / k;
      ctx.strokeStyle = withAlpha(l.inner ? topicColour(l.source.topic) : LINK_OUTER, a);
      ctx.stroke();
    }

    // 3. Nodes
    for (const n of scene.nodes) {
      const a = alphaOf(n);
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = n.topic < 0 ? SURFACE_BG : topicColour(n.topic);
      ctx.fill();
      ctx.lineWidth = (n.topic < 0 ? 2 : 1.5) / k;
      ctx.strokeStyle = n.topic < 0 ? MUTED_INK : SURFACE_BG;
      ctx.stroke();

      if (n.pinned) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, Math.min(3 / k, n.r * 0.4), 0, Math.PI * 2);
        ctx.fillStyle = TEXT_INK;
        ctx.fill();
      }
      if (this.selectedKey === n.key) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 4 / k, 0, Math.PI * 2);
        ctx.lineWidth = 2.5 / k;
        ctx.strokeStyle = '#7fd8cc';
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 4. Screen-space collision-free labels
    const taken: Array<{ x: number; y: number; w: number; h: number }> = [];
    const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';

    for (const { topic, top, x } of topicTops) {
      const dim = this.isolated !== null && this.isolated !== topic.index ? 0.35 : 1;
      const w = ctx.measureText(topic.name).width + 16;
      const sx = t.applyX(x) - w / 2;
      const sy = t.applyY(top) - 10;
      const rect = { x: sx - 2, y: sy - 8, w: w + 4, h: 16 };
      if (taken.some((r) => overlaps(r, rect))) continue;
      taken.push(rect);
      ctx.globalAlpha = dim;
      ctx.beginPath();
      ctx.arc(sx + 4, sy, 4, 0, Math.PI * 2);
      ctx.fillStyle = topicColour(topic.index);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = SURFACE_BG;
      ctx.strokeText(topic.name, sx + 14, sy);
      ctx.fillStyle = MUTED_INK;
      ctx.fillText(topic.name, sx + 14, sy);
    }
    ctx.globalAlpha = 1;

    const forced = new Set<GraphNode>();
    for (const n of scene.nodes) {
      if (n.key === this.selectedKey || n === active || matchSet?.has(n) || near?.has(n)) forced.add(n);
    }
    const ordered = [
      ...Array.from(forced).sort((a, b) => a.i - b.i),
      ...scene.nodes.filter((n) => !forced.has(n)).sort((a, b) => b.r - a.r || a.i - b.i),
    ];

    ctx.textAlign = 'center';
    for (const n of ordered) {
      const isForced = forced.has(n);
      if (!isForced && (!this.showLabels || alphaOf(n) < 1)) continue;
      ctx.font = `${n.i < 5 || isForced ? 600 : 500} 12px ${FONT_FAMILY}`;
      const w = ctx.measureText(n.word).width;
      const sx = t.applyX(n.x);
      const sy = t.applyY(n.y) + n.r * k + 10;
      const rect = { x: sx - w / 2 - 3, y: sy - 7, w: w + 6, h: 14 };
      if (rect.x + rect.w < 0 || rect.x > this.width || rect.y < 0 || rect.y > this.height) continue;
      if (!isForced && taken.some((r) => overlaps(r, rect))) continue;
      taken.push(rect);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = SURFACE_BG;
      ctx.strokeText(n.word, sx, sy);
      ctx.fillStyle = alphaOf(n) < 1 ? MUTED_INK : TEXT_INK;
      ctx.fillText(n.word, sx, sy);
    }
  }
}
