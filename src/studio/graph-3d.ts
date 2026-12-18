import * as d3 from 'd3';
import { type GraphLink, type GraphNode } from './context';
import {
  clampPanCamera3d,
  clampNumber,
  fitCamera3dToViewport,
  GRAPH_3D_DEFAULT_INSETS,
  GRAPH_3D_MIN_READABLE_ZOOM,
  projectPoint3D,
  type Point3DInput,
} from './graph-bounds';
import { trunc } from './utils';
import type { Studio } from './context';

export interface Graph3dDeps {
  nodeColor(n: { type: string; other?: boolean; ref?: any }): string;
  select(n: GraphNode | null): void;
  highlight(n: GraphNode): void;
}

/**
 * High-DPI canvas renderer for the Network layout (topic clusters and heading
 * hierarchy). Owns the camera, the drag tool and the running animation;
 * graph-view.ts drives it through the functions returned at the bottom.
 */
export function createGraph3d(studio: Studio, deps: Graph3dDeps) {
  const { $, esc, css, state } = studio;
  const { nodeColor, select, highlight } = deps;

  let stop3d: (() => void) | null = null;
  let reset3d: (() => void) | null = null;
  let export3dSvg: (() => string) | null = null;
  let last3dMode: 'clusters' | 'structure' | null = null;
  let dragTool3d: 'pan' | 'orbit' = 'orbit';
  const CAM3D_DEFAULT = { yaw: -0.42, pitch: 0.36, zoom: 1.15, tx: 0, ty: 0, tz: 0 };
  const cam3d = { ...CAM3D_DEFAULT };

  function update3dHint(): void {
    const hintEl = $('#hint');
    if (!hintEl || state.layout !== 'network') return;
    hintEl.textContent =
      dragTool3d === 'pan'
        ? 'Drag a node to pull it · Drag space to move · Shift-drag to rotate · Scroll to zoom'
        : 'Drag a node to pull it · Drag space to rotate · Shift-drag to move · Scroll to zoom';
  }

  // ------------------------------------------------------------------ 3D Network (Topic Clusters & Heading Hierarchy, High-DPI Canvas)
  function render3D(
    W: number,
    H: number,
    nodes: GraphNode[],
    rawLinks: GraphLink[],
    labelSet: Set<string>,
    box: HTMLElement,
    graphPanel: HTMLElement
  ): void {
    const isClusters = state.mode === 'clusters';
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const links: GraphLink[] = [];
    rawLinks.forEach((l) => {
      const s = byId.get(typeof l.source === 'object' ? l.source.id : l.source);
      const t = byId.get(typeof l.target === 'object' ? l.target.id : l.target);
      if (s && t) links.push({ ...l, source: s, target: t });
    });

    // Helper to convert hex/rgb CSS color to rgba(...)
    const toRgba = (col: string, alpha: number): string => {
      const a = Math.max(0, Math.min(1, alpha));
      const c = col.trim();
      if (c.startsWith('#')) {
        let hex = c.slice(1);
        if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
        const num = parseInt(hex, 16);
        if (!Number.isNaN(num)) {
          return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${a.toFixed(3)})`;
        }
      }
      const m = c.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
      if (m) return `rgba(${m[1]},${m[2]},${m[3]},${a.toFixed(3)})`;
      return c;
    };

    // Build hub tree from non-keyword tree links (sections in structure mode, clusters in clusters mode)
    const childHubs = new Map<string, GraphNode[]>();
    links.forEach((l) => {
      if (l.kind !== 'tree') return;
      const target = l.target as GraphNode;
      if (target.type === 'kw') return;
      const pid = (l.source as GraphNode).id;
      if (!childHubs.has(pid)) childHubs.set(pid, []);
      childHubs.get(pid)!.push(target);
    });

    const anchor = new Map<string, { x: number; y: number; z: number }>();
    const rootNode = nodes[0];
    rootNode.x = 0;
    rootNode.y = -210;
    rootNode.z = 0;
    anchor.set(rootNode.id, { x: 0, y: -210, z: 0 });

    const topHubs = childHubs.get(rootNode.id) || [];
    const M = Math.max(1, topHubs.length);
    const baseR1 = isClusters ? Math.max(290, M * 68) : Math.max(270, M * 58);

    const placeSubtree = (
      hub: GraphNode,
      ang: number,
      span: number,
      rad: number,
      yPos: number
    ) => {
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      hub.x = x;
      hub.y = yPos;
      hub.z = z;
      anchor.set(hub.id, { x, y: yPos, z });

      const kids = childHubs.get(hub.id) || [];
      if (!kids.length) return;
      const childSpan = Math.min(Math.PI * 0.72, span * 0.92);
      kids.forEach((kid, idx) => {
        const frac = kids.length === 1 ? 0 : idx / (kids.length - 1) - 0.5;
        const cAng = ang + frac * childSpan;
        const cRad = rad + 195 + (idx % 2 === 1 ? 35 : 0);
        const cY = yPos + 130 + (idx % 2 === 0 ? -24 : 24);
        placeSubtree(kid, cAng, childSpan / Math.max(1, kids.length), cRad, cY);
      });
    };

    topHubs.forEach((hub, i) => {
      const ang = (i / M) * Math.PI * 2 - Math.PI / 2;
      const span = (Math.PI * 1.8) / M;
      const rad = hub.other ? baseR1 + 75 : baseR1;
      const yPos = (hub.other ? 45 : -30) + (i % 2 === 0 ? -42 : 42);
      placeSubtree(hub, ang, span, rad, yPos);
    });

    // Place keywords cleanly around their owning section/cluster(s), pushed outward from center
    const kwLinks = new Map<string, { hub: GraphNode; kind: GraphLink['kind'] }[]>();
    links.forEach((l) => {
      const s = l.source as GraphNode;
      const t = l.target as GraphNode;
      const isClusterKwLink = l.kind === 'tree' && (s.type === 'kw' || t.type === 'kw');
      if (l.kind !== 'heading' && l.kind !== 'support' && !isClusterKwLink) return;
      const kw = t.type === 'kw' ? t : s.type === 'kw' ? s : null;
      const hub = t.type === 'kw' ? s : t;
      if (!kw || !hub || hub.type === 'kw') return;
      if (!kwLinks.has(kw.id)) kwLinks.set(kw.id, []);
      kwLinks.get(kw.id)!.push({ hub, kind: l.kind });
    });

    const hubInnerKws = new Map<string, GraphNode[]>();
    const hubOuterKws = new Map<string, GraphNode[]>();
    const sharedKws: { kw: GraphNode; hubs: GraphNode[] }[] = [];

    nodes.forEach((n) => {
      if (n.type !== 'kw') return;
      const owners = kwLinks.get(n.id) || [];
      const uniqueHubs = Array.from(new Set(owners.map((o) => o.hub)));
      const headingOwner = owners.find((o) => o.kind === 'heading')?.hub;

      if (!isClusters && uniqueHubs.length > 1 && !headingOwner) {
        sharedKws.push({ kw: n, hubs: uniqueHubs });
      } else {
        const primary = headingOwner || uniqueHubs[0] || rootNode;
        const isInner = isClusters
          ? (n.ref?.relevance ?? 0) >= 45
          : owners.some((o) => o.hub === primary && o.kind === 'heading');
        const bucket = isInner ? hubInnerKws : hubOuterKws;
        if (!bucket.has(primary.id)) bucket.set(primary.id, []);
        bucket.get(primary.id)!.push(n);
      }
    });

    const placeKwRing = (
      hub: GraphNode,
      kws: GraphNode[],
      orbitR: number,
      yBase: number,
      arcSpan: number
    ) => {
      if (!kws.length) return;
      const sx = hub.x || 0;
      const sy = hub.y || 0;
      const sz = hub.z || 0;
      const isRootHub = hub.id === rootNode.id;
      const outAng = isRootHub ? -Math.PI / 2 : Math.atan2(sz, sx);
      const count = kws.length;
      const span = isRootHub ? Math.PI * 1.85 : Math.min(arcSpan, 0.45 * count + 0.5);

      kws.forEach((kw, idx) => {
        const frac = count === 1 ? 0 : idx / (count - 1) - 0.5;
        const ang = outAng + frac * span;
        const rJitter = orbitR + (idx % 2 === 0 ? 0 : 34);
        const yOff = yBase + ((idx % 3) - 1) * 34;
        const x = sx + Math.cos(ang) * rJitter;
        const z = sz + Math.sin(ang) * rJitter;
        const y = sy + yOff;
        kw.x = x;
        kw.y = y;
        kw.z = z;
        anchor.set(kw.id, { x, y, z });
      });
    };

    nodes.forEach((n) => {
      if (n.type === 'kw') return;
      placeKwRing(n, hubInnerKws.get(n.id) || [], isClusters ? 115 : 125, -22, 1.65);
      placeKwRing(n, hubOuterKws.get(n.id) || [], isClusters ? 175 : 185, 60, 2.0);
    });

    sharedKws.forEach(({ kw, hubs }, idx) => {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      hubs.forEach((s) => {
        cx += s.x || 0;
        cy += s.y || 0;
        cz += s.z || 0;
      });
      cx /= hubs.length;
      cy /= hubs.length;
      cz /= hubs.length;
      const ang = Math.atan2(cz, cx) + ((idx % 5) - 2) * 0.22;
      const rLen = Math.hypot(cx, cz);
      const scale = rLen > 1 ? (rLen + 55) / rLen : 1;
      const x = cx * scale + Math.cos(ang) * 28;
      const z = cz * scale + Math.sin(ang) * 28;
      const y = cy + 68 + (idx % 3) * 30;
      kw.x = x;
      kw.y = y;
      kw.z = z;
      anchor.set(kw.id, { x, y, z });
    });

    // Gentle 3D anti-overlap relaxation preserving architectural hierarchy
    const N = nodes.length;
    nodes.forEach((n) => {
      n.vx = n.vy = n.vz = 0;
      if (n.x == null || n.y == null || n.z == null) {
        n.x = 0;
        n.y = 0;
        n.z = 0;
      }
    });

    for (let it = 0; it < 130; it++) {
      const decay = 1 - it / 135;
      // Pairwise minimum-distance separation so nodes & labels never bunch up
      for (let i = 0; i < N; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < N; j++) {
          const b = nodes[j];
          let dx = b.x! - a.x!;
          let dy = b.y! - a.y!;
          let dz = b.z! - a.z!;
          let d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < 0.01) {
            dx = 1;
            dy = 0.5;
            dz = 0.5;
            d2 = 1.5;
          }
          const minD =
            a.type !== 'kw' && b.type !== 'kw'
              ? 165
              : a.type !== 'kw' || b.type !== 'kw'
                ? 112
                : 88;
          if (d2 < minD * minD) {
            const d = Math.sqrt(d2);
            const push = ((minD - d) / d) * 0.32 * decay;
            if (a.id !== rootNode.id) {
              a.vx! -= dx * push;
              a.vy! -= dy * push;
              a.vz! -= dz * push;
            }
            if (b.id !== rootNode.id) {
              b.vx! += dx * push;
              b.vy! += dy * push;
              b.vz! += dz * push;
            }
          }
        }
      }

      // Anchor spring + slight link spring
      for (const l of links) {
        if (l.kind === 'cooc') continue;
        const s = l.source as GraphNode;
        const t = l.target as GraphNode;
        const dx = t.x! - s.x!;
        const dy = t.y! - s.y!;
        const dz = t.z! - s.z!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const targetD =
          l.kind === 'tree'
            ? t.type === 'kw'
              ? 135
              : 220
            : l.kind === 'heading'
              ? 125
              : 175;
        const pull = ((d - targetD) / d) * 0.035 * decay;
        if (s.id !== rootNode.id) {
          s.vx! += dx * pull;
          s.vy! += dy * pull;
          s.vz! += dz * pull;
        }
        if (t.id !== rootNode.id) {
          t.vx! -= dx * pull;
          t.vy! -= dy * pull;
          t.vz! -= dz * pull;
        }
      }

      for (const n of nodes) {
        if (n.id === rootNode.id) {
          n.vx = n.vy = n.vz = 0;
          continue;
        }
        const anc = anchor.get(n.id);
        if (anc) {
          const stiff = n.type !== 'kw' ? 0.14 : 0.065;
          n.vx! += (anc.x - n.x!) * stiff;
          n.vy! += (anc.y - n.y!) * stiff;
          n.vz! += (anc.z - n.z!) * stiff;
        }
        n.vx! *= 0.62;
        n.vy! *= 0.62;
        n.vz! *= 0.62;
        n.x! += n.vx!;
        n.y! += n.vy!;
        n.z! += n.vz!;
      }
    }

    // Centre vertically around the midpoint so orbiting feels natural (anchors travel with the nodes)
    let minY = Infinity;
    let maxY = -Infinity;
    nodes.forEach((n) => {
      if (n.y! < minY) minY = n.y!;
      if (n.y! > maxY) maxY = n.y!;
    });
    const midY = (minY + maxY) / 2;
    nodes.forEach((n) => {
      n.y! -= midY;
      n.vx = n.vy = n.vz = 0;
    });
    anchor.forEach((a) => {
      a.y -= midY;
    });
    // Original resting places, so "Reset layout" can undo any nodes the user has pulled around
    const homeAnchor = new Map(Array.from(anchor, ([id, a]) => [id, { ...a }]));
    const floorY = maxY - midY + 60;

    // World bounds & perspective framing
    const R =
      (d3.max(nodes, (n) => Math.sqrt(n.x! ** 2 + n.y! ** 2 + n.z! ** 2)) || 260) + 60;
    const focal = R * 2.8;
    const baseScale = (Math.min(W, H) * 0.54) / R;
    const toBoundsInput = (): Point3DInput[] =>
      nodes.map((n) => ({
        id: n.id,
        x: n.x!,
        y: n.y!,
        z: n.z!,
        padPx: n.type === 'kw' ? 28 : 44,
      }));

    // ---------------------------------------------------------------- Ownership (what travels with a dragged hub)
    const ownedKws = new Map<string, GraphNode[]>();
    nodes.forEach((n) => {
      if (n.type !== 'kw') return;
      const owners = kwLinks.get(n.id) || [];
      const primary = owners.find((o) => o.kind === 'heading')?.hub || owners[0]?.hub;
      if (!primary) return;
      if (!ownedKws.has(primary.id)) ownedKws.set(primary.id, []);
      ownedKws.get(primary.id)!.push(n);
    });
    const carriedBy = (hub: GraphNode): GraphNode[] => {
      const out: GraphNode[] = [];
      const walk = (h: GraphNode) => {
        (ownedKws.get(h.id) || []).forEach((k) => out.push(k));
        if (h.id === rootNode.id) return;
        (childHubs.get(h.id) || []).forEach((c) => {
          out.push(c);
          walk(c);
        });
      };
      walk(hub);
      return out;
    };
    const kwCounts = new Map<string, number>(
      nodes
        .filter((n) => n.type !== 'kw')
        .map((n) => [
          n.id,
          n.id === rootNode.id
            ? nodes.filter((x) => x.type === 'kw').length
            : carriedBy(n).filter((x) => x.type === 'kw').length,
        ])
    );
    const kwCount = (n: GraphNode): number => kwCounts.get(n.id) ?? 0;

    // ---------------------------------------------------------------- Live spring physics
    // Runs only while something is moving, so the page idles at 0% CPU.
    let dragNode: GraphNode | null = null;
    let simFrames = 0;
    let layoutEdited = false;

    const linkRest = (l: GraphLink): number => {
      const t = l.target as GraphNode;
      if (l.kind === 'tree') return t.type === 'kw' ? 135 : 220;
      return l.kind === 'heading' ? 125 : 175;
    };
    const minGap = (a: GraphNode, b: GraphNode): number =>
      a.type !== 'kw' && b.type !== 'kw' ? 150 : a.type !== 'kw' || b.type !== 'kw' ? 95 : 70;
    const isFixed = (n: GraphNode) => n === dragNode || n.id === rootNode.id;

    const physicsStep = (): number => {
      const N = nodes.length;
      for (let i = 0; i < N; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < N; j++) {
          const b = nodes[j];
          const dx = b.x! - a.x!;
          const dy = b.y! - a.y!;
          const dz = b.z! - a.z!;
          const d2 = dx * dx + dy * dy + dz * dz || 0.01;
          const md = minGap(a, b);
          if (d2 >= md * md) continue;
          const d = Math.sqrt(d2);
          const push = ((md - d) / d) * 0.06;
          if (!isFixed(a)) {
            a.vx! -= dx * push;
            a.vy! -= dy * push;
            a.vz! -= dz * push;
          }
          if (!isFixed(b)) {
            b.vx! += dx * push;
            b.vy! += dy * push;
            b.vz! += dz * push;
          }
        }
      }
      for (const l of links) {
        if (l.kind === 'cooc') continue;
        const s = l.source as GraphNode;
        const t = l.target as GraphNode;
        const dx = t.x! - s.x!;
        const dy = t.y! - s.y!;
        const dz = t.z! - s.z!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const pull = ((d - linkRest(l)) / d) * 0.012;
        if (!isFixed(s)) {
          s.vx! += dx * pull;
          s.vy! += dy * pull;
          s.vz! += dz * pull;
        }
        if (!isFixed(t)) {
          t.vx! -= dx * pull;
          t.vy! -= dy * pull;
          t.vz! -= dz * pull;
        }
      }
      let energy = 0;
      for (const n of nodes) {
        if (isFixed(n)) {
          n.vx = n.vy = n.vz = 0;
          continue;
        }
        const anc = anchor.get(n.id);
        if (anc) {
          const k = n.type !== 'kw' ? 0.035 : 0.022;
          n.vx! += (anc.x - n.x!) * k;
          n.vy! += (anc.y - n.y!) * k;
          n.vz! += (anc.z - n.z!) * k;
        }
        n.vx! *= 0.8;
        n.vy! *= 0.8;
        n.vz! *= 0.8;
        n.x! += n.vx!;
        n.y! += n.vy!;
        n.z! += n.vz!;
        energy += n.vx! ** 2 + n.vy! ** 2 + n.vz! ** 2;
      }
      return energy;
    };
    const wake = (frames = 240) => {
      simFrames = Math.max(simFrames, frames);
    };

    // ---------------------------------------------------------------- Canvas
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.className = 'graph-3d-canvas';
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    box.insertBefore(canvas, box.firstChild);
    const ctx = canvas.getContext('2d')!;

    // HUD: quick jumper (top-left) & camera controls (bottom-right)
    const hudTop = document.createElement('div');
    hudTop.className = 'hud-3d-top';
    const jumpSel = document.createElement('select');
    jumpSel.className = 'hud-3d-select';
    jumpSel.setAttribute(
      'aria-label',
      isClusters ? 'Jump to topic cluster' : 'Jump to heading section'
    );
    const hubNodes = nodes.filter((n) => n.type !== 'kw');
    jumpSel.innerHTML =
      `<option value="__overview__">${isClusters ? 'All clusters' : 'All headings'}</option>` +
      hubNodes
        .map((n) => {
          if (isClusters) {
            const tag = n.type === 'root' ? 'Topic' : n.other ? 'Other' : 'Cluster';
            return `<option value="${esc(n.id)}">${tag} · ${esc(trunc(n.label, 34))}</option>`;
          }
          const lvl = n.type === 'root' ? 1 : n.ref?.level || 2;
          const indent = ' '.repeat(Math.max(0, (lvl - 1) * 2));
          const tag = n.type === 'root' ? 'H1' : (n.ref?.tag || 'H2').toUpperCase();
          return `<option value="${esc(n.id)}">${indent}${tag} · ${esc(trunc(n.label, 34))}</option>`;
        })
        .join('');
    hudTop.appendChild(jumpSel);
    box.appendChild(hudTop);

    const hudCtrl = document.createElement('div');
    hudCtrl.className = 'hud-3d-controls';
    hudCtrl.innerHTML = `
      <button type="button" class="hud-3d-btn ${dragTool3d === 'orbit' ? 'on' : ''}" id="hud3d-rotate" aria-pressed="${dragTool3d === 'orbit'}" title="Dragging empty space rotates the graph">Rotate</button>
      <button type="button" class="hud-3d-btn ${dragTool3d === 'pan' ? 'on' : ''}" id="hud3d-pan" aria-pressed="${dragTool3d === 'pan'}" title="Dragging empty space moves the graph">Move</button>
      <span class="hud-3d-sep" aria-hidden="true"></span>
      <button type="button" class="hud-3d-btn icon" id="hud3d-zin" title="Zoom in" aria-label="Zoom in">+</button>
      <button type="button" class="hud-3d-btn icon" id="hud3d-zout" title="Zoom out" aria-label="Zoom out">&minus;</button>
      <span class="hud-3d-sep" aria-hidden="true"></span>
      <button type="button" class="hud-3d-btn" id="hud3d-reset" title="Re-centre the camera">Re-centre</button>
      <button type="button" class="hud-3d-btn" id="hud3d-layout" title="Put dragged nodes back where they started" hidden>Reset layout</button>
      <button type="button" class="hud-3d-btn" id="hud3d-orbit" aria-pressed="false" title="Slowly turn the graph">Spin</button>
    `;
    box.appendChild(hudCtrl);
    const layoutBtn = hudCtrl.querySelector<HTMLButtonElement>('#hud3d-layout');

    // Camera state, inertia & smooth time-based camera animations
    const overviewCam = () =>
      fitCamera3dToViewport({
        pts: toBoundsInput(),
        desiredCam: { ...CAM3D_DEFAULT },
        W,
        H,
        baseScale,
        focal,
      });
    const isAtDefaultCam =
      Math.abs(cam3d.yaw - CAM3D_DEFAULT.yaw) < 1e-4 &&
      Math.abs(cam3d.pitch - CAM3D_DEFAULT.pitch) < 1e-4 &&
      Math.abs(cam3d.zoom - CAM3D_DEFAULT.zoom) < 1e-4 &&
      Math.abs(cam3d.tx) < 1e-4 &&
      Math.abs(cam3d.ty) < 1e-4 &&
      Math.abs(cam3d.tz) < 1e-4;
    if (isAtDefaultCam) {
      Object.assign(cam3d, overviewCam());
    }
    const camTarget = { ...cam3d };
    let velYaw = 0;
    let velPitch = 0;
    let autoOrbit = false;
    let camAnim: {
      start: number;
      duration: number;
      ease: 'inOut' | 'out';
      from: typeof CAM3D_DEFAULT;
      to: typeof CAM3D_DEFAULT;
    } | null = null;
    let hovered: GraphNode | null = null;
    let dirty = true;

    const cSurface = css('--bg-base');
    const cText = css('--text-primary');
    const cMuted = css('--text-secondary');
    const cFaint = css('--text-tertiary');

    const colFor = (n: GraphNode) => nodeColor(n);
    const linkCol = (l: GraphLink, s: GraphNode, t: GraphNode): string => {
      if (l.kind === 'tree' && t.type !== 'kw') return colFor(t);
      if (l.kind === 'heading') return colFor(s.type === 'kw' ? t : s);
      return cText;
    };

    const getNeighbors = (id: string | null): Set<string> | null => {
      if (!id) return null;
      const nb = new Set<string>([id]);
      links.forEach((l) => {
        const sid = (l.source as GraphNode).id;
        const tid = (l.target as GraphNode).id;
        if (sid === id) nb.add(tid);
        if (tid === id) nb.add(sid);
      });
      return nb;
    };

    const projectPt = (
      x: number,
      y: number,
      z: number,
      cy: number,
      sy: number,
      cp: number,
      sp: number,
      cam = cam3d
    ) => {
      const dx = x - cam.tx;
      const dy = y - cam.ty;
      const dz = z - cam.tz;
      const x1 = dx * cy - dz * sy;
      const z1 = dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp;
      const z2 = dy * sp + z1 * cp;
      const denom = Math.max(focal * 0.22, focal + z2);
      const persp = focal / denom;
      const s = persp * baseScale * cam.zoom;
      return {
        px: W / 2 + x1 * s,
        py: H / 2 + y2 * s,
        pz: z2,
        ps: persp,
      };
    };

    /** Screen-plane offset (in world units) -> world-space offset for the current camera. */
    const camToWorld = (ux: number, uy: number) => {
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const cp = Math.cos(cam3d.pitch);
      const sp = Math.sin(cam3d.pitch);
      return {
        x: ux * cy - uy * sy * sp,
        y: uy * cp,
        z: -(ux * sy + uy * cy * sp),
      };
    };

    // Polar floor grid, echoing radial infographic axes
    const ringPts = (radius: number, yPlane: number) =>
      d3.range(0, 97).map((i) => {
        const a = (i / 96) * Math.PI * 2;
        return [Math.cos(a) * radius, yPlane, Math.sin(a) * radius] as [number, number, number];
      });
    const gridR = R * 0.9;
    const floorRings = [0.34, 0.67, 1].map((f) => ringPts(gridR * f, floorY));
    const SPOKES = 12;

    const visualRadius = (n: GraphNode, persp: number): number => {
      const base =
        n.type === 'root'
          ? 24
          : n.type === 'cluster'
            ? n.other
              ? 13
              : Math.max(15, Math.min(21, n.r * 0.9))
            : n.type === 'section'
              ? 15
              : 3.5 + ((n.ref?.relevance || 20) / 100) * 5.5;
      const zoomBoost = Math.pow(cam3d.zoom, 0.42);
      return Math.max(3, Math.min(30, base * persp * zoomBoost));
    };

    const depthOf = (pz: number) => Math.max(0, Math.min(1, (pz + R) / (2 * R)));

    const renderFrame = () => {
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const cp = Math.cos(cam3d.pitch);
      const sp = Math.sin(cam3d.pitch);
      const proj = (x: number, y: number, z: number) => projectPt(x, y, z, cy, sy, cp, sp);

      nodes.forEach((n) => {
        const p = proj(n.x!, n.y!, n.z!);
        n._px = p.px;
        n._py = p.py;
        n._pz = p.pz;
        n._ps = p.ps;
      });

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      const activeId = dragNode?.id || hovered?.id || state.selected;
      const nb = getNeighbors(activeId);

      // 1. Floor: concentric rings + spokes, very quiet
      ctx.lineWidth = 1;
      floorRings.forEach((pts, idx) => {
        ctx.beginPath();
        pts.forEach((pt, i) => {
          const q = proj(pt[0], pt[1], pt[2]);
          if (i === 0) ctx.moveTo(q.px, q.py);
          else ctx.lineTo(q.px, q.py);
        });
        ctx.strokeStyle = toRgba(cText, idx === 2 ? 0.1 : 0.06);
        ctx.stroke();
      });
      const origin = proj(0, floorY, 0);
      for (let i = 0; i < SPOKES; i++) {
        const a = (i / SPOKES) * Math.PI * 2;
        const q = proj(Math.cos(a) * gridR, floorY, Math.sin(a) * gridR);
        ctx.beginPath();
        ctx.moveTo(origin.px, origin.py);
        ctx.lineTo(q.px, q.py);
        ctx.strokeStyle = toRgba(cText, 0.04);
        ctx.stroke();
      }

      // 2. Drop lines from hubs (and the active node) to the floor, with a floor marker
      nodes.forEach((n) => {
        const isActive = n.id === activeId;
        if (n.type === 'kw' && !isActive) return;
        const lit = !nb || nb.has(n.id);
        const f = proj(n.x!, floorY, n.z!);
        ctx.save();
        ctx.setLineDash([2, 4]);
        ctx.strokeStyle = toRgba(colFor(n), isActive ? 0.5 : lit ? 0.18 : 0.05);
        ctx.beginPath();
        ctx.moveTo(n._px!, n._py!);
        ctx.lineTo(f.px, f.py);
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.ellipse(f.px, f.py, 5 * f.ps, 2 * f.ps * Math.max(0.2, Math.abs(sp)), 0, 0, Math.PI * 2);
        ctx.fillStyle = toRgba(colFor(n), isActive ? 0.45 : lit ? 0.2 : 0.06);
        ctx.fill();
      });

      // 3. Links (far-to-near by midpoint depth). Neutral by default, coloured when lit.
      const sortedLinks = [...links].sort((a, b) => {
        const za = ((a.source as GraphNode)._pz! + (a.target as GraphNode)._pz!) / 2;
        const zb = ((b.source as GraphNode)._pz! + (b.target as GraphNode)._pz!) / 2;
        return zb - za;
      });
      sortedLinks.forEach((l) => {
        const s = l.source as GraphNode;
        const t = l.target as GraphNode;
        const fade = 1 - 0.55 * depthOf((s._pz! + t._pz!) / 2);
        const touchesActive = !!activeId && (s.id === activeId || t.id === activeId);
        const hubLink = l.kind === 'tree' && t.type !== 'kw';
        let col: string;
        let alpha: number;
        if (nb && !touchesActive) {
          col = cText;
          alpha = 0.035;
        } else if (touchesActive) {
          col = linkCol(l, s, t);
          alpha = 0.85;
        } else {
          col = hubLink ? linkCol(l, s, t) : cText;
          alpha = (hubLink ? 0.55 : l.kind === 'cooc' ? 0.12 : 0.16) * fade;
        }
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(s._px!, s._py!);
        ctx.lineTo(t._px!, t._py!);
        ctx.strokeStyle = toRgba(col, alpha);
        ctx.lineWidth = touchesActive || hubLink ? 1.5 : 1;
        if (l.kind === 'support') ctx.setLineDash([4, 4]);
        else if (l.kind === 'cooc') ctx.setLineDash([1.5, 4]);
        ctx.stroke();
        ctx.restore();
      });

      // 4. Nodes (back-to-front). Keywords are solid dots; hubs are ringed badges with a count.
      const sortedNodes = [...nodes].sort((a, b) => b._pz! - a._pz!);
      sortedNodes.forEach((n) => {
        const px = n._px!;
        const py = n._py!;
        const sr = visualRadius(n, n._ps!);
        if (px < -60 || px > W + 60 || py < -60 || py > H + 60) return;

        const isSel = n.id === state.selected;
        const isHot = isSel || n.id === hovered?.id || n === dragNode;
        const isLit = !nb || nb.has(n.id);
        const alpha = isLit ? Math.max(0.45, 1 - 0.5 * depthOf(n._pz!)) : 0.14;
        const col = colFor(n);

        if (n.type === 'kw') {
          ctx.beginPath();
          ctx.arc(px, py, sr, 0, Math.PI * 2);
          ctx.fillStyle = toRgba(col, alpha);
          ctx.fill();
          // 2px surface ring keeps overlapping dots apart
          ctx.lineWidth = 2;
          ctx.strokeStyle = cSurface;
          ctx.stroke();
        } else {
          // Opaque surface disc so links never show through the badge
          ctx.beginPath();
          ctx.arc(px, py, sr, 0, Math.PI * 2);
          ctx.fillStyle = cSurface;
          ctx.fill();
          ctx.fillStyle = toRgba(col, 0.16 * alpha);
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = toRgba(col, alpha);
          ctx.stroke();
          if (n.type === 'root') {
            ctx.beginPath();
            ctx.arc(px, py, sr + 5, 0, Math.PI * 2);
            ctx.lineWidth = 1;
            ctx.strokeStyle = toRgba(col, 0.35 * alpha);
            ctx.stroke();
          }
          if (sr >= 10) {
            const count = kwCount(n);
            ctx.font = `500 ${Math.round(Math.min(14, sr * 0.75))}px system-ui, -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = toRgba(cText, alpha);
            ctx.fillText(String(count), px, py + 0.5);
            ctx.textAlign = 'left';
          }
        }

        if (isHot) {
          ctx.beginPath();
          ctx.arc(px, py, sr + (n.type === 'root' ? 9 : 5), 0, Math.PI * 2);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = toRgba(cText, isSel ? 0.9 : 0.6);
          ctx.stroke();
        }
      });

      // 5. Labels: plain text with a surface halo, placed beside the node, collision-culled
      const candidates = nodes
        .filter((n) => {
          if (n.dup) return false;
          if (n._px! < -40 || n._px! > W + 40 || n._py! < -30 || n._py! > H + 30) return false;
          if (n.id === state.selected || n.id === hovered?.id || n === dragNode) return true;
          if (nb) return nb.has(n.id);
          if (state.allLabels) return true;
          if (n.type !== 'kw') return true;
          return labelSet.has(n.id) || cam3d.zoom >= 1.5;
        })
        .map((n) => {
          let prio = 0;
          if (n.id === state.selected || n.id === hovered?.id || n === dragNode) prio = 10000;
          else if (nb && nb.has(n.id)) prio = 5000 + (n.type !== 'kw' ? 500 : 0) + (n.ref?.relevance || 0);
          else if (n.type === 'root') prio = 4000;
          else if (n.type !== 'kw') prio = 3000 - (n.other ? 400 : 0) - n._pz! * 0.2;
          else prio = (labelSet.has(n.id) ? 1000 : 200) + (n.ref?.relevance || 0) - n._pz! * 0.25;
          return { n, prio };
        })
        .sort((a, b) => b.prio - a.prio);

      const placed: Array<[number, number, number, number]> = [];
      const overlaps = (b: [number, number, number, number]) =>
        placed.some(([x1, y1, x2, y2]) => b[0] < x2 && b[2] > x1 && b[1] < y2 && b[3] > y1);

      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      candidates.forEach(({ n }) => {
        const hot = n.id === state.selected || n.id === hovered?.id || n === dragNode;
        const px = n._px!;
        const py = n._py!;
        const sr = visualRadius(n, n._ps!);
        const isHub = n.type !== 'kw';
        const fade = hot ? 1 : Math.max(0.55, 1 - 0.4 * depthOf(n._pz!));

        const tag = isHub
          ? n.type === 'root'
            ? isClusters
              ? 'TOPIC'
              : 'H1'
            : n.type === 'cluster'
              ? n.other
                ? 'OTHER'
                : 'CLUSTER'
              : (n.ref?.tag || 'H2').toUpperCase()
          : '';
        const text = trunc(n.label, isHub ? 30 : 26);
        const nameFont = isHub
          ? `600 ${n.type === 'root' ? 14 : 13}px system-ui, -apple-system, sans-serif`
          : `${hot ? 600 : 500} 12px system-ui, -apple-system, sans-serif`;
        const tagFont = `600 10px system-ui, -apple-system, sans-serif`;
        ctx.font = nameFont;
        const textW = ctx.measureText(text).width;
        ctx.font = tagFont;
        const tagW = tag ? ctx.measureText(tag).width + tag.length * 1.2 : 0;
        const blockW = Math.max(textW, tagW);
        const blockH = isHub ? 28 : 14;

        // Prefer the right of the node; flip left near the edge
        const gap = sr + 7;
        let x = px + gap;
        let align: CanvasTextAlign = 'left';
        if (x + blockW > W - 8) {
          x = px - gap;
          align = 'right';
        }
        const bx1 = align === 'left' ? x : x - blockW;
        const boxRect: [number, number, number, number] = [bx1 - 3, py - blockH / 2 - 3, bx1 + blockW + 3, py + blockH / 2 + 3];
        if (!hot && overlaps(boxRect)) return;
        placed.push(boxRect);

        ctx.textAlign = align;
        const halo = (str: string, yy: number) => {
          ctx.lineWidth = 4;
          ctx.strokeStyle = toRgba(cSurface, 0.9 * fade);
          ctx.strokeText(str, x, yy);
        };
        if (tag) {
          ctx.font = tagFont;
          (ctx as any).letterSpacing = '1.2px';
          halo(tag, py - 7);
          ctx.fillStyle = toRgba(cFaint, fade);
          ctx.fillText(tag, x, py - 7);
          (ctx as any).letterSpacing = '0px';
          ctx.font = nameFont;
          halo(text, py + 7);
          ctx.fillStyle = toRgba(cText, fade);
          ctx.fillText(text, x, py + 7);
        } else {
          ctx.font = nameFont;
          halo(text, py);
          ctx.fillStyle = toRgba(hot ? cText : cMuted, fade);
          ctx.fillText(text, x, py);
        }
      });
      ctx.textAlign = 'left';
      ctx.restore();
    };

    const hitTest = (mx: number, my: number): GraphNode | null => {
      const frontFirst = [...nodes].sort((a, b) => a._pz! - b._pz!);
      for (const n of frontFirst) {
        const sr = Math.max(9, visualRadius(n, n._ps!) + 5);
        const dx = mx - n._px!;
        const dy = my - n._py!;
        if (dx * dx + dy * dy <= sr * sr) return n;
      }
      return null;
    };

    const shortestDeltaYaw = (fromYaw: number, toYaw: number, screenBiasPx?: number) => {
      let d = Math.atan2(Math.sin(toYaw - fromYaw), Math.cos(toYaw - fromYaw));
      if (Math.abs(Math.abs(d) - Math.PI) < 0.08 && screenBiasPx != null) {
        d = screenBiasPx < W / 2 ? Math.PI : -Math.PI;
      }
      return d;
    };

    const animateTo = (
      next: Partial<typeof CAM3D_DEFAULT>,
      ease: 'inOut' | 'out' = 'inOut',
      customDuration?: number,
      screenBiasPx?: number
    ) => {
      const to = { ...cam3d, ...next };
      if (next.yaw != null) {
        to.yaw = cam3d.yaw + shortestDeltaYaw(cam3d.yaw, next.yaw, screenBiasPx);
      }
      to.pitch = Math.max(-1.38, Math.min(1.38, to.pitch));
      to.zoom = Math.max(0.35, Math.min(6, to.zoom));
      const angDist = Math.abs(to.yaw - cam3d.yaw) + Math.abs(to.pitch - cam3d.pitch);
      const moveDist = Math.hypot(to.tx - cam3d.tx, to.ty - cam3d.ty, to.tz - cam3d.tz) / (R || 300);
      const zoomDist = Math.abs(Math.log(to.zoom / (cam3d.zoom || 1)));
      const duration =
        customDuration ??
        Math.round(Math.min(940, Math.max(400, 340 + angDist * 190 + moveDist * 180 + zoomDist * 150)));
      Object.assign(camTarget, to);
      velYaw = 0;
      velPitch = 0;
      camAnim = { start: performance.now(), duration, ease, from: { ...cam3d }, to };
      dirty = true;
    };

    // Bring a clicked back/off-angle node smoothly to the front of the 3D view
    // while keeping the active graph (or, when crowded, the clicked node + its neighbours)
    // framed cleanly inside the visible viewport.
    const bringToFront = (n: GraphNode) => {
      const dx = n.x! - cam3d.tx;
      const dz = n.z! - cam3d.tz;
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const xView = dx * cy - dz * sy;
      const zView = dx * sy + dz * cy;
      const rHoriz = Math.hypot(n.x!, n.z!);
      const frontAngle = Math.abs(Math.atan2(xView, -zView));
      const padX = GRAPH_3D_DEFAULT_INSETS.left;
      const padTop = GRAPH_3D_DEFAULT_INSETS.top;
      const padBot = GRAPH_3D_DEFAULT_INSETS.bottom;
      const inFrame =
        n._px != null &&
        n._py != null &&
        n._px >= padX &&
        n._px <= W - GRAPH_3D_DEFAULT_INSETS.right &&
        n._py >= padTop &&
        n._py <= H - padBot;
      const alreadyFront = rHoriz < 10 || (zView < 0 && frontAngle <= 0.62);
      const preserveClose = cam3d.zoom > 1.45;
      const nb = getNeighbors(n.id);

      const targetYaw = rHoriz > 8 ? -Math.atan2(n.z!, n.x!) - Math.PI / 2 : cam3d.yaw;
      const idealPitch = Math.max(0.18, Math.min(0.56, 0.34 - (n.y! / (R || 300)) * 0.24));
      const targetPitch = cam3d.pitch * 0.3 + idealPitch * 0.7;
      const baseZoom = cam3d.zoom < 0.85 ? 1.0 : cam3d.zoom;

      const fitted = fitCamera3dToViewport({
        pts: toBoundsInput(),
        desiredCam: {
          yaw: alreadyFront ? cam3d.yaw : targetYaw,
          pitch: alreadyFront ? cam3d.pitch : targetPitch,
          zoom: baseZoom,
          tx: cam3d.tx,
          ty: cam3d.ty,
          tz: cam3d.tz,
        },
        focusNodeId: n.id,
        neighborIds: nb,
        preserveCloseZoom: preserveClose,
        W,
        H,
        baseScale,
        focal,
      });

      // Check whether anything actually needs to move (e.g. off-angle, clipped node, or overflowing graph)
      const movedCam =
        Math.abs(fitted.yaw - cam3d.yaw) > 0.02 ||
        Math.abs(fitted.pitch - cam3d.pitch) > 0.02 ||
        Math.abs(fitted.zoom - cam3d.zoom) > 0.03 ||
        Math.hypot(fitted.tx - cam3d.tx, fitted.ty - cam3d.ty, fitted.tz - cam3d.tz) > 4;

      if (alreadyFront && inFrame && !movedCam) return;
      animateTo(fitted, 'inOut', undefined, n._px);
    };

    const flyTo = (n: GraphNode | null) => {
      if (n) {
        const desiredYaw =
          Math.hypot(n.x!, n.z!) > 8 ? -Math.atan2(n.z!, n.x!) - Math.PI / 2 : cam3d.yaw;
        const nb = getNeighbors(n.id);
        const fitted = fitCamera3dToViewport({
          pts: toBoundsInput(),
          desiredCam: {
            tx: n.x!,
            ty: n.y!,
            tz: n.z!,
            zoom: Math.max(cam3d.zoom, 1.45),
            yaw: desiredYaw,
            pitch: cam3d.pitch,
          },
          focusNodeId: n.id,
          neighborIds: nb,
          preserveCloseZoom: true,
          W,
          H,
          baseScale,
          focal,
        });
        animateTo(fitted, 'inOut', undefined, n._px);
      } else {
        animateTo(overviewCam(), 'inOut');
      }
    };

    const shiftCamTargetByCamXY = (ux: number, uy: number) => {
      const w = camToWorld(ux, uy);
      const maxT = R * 1.4;
      const nextCam = clampPanCamera3d(
        toBoundsInput(),
        {
          ...cam3d,
          tx: clampNumber(cam3d.tx + w.x, -maxT, maxT),
          ty: clampNumber(cam3d.ty + w.y, -maxT, maxT),
          tz: clampNumber(cam3d.tz + w.z, -maxT, maxT),
        },
        W,
        H,
        baseScale,
        focal
      );
      cam3d.tx = nextCam.tx;
      cam3d.ty = nextCam.ty;
      cam3d.tz = nextCam.tz;
      camTarget.tx = cam3d.tx;
      camTarget.ty = cam3d.ty;
      camTarget.tz = cam3d.tz;
    };

    /** Moves a node (and the anchors of everything it carries) by a screen-space delta, clamped inside the viewport. */
    const dragBy = (n: GraphNode, dxPx: number, dyPx: number) => {
      const s = baseScale * cam3d.zoom * (n._ps || 1);
      const curProj = projectPoint3D(n.x!, n.y!, n.z!, cam3d, W, H, baseScale, focal);
      const safeX = clampNumber(
        curProj.px + dxPx,
        GRAPH_3D_DEFAULT_INSETS.left,
        W - GRAPH_3D_DEFAULT_INSETS.right
      );
      const safeY = clampNumber(
        curProj.py + dyPx,
        GRAPH_3D_DEFAULT_INSETS.top,
        H - GRAPH_3D_DEFAULT_INSETS.bottom
      );
      const clampedDx = safeX - curProj.px;
      const clampedDy = safeY - curProj.py;
      const w = camToWorld(clampedDx / s, clampedDy / s);
      const nextX = n.x! + w.x;
      const nextY = n.y! + w.y;
      const nextZ = n.z! + w.z;
      const maxWorld = R * 1.15;
      const dist = Math.hypot(nextX, nextY, nextZ);
      const scaleLimit = dist > maxWorld && dist > 1 ? maxWorld / dist : 1;
      const stepX = nextX * scaleLimit - n.x!;
      const stepY = nextY * scaleLimit - n.y!;
      const stepZ = nextZ * scaleLimit - n.z!;
      n.x! += stepX;
      n.y! += stepY;
      n.z! += stepZ;
      const move = (id: string) => {
        const a = anchor.get(id);
        if (a) {
          a.x += stepX;
          a.y += stepY;
          a.z += stepZ;
        }
      };
      move(n.id);
      carriedBy(n).forEach((c) => move(c.id));
      wake();
    };

    // ---------------------------------------------------------------- Pointer interaction
    // Drag a node to pull it (its keywords follow on springs). Drag empty space to rotate
    // (or move, with the Move tool). Shift/right-drag swaps rotate and move.
    let dragMode: 'orbit' | 'pan' | 'node' | null = null;
    let pressedNode: GraphNode | null = null;
    let lastX = 0;
    let lastY = 0;
    let moved = 0;

    const idleCursor = () => (dragTool3d === 'pan' ? 'move' : 'grab');

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const wantsAlt = e.button === 2 || e.button === 1 || e.shiftKey;
      pressedNode = !wantsAlt && e.button === 0 ? hitTest(e.clientX - rect.left, e.clientY - rect.top) : null;
      if (pressedNode) {
        dragMode = 'node';
      } else {
        dragMode =
          dragTool3d === 'pan' ? (wantsAlt ? 'orbit' : 'pan') : wantsAlt ? 'pan' : 'orbit';
      }
      lastX = e.clientX;
      lastY = e.clientY;
      moved = 0;
      velYaw = 0;
      velPitch = 0;
      camAnim = null;
      autoOrbitPaused = true;
      canvas.classList.toggle('is-panning', dragMode === 'pan');
      canvas.classList.toggle('is-dragging', dragMode === 'orbit');
    });

    let autoOrbitPaused = false;

    canvas.addEventListener('pointermove', (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      if (dragMode) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        moved += Math.hypot(dx, dy);

        if (dragMode === 'node' && pressedNode) {
          if (moved < 4) return;
          if (!dragNode) {
            dragNode = pressedNode;
            canvas.classList.add('is-grabbing');
            canvas.style.cursor = 'grabbing';
          }
          dragBy(dragNode, dx, dy);
        } else if (dragMode === 'orbit') {
          const dYaw = dx * 0.0075;
          const dPitch = dy * 0.0075;
          cam3d.yaw += dYaw;
          cam3d.pitch = Math.max(-1.38, Math.min(1.38, cam3d.pitch + dPitch));
          camTarget.yaw = cam3d.yaw;
          camTarget.pitch = cam3d.pitch;
          velYaw = dYaw * 0.85;
          velPitch = dPitch * 0.85;
        } else if (dragMode === 'pan') {
          const scale = 1 / (baseScale * cam3d.zoom);
          shiftCamTargetByCamXY(-dx * scale, -dy * scale);
        }
        studio.hideTip();
        dirty = true;
        return;
      }

      const hit = hitTest(mx, my);
      if (hit !== hovered) {
        hovered = hit;
        canvas.style.cursor = hit ? 'grab' : idleCursor();
        dirty = true;
      }
      if (hit) studio.tip(e, hit);
      else studio.hideTip();
    });

    const endDrag = (e: PointerEvent) => {
      if (!dragMode) return;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      const wasClick = moved < 4 && e.button === 0;
      const wasNodeDrag = !!dragNode;
      dragMode = null;
      dragNode = null;
      autoOrbitPaused = false;
      canvas.classList.remove('is-dragging', 'is-panning', 'is-grabbing');
      canvas.style.cursor = hovered ? 'grab' : idleCursor();
      if (wasNodeDrag) {
        layoutEdited = true;
        if (layoutBtn) layoutBtn.hidden = false;
        wake(300);
      } else if (wasClick) {
        velYaw = 0;
        velPitch = 0;
        const hit = pressedNode;
        select(hit);
        if (hit) bringToFront(hit);
        jumpSel.value = hit && hit.type !== 'kw' ? hit.id : '__overview__';
      }
      pressedNode = null;
      dirty = true;
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('mouseleave', () => {
      if (!dragMode && hovered) {
        hovered = null;
        dirty = true;
      }
      studio.hideTip();
    });

    canvas.addEventListener('dblclick', (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      select(hit);
      flyTo(hit);
      jumpSel.value = hit && hit.type !== 'kw' ? hit.id : '__overview__';
    });

    // Cursor-anchored wheel zoom
    canvas.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        camAnim = null;
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const oldZoom = cam3d.zoom;
        const newZoom = Math.max(0.35, Math.min(6, oldZoom * Math.exp(-e.deltaY * 0.0018)));
        if (newZoom !== oldZoom) {
          let anchorPs = 1;
          let bestD2 = 120 * 120;
          for (const n of nodes) {
            if (n._px == null || n._py == null || n._ps == null) continue;
            const d2 = (mx - n._px) ** 2 + (my - n._py) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              anchorPs = n._ps;
            }
          }
          const invScale = (1 / oldZoom - 1 / newZoom) / (baseScale * anchorPs);
          shiftCamTargetByCamXY((mx - W / 2) * invScale, (my - H / 2) * invScale);
          cam3d.zoom = newZoom;
          camTarget.zoom = newZoom;
          dirty = true;
        }
      },
      { passive: false }
    );

    // HUD wiring
    jumpSel.addEventListener('change', () => {
      const val = jumpSel.value;
      if (val === '__overview__') {
        select(null);
        flyTo(null);
        return;
      }
      const target = byId.get(val) || null;
      select(target);
      flyTo(target);
    });

    const panBtn = hudCtrl.querySelector<HTMLButtonElement>('#hud3d-pan');
    const rotateBtn = hudCtrl.querySelector<HTMLButtonElement>('#hud3d-rotate');
    const setDragTool = (tool: 'pan' | 'orbit') => {
      dragTool3d = tool;
      panBtn?.classList.toggle('on', tool === 'pan');
      panBtn?.setAttribute('aria-pressed', String(tool === 'pan'));
      rotateBtn?.classList.toggle('on', tool === 'orbit');
      rotateBtn?.setAttribute('aria-pressed', String(tool === 'orbit'));
      if (!hovered) canvas.style.cursor = idleCursor();
      update3dHint();
    };
    panBtn?.addEventListener('click', () => setDragTool('pan'));
    rotateBtn?.addEventListener('click', () => setDragTool('orbit'));
    canvas.style.cursor = idleCursor();

    hudCtrl.querySelector('#hud3d-zin')?.addEventListener('click', () => {
      const nextZoom = Math.min(6, cam3d.zoom * 1.28);
      if (state.selected) {
        const sel = byId.get(state.selected);
        if (sel) {
          const fitted = fitCamera3dToViewport({
            pts: toBoundsInput(),
            desiredCam: { ...cam3d, zoom: nextZoom },
            focusNodeId: sel.id,
            neighborIds: getNeighbors(sel.id),
            preserveCloseZoom: true,
            W,
            H,
            baseScale,
            focal,
          });
          animateTo(fitted, 'out', 240);
          return;
        }
      }
      animateTo({ zoom: nextZoom }, 'out', 240);
    });
    hudCtrl.querySelector('#hud3d-zout')?.addEventListener('click', () => {
      const nextZoom = Math.max(0.45, Math.min(6, cam3d.zoom / 1.28));
      const clamped = clampPanCamera3d(
        toBoundsInput(),
        { ...cam3d, zoom: nextZoom },
        W,
        H,
        baseScale,
        focal
      );
      if (nextZoom <= 1.05 && nextZoom >= GRAPH_3D_MIN_READABLE_ZOOM) {
        const fitted = fitCamera3dToViewport({
          pts: toBoundsInput(),
          desiredCam: clamped,
          W,
          H,
          baseScale,
          focal,
        });
        animateTo(fitted, 'out', 240);
        return;
      }
      animateTo(clamped, 'out', 240);
    });
    hudCtrl.querySelector('#hud3d-reset')?.addEventListener('click', () => {
      jumpSel.value = '__overview__';
      select(null);
      flyTo(null);
    });
    layoutBtn?.addEventListener('click', () => {
      homeAnchor.forEach((a, id) => {
        const cur = anchor.get(id);
        if (cur) Object.assign(cur, a);
      });
      layoutEdited = false;
      layoutBtn.hidden = true;
      wake(360);
    });
    const orbitBtn = hudCtrl.querySelector<HTMLButtonElement>('#hud3d-orbit');
    orbitBtn?.addEventListener('click', () => {
      autoOrbit = !autoOrbit;
      orbitBtn.classList.toggle('on', autoOrbit);
      orbitBtn.setAttribute('aria-pressed', String(autoOrbit));
      dirty = true;
    });

    // Animation loop (idles at 0% CPU when nothing moves)
    let rafId = 0;
    let quietFrames = 0;
    const tick = () => {
      if (!box.isConnected) return;
      if (graphPanel.classList.contains('on')) {
        if (dragNode || simFrames > 0) {
          const energy = physicsStep();
          dirty = true;
          if (!dragNode) {
            simFrames--;
            quietFrames = energy < 0.002 ? quietFrames + 1 : 0;
            if (quietFrames > 20) simFrames = 0;
          }
        }
        if (!dragMode) {
          if (Math.abs(velYaw) > 0.0001 || Math.abs(velPitch) > 0.0001) {
            cam3d.yaw += velYaw;
            cam3d.pitch = Math.max(-1.38, Math.min(1.38, cam3d.pitch + velPitch));
            camTarget.yaw = cam3d.yaw;
            camTarget.pitch = cam3d.pitch;
            velYaw *= 0.88;
            velPitch *= 0.88;
            dirty = true;
          }
          if (camAnim) {
            const raw = Math.min(1, (performance.now() - camAnim.start) / camAnim.duration);
            const t =
              camAnim.ease === 'inOut'
                ? raw < 0.5
                  ? 4 * raw * raw * raw
                  : 1 - Math.pow(-2 * raw + 2, 3) / 2
                : 1 - Math.pow(1 - raw, 3);
            const { from, to } = camAnim;
            cam3d.yaw = from.yaw + (to.yaw - from.yaw) * t;
            cam3d.pitch = from.pitch + (to.pitch - from.pitch) * t;
            cam3d.zoom = from.zoom + (to.zoom - from.zoom) * t;
            cam3d.tx = from.tx + (to.tx - from.tx) * t;
            cam3d.ty = from.ty + (to.ty - from.ty) * t;
            cam3d.tz = from.tz + (to.tz - from.tz) * t;
            Object.assign(camTarget, cam3d);
            dirty = true;
            if (raw >= 1) {
              Object.assign(cam3d, to);
              Object.assign(camTarget, to);
              camAnim = null;
            }
          } else if (autoOrbit && !hovered && !autoOrbitPaused) {
            cam3d.yaw += 0.0025;
            camTarget.yaw = cam3d.yaw;
            dirty = true;
          }
        }
        if (dirty) {
          dirty = false;
          renderFrame();
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    renderFrame();
    rafId = requestAnimationFrame(tick);

    stop3d = () => cancelAnimationFrame(rafId);
    reset3d = () => {
      jumpSel.value = '__overview__';
      flyTo(null);
    };
    export3dSvg = () => {
      const lines = links
        .map((l) => {
          const s = l.source as GraphNode;
          const t = l.target as GraphNode;
          const hub = l.kind === 'tree' && t.type !== 'kw';
          return `<line x1="${s._px!.toFixed(1)}" y1="${s._py!.toFixed(1)}" x2="${t._px!.toFixed(1)}" y2="${t._py!.toFixed(1)}" stroke="${hub ? linkCol(l, s, t) : cText}" stroke-opacity="${hub ? 0.55 : 0.16}" stroke-width="${hub ? 1.5 : 1}"${l.kind === 'support' ? ' stroke-dasharray="4 4"' : ''}/>`;
        })
        .join('');
      const sorted = [...nodes].sort((a, b) => b._pz! - a._pz!);
      const circles = sorted
        .map((n) => {
          const r = visualRadius(n, n._ps!);
          const col = colFor(n);
          const showLbl = !n.dup && (state.allLabels || n.type !== 'kw' || labelSet.has(n.id));
          const mark =
            n.type === 'kw'
              ? `<circle cx="${n._px!.toFixed(1)}" cy="${n._py!.toFixed(1)}" r="${r.toFixed(1)}" fill="${col}" stroke="${cSurface}" stroke-width="2"/>`
              : `<circle cx="${n._px!.toFixed(1)}" cy="${n._py!.toFixed(1)}" r="${r.toFixed(1)}" fill="${cSurface}" stroke="${col}" stroke-width="2"/>`;
          const lbl = showLbl
            ? `<text x="${(n._px! + r + 7).toFixed(1)}" y="${(n._py! + 4).toFixed(1)}" fill="${n.type === 'kw' ? cMuted : cText}" font-size="${n.type === 'kw' ? 11 : 12.5}" font-weight="${n.type === 'kw' ? 500 : 600}" paint-order="stroke" stroke="${cSurface}" stroke-width="4">${esc(trunc(n.label, 28))}</text>`
            : '';
          return `<g>${mark}${lbl}</g>`;
        })
        .join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:${cSurface};font-family:system-ui,-apple-system,sans-serif">${lines}${circles}</svg>`;
    };

    state._graph = {
      links,
      onHighlight: () => {
        dirty = true;
      },
    };
    if (state.selected) {
      const n = nodes.find((x) => x.id === state.selected);
      if (n) highlight(n);
      else state.selected = null;
    }
  }

  /** Stops any running animation and drops the previous render's handles. */
  function teardown(): void {
    if (stop3d) {
      stop3d();
      stop3d = null;
    }
    reset3d = null;
    export3dSvg = null;
  }

  /** Resets the camera when the graph switches between clusters and structure. */
  function syncCameraForMode(mode: 'clusters' | 'structure'): void {
    if (last3dMode !== mode) {
      Object.assign(cam3d, CAM3D_DEFAULT);
      last3dMode = mode;
    }
  }

  /** Re-centres the 3D view. Returns false when no 3D graph is showing. */
  function reset(): boolean {
    if (!reset3d) return false;
    reset3d();
    return true;
  }

  /** SVG snapshot of the current 3D view, or null when no 3D graph is showing. */
  function exportSvg(): string | null {
    return export3dSvg ? export3dSvg() : null;
  }

  return { render3D, update3dHint, teardown, syncCameraForMode, reset, exportSvg };
}
