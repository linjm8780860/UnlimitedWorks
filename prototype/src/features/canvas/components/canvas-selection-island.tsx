'use client';

import {
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceAround,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceAround,
  BoxSelect,
  Download,
  GalleryHorizontalEnd,
  MessageSquarePlus,
  Minimize2,
  Maximize2,
  X,
} from 'lucide-react';
import type { CanvasNode } from '@/lib/types';
import { useCanvasTransientStore } from '../canvas-transient-store';
import type { AlignmentAxis } from '../geometry';
import { selectionBounds } from '../canvas-structure-geometry';

const islandButtonClass =
  'group relative isolate flex h-6 shrink-0 items-center gap-1.5 overflow-hidden rounded-full px-2 text-xs font-medium text-white/85 transition-colors hover:text-white disabled:cursor-wait disabled:opacity-50';

function IslandButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={islandButtonClass}
    >
      <span className="relative z-10 flex items-center">{icon}</span>
      <span className="relative z-10">{label}</span>
    </button>
  );
}

export function CanvasSelectionIsland({
  bounds,
  viewportWidth,
  onJoinChat,
  onGroup,
  onCreateTimeline,
  onDownload,
  downloadDisabled,
  canCreateTimeline,
  canCollapse,
  canExpand,
  onCollapse,
  onExpand,
}: {
  bounds: { centerX: number; top: number };
  viewportWidth: number;
  onJoinChat: () => void;
  onGroup: () => void;
  onCreateTimeline: () => void;
  onDownload: () => void;
  downloadDisabled: boolean;
  canCreateTimeline: boolean;
  canCollapse: boolean;
  canExpand: boolean;
  onCollapse: () => void;
  onExpand: () => void;
}) {
  const edge = 180;
  const left = Math.max(
    edge,
    Math.min(Math.max(edge, viewportWidth - edge), bounds.centerX),
  );
  return (
    <div
      data-multi-selection-island="1"
      className="pointer-events-auto absolute z-[210]"
      style={{
        left,
        top: Math.max(8, bounds.top - 12),
        transform: 'translate(-50%, -100%)',
      }}
    >
      <div
        className="flex items-center gap-1 rounded-full border border-white/10 bg-[#17171a]/80 px-1.5 backdrop-blur-[16px]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <IslandButton
          icon={<MessageSquarePlus size={13} strokeWidth={1.8} />}
          label="加入对话"
          onClick={onJoinChat}
        />
        {canCreateTimeline && (
          <IslandButton
            icon={<GalleryHorizontalEnd size={13} strokeWidth={1.8} />}
            label="创建剪辑时间线"
            onClick={onCreateTimeline}
          />
        )}
        {canCollapse && (
          <IslandButton
            icon={<Minimize2 size={13} strokeWidth={1.8} />}
            label="折叠"
            onClick={onCollapse}
          />
        )}
        <IslandButton
          icon={<BoxSelect size={13} strokeWidth={1.8} />}
          label="打组"
          onClick={onGroup}
        />
        {canExpand && (
          <IslandButton
            icon={<Maximize2 size={13} strokeWidth={1.8} />}
            label="取消折叠"
            onClick={onExpand}
          />
        )}
        <IslandButton
          icon={<Download size={13} strokeWidth={1.8} />}
          label="下载全部"
          onClick={onDownload}
          disabled={downloadDisabled}
        />
      </div>
    </div>
  );
}

const alignActions: Array<{
  axis: AlignmentAxis;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    axis: 'left',
    label: '左对齐',
    icon: <AlignHorizontalJustifyStart size={13} />,
  },
  {
    axis: 'hcenter',
    label: '水平居中',
    icon: <AlignHorizontalJustifyCenter size={13} />,
  },
  {
    axis: 'right',
    label: '右对齐',
    icon: <AlignHorizontalJustifyEnd size={13} />,
  },
  {
    axis: 'top',
    label: '顶对齐',
    icon: <AlignVerticalJustifyStart size={13} />,
  },
  {
    axis: 'vcenter',
    label: '垂直居中',
    icon: <AlignVerticalJustifyCenter size={13} />,
  },
  {
    axis: 'bottom',
    label: '底对齐',
    icon: <AlignVerticalJustifyEnd size={13} />,
  },
];

export function CanvasAlignmentMenu({
  left,
  top,
  count,
  onAlign,
  onDistribute,
  onNormalizeSize,
  onClose,
}: {
  left: number;
  top: number;
  count: number;
  onAlign: (axis: AlignmentAxis) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onNormalizeSize: () => void;
  onClose: () => void;
}) {
  return (
    <div
      data-canvas-alignment-menu="1"
      className="absolute z-[265] w-[246px] rounded-xl border border-white/10 bg-[#17171a]/95 p-2 text-white shadow-2xl backdrop-blur-xl"
      style={{
        left: Math.max(180, left),
        top: Math.max(42, top),
        transform: 'translate(-50%, -100%)',
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-zinc-400">
        <span>对齐/分布 · 已选 {count}</span>
        <button
          type="button"
          aria-label="关闭对齐菜单"
          onClick={onClose}
          className="grid size-5 place-items-center rounded hover:bg-white/10"
        >
          <X size={11} />
        </button>
      </div>
      <div className="grid grid-cols-6 gap-1">
        {alignActions.map((action) => (
          <button
            key={action.axis}
            type="button"
            title={action.label}
            onClick={() => onAlign(action.axis)}
            className="grid h-7 place-items-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            {action.icon}
          </button>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1 border-t border-white/10 pt-1">
        <button
          type="button"
          title="水平等距分布"
          disabled={count < 3}
          onClick={() => onDistribute('horizontal')}
          className="flex h-7 items-center justify-center gap-1 rounded-md text-[10px] text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <AlignHorizontalSpaceAround size={13} />
          横向
        </button>
        <button
          type="button"
          title="垂直等距分布"
          disabled={count < 3}
          onClick={() => onDistribute('vertical')}
          className="flex h-7 items-center justify-center gap-1 rounded-md text-[10px] text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <AlignVerticalSpaceAround size={13} />
          纵向
        </button>
        <button
          type="button"
          title="统一大小"
          onClick={onNormalizeSize}
          className="h-7 rounded-md text-[10px] text-zinc-400 hover:bg-white/10 hover:text-white"
        >
          统一大小
        </button>
      </div>
    </div>
  );
}

export function CanvasSelectionControls({
  nodes,
  selectedIds,
  viewport,
  viewportWidth,
  alignMenuOpen,
  onCloseAlignMenu,
  onJoinChat,
  onGroup,
  onCreateTimeline,
  onDownload,
  downloadDisabled,
  canCreateTimeline,
  canCollapse,
  canExpand,
  onCollapse,
  onExpand,
  onAlign,
  onDistribute,
  onNormalizeSize,
}: {
  nodes: CanvasNode[];
  selectedIds: string[];
  viewport: { x: number; y: number; zoom: number };
  viewportWidth: number;
  alignMenuOpen: boolean;
  onCloseAlignMenu: () => void;
  onJoinChat: () => void;
  onGroup: () => void;
  onCreateTimeline: () => void;
  onDownload: () => void;
  downloadDisabled: boolean;
  canCreateTimeline: boolean;
  canCollapse: boolean;
  canExpand: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  onAlign: (axis: AlignmentAxis) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onNormalizeSize: () => void;
}) {
  const transientKey = useCanvasTransientStore((state) =>
    selectedIds.length > 1
      ? selectedIds
          .map((nodeId) => {
            const geometry = state.geometryByNodeId[nodeId];
            return geometry
              ? `${nodeId}:${geometry.x ?? ''}:${geometry.y ?? ''}:${
                  geometry.width ?? ''
                }:${geometry.height ?? ''}`
              : `${nodeId}:`;
          })
          .join('|')
      : '',
  );
  if (selectedIds.length < 2) return null;

  const transientGeometry = transientKey
    ? useCanvasTransientStore.getState().geometryByNodeId
    : undefined;
  const bounds = selectionBounds(nodes, selectedIds, transientGeometry);
  if (!bounds) return null;
  const screenBounds = {
    centerX:
      (bounds.left + bounds.width / 2) * viewport.zoom + viewport.x,
    top: bounds.top * viewport.zoom + viewport.y,
  };

  return (
    <>
      <CanvasSelectionIsland
        bounds={screenBounds}
        viewportWidth={viewportWidth}
        onJoinChat={onJoinChat}
        onGroup={onGroup}
        onCreateTimeline={onCreateTimeline}
        onDownload={onDownload}
        downloadDisabled={downloadDisabled}
        canCollapse={canCollapse}
        canExpand={canExpand}
        onCollapse={onCollapse}
        onExpand={onExpand}
        canCreateTimeline={canCreateTimeline}
      />
      {alignMenuOpen && (
        <CanvasAlignmentMenu
          left={screenBounds.centerX}
          top={screenBounds.top - 52}
          count={selectedIds.length}
          onAlign={onAlign}
          onDistribute={onDistribute}
          onNormalizeSize={onNormalizeSize}
          onClose={onCloseAlignMenu}
        />
      )}
    </>
  );
}
