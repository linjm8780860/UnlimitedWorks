import type {
  CanvasStageCamera,
  CanvasStageVec3,
} from '@/lib/types';

type StageQuaternion = {
  x: number;
  y: number;
  z: number;
  w: number;
};

function normalizeVector(vector: CanvasStageVec3): CanvasStageVec3 {
  const length = Math.hypot(vector.x, vector.y, vector.z);
  if (length < 1e-8) return { x: 0, y: 0, z: 0 };
  return {
    x: vector.x / length,
    y: vector.y / length,
    z: vector.z / length,
  };
}

function cross(a: CanvasStageVec3, b: CanvasStageVec3): CanvasStageVec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function quaternionFromBasis(
  xAxis: CanvasStageVec3,
  yAxis: CanvasStageVec3,
  zAxis: CanvasStageVec3,
): StageQuaternion {
  const m11 = xAxis.x;
  const m12 = yAxis.x;
  const m13 = zAxis.x;
  const m21 = xAxis.y;
  const m22 = yAxis.y;
  const m23 = zAxis.y;
  const m31 = xAxis.z;
  const m32 = yAxis.z;
  const m33 = zAxis.z;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const scale = 0.5 / Math.sqrt(trace + 1);
    return {
      w: 0.25 / scale,
      x: (m32 - m23) * scale,
      y: (m13 - m31) * scale,
      z: (m21 - m12) * scale,
    };
  }
  if (m11 > m22 && m11 > m33) {
    const scale = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return {
      w: (m32 - m23) / scale,
      x: 0.25 * scale,
      y: (m12 + m21) / scale,
      z: (m13 + m31) / scale,
    };
  }
  if (m22 > m33) {
    const scale = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return {
      w: (m13 - m31) / scale,
      x: (m12 + m21) / scale,
      y: 0.25 * scale,
      z: (m23 + m32) / scale,
    };
  }
  const scale = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return {
    w: (m21 - m12) / scale,
    x: (m13 + m31) / scale,
    y: (m23 + m32) / scale,
    z: 0.25 * scale,
  };
}

function cameraQuaternion(camera: CanvasStageCamera): StageQuaternion {
  const zAxis = normalizeVector({
    x: camera.position.x - camera.target.x,
    y: camera.position.y - camera.target.y,
    z: camera.position.z - camera.target.z,
  });
  let xAxis = normalizeVector(cross({ x: 0, y: 1, z: 0 }, zAxis));
  if (Math.hypot(xAxis.x, xAxis.y, xAxis.z) < 1e-8) {
    xAxis = normalizeVector(cross({ x: 0, y: 0, z: 1 }, zAxis));
  }
  const yAxis = normalizeVector(cross(zAxis, xAxis));
  return quaternionFromBasis(xAxis, yAxis, zAxis);
}

function applyQuaternion(
  vector: CanvasStageVec3,
  quaternion: StageQuaternion,
): CanvasStageVec3 {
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

function invertQuaternion(quaternion: StageQuaternion): StageQuaternion {
  return {
    x: -quaternion.x,
    y: -quaternion.y,
    z: -quaternion.z,
    w: quaternion.w,
  };
}

function addVectors(
  left: CanvasStageVec3,
  right: CanvasStageVec3,
): CanvasStageVec3 {
  return {
    x: left.x + right.x,
    y: left.y + right.y,
    z: left.z + right.z,
  };
}

function subtractVectors(
  left: CanvasStageVec3,
  right: CanvasStageVec3,
): CanvasStageVec3 {
  return {
    x: left.x - right.x,
    y: left.y - right.y,
    z: left.z - right.z,
  };
}

export function resolveStageCameraWorld(
  camera: CanvasStageCamera,
  cameras: CanvasStageCamera[],
  visiting = new Set<string>(),
): CanvasStageCamera {
  if (!camera.parentId || visiting.has(camera.id)) return camera;
  const parent = cameras.find((candidate) => candidate.id === camera.parentId);
  if (!parent) return camera;
  visiting.add(camera.id);
  const parentWorld = resolveStageCameraWorld(parent, cameras, visiting);
  const parentQuaternion = cameraQuaternion(parentWorld);
  return {
    ...camera,
    position: vectorToStageVec(
      addVectors(
        applyQuaternion(camera.position, parentQuaternion),
        parentWorld.position,
      ),
    ),
    target: vectorToStageVec(
      addVectors(
        applyQuaternion(camera.target, parentQuaternion),
        parentWorld.position,
      ),
    ),
  };
}

export function localizeStageCameraToParent(
  camera: CanvasStageCamera,
  cameras: CanvasStageCamera[],
  parentId: string | null,
) {
  if (!parentId) {
    const world = resolveStageCameraWorld(camera, cameras);
    return {
      ...camera,
      parentId: null,
      position: world.position,
      target: world.target,
    };
  }
  const parent = cameras.find((candidate) => candidate.id === parentId);
  if (!parent) return camera;
  const currentWorld = resolveStageCameraWorld(camera, cameras);
  const parentWorld = resolveStageCameraWorld(parent, cameras);
  const inverseParent = invertQuaternion(cameraQuaternion(parentWorld));
  return {
    ...camera,
    parentId,
    position: vectorToStageVec(
      applyQuaternion(
        subtractVectors(currentWorld.position, parentWorld.position),
        inverseParent,
      ),
    ),
    target: vectorToStageVec(
      applyQuaternion(
        subtractVectors(currentWorld.target, parentWorld.position),
        inverseParent,
      ),
    ),
  };
}

export function stageCameraHierarchyDepth(
  camera: CanvasStageCamera,
  cameras: CanvasStageCamera[],
  visiting = new Set<string>(),
): number {
  if (!camera.parentId || visiting.has(camera.id)) return 0;
  const parent = cameras.find((candidate) => candidate.id === camera.parentId);
  if (!parent) return 0;
  visiting.add(camera.id);
  return 1 + stageCameraHierarchyDepth(parent, cameras, visiting);
}

export function stageCameraCanUseParent(
  cameraId: string,
  parentId: string,
  cameras: CanvasStageCamera[],
) {
  if (cameraId === parentId) return false;
  let current = cameras.find((camera) => camera.id === parentId);
  const visited = new Set<string>();
  while (current?.parentId) {
    if (current.parentId === cameraId || visited.has(current.id)) return false;
    visited.add(current.id);
    current = cameras.find(
      (camera) => camera.id === current?.parentId,
    );
  }
  return true;
}

function vectorToStageVec(vector: CanvasStageVec3): CanvasStageVec3 {
  return {
    x: Number(vector.x.toFixed(3)),
    y: Number(vector.y.toFixed(3)),
    z: Number(vector.z.toFixed(3)),
  };
}
