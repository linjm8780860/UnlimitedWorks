import type { CanvasVideoTimeline } from '@/lib/types';
import {
  videoTimelineAudibleTrackIds,
  videoTimelineClipAt,
  videoTimelineSourceTime,
} from './canvas-video-timeline';
import {
  detectDesktopBridge,
  exportDesktopTimeline,
  probeDesktopMediaTools,
  readDesktopBinaryFile,
  type DesktopTimelineExportRequest,
} from '@/platform/desktop-bridge';

export type CanvasVideoTimelineMedia = {
  clipId: string;
  dataUrl: string;
  name: string;
};

function waitForMediaEvent(
  target: HTMLMediaElement,
  eventName: 'loadedmetadata' | 'seeked',
  timeoutMs = 15_000,
) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('读取视频信息超时。'));
    }, timeoutMs);
    const cleanup = () => {
      window.clearTimeout(timeout);
      target.removeEventListener(eventName, handleEvent);
      target.removeEventListener('error', handleError);
    };
    const handleEvent = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error('无法读取视频资源。'));
    };
    target.addEventListener(eventName, handleEvent, { once: true });
    target.addEventListener('error', handleError, { once: true });
  });
}

async function readMediaAssetDuration(
  dataUrl: string,
  kind: 'video' | 'audio',
) {
  const media =
    kind === 'video'
      ? window.document.createElement('video')
      : window.document.createElement('audio');
  media.preload = 'metadata';
  if (media instanceof HTMLVideoElement) media.muted = true;
  media.src = dataUrl;
  await waitForMediaEvent(media, 'loadedmetadata');
  const duration = Number.isFinite(media.duration) ? media.duration : 0;
  media.removeAttribute('src');
  media.load();
  if (duration <= 0) throw new Error(`${kind === 'video' ? '视频' : '音频'}时长为空。`);
  return duration;
}

export function readVideoAssetDuration(dataUrl: string) {
  return readMediaAssetDuration(dataUrl, 'video');
}

export function readAudioAssetDuration(dataUrl: string) {
  return readMediaAssetDuration(dataUrl, 'audio');
}

function timelineCanvasSize(
  resolution: CanvasVideoTimeline['exportSettings']['resolution'],
  sourceWidth: number,
  sourceHeight: number,
) {
  if (resolution === '720P') return { width: 1280, height: 720 };
  if (resolution === '1080P') return { width: 1920, height: 1080 };
  if (sourceWidth > 0 && sourceHeight > 0) {
    const scale = Math.min(1, 1920 / sourceWidth, 1080 / sourceHeight);
    return {
      width: Math.max(2, Math.round(sourceWidth * scale)),
      height: Math.max(2, Math.round(sourceHeight * scale)),
    };
  }
  return { width: 1280, height: 720 };
}

function subtitleLines(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  let line = '';
  for (const character of text) {
    const candidate = `${line}${character}`;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = character;
      if (lines.length === 3) break;
    } else {
      line = candidate;
    }
  }
  if (line && lines.length < 3) lines.push(line);
  return lines;
}

function renderSubtitleOverlay(
  text: string,
  width: number,
  height: number,
  style: CanvasVideoTimeline['subtitles'][number]['style'],
) {
  const canvas = window.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建字幕图层。');
  const fontSize = Math.max(
    18,
    Math.round(height * 0.036 * style.fontSizeScale),
  );
  const paddingX = Math.round(fontSize * 0.7);
  const paddingY = Math.round(fontSize * 0.45);
  const maxTextWidth = width * 0.78;
  const fontFamily =
    style.fontFamily === 'serif'
      ? '"Songti SC", "Noto Serif CJK SC", serif'
      : style.fontFamily === 'mono'
        ? '"SFMono-Regular", "JetBrains Mono", monospace'
        : '"PingFang SC", "Microsoft YaHei", sans-serif';
  context.font = `600 ${fontSize}px ${fontFamily}`;
  context.textAlign = style.alignment;
  context.textBaseline = 'middle';
  const lines = subtitleLines(context, text.trim(), maxTextWidth);
  const lineHeight = Math.round(fontSize * 1.32);
  const widest = Math.min(
    maxTextWidth,
    Math.max(...lines.map((line) => context.measureText(line).width), 0),
  );
  const boxWidth = widest + paddingX * 2;
  const boxHeight = lines.length * lineHeight + paddingY * 2;
  const boxX =
    style.alignment === 'left'
      ? width * 0.08
      : style.alignment === 'right'
        ? width * 0.92 - boxWidth
        : (width - boxWidth) / 2;
  const boxY =
    style.position === 'top'
      ? height * 0.08
      : style.position === 'middle'
        ? (height - boxHeight) / 2
        : height - boxHeight - Math.round(height * 0.08);
  context.fillStyle = `rgba(0, 0, 0, ${style.backgroundOpacity})`;
  context.beginPath();
  context.roundRect(boxX, boxY, boxWidth, boxHeight, fontSize * 0.28);
  context.fill();
  const textX =
    style.alignment === 'left'
      ? boxX + paddingX
      : style.alignment === 'right'
        ? boxX + boxWidth - paddingX
        : width / 2;
  context.fillStyle = style.color;
  context.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  context.lineWidth = style.outline ? Math.max(1, fontSize * 0.08) : 0;
  lines.forEach((line, index) => {
    const y = boxY + paddingY + lineHeight * (index + 0.5);
    if (style.outline) context.strokeText(line, textX, y, maxTextWidth);
    context.fillText(line, textX, y, maxTextWidth);
  });
  return canvas.toDataURL('image/png');
}

async function readVideoDimensions(dataUrl: string) {
  const video = window.document.createElement('video');
  video.preload = 'metadata';
  video.playsInline = true;
  video.muted = true;
  video.src = dataUrl;
  await waitForMediaEvent(video, 'loadedmetadata');
  const dimensions = {
    width: video.videoWidth,
    height: video.videoHeight,
  };
  video.removeAttribute('src');
  video.load();
  return dimensions;
}

export async function requestCanvasVideoTimelineExport(
  exportRequest: DesktopTimelineExportRequest,
  onProgress?: (progress: number) => void,
) {
  const desktop = detectDesktopBridge();
  if (desktop.capabilities.nativeMediaProcessing) {
    const tools = await probeDesktopMediaTools();
    if (tools.ffmpeg.available && tools.ffprobe.available) {
      onProgress?.(0.12);
      const result = await exportDesktopTimeline(exportRequest);
      if (result.dataUrl) return result.dataUrl;
      if (result.outputPath) {
        const file = await readDesktopBinaryFile(result.outputPath);
        if (file.exists && file.dataUrl) return file.dataUrl;
      }
      throw new Error('桌面宿主未返回可读取的时间线导出文件。');
    }
  }

  const response = await fetch('/api/timeline/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(exportRequest),
  });
  const payload = (await response.json()) as {
    dataUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.dataUrl) {
    throw new Error(payload.error || 'FFmpeg 时间线合成失败。');
  }
  return payload.dataUrl;
}

export async function exportCanvasVideoTimeline({
  timeline,
  media,
  onProgress,
}: {
  timeline: CanvasVideoTimeline;
  media: CanvasVideoTimelineMedia[];
  onProgress?: (progress: number) => void;
}) {
  const videoClips = timeline.clips
    .filter((clip) => clip.kind === 'video')
    .sort((left, right) => left.start - right.start);
  if (videoClips.length === 0) {
    throw new Error('时间线中没有可导出的视频片段。');
  }
  const mediaByClipId = new Map(media.map((item) => [item.clipId, item]));
  const firstMedia = mediaByClipId.get(videoClips[0].id);
  if (!firstMedia) throw new Error('缺少首个视频片段资源。');
  onProgress?.(0.08);
  const firstDimensions = await readVideoDimensions(firstMedia.dataUrl);
  const { width, height } = timelineCanvasSize(
    timeline.exportSettings.resolution,
    firstDimensions.width,
    firstDimensions.height,
  );
  const audibleTrackIds = videoTimelineAudibleTrackIds(timeline);
  const clips: Array<Record<string, unknown>> = timeline.clips.map((clip) => {
    const clipMedia = mediaByClipId.get(clip.id);
    if (!clipMedia) {
      throw new Error(`片段 ${clip.name} 的媒体资源已不存在。`);
    }
    const track = timeline.tracks.find((item) => item.id === clip.trackId);
    return {
      id: clip.id,
      kind: clip.kind,
      trackType:
        track?.type === 'audio'
          ? 'audio'
          : clip.kind === 'image'
            ? 'overlay'
            : 'video',
      trackHidden: Boolean(track?.hidden),
      audioEnabled: Boolean(track && audibleTrackIds.has(track.id)),
      dataUrl: clipMedia.dataUrl,
      start: clip.start,
      duration: clip.duration,
      sourceIn: clip.sourceIn,
      sourceOut: clip.sourceOut,
      gain: clip.gain,
      opacity: clip.opacity,
      mirror: clip.mirror,
      reverse: clip.reverse,
      audioDetached: clip.audioDetached,
      freezeAt: clip.freezeAt,
      fit: clip.fit,
      transform: clip.transform,
      transitionIn: clip.transitionIn,
      transitionInDuration: clip.transitionInDuration,
      transitionOut: clip.transitionOut,
      transitionOutDuration: clip.transitionOutDuration,
      transitionInCurve: clip.transitionInCurve,
      transitionOutCurve: clip.transitionOutCurve,
      transitionInDirection: clip.transitionInDirection,
      transitionOutDirection: clip.transitionOutDirection,
      audioProcessing: clip.audioProcessing,
    };
  });
  for (const subtitle of timeline.subtitles) {
    const duration = Math.max(0.05, subtitle.end - subtitle.start);
    clips.push({
      id: `timeline-subtitle-${subtitle.id}`,
      kind: 'image',
      trackType: 'overlay',
      trackHidden: false,
      audioEnabled: false,
      dataUrl: renderSubtitleOverlay(
        subtitle.text,
        width,
        height,
        subtitle.style,
      ),
      start: subtitle.start,
      duration,
      sourceIn: 0,
      sourceOut: duration,
      gain: 1,
      opacity: 1,
      mirror: false,
      reverse: false,
      audioDetached: false,
      freezeAt: null,
      fit: 'contain',
      transform: { x: 0, y: 0, width: 1, height: 1 },
      transitionIn: 'none',
      transitionInDuration: 0,
      transitionOut: 'none',
      transitionOutDuration: 0,
      transitionInCurve: 'linear',
      transitionOutCurve: 'linear',
      transitionInDirection: 'left',
      transitionOutDirection: 'left',
      audioProcessing: {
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
      },
    });
  }
  const exportRequest = {
    durationSec: timeline.durationSec,
    clips,
    export: {
      format: timeline.exportSettings.format,
      width,
      height,
      fps: timeline.exportSettings.fps,
      frameInterpolation: timeline.exportSettings.frameInterpolation,
      crf: timeline.exportSettings.crf,
      bitrateKbps: timeline.exportSettings.bitrateKbps,
      muted: timeline.exportSettings.muted,
      fit: timeline.exportSettings.fit,
    },
  };
  const outputDataUrl = await requestCanvasVideoTimelineExport(
    {
      ...exportRequest,
      suggestedName: `unlimited-works-${Date.now()}.${timeline.exportSettings.format}`,
    },
    onProgress,
  );
  onProgress?.(0.9);
  const output = await fetch(outputDataUrl);
  if (!output.ok) throw new Error('无法读取合成后的视频。');
  const blob = await output.blob();
  onProgress?.(1);
  return blob;
}

export function timelinePreviewTime(timeline: CanvasVideoTimeline) {
  const clip = videoTimelineClipAt(timeline, timeline.playhead);
  if (!clip) return null;
  return {
    clip,
    sourceTime: videoTimelineSourceTime(clip, timeline.playhead),
  };
}
