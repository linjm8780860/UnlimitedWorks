import { expect, test } from '@playwright/test';
import {
  DEFAULT_STAGE_SNAP_SETTINGS,
  normalizeStageSnapSettings,
} from '../../src/features/canvas/canvas-stage-snap';

test('normalizes and clamps Stage transform snap settings', () => {
  expect(normalizeStageSnapSettings(undefined)).toEqual(
    DEFAULT_STAGE_SNAP_SETTINGS,
  );
  expect(
    normalizeStageSnapSettings({
      enabled: true,
      translation: -1,
      rotationDegrees: 999,
      scale: 8,
    }),
  ).toEqual({
    enabled: true,
    translation: 0.01,
    rotationDegrees: 180,
    scale: 2,
  });
  expect(
    normalizeStageSnapSettings({
      enabled: true,
      translation: 0.05,
      rotationDegrees: 0,
      scale: 0,
    }),
  ).toEqual({
    enabled: true,
    translation: 0.05,
    rotationDegrees: 1,
    scale: 0.01,
  });
});
