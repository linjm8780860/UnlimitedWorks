import type {
  CanvasStageAnimationSequence,
  CanvasStageAnimationSequenceStep,
} from '@/lib/types';

export const DEFAULT_ANIMATION_SEQUENCE_STEP: Omit<
  CanvasStageAnimationSequenceStep,
  'id'
> = {
  clipIndex: 0,
  trigger: 'clip-end',
  playLoops: 1,
  delaySeconds: 0.25,
  speed: 1,
  fadeSeconds: 0.15,
  secondaryClipIndex: null,
  blendWeight: 0.5,
};

export function normalizeAnimationSequence(
  sequence: CanvasStageAnimationSequence | undefined,
  clipCount: number,
): CanvasStageAnimationSequence {
  const lastClipIndex = Math.max(0, clipCount - 1);
  return {
    enabled: sequence?.enabled ?? false,
    loop: sequence?.loop ?? false,
    steps: (sequence?.steps ?? []).map((step) => ({
      ...step,
      clipIndex: Math.max(0, Math.min(lastClipIndex, step.clipIndex)),
      playLoops: Math.max(1, Math.min(20, step.playLoops)),
      delaySeconds: Math.max(0, Math.min(60, step.delaySeconds)),
      speed: Math.max(0.05, Math.min(8, step.speed)),
      fadeSeconds: Math.max(0, Math.min(5, step.fadeSeconds)),
      secondaryClipIndex:
        typeof step.secondaryClipIndex === 'number' &&
        step.secondaryClipIndex >= 0 &&
        step.secondaryClipIndex <= lastClipIndex &&
        step.secondaryClipIndex !== step.clipIndex
          ? step.secondaryClipIndex
          : null,
      blendWeight: Math.max(0, Math.min(1, step.blendWeight ?? 0.5)),
    })),
  };
}

export function animationSequenceStepDuration(
  step: CanvasStageAnimationSequenceStep,
  clipDuration: number,
) {
  if (step.trigger === 'elapsed') {
    return Math.max(0.05, step.delaySeconds);
  }
  const loops = step.trigger === 'clip-loop' ? 1 : step.playLoops;
  return Math.max(
    0.05,
    (Math.max(0.05, clipDuration) * loops) / Math.max(0.05, step.speed),
  );
}

export function createAnimationSequenceStep(
  clipIndex: number,
  id: string,
): CanvasStageAnimationSequenceStep {
  return {
    ...DEFAULT_ANIMATION_SEQUENCE_STEP,
    clipIndex,
    id,
  };
}
