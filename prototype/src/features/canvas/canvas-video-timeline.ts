import { createId } from '@/lib/id';
import { normalizeVideoTimelineAudioProcessing } from '@/lib/video-timeline-audio';
import {
  normalizeVideoTimelineTransitionCurve,
  normalizeVideoTimelineTransitionDirection,
} from '@/lib/video-timeline-transition';
import type {
  CanvasVideoTimeline,
  CanvasVideoTimelineClip,
  CanvasVideoTimelineEntry,
  CanvasVideoTimelineExportSettings,
  CanvasVideoTimelineSubtitleStyle,
  CanvasVideoTimelineSubtitlePreset,
  CanvasVideoTimelineTrack,
  CanvasVideoTimelineTransitionType,
  CanvasVideoTimelineWorkspace,
} from '@/lib/types';

export const VIDEO_TIMELINE_TRACK_ID = 'video-timeline-track';
export const VIDEO_TIMELINE_OVERLAY_TRACK_ID = 'video-timeline-overlay-track';
export const VIDEO_TIMELINE_AUDIO_TRACK_ID = 'video-timeline-audio-track';
export const MIN_VIDEO_TIMELINE_CLIP_DURATION = 0.1;
export const VIDEO_TIMELINE_MIN_GAIN_DB = -60;
export const VIDEO_TIMELINE_MAX_GAIN_DB = 30;
export const VIDEO_TIMELINE_MAX_GAIN = 10 ** (VIDEO_TIMELINE_MAX_GAIN_DB / 20);
export const DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE: CanvasVideoTimelineSubtitleStyle =
  {
    fontFamily: 'sans',
    fontSizeScale: 1,
    color: '#ffffff',
    backgroundOpacity: 0.62,
    position: 'bottom',
    alignment: 'center',
    outline: true,
  };

export const BUILT_IN_VIDEO_TIMELINE_SUBTITLE_PRESETS: CanvasVideoTimelineSubtitlePreset[] =
  [
    {
      id: 'subtitle-preset-standard',
      name: '标准字幕',
      builtIn: true,
      createdAt: 0,
      style: DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
    },
    {
      id: 'subtitle-preset-bold',
      name: '加粗描边',
      builtIn: true,
      createdAt: 0,
      style: {
        ...DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
        fontSizeScale: 1.2,
        backgroundOpacity: 0.78,
        outline: true,
      },
    },
    {
      id: 'subtitle-preset-minimal',
      name: '极简留白',
      builtIn: true,
      createdAt: 0,
      style: {
        ...DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
        fontSizeScale: 0.9,
        backgroundOpacity: 0.18,
        outline: false,
      },
    },
    {
      id: 'subtitle-preset-editorial',
      name: '杂志左对齐',
      builtIn: true,
      createdAt: 0,
      style: {
        ...DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
        fontFamily: 'serif',
        fontSizeScale: 1.05,
        color: '#fff3d1',
        backgroundOpacity: 0.4,
        alignment: 'left',
        outline: false,
      },
    },
    {
      id: 'subtitle-preset-title-top',
      name: '顶部标题',
      builtIn: true,
      createdAt: 0,
      style: {
        ...DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
        fontSizeScale: 1.3,
        backgroundOpacity: 0.52,
        position: 'top',
      },
    },
  ];

export const DEFAULT_VIDEO_TIMELINE_EXPORT_SETTINGS: CanvasVideoTimelineExportSettings =
  {
    format: 'mp4',
    resolution: 'source',
    fps: 30,
    frameInterpolation: false,
    crf: 15,
    bitrateKbps: 8_000,
    fit: 'contain',
    muted: false,
  };

export type CanvasVideoTimelineSource = {
  sourceNodeId: string;
  assetId: string;
  name: string;
  durationSec: number;
  sourceIn?: number;
  sourceOut?: number;
};

function finite(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function videoTimelineGainToDb(gain: number) {
  const value = clamp(finite(gain, 1), 0, VIDEO_TIMELINE_MAX_GAIN);
  if (value <= 0) return VIDEO_TIMELINE_MIN_GAIN_DB;
  return clamp(
    20 * Math.log10(value),
    VIDEO_TIMELINE_MIN_GAIN_DB,
    VIDEO_TIMELINE_MAX_GAIN_DB,
  );
}

export function videoTimelineDbToGain(db: number) {
  const value = clamp(
    finite(db, 0),
    VIDEO_TIMELINE_MIN_GAIN_DB,
    VIDEO_TIMELINE_MAX_GAIN_DB,
  );
  return value <= VIDEO_TIMELINE_MIN_GAIN_DB ? 0 : 10 ** (value / 20);
}

export function videoTimelineGainLabel(gain: number) {
  const db = videoTimelineGainToDb(gain);
  if (gain <= 0) return '-∞dB';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)}dB`;
}

export function videoTimelineGainDisplayLevel(gain: number) {
  const db = videoTimelineGainToDb(gain);
  if (db >= 0) {
    return 1 / 3 + (db / VIDEO_TIMELINE_MAX_GAIN_DB) * (2 / 3);
  }
  return (1 / 3) * (1 - db / VIDEO_TIMELINE_MIN_GAIN_DB);
}

export function videoTimelineTrackIsLocked(
  timeline: CanvasVideoTimeline,
  trackId: string,
) {
  return Boolean(timeline.tracks.find((track) => track.id === trackId)?.locked);
}

export function videoTimelineAudibleTrackIds(timeline: CanvasVideoTimeline) {
  const audioTracks = timeline.tracks.filter(
    (track) => track.type === 'video' || track.type === 'audio',
  );
  const hasSolo = audioTracks.some((track) => track.solo);
  return new Set(
    audioTracks
      .filter((track) => !track.muted && (!hasSolo || track.solo))
      .map((track) => track.id),
  );
}

export function updateVideoTimelineTrack(
  timeline: CanvasVideoTimeline,
  trackId: string,
  patch: Partial<
    Pick<
      CanvasVideoTimelineTrack,
      'hidden' | 'locked' | 'muted' | 'solo' | 'name'
    >
  >,
) {
  return normalizeVideoTimeline({
    ...timeline,
    tracks: timeline.tracks.map((track) =>
      track.id === trackId
        ? {
            ...track,
            ...patch,
            name:
              typeof patch.name === 'string' && patch.name.trim()
                ? patch.name.trim()
                : track.name,
          }
        : track,
    ),
  });
}

function normalizedTransition(
  value: unknown,
): CanvasVideoTimelineTransitionType {
  return value === 'fade' ||
    value === 'crossfade' ||
    value === 'dissolve' ||
    value === 'wipeleft' ||
    value === 'wiperight' ||
    value === 'slideleft' ||
    value === 'slideright' ||
    value === 'circlecrop' ||
    value === 'custom'
    ? value
    : 'none';
}

export function normalizeVideoTimelineSubtitleStyle(
  style?: Partial<CanvasVideoTimelineSubtitleStyle> | null,
): CanvasVideoTimelineSubtitleStyle {
  return {
    ...DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
    ...style,
    fontFamily:
      style?.fontFamily === 'serif' || style?.fontFamily === 'mono'
        ? style.fontFamily
        : 'sans',
    fontSizeScale: clamp(finite(style?.fontSizeScale, 1), 0.6, 2),
    color: /^#[0-9a-f]{6}$/i.test(style?.color ?? '')
      ? style!.color!
      : '#ffffff',
    backgroundOpacity: clamp(
      finite(style?.backgroundOpacity, 0.62),
      0,
      0.95,
    ),
    position:
      style?.position === 'top' || style?.position === 'middle'
        ? style.position
        : 'bottom',
    alignment:
      style?.alignment === 'left' || style?.alignment === 'right'
        ? style.alignment
        : 'center',
    outline: style?.outline !== false,
  };
}

function normalizeVideoTimelineSubtitlePresets(
  presets?: CanvasVideoTimelineSubtitlePreset[] | null,
) {
  const builtInIds = new Set(
    BUILT_IN_VIDEO_TIMELINE_SUBTITLE_PRESETS.map((preset) => preset.id),
  );
  const seen = new Set<string>();
  return (presets ?? [])
    .filter(
      (preset) =>
        preset &&
        typeof preset.id === 'string' &&
        typeof preset.name === 'string' &&
        !preset.builtIn &&
        !builtInIds.has(preset.id) &&
        !seen.has(preset.id) &&
        Boolean(seen.add(preset.id)),
    )
    .map((preset, index) => ({
      id: preset.id,
      name: preset.name.trim().slice(0, 60) || `字幕预设 ${index + 1}`,
      builtIn: false,
      style: normalizeVideoTimelineSubtitleStyle(preset.style),
      createdAt: finite(preset.createdAt, Date.now()),
    }))
    .slice(-50);
}

export function videoTimelineSubtitlePresets(
  timeline: CanvasVideoTimeline,
) {
  return [
    ...BUILT_IN_VIDEO_TIMELINE_SUBTITLE_PRESETS.map((preset) => ({
      ...preset,
      style: normalizeVideoTimelineSubtitleStyle(preset.style),
    })),
    ...normalizeVideoTimelineSubtitlePresets(timeline.subtitlePresets),
  ];
}

export function videoTimelineSubtitleStyleMatchesPreset(
  style: CanvasVideoTimelineSubtitleStyle,
  preset: CanvasVideoTimelineSubtitlePreset,
) {
  const left = normalizeVideoTimelineSubtitleStyle(style);
  const right = normalizeVideoTimelineSubtitleStyle(preset.style);
  return (
    left.fontFamily === right.fontFamily &&
    Math.abs(left.fontSizeScale - right.fontSizeScale) < 0.001 &&
    left.color.toLowerCase() === right.color.toLowerCase() &&
    Math.abs(left.backgroundOpacity - right.backgroundOpacity) < 0.001 &&
    left.position === right.position &&
    left.alignment === right.alignment &&
    left.outline === right.outline
  );
}

export function addVideoTimelineSubtitlePreset(
  timeline: CanvasVideoTimeline,
  name: string,
  style: CanvasVideoTimelineSubtitleStyle,
) {
  const normalizedName = name.trim().slice(0, 60);
  if (!normalizedName) throw new Error('字幕预设名称不能为空');
  const existing = timeline.subtitlePresets.find(
    (preset) =>
      preset.name.trim().toLocaleLowerCase() ===
      normalizedName.toLocaleLowerCase(),
  );
  const preset: CanvasVideoTimelineSubtitlePreset = {
    id: existing?.id ?? createId('subtitle-preset'),
    name: normalizedName,
    style: normalizeVideoTimelineSubtitleStyle(style),
    builtIn: false,
    createdAt: existing?.createdAt ?? Date.now(),
  };
  return normalizeVideoTimeline({
    ...timeline,
    subtitlePresets: [
      ...timeline.subtitlePresets.filter(
        (candidate) => candidate.id !== preset.id,
      ),
      preset,
    ],
  });
}

export function removeVideoTimelineSubtitlePreset(
  timeline: CanvasVideoTimeline,
  presetId: string,
) {
  if (
    BUILT_IN_VIDEO_TIMELINE_SUBTITLE_PRESETS.some(
      (preset) => preset.id === presetId,
    )
  ) {
    return timeline;
  }
  return normalizeVideoTimeline({
    ...timeline,
    subtitlePresets: timeline.subtitlePresets.filter(
      (preset) => preset.id !== presetId,
    ),
  });
}

export function videoTimelineTransitionType(
  previous: CanvasVideoTimelineClip,
  current: CanvasVideoTimelineClip,
): CanvasVideoTimelineTransitionType {
  if (previous.transitionOut !== 'none') return previous.transitionOut;
  if (current.transitionIn !== 'none') return current.transitionIn;
  return 'none';
}

export function videoTimelineTransitionDuration(
  previous: CanvasVideoTimelineClip,
  current: CanvasVideoTimelineClip,
) {
  const type = videoTimelineTransitionType(previous, current);
  if (type === 'none' || type === 'fade') return 0;
  const duration =
    previous.transitionOut !== 'none'
      ? previous.transitionOutDuration
      : current.transitionInDuration;
  return clamp(
    duration,
    0,
    Math.min(previous.duration, current.duration) / 2,
  );
}

function normalizeClipKind(
  clip: CanvasVideoTimelineClip,
  tracks: CanvasVideoTimelineTrack[],
) {
  if (
    clip.kind === 'video' ||
    clip.kind === 'image' ||
    clip.kind === 'audio'
  ) {
    return clip.kind;
  }
  const track = tracks.find((item) => item.id === clip.trackId);
  if (track?.type === 'audio') return 'audio';
  if (track?.type === 'overlay') return 'image';
  return 'video';
}

function requiredTimelineTracks(
  tracks: CanvasVideoTimelineTrack[],
): CanvasVideoTimelineTrack[] {
  const existingVideo =
    tracks.find((track) => track.type === 'video') ??
    {
      id: VIDEO_TIMELINE_TRACK_ID,
      type: 'video' as const,
      name: '视频',
      hidden: false,
      locked: false,
      muted: false,
      solo: false,
    };
  const existingOverlay =
    tracks.find((track) => track.type === 'overlay') ??
    {
      id: VIDEO_TIMELINE_OVERLAY_TRACK_ID,
      type: 'overlay' as const,
      name: '图片叠加',
      hidden: false,
      locked: false,
      muted: false,
      solo: false,
    };
  const existingAudio =
    tracks.find((track) => track.type === 'audio') ??
    {
      id: VIDEO_TIMELINE_AUDIO_TRACK_ID,
      type: 'audio' as const,
      name: '音频',
      hidden: false,
      locked: false,
      muted: false,
      solo: false,
    };
  const extraTracks = tracks.filter(
    (track) =>
      track.id !== existingVideo.id &&
      track.id !== existingOverlay.id &&
      track.id !== existingAudio.id,
  );
  return [existingVideo, existingOverlay, existingAudio, ...extraTracks].map(
    (track) => ({
      ...track,
      hidden: Boolean(track.hidden),
      locked: Boolean(track.locked),
      muted: Boolean(track.muted),
      solo: Boolean(track.solo),
    }),
  );
}

export function normalizeVideoTimelineSource(source: CanvasVideoTimelineSource) {
  const sourceDuration = Math.max(
    MIN_VIDEO_TIMELINE_CLIP_DURATION,
    finite(source.durationSec),
  );
  const sourceIn = clamp(
    finite(source.sourceIn),
    0,
    Math.max(0, sourceDuration - MIN_VIDEO_TIMELINE_CLIP_DURATION),
  );
  const sourceOut = clamp(
    finite(source.sourceOut, sourceDuration),
    sourceIn + MIN_VIDEO_TIMELINE_CLIP_DURATION,
    sourceDuration,
  );
  return {
    ...source,
    sourceDuration,
    sourceIn,
    sourceOut,
  };
}

export function normalizeVideoTimeline(
  timeline: CanvasVideoTimeline,
): CanvasVideoTimeline {
  const tracks = requiredTimelineTracks(timeline.tracks ?? []);
  const videoTrack = tracks.find((track) => track.type === 'video')!;
  const overlayTrack = tracks.find((track) => track.type === 'overlay')!;
  const audioTrack = tracks.find((track) => track.type === 'audio')!;
  let videoCursor = 0;
  const clips: CanvasVideoTimelineClip[] = [];
  let previousVideoClip: CanvasVideoTimelineClip | undefined;
  for (const clip of timeline.clips) {
    const kind = normalizeClipKind(clip, tracks);
    const sourceDuration = Math.max(
      MIN_VIDEO_TIMELINE_CLIP_DURATION,
      finite(clip.sourceDuration, clip.sourceOut - clip.sourceIn),
    );
    const sourceIn = clamp(
      finite(clip.sourceIn),
      0,
      Math.max(0, sourceDuration - MIN_VIDEO_TIMELINE_CLIP_DURATION),
    );
    const sourceOut = clamp(
      finite(clip.sourceOut, sourceDuration),
      sourceIn + MIN_VIDEO_TIMELINE_CLIP_DURATION,
      sourceDuration,
    );
    const duration = Math.max(
      MIN_VIDEO_TIMELINE_CLIP_DURATION,
      sourceOut - sourceIn,
    );
    const trackId =
      kind === 'video'
        ? videoTrack.id
        : kind === 'image'
          ? overlayTrack.id
          : audioTrack.id;
    const legacyVideoTransform =
      kind === 'video' &&
      Math.abs(finite(clip.transform?.x, 0) - 0.08) < 0.0001 &&
      Math.abs(finite(clip.transform?.y, 0) - 0.08) < 0.0001 &&
      Math.abs(finite(clip.transform?.width, 0) - 0.84) < 0.0001 &&
      Math.abs(finite(clip.transform?.height, 0) - 0.84) < 0.0001;
    const transformDefaults = {
      x: kind === 'video' ? 0 : 0.08,
      y: kind === 'video' ? 0 : 0.08,
      width: kind === 'video' ? 1 : 0.84,
      height: kind === 'video' ? 1 : 0.84,
    };
    const next: CanvasVideoTimelineClip = {
      ...clip,
      kind,
      trackId,
      sourceDuration,
      sourceIn,
      sourceOut,
      duration,
      start: 0,
      gain: clamp(finite(clip.gain, 1), 0, VIDEO_TIMELINE_MAX_GAIN),
      opacity: clamp(finite(clip.opacity, 1), 0, 1),
      mirror: Boolean(clip.mirror),
      mirrorVertical: Boolean(clip.mirrorVertical),
      rotation:
        clip.rotation === 90 ||
        clip.rotation === 180 ||
        clip.rotation === 270
          ? clip.rotation
          : 0,
      reverse: Boolean(clip.reverse),
      audioDetached: Boolean(clip.audioDetached),
      freezeAt:
        kind === 'video' && Number.isFinite(clip.freezeAt)
          ? clamp(clip.freezeAt as number, sourceIn, sourceOut)
          : null,
      fit: clip.fit === 'cover' ? 'cover' : 'contain',
      transform: {
        x: clamp(
          legacyVideoTransform
            ? transformDefaults.x
            : finite(clip.transform?.x, transformDefaults.x),
          0,
          1,
        ),
        y: clamp(
          legacyVideoTransform
            ? transformDefaults.y
            : finite(clip.transform?.y, transformDefaults.y),
          0,
          1,
        ),
        width: clamp(
          legacyVideoTransform
            ? transformDefaults.width
            : finite(clip.transform?.width, transformDefaults.width),
          0.05,
          1,
        ),
        height: clamp(
          legacyVideoTransform
            ? transformDefaults.height
            : finite(clip.transform?.height, transformDefaults.height),
          0.05,
          1,
        ),
      },
      transitionIn: normalizedTransition(clip.transitionIn),
      transitionInDuration: clamp(
        finite(clip.transitionInDuration, 0.35),
        0,
        duration / 2,
      ),
      transitionOut: normalizedTransition(clip.transitionOut),
      transitionOutDuration: clamp(
        finite(clip.transitionOutDuration, 0.35),
        0,
        duration / 2,
      ),
      transitionInCurve: normalizeVideoTimelineTransitionCurve(
        clip.transitionInCurve,
      ),
      transitionOutCurve: normalizeVideoTimelineTransitionCurve(
        clip.transitionOutCurve,
      ),
      transitionInDirection: normalizeVideoTimelineTransitionDirection(
        clip.transitionInDirection,
      ),
      transitionOutDirection: normalizeVideoTimelineTransitionDirection(
        clip.transitionOutDirection,
      ),
      audioProcessing: normalizeVideoTimelineAudioProcessing(
        clip.audioProcessing,
      ),
    };
    if (kind === 'video') {
      const overlap = previousVideoClip
        ? videoTimelineTransitionDuration(previousVideoClip, next)
        : 0;
      next.start = Math.max(0, videoCursor - overlap);
      videoCursor = next.start + next.duration;
      previousVideoClip = next;
    } else {
      next.start = Math.max(0, finite(clip.start));
    }
    clips.push(next);
  }
  const durationSec = Number(
    Math.max(
      0,
      ...clips.map((clip) => clip.start + clip.duration),
      ...timeline.subtitles.map((subtitle) => finite(subtitle.end)),
    ).toFixed(3),
  );
  return {
    ...timeline,
    version: 'uw-video-timeline-v1',
    tracks,
    clips,
    subtitles: timeline.subtitles
      .map((subtitle) => ({
        ...subtitle,
        style: normalizeVideoTimelineSubtitleStyle(subtitle.style),
        start: clamp(
          finite(subtitle.start),
          0,
          Math.max(0, durationSec - MIN_VIDEO_TIMELINE_CLIP_DURATION),
        ),
        end: clamp(
          finite(subtitle.end),
          0,
          durationSec,
        ),
      }))
      .filter(
        (subtitle) =>
          subtitle.end - subtitle.start >= MIN_VIDEO_TIMELINE_CLIP_DURATION,
      )
      .sort((left, right) => left.start - right.start),
    subtitlePresets: normalizeVideoTimelineSubtitlePresets(
      timeline.subtitlePresets,
    ),
    durationSec,
    playhead: clamp(finite(timeline.playhead), 0, durationSec),
    selectedClipId: clips.some(
      (clip) => clip.id === timeline.selectedClipId,
    )
      ? timeline.selectedClipId
      : (clips[0]?.id ?? null),
    exportSettings: {
      ...DEFAULT_VIDEO_TIMELINE_EXPORT_SETTINGS,
      ...timeline.exportSettings,
      frameInterpolation: Boolean(timeline.exportSettings?.frameInterpolation),
      crf: clamp(
        Math.round(finite(timeline.exportSettings?.crf, 15)),
        0,
        51,
      ),
      bitrateKbps: clamp(
        finite(timeline.exportSettings?.bitrateKbps, 8_000),
        512,
        100_000,
      ),
    },
  };
}

export function createVideoTimelineClip(
  source: CanvasVideoTimelineSource,
): CanvasVideoTimelineClip {
  const normalized = normalizeVideoTimelineSource(source);
  const duration = normalized.sourceOut - normalized.sourceIn;
  return {
    id: createId('timeline-clip'),
    kind: 'video',
    sourceNodeId: normalized.sourceNodeId,
    assetId: normalized.assetId,
    name: normalized.name,
    trackId: VIDEO_TIMELINE_TRACK_ID,
    start: 0,
    duration,
    sourceIn: normalized.sourceIn,
    sourceOut: normalized.sourceOut,
    sourceDuration: normalized.sourceDuration,
    gain: 1,
    opacity: 1,
    mirror: false,
    mirrorVertical: false,
    rotation: 0,
    reverse: false,
    audioDetached: false,
    freezeAt: null,
    fit: 'contain',
    transform: {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    },
    transitionIn: 'none',
    transitionInDuration: 0.35,
    transitionOut: 'none',
    transitionOutDuration: 0.35,
    transitionInCurve: 'linear',
    transitionOutCurve: 'linear',
    transitionInDirection: 'left',
    transitionOutDirection: 'left',
    audioProcessing: normalizeVideoTimelineAudioProcessing(),
  };
}

export function createVideoTimelineSupplementalClip(
  source: CanvasVideoTimelineSource,
  kind: 'image' | 'audio',
  start = 0,
): CanvasVideoTimelineClip {
  const clip = createVideoTimelineClip(source);
  return {
    ...clip,
    id: createId(`timeline-${kind}-clip`),
    kind,
    trackId:
      kind === 'image'
        ? VIDEO_TIMELINE_OVERLAY_TRACK_ID
        : VIDEO_TIMELINE_AUDIO_TRACK_ID,
    start: Math.max(0, finite(start)),
    fit: kind === 'image' ? 'contain' : 'contain',
    transform:
      kind === 'image'
        ? {
            x: 0.08,
            y: 0.08,
            width: 0.84,
            height: 0.84,
          }
        : clip.transform,
  };
}

export function createVideoTimeline(
  sources: CanvasVideoTimelineSource[],
  exportSettings: Partial<CanvasVideoTimelineExportSettings> = {},
): CanvasVideoTimeline {
  const clips = sources.map(createVideoTimelineClip);
  return normalizeVideoTimeline({
    version: 'uw-video-timeline-v1',
    tracks: [
      {
        id: VIDEO_TIMELINE_TRACK_ID,
        type: 'video',
        name: '视频',
        hidden: false,
        locked: false,
        muted: false,
        solo: false,
      },
    ],
    clips,
    subtitles: [],
    subtitlePresets: [],
    durationSec: 0,
    playhead: 0,
    selectedClipId: clips[0]?.id ?? null,
    exportSettings: {
      ...DEFAULT_VIDEO_TIMELINE_EXPORT_SETTINGS,
      ...exportSettings,
    },
  });
}

export function createVideoTimelineWorkspace(
  timeline: CanvasVideoTimeline,
  name = '时间线01',
): CanvasVideoTimelineWorkspace {
  const entry: CanvasVideoTimelineEntry = {
    id: createId('video-timeline'),
    name,
    timeline: normalizeVideoTimeline(timeline),
  };
  return {
    version: 'uw-video-timeline-workspace-v1',
    timelines: [entry],
    activeId: entry.id,
  };
}

export function normalizeVideoTimelineWorkspace(
  workspace: CanvasVideoTimelineWorkspace | undefined,
  legacyTimeline?: CanvasVideoTimeline,
): CanvasVideoTimelineWorkspace {
  const timelines =
    workspace?.timelines
      ?.filter(
        (entry) =>
          entry &&
          typeof entry.id === 'string' &&
          typeof entry.name === 'string' &&
          entry.timeline,
      )
      .map((entry) => ({
        ...entry,
        name: entry.name.trim() || '时间线',
        timeline: normalizeVideoTimeline(entry.timeline),
      })) ?? [];
  if (timelines.length === 0) {
    return createVideoTimelineWorkspace(
      legacyTimeline ?? createVideoTimeline([]),
    );
  }
  const activeId = timelines.some(
    (entry) => entry.id === workspace?.activeId,
  )
    ? workspace!.activeId
    : timelines[0].id;
  return {
    version: 'uw-video-timeline-workspace-v1',
    timelines,
    activeId,
  };
}

export function appendVideoTimelineSource(
  timeline: CanvasVideoTimeline,
  source: CanvasVideoTimelineSource,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    clips: [...timeline.clips, createVideoTimelineClip(source)],
    selectedClipId: null,
  });
}

export function addVideoTimelineSupplementalClip(
  timeline: CanvasVideoTimeline,
  source: CanvasVideoTimelineSource,
  kind: 'image' | 'audio',
  start: number,
) {
  return normalizeVideoTimeline({
    ...timeline,
    clips: [
      ...timeline.clips,
      createVideoTimelineSupplementalClip(source, kind, start),
    ],
    selectedClipId: null,
  });
}

export function hydrateVideoTimelineDurations(
  timeline: CanvasVideoTimeline,
  durationByClipId: Record<string, number>,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) => {
      const duration = durationByClipId[clip.id];
      if (!Number.isFinite(duration) || duration <= 0) return clip;
      const ratio = clip.sourceDuration > 0 ? duration / clip.sourceDuration : 1;
      return {
        ...clip,
        sourceDuration: duration,
        sourceIn: clip.sourceIn * ratio,
        sourceOut: clip.sourceOut * ratio,
      };
    }),
  });
}

export function splitVideoTimelineClip(
  timeline: CanvasVideoTimeline,
  clipId: string,
  atTimelineTime: number,
): CanvasVideoTimeline {
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0) return timeline;
  const clip = timeline.clips[index];
  const sourceTime =
    clip.sourceIn + (atTimelineTime - clip.start);
  if (
    sourceTime <= clip.sourceIn + MIN_VIDEO_TIMELINE_CLIP_DURATION ||
    sourceTime >= clip.sourceOut - MIN_VIDEO_TIMELINE_CLIP_DURATION
  ) {
    return timeline;
  }
  const left = {
    ...clip,
    sourceOut: sourceTime,
    transitionOut: 'none' as const,
    transitionOutDuration: 0,
  };
  const right = {
    ...clip,
    id: createId('timeline-clip'),
    sourceIn: sourceTime,
    transitionIn: 'none' as const,
    transitionInDuration: 0,
  };
  return normalizeVideoTimeline({
    ...timeline,
    clips: [
      ...timeline.clips.slice(0, index),
      left,
      right,
      ...timeline.clips.slice(index + 1),
    ],
    selectedClipId: right.id,
  });
}

export function removeVideoTimelineClip(
  timeline: CanvasVideoTimeline,
  clipId: string,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.filter((clip) => clip.id !== clipId),
    selectedClipId: null,
  });
}

export function removeVideoTimelineClips(
  timeline: CanvasVideoTimeline,
  clipIds: string[],
) {
  const ids = new Set(clipIds);
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.filter((clip) => !ids.has(clip.id)),
    selectedClipId: null,
  });
}

export function moveVideoTimelineClip(
  timeline: CanvasVideoTimeline,
  clipId: string,
  targetIndex: number,
): CanvasVideoTimeline {
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0 || timeline.clips.length < 2) return timeline;
  const clips = [...timeline.clips];
  const [clip] = clips.splice(index, 1);
  const nextIndex = clamp(Math.round(targetIndex), 0, clips.length);
  clips.splice(nextIndex, 0, clip);
  return normalizeVideoTimeline({
    ...timeline,
    clips,
    selectedClipId: clipId,
  });
}

export function trimVideoTimelineClip(
  timeline: CanvasVideoTimeline,
  clipId: string,
  edge: 'left' | 'right',
  nextSourceTime: number,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) => {
      if (clip.id !== clipId) return clip;
      if (edge === 'left') {
        return {
          ...clip,
          sourceIn: clamp(
            nextSourceTime,
            0,
            clip.sourceOut - MIN_VIDEO_TIMELINE_CLIP_DURATION,
          ),
        };
      }
      return {
        ...clip,
        sourceOut: clamp(
          nextSourceTime,
          clip.sourceIn + MIN_VIDEO_TIMELINE_CLIP_DURATION,
          clip.sourceDuration,
        ),
      };
    }),
  });
}

export function moveVideoTimelineClipToTime(
  timeline: CanvasVideoTimeline,
  clipId: string,
  nextStart: number,
) {
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) =>
      clip.id === clipId && clip.kind !== 'video'
        ? {
            ...clip,
            start: Math.max(0, finite(nextStart)),
          }
        : clip,
    ),
  });
}

export function closeVideoTimelineGap(
  timeline: CanvasVideoTimeline,
  trackId: string,
  atTime: number,
) {
  const trackClips = timeline.clips
    .filter((clip) => clip.trackId === trackId)
    .sort((left, right) => left.start - right.start);
  if (trackClips.length === 0) return timeline;
  const next = trackClips.find((clip) => clip.start > atTime);
  if (!next) return timeline;
  const previousEnd = Math.max(
    0,
    ...trackClips
      .filter((clip) => clip.start + clip.duration <= atTime)
      .map((clip) => clip.start + clip.duration),
  );
  if (atTime < previousEnd) return timeline;
  const gap = next.start - previousEnd;
  if (gap <= 0.01) return timeline;
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) =>
      clip.trackId === trackId && clip.start >= next.start
        ? { ...clip, start: Math.max(0, clip.start - gap) }
        : clip,
    ),
  });
}

export function updateVideoTimelineTransition(
  timeline: CanvasVideoTimeline,
  clipId: string,
  edge: 'in' | 'out',
  type: CanvasVideoTimelineTransitionType,
  durationSec: number,
  custom?: {
    curve?: CanvasVideoTimelineClip['transitionInCurve'];
    direction?: CanvasVideoTimelineClip['transitionInDirection'];
  },
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) =>
      clip.id === clipId
        ? edge === 'in'
          ? {
              ...clip,
              transitionIn: normalizedTransition(type),
              transitionInDuration: durationSec,
              transitionInCurve: normalizeVideoTimelineTransitionCurve(
                custom?.curve,
              ),
              transitionInDirection:
                normalizeVideoTimelineTransitionDirection(
                  custom?.direction,
                ),
            }
          : {
              ...clip,
              transitionOut: normalizedTransition(type),
              transitionOutDuration: durationSec,
              transitionOutCurve: normalizeVideoTimelineTransitionCurve(
                custom?.curve,
              ),
              transitionOutDirection:
                normalizeVideoTimelineTransitionDirection(
                  custom?.direction,
                ),
            }
        : clip,
    ),
  });
}

export function addVideoTimelineSubtitle(
  timeline: CanvasVideoTimeline,
  start: number,
  durationSec = 2,
  text = '新字幕',
  style: CanvasVideoTimelineSubtitleStyle =
    DEFAULT_VIDEO_TIMELINE_SUBTITLE_STYLE,
): CanvasVideoTimeline {
  const startTime = clamp(
    start,
    0,
    Math.max(0, timeline.durationSec - MIN_VIDEO_TIMELINE_CLIP_DURATION),
  );
  const endTime = clamp(
    startTime + Math.max(MIN_VIDEO_TIMELINE_CLIP_DURATION, durationSec),
    startTime + MIN_VIDEO_TIMELINE_CLIP_DURATION,
    Math.max(startTime + MIN_VIDEO_TIMELINE_CLIP_DURATION, timeline.durationSec),
  );
  return normalizeVideoTimeline({
    ...timeline,
    subtitles: [
      ...timeline.subtitles,
      {
        id: createId('timeline-subtitle'),
        start: startTime,
        end: endTime,
        text,
        style: normalizeVideoTimelineSubtitleStyle(style),
      },
    ],
  });
}

export function updateVideoTimelineSubtitle(
  timeline: CanvasVideoTimeline,
  subtitleId: string,
  patch: Partial<{
    start: number;
    end: number;
    text: string;
  }>,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    subtitles: timeline.subtitles.map((subtitle) =>
      subtitle.id === subtitleId ? { ...subtitle, ...patch } : subtitle,
    ),
  });
}

export function removeVideoTimelineSubtitle(
  timeline: CanvasVideoTimeline,
  subtitleId: string,
): CanvasVideoTimeline {
  return normalizeVideoTimeline({
    ...timeline,
    subtitles: timeline.subtitles.filter(
      (subtitle) => subtitle.id !== subtitleId,
    ),
  });
}

export function videoTimelineClipAt(
  timeline: CanvasVideoTimeline,
  time: number,
) {
  const videoClips = timeline.clips.filter((clip) => clip.kind === 'video');
  return (
    videoClips.find(
      (clip) =>
        time >= clip.start &&
        time < clip.start + Math.max(MIN_VIDEO_TIMELINE_CLIP_DURATION, clip.duration),
    ) ?? videoClips.at(-1)
  );
}

export function videoTimelineSourceTime(
  clip: CanvasVideoTimelineClip,
  timelineTime: number,
) {
  return clamp(
    clip.sourceIn + (timelineTime - clip.start),
    clip.sourceIn,
    clip.sourceOut,
  );
}

export function videoTimelineClipOpacity(
  clip: CanvasVideoTimelineClip,
  timelineTime: number,
) {
  const local = clamp(timelineTime - clip.start, 0, clip.duration);
  const fadeIn =
    clip.transitionIn === 'fade' && clip.transitionInDuration > 0
      ? clamp(local / clip.transitionInDuration, 0, 1)
      : 1;
  const remaining = clip.duration - local;
  const fadeOut =
    clip.transitionOut === 'fade' && clip.transitionOutDuration > 0
      ? clamp(remaining / clip.transitionOutDuration, 0, 1)
      : 1;
  return Math.min(fadeIn, fadeOut);
}

export function formatVideoTimelineTime(seconds: number) {
  const safe = Math.max(0, finite(seconds));
  const minutes = Math.floor(safe / 60);
  const remainder = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${remainder
    .toFixed(1)
    .padStart(4, '0')}`;
}
