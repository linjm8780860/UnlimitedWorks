import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { findPluginExecutable } from '@/lib/plugin-executable.server';
import type { CanvasVideoTimelineAudioProcessing } from '@/lib/types';
import type {
  CanvasVideoTimelineTransitionCurve,
  CanvasVideoTimelineTransitionDirection,
} from '@/lib/types';
import {
  normalizeVideoTimelineAudioProcessing,
  videoTimelineDuckThresholdLinear,
  videoTimelineEqualizerFilters,
} from '@/lib/video-timeline-audio';
import {
  customVideoTimelineTransitionExpression,
  normalizeVideoTimelineTransitionCurve,
  normalizeVideoTimelineTransitionDirection,
} from '@/lib/video-timeline-transition';

const execFileAsync = promisify(execFile);
const MAX_CLIP_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;
const MAX_CLIP_COUNT = 48;
const MAX_DURATION_SEC = 600;

type TimelineClipKind = 'video' | 'image' | 'audio';
type TimelineTransition =
  | 'none'
  | 'fade'
  | 'crossfade'
  | 'dissolve'
  | 'wipeleft'
  | 'wiperight'
  | 'slideleft'
  | 'slideright'
  | 'circlecrop'
  | 'custom';

type TimelineExportClip = {
  id: string;
  kind: TimelineClipKind;
  trackType: 'video' | 'overlay' | 'audio';
  trackHidden: boolean;
  audioEnabled: boolean;
  dataUrl: string;
  start: number;
  duration: number;
  sourceIn: number;
  sourceOut: number;
  gain: number;
  opacity: number;
  mirror: boolean;
  mirrorVertical: boolean;
  rotation: 0 | 90 | 180 | 270;
  reverse: boolean;
  audioDetached: boolean;
  freezeAt: number | null;
  fit: 'contain' | 'cover';
  transform: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  transitionIn: TimelineTransition;
  transitionInDuration: number;
  transitionOut: TimelineTransition;
  transitionOutDuration: number;
  transitionInCurve?: CanvasVideoTimelineTransitionCurve;
  transitionOutCurve?: CanvasVideoTimelineTransitionCurve;
  transitionInDirection?: CanvasVideoTimelineTransitionDirection;
  transitionOutDirection?: CanvasVideoTimelineTransitionDirection;
  audioProcessing: CanvasVideoTimelineAudioProcessing;
};

type TimelineExportRequest = {
  durationSec: number;
  clips: TimelineExportClip[];
  export: {
    format: 'mp4' | 'webm';
    width: number;
    height: number;
    fps: number;
    frameInterpolation: boolean;
    crf: number;
    bitrateKbps: number;
    muted: boolean;
    fit: 'contain' | 'cover';
  };
};

type DecodedClip = TimelineExportClip & {
  bytes: Buffer;
  extension: string;
  filePath: string;
};

function finite(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeTransition(value: unknown): TimelineTransition {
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

function xfadeTransition(value: TimelineTransition) {
  return value === 'crossfade' ? 'fade' : value;
}

function clipTransition(previous: TimelineExportClip, current: TimelineExportClip) {
  const type =
    previous.transitionOut !== 'none'
      ? previous.transitionOut
      : current.transitionIn;
  if (type === 'none' || type === 'fade') {
    return { type, duration: 0 } as const;
  }
  return {
    type,
    duration: clamp(
      previous.transitionOut !== 'none'
        ? previous.transitionOutDuration
        : current.transitionInDuration,
      0,
      Math.min(previous.duration, current.duration) / 2,
    ),
    curve: normalizeVideoTimelineTransitionCurve(
      previous.transitionOut !== 'none'
        ? previous.transitionOutCurve
        : current.transitionInCurve,
    ),
    direction: normalizeVideoTimelineTransitionDirection(
      previous.transitionOut !== 'none'
        ? previous.transitionOutDirection
        : current.transitionInDirection,
    ),
  };
}

function decodeClipDataUrl(
  clip: TimelineExportClip,
): { bytes: Buffer; extension: string } {
  if (typeof clip.dataUrl !== 'string') {
    throw new Error(`片段 ${clip.id} 缺少数据。`);
  }
  const match = clip.dataUrl.match(
    /^data:(video\/(?:mp4|webm|quicktime|x-matroska)|image\/(?:png|jpeg|jpg|webp|gif)|audio\/(?:mpeg|mp3|wav|x-wav|wave|ogg|webm|mp4));base64,([A-Za-z0-9+/=\s]+)$/i,
  );
  if (!match) {
    throw new Error(`片段 ${clip.id} 的媒体类型不受支持。`);
  }
  const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (bytes.length === 0 || bytes.length > MAX_CLIP_BYTES) {
    throw new Error(`片段 ${clip.id} 的大小无效。`);
  }
  const mime = match[1].toLowerCase();
  const extension = mime.includes('webm')
    ? '.webm'
    : mime.includes('quicktime')
      ? '.mov'
      : mime.includes('x-matroska')
        ? '.mkv'
        : mime.includes('mp4')
          ? '.mp4'
          : mime.includes('png')
            ? '.png'
            : mime.includes('jpeg') || mime.includes('jpg')
              ? '.jpg'
              : mime.includes('webp')
                ? '.webp'
                : mime.includes('gif')
                  ? '.gif'
                  : mime.includes('wav') || mime.includes('wave')
                    ? '.wav'
                    : mime.includes('ogg')
                      ? '.ogg'
                      : '.mp3';
  return { bytes, extension };
}

function normalizeClip(clip: TimelineExportClip, durationSec: number) {
  if (!['video', 'image', 'audio'].includes(clip.kind)) {
    throw new Error(`片段 ${clip.id} 的类型无效。`);
  }
  const sourceIn = Math.max(0, finite(clip.sourceIn));
  const sourceOut = Math.max(sourceIn + 0.05, finite(clip.sourceOut));
  const duration = clamp(
    finite(clip.duration, sourceOut - sourceIn),
    0.05,
    Math.max(0.05, durationSec),
  );
  return {
    ...clip,
    trackHidden: Boolean(clip.trackHidden),
    audioEnabled: clip.audioEnabled !== false,
    start: clamp(finite(clip.start), 0, durationSec),
    duration,
    sourceIn,
    sourceOut,
    gain: clamp(finite(clip.gain, 1), 0, Math.pow(10, 30 / 20)),
    opacity: clamp(finite(clip.opacity, 1), 0, 1),
    mirror: Boolean(clip.mirror),
    mirrorVertical: Boolean(clip.mirrorVertical),
    rotation:
      clip.rotation === 90 ||
      clip.rotation === 180 ||
      clip.rotation === 270
        ? (clip.rotation as TimelineExportClip['rotation'])
        : (0 as const),
    reverse: Boolean(clip.reverse),
    audioDetached: Boolean(clip.audioDetached),
    freezeAt:
      Number.isFinite(clip.freezeAt)
        ? clamp(clip.freezeAt as number, sourceIn, sourceOut)
        : null,
    transform: {
      x: clamp(finite(clip.transform?.x, 0), 0, 1),
      y: clamp(finite(clip.transform?.y, 0), 0, 1),
      width: clamp(finite(clip.transform?.width, 1), 0.05, 1),
      height: clamp(finite(clip.transform?.height, 1), 0.05, 1),
    },
    transitionInDuration: clamp(
      finite(clip.transitionInDuration),
      0,
      duration / 2,
    ),
    transitionOutDuration: clamp(
      finite(clip.transitionOutDuration),
      0,
      duration / 2,
    ),
    transitionIn: normalizeTransition(clip.transitionIn),
    transitionOut: normalizeTransition(clip.transitionOut),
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
}

async function probeMedia(ffprobe: string, filePath: string) {
  const result = await execFileAsync(
    ffprobe,
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_streams',
      '-show_format',
      filePath,
    ],
    { timeout: 30_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );
  const payload = JSON.parse(result.stdout) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
    }>;
    format?: { duration?: string };
  };
  const videoStream = payload.streams?.find(
    (stream) => stream.codec_type === 'video',
  );
  const audioStream = payload.streams?.find(
    (stream) => stream.codec_type === 'audio',
  );
  const [fpsNumerator, fpsDenominator] =
    videoStream?.avg_frame_rate?.split('/').map(Number) ?? [];
  const frameRate =
    fpsNumerator &&
    fpsDenominator &&
    Number.isFinite(fpsNumerator / fpsDenominator)
      ? fpsNumerator / fpsDenominator
      : 0;
  return {
    hasAudio: Boolean(audioStream),
    frameRate,
    videoCodec: videoStream?.codec_name ?? null,
    audioCodec: audioStream?.codec_name ?? null,
    durationSec: Math.max(0, Number(payload.format?.duration) || 0),
  };
}

function runFfmpeg(
  executable: string,
  args: string[],
  timeoutMs: number,
) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true });
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('时间线合成超时。'));
    }, timeoutMs);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-24_000);
    });
    child.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `FFmpeg exited with ${code}`));
    });
  });
}

function fadeFilters(clip: TimelineExportClip) {
  const filters: string[] = [];
  if (clip.transitionIn === 'fade' && clip.transitionInDuration > 0) {
    filters.push(
      `fade=t=in:st=0:d=${clip.transitionInDuration.toFixed(3)}`,
    );
  }
  if (clip.transitionOut === 'fade' && clip.transitionOutDuration > 0) {
    filters.push(
      `fade=t=out:st=${Math.max(
        0,
        clip.duration - clip.transitionOutDuration,
      ).toFixed(3)}:d=${clip.transitionOutDuration.toFixed(3)}`,
    );
  }
  return filters;
}

function audioFadeFilters(clip: TimelineExportClip) {
  const filters: string[] = [];
  if (clip.transitionIn === 'fade' && clip.transitionInDuration > 0) {
    filters.push(
      `afade=t=in:st=0:d=${clip.transitionInDuration.toFixed(3)}`,
    );
  }
  if (clip.transitionOut === 'fade' && clip.transitionOutDuration > 0) {
    filters.push(
      `afade=t=out:st=${Math.max(
        0,
        clip.duration - clip.transitionOutDuration,
      ).toFixed(3)}:d=${clip.transitionOutDuration.toFixed(3)}`,
    );
  }
  return filters;
}

export async function POST(request: Request) {
  let body: TimelineExportRequest;
  try {
    body = (await request.json()) as TimelineExportRequest;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400 },
    );
  }
  const ffmpeg = await findPluginExecutable('ffmpeg');
  const ffprobe = await findPluginExecutable('ffprobe');
  if (!ffmpeg || !ffprobe) {
    return NextResponse.json(
      { error: 'FFmpeg/FFprobe dependency is unavailable' },
      { status: 503 },
    );
  }
  const durationSec = clamp(finite(body.durationSec), 0.05, MAX_DURATION_SEC);
  const width = clamp(Math.round(finite(body.export?.width, 1280)), 16, 3840);
  const height = clamp(Math.round(finite(body.export?.height, 720)), 16, 2160);
  const fps = clamp(Math.round(finite(body.export?.fps, 30)), 1, 60);
  const frameInterpolation = Boolean(body.export?.frameInterpolation);
  const crf = clamp(
    Math.round(finite(body.export?.crf, 15)),
    0,
    51,
  );
  const format = body.export?.format === 'webm' ? 'webm' : 'mp4';
  const fit = body.export?.fit === 'cover' ? 'cover' : 'contain';
  const bitrateKbps = clamp(
    Math.round(finite(body.export?.bitrateKbps, 8_000)),
    256,
    100_000,
  );
  if (!Array.isArray(body.clips) || body.clips.length === 0) {
    return NextResponse.json(
      { error: 'Timeline clips are required' },
      { status: 400 },
    );
  }
  if (body.clips.length > MAX_CLIP_COUNT) {
    return NextResponse.json(
      { error: `Timeline is limited to ${MAX_CLIP_COUNT} clips` },
      { status: 400 },
    );
  }
  const directory = await mkdtemp(
    path.join(os.tmpdir(), 'unlimited-works-timeline-'),
  );
  const decodedClips: DecodedClip[] = [];
  let totalBytes = 0;
  try {
    for (let index = 0; index < body.clips.length; index += 1) {
      const normalized = normalizeClip(body.clips[index], durationSec);
      const decoded = decodeClipDataUrl(normalized);
      totalBytes += decoded.bytes.length;
      if (totalBytes > MAX_TOTAL_BYTES) {
        throw new Error('时间线素材总大小超过 128 MiB 限制。');
      }
      const filePath = path.join(
        directory,
        `${String(index).padStart(2, '0')}-${randomUUID()}${decoded.extension}`,
      );
      await writeFile(filePath, decoded.bytes);
      decodedClips.push({
        ...normalized,
        ...decoded,
        filePath,
      });
    }
    const videoClips = decodedClips.filter(
      (clip) => clip.kind === 'video',
    );
    if (videoClips.length === 0) {
      throw new Error('时间线中没有可合成的视频片段。');
    }
    const inputArgs: string[] = [];
    const inputIndexByClip = new Map<string, number>();
    for (const clip of decodedClips) {
      const inputIndex = inputIndexByClip.size;
      inputIndexByClip.set(clip.id, inputIndex);
      if (clip.kind === 'image') {
        inputArgs.push(
          '-loop',
          '1',
          '-framerate',
          String(fps),
          '-t',
          Math.max(0.1, clip.duration).toFixed(3),
        );
      }
      inputArgs.push('-i', clip.filePath);
    }
    const filterParts: string[] = [];
    for (const clip of videoClips) {
      const inputIndex = inputIndexByClip.get(clip.id)!;
      const label = `timeline-video-${inputIndex}`;
      const frameFilter = frameInterpolation
        ? `minterpolate=fps=${fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`
        : `fps=${fps}`;
      const freezeFrameDuration = 1 / fps;
      const sourceFilters =
        clip.freezeAt !== null
          ? [
              `trim=start=${clip.freezeAt.toFixed(3)}:end=${(
                clip.freezeAt + freezeFrameDuration
              ).toFixed(3)}`,
              'setpts=PTS-STARTPTS',
              `loop=loop=-1:size=1:start=0:time=0`,
              `trim=duration=${clip.duration.toFixed(3)}`,
              'setpts=PTS-STARTPTS',
            ]
          : [
              `trim=start=${clip.sourceIn.toFixed(3)}:end=${clip.sourceOut.toFixed(3)}`,
              'setpts=PTS-STARTPTS',
              ...(clip.reverse ? ['reverse'] : []),
            ];
      const filters = [
        ...sourceFilters,
        ...(clip.mirror ? ['hflip'] : []),
        ...(clip.mirrorVertical ? ['vflip'] : []),
        ...(clip.rotation === 90
          ? ['transpose=1']
          : clip.rotation === 270
            ? ['transpose=2']
            : clip.rotation === 180
              ? ['transpose=2', 'transpose=2']
              : []),
        clip.freezeAt !== null ? `fps=${fps}` : frameFilter,
        ...(fit === 'cover' || clip.fit === 'cover'
          ? [
              `scale=${Math.max(
                2,
                Math.round(width * clip.transform.width),
              )}:${Math.max(
                2,
                Math.round(height * clip.transform.height),
              )}:force_original_aspect_ratio=increase`,
              `crop=${Math.max(
                2,
                Math.round(width * clip.transform.width),
              )}:${Math.max(
                2,
                Math.round(height * clip.transform.height),
              )}`,
            ]
          : [
              `scale=${Math.max(
                2,
                Math.round(width * clip.transform.width),
              )}:${Math.max(
                2,
                Math.round(height * clip.transform.height),
              )}:force_original_aspect_ratio=decrease`,
              `pad=${Math.max(
                2,
                Math.round(width * clip.transform.width),
              )}:${Math.max(
                2,
                Math.round(height * clip.transform.height),
              )}:(ow-iw)/2:(oh-ih)/2:color=black`,
            ]),
        `pad=${width}:${height}:${Math.round(
          Math.min(
            width - Math.max(2, Math.round(width * clip.transform.width)),
            width * clip.transform.x,
          ),
        )}:${Math.round(
          Math.min(
            height - Math.max(
              2,
              Math.round(height * clip.transform.height),
            ),
            height * clip.transform.y,
          ),
        )}:color=black`,
        'setsar=1',
        'format=yuv420p',
        ...fadeFilters(clip),
      ];
      filterParts.push(`[${inputIndex}:v]${filters.join(',')}[${label}]`);
    }
    let currentVideoLabel = `timeline-video-${inputIndexByClip.get(
      videoClips[0].id,
    )!}`;
    let currentDuration = videoClips[0].duration;
    for (let index = 1; index < videoClips.length; index += 1) {
      const previous = videoClips[index - 1];
      const current = videoClips[index];
      const nextVideoLabel = `timeline-video-${inputIndexByClip.get(
        current.id,
      )!}`;
      const combinedLabel = `timeline-base-${index}`;
      const transition = clipTransition(previous, current);
      if (
        transition.type !== 'none' &&
        transition.type !== 'fade' &&
        transition.duration > 0.01
      ) {
        const offset = Math.max(0, currentDuration - transition.duration);
        const customExpression =
          transition.type === 'custom'
            ? `:expr='${customVideoTimelineTransitionExpression(
                transition.direction ?? 'left',
                transition.curve ?? 'linear',
              )}'`
            : '';
        filterParts.push(
          `[${currentVideoLabel}][${nextVideoLabel}]xfade=transition=${xfadeTransition(
            transition.type,
          )}:duration=${transition.duration.toFixed(
            3,
          )}:offset=${offset.toFixed(3)}${customExpression}[${combinedLabel}]`,
        );
        currentDuration += current.duration - transition.duration;
      } else {
        filterParts.push(
          `[${currentVideoLabel}][${nextVideoLabel}]concat=n=2:v=1:a=0[${combinedLabel}]`,
        );
        currentDuration += current.duration;
      }
      currentVideoLabel = combinedLabel;
    }
    let overlayIndex = 0;
    for (const clip of decodedClips.filter(
      (item) => item.kind === 'image' && !item.trackHidden,
    )) {
      const inputIndex = inputIndexByClip.get(clip.id)!;
      const targetWidth = Math.max(
        2,
        Math.round(width * clip.transform.width),
      );
      const targetHeight = Math.max(
        2,
        Math.round(height * clip.transform.height),
      );
      const overlayLabel = `timeline-overlay-${overlayIndex}`;
      const nextLabel = `timeline-composite-${overlayIndex}`;
      const scaleFilter =
        clip.fit === 'cover'
          ? `scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight}`
          : `scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=decrease,pad=${targetWidth}:${targetHeight}:(ow-iw)/2:(oh-ih)/2:color=black@0`;
      filterParts.push(
        `[${inputIndex}:v]trim=start=0:end=${clip.duration.toFixed(
          3,
        )},setpts=PTS-STARTPTS+${clip.start.toFixed(3)}/TB,${scaleFilter},format=rgba,colorchannelmixer=aa=${clip.opacity.toFixed(
          3,
        )}[${overlayLabel}]`,
      );
      filterParts.push(
        `[${currentVideoLabel}][${overlayLabel}]overlay=x=${(
          clip.transform.x * width
        ).toFixed(3)}:y=${(clip.transform.y * height).toFixed(
          3,
        )}:enable='between(t,${clip.start.toFixed(3)},${(
          clip.start + clip.duration
        ).toFixed(3)})':eof_action=pass[${nextLabel}]`,
      );
      currentVideoLabel = nextLabel;
      overlayIndex += 1;
    }

    const videoHasAudio = new Map<string, boolean>();
    await Promise.all(
      videoClips.map(async (clip) => {
        videoHasAudio.set(
          clip.id,
          (await probeMedia(ffprobe, clip.filePath)).hasAudio,
        );
      }),
    );
    const audioLabels: Array<{
      label: string;
      ducking: CanvasVideoTimelineAudioProcessing['ducking'];
    }> = [];
    if (!body.export?.muted) {
      let audioIndex = 0;
      for (const clip of videoClips) {
        if (
          !videoHasAudio.get(clip.id) ||
          clip.audioDetached ||
          !clip.audioEnabled
        ) {
          continue;
        }
        const inputIndex = inputIndexByClip.get(clip.id)!;
        const label = `timeline-source-audio-${audioIndex}`;
        filterParts.push(
          `[${inputIndex}:a]atrim=start=${clip.sourceIn.toFixed(
            3,
          )}:end=${clip.sourceOut.toFixed(3)},asetpts=PTS-STARTPTS${
            clip.reverse ? ',areverse' : ''
          },aresample=48000,adelay=${Math.round(
            clip.start * 1000,
          )}|${Math.round(clip.start * 1000)},volume=${clip.gain.toFixed(
            3,
          )}${videoTimelineEqualizerFilters(clip.audioProcessing)
            .map((filter) => `,${filter}`)
            .join('')}${audioFadeFilters(clip)
            .map((filter) => `,${filter}`)
            .join('')}[${label}]`,
        );
        audioLabels.push({
          label,
          ducking: clip.audioProcessing.ducking,
        });
        audioIndex += 1;
      }
      for (const clip of decodedClips.filter(
        (item) => item.kind === 'audio' && item.audioEnabled,
      )) {
        const inputIndex = inputIndexByClip.get(clip.id)!;
        const label = `timeline-audio-${audioIndex}`;
        filterParts.push(
          `[${inputIndex}:a]atrim=start=${clip.sourceIn.toFixed(
            3,
          )}:end=${clip.sourceOut.toFixed(3)},asetpts=PTS-STARTPTS,aresample=48000,adelay=${Math.round(
            clip.start * 1000,
          )}|${Math.round(clip.start * 1000)},volume=${clip.gain.toFixed(
            3,
          )}${videoTimelineEqualizerFilters(clip.audioProcessing)
            .map((filter) => `,${filter}`)
            .join('')}${audioFadeFilters(clip)
            .map((filter) => `,${filter}`)
            .join('')}[${label}]`,
        );
        audioLabels.push({
          label,
          ducking: clip.audioProcessing.ducking,
        });
        audioIndex += 1;
      }
    }
    if (audioLabels.length > 0) {
      const duckTargets = audioLabels.filter(
        (entry) => entry.ducking.enabled,
      );
      const duckSources = audioLabels.filter(
        (entry) => !entry.ducking.enabled,
      );
      const finalLabels = audioLabels.map((entry) => `[${entry.label}]`);
      if (duckTargets.length > 0 && duckSources.length > 0) {
        const sidechainBase = 'timeline-duck-sidechain';
        const sidechainSources = duckSources.map(
          (entry, index) => `${entry.label}-sidechain-${index}`,
        );
        duckSources.forEach((entry, index) => {
          filterParts.push(
            `[${entry.label}]asplit=2[${entry.label}-main][${sidechainSources[index]}]`,
          );
          const finalIndex = audioLabels.findIndex(
            (candidate) => candidate.label === entry.label,
          );
          finalLabels[finalIndex] = `[${entry.label}-main]`;
        });
        filterParts.push(
          `${sidechainSources.map((label) => `[${label}]`).join('')}amix=inputs=${duckSources.length}:duration=longest:normalize=1[${sidechainBase}]`,
        );
        filterParts.push(
          `[${sidechainBase}]asplit=${duckTargets.length}${duckTargets
            .map((_, index) => `[${sidechainBase}-${index}]`)
            .join('')}`,
        );
        duckTargets.forEach((entry, index) => {
          const duckedLabel = `${entry.label}-ducked`;
          const ducking = entry.ducking;
          filterParts.push(
            `[${entry.label}][${sidechainBase}-${index}]sidechaincompress=threshold=${videoTimelineDuckThresholdLinear(
              ducking.thresholdDb,
            ).toFixed(6)}:ratio=${ducking.ratio.toFixed(2)}:attack=${ducking.attackMs.toFixed(2)}:release=${ducking.releaseMs.toFixed(2)}:makeup=1:level_sc=1[${duckedLabel}]`,
          );
          const finalIndex = audioLabels.findIndex(
            (candidate) => candidate.label === entry.label,
          );
          finalLabels[finalIndex] = `[${duckedLabel}]`;
        });
      }
      filterParts.push(
        `${finalLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0,atrim=0:${durationSec.toFixed(
          3,
        )}[timeline-audio]`,
      );
    }

    const outputPath = path.join(directory, `output.${format}`);
    const args = [
      '-y',
      '-v',
      'error',
      ...inputArgs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      `[${currentVideoLabel}]`,
      ...(audioLabels.length > 0
        ? ['-map', '[timeline-audio]', '-c:a', format === 'webm' ? 'libopus' : 'aac', '-b:a', '192k']
        : ['-an']),
      ...(format === 'webm'
        ? [
            '-c:v',
            'libvpx-vp9',
            '-crf',
            String(crf),
            '-b:v',
            `${bitrateKbps}k`,
          ]
        : [
            '-c:v',
            'libx264',
            '-preset',
            'medium',
            '-crf',
            String(crf),
            '-maxrate',
            `${bitrateKbps}k`,
            '-bufsize',
            `${bitrateKbps * 2}k`,
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
          ]),
      '-r',
      String(fps),
      '-t',
      durationSec.toFixed(3),
      outputPath,
    ];
    await runFfmpeg(ffmpeg, args, 5 * 60_000);
    const outputMetadata = await probeMedia(ffprobe, outputPath);
    const output = await readFile(outputPath);
    const mimeType = format === 'webm' ? 'video/webm' : 'video/mp4';
    return NextResponse.json({
      dataUrl: `data:${mimeType};base64,${output.toString('base64')}`,
      mimeType,
      bytes: output.length,
      durationSec,
      format,
      width,
      height,
      fps,
      frameInterpolation,
      crf,
      outputFrameRate: outputMetadata.frameRate,
      outputDurationSec: outputMetadata.durationSec,
      videoCodec: outputMetadata.videoCodec,
      audioCodec: outputMetadata.audioCodec,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(
      () => undefined,
    );
  }
}
