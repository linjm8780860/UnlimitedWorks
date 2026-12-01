import { expect, test } from '@playwright/test';
import { closestPointsBetweenSegments } from '../../src/features/canvas/canvas-stage-ik-collision';

test('computes robust closest points between non-degenerate segments', () => {
  const parallel = closestPointsBetweenSegments(
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 2, y: 1, z: 0 },
  );
  expect(parallel.distance).toBeCloseTo(1, 8);
  expect(parallel.closestA.y).toBeCloseTo(0, 8);
  expect(parallel.closestB.y).toBeCloseTo(1, 8);

  const crossing = closestPointsBetweenSegments(
    { x: -1, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 1, z: 0 },
  );
  expect(crossing.distance).toBeCloseTo(0, 8);

  const endpoint = closestPointsBetweenSegments(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 2, y: 1, z: 0 },
  );
  expect(endpoint.distance).toBeCloseTo(1, 8);
  expect(endpoint.closestA.x).toBeCloseTo(1, 8);
  expect(endpoint.closestB.x).toBeCloseTo(2, 8);
});

test('handles degenerate and collinear segment inputs', () => {
  const pointAndSegment = closestPointsBetweenSegments(
    { x: 0.5, y: 0.5, z: 0 },
    { x: 0.5, y: 0.5, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
  );
  expect(pointAndSegment.distance).toBeCloseTo(0.5, 8);
  expect(pointAndSegment.closestB.x).toBeCloseTo(0.5, 8);

  const collinearGap = closestPointsBetweenSegments(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 3, y: 0, z: 0 },
  );
  expect(collinearGap.distance).toBeCloseTo(1, 8);
});
