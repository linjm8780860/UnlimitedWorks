import { expect, test } from '@playwright/test';
import {
  stageCameraAspectLabel,
  stageCameraFocalLength,
  stageCameraFocalLengthToFov,
  stageCameraFovToFocalLength,
  stageCameraResolution,
  STAGE_CAMERA_ASPECTS,
  STAGE_CAMERA_RESOLUTIONS,
} from '../../src/features/canvas/canvas-stage-camera';

test('exposes the reference Stage camera aspect and resolution presets', () => {
  expect(STAGE_CAMERA_ASPECTS.map((candidate) => candidate.label)).toEqual([
    '16:9',
    '4:3',
    '1:1',
    '9:16',
    '2.39:1',
  ]);
  expect(STAGE_CAMERA_RESOLUTIONS).toEqual([
    { label: '1920×1080', width: 1920, height: 1080 },
    { label: '1280×720', width: 1280, height: 720 },
    { label: '1080×1920', width: 1080, height: 1920 },
    { label: '2048×2048', width: 2048, height: 2048 },
    { label: '2560×1440', width: 2560, height: 1440 },
  ]);
});

test('converts Stage camera FOV and focal length through the 30mm sensor', () => {
  expect(stageCameraFovToFocalLength(42)).toBeCloseTo(39.08, 2);
  expect(stageCameraFocalLengthToFov(50)).toBeCloseTo(33.4, 1);
  expect(
    stageCameraFocalLength({
      id: 'camera-1',
      name: '机位 1',
      position: { x: 0, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      fov: 55,
      focalLength: 72,
      aspect: 16 / 9,
    }),
  ).toBe(72);
});

test('normalizes Stage camera ratio labels and custom resolutions', () => {
  expect(stageCameraAspectLabel(16 / 9)).toBe('16:9');
  expect(stageCameraAspectLabel(2.39)).toBe('2.39:1');
  expect(stageCameraAspectLabel(1.85)).toBe('1.85:1');
  expect(
    stageCameraResolution({
      id: 'camera-1',
      name: '机位 1',
      position: { x: 0, y: 0, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      fov: 50,
      aspect: 1,
      resolution: { width: 12, height: 9000 },
    }),
  ).toEqual({ width: 64, height: 8192 });
});
