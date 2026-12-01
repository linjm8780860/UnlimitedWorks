'use client';

import {
  Film,
  GalleryHorizontalEnd,
  LoaderCircle,
  ScanSearch,
  Scissors,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import type { AssetItem } from '@/lib/types';
import {
  DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS,
  detectVideoShotCutsFromDataUrl,
} from '../canvas-video-shot-detection';

export type CanvasVideoEditorTimelineRequest = {
  sourceIn: number;
  sourceOut: number;
  cuts?: number[];
  visualTransform?: {
    fit: 'contain' | 'cover';
    opacity: number;
    mirror: boolean;
    mirrorVertical: boolean;
    rotation: 0 | 90 | 180 | 270;
    transform: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  };
};

export function CanvasVideoEditorDialog({
  open,
  asset,
  onClose,
  onSave,
  onCreateTimeline,
}: {
  open: boolean;
  asset?: AssetItem;
  onClose: () => void;
  onSave: (blob: Blob) => Promise<void>;
  onCreateTimeline: (
    request: CanvasVideoEditorTimelineRequest,
  ) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [timelineBusy, setTimelineBusy] = useState(false);
  const [timelineProgress, setTimelineProgress] = useState(0);
  const [timelineMessage, setTimelineMessage] = useState('');
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const [clipWidth, setClipWidth] = useState(100);
  const [clipHeight, setClipHeight] = useState(100);
  const [clipX, setClipX] = useState(0);
  const [clipY, setClipY] = useState(0);
  const [opacity, setOpacity] = useState(100);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [mirror, setMirror] = useState(false);
  const [mirrorVertical, setMirrorVertical] = useState(false);

  const openFullTimeline = async () => {
    if (!asset || end <= start || timelineBusy) return;
    setError('');
    setTimelineMessage('');
    setTimelineBusy(true);
    setTimelineProgress(0);
    try {
      await onCreateTimeline({
        sourceIn: start,
        sourceOut: end,
        visualTransform: {
          fit,
          opacity: opacity / 100,
          mirror,
          mirrorVertical,
          rotation,
          transform: {
            x: clipX / 100,
            y: clipY / 100,
            width: clipWidth / 100,
            height: clipHeight / 100,
          },
        },
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setTimelineBusy(false);
    }
  };

  const smartClip = async () => {
    if (!asset || end <= start || timelineBusy) return;
    setError('');
    setTimelineMessage('');
    setTimelineBusy(true);
    setTimelineProgress(0);
    try {
      const cuts = await detectVideoShotCutsFromDataUrl(asset.dataUrl, {
        ...DEFAULT_VIDEO_SHOT_DETECTION_OPTIONS,
        onProgress: (value) => setTimelineProgress(value),
      });
      const relevantCuts = cuts.filter(
        (time) => time > start && time < end,
      );
      if (relevantCuts.length === 0) {
        setTimelineMessage('未检测到可剪辑片段。');
        return;
      }
      await onCreateTimeline({
        sourceIn: start,
        sourceOut: end,
        cuts: relevantCuts,
        visualTransform: {
          fit,
          opacity: opacity / 100,
          mirror,
          mirrorVertical,
          rotation,
          transform: {
            x: clipX / 100,
            y: clipY / 100,
            width: clipWidth / 100,
            height: clipHeight / 100,
          },
        },
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setTimelineBusy(false);
    }
  };

  const renderClip = async (grayscale: boolean) => {
    const video = videoRef.current;
    if (!video || !asset || end <= start) return;
    if (
      typeof MediaRecorder === 'undefined' ||
      typeof HTMLCanvasElement.prototype.captureStream !== 'function'
    ) {
      setError('当前浏览器不支持视频片段渲染。');
      return;
    }
    setError('');
    setExporting(true);
    setProgress(0);
    let sourceStream: MediaStream | null = null;
    try {
      const canvas = window.document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('无法创建视频处理画布');
      sourceStream = (
        video as HTMLVideoElement & {
          captureStream?: () => MediaStream;
        }
      ).captureStream?.() ?? null;
      const stream = canvas.captureStream(30);
      for (const track of sourceStream?.getAudioTracks() ?? []) {
        stream.addTrack(track);
      }
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const finished = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });
      video.currentTime = start;
      await new Promise<void>((resolve) => {
        const handler = () => {
          video.removeEventListener('seeked', handler);
          resolve();
        };
        video.addEventListener('seeked', handler);
      });
      recorder.start(100);
      video.volume = 1;
      await video.play();
      await new Promise<void>((resolve) => {
        const tick = () => {
          context.save();
          context.fillStyle = '#000';
          context.fillRect(0, 0, canvas.width, canvas.height);
          const targetWidth = Math.max(
            2,
            canvas.width * (clipWidth / 100),
          );
          const targetHeight = Math.max(
            2,
            canvas.height * (clipHeight / 100),
          );
          const targetX = canvas.width * (clipX / 100);
          const targetY = canvas.height * (clipY / 100);
          const scale =
            fit === 'cover'
              ? Math.max(
                  targetWidth / Math.max(1, video.videoWidth),
                  targetHeight / Math.max(1, video.videoHeight),
                )
              : Math.min(
                  targetWidth / Math.max(1, video.videoWidth),
                  targetHeight / Math.max(1, video.videoHeight),
                );
          const drawWidth = Math.max(1, video.videoWidth * scale);
          const drawHeight = Math.max(1, video.videoHeight * scale);
          context.translate(
            targetX + targetWidth / 2,
            targetY + targetHeight / 2,
          );
          context.rotate((rotation * Math.PI) / 180);
          context.scale(mirror ? -1 : 1, mirrorVertical ? -1 : 1);
          context.globalAlpha = Math.max(0, Math.min(1, opacity / 100));
          context.filter = grayscale ? 'grayscale(1)' : 'none';
          context.beginPath();
          context.rect(
            -targetWidth / 2,
            -targetHeight / 2,
            targetWidth,
            targetHeight,
          );
          context.clip();
          context.drawImage(
            video,
            -drawWidth / 2,
            -drawHeight / 2,
            drawWidth,
            drawHeight,
          );
          context.restore();
          const value = Math.min(
            1,
            Math.max(0, (video.currentTime - start) / (end - start)),
          );
          setProgress(value);
          if (video.currentTime >= end || video.ended) {
            video.pause();
            if (recorder.state !== 'inactive') recorder.stop();
            resolve();
            return;
          }
          window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      });
      const blob = await finished;
      await onSave(blob);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      sourceStream?.getTracks().forEach((track) => track.stop());
      setExporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={timelineBusy || exporting ? () => undefined : onClose}
      title="视频剪辑"
      width="max-w-4xl"
    >
      <div className="space-y-4 p-5">
        {asset?.kind === 'video' ? (
          <div className="relative aspect-video max-h-[420px] w-full overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              src={asset.dataUrl}
              controls
              data-quick-video-preview="1"
              className="absolute"
              style={{
                left: `${clipX}%`,
                top: `${clipY}%`,
                width: `${clipWidth}%`,
                height: `${clipHeight}%`,
                objectFit: fit,
                opacity: opacity / 100,
                transform: [
                  rotation ? `rotate(${rotation}deg)` : '',
                  mirror ? 'scaleX(-1)' : '',
                  mirrorVertical ? 'scaleY(-1)' : '',
                ]
                  .filter(Boolean)
                  .join(' '),
              }}
              onLoadedMetadata={(event) => {
                const value = Number.isFinite(event.currentTarget.duration)
                  ? event.currentTarget.duration
                  : 0;
                setDuration(value);
                setStart(0);
                setEnd(value);
                setTimelineMessage('');
                setTimelineProgress(0);
              }}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 p-4 text-xs text-zinc-500 dark:border-white/10">
            当前节点没有视频资源。
          </div>
        )}
        {asset?.kind === 'video' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-xs text-zinc-500">起点</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, duration)}
                  step={0.05}
                  value={start}
                  onChange={(event) =>
                    setStart(Math.min(Number(event.target.value), end - 0.05))
                  }
                  className="w-full accent-zinc-900 dark:accent-white"
                />
                <span className="font-mono text-[10px] text-zinc-400">
                  {start.toFixed(2)}s
                </span>
              </label>
              <label>
                <span className="mb-1 block text-xs text-zinc-500">终点</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, duration)}
                  step={0.05}
                  value={end}
                  onChange={(event) =>
                    setEnd(Math.max(Number(event.target.value), start + 0.05))
                  }
                  className="w-full accent-zinc-900 dark:accent-white"
                />
                <span className="font-mono text-[10px] text-zinc-400">
                  {end.toFixed(2)}s
                </span>
              </label>
            </div>
            <div
              data-quick-video-transform="1"
              className="space-y-2 rounded-xl border border-zinc-200 p-3 dark:border-white/10"
            >
              <div className="flex items-center justify-between text-[10px] text-zinc-500">
                <span>画面变换</span>
                <span className="font-mono">
                  {clipWidth} × {clipHeight}%
                </span>
              </div>
              <label className="block text-[10px] text-zinc-500">
                画面适配
                <select
                  aria-label="快速剪辑画面适配"
                  value={fit}
                  onChange={(event) =>
                    setFit(
                      event.target.value === 'cover'
                        ? 'cover'
                        : 'contain',
                    )
                  }
                  className="mt-1 h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-white/10 dark:bg-[#1b1b1d]"
                >
                  <option value="contain">适应</option>
                  <option value="cover">覆盖</option>
                </select>
              </label>
              {(
                [
                  ['宽度', clipWidth, setClipWidth, 5, 100],
                  ['高度', clipHeight, setClipHeight, 5, 100],
                  ['水平位置', clipX, setClipX, 0, 95],
                  ['垂直位置', clipY, setClipY, 0, 95],
                  ['不透明度', opacity, setOpacity, 0, 100],
                ] as const
              ).map(([label, value, setValue, min, max]) => (
                <label key={label} className="block text-[10px] text-zinc-500">
                  <span className="flex items-center justify-between">
                    <span>片段{label}</span>
                    <span className="font-mono">{value}%</span>
                  </span>
                  <input
                    aria-label={`快速剪辑片段${label}`}
                    type="range"
                    min={min}
                    max={max}
                    step={1}
                    value={value}
                    onChange={(event) =>
                      setValue(Number(event.target.value))
                    }
                    className="mt-1 w-full accent-violet-500"
                  />
                </label>
              ))}
              <label className="block text-[10px] text-zinc-500">
                旋转
                <select
                  aria-label="快速剪辑片段旋转"
                  value={rotation}
                  onChange={(event) =>
                    setRotation(
                      Number(event.target.value) as 0 | 90 | 180 | 270,
                    )
                  }
                  className="mt-1 h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-white/10 dark:bg-[#1b1b1d]"
                >
                  <option value={0}>0°</option>
                  <option value={90}>90°</option>
                  <option value={180}>180°</option>
                  <option value={270}>270°</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-label="快速剪辑水平镜像"
                  aria-pressed={mirror}
                  onClick={() => setMirror((current) => !current)}
                  className={`h-8 rounded-md border text-[10px] ${
                    mirror
                      ? 'border-violet-400 bg-violet-500/15 text-violet-600 dark:text-violet-300'
                      : 'border-zinc-200 text-zinc-500 dark:border-white/10'
                  }`}
                >
                  水平镜像
                </button>
                <button
                  type="button"
                  aria-label="快速剪辑垂直镜像"
                  aria-pressed={mirrorVertical}
                  onClick={() =>
                    setMirrorVertical((current) => !current)
                  }
                  className={`h-8 rounded-md border text-[10px] ${
                    mirrorVertical
                      ? 'border-violet-400 bg-violet-500/15 text-violet-600 dark:text-violet-300'
                      : 'border-zinc-200 text-zinc-500 dark:border-white/10'
                  }`}
                >
                  垂直镜像
                </button>
              </div>
            </div>
            <div className="rounded-lg bg-black/[.04] px-3 py-2 text-[10px] text-zinc-500 dark:bg-white/[.04]">
              片段时长 {(Math.max(0, end - start)).toFixed(2)}s · 导出格式 WebM
            </div>
            {(exporting || timelineBusy) && (
              <div className="h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <div
                  className="h-full bg-violet-500 transition-[width]"
                  style={{
                    width: `${(exporting ? progress : timelineProgress) * 100}%`,
                  }}
                />
              </div>
            )}
            {error && <div className="text-xs text-rose-500">{error}</div>}
            {timelineBusy && (
              <div className="text-[10px] text-zinc-500">
                {timelineProgress > 0
                  ? `正在检测镜头 ${Math.round(timelineProgress * 100)}%`
                  : '准备时间线...'}
              </div>
            )}
            {timelineMessage && (
              <div className="text-xs text-amber-600 dark:text-amber-300">
                {timelineMessage}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={timelineBusy || exporting || end <= start}
                onClick={() => void openFullTimeline()}
                className="SettingsAction disabled:opacity-40"
              >
                <GalleryHorizontalEnd size={13} />
                完整时间线
              </button>
              <button
                type="button"
                disabled={timelineBusy || exporting || end <= start}
                onClick={() => void smartClip()}
                className="SettingsAction disabled:opacity-40"
              >
                {timelineBusy ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <ScanSearch size={13} />
                )}
                智能剪辑
              </button>
              <div className="flex-1" />
              <button
                type="button"
                disabled={exporting || timelineBusy || end <= start}
                onClick={() => void renderClip(true)}
                className="SettingsAction disabled:opacity-40"
              >
                {exporting ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Film size={13} />
                )}
                导出黑白视频
              </button>
              <button
                type="button"
                disabled={exporting || timelineBusy || end <= start}
                onClick={() => void renderClip(false)}
                className="SettingsAction disabled:opacity-40"
              >
                {exporting ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Scissors size={13} />
                )}
                {exporting ? '正在导出片段…' : '导出选段'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
