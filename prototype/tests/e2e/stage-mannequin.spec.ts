import { expect, test } from '@playwright/test';
import {
  cloneStageMannequin,
  createStageMannequin,
  STAGE_MANNEQUIN_COLORS,
  STAGE_POSE_PRESETS,
} from '../../src/features/canvas/canvas-stage-mannequin';

test('exposes the reference Stage character palette and built-in poses', () => {
  expect(STAGE_MANNEQUIN_COLORS).toEqual([
    { label: '原白', hex: '#f5f5f5' },
    { label: '珊瑚', hex: '#ff8a7a' },
    { label: '琥珀', hex: '#f59e0b' },
    { label: '薄荷', hex: '#34d399' },
    { label: '天青', hex: '#38bdf8' },
    { label: '紫罗兰', hex: '#a78bfa' },
  ]);
  expect(Object.fromEntries(
    Object.entries(STAGE_POSE_PRESETS).map(([id, preset]) => [
      id,
      preset.label,
    ]),
  )).toEqual({
    stand: '站立(T-pose)',
    relaxed: '自然站立',
    sit: '坐姿',
    wave: '挥手',
  });
});

test('creates the default white mannequin with a stable T-pose', () => {
  expect(createStageMannequin('mannequin-1', 0)).toEqual({
    id: 'mannequin-1',
    name: '小白人 1',
    color: '#f5f5f5',
    posePreset: 'stand',
    boneRotations: {},
  });
});

test('clones mannequin pose state without sharing rotation arrays', () => {
  const source = {
    ...createStageMannequin('mannequin-1', 0),
    color: '#34d399',
    posePreset: 'wave',
    boneRotations: STAGE_POSE_PRESETS.wave.boneRotations,
  };
  const clone = cloneStageMannequin(source, 'mannequin-2');

  expect(clone).toMatchObject({
    id: 'mannequin-2',
    name: '小白人 1 副本',
    color: '#34d399',
    posePreset: 'wave',
  });
  expect(clone.boneRotations).toEqual(source.boneRotations);
  expect(clone.boneRotations.mixamorigRightArm).not.toBe(
    source.boneRotations.mixamorigRightArm,
  );
  clone.boneRotations.mixamorigRightArm[0] = 1;
  expect(source.boneRotations.mixamorigRightArm[0]).toBe(0);
});
