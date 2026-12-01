'use client';

import { AudioLines, Box, Trash2 } from 'lucide-react';
import type { AssetItem } from '@/lib/types';

export function CanvasVideoReferenceThumbnail({
  asset,
  number,
  order,
  role,
  onFocus,
  onRemove,
  onReplace,
  onDragStart,
  onDrop,
}: {
  asset: AssetItem;
  number: number;
  order?: number;
  role?: string;
  onFocus: () => void;
  onRemove: () => void;
  onReplace: (file: File) => void;
  onDragStart?: (assetId: string) => void;
  onDrop: (assetId: string) => void;
}) {
  return (
    <div
      data-video-reference-asset={asset.id}
      data-video-reference-kind={asset.kind}
      data-video-reference-number={number}
      data-video-reference-order={order}
      data-video-reference-role={role}
      draggable
      data-video-reference-drag-handle={asset.id}
      title={`${asset.name}\n点击定位，拖动排序`}
      className="relative size-12 shrink-0 cursor-grab overflow-hidden rounded-md border border-gray-700 bg-black/30 transition-all hover:border-pink-500/50 active:cursor-grabbing"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onFocus();
      }}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/uw-video-reference', asset.id);
        onDragStart?.(asset.id);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(event) => {
        event.preventDefault();
        const draggedId = event.dataTransfer.getData(
          'text/uw-video-reference',
        );
        if (draggedId) onDrop(draggedId);
      }}
    >
      {asset.kind === 'image' ? (
        <img
          src={asset.dataUrl}
          alt={asset.name}
          draggable={false}
          className="size-full object-cover"
        />
      ) : asset.kind === 'video' ? (
        <video
          src={asset.dataUrl}
          muted
          playsInline
          preload="metadata"
          draggable={false}
          className="size-full object-cover"
        />
      ) : asset.kind === 'audio' ? (
        <div className="flex size-full items-center justify-center">
          <AudioLines size={18} className="text-amber-400" />
        </div>
      ) : (
        <div className="flex size-full items-center justify-center">
          <Box size={18} className="text-zinc-500" />
        </div>
      )}
      <span className="pointer-events-none absolute left-1 top-1 z-[1] text-[12px] font-black leading-none text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
        {number}
      </span>
      {role ? (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-cyan-500/25 px-1 py-0.5 text-[8px] font-semibold leading-none text-cyan-200">
          {role}
        </span>
      ) : null}
      <button
        type="button"
        title="删除参考素材"
        aria-label={`删除 ${asset.name}`}
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        className="absolute right-1 top-1 z-[1] grid size-4 place-items-center rounded-full bg-red-500/80 text-white transition-colors hover:bg-red-500"
      >
        <Trash2 size={10} />
      </button>
      <input
        type="file"
        aria-label={`替换 ${asset.name}`}
        className="sr-only"
        onChange={(event) => {
          event.stopPropagation();
          const file = event.target.files?.[0];
          if (file) onReplace(file);
          event.currentTarget.value = '';
        }}
      />
    </div>
  );
}
