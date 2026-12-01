import { expect, test } from '@playwright/test';
import {
  localizeStageCameraToParent,
  resolveStageCameraWorld,
  stageCameraCanUseParent,
  stageCameraHierarchyDepth,
} from '../../src/features/canvas/canvas-stage-camera-hierarchy';
import type { CanvasStageCamera } from '../../src/lib/types';

const camera = (
  patch: Partial<CanvasStageCamera> & Pick<CanvasStageCamera, 'id'>,
): CanvasStageCamera => ({
  name: patch.id,
  position: { x: 0, y: 0, z: 0 },
  target: { x: 0, y: 0, z: -1 },
  fov: 50,
  aspect: 16 / 9,
  ...patch,
});

test('resolves parented Stage cameras into world space', () => {
  const parent = camera({
    id: 'parent',
    position: { x: 2, y: 1, z: 0 },
    target: { x: 2, y: 1, z: -1 },
  });
  const child = camera({
    id: 'child',
    parentId: 'parent',
    position: { x: 1, y: 0, z: 0 },
    target: { x: 1, y: 0, z: -1 },
  });
  const resolved = resolveStageCameraWorld(child, [parent, child]);
  expect(resolved.position).toEqual({ x: 3, y: 1, z: 0 });
  expect(resolved.target).toEqual({ x: 3, y: 1, z: -1 });
});

test('localizes and restores a camera transform under its parent', () => {
  const parent = camera({
    id: 'parent',
    position: { x: 2, y: 1, z: 0 },
    target: { x: 2, y: 1, z: -1 },
  });
  const child = camera({
    id: 'child',
    parentId: 'parent',
    position: { x: 1.25, y: 0.5, z: 0.75 },
    target: { x: 1.25, y: 0.5, z: -0.25 },
  });
  const world = resolveStageCameraWorld(child, [parent, child]);
  const localized = localizeStageCameraToParent(
    { ...world, parentId: null },
    [parent, child],
    'parent',
  );
  expect(localized.position.x).toBeCloseTo(child.position.x, 3);
  expect(localized.position.y).toBeCloseTo(child.position.y, 3);
  expect(localized.position.z).toBeCloseTo(child.position.z, 3);
  expect(localized.target.x).toBeCloseTo(child.target.x, 3);
  expect(localized.target.y).toBeCloseTo(child.target.y, 3);
  expect(localized.target.z).toBeCloseTo(child.target.z, 3);
});

test('rejects camera hierarchy cycles and reports hierarchy depth', () => {
  const root = camera({ id: 'root' });
  const child = camera({ id: 'child', parentId: 'root' });
  const grandchild = camera({ id: 'grandchild', parentId: 'child' });
  expect(stageCameraHierarchyDepth(grandchild, [root, child, grandchild])).toBe(
    2,
  );
  expect(
    stageCameraCanUseParent('root', 'grandchild', [root, child, grandchild]),
  ).toBe(false);
  expect(
    stageCameraCanUseParent('grandchild', 'root', [root, child, grandchild]),
  ).toBe(true);
});
