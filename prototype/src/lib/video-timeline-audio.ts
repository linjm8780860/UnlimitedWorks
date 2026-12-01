import type { CanvasVideoTimelineAudioProcessing } from '@/lib/types';

export const DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING: CanvasVideoTimelineAudioProcessing =
  {
    eq: {
      lowGainDb: 0,
      midGainDb: 0,
      highGainDb: 0,
    },
    ducking: {
      enabled: false,
      thresholdDb: -30,
      ratio: 6,
      attackMs: 50,
      releaseMs: 500,
    },
  };

function finite(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeVideoTimelineAudioProcessing(
  processing?: Partial<CanvasVideoTimelineAudioProcessing> | null,
): CanvasVideoTimelineAudioProcessing {
  return {
    eq: {
      lowGainDb: clamp(
        finite(
          processing?.eq?.lowGainDb,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.eq.lowGainDb,
        ),
        -20,
        20,
      ),
      midGainDb: clamp(
        finite(
          processing?.eq?.midGainDb,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.eq.midGainDb,
        ),
        -20,
        20,
      ),
      highGainDb: clamp(
        finite(
          processing?.eq?.highGainDb,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.eq.highGainDb,
        ),
        -20,
        20,
      ),
    },
    ducking: {
      enabled: Boolean(processing?.ducking?.enabled),
      thresholdDb: clamp(
        finite(
          processing?.ducking?.thresholdDb,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.ducking.thresholdDb,
        ),
        -60,
        0,
      ),
      ratio: clamp(
        finite(
          processing?.ducking?.ratio,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.ducking.ratio,
        ),
        1,
        20,
      ),
      attackMs: clamp(
        finite(
          processing?.ducking?.attackMs,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.ducking.attackMs,
        ),
        1,
        2000,
      ),
      releaseMs: clamp(
        finite(
          processing?.ducking?.releaseMs,
          DEFAULT_VIDEO_TIMELINE_AUDIO_PROCESSING.ducking.releaseMs,
        ),
        10,
        9000,
      ),
    },
  };
}

export function videoTimelineEqualizerFilters(
  processing?: Partial<CanvasVideoTimelineAudioProcessing> | null,
) {
  const normalized = normalizeVideoTimelineAudioProcessing(processing);
  const bands = [
    { frequency: 120, gain: normalized.eq.lowGainDb },
    { frequency: 1000, gain: normalized.eq.midGainDb },
    { frequency: 8000, gain: normalized.eq.highGainDb },
  ];
  return bands
    .filter((band) => Math.abs(band.gain) >= 0.05)
    .map(
      (band) =>
        `equalizer=f=${band.frequency}:t=q:w=0.7:g=${band.gain.toFixed(2)}`,
    );
}

export function videoTimelineDuckThresholdLinear(
  thresholdDb: number,
) {
  return 10 ** (clamp(thresholdDb, -60, 0) / 20);
}
