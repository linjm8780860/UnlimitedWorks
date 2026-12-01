import type {
  CanvasStageMannequin,
  CanvasStagePosePreset,
  CanvasStagePoseRotation,
} from '@/lib/types';

export const STAGE_MANNEQUIN_SOURCE = '/stage/Xbot.glb';

export const STAGE_MANNEQUIN_COLORS = [
  { label: '原白', hex: '#f5f5f5' },
  { label: '珊瑚', hex: '#ff8a7a' },
  { label: '琥珀', hex: '#f59e0b' },
  { label: '薄荷', hex: '#34d399' },
  { label: '天青', hex: '#38bdf8' },
  { label: '紫罗兰', hex: '#a78bfa' },
] as const;

export const STAGE_POSE_PRESETS: Record<string, CanvasStagePosePreset> = {
  stand: {
    label: '站立(T-pose)',
    boneRotations: {},
  },
  relaxed: {
    label: '自然站立',
    boneRotations: {
      mixamorigLeftArm: [0, 0, -1.2],
      mixamorigRightArm: [0, 0, 1.2],
      mixamorigLeftForeArm: [0, 0, -0.2],
      mixamorigRightForeArm: [0, 0, 0.2],
    },
  },
  sit: {
    label: '坐姿',
    boneRotations: {
      mixamorigLeftUpLeg: [-1.5, 0, 0.1],
      mixamorigRightUpLeg: [-1.5, 0, -0.1],
      mixamorigLeftLeg: [1.5, 0, 0],
      mixamorigRightLeg: [1.5, 0, 0],
      mixamorigLeftArm: [0, 0, -1.1],
      mixamorigRightArm: [0, 0, 1.1],
    },
  },
  wave: {
    label: '挥手',
    boneRotations: {
      mixamorigRightArm: [0, 0, 2.4],
      mixamorigRightForeArm: [0, 0.4, 0.6],
      mixamorigLeftArm: [0, 0, 1.2],
    },
  },
};

export function cloneStagePoseRotations(
  rotations: Record<string, CanvasStagePoseRotation>,
) {
  return Object.fromEntries(
    Object.entries(rotations).map(([boneName, rotation]) => [
      boneName,
      [...rotation] as CanvasStagePoseRotation,
    ]),
  );
}

export function createStageMannequin(
  id: string,
  index: number,
): CanvasStageMannequin {
  return {
    id,
    name: `小白人 ${index + 1}`,
    color: '#f5f5f5',
    posePreset: 'stand',
    boneRotations: {},
  };
}

export function cloneStageMannequin(
  source: CanvasStageMannequin,
  id: string,
): CanvasStageMannequin {
  return {
    ...source,
    id,
    name: `${source.name} 副本`,
    boneRotations: cloneStagePoseRotations(source.boneRotations),
  };
}
