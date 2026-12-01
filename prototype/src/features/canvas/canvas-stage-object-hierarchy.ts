import type { CanvasStageTransform } from '@/lib/types';

type StageVec3 = {
  x: number;
  y: number;
  z: number;
};

type StageQuaternion = StageVec3 & {
  w: number;
};

function eulerToQuaternion(
  rotationX = 0,
  rotationY = 0,
  rotationZ = 0,
): StageQuaternion {
  const cx = Math.cos(rotationX / 2);
  const sx = Math.sin(rotationX / 2);
  const cy = Math.cos(rotationY / 2);
  const sy = Math.sin(rotationY / 2);
  const cz = Math.cos(rotationZ / 2);
  const sz = Math.sin(rotationZ / 2);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
}

function quaternionToEuler(quaternion: StageQuaternion): StageVec3 {
  const { x, y, z, w } = quaternion;
  return {
    x: Math.atan2(
      2 * (w * x + y * z),
      1 - 2 * (x * x + y * y),
    ),
    y: Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x)))),
    z: Math.atan2(
      2 * (w * z + x * y),
      1 - 2 * (y * y + z * z),
    ),
  };
}

function multiplyQuaternions(
  left: StageQuaternion,
  right: StageQuaternion,
): StageQuaternion {
  return {
    x:
      left.w * right.x +
      left.x * right.w +
      left.y * right.z -
      left.z * right.y,
    y:
      left.w * right.y -
      left.x * right.z +
      left.y * right.w +
      left.z * right.x,
    z:
      left.w * right.z +
      left.x * right.y -
      left.y * right.x +
      left.z * right.w,
    w:
      left.w * right.w -
      left.x * right.x -
      left.y * right.y -
      left.z * right.z,
  };
}

function invertQuaternion(quaternion: StageQuaternion): StageQuaternion {
  return {
    x: -quaternion.x,
    y: -quaternion.y,
    z: -quaternion.z,
    w: quaternion.w,
  };
}

function cross(a: StageVec3, b: StageVec3): StageVec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function applyQuaternion(
  vector: StageVec3,
  quaternion: StageQuaternion,
): StageVec3 {
  const qv = {
    x: quaternion.x,
    y: quaternion.y,
    z: quaternion.z,
  };
  const uv = cross(qv, vector);
  const uuv = cross(qv, uv);
  return {
    x: vector.x + 2 * (quaternion.w * uv.x + uuv.x),
    y: vector.y + 2 * (quaternion.w * uv.y + uuv.y),
    z: vector.z + 2 * (quaternion.w * uv.z + uuv.z),
  };
}

function normalizeTransform(transform: CanvasStageTransform) {
  return {
    ...transform,
    scale: Math.max(0.001, transform.scale),
    rotationX: transform.rotationX ?? 0,
    rotationY: transform.rotationY,
    rotationZ: transform.rotationZ ?? 0,
    visible: transform.visible !== false,
  };
}

export function resolveStageObjectWorldTransform(
  assetId: string,
  parents: Record<string, string | null>,
  transforms: Record<string, CanvasStageTransform>,
  visiting = new Set<string>(),
): CanvasStageTransform {
  const transform = normalizeTransform(
    transforms[assetId] ?? {
      x: 0,
      y: 0,
      z: 0,
      scale: 1,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      visible: true,
    },
  );
  const parentId = parents[assetId];
  if (!parentId || visiting.has(assetId) || !transforms[parentId]) {
    return transform;
  }
  visiting.add(assetId);
  const parent = resolveStageObjectWorldTransform(
    parentId,
    parents,
    transforms,
    visiting,
  );
  const parentQuaternion = eulerToQuaternion(
    parent.rotationX,
    parent.rotationY,
    parent.rotationZ,
  );
  const childQuaternion = eulerToQuaternion(
    transform.rotationX,
    transform.rotationY,
    transform.rotationZ,
  );
  const position = applyQuaternion(
    {
      x: transform.x * parent.scale,
      y: transform.y * parent.scale,
      z: transform.z * parent.scale,
    },
    parentQuaternion,
  );
  const rotation = quaternionToEuler(
    multiplyQuaternions(parentQuaternion, childQuaternion),
  );
  return {
    x: Number((parent.x + position.x).toFixed(3)),
    y: Number((parent.y + position.y).toFixed(3)),
    z: Number((parent.z + position.z).toFixed(3)),
    scale: Number((parent.scale * transform.scale).toFixed(3)),
    rotationX: Number(rotation.x.toFixed(3)),
    rotationY: Number(rotation.y.toFixed(3)),
    rotationZ: Number(rotation.z.toFixed(3)),
    visible: parent.visible && transform.visible,
  };
}

export function localizeStageObjectTransform(
  assetId: string,
  parents: Record<string, string | null>,
  transforms: Record<string, CanvasStageTransform>,
  parentId: string | null,
): CanvasStageTransform {
  if (!parentId) {
    return resolveStageObjectWorldTransform(assetId, parents, transforms);
  }
  if (!transforms[parentId]) {
    return transforms[assetId];
  }
  const currentWorld = resolveStageObjectWorldTransform(
    assetId,
    parents,
    transforms,
  );
  const parentWorld = resolveStageObjectWorldTransform(
    parentId,
    parents,
    transforms,
  );
  const inverseParent = invertQuaternion(
    eulerToQuaternion(
      parentWorld.rotationX,
      parentWorld.rotationY,
      parentWorld.rotationZ,
    ),
  );
  const position = applyQuaternion(
    {
      x: (currentWorld.x - parentWorld.x) / parentWorld.scale,
      y: (currentWorld.y - parentWorld.y) / parentWorld.scale,
      z: (currentWorld.z - parentWorld.z) / parentWorld.scale,
    },
    inverseParent,
  );
  const childRotation = eulerToQuaternion(
    currentWorld.rotationX,
    currentWorld.rotationY,
    currentWorld.rotationZ,
  );
  const rotation = quaternionToEuler(
    multiplyQuaternions(inverseParent, childRotation),
  );
  return {
    x: Number(position.x.toFixed(3)),
    y: Number(position.y.toFixed(3)),
    z: Number(position.z.toFixed(3)),
    scale: Number((currentWorld.scale / parentWorld.scale).toFixed(3)),
    rotationX: Number(rotation.x.toFixed(3)),
    rotationY: Number(rotation.y.toFixed(3)),
    rotationZ: Number(rotation.z.toFixed(3)),
    visible: currentWorld.visible,
  };
}

export function stageObjectHierarchyDepth(
  assetId: string,
  parents: Record<string, string | null>,
  visiting = new Set<string>(),
): number {
  const parentId = parents[assetId];
  if (!parentId || visiting.has(assetId)) return 0;
  visiting.add(assetId);
  return 1 + stageObjectHierarchyDepth(parentId, parents, visiting);
}

export function stageObjectCanUseParent(
  assetId: string,
  parentId: string,
  parents: Record<string, string | null>,
) {
  if (assetId === parentId) return false;
  let currentId: string | null | undefined = parentId;
  const visited = new Set<string>();
  while (currentId) {
    if (currentId === assetId || visited.has(currentId)) return false;
    visited.add(currentId);
    currentId = parents[currentId];
  }
  return true;
}
