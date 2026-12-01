import type { CanvasStageSnapSettings } from '@/lib/types';

export const DEFAULT_STAGE_SNAP_SETTINGS: CanvasStageSnapSettings = {
  enabled: false,
  translation: 0.1,
  rotationDegrees: 15,
  scale: 0.1,
};

export function normalizeStageSnapSettings(
  settings: CanvasStageSnapSettings | undefined,
): CanvasStageSnapSettings {
  return {
    enabled: settings?.enabled ?? DEFAULT_STAGE_SNAP_SETTINGS.enabled,
    translation: Math.max(
      0.01,
      Math.min(10, settings?.translation ?? DEFAULT_STAGE_SNAP_SETTINGS.translation),
    ),
    rotationDegrees: Math.max(
      1,
      Math.min(
        180,
        settings?.rotationDegrees ??
          DEFAULT_STAGE_SNAP_SETTINGS.rotationDegrees,
      ),
    ),
    scale: Math.max(
      0.01,
      Math.min(2, settings?.scale ?? DEFAULT_STAGE_SNAP_SETTINGS.scale),
    ),
  };
}
