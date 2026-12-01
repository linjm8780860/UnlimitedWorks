import { expect, test } from '@playwright/test';
import {
  addVideoTimelineSubtitle,
  addVideoTimelineSubtitlePreset,
  addVideoTimelineSupplementalClip,
  closeVideoTimelineGap,
  createVideoTimeline,
  createVideoTimelineWorkspace,
  moveVideoTimelineClip,
  moveVideoTimelineClipToTime,
  normalizeVideoTimeline,
  normalizeVideoTimelineWorkspace,
  removeVideoTimelineClip,
  removeVideoTimelineClips,
  removeVideoTimelineSubtitlePreset,
  splitVideoTimelineClip,
  trimVideoTimelineClip,
  updateVideoTimelineTransition,
  updateVideoTimelineTrack,
  videoTimelineAudibleTrackIds,
  videoTimelineClipAt,
  videoTimelineClipOpacity,
  videoTimelineDbToGain,
  videoTimelineGainLabel,
  videoTimelineGainToDb,
  videoTimelineSourceTime,
  videoTimelineSubtitlePresets,
  videoTimelineTransitionDuration,
  videoTimelineTransitionType,
} from '../../src/features/canvas/canvas-video-timeline';
import {
  applyVideoTimelineShotCuts,
  calculateFrameHistogram,
  detectShotBoundaries,
} from '../../src/features/canvas/canvas-video-shot-detection';
import {
  normalizeVideoTimelineAudioProcessing,
  videoTimelineDuckThresholdLinear,
  videoTimelineEqualizerFilters,
} from '../../src/lib/video-timeline-audio';
import {
  customVideoTimelineTransitionExpression,
  normalizeVideoTimelineTransitionCurve,
  normalizeVideoTimelineTransitionDirection,
} from '../../src/lib/video-timeline-transition';

test('normalizes video timeline clips into an ordered, contiguous track', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 3,
    },
    {
      sourceNodeId: 'node-b',
      assetId: 'asset-b',
      name: 'B',
      durationSec: 4,
      sourceIn: 1,
      sourceOut: 3.5,
    },
  ]);

  expect(timeline.clips.map((clip) => clip.start)).toEqual([0, 3]);
  expect(timeline.clips.map((clip) => clip.duration)).toEqual([3, 2.5]);
  expect(timeline.durationSec).toBe(5.5);
  expect(videoTimelineSourceTime(timeline.clips[1], 4.25)).toBeCloseTo(2.25);
  expect(videoTimelineClipAt(timeline, 5.4)?.name).toBe('B');
});

test('splits, trims, reorders, and removes timeline clips', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 4,
    },
    {
      sourceNodeId: 'node-b',
      assetId: 'asset-b',
      name: 'B',
      durationSec: 2,
    },
  ]);
  const first = timeline.clips[0];
  const split = splitVideoTimelineClip(timeline, first.id, 1.5);
  expect(split.clips).toHaveLength(3);
  expect(split.clips[0].sourceOut).toBeCloseTo(1.5);
  expect(split.clips[1].sourceIn).toBeCloseTo(1.5);
  expect(split.durationSec).toBeCloseTo(6);

  const trimmed = trimVideoTimelineClip(
    split,
    split.clips[1].id,
    'right',
    3,
  );
  expect(trimmed.clips[1].duration).toBeCloseTo(1.5);
  expect(trimmed.durationSec).toBeCloseTo(5);

  const moved = moveVideoTimelineClip(
    trimmed,
    trimmed.clips[2].id,
    0,
  );
  expect(moved.clips.map((clip) => clip.name)).toEqual(['B', 'A', 'A']);
  expect(moved.clips.map((clip) => clip.start)).toEqual([0, 2, 3.5]);

  const removed = removeVideoTimelineClip(moved, moved.clips[1].id);
  expect(removed.clips.map((clip) => clip.name)).toEqual(['B', 'A']);
  expect(removed.durationSec).toBeCloseTo(3.5);
  const bulkRemoved = removeVideoTimelineClips(removed, [
    removed.clips[0].id,
  ]);
  expect(bulkRemoved.clips.map((clip) => clip.name)).toEqual(['A']);
});

test('persists transitions, subtitle timing, and fade opacity deterministically', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 5,
    },
  ]);
  const withTransition = updateVideoTimelineTransition(
    timeline,
    timeline.clips[0].id,
    'in',
    'fade',
    1,
  );
  expect(videoTimelineClipOpacity(withTransition.clips[0], 0.25)).toBeCloseTo(
    0.25,
  );
  expect(videoTimelineClipOpacity(withTransition.clips[0], 1)).toBe(1);

  const withSubtitle = addVideoTimelineSubtitle(
    withTransition,
    1.5,
    2.5,
    '研究字幕',
  );
  expect(withSubtitle.subtitles[0]).toMatchObject({
    start: 1.5,
    end: 4,
    text: '研究字幕',
    style: {
      fontFamily: 'sans',
      fontSizeScale: 1,
      color: '#ffffff',
      backgroundOpacity: 0.62,
      position: 'bottom',
      alignment: 'center',
      outline: true,
    },
  });
  const normalized = normalizeVideoTimeline({
    ...withSubtitle,
    playhead: 99,
    exportSettings: {
      ...withSubtitle.exportSettings,
      frameInterpolation: true,
      crf: -5,
    },
  });
  expect(normalized.playhead).toBe(5);
  expect(normalized.exportSettings.frameInterpolation).toBe(true);
  expect(normalized.exportSettings.crf).toBe(0);
});

test('detects a hard shot boundary from frame histograms', () => {
  const solidColorHistogram = (
    redBin: number,
    greenBin: number,
    blueBin: number,
  ) =>
    Array.from({ length: 48 }, (_, index) =>
      index === redBin || index === 16 + greenBin || index === 32 + blueBin
        ? 1
        : 0,
    );
  const red = solidColorHistogram(15, 1, 1);
  const blue = solidColorHistogram(1, 1, 15);
  const cuts = detectShotBoundaries(
    [
      { time: 0, histogram: red },
      { time: 0.35, histogram: red },
      { time: 0.7, histogram: red },
      { time: 1.05, histogram: blue },
      { time: 1.4, histogram: blue },
      { time: 1.75, histogram: blue },
    ],
    {
      sensitivity: 0.7,
      minShotDurationSec: 0.5,
    },
  );
  expect(cuts).toEqual([0.875]);

  const pixels = new Uint8ClampedArray([
    255, 0, 0, 255,
    128, 32, 16, 255,
  ]);
  const histogram = calculateFrameHistogram(pixels);
  expect(histogram).toHaveLength(48);
  expect(histogram[15]).toBeCloseTo(0.5);
  expect(histogram[16]).toBeCloseTo(0.5);
});

test('applies detected source cuts without changing existing clip ranges', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 5,
    },
    {
      sourceNodeId: 'node-b',
      assetId: 'asset-b',
      name: 'B',
      durationSec: 4,
      sourceIn: 1,
      sourceOut: 3,
    },
  ]);
  const detected = applyVideoTimelineShotCuts(timeline, {
    'node-a:asset-a': [1, 3],
    'node-b:asset-b': [0.5, 2],
  });
  expect(detected.clips.map((clip) => clip.name)).toEqual([
    'A · 镜头 1',
    'A · 镜头 2',
    'A · 镜头 3',
    'B · 镜头 1',
    'B · 镜头 2',
  ]);
  expect(detected.clips.map((clip) => clip.sourceIn)).toEqual([
    0,
    1,
    3,
    1,
    2,
  ]);
  expect(detected.clips.map((clip) => clip.sourceOut)).toEqual([
    1,
    3,
    5,
    2,
    3,
  ]);
  expect(detected.durationSec).toBeCloseTo(7);
});

test('normalizes image overlays and audio clips on independent tracks', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-video',
      assetId: 'asset-video',
      name: 'Main',
      durationSec: 2,
    },
  ]);
  const withOverlay = addVideoTimelineSupplementalClip(
    timeline,
    {
      sourceNodeId: 'node-image',
      assetId: 'asset-image',
      name: 'Logo',
      durationSec: 3,
    },
    'image',
    1,
  );
  const withAudio = addVideoTimelineSupplementalClip(
    withOverlay,
    {
      sourceNodeId: 'node-audio',
      assetId: 'asset-audio',
      name: 'Music',
      durationSec: 1.5,
    },
    'audio',
    0.5,
  );
  expect(withAudio.tracks.map((track) => track.type)).toEqual([
    'video',
    'overlay',
    'audio',
  ]);
  expect(withAudio.clips.map((clip) => clip.kind)).toEqual([
    'video',
    'image',
    'audio',
  ]);
  expect(withAudio.clips.map((clip) => clip.start)).toEqual([0, 1, 0.5]);
  expect(withAudio.durationSec).toBeCloseTo(4);
  expect(videoTimelineClipAt(withAudio, 3.5)?.name).toBe('Main');

  const audioClip = withAudio.clips.find((clip) => clip.kind === 'audio')!;
  const moved = moveVideoTimelineClipToTime(withAudio, audioClip.id, 2.5);
  expect(moved.clips.find((clip) => clip.id === audioClip.id)?.start).toBe(2.5);
  expect(moved.durationSec).toBeCloseTo(4);
});

test('maps timeline gain to reference dB levels and resolves track audio state', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-video',
      assetId: 'asset-video',
      name: 'Main',
      durationSec: 2,
    },
  ]);
  expect(videoTimelineGainToDb(1)).toBeCloseTo(0);
  expect(videoTimelineDbToGain(0)).toBeCloseTo(1);
  expect(videoTimelineDbToGain(-60)).toBe(0);
  expect(videoTimelineGainLabel(1)).toBe('0.0dB');
  expect(videoTimelineGainLabel(0)).toBe('-∞dB');

  const videoTrack = timeline.tracks.find((track) => track.type === 'video')!;
  const audioTrack = timeline.tracks.find((track) => track.type === 'audio')!;
  expect(videoTimelineAudibleTrackIds(timeline)).toEqual(
    new Set([videoTrack.id, audioTrack.id]),
  );
  const soloAudio = updateVideoTimelineTrack(timeline, audioTrack.id, {
    solo: true,
  });
  expect(videoTimelineAudibleTrackIds(soloAudio)).toEqual(
    new Set([audioTrack.id]),
  );
  const mutedAudio = updateVideoTimelineTrack(soloAudio, audioTrack.id, {
    muted: true,
  });
  expect(videoTimelineAudibleTrackIds(mutedAudio).size).toBe(0);
});

test('normalizes EQ and ducking and builds executable audio filters', () => {
  const processing = normalizeVideoTimelineAudioProcessing({
    eq: {
      lowGainDb: 3.5,
      midGainDb: -2,
      highGainDb: 99,
    },
    ducking: {
      enabled: true,
      thresholdDb: -24,
      ratio: 8,
      attackMs: 40,
      releaseMs: 300,
    },
  });
  expect(processing).toMatchObject({
    eq: {
      lowGainDb: 3.5,
      midGainDb: -2,
      highGainDb: 20,
    },
    ducking: {
      enabled: true,
      thresholdDb: -24,
      ratio: 8,
      attackMs: 40,
      releaseMs: 300,
    },
  });
  expect(videoTimelineEqualizerFilters(processing)).toEqual([
    'equalizer=f=120:t=q:w=0.7:g=3.50',
    'equalizer=f=1000:t=q:w=0.7:g=-2.00',
    'equalizer=f=8000:t=q:w=0.7:g=20.00',
  ]);
  expect(videoTimelineDuckThresholdLinear(-24)).toBeCloseTo(0.063096, 5);

  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-audio',
      assetId: 'asset-audio',
      name: 'Voice',
      durationSec: 2,
    },
  ]);
  const persisted = normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) => ({
      ...clip,
      audioProcessing: processing,
    })),
  });
  expect(persisted.clips[0].audioProcessing).toEqual(processing);
});

test('persists reusable subtitle style presets without mutating text timing', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-video',
      assetId: 'asset-video',
      name: 'Main',
      durationSec: 4,
    },
  ]);
  expect(videoTimelineSubtitlePresets(timeline).map((preset) => preset.name))
    .toEqual(
      expect.arrayContaining([
        '标准字幕',
        '加粗描边',
        '极简留白',
        '杂志左对齐',
        '顶部标题',
      ]),
    );
  const style = {
    fontFamily: 'serif' as const,
    fontSizeScale: 1.25,
    color: '#ffd166',
    backgroundOpacity: 0.3,
    position: 'top' as const,
    alignment: 'left' as const,
    outline: false,
  };
  const saved = addVideoTimelineSubtitlePreset(
    timeline,
    '  Editorial Gold  ',
    style,
  );
  expect(saved.subtitlePresets).toHaveLength(1);
  expect(saved.subtitlePresets[0]).toMatchObject({
    name: 'Editorial Gold',
    style,
    builtIn: false,
  });
  const updated = addVideoTimelineSubtitlePreset(
    saved,
    'editorial gold',
    { ...style, color: '#ffffff' },
  );
  expect(updated.subtitlePresets).toHaveLength(1);
  expect(updated.subtitlePresets[0].id).toBe(saved.subtitlePresets[0].id);
  expect(updated.subtitlePresets[0].style.color).toBe('#ffffff');

  const withSubtitle = addVideoTimelineSubtitle(
    updated,
    0.5,
    1.5,
    'Preset text',
    style,
  );
  expect(withSubtitle.subtitles[0]).toMatchObject({
    start: 0.5,
    text: 'Preset text',
    style,
  });
  expect(
    removeVideoTimelineSubtitlePreset(
      withSubtitle,
      'subtitle-preset-standard',
    ).subtitlePresets,
  ).toHaveLength(1);
  expect(
    removeVideoTimelineSubtitlePreset(
      withSubtitle,
      withSubtitle.subtitlePresets[0].id,
    ).subtitlePresets,
  ).toHaveLength(0);
});

test('overlaps adjacent video clips for executable xfade transitions', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 2,
    },
    {
      sourceNodeId: 'node-b',
      assetId: 'asset-b',
      name: 'B',
      durationSec: 2,
    },
  ]);
  const first = timeline.clips[0];
  const outgoing = updateVideoTimelineTransition(
    timeline,
    first.id,
    'out',
    'crossfade',
    0.5,
  );
  expect(
    videoTimelineTransitionType(outgoing.clips[0], outgoing.clips[1]),
  ).toBe('crossfade');
  expect(
    videoTimelineTransitionDuration(outgoing.clips[0], outgoing.clips[1]),
  ).toBeCloseTo(0.5);
  expect(outgoing.clips.map((clip) => clip.start)).toEqual([0, 1.5]);
  expect(outgoing.durationSec).toBeCloseTo(3.5);
});

test('persists custom Bezier transition direction and curve', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 2,
    },
    {
      sourceNodeId: 'node-b',
      assetId: 'asset-b',
      name: 'B',
      durationSec: 2,
    },
  ]);
  const first = timeline.clips[0];
  const custom = updateVideoTimelineTransition(
    timeline,
    first.id,
    'out',
    'custom',
    0.6,
    {
      curve: 'ease-in-out',
      direction: 'up',
    },
  );
  expect(custom.clips[0]).toMatchObject({
    transitionOut: 'custom',
    transitionOutDuration: 0.6,
    transitionOutCurve: 'ease-in-out',
    transitionOutDirection: 'up',
  });
  expect(custom.clips.map((clip) => clip.start)).toEqual([0, 1.4]);
  expect(videoTimelineTransitionType(custom.clips[0], custom.clips[1])).toBe(
    'custom',
  );
  expect(
    customVideoTimelineTransitionExpression('up', 'ease-in-out'),
  ).toBe('if(lt(Y,H*(3*P*P-2*P*P*P)),B,A)');
  expect(normalizeVideoTimelineTransitionCurve('unknown')).toBe('linear');
  expect(normalizeVideoTimelineTransitionDirection('unknown')).toBe('left');
});

test('persists professional video clip transform and audio flags', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 2,
    },
  ]);
  const flagged = normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) => ({
      ...clip,
      mirror: true,
      mirrorVertical: true,
      rotation: 90 as const,
      reverse: true,
      audioDetached: true,
      freezeAt: 0.75,
      transform: {
        x: 0.2,
        y: 0.15,
        width: 0.6,
        height: 0.7,
      },
    })),
  });
  expect(flagged.clips[0]).toMatchObject({
    mirror: true,
    mirrorVertical: true,
    rotation: 90,
    reverse: true,
    audioDetached: true,
    freezeAt: 0.75,
    transform: {
      x: 0.2,
      y: 0.15,
      width: 0.6,
      height: 0.7,
    },
  });
  const migrated = normalizeVideoTimeline({
    ...timeline,
    clips: timeline.clips.map((clip) => ({
      ...clip,
      transform: {
        x: 0.08,
        y: 0.08,
        width: 0.84,
        height: 0.84,
      },
    })),
  });
  expect(migrated.clips[0].transform).toEqual({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  });
});

test('closes the next gap on an independent overlay or audio track', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-video',
      assetId: 'asset-video',
      name: 'Main',
      durationSec: 6,
    },
  ]);
  const first = addVideoTimelineSupplementalClip(
    timeline,
    {
      sourceNodeId: 'audio-a',
      assetId: 'asset-audio-a',
      name: 'A',
      durationSec: 1,
    },
    'audio',
    1,
  );
  const second = addVideoTimelineSupplementalClip(
    first,
    {
      sourceNodeId: 'audio-b',
      assetId: 'asset-audio-b',
      name: 'B',
      durationSec: 1,
    },
    'audio',
    4,
  );
  const audioTrack = second.tracks.find((track) => track.type === 'audio')!;
  const closed = closeVideoTimelineGap(second, audioTrack.id, 2);
  const audioClips = closed.clips
    .filter((clip) => clip.kind === 'audio')
    .sort((left, right) => left.start - right.start);
  expect(audioClips.map((clip) => clip.start)).toEqual([1, 2]);
});

test('migrates a legacy single timeline into a persistent workspace', () => {
  const timeline = createVideoTimeline([
    {
      sourceNodeId: 'node-a',
      assetId: 'asset-a',
      name: 'A',
      durationSec: 2,
    },
  ]);
  const workspace = createVideoTimelineWorkspace(timeline, '主时间线');
  expect(workspace.timelines).toHaveLength(1);
  expect(workspace.timelines[0].name).toBe('主时间线');
  expect(workspace.activeId).toBe(workspace.timelines[0].id);
  const migrated = normalizeVideoTimelineWorkspace(undefined, timeline);
  expect(migrated.timelines[0].timeline.clips).toHaveLength(1);
  expect(migrated.timelines[0].name).toBe('时间线01');
});
