'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import type { AssetItem, CanvasNode } from '@/lib/types';
import type { CanvasNodeActionDefinition } from '../canvas-node-actions';

export function CanvasNodeActionDialog({
  open,
  node,
  action,
  asset,
  compareAssets = [],
  onClose,
  onSplit,
  onGridSplit,
  onVideoGridSplit,
  onCaptureFrame,
}: {
  open: boolean;
  node?: CanvasNode;
  action?: CanvasNodeActionDefinition;
  asset?: AssetItem;
  compareAssets?: AssetItem[];
  onClose: () => void;
  onSplit: () => void;
  onGridSplit: () => void;
  onVideoGridSplit: () => void;
  onCaptureFrame: (timeSeconds: number) => void;
}) {
  const actionId = action?.id ?? '';
  const [captureTime, setCaptureTime] = useState(0);
  const [comparePosition, setComparePosition] = useState(50);
  const [panoramaZoom, setPanoramaZoom] = useState(1);
  const [panoramaOffset, setPanoramaOffset] = useState({ x: 0, y: 0 });
  const panoramaDragRef = useRef<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  useEffect(() => {
    if (open) {
      setCaptureTime(0);
      setComparePosition(50);
      setPanoramaZoom(1);
      setPanoramaOffset({ x: 0, y: 0 });
    }
  }, [asset?.id, open]);
  const needsImage = actionId === 'compare' || actionId === 'panorama';
  const needsVideo = actionId === 'capture-frame';
  const resourceMissing =
    actionId === 'grid-split'
      ? asset?.kind !== 'image' && asset?.kind !== 'video'
      : (needsImage && asset?.kind !== 'image') ||
        (needsVideo && asset?.kind !== 'video');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={action?.label ?? '节点操作'}
      width="max-w-xl"
    >
      <div className="space-y-4 p-6">
        {node && actionId === 'split' && (
          <>
            <div className="max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-5 text-zinc-600 dark:border-white/10 dark:bg-white/[.03] dark:text-zinc-300">
              {node.content || node.prompt || '当前节点没有文本内容'}
            </div>
            <div className="flex justify-end">
              <button type="button" className="SettingsAction" onClick={onSplit}>
                拆分为多个分镜节点
              </button>
            </div>
          </>
        )}

        {node && actionId === 'grid-split' && asset?.kind === 'image' && (
          <>
            <img
              src={asset.dataUrl}
              alt={asset.name}
              className="max-h-[360px] w-full rounded-xl object-contain"
            />
            <div className="flex justify-end">
              <button type="button" className="SettingsAction" onClick={onGridSplit}>
                拆切为 3×3 图片节点
              </button>
            </div>
          </>
        )}

        {node && actionId === 'capture-frame' && asset?.kind === 'video' && (
          <>
            <video
              src={asset.dataUrl}
              controls
              onTimeUpdate={(event) =>
                setCaptureTime(event.currentTarget.currentTime)
              }
              className="max-h-[360px] w-full rounded-xl bg-black object-contain"
            />
            <div className="text-center font-mono text-[11px] text-zinc-500">
              当前截取时间 {captureTime.toFixed(2)}s
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className="SettingsAction"
                onClick={() => onCaptureFrame(captureTime)}
              >
                截取当前帧
              </button>
            </div>
          </>
        )}

        {node && actionId === 'grid-split' && asset?.kind === 'video' && (
          <>
            <video
              src={asset.dataUrl}
              controls
              className="max-h-[360px] w-full rounded-xl bg-black object-contain"
            />
            <div className="flex justify-end">
              <button
                type="button"
                className="SettingsAction"
                onClick={onVideoGridSplit}
              >
                从时间轴提取 9 帧
              </button>
            </div>
          </>
        )}

        {node && actionId === 'compare' && asset?.kind === 'image' && (
          <ImageCompare
            images={
              compareAssets.some((item) => item.id === asset.id)
                ? compareAssets.slice(0, 4)
                : [asset, ...compareAssets.filter((item) => item.id !== asset.id)].slice(0, 4)
            }
            position={comparePosition}
            onPositionChange={setComparePosition}
          />
        )}

        {node && actionId === 'panorama' && asset?.kind === 'image' && (
          <div
            className="relative h-[min(560px,64vh)] w-full touch-none overflow-hidden rounded-xl bg-zinc-900"
            onWheel={(event) => {
              event.preventDefault();
              setPanoramaZoom((current) =>
                Math.max(1, Math.min(5, current * (event.deltaY > 0 ? 0.92 : 1.08))),
              );
            }}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              panoramaDragRef.current = {
                x: event.clientX,
                y: event.clientY,
                offsetX: panoramaOffset.x,
                offsetY: panoramaOffset.y,
              };
            }}
            onPointerMove={(event) => {
              const drag = panoramaDragRef.current;
              if (!drag) return;
              setPanoramaOffset({
                x: drag.offsetX + event.clientX - drag.x,
                y: drag.offsetY + event.clientY - drag.y,
              });
            }}
            onPointerUp={() => {
              panoramaDragRef.current = null;
            }}
            onPointerCancel={() => {
              panoramaDragRef.current = null;
            }}
          >
            <img
              src={asset.dataUrl}
              alt={asset.name}
              draggable={false}
              className="absolute left-1/2 top-1/2 max-w-none select-none"
              style={{
                transform: `translate(calc(-50% + ${panoramaOffset.x}px), calc(-50% + ${panoramaOffset.y}px)) scale(${panoramaZoom})`,
                transition: panoramaDragRef.current ? 'none' : 'transform 120ms ease-out',
              }}
            />
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-[10px] text-white backdrop-blur">
              <button
                type="button"
                onClick={() =>
                  setPanoramaZoom((current) => Math.max(1, current - 0.25))
                }
                className="grid size-5 place-items-center rounded-full hover:bg-white/15"
              >
                −
              </button>
              <span className="min-w-10 text-center font-mono">
                {Math.round(panoramaZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setPanoramaZoom((current) => Math.min(5, current + 0.25))
                }
                className="grid size-5 place-items-center rounded-full hover:bg-white/15"
              >
                +
              </button>
              <span className="text-white/50">拖拽平移 · 滚轮缩放</span>
            </div>
          </div>
        )}

        {resourceMissing && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-white/10 dark:bg-white/[.03]">
            请先为当前节点添加
            {actionId === 'grid-split'
              ? '图片或视频'
              : needsVideo
                ? '视频'
                : '图片'}
            资源。
          </div>
        )}

        {node &&
          !resourceMissing &&
          !['split', 'grid-split', 'capture-frame', 'compare', 'panorama'].includes(
            actionId,
          ) && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-4 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
              该操作依赖桌面版对应编辑器或本地运行时。动作入口已经接入，当前浏览器版还缺少
              `{action?.label}` 的完整执行实现。
            </div>
          )}
      </div>
    </Modal>
  );
}

function ImageCompare({
  images,
  position,
  onPositionChange,
}: {
  images: AssetItem[];
  position: number;
  onPositionChange: (position: number) => void;
}) {
  const left = images[0];
  const right = images[1] ?? images[0];
  if (!left || !right) return null;
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-zinc-900">
        <img
          src={left.dataUrl}
          alt={left.name}
          className="block max-h-[560px] w-full object-contain"
          draggable={false}
        />
        <div className="absolute inset-0 overflow-hidden">
          <img
            src={right.dataUrl}
            alt={right.name}
            className="block size-full max-w-none object-contain"
            style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
            draggable={false}
          />
        </div>
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,.7)]"
          style={{ left: `${position}%` }}
        />
        <div
          className="pointer-events-none absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/35 shadow-lg"
          style={{ left: `${position}%` }}
        />
        <div className="absolute left-2 top-2 rounded bg-black/60 px-2 py-1 text-[9px] text-white backdrop-blur">
          {right.name}
        </div>
        <div className="absolute right-2 top-2 rounded bg-black/60 px-2 py-1 text-[9px] text-white backdrop-blur">
          {left.name}
        </div>
      </div>
      <input
        aria-label="图像对比位置"
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(event) => onPositionChange(Number(event.target.value))}
        className="mt-3 w-full accent-zinc-900 dark:accent-white"
      />
    </div>
  );
}
