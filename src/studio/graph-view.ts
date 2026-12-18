import * as d3 from 'd3';
import type { KeywordEntry, SectionEntry } from '../lib/types';
import { type GraphLink, type GraphNode } from './context';
import { download, slug, trunc } from './utils';
import type { Studio } from './context';
import { createGraph3d } from './graph-3d';
import { ensureNodeInViewport2D } from './graph-bounds';

export function createGraphView(studio: Studio) {
  const { $, $$, css, state } = studio;

  // ------------------------------------------------------------------ Graph Toolbar & Controls

  function bindSeg(id: string, key: 'mode' | 'layout'): void {
    $$<HTMLButtonElement>(`#${id} button`).forEach((b) => {
      b.addEventListener('click', () => {
        $$(`#${id} button`).forEach((x) => x.classList.toggle('on', x === b));
        (state as any)[key] = b.dataset.v;
        renderGraph();
      });
    });
  }
  bindSeg('modeSeg', 'mode');
  bindSeg('layoutSeg', 'layout');

  const limitInput = $<HTMLInputElement>('#limit');
  const limitV = $('#limitV');
  limitInput?.addEventListener('input', () => {
    state.limit = Number(limitInput.value);
    if (limitV) limitV.textContent = String(state.limit);
  });
  limitInput?.addEventListener('change', () => renderGraph());

  $<HTMLInputElement>('#cooc')?.addEventListener('change', (e) => {
    state.cooc = (e.target as HTMLInputElement).checked;
    renderGraph();
  });
  $<HTMLInputElement>('#allLabels')?.addEventListener('change', (e) => {
    state.allLabels = (e.target as HTMLInputElement).checked;
    renderGraph();
  });

  // ------------------------------------------------------------------ Graph Data Builders
  const tierColor = (t: string): string =>
    css(
      (
        {
          Primary: '--t-primary',
          Secondary: '--t-secondary',
          Supporting: '--t-supporting',
        } as Record<string, string>
      )[t] || '--t-longtail'
    );
  const kwR = (k: KeywordEntry): number => 4 + (k.relevance / 100) * 13;

  function topKeywords(): KeywordEntry[] {
    return state.data ? state.data.keywords.slice(0, state.limit) : [];
  }

  function buildClusterGraph(): { nodes: GraphNode[]; links: GraphLink[] } {
    const d = state.data!;
    const keep = new Set(topKeywords().map((k) => k.id));
    const main = d.keywords[0];
    if (!main) return { nodes: [], links: [] };
    const nodes: GraphNode[] = [
      { id: 'root', type: 'root', label: main.keyword, r: 24, ref: state.kwById[main.id] || main },
    ];
    const links: GraphLink[] = [];
    d.clusters.forEach((c) => {
      const ks = c.keywords.filter((id) => keep.has(id));
      if (!ks.length) return;
      const cid = 'c:' + c.id;
      const other = c.id === 'c_other';
      nodes.push({
        id: cid,
        type: 'cluster',
        other,
        label: other ? 'Other terms' : c.label,
        r: other ? 8 : Math.min(26, 9 + Math.sqrt(c.strength) * 0.9),
        ref: c,
      });
      links.push({ source: 'root', target: cid, kind: 'tree', dist: 110 });
      ks.forEach((id) => {
        const k = state.kwById[id];
        if (!k) return;
        nodes.push({
          id: 'k:' + id,
          type: 'kw',
          label: k.keyword,
          r: kwR(k),
          ref: k,
          dup: k.keyword === c.label,
        });
        links.push({
          source: cid,
          target: 'k:' + id,
          kind: 'tree',
          dist: 40 + (100 - k.relevance) * 0.4,
        });
      });
    });
    return { nodes, links };
  }

  function soleH1(): SectionEntry | null {
    const d = state.data!;
    const h1s = d.sections.filter((s) => s.level === 1);
    return h1s.length === 1 &&
      h1s[0].parent != null &&
      state.secById[h1s[0].parent]?.level === 0
      ? h1s[0]
      : null;
  }

  function buildStructureGraph(): { nodes: GraphNode[]; links: GraphLink[] } {
    const d = state.data!;
    const keep = new Set(topKeywords().map((k) => k.id));
    const page = d.sections.find((s) => s.level === 0);
    const h1 = soleH1();
    const isRoot = (s: SectionEntry | undefined): boolean =>
      Boolean(s && (s.level === 0 || s === h1));
    const nodes: GraphNode[] = [
      {
        id: 'root',
        type: 'root',
        label: d.meta.h1s[0] || d.main_topic?.keyword || 'Page',
        r: 24,
        ref: page,
      },
    ];
    const links: GraphLink[] = [];
    const have = new Set(['root']);

    const addKw = (
      id: string,
      from: string,
      kind: 'heading' | 'support',
      strength?: number
    ) => {
      if (!keep.has(id) && kind === 'support') return;
      const k = state.kwById[id];
      if (!k) return;
      const nid = 'k:' + id;
      if (!have.has(nid)) {
        nodes.push({
          id: nid,
          type: 'kw',
          label: k.keyword,
          r: kwR(k),
          ref: k,
        });
        have.add(nid);
      }
      links.push({
        source: from,
        target: nid,
        kind,
        dist: kind === 'heading' ? 34 : 70,
        w: strength,
      });
    };

    d.sections.forEach((s) => {
      if (isRoot(s)) {
        s.heading_keywords.forEach((h) => addKw(h.id, 'root', 'heading'));
        return;
      }
      const sid = 's:' + s.id;
      nodes.push({
        id: sid,
        type: 'section',
        label: s.heading,
        r: Math.max(7, 15 - s.level * 1.6),
        ref: s,
      });
      have.add(sid);
    });

    d.sections.forEach((s) => {
      if (isRoot(s)) return;
      const sid = 's:' + s.id;
      const parent =
        s.parent == null || isRoot(state.secById[s.parent])
          ? 'root'
          : 's:' + s.parent;
      links.push({ source: parent, target: sid, kind: 'tree', dist: 90 });
      s.heading_keywords.forEach((h) => addKw(h.id, sid, 'heading'));
      s.supporting_keywords
        .slice(0, 5)
        .forEach((h) => addKw(h.id, sid, 'support', h.support));
    });
    return { nodes, links };
  }

  function hierarchyData(): any {
    const d = state.data!;
    if (state.mode === 'clusters') {
      const keep = new Set(topKeywords().map((k) => k.id));
      const firstKw = d.keywords[0];
      return {
        name: firstKw?.keyword || 'Page',
        type: 'root',
        ref: firstKw ? state.kwById[firstKw.id] || firstKw : null,
        children: d.clusters
          .map((c) => ({
            name: c.label,
            type: 'cluster',
            ref: c,
            children: c.keywords
              .filter((id) => keep.has(id) && state.kwById[id])
              .map((id) => ({
                name: state.kwById[id].keyword,
                type: 'kw',
                ref: state.kwById[id],
              })),
          }))
          .filter((c) => c.children.length > 0),
      };
    }

    const build = (s: SectionEntry): any => {
      const kids: any[] = [];
      s.heading_keywords.forEach((h) => {
        if (state.kwById[h.id]) {
          kids.push({
            name: h.keyword,
            type: 'kw',
            role: 'heading',
            ref: state.kwById[h.id],
          });
        }
      });
      if (s.level > 0) {
        s.supporting_keywords.slice(0, 4).forEach((h) => {
          if (state.kwById[h.id]) {
            kids.push({
              name: h.keyword,
              type: 'kw',
              role: 'support',
              ref: state.kwById[h.id],
            });
          }
        });
      }
      s.children
        .map((c) => state.secById[c])
        .filter(Boolean)
        .forEach((c) => kids.push(build(c)));
      return {
        name: s.level === 0 ? d.meta.h1s[0] || s.heading : s.heading,
        type: s.level === 0 ? 'root' : 'section',
        ref: s,
        children: kids,
      };
    };

    const page = d.sections.find((s) => s.level === 0)!;
    const h1 = soleH1();
    if (!h1) return build(page);
    const root = build(h1);
    root.type = 'root';
    const extra = page.children
      .map((c) => state.secById[c])
      .filter((c) => c && c !== h1)
      .map(build);
    root.children = root.children.concat(extra);
    return root;
  }

  // ------------------------------------------------------------------ Graph Render
  // The 3D network renderer owns its camera and animation; see graph-3d.ts.
  const graph3d = createGraph3d(studio, { nodeColor, select, highlight });

  function nodeColor(n: { type: string; other?: boolean; ref?: any }): string {
    if (n.type === 'root') return css('--n-root');
    if (n.type === 'cluster') {
      return n.other || n.ref?.id === 'c_other'
        ? css('--text-tertiary')
        : css('--n-cluster');
    }
    if (n.type === 'section') return css('--n-section');
    return tierColor(n.ref?.tier || 'Long-tail');
  }

  function renderGraph(): void {
    const graphPanel = $('#p-graph');
    if (!state.data || !graphPanel || !graphPanel.classList.contains('on')) {
      return;
    }
    graph3d.teardown();
    const box = $('#graph');
    if (!box) return;
    // 3D canvas style applies to Network layout (both Topic Clusters and Heading Hierarchy)
    const is3d = state.layout === 'network';
    box.classList.toggle('is-3d', is3d);
    box.querySelectorAll('svg, canvas.graph-3d-canvas, .hud-3d-top, .hud-3d-controls').forEach((el) => el.remove());
    const W = box.clientWidth || 720;
    const H = box.clientHeight || 520;

    const mode = state.mode;
    const legendEl = $('#legend');
    if (legendEl) {
      const hubLabel = mode === 'clusters' ? 'Topic cluster' : 'Section heading';
      const hubCol = css(mode === 'clusters' ? '--n-cluster' : '--n-section');
      legendEl.innerHTML =
        `<div><i class="ring" style="color:${css('--n-root')}"></i>${mode === 'clusters' ? 'Main topic' : 'Page (H1)'}</div>` +
        `<div><i class="ring" style="color:${hubCol}"></i>${hubLabel}</div>` +
        `<div>Keywords: primary<span class="ramp" aria-hidden="true">` +
        ['Primary', 'Secondary', 'Supporting', 'Long-tail']
          .map((t) => `<b style="background:${tierColor(t)}" title="${t}"></b>`)
          .join('') +
        `</span>long-tail</div>` +
        (mode === 'structure'
          ? `<div style="color:var(--text-tertiary)">— in heading &nbsp;┄ supports copy</div>`
          : '');
    }
    const hintEl = $('#hint');
    if (hintEl) {
      if (is3d) {
        graph3d.update3dHint();
      } else {
        hintEl.textContent = 'Click a branch node to collapse/expand';
      }
    }

    if (is3d) {
      state.zoom = null;
      graph3d.syncCameraForMode(mode);
      const { nodes, links } =
        mode === 'clusters' ? buildClusterGraph() : buildStructureGraph();
      if (!nodes.length) return;
      if (state.cooc) {
        const ids = new Set(nodes.map((n) => n.id));
        state.data.cooccurrence.forEach((e) => {
          if (ids.has('k:' + e.source) && ids.has('k:' + e.target)) {
            links.push({
              source: 'k:' + e.source,
              target: 'k:' + e.target,
              kind: 'cooc',
              dist: 80,
              w: e.weight,
            });
          }
        });
      }
      const labelSet = new Set(
        nodes
          .filter((n) => n.type !== 'kw')
          .map((n) => n.id)
          .concat(
            nodes
              .filter((n) => n.type === 'kw')
              .sort((a, b) => b.ref.relevance - a.ref.relevance)
              .slice(0, 22)
              .map((n) => n.id)
          )
      );
      graph3d.render3D(W, H, nodes, links, labelSet, box, graphPanel);
      return;
    }

    const svg = d3
      .select(box)
      .insert('svg', ':first-child')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .attr('xmlns', 'http://www.w3.org/2000/svg');

    const defs = svg.append('defs');
    const glowFilter = defs
      .append('filter')
      .attr('id', 'ps-node-glow')
      .attr('x', '-60%')
      .attr('y', '-60%')
      .attr('width', '220%')
      .attr('height', '220%');
    glowFilter
      .append('feGaussianBlur')
      .attr('stdDeviation', '4.5')
      .attr('result', 'coloredBlur');
    const feMerge = glowFilter.append('feMerge');
    feMerge.append('feMergeNode').attr('in', 'coloredBlur');
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

    const g = svg.append('g');
    state.zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.15, 4])
      .on('zoom', (e) => g.attr('transform', e.transform));
    svg.call(state.zoom).on('dblclick.zoom', null);
    svg.on('click', (e) => {
      if (e.target === svg.node()) select(null);
    });

    renderTree(svg, g, W, H);
  }

  function renderTree(
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    _W: number,
    H: number
  ): void {
    const data = hierarchyData();
    const root: any = d3.hierarchy(data);
    root.x0 = H / 2;
    root.y0 = 0;
    root.descendants().forEach((d: any) => {
      d._id = Math.random().toString(36).slice(2);
    });
    const dx = 20;
    const dy = state.mode === 'clusters' ? 230 : 250;
    const tree = d3.tree().nodeSize([dx, dy]);
    const gl = g
      .append('g')
      .attr('fill', 'none')
      .attr('stroke', css('--link'))
      .attr('stroke-width', 1.2);
    const gn = g.append('g');

    function update(src: any) {
      tree(root);
      const nodes = root.descendants();
      const links = root.links();
      const t = svg.transition().duration(300);
      const nodeSel = gn
        .selectAll<SVGGElement, any>('g.node')
        .data(nodes, (d: any) => d._id);
      const enter = nodeSel
        .enter()
        .append('g')
        .attr(
          'class',
          (d: any) =>
            `node ${d.data.type === 'root' ? 'root' : d.data.type !== 'kw' ? 'hub' : ''}`
        )
        .attr('transform', `translate(${src.y0},${src.x0})`)
        .on('click', (e: MouseEvent, d: any) => {
          e.stopPropagation();
          let toggled = false;
          if (d.data.type !== 'kw' && (d.children || d._children)) {
            d.children = d.children ? null : d._children;
            if (!d.children) d._children = d._children || null;
            update(d);
            toggled = true;
          }
          selectRef(d.data);
          ensureTreeNodeVisible(d, toggled);
        })
        .on('mouseenter', (e: MouseEvent, d: any) =>
          studio.tip(e, { type: d.data.type, label: d.data.name, ref: d.data.ref })
        )
        .on('mousemove', (e: MouseEvent) => studio.moveTip(e))
        .on('mouseleave', () => studio.hideTip());

      enter
        .append('circle')
        .attr('r', (d: any) =>
          d.data.type === 'kw'
            ? 3 + (d.data.ref.relevance / 100) * 5
            : d.data.type === 'root'
              ? 8
              : 6
        )
        .attr('fill', (d: any) =>
          nodeColor({ type: d.data.type, ref: d.data.ref })
        );
      enter
        .append('text')
        .attr('dy', '0.32em')
        .attr('x', (d: any) => (d.data.type === 'kw' ? 10 : -10))
        .attr('text-anchor', (d: any) =>
          d.data.type === 'kw' ? 'start' : 'end'
        )
        .text((d: any) =>
          d.data.type === 'kw'
            ? `${d.data.name}  ${Math.round(d.data.ref.relevance)}`
            : trunc(d.data.name, 36)
        )
        .attr('font-style', (d: any) =>
          d.data.role === 'support' ? 'italic' : null
        );

      nodeSel
        .merge(enter as any)
        .transition(t as any)
        .attr('transform', (d: any) => `translate(${d.y},${d.x})`)
        .select('circle')
        .attr('stroke-width', (d: any) => (d._children && !d.children ? 3 : 1.5))
        .attr('stroke', (d: any) =>
          d._children && !d.children ? css('--accent') : css('--bg-base')
        );

      nodeSel
        .exit()
        .transition(t as any)
        .attr('transform', `translate(${src.y},${src.x})`)
        .remove();

      const linkSel = gl
        .selectAll<SVGPathElement, any>('path')
        .data(links, (d: any) => d.target._id);
      const diag = d3
        .linkHorizontal<any, any>()
        .x((d: any) => d.y)
        .y((d: any) => d.x);
      linkSel
        .enter()
        .append('path')
        .attr('d', () =>
          diag({
            source: { x: src.x0, y: src.y0 },
            target: { x: src.x0, y: src.y0 },
          })
        )
        .attr('stroke-dasharray', (d: any) =>
          d.target.data.role === 'support' ? '3 3' : null
        )
        .merge(linkSel as any)
        .transition(t as any)
        .attr('d', diag);
      linkSel
        .exit()
        .transition(t as any)
        .attr('d', () => diag({ source: src, target: src }))
        .remove();

      nodes.forEach((d: any) => {
        d.x0 = d.x;
        d.y0 = d.y;
      });
    }

    function ensureTreeNodeVisible(d: any, toggled: boolean): void {
      const svgNode = svg.node();
      if (!svgNode || !state.zoom) return;
      const cur = d3.zoomTransform(svgNode);
      const W = svgNode.clientWidth || 720;
      const H = svgNode.clientHeight || 520;
      const visible = root.descendants() as any[];

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of visible) {
        const sx = n.y;
        const sy = n.x;
        minX = Math.min(minX, sx - 100);
        maxX = Math.max(maxX, sx + 180);
        minY = Math.min(minY, sy - 16);
        maxY = Math.max(maxY, sy + 16);
      }
      const bw = Math.max(1, maxX - minX);
      const bh = Math.max(1, maxY - minY);
      const fitScale = Math.min((W - 64) / bw, (H - 64) / bh);

      if (toggled && fitScale >= 0.45 && cur.k <= 1.25) {
        const allInView = visible.every((n) => {
          const px = n.y * cur.k + cur.x;
          const py = n.x * cur.k + cur.y;
          return px >= 36 && px <= W - 36 && py >= 28 && py <= H - 28;
        });
        if (!allInView) {
          const k = Math.min(1.5, Math.max(0.45, fitScale));
          svg
            .transition()
            .duration(320)
            .call(
              state.zoom.transform as any,
              d3.zoomIdentity
                .translate(W / 2 - k * ((minX + maxX) / 2), H / 2 - k * ((minY + maxY) / 2))
                .scale(k)
            );
          return;
        }
      }

      const adj = ensureNodeInViewport2D({
        nodeX: d.y,
        nodeY: d.x,
        nodeR: 10,
        transform: cur,
        width: W,
        height: H,
        padX: 72,
        padTop: 32,
        padBottom: 32,
      });
      if (adj.changed) {
        svg
          .transition()
          .duration(280)
          .call(
            state.zoom.transform as any,
            d3.zoomIdentity.translate(adj.x, adj.y).scale(adj.k)
          );
      }
    }

    root.descendants().forEach((d: any) => {
      d._children = d.children;
    });
    update(root);
    setTimeout(() => fit(svg, g), 350);
  }

  function fit(
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    dur = 500
  ): void {
    const gNode = g.node();
    const svgNode = svg.node();
    if (!gNode || !svgNode || !state.zoom) return;
    const b = gNode.getBBox();
    if (!b.width || !b.height) return;
    const W = svgNode.clientWidth || 720;
    const H = svgNode.clientHeight || 520;
    const pad = 40;
    const k = Math.min(2, Math.min((W - pad) / b.width, (H - pad) / b.height));
    svg
      .transition()
      .duration(dur)
      .call(
        state.zoom.transform as any,
        d3.zoomIdentity
          .translate(
            W / 2 - k * (b.x + b.width / 2),
            H / 2 - k * (b.y + b.height / 2)
          )
          .scale(k)
      );
  }

  $('#fit')?.addEventListener('click', () => {
    if (graph3d.reset()) return;
    const svg = d3.select<SVGSVGElement, unknown>('#page-structure-studio #graph svg');
    if (!svg.empty()) {
      fit(svg as any, svg.select<SVGGElement>('g') as any);
    }
  });

  $('#svgDl')?.addEventListener('click', () => {
    const svg3d = graph3d.exportSvg();
    if (svg3d !== null) {
      download(
        svg3d,
        `${slug(state.data?.url)}-page-structure.svg`,
        'image/svg+xml'
      );
      return;
    }
    const svgEl = $<SVGSVGElement>('#graph svg');
    if (!svgEl) return;
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute(
      'style',
      `background:${css('--bg-base')};font-family:system-ui,-apple-system,sans-serif`
    );
    clone.querySelectorAll('text').forEach((t) => {
      t.setAttribute('fill', css('--text-primary'));
      t.setAttribute('stroke', css('--bg-base'));
      t.setAttribute('stroke-width', '3');
      t.setAttribute('paint-order', 'stroke');
      t.setAttribute('font-size', '11');
    });
    download(
      new XMLSerializer().serializeToString(clone),
      `${slug(state.data?.url)}-page-structure.svg`,
      'image/svg+xml'
    );
  });

  function select(n: GraphNode | null): void {
    state.selected = n ? n.id : null;
    if (!n) {
      state._graph?.node?.classed('faded', false);
      state._graph?.link?.classed('faded', false);
      state._graph?.onHighlight?.();
      studio.renderDetail(null);
      return;
    }
    highlight(n);
    selectRef({ type: n.type, ref: n.ref });
  }

  function highlight(n: GraphNode): void {
    if (!state._graph) return;
    if (state._graph.onHighlight) {
      state._graph.onHighlight();
    }
    const { node, link, links } = state._graph;
    if (!node || !link) return;
    const nb = new Set([n.id]);
    links.forEach((l) => {
      const sid = typeof l.source === 'object' ? l.source.id : l.source;
      const tid = typeof l.target === 'object' ? l.target.id : l.target;
      if (sid === n.id) nb.add(tid);
      if (tid === n.id) nb.add(sid);
    });
    node.classed('faded', (d) => !nb.has(d.id));
    link.classed('faded', (l) => {
      const sid = typeof l.source === 'object' ? l.source.id : l.source;
      const tid = typeof l.target === 'object' ? l.target.id : l.target;
      return sid !== n.id && tid !== n.id;
    });
    node
      .select('text')
      .attr('display', (d) =>
        nb.has(d.id) || state.allLabels ? null : d.type !== 'kw' ? null : 'none'
      );
  }

  function selectRef(d: { type: string; ref: any } | null): void {
    studio.renderDetail(d);
  }

  return { renderGraph };
}
