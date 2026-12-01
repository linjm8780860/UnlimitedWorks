import { expect, test } from '@playwright/test';
import {
  localizeStageObjectTransform,
  resolveStageObjectWorldTransform,
  stageObjectCanUseParent,
  stageObjectHierarchyDepth,
} from '../../src/features/canvas/canvas-stage-object-hierarchy';
import type { CanvasStageTransform } from '../../src/lib/types';

const transform = (
  patch: Partial<CanvasStageTransform> = {},
): CanvasStageTransform => ({
  x: 0,
  y: 0,
  z: 0,
  scale: 1,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  visible: true,
  ...patch,
});

test('resolves parent object position, scale, and rotation into world space', () => {
  const transforms = {
    parent: transform({
      x: 10,
      y: 2,
      z: -1,
      scale: 2,
      rotationY: Math.PI / 2,
    }),
    child: transform({
      x: 1,
      y: 0.5,
      z: 0,
      scale: 0.5,
    }),
  };
  const world = resolveStageObjectWorldTransform(
    'child',
    { child: 'parent' },
    transforms,
  );
  expect(world.x).toBeCloseTo(10, 3);
  expect(world.y).toBeCloseTo(3, 3);
  expect(world.z).toBeCloseTo(-3, 3);
  expect(world.scale).toBeCloseTo(1, 3);
  expect(world.rotationY).toBeCloseTo(Math.PI / 2, 3);
});

test('localizes a child object transform and restores it under the parent', () => {
  const transforms = {
    parent: transform({
      x: 4,
      y: 1,
      z: 2,
      scale: 1.5,
      rotationY: -0.6,
    }),
    child: transform({
      x: 1.25,
      y: 0.5,
      z: -0.75,
      scale: 0.8,
      rotationY: 0.4,
    }),
  };
  const world = resolveStageObjectWorldTransform(
    'child',
    { child: 'parent' },
    transforms,
  );
  const localized = localizeStageObjectTransform(
    'child',
    {},
    { ...transforms, child: world },
    'parent',
  );
  expect(localized.x).toBeCloseTo(transforms.child.x, 3);
  expect(localized.y).toBeCloseTo(transforms.child.y, 3);
  expect(localized.z).toBeCloseTo(transforms.child.z, 3);
  expect(localized.scale).toBeCloseTo(transforms.child.scale, 3);
  expect(localized.rotationY).toBeCloseTo(transforms.child.rotationY, 3);
});

test('rejects object hierarchy cycles and reports hierarchy depth', () => {
  const parents = {
    child: 'root',
    grandchild: 'child',
  };
  expect(stageObjectHierarchyDepth('grandchild', parents)).toBe(2);
  expect(stageObjectCanUseParent('root', 'grandchild', parents)).toBe(false);
  expect(stageObjectCanUseParent('grandchild', 'root', parents)).toBe(true);
});
