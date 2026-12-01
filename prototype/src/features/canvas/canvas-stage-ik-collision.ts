export type SegmentPoint = {
  x: number;
  y: number;
  z: number;
};

export type SegmentDistanceResult = {
  distance: number;
  closestA: SegmentPoint;
  closestB: SegmentPoint;
};

function dot(left: SegmentPoint, right: SegmentPoint) {
  return left.x * right.x + left.y * right.y + left.z * right.z;
}

function subtract(left: SegmentPoint, right: SegmentPoint): SegmentPoint {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
    z: left.z - right.z,
  };
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function pointOnSegment(
  start: SegmentPoint,
  direction: SegmentPoint,
  amount: number,
): SegmentPoint {
  return {
    x: start.x + direction.x * amount,
    y: start.y + direction.y * amount,
    z: start.z + direction.z * amount,
  };
}

export function closestPointsBetweenSegments(
  a0: SegmentPoint,
  a1: SegmentPoint,
  b0: SegmentPoint,
  b1: SegmentPoint,
): SegmentDistanceResult {
  const directionA = subtract(a1, a0);
  const directionB = subtract(b1, b0);
  const offset = subtract(a0, b0);
  const lengthA = dot(directionA, directionA);
  const lengthB = dot(directionB, directionB);
  const epsilon = 1e-10;
  let amountA = 0;
  let amountB = 0;

  if (lengthA <= epsilon && lengthB <= epsilon) {
    amountA = 0;
    amountB = 0;
  } else if (lengthA <= epsilon) {
    amountA = 0;
    amountB = clamp01(dot(directionB, offset) / lengthB);
  } else {
    const projectionA = dot(directionA, offset);
    if (lengthB <= epsilon) {
      amountB = 0;
      amountA = clamp01(-projectionA / lengthA);
    } else {
      const mixed = dot(directionA, directionB);
      const projectionB = dot(directionB, offset);
      const denominator = lengthA * lengthB - mixed * mixed;
      amountA =
        denominator !== 0
          ? clamp01((mixed * projectionB - projectionA * lengthB) / denominator)
          : 0;
      amountB = (mixed * amountA + projectionB) / lengthB;
      if (amountB < 0) {
        amountB = 0;
        amountA = clamp01(-projectionA / lengthA);
      } else if (amountB > 1) {
        amountB = 1;
        amountA = clamp01((mixed - projectionA) / lengthA);
      }
    }
  }

  const closestA = pointOnSegment(a0, directionA, amountA);
  const closestB = pointOnSegment(b0, directionB, amountB);
  const delta = subtract(closestA, closestB);
  return {
    distance: Math.sqrt(dot(delta, delta)),
    closestA,
    closestB,
  };
}
