import type {
  CanvasStageCamera,
  CanvasStageCameraAnimation,
  CanvasStageCameraKeyframe,
  CanvasStageObjectAnimation,
  CanvasStageObjectKeyframe,
  CanvasStageTransform,
  CanvasStageView,
} from '@/lib/types';

export const DEFAULT_STAGE_ANIMATION_DURATION = 5;
export const MAX_STAGE_ANIMATION_DURATION = 60;

export function normalizeStageDuration(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_STAGE_ANIMATION_DURATION;
  return Math.max(
    0.1,
    Math.min(MAX_STAGE_ANIMATION_DURATION, Number(value.toFixed(2))),
  );
}

export function sortStageKeyframes<T extends { time: number }>(
  keyframes: T[],
) {
  return [...keyframes].sort((left, right) => left.time - right.time);
}

export function upsertStageKeyframe(
  animation: CanvasStageCameraAnimation | undefined,
  keyframe: CanvasStageCameraKeyframe,
) {
  const keyframes = sortStageKeyframes(animation?.keyframes ?? []).filter(
    (candidate) =>
      candidate.time !== keyframe.time &&
      Math.abs(candidate.time - keyframe.time) > 0.02,
  );
  return {
    duration: normalizeStageDuration(
      animation?.duration ?? DEFAULT_STAGE_ANIMATION_DURATION,
    ),
    keyframes: sortStageKeyframes([
      ...keyframes.map((candidate) => ({
        ...candidate,
        time: Math.min(candidate.time, animation?.duration ?? candidate.time),
      })),
      {
        ...keyframe,
        time: Math.max(
          0,
          Math.min(
            animation?.duration ?? DEFAULT_STAGE_ANIMATION_DURATION,
            keyframe.time,
          ),
        ),
      },
    ]),
  };
}

export function upsertStageObjectKeyframe(
  animation: CanvasStageObjectAnimation | undefined,
  keyframe: CanvasStageObjectKeyframe,
) {
  const keyframes = sortStageKeyframes(animation?.keyframes ?? []).filter(
    (candidate) =>
      candidate.time !== keyframe.time &&
      Math.abs(candidate.time - keyframe.time) > 0.02,
  );
  const duration = normalizeStageDuration(
    animation?.duration ?? DEFAULT_STAGE_ANIMATION_DURATION,
  );
  return {
    duration,
    keyframes: sortStageKeyframes([
      ...keyframes.map((candidate) => ({
        ...candidate,
        time: Math.min(candidate.time, duration),
      })),
      {
        ...keyframe,
        time: Math.max(0, Math.min(duration, keyframe.time)),
      },
    ]),
  };
}

function ease(
  value: number,
  easing: CanvasStageCameraKeyframe['easing'],
) {
  if (easing === 'linear') return value;
  return value < 0.5
    ? 4 * value * value * value
    : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function interpolateTransform(
  from: CanvasStageTransform,
  to: CanvasStageTransform,
  progress: number,
): CanvasStageTransform {
  return {
    x: interpolateNumber(from.x, to.x, progress),
    y: interpolateNumber(from.y, to.y, progress),
    z: interpolateNumber(from.z, to.z, progress),
    scale: interpolateNumber(from.scale, to.scale, progress),
    rotationX: interpolateNumber(
      from.rotationX ?? 0,
      to.rotationX ?? 0,
      progress,
    ),
    rotationY: interpolateNumber(from.rotationY, to.rotationY, progress),
    rotationZ: interpolateNumber(
      from.rotationZ ?? 0,
      to.rotationZ ?? 0,
      progress,
    ),
    visible: progress < 0.5 ? from.visible : to.visible,
  };
}

function interpolateNumber(from: number, to: number, progress: number) {
  return from + (to - from) * progress;
}

export function sampleStageCameraAnimation(
  camera: CanvasStageCamera,
  time: number,
): CanvasStageView {
  const keyframes = sortStageKeyframes(camera.animation?.keyframes ?? []);
  if (keyframes.length === 0) {
    return {
      position: camera.position,
      target: camera.target,
      fov: camera.fov,
    };
  }
  if (keyframes.length === 1 || time <= keyframes[0].time) {
    const first = keyframes[0];
    return {
      position: first.position,
      target: first.target,
      fov: first.fov,
    };
  }
  const last = keyframes[keyframes.length - 1];
  if (time >= last.time) {
    return {
      position: last.position,
      target: last.target,
      fov: last.fov,
    };
  }
  const rightIndex = keyframes.findIndex((keyframe) => keyframe.time >= time);
  const left = keyframes[rightIndex - 1];
  const right = keyframes[rightIndex];
  const span = Math.max(0.0001, right.time - left.time);
  const progress = ease(
    Math.max(0, Math.min(1, (time - left.time) / span)),
    left.easing,
  );
  return {
    position: {
      x: interpolateNumber(left.position.x, right.position.x, progress),
      y: interpolateNumber(left.position.y, right.position.y, progress),
      z: interpolateNumber(left.position.z, right.position.z, progress),
    },
    target: {
      x: interpolateNumber(left.target.x, right.target.x, progress),
      y: interpolateNumber(left.target.y, right.target.y, progress),
      z: interpolateNumber(left.target.z, right.target.z, progress),
    },
    fov: interpolateNumber(left.fov, right.fov, progress),
  };
}

export function sampleStageObjectAnimation(
  transform: CanvasStageTransform,
  animation: CanvasStageObjectAnimation | undefined,
  time: number,
): CanvasStageTransform {
  const keyframes = sortStageKeyframes(animation?.keyframes ?? []);
  if (keyframes.length === 0) return transform;
  if (keyframes.length === 1 || time <= keyframes[0].time) {
    return keyframes[0].transform;
  }
  const last = keyframes[keyframes.length - 1];
  if (time >= last.time) return last.transform;
  const rightIndex = keyframes.findIndex((keyframe) => keyframe.time >= time);
  const left = keyframes[rightIndex - 1];
  const right = keyframes[rightIndex];
  const span = Math.max(0.0001, right.time - left.time);
  const progress = ease(
    Math.max(0, Math.min(1, (time - left.time) / span)),
    left.easing,
  );
  return interpolateTransform(left.transform, right.transform, progress);
}
