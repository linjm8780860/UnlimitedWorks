import type { CanvasStageCamera } from '@/lib/types';

export const STAGE_CAMERA_SENSOR_WIDTH_MM = 30;

export const STAGE_CAMERA_ASPECTS = [
  { label: '16:9', value: 16 / 9 },
  { label: '4:3', value: 4 / 3 },
  { label: '1:1', value: 1 },
  { label: '9:16', value: 9 / 16 },
  { label: '2.39:1', value: 2.39 },
] as const;

export const STAGE_CAMERA_RESOLUTIONS = [
  { label: '1920×1080', width: 1920, height: 1080 },
  { label: '1280×720', width: 1280, height: 720 },
  { label: '1080×1920', width: 1080, height: 1920 },
  { label: '2048×2048', width: 2048, height: 2048 },
  { label: '2560×1440', width: 2560, height: 1440 },
] as const;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (radiansValue: number) => (radiansValue * 180) / Math.PI;

export function stageCameraFovToFocalLength(fov: number) {
  const normalizedFov = Math.max(5, Math.min(170, fov));
  return (
    STAGE_CAMERA_SENSOR_WIDTH_MM /
    (2 * Math.tan(radians(normalizedFov) / 2))
  );
}

export function stageCameraFocalLengthToFov(focalLength: number) {
  const normalizedFocalLength = Math.max(1, Math.min(1000, focalLength));
  return degrees(
    2 *
      Math.atan(
        STAGE_CAMERA_SENSOR_WIDTH_MM /
          (2 * normalizedFocalLength),
      ),
  );
}

export function stageCameraFocalLength(camera: CanvasStageCamera) {
  return Math.max(
    1,
    Math.min(
      1000,
      camera.focalLength ?? stageCameraFovToFocalLength(camera.fov),
    ),
  );
}

export function stageCameraAspectLabel(aspect: number) {
  return (
    STAGE_CAMERA_ASPECTS.find(
      (candidate) => Math.abs(candidate.value - aspect) < 0.001,
    )?.label ?? `${aspect.toFixed(2)}:1`
  );
}

export function stageCameraResolution(
  camera: CanvasStageCamera,
): { width: number; height: number } {
  return {
    width: Math.max(
      64,
      Math.min(8192, Math.round(camera.resolution?.width ?? 1920)),
    ),
    height: Math.max(
      64,
      Math.min(8192, Math.round(camera.resolution?.height ?? 1080)),
    ),
  };
}
