import { describe, expect, it } from 'vitest';
import {
  clampPanCamera3d,
  compute2dContainmentWorldBox,
  ensureNodeInViewport2D,
  fitCamera3dToViewport,
  GRAPH_3D_DEFAULT_INSETS,
  GRAPH_3D_MIN_READABLE_ZOOM,
  measureProjectedBounds3D,
  type Camera3DState,
  type Point3DInput,
} from '../../studio/graph-bounds';

function sampleSphereNodes(): Point3DInput[] {
  const pts: Point3DInput[] = [{ id: 'root', x: 0, y: -150, z: 0, padPx: 44 }];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 220;
    pts.push({
      id: `n${i}`,
      x: Math.cos(a) * r,
      y: (i % 3) * 60 - 60,
      z: Math.sin(a) * r,
      padPx: i % 4 === 0 ? 44 : 28,
    });
  }
  return pts;
}

describe('graph-bounds 3D viewport framing', () => {
  const W = 900;
  const H = 560;
  const R = 320;
  const focal = R * 2.8;
  const baseScale = (Math.min(W, H) * 0.54) / R;

  it('keeps all nodes inside viewport margins when rotating a peripheral/back node to front', () => {
    const pts = sampleSphereNodes();
    const targetNode = pts[6];
    const desiredYaw = -Math.atan2(targetNode.z, targetNode.x) - Math.PI / 2;
    const desiredCam: Camera3DState = {
      yaw: desiredYaw,
      pitch: 0.34,
      zoom: 1.15,
      tx: 0,
      ty: 0,
      tz: 0,
    };

    const fitted = fitCamera3dToViewport({
      pts,
      desiredCam,
      focusNodeId: targetNode.id,
      neighborIds: new Set(['root', targetNode.id]),
      W,
      H,
      baseScale,
      focal,
    });

    const projected = measureProjectedBounds3D(pts, fitted, W, H, baseScale, focal);
    expect(fitted.zoom).toBeGreaterThanOrEqual(GRAPH_3D_MIN_READABLE_ZOOM);
    expect(projected.box.minX).toBeGreaterThanOrEqual(GRAPH_3D_DEFAULT_INSETS.left - 1);
    expect(projected.box.maxX).toBeLessThanOrEqual(W - GRAPH_3D_DEFAULT_INSETS.right + 1);
    expect(projected.box.minY).toBeGreaterThanOrEqual(GRAPH_3D_DEFAULT_INSETS.top - 1);
    expect(projected.box.maxY).toBeLessThanOrEqual(H - GRAPH_3D_DEFAULT_INSETS.bottom + 1);
  });

  it('keeps clicked focus node framed inside viewport even when zoomed in or crowded', () => {
    const pts = sampleSphereNodes();
    const targetNode = pts[4];
    const desiredYaw = -Math.atan2(targetNode.z, targetNode.x) - Math.PI / 2;
    const desiredCam: Camera3DState = {
      yaw: desiredYaw,
      pitch: 0.4,
      zoom: 2.4,
      tx: -120,
      ty: 80,
      tz: -100,
    };

    const fitted = fitCamera3dToViewport({
      pts,
      desiredCam,
      focusNodeId: targetNode.id,
      neighborIds: new Set(['root', targetNode.id]),
      preserveCloseZoom: true,
      W,
      H,
      baseScale,
      focal,
    });

    const projected = measureProjectedBounds3D(pts, fitted, W, H, baseScale, focal);
    const focusProj = projected.points.find((p) => p.id === targetNode.id)!;
    expect(focusProj.px - focusProj.padPx).toBeGreaterThanOrEqual(GRAPH_3D_DEFAULT_INSETS.left - 1);
    expect(focusProj.px + focusProj.padPx).toBeLessThanOrEqual(W - GRAPH_3D_DEFAULT_INSETS.right + 1);
    expect(focusProj.py - focusProj.padPx).toBeGreaterThanOrEqual(GRAPH_3D_DEFAULT_INSETS.top - 1);
    expect(focusProj.py + focusProj.padPx).toBeLessThanOrEqual(H - GRAPH_3D_DEFAULT_INSETS.bottom + 1);
  });

  it('prevents manual pan from pushing the whole 3D graph outside the viewport', () => {
    const pts = sampleSphereNodes();
    const extremePanCam: Camera3DState = {
      yaw: -0.42,
      pitch: 0.36,
      zoom: 1.0,
      tx: 3500,
      ty: -2500,
      tz: 3000,
    };

    const clamped = clampPanCamera3d(pts, extremePanCam, W, H, baseScale, focal);
    const projected = measureProjectedBounds3D(pts, clamped, W, H, baseScale, focal);

    expect(projected.box.maxX).toBeGreaterThan(GRAPH_3D_DEFAULT_INSETS.left);
    expect(projected.box.minX).toBeLessThan(W - GRAPH_3D_DEFAULT_INSETS.right);
    expect(projected.box.maxY).toBeGreaterThan(GRAPH_3D_DEFAULT_INSETS.top);
    expect(projected.box.minY).toBeLessThan(H - GRAPH_3D_DEFAULT_INSETS.bottom);
  });
});

describe('graph-bounds 2D viewport containment & node focus', () => {
  it('detects uncrowded vs genuinely crowded graphs by area density', () => {
    const uncrowded = compute2dContainmentWorldBox({
      nodeCount: 28,
      avgRadius: 10,
      width: 900,
      height: 520,
    });
    expect(uncrowded.crowded).toBe(false);
    expect(uncrowded.worldBox.minX).toBeLessThan(0);
    expect(uncrowded.worldBox.maxX).toBeGreaterThan(0);

    const crowded = compute2dContainmentWorldBox({
      nodeCount: 180,
      avgRadius: 14,
      width: 480,
      height: 420,
    });
    expect(crowded.crowded).toBe(true);
  });

  it('leaves already-visible 2D nodes untouched and pans off-screen clicked nodes into frame', () => {
    const noMove = ensureNodeInViewport2D({
      nodeX: 400,
      nodeY: 240,
      nodeR: 12,
      transform: { x: 0, y: 0, k: 1 },
      width: 880,
      height: 460,
    });
    expect(noMove.changed).toBe(false);

    const offRightBottom = ensureNodeInViewport2D({
      nodeX: 950,
      nodeY: 510,
      nodeR: 14,
      transform: { x: 0, y: 0, k: 1 },
      width: 880,
      height: 460,
    });
    expect(offRightBottom.changed).toBe(true);
    const sx = 950 * offRightBottom.k + offRightBottom.x;
    const sy = 510 * offRightBottom.k + offRightBottom.y;
    expect(sx).toBeLessThan(880 - 40);
    expect(sy).toBeLessThan(460 - 30);
  });
});
