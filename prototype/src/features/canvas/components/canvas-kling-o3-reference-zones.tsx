'use client';

import { Film, Image as ImageIcon } from 'lucide-react';
import type { ModelConfig } from '@/lib/catalog';
import type { AssetItem, CanvasNode } from '@/lib/types';
import { CanvasVideoReferenceThumbnail } from './canvas-video-reference-thumbnail';

export function isKlingO34KReferenceLayout(
  node: CanvasNode,
  model: ModelConfig | undefined,
) {
  const modelText =
    `${model?.modelName ?? ''} ${model?.provider ?? ''} ${node.model}`;
  return (
    node.type === 'video-gen' &&
    /kling[-_.\s]*(?:o3|video[-_.\s]*o3)/i.test(modelText) &&
    node.generation?.videoAdvanced?.klingMode === '4k' &&
    node.generation?.videoAdvanced?.klingReferenceMode === true
  );
}

export function CanvasKlingO34KReferenceZones({
  node,
  model,
  inputAssets,
  onUpdate,
  onFocusInputAsset,
  onRemoveInputAsset,
  onReplaceInputAsset,
}: {
  node: CanvasNode;
  model: ModelConfig | undefined;
  inputAssets: AssetItem[];
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onFocusInputAsset: (assetId: string) => void;
  onRemoveInputAsset: (assetId: string) => void;
  onReplaceInputAsset: (assetId: string, file: File) => void;
}) {
  if (!isKlingO34KReferenceLayout(node, model)) return null;
  const order = node.generation?.videoAdvanced?.referenceOrder ?? [];
  const orderedAssets = [...inputAssets].sort((left, right) => {
    const leftIndex = order.indexOf(left.id);
    const rightIndex = order.indexOf(right.id);
    if (leftIndex === -1 && rightIndex === -1) return 0;
    if (leftIndex === -1) return 1;
    if (rightIndex === -1) return -1;
    return leftIndex - rightIndex;
  });
  const images = orderedAssets
    .filter((asset) => asset.kind === 'image')
    .slice(0, 7);
  const videos = orderedAssets
    .filter((asset) => asset.kind === 'video')
    .slice(0, 1);
  const reorder = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    const ids = orderedAssets.map((asset) => asset.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, draggedId);
    onUpdate({
      generation: {
        ...node.generation,
        videoAdvanced: {
          ...node.generation?.videoAdvanced,
          referenceOrder: next,
        },
      },
    });
  };
  return (
    <div
      data-rh-kling-o3-4k-zones="1"
      className="grid grid-cols-2 gap-3"
    >
      <div
        data-rh-kling-o3-4k-zone="video"
        className="min-w-0 space-y-1.5"
      >
        <div className="flex items-center gap-1 text-[9px] font-semibold tracking-[0.08em] text-zinc-500">
          <Film size={10} className="text-sky-400" />
          <span>参考视频</span>
          <span>{videos.length}/1</span>
        </div>
        {videos.length > 0 ? (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            {videos.map((asset, index) => (
              <CanvasVideoReferenceThumbnail
                key={asset.id}
                asset={asset}
                number={index + 1}
                onFocus={() => onFocusInputAsset(asset.id)}
                onRemove={() => onRemoveInputAsset(asset.id)}
                onReplace={(file) =>
                  onReplaceInputAsset(asset.id, file)
                }
                onDrop={() => undefined}
              />
            ))}
          </div>
        ) : (
          <div className="flex size-12 items-center justify-center rounded-md border border-dashed border-gray-700 text-gray-600">
            <Film size={16} className="text-gray-500 opacity-80" />
          </div>
        )}
      </div>
      <div
        data-rh-kling-o3-4k-zone="images"
        className="min-w-0 space-y-1.5"
      >
        <div className="flex items-center gap-1 text-[9px] font-semibold tracking-[0.08em] text-zinc-500">
          <ImageIcon size={10} className="text-emerald-400" />
          <span>多角度参考图</span>
          <span>{images.length}/7</span>
        </div>
        {images.length > 0 ? (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            {images.map((asset, index) => (
              <CanvasVideoReferenceThumbnail
                key={asset.id}
                asset={asset}
                number={index + 1}
                onFocus={() => onFocusInputAsset(asset.id)}
                onRemove={() => onRemoveInputAsset(asset.id)}
                onReplace={(file) =>
                  onReplaceInputAsset(asset.id, file)
                }
                onDrop={(assetId) => reorder(assetId, asset.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex size-12 items-center justify-center rounded-md border border-dashed border-gray-700 text-gray-600">
            <ImageIcon size={16} className="text-gray-500 opacity-80" />
          </div>
        )}
      </div>
    </div>
  );
}
