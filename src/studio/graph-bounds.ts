/**
 * Pure geometry helpers that keep interactive 3D and 2D Knowledge Graphs framed
 * inside the visible viewport unless the graph is genuinely too crowded to fit
 * at a readable scale (in which case the clicked focus node and its nearest
 * neighbourhood stay cleanly inside the frame).
 */

export interface Box2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface ViewportInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Camera3DState {
  yaw: number;
  pitch: number;
  zoom: number;
  tx: number;
  ty: number;
  tz: number;
}

export interface Point3DInput {
  id: string;
  x: number;
  y: number;
  z: number;
  padPx: number;
}

export interface ProjectedPoint3D {
  id: string;
  px: number;
  py: number;
  pz: number;
  ps: number;
  padPx: number;
}

export const GRAPH_3D_MIN_READABLE_ZOOM = 0.58;
export const GRAPH_3D_DEFAULT_INSETS: ViewportInsets = {
  left: 44,
  right: 44,
  top: 52,
  bottom: 62,
};

export function clampNumber(v: number, lo: number, hi: number): number {
  if (hi < lo) return (lo + hi) / 2;
  return Math.max(lo, Math.min(hi, v));
}

export function camToWorldOffset(
  ux: number,
  uy: number,
  yaw: number,
  pitch: number
): { x: number; y: number; z: number } {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    x: ux * cy - uy * sy * sp,
    y: uy * cp,
    z: -(ux * sy + uy * cy * sp),
  };
}

export function projectPoint3D(
  x: number,
  y: number,
  z: number,
  cam: Camera3DState,
  W: number,
  H: number,
  baseScale: number,
  focal: number
): { px: number; py: number; pz: number; ps: number } {
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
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
}

export function measureProjectedBounds3D(
  pts: ReadonlyArray<Point3DInput>,
  cam: Camera3DState,
  W: number,
  H: number,
  baseScale: number,
  focal: number
): { box: Box2D; points: ProjectedPoint3D[] } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const projected: ProjectedPoint3D[] = [];

  for (const pt of pts) {
    const p = projectPoint3D(pt.x, pt.y, pt.z, cam, W, H, baseScale, focal);
    projected.push({
      id: pt.id,
      px: p.px,
      py: p.py,
      pz: p.pz,
      ps: p.ps,
      padPx: pt.padPx,
    });
    minX = Math.min(minX, p.px - pt.padPx);
    maxX = Math.max(maxX, p.px + pt.padPx);
    minY = Math.min(minY, p.py - pt.padPx);
    maxY = Math.max(maxY, p.py + pt.padPx);
  }

  if (!projected.length) {
    return {
      box: { minX: W / 2, maxX: W / 2, minY: H / 2, maxY: H / 2 },
      points: [],
    };
  }

  return {
    box: { minX, maxX, minY, maxY },
    points: projected,
  };
}

function boxForIds(
  projected: ReadonlyArray<ProjectedPoint3D>,
  ids: ReadonlySet<string>
): Box2D | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const p of projected) {
    if (!ids.has(p.id)) continue;
    count++;
    minX = Math.min(minX, p.px - p.padPx);
    maxX = Math.max(maxX, p.px + p.padPx);
    minY = Math.min(minY, p.py - p.padPx);
    maxY = Math.max(maxY, p.py + p.padPx);
  }
  return count ? { minX, maxX, minY, maxY } : null;
}

function shiftCameraByScreenBoxDelta(
  cam: Camera3DState,
  dxScreenPx: number,
  dyScreenPx: number,
  baseScale: number,
  avgPersp = 1
): Camera3DState {
  const denom = Math.max(1e-4, baseScale * cam.zoom * avgPersp);
  const w = camToWorldOffset(-dxScreenPx / denom, -dyScreenPx / denom, cam.yaw, cam.pitch);
  return {
    ...cam,
    tx: cam.tx + w.x,
    ty: cam.ty + w.y,
    tz: cam.tz + w.z,
  };
}

function boxFitsSafeRect(
  box: Box2D,
  W: number,
  H: number,
  insets: ViewportInsets
): boolean {
  return (
    box.minX >= insets.left &&
    box.maxX <= W - insets.right &&
    box.minY >= insets.top &&
    box.maxY <= H - insets.bottom
  );
}

/**
 * Computes the minimal screen-space shift (dx, dy) needed so `box` fits inside
 * the safe viewport rectangle `[insets.left .. W - insets.right] × [insets.top .. H - insets.bottom]`.
 * If `box` is wider/taller than the safe rectangle, centres it along that axis
 * (optionally pinning `anchorPt` inside the safe rectangle so focus nodes never disappear).
 */
export function computeSafeScreenShift(
  box: Box2D,
  W: number,
  H: number,
  insets: ViewportInsets,
  anchorPt?: { px: number; py: number; padPx: number }
): { dx: number; dy: number } {
  const safeL = insets.left;
  const safeR = Math.max(safeL + 20, W - insets.right);
  const safeT = insets.top;
  const safeB = Math.max(safeT + 20, H - insets.bottom);
  const safeW = safeR - safeL;
  const safeH = safeB - safeT;

  let dx = 0;
  if (box.maxX - box.minX <= safeW) {
    if (box.minX < safeL) dx = safeL - box.minX;
    else if (box.maxX > safeR) dx = safeR - box.maxX;
  } else {
    dx = (safeL + safeR) / 2 - (box.minX + box.maxX) / 2;
  }

  let dy = 0;
  if (box.maxY - box.minY <= safeH) {
    if (box.minY < safeT) dy = safeT - box.minY;
    else if (box.maxY > safeB) dy = safeB - box.maxY;
  } else {
    dy = (safeT + safeB) / 2 - (box.minY + box.maxY) / 2;
  }

  // Guarantee anchor point itself never slips outside the safe viewport even when box overflows
  if (anchorPt) {
    const apMinX = anchorPt.px - anchorPt.padPx + dx;
    const apMaxX = anchorPt.px + anchorPt.padPx + dx;
    if (apMaxX - apMinX <= safeW) {
      if (apMinX < safeL) dx += safeL - apMinX;
      else if (apMaxX > safeR) dx += safeR - apMaxX;
    } else {
      dx += (safeL + safeR) / 2 - (anchorPt.px + dx);
    }

    const apMinY = anchorPt.py - anchorPt.padPx + dy;
    const apMaxY = anchorPt.py + anchorPt.padPx + dy;
    if (apMaxY - apMinY <= safeH) {
      if (apMinY < safeT) dy += safeT - apMinY;
      else if (apMaxY > safeB) dy += safeB - apMaxY;
    } else {
      dy += (safeT + safeB) / 2 - (anchorPt.py + dy);
    }
  }

  return { dx, dy };
}

/**
 * Adjusts a target 3D camera `(yaw, pitch, zoom, tx, ty, tz)` so interactive
 * clicks (`bringToFront` / `flyTo`) keep the entire graph inside the viewport
 * whenever it fits at `>= minReadableZoom`, and otherwise keep the clicked node
 * and its immediate neighbourhood framed cleanly inside the safe viewport.
 */
export function fitCamera3dToViewport(opts: {
  pts: ReadonlyArray<Point3DInput>;
  desiredCam: Camera3DState;
  focusNodeId?: string | null;
  neighborIds?: ReadonlySet<string> | null;
  preserveCloseZoom?: boolean;
  W: number;
  H: number;
  baseScale: number;
  focal: number;
  insets?: ViewportInsets;
  minReadableZoom?: number;
}): Camera3DState {
  const {
    pts,
    desiredCam,
    focusNodeId = null,
    neighborIds = null,
    preserveCloseZoom = false,
    W,
    H,
    baseScale,
    focal,
    insets = GRAPH_3D_DEFAULT_INSETS,
    minReadableZoom = GRAPH_3D_MIN_READABLE_ZOOM,
  } = opts;

  if (!pts.length || W <= 0 || H <= 0) return { ...desiredCam };

  const safeW = Math.max(40, W - insets.left - insets.right);
  const safeH = Math.max(40, H - insets.top - insets.bottom);

  // 1. Unless user explicitly requested a close zoom-in (e.g. double-click flyTo),
  //    check if orbiting around the centred graph keeps every node inside the viewport.
  let cam: Camera3DState = {
    ...desiredCam,
    tx: preserveCloseZoom ? desiredCam.tx : 0,
    ty: preserveCloseZoom ? desiredCam.ty : 0,
    tz: preserveCloseZoom ? desiredCam.tz : 0,
  };

  if (!preserveCloseZoom) {
    for (let iter = 0; iter < 3; iter++) {
      const m = measureProjectedBounds3D(pts, cam, W, H, baseScale, focal);
      if (boxFitsSafeRect(m.box, W, H, insets)) {
        return cam;
      }

      const avgPs = m.points.reduce((s, p) => s + p.ps, 0) / m.points.length || 1;
      const bw = Math.max(1, m.box.maxX - m.box.minX);
      const bh = Math.max(1, m.box.maxY - m.box.minY);
      const fitScale = Math.min(safeW / bw, safeH / bh);

      if (fitScale < 0.995) {
        const neededZoom = cam.zoom * fitScale * 0.96;
        if (neededZoom >= minReadableZoom) {
          cam.zoom = Math.max(minReadableZoom, neededZoom);
        } else {
          // Graph is too crowded / large to fit all nodes above minReadableZoom.
          cam.zoom = Math.max(minReadableZoom, Math.min(cam.zoom, 1.05));
          break;
        }
      }

      const recenter = measureProjectedBounds3D(pts, cam, W, H, baseScale, focal);
      const { dx, dy } = computeSafeScreenShift(recenter.box, W, H, insets);
      if (Math.hypot(dx, dy) > 0.5) {
        cam = shiftCameraByScreenBoxDelta(cam, dx, dy, baseScale, avgPs);
      }
    }

    const finalAll = measureProjectedBounds3D(pts, cam, W, H, baseScale, focal);
    if (boxFitsSafeRect(finalAll.box, W, H, insets)) {
      return cam;
    }
  }

  // 2. Graph is crowded at readable zoom OR preserveCloseZoom is active:
  //    prioritize keeping the clicked node + its 1-hop connected neighbourhood
  //    inside the safe viewport while pulling in as much surrounding graph as possible.
  const nbSet = neighborIds && neighborIds.size ? neighborIds : focusNodeId ? new Set([focusNodeId]) : null;
  for (let iter = 0; iter < 3; iter++) {
    const m = measureProjectedBounds3D(pts, cam, W, H, baseScale, focal);
    const anchorProj = focusNodeId ? m.points.find((p) => p.id === focusNodeId) : undefined;
    const focusBox = nbSet ? boxForIds(m.points, nbSet) ?? m.box : m.box;
    const avgPs = anchorProj?.ps ?? (m.points.reduce((s, p) => s + p.ps, 0) / m.points.length || 1);

    const fW = Math.max(1, focusBox.maxX - focusBox.minX);
    const fH = Math.max(1, focusBox.maxY - focusBox.minY);
    if ((fW > safeW || fH > safeH) && cam.zoom > minReadableZoom) {
      const shrink = Math.min(safeW / fW, safeH / fH) * 0.96;
      const nextZoom = Math.max(minReadableZoom, cam.zoom * shrink);
      if (nextZoom < cam.zoom - 0.01) {
        cam.zoom = nextZoom;
        continue;
      }
    }

    const { dx, dy } = computeSafeScreenShift(focusBox, W, H, insets, anchorProj);
    if (Math.hypot(dx, dy) <= 0.5) break;
    cam = shiftCameraByScreenBoxDelta(cam, dx, dy, baseScale, avgPs);
  }

  return cam;
}

/**
 * Clamps manual panning so at least part of the graph's projected bounding box
 * always stays comfortably overlapping the visible viewport.
 */
export function clampPanCamera3d(
  pts: ReadonlyArray<Point3DInput>,
  cam: Camera3DState,
  W: number,
  H: number,
  baseScale: number,
  focal: number,
  insets: ViewportInsets = GRAPH_3D_DEFAULT_INSETS
): Camera3DState {
  if (!pts.length || W <= 0 || H <= 0) return cam;

  // Keep camera target within a sane sphere around the graph centroid so perspective
  // depth never flips behind the camera or runs away during aggressive pan gestures.
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
    cz += p.z;
  }
  cx /= pts.length;
  cy /= pts.length;
  cz /= pts.length;

  let maxDist = 0;
  for (const p of pts) {
    maxDist = Math.max(maxDist, Math.hypot(p.x - cx, p.y - cy, p.z - cz));
  }
  const maxPanDist = Math.max(200, maxDist * 1.45);
  let cur: Camera3DState = { ...cam };
  const panDist = Math.hypot(cur.tx - cx, cur.ty - cy, cur.tz - cz);
  if (panDist > maxPanDist) {
    const s = maxPanDist / panDist;
    cur = {
      ...cur,
      tx: cx + (cur.tx - cx) * s,
      ty: cy + (cur.ty - cy) * s,
      tz: cz + (cur.tz - cz) * s,
    };
  }

  const margin = Math.min(80, Math.min(W, H) * 0.2);
  for (let iter = 0; iter < 5; iter++) {
    const m = measureProjectedBounds3D(pts, cur, W, H, baseScale, focal);
    let dx = 0;
    let dy = 0;

    if (m.box.maxX < insets.left + margin) dx = insets.left + margin - m.box.maxX;
    else if (m.box.minX > W - insets.right - margin) dx = W - insets.right - margin - m.box.minX;

    if (m.box.maxY < insets.top + margin) dy = insets.top + margin - m.box.maxY;
    else if (m.box.minY > H - insets.bottom - margin) dy = H - insets.bottom - margin - m.box.minY;

    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) break;
    const avgPs = m.points.reduce((s, p) => s + p.ps, 0) / m.points.length || 1;
    cur = shiftCameraByScreenBoxDelta(cur, dx, dy, baseScale, avgPs);
  }
  return cur;
}

/**
 * Estimates whether `nNodes` of average radius `avgRadius` with `labelPad`
 * are too crowded to fit inside a 2D canvas of size `width x height` at `minScale`
 * without heavy overlap. Returns the safe world-space bounding box when containment
 * applies, or `null` if the graph is genuinely crowded.
 */
export function compute2dContainmentWorldBox(opts: {
  nodeCount: number;
  avgRadius: number;
  width: number;
  height: number;
  padX?: number;
  padY?: number;
  minReadableScale?: number;
}): {
  crowded: boolean;
  worldBox: Box2D;
  minScale: number;
} {
  const {
    nodeCount,
    avgRadius,
    width,
    height,
    padX = 64,
    padY = 44,
    minReadableScale = 0.56,
  } = opts;

  const usableW = Math.max(120, width - padX * 2);
  const usableH = Math.max(120, height - padY * 2);
  const worldW = usableW / minReadableScale;
  const worldH = usableH / minReadableScale;
  const halfW = worldW / 2;
  const halfH = worldH / 2;

  // Each node needs roughly a cell of diameter 2*(avgRadius + 18px spacing) plus label room
  const cellR = avgRadius + 24;
  const requiredArea = nodeCount * Math.PI * cellR * cellR * 1.45;
  const availableArea = usableW * usableH / (minReadableScale * minReadableScale);
  const crowded = requiredArea > availableArea;

  return {
    crowded,
    worldBox: { minX: -halfW, maxX: halfW, minY: -halfH, maxY: halfH },
    minScale: minReadableScale,
  };
}

/**
 * Computes a minimal adjustment to a 2D zoom transform `{ x, y, k }` so `node`
 * (including radius & label margin) remains clearly visible inside the viewport.
 */
export function ensureNodeInViewport2D(opts: {
  nodeX: number;
  nodeY: number;
  nodeR: number;
  transform: { x: number; y: number; k: number };
  width: number;
  height: number;
  padX?: number;
  padTop?: number;
  padBottom?: number;
}): { x: number; y: number; k: number; changed: boolean } {
  const {
    nodeX,
    nodeY,
    nodeR,
    transform,
    width,
    height,
    padX = 56,
    padTop = 36,
    padBottom = 52,
  } = opts;

  const { k } = transform;
  let { x, y } = transform;

  const sx = nodeX * k + x;
  const sy = nodeY * k + y;
  const reachX = Math.max(24, nodeR * k + 34);
  const reachTop = Math.max(20, nodeR * k + 14);
  const reachBot = Math.max(28, nodeR * k + 26);

  const safeL = padX;
  const safeR = Math.max(safeL + 10, width - padX);
  const safeT = padTop;
  const safeB = Math.max(safeT + 10, height - padBottom);

  let dx = 0;
  if (sx - reachX < safeL) dx = safeL - (sx - reachX);
  else if (sx + reachX > safeR) dx = safeR - (sx + reachX);

  let dy = 0;
  if (sy - reachTop < safeT) dy = safeT - (sy - reachTop);
  else if (sy + reachBot > safeB) dy = safeB - (sy + reachBot);

  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
    return { x, y, k, changed: false };
  }
  x += dx;
  y += dy;
  return { x, y, k, changed: true };
}
