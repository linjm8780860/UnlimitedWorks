import type {
  CanvasVideoTimeline,
  CanvasVideoTimelineClip,
} from '@/lib/types';
import {
  MIN_VIDEO_TIMELINE_CLIP_DURATION,
  normalizeVideoTimeline,
} from './canvas-video-timeline';

export type VideoShotDetectionOptions = {
  sensitivity: number;
  minShotDurationSec: number;
  sampleIntervalSec: number;
  signal?: AbortSignal;
  onProgress?: (progress: number, label: string) => void;
};

export type VideoFrameHistogramSample = {
  time: number;
  histogram: number[];
};

export const DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS = {
  sensitivity: 0.55,
  minShotDurationSec: 0.6,
  sampleIntervalSec: 0.35,
} as const;

const HISTOGRAM_BIN_COUNT = 16;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function median(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function calculateFrameHistogram(
  pixels: Uint8ClampedArray,
): number[] {
  const histogram = Array.from(
    { length: HISTOGRAM_BIN_COUNT * 3 },
    () => 0,
  );
  let pixelCount = 0;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    histogram[Math.min(15, pixels[index] >> 4)] += 1;
    histogram[
      HISTOGRAM_BIN_COUNT + Math.min(15, pixels[index + 1] >> 4)
    ] += 1;
    histogram[
      HISTOGRAM_BIN_COUNT * 2 + Math.min(15, pixels[index + 2] >> 4)
    ] += 1;
    pixelCount += 1;
  }
  if (pixelCount === 0) return histogram;
  return histogram.map((value) => value / pixelCount);
}

export function histogramDifference(left: number[], right: number[]) {
  if (left.length !== right.length || left.length === 0) return 1;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference += Math.abs(left[index] - right[index]);
  }
  const channelCount = Math.max(1, left.length / HISTOGRAM_BIN_COUNT);
  return difference / Math.max(1, channelCount * 2);
}

export function detectShotBoundaries(
  samples: VideoFrameHistogramSample[],
  options: Pick<
    VideoShotDetectionOptions,
    'sensitivity' | 'minShotDurationSec'
  > = DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS,
) {
  if (samples.length < 3) return [];
  const scores = samples.slice(1).map((sample, index) => ({
    time: (samples[index].time + sample.time) / 2,
    score: histogramDifference(samples[index].histogram, sample.histogram),
  }));
  const scoreMedian = median(scores.map((item) => item.score));
  const deviations = scores.map((item) => Math.abs(item.score - scoreMedian));
  const mad = median(deviations);
  const sensitivity = clamp(options.sensitivity, 0, 1);
  const minDuration = Math.max(
    MIN_VIDEO_TIMELINE_CLIP_DURATION,
    options.minShotDurationSec,
  );
  const floor = 0.34 - sensitivity * 0.24;
  const adaptiveFactor = 4.2 - sensitivity * 2.2;
  const threshold = Math.max(floor, scoreMedian + Math.max(0.035, mad) * adaptiveFactor);
  const cuts: number[] = [];

  for (let index = 0; index < scores.length; index += 1) {
    const current = scores[index];
    const previousScore = scores[index - 1]?.score ?? 0;
    const nextScore = scores[index + 1]?.score ?? 0;
    if (
      current.score < threshold ||
      current.score < previousScore * 0.92 ||
      current.score < nextScore * 0.92
    ) {
      continue;
    }
    const previousCut = cuts.at(-1);
    if (previousCut !== undefined && current.time - previousCut < minDuration) {
      continue;
    }
    cuts.push(Number(current.time.toFixed(3)));
  }
  return cuts;
}

function waitForSeek(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('检测镜头时视频定位超时。'));
    }, 12_000);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);
    };
    const handleSeeked = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(video.error ?? new Error('检测镜头时无法读取视频。'));
    };
    video.addEventListener('seeked', handleSeeked, { once: true });
    video.addEventListener('error', handleError, { once: true });
    video.currentTime = time;
  });
}

export async function detectVideoShotCutsFromDataUrl(
  dataUrl: string,
  options: VideoShotDetectionOptions,
) {
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const video = window.document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('读取视频信息超时。'));
    }, 15_000);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener('loadedmetadata', handleLoaded);
      video.removeEventListener('error', handleError);
    };
    const handleLoaded = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(video.error ?? new Error('无法读取视频资源。'));
    };
    video.addEventListener('loadedmetadata', handleLoaded, { once: true });
    video.addEventListener('error', handleError, { once: true });
  });
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  if (duration <= 0) throw new Error('视频时长为空，无法检测镜头。');
  const interval = clamp(options.sampleIntervalSec, 0.15, 2);
  const canvas = window.document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 90;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建镜头检测画布。');
  const samples: VideoFrameHistogramSample[] = [];
  const sampleTimes = Array.from(
    { length: Math.max(1, Math.ceil(duration / interval)) },
    (_, index) => index * interval,
  ).filter((time) => time < duration);
  try {
    for (let index = 0; index < sampleTimes.length; index += 1) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const time = sampleTimes[index];
      await waitForSeek(video, time);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height,
      ).data;
      samples.push({
        time,
        histogram: calculateFrameHistogram(pixels),
      });
      options.onProgress?.(
        (index + 1) / sampleTimes.length,
        `正在检测镜头 ${Math.round(((index + 1) / sampleTimes.length) * 100)}%`,
      );
    }
    return detectShotBoundaries(samples, options);
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

export function videoTimelineSourceKey(
  clip: Pick<CanvasVideoTimelineClip, 'sourceNodeId' | 'assetId'>,
) {
  return `${clip.sourceNodeId}:${clip.assetId}`;
}

export function applyVideoTimelineShotCuts(
  timeline: CanvasVideoTimeline,
  cutsBySource: Record<string, number[]>,
): CanvasVideoTimeline {
  if (Object.keys(cutsBySource).length === 0) return timeline;
  const clips = timeline.clips.flatMap((clip) => {
    if (clip.kind !== 'video') return [clip];
    const cuts = (cutsBySource[videoTimelineSourceKey(clip)] ?? [])
      .filter(
        (time) =>
          time > clip.sourceIn + MIN_VIDEO_TIMELINE_CLIP_DURATION &&
          time < clip.sourceOut - MIN_VIDEO_TIMELINE_CLIP_DURATION,
      )
      .sort((left, right) => left - right);
    if (cuts.length === 0) return [clip];
    const boundaries = [clip.sourceIn, ...cuts, clip.sourceOut];
    const segments = boundaries.slice(0, -1).map((sourceIn, index) => {
      const sourceOut = boundaries[index + 1];
      const isFirst = index === 0;
      const isLast = index === boundaries.length - 2;
      return {
        ...clip,
        id: isFirst ? clip.id : `${clip.id}-shot-${index + 1}`,
        name: `${clip.name} · 镜头 ${index + 1}`,
        sourceIn,
        sourceOut,
        transitionIn: isFirst ? clip.transitionIn : ('none' as const),
        transitionInDuration: isFirst ? clip.transitionInDuration : 0,
        transitionOut: isLast ? clip.transitionOut : ('none' as const),
        transitionOutDuration: isLast ? clip.transitionOutDuration : 0,
      };
    });
    return segments;
  });
  return normalizeVideoTimeline({
    ...timeline,
    clips,
    selectedClipId: clips[0]?.id ?? null,
  });
}
