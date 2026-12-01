import type {
  CanvasVideoTimelineTransitionCurve,
  CanvasVideoTimelineTransitionDirection,
} from '@/lib/types';

export const VIDEO_TIMELINE_TRANSITION_CURVES: Array<{
  value: CanvasVideoTimelineTransitionCurve;
  label: string;
}> = [
  { value: 'linear', label: '线性' },
  { value: 'ease-in', label: '缓入' },
  { value: 'ease-out', label: '缓出' },
  { value: 'ease-in-out', label: '缓入缓出' },
];

export const VIDEO_TIMELINE_TRANSITION_DIRECTIONS: Array<{
  value: CanvasVideoTimelineTransitionDirection;
  label: string;
}> = [
  { value: 'left', label: '从左向右' },
  { value: 'right', label: '从右向左' },
  { value: 'up', label: '从上向下' },
  { value: 'down', label: '从下向上' },
];

export function normalizeVideoTimelineTransitionCurve(
  value: unknown,
): CanvasVideoTimelineTransitionCurve {
  return value === 'ease-in' ||
    value === 'ease-out' ||
    value === 'ease-in-out'
    ? value
    : 'linear';
}

export function normalizeVideoTimelineTransitionDirection(
  value: unknown,
): CanvasVideoTimelineTransitionDirection {
  return value === 'right' || value === 'up' || value === 'down'
    ? value
    : 'left';
}

function progressExpression(
  curve: CanvasVideoTimelineTransitionCurve,
) {
  if (curve === 'ease-in') return 'P*P';
  if (curve === 'ease-out') return '1-(1-P)*(1-P)';
  if (curve === 'ease-in-out') return '3*P*P-2*P*P*P';
  return 'P';
}

export function customVideoTimelineTransitionExpression(
  direction: CanvasVideoTimelineTransitionDirection,
  curve: CanvasVideoTimelineTransitionCurve,
) {
  const progress = `(${progressExpression(curve)})`;
  if (direction === 'right') {
    return `if(gt(X,W*(1-${progress})),B,A)`;
  }
  if (direction === 'up') {
    return `if(lt(Y,H*${progress}),B,A)`;
  }
  if (direction === 'down') {
    return `if(gt(Y,H*(1-${progress})),B,A)`;
  }
  return `if(lt(X,W*${progress}),B,A)`;
}
