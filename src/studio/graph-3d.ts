import * as d3 from 'd3';
import { type GraphLink, type GraphNode } from './context';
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
  let dragTool3d: 'pan' | 'orbit' = 'pan';
  const CAM3D_DEFAULT = { yaw: -0.42, pitch: 0.36, zoom: 1.15, tx: 0, ty: 0, tz: 0 };
  const cam3d = { ...CAM3D_DEFAULT };

  function update3dHint(): void {
    const hintEl = $('#hint');
    if (!hintEl || state.layout !== 'network') return;
    hintEl.textContent =
      dragTool3d === 'pan'
        ? 'Drag: move · Right/Shift-drag: rotate · Scroll: zoom at cursor · Dbl-click: focus'
        : 'Drag: rotate · Right/Shift-drag: move · Scroll: zoom at cursor · Dbl-click: focus';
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

    // Center vertically around midpoint for natural orbiting
    let minY = Infinity;
    let maxY = -Infinity;
    nodes.forEach((n) => {
      if (n.y! < minY) minY = n.y!;
      if (n.y! > maxY) maxY = n.y!;
    });
    const midY = (minY + maxY) / 2;
    nodes.forEach((n) => {
      n.y! -= midY;
    });
    const floorY = maxY - midY + 45;
    const h2RingY = topHubs[0]?.y ?? -40;

    // World bounds & perspective framing
    const R =
      (d3.max(nodes, (n) => Math.sqrt(n.x! ** 2 + n.y! ** 2 + n.z! ** 2)) || 260) + 60;
    const focal = R * 2.8;
    const baseScale = (Math.min(W, H) * 0.44) / R;

    // Create High-DPI Canvas
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.className = 'graph-3d-canvas';
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    box.insertBefore(canvas, box.firstChild);
    const ctx = canvas.getContext('2d')!;

    // 3D HUD: Quick Jumper (top-left) & Camera Controls (bottom-right)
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
      `<option value="__overview__">${isClusters ? 'Overview (All clusters)' : 'Overview (All headings)'}</option>` +
      hubNodes
        .map((n) => {
          if (isClusters) {
            const tag = n.type === 'root' ? 'TOPIC' : n.other ? 'OTHER' : 'CLUSTER';
            return `<option value="${esc(n.id)}">${tag} · ${esc(trunc(n.label, 34))}</option>`;
          }
          const lvl = n.type === 'root' ? 1 : n.ref?.level || 2;
          const indent = '\u00A0'.repeat(Math.max(0, (lvl - 1) * 2));
          const tag = n.type === 'root' ? 'H1' : (n.ref?.tag || 'H2').toUpperCase();
          return `<option value="${esc(n.id)}">${indent}${tag} · ${esc(trunc(n.label, 34))}</option>`;
        })
        .join('');
    hudTop.appendChild(jumpSel);
    box.appendChild(hudTop);

    const hudCtrl = document.createElement('div');
    hudCtrl.className = 'hud-3d-controls';
    hudCtrl.innerHTML = `
      <button type="button" class="hud-3d-btn ${dragTool3d === 'pan' ? 'on' : ''}" id="hud3d-pan" aria-pressed="${dragTool3d === 'pan'}" title="Drag to move the graph">Move</button>
      <button type="button" class="hud-3d-btn ${dragTool3d === 'orbit' ? 'on' : ''}" id="hud3d-rotate" aria-pressed="${dragTool3d === 'orbit'}" title="Drag to rotate in 3D">Rotate</button>
      <span class="hud-3d-sep" aria-hidden="true"></span>
      <button type="button" class="hud-3d-btn" id="hud3d-zin" title="Zoom in">+</button>
      <button type="button" class="hud-3d-btn" id="hud3d-zout" title="Zoom out">&minus;</button>
      <button type="button" class="hud-3d-btn" id="hud3d-reset" title="Reset 3D camera">Reset</button>
      <button type="button" class="hud-3d-btn" id="hud3d-orbit" aria-pressed="false" title="Toggle gentle auto-rotation">Auto-orbit</button>
    `;
    box.appendChild(hudCtrl);

    // Camera state, inertia, & smooth time-based camera animations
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

    const cCluster = css('--n-cluster');
    const cBlue = css('--accent-blue');
    const cAccent = css('--accent');
    const cLink = css('--link');

    const colFor = (n: GraphNode) => nodeColor(n);
    const linkCol = (l: GraphLink, s: GraphNode, t: GraphNode): string => {
      if (l.kind === 'cooc') return cCluster;
      if (l.kind === 'heading') return cAccent;
      if (l.kind === 'tree') {
        if (isClusters) {
          return s.id === rootNode.id ? cCluster : (t.ref?.relevance ?? 0) >= 55 ? cAccent : cBlue;
        }
        return cBlue;
      }
      return cLink;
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

    const ringPts = (radius: number, yPlane: number) =>
      d3.range(0, 65).map((i) => {
        const a = (i / 64) * Math.PI * 2;
        return [Math.cos(a) * radius, yPlane, Math.sin(a) * radius] as [number, number, number];
      });
    const eqRing = ringPts(baseR1, h2RingY);
    const floorRing = ringPts(R * 0.88, floorY);

    const visualRadius = (n: GraphNode, persp: number): number => {
      const base =
        n.type === 'root'
          ? 16
          : n.type === 'cluster'
            ? n.other
              ? 8.5
              : Math.max(10.5, Math.min(16.5, n.r * 0.72))
            : n.type === 'section'
              ? 11.5
              : 4.5 + ((n.ref?.relevance || 20) / 100) * 6.5;
      const zoomBoost = Math.pow(cam3d.zoom, 0.42);
      return Math.max(3.5, Math.min(28, base * persp * zoomBoost));
    };

    const drawRoundRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      rad: number
    ) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rad);
    };

    const renderFrame = () => {
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const cp = Math.cos(cam3d.pitch);
      const sp = Math.sin(cam3d.pitch);

      nodes.forEach((n) => {
        const p = projectPt(n.x!, n.y!, n.z!, cy, sy, cp, sp);
        n._px = p.px;
        n._py = p.py;
        n._pz = p.pz;
        n._ps = p.ps;
      });

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      const activeId = hovered?.id || state.selected;
      const nb = getNeighbors(activeId);

      // 1. Subtle 3D orbital reference rings & spokes
      const drawRing = (pts: [number, number, number][], alpha: number, dashed: boolean) => {
        ctx.save();
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const q = projectPt(pt[0], pt[1], pt[2], cy, sy, cp, sp);
          if (idx === 0) ctx.moveTo(q.px, q.py);
          else ctx.lineTo(q.px, q.py);
        });
        ctx.strokeStyle = toRgba(cAccent, alpha);
        ctx.lineWidth = 1;
        if (dashed) ctx.setLineDash([4, 6]);
        ctx.stroke();
        ctx.restore();
      };
      drawRing(eqRing, 0.16, false);
      drawRing(floorRing, 0.09, true);

      // Floor spokes under top-level hubs
      ctx.save();
      ctx.strokeStyle = toRgba(cBlue, 0.08);
      ctx.lineWidth = 1;
      const originP = projectPt(0, floorY, 0, cy, sy, cp, sp);
      topHubs.forEach((s) => {
        const spP = projectPt(s.x!, floorY, s.z!, cy, sy, cp, sp);
        ctx.beginPath();
        ctx.moveTo(originP.px, originP.py);
        ctx.lineTo(spP.px, spP.py);
        ctx.stroke();
      });
      ctx.restore();

      // 2. Links (sorted far-to-near by midpoint depth)
      const sortedLinks = [...links].sort((a, b) => {
        const za = ((a.source as GraphNode)._pz! + (a.target as GraphNode)._pz!) / 2;
        const zb = ((b.source as GraphNode)._pz! + (b.target as GraphNode)._pz!) / 2;
        return zb - za;
      });

      sortedLinks.forEach((l) => {
        const s = l.source as GraphNode;
        const t = l.target as GraphNode;
        const midZ = (s._pz! + t._pz!) / 2;
        const depthFade = Math.max(0.28, 1 - 0.65 * Math.max(0, Math.min(1, (midZ + R) / (2 * R))));
        const isLit = !nb || (s.id === activeId || t.id === activeId);
        const alpha = isLit
          ? (l.kind === 'support' ? 0.52 : l.kind === 'cooc' ? 0.55 : isClusters && s.id !== rootNode.id ? 0.64 : 0.85) * depthFade
          : 0.07;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(s._px!, s._py!);
        ctx.lineTo(t._px!, t._py!);
        ctx.strokeStyle = toRgba(linkCol(l, s, t), alpha);
        ctx.lineWidth = isLit
          ? (l.kind === 'tree' ? (isClusters && t.type === 'kw' ? 1.3 : 1.8) : l.kind === 'heading' ? 1.6 : 1.1) *
            Math.min(1.4, (s._ps! + t._ps!) / 2)
          : 0.9;
        if (l.kind === 'support') ctx.setLineDash([4, 4]);
        else if (l.kind === 'cooc') ctx.setLineDash([2, 4]);
        ctx.stroke();
        ctx.restore();
      });

      // 3. Nodes (sorted back-to-front by pz)
      const sortedNodes = [...nodes].sort((a, b) => b._pz! - a._pz!);
      sortedNodes.forEach((n) => {
        const px = n._px!;
        const py = n._py!;
        const sr = visualRadius(n, n._ps!);
        if (px < -60 || px > W + 60 || py < -60 || py > H + 60) return;

        const isSel = n.id === state.selected;
        const isHov = n.id === hovered?.id;
        const isLit = !nb || nb.has(n.id);
        const depthT = Math.max(0, Math.min(1, (n._pz! + R) / (2 * R)));
        const baseAlpha = isLit ? Math.max(0.4, 1 - 0.52 * depthT) : 0.14;
        const baseCol = colFor(n);

        // Soft aura only on hubs, selected, or hovered
        if ((n.type !== 'kw' || isSel || isHov) && isLit) {
          const auraR = sr * (isSel || isHov ? 2.15 : 1.75);
          const aura = ctx.createRadialGradient(px, py, sr * 0.4, px, py, auraR);
          aura.addColorStop(0, toRgba(baseCol, isSel || isHov ? 0.36 : 0.22));
          aura.addColorStop(1, toRgba(baseCol, 0));
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(px, py, auraR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp 3D sphere shading gradient
        const grad = ctx.createRadialGradient(
          px - sr * 0.32,
          py - sr * 0.32,
          sr * 0.1,
          px,
          py,
          sr
        );
        grad.addColorStop(0, `rgba(255,255,255,${(0.9 * baseAlpha).toFixed(3)})`);
        grad.addColorStop(0.32, toRgba(baseCol, baseAlpha));
        grad.addColorStop(1, toRgba('#040814', Math.min(0.92, baseAlpha * 0.85)));

        ctx.beginPath();
        ctx.arc(px, py, sr, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        // Crisp rim ring
        ctx.lineWidth = isSel || isHov ? 2.2 : n.type !== 'kw' ? 1.3 : 0.9;
        ctx.strokeStyle =
          isSel || isHov
            ? '#ffffff'
            : toRgba(baseCol, Math.min(1, baseAlpha * 0.9));
        ctx.stroke();
      });

      // 4. Crisp Pill Labels with Screen-Space Collision Culling
      const candidates = nodes
        .filter((n) => {
          if (n.dup) return false;
          if (n._px! < -40 || n._px! > W + 40 || n._py! < -30 || n._py! > H + 30) return false;
          if (state.allLabels) return true;
          if (n.id === state.selected || n.id === hovered?.id) return true;
          if (nb && nb.has(n.id)) return true;
          if (n.type !== 'kw') return true;
          // When zoomed in, reveal nearby keywords cleanly even beyond top 22
          return labelSet.has(n.id) || cam3d.zoom >= 1.5;
        })
        .map((n) => {
          let prio = 0;
          if (n.id === state.selected || n.id === hovered?.id) prio = 10000;
          else if (nb && nb.has(n.id)) prio = 5000 + (n.ref?.relevance || 0);
          else if (n.type === 'root') prio = 4000;
          else if (n.type === 'cluster') prio = 3000 - (n.other ? 400 : 0) + (n.ref?.strength || 0) - n._pz! * 0.2;
          else if (n.type === 'section') prio = 3000 - (n.ref?.level || 2) * 100 - n._pz! * 0.2;
          else prio = (labelSet.has(n.id) ? 1000 : 200) + (n.ref?.relevance || 0) - n._pz! * 0.25;
          return { n, prio };
        })
        .sort((a, b) => b.prio - a.prio);

      const placedBoxes: Array<[number, number, number, number]> = [];
      const padMargin = 5;

      candidates.forEach(({ n }) => {
        const isSelOrHov = n.id === state.selected || n.id === hovered?.id;
        const isLit = !nb || nb.has(n.id);
        if (!isLit && !state.allLabels) return;

        const px = n._px!;
        const py = n._py!;
        const sr = visualRadius(n, n._ps!);
        const isHub = n.type !== 'kw';
        const fontSize = isSelOrHov ? 12.5 : n.type === 'root' ? 13 : isHub ? 11.5 : 10.5;
        ctx.font = `${isHub || isSelOrHov ? '600' : '500'} ${fontSize}px Inter, -apple-system, sans-serif`;

        const tagPrefix =
          n.type === 'root'
            ? isClusters
              ? 'TOPIC'
              : 'H1'
            : n.type === 'cluster'
              ? n.other
                ? 'OTHER'
                : 'CLUSTER'
              : n.type === 'section'
                ? (n.ref?.tag || 'H2').toUpperCase()
                : '';
        const textStr = trunc(n.label, n.type === 'section' || n.type === 'cluster' ? 28 : 24);
        const textW = ctx.measureText(textStr).width;
        const tagW = tagPrefix ? ctx.measureText(tagPrefix).width + 10 : 0;
        const pillW = textW + tagW + 14;
        const pillH = fontSize + 8;

        const pillX = Math.max(6, Math.min(W - pillW - 6, px - pillW / 2));
        const pillY = py + sr + 6;
        if (pillY + pillH > H - 6) return;

        // Screen-space collision culling (skip overlapping lower-priority labels unless All labels is on)
        if (!state.allLabels && !isSelOrHov) {
          const x1 = pillX - padMargin;
          const y1 = pillY - padMargin;
          const x2 = pillX + pillW + padMargin;
          const y2 = pillY + pillH + padMargin;
          for (const [bx1, by1, bx2, by2] of placedBoxes) {
            if (x1 < bx2 && x2 > bx1 && y1 < by2 && y2 > by1) {
              return;
            }
          }
          placedBoxes.push([x1, y1, x2, y2]);
        }

        const depthT = Math.max(0, Math.min(1, (n._pz! + R) / (2 * R)));
        const labelAlpha = isSelOrHov ? 1 : Math.max(0.55, 1 - 0.35 * depthT);
        const accentCol = colFor(n);

        // Short vertical stem connecting sphere to pill
        ctx.save();
        ctx.strokeStyle = toRgba(accentCol, 0.45 * labelAlpha);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py + sr + 1);
        ctx.lineTo(px, pillY);
        ctx.stroke();

        // Pill background
        drawRoundRect(pillX, pillY, pillW, pillH, 5);
        ctx.fillStyle = isSelOrHov
          ? `rgba(10, 26, 56, ${(0.96 * labelAlpha).toFixed(3)})`
          : `rgba(6, 11, 26, ${(0.86 * labelAlpha).toFixed(3)})`;
        ctx.fill();
        ctx.lineWidth = isSelOrHov ? 1.4 : 1;
        ctx.strokeStyle = isSelOrHov
          ? '#ffffff'
          : toRgba(accentCol, (isHub ? 0.55 : 0.32) * labelAlpha);
        ctx.stroke();

        // Optional TOPIC/CLUSTER/H1/H2/H3 badge inside pill
        let textStartX = pillX + 7;
        ctx.textBaseline = 'middle';
        if (tagPrefix) {
          ctx.fillStyle = toRgba(accentCol, labelAlpha);
          ctx.font = `700 ${Math.max(9.5, fontSize - 1.5)}px "DM Mono", monospace`;
          ctx.fillText(tagPrefix, textStartX, pillY + pillH / 2 + 0.5);
          textStartX += tagW;
          ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
        }

        // Main label text
        ctx.fillStyle = `rgba(240, 246, 255, ${labelAlpha.toFixed(3)})`;
        ctx.fillText(textStr, textStartX, pillY + pillH / 2 + 0.5);
        ctx.restore();
      });

      ctx.restore();
    };

    const hitTest = (mx: number, my: number): GraphNode | null => {
      // Search front-to-back (lowest pz first)
      const frontFirst = [...nodes].sort((a, b) => a._pz! - b._pz!);
      for (const n of frontFirst) {
        const sr = visualRadius(n, n._ps!) + 6;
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
      camAnim = {
        start: performance.now(),
        duration,
        ease,
        from: { ...cam3d },
        to,
      };
      dirty = true;
    };

    // Bring a clicked back/off-angle node smoothly to the front of the 3D view
    const bringToFront = (n: GraphNode) => {
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const xView = n.x! * cy - n.z! * sy;
      const zView = n.x! * sy + n.z! * cy;
      const rHoriz = Math.hypot(n.x!, n.z!);
      const frontAngle = Math.abs(Math.atan2(xView, -zView));
      const inFrame =
        n._px != null &&
        n._py != null &&
        n._px >= W * 0.12 &&
        n._px <= W * 0.88 &&
        n._py >= H * 0.12 &&
        n._py <= H * 0.78;
      const alreadyFront = rHoriz < 10 || (zView < 0 && frontAngle <= 0.62);

      // Don't jerk the camera if the clicked node is already cleanly at the front
      if (alreadyFront && inFrame) return;

      const targetYaw = rHoriz > 8 ? -Math.atan2(n.z!, n.x!) - Math.PI / 2 : cam3d.yaw;
      const idealPitch = Math.max(0.18, Math.min(0.56, 0.34 - (n.y! / (R || 300)) * 0.24));
      const targetPitch = cam3d.pitch * 0.3 + idealPitch * 0.7;
      const targetZoom = cam3d.zoom < 0.9 ? 1.05 : cam3d.zoom;

      // Keep overall 3D constellation centered when orbiting, but pan just enough so node + pill label fit cleanly
      const baseFocusW =
        targetZoom <= 1.35 ? 0.22 : Math.min(0.88, 0.22 + (targetZoom - 1.35) * 0.38);
      const candWeights = [baseFocusW, 0.55, 0.85, 1.0].filter((w, i, arr) => i === 0 || w > arr[i - 1]);
      let chosen = { tx: n.x! * baseFocusW, ty: n.y! * baseFocusW, tz: n.z! * baseFocusW };

      const tcy = Math.cos(targetYaw);
      const tsy = Math.sin(targetYaw);
      const tcp = Math.cos(targetPitch);
      const tsp = Math.sin(targetPitch);
      for (const fw of candWeights) {
        const probeCam = {
          yaw: targetYaw,
          pitch: targetPitch,
          zoom: targetZoom,
          tx: n.x! * fw,
          ty: n.y! * fw,
          tz: n.z! * fw,
        };
        const p = projectPt(n.x!, n.y!, n.z!, tcy, tsy, tcp, tsp, probeCam);
        chosen = { tx: probeCam.tx, ty: probeCam.ty, tz: probeCam.tz };
        if (p.px >= W * 0.16 && p.px <= W * 0.84 && p.py >= H * 0.18 && p.py <= H * 0.74) {
          break;
        }
      }

      animateTo(
        {
          yaw: targetYaw,
          pitch: targetPitch,
          zoom: targetZoom,
          tx: chosen.tx,
          ty: chosen.ty,
          tz: chosen.tz,
        },
        'inOut',
        undefined,
        n._px
      );
    };

    const flyTo = (n: GraphNode | null) => {
      if (n) {
        const desiredYaw =
          Math.hypot(n.x!, n.z!) > 8 ? -Math.atan2(n.z!, n.x!) - Math.PI / 2 : cam3d.yaw;
        animateTo(
          {
            tx: n.x!,
            ty: n.y!,
            tz: n.z!,
            zoom: Math.max(cam3d.zoom, 1.85),
            yaw: desiredYaw,
          },
          'inOut',
          undefined,
          n._px
        );
      } else {
        animateTo({ ...CAM3D_DEFAULT }, 'inOut');
      }
    };

    // Shared camera-space to world-target displacement helper
    const shiftCamTargetByCamXY = (ux: number, uy: number) => {
      const cy = Math.cos(cam3d.yaw);
      const sy = Math.sin(cam3d.yaw);
      const cp = Math.cos(cam3d.pitch);
      const sp = Math.sin(cam3d.pitch);
      const maxT = R * 1.8;
      cam3d.tx = Math.max(-maxT, Math.min(maxT, cam3d.tx + (ux * cy - uy * sy * sp)));
      cam3d.ty = Math.max(-maxT, Math.min(maxT, cam3d.ty + uy * cp));
      cam3d.tz = Math.max(-maxT, Math.min(maxT, cam3d.tz - (ux * sy + uy * cy * sp)));
      camTarget.tx = cam3d.tx;
      camTarget.ty = cam3d.ty;
      camTarget.tz = cam3d.tz;
    };

    // Pointer Interaction (default Move/pan like Tree view; Rotate toggle or Shift/Right-drag for 3D orbit)
    let dragMode: 'orbit' | 'pan' | null = null;
    let lastX = 0;
    let lastY = 0;
    let moved = 0;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const wantsAlt = e.button === 2 || e.button === 1 || e.shiftKey;
      dragMode =
        dragTool3d === 'pan'
          ? wantsAlt
            ? 'orbit'
            : 'pan'
          : wantsAlt
            ? 'pan'
            : 'orbit';
      lastX = e.clientX;
      lastY = e.clientY;
      moved = 0;
      velYaw = 0;
      velPitch = 0;
      camAnim = null;
      canvas.classList.toggle('is-panning', dragMode === 'pan');
      canvas.classList.toggle('is-dragging', dragMode === 'orbit');
    });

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

        if (dragMode === 'orbit') {
          const dYaw = dx * 0.0075;
          const dPitch = dy * 0.0075;
          cam3d.yaw += dYaw;
          cam3d.pitch = Math.max(-1.38, Math.min(1.38, cam3d.pitch + dPitch));
          camTarget.yaw = cam3d.yaw;
          camTarget.pitch = cam3d.pitch;
          velYaw = dYaw * 0.85;
          velPitch = dPitch * 0.85;
        } else {
          // 1:1 screen-plane drag in world coordinates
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
        canvas.style.cursor = hit ? 'pointer' : dragTool3d === 'pan' ? 'move' : 'grab';
        dirty = true;
      }
      if (hit) {
        studio.tip(e, hit);
      } else {
        studio.hideTip();
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (!dragMode) return;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      const wasClick = moved < 5 && e.button === 0;
      dragMode = null;
      canvas.classList.remove('is-dragging', 'is-panning');
      if (wasClick) {
        velYaw = 0;
        velPitch = 0;
        const rect = canvas.getBoundingClientRect();
        const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
        select(hit);
        if (hit) {
          bringToFront(hit);
        }
        if (hit && jumpSel) {
          jumpSel.value = hit.type === 'kw' ? '__overview__' : hit.id;
        }
        dirty = true;
      }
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
      if (jumpSel) {
        jumpSel.value = hit && hit.type !== 'kw' ? hit.id : '__overview__';
      }
    });

    // Cursor-anchored wheel zoom so zooming magnifies the cluster under the pointer instead of pulling to center
    canvas.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        camAnim = null;
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const oldZoom = cam3d.zoom;
        const factor = Math.exp(-e.deltaY * 0.0018);
        const newZoom = Math.max(0.35, Math.min(6, oldZoom * factor));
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

    // HUD buttons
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
      if (!hovered) canvas.style.cursor = tool === 'pan' ? 'move' : 'grab';
      update3dHint();
    };
    panBtn?.addEventListener('click', () => setDragTool('pan'));
    rotateBtn?.addEventListener('click', () => setDragTool('orbit'));
    if (!hovered) canvas.style.cursor = dragTool3d === 'pan' ? 'move' : 'grab';

    hudCtrl.querySelector('#hud3d-zin')?.addEventListener('click', () => {
      const next: Partial<typeof CAM3D_DEFAULT> = {
        zoom: Math.min(6, cam3d.zoom * 1.28),
      };
      if (
        state.selected &&
        Math.abs(cam3d.tx) < 1 &&
        Math.abs(cam3d.ty) < 1 &&
        Math.abs(cam3d.tz) < 1
      ) {
        const sel = byId.get(state.selected);
        if (sel && sel.id !== rootNode.id) {
          next.tx = sel.x!;
          next.ty = sel.y!;
          next.tz = sel.z!;
        }
      }
      animateTo(next, 'out', 240);
    });
    hudCtrl.querySelector('#hud3d-zout')?.addEventListener('click', () => {
      animateTo({ zoom: Math.max(0.35, cam3d.zoom / 1.28) }, 'out', 240);
    });
    hudCtrl.querySelector('#hud3d-reset')?.addEventListener('click', () => {
      jumpSel.value = '__overview__';
      select(null);
      flyTo(null);
    });
    const orbitBtn = hudCtrl.querySelector<HTMLButtonElement>('#hud3d-orbit');
    orbitBtn?.addEventListener('click', () => {
      autoOrbit = !autoOrbit;
      orbitBtn.classList.toggle('on', autoOrbit);
      orbitBtn.setAttribute('aria-pressed', String(autoOrbit));
      dirty = true;
    });

    // High-FPS animation loop (idle at 0% CPU when nothing moves)
    let rafId = 0;
    const tick = () => {
      if (!box.isConnected) return;
      const visible = graphPanel.classList.contains('on');
      if (visible) {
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
          } else if (autoOrbit && !hovered) {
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
          const col = linkCol(l, s, t);
          return `<line x1="${s._px!.toFixed(1)}" y1="${s._py!.toFixed(1)}" x2="${t._px!.toFixed(1)}" y2="${t._py!.toFixed(1)}" stroke="${col}" stroke-opacity="0.65" stroke-width="1.3"${l.kind === 'support' ? ' stroke-dasharray="4 4"' : ''}/>`;
        })
        .join('');
      const sorted = [...nodes].sort((a, b) => b._pz! - a._pz!);
      const circles = sorted
        .map((n) => {
          const r = visualRadius(n, n._ps!);
          const showLbl = !n.dup && (state.allLabels || n.type !== 'kw' || labelSet.has(n.id));
          return `<g><circle cx="${n._px!.toFixed(1)}" cy="${n._py!.toFixed(1)}" r="${r.toFixed(1)}" fill="${colFor(n)}"/>${showLbl ? `<text x="${n._px!.toFixed(1)}" y="${(n._py! + r + 14).toFixed(1)}" text-anchor="middle" fill="#f0f6ff" font-size="11">${esc(trunc(n.label, 28))}</text>` : ''}</g>`;
        })
        .join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:${css('--bg-base')};font-family:Inter,sans-serif">${lines}${circles}</svg>`;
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
