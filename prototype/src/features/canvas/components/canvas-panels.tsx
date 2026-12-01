'use client';

import {
  AudioLines,
  Box,
  ChevronRight,
  Download,
  FileJson,
  Focus,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  GitBranch,
  ListFilter,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Composer } from '@/components/composer/composer';
import type { RichEditorMentionItem } from '@/components/composer/rich-composer-editor';
import type {
  AssetFolder,
  AssetItem,
  CanvasDocument,
  CanvasStructureColor,
  ChatAttachment,
  ChatContextRef,
  Conversation,
  ToolApprovalMode,
} from '@/lib/types';
import { useSettingsStore } from '@/features/settings/settings-store';
import { AgentTeamAction } from '@/features/plugins/agent-team-action';
import { ChatJobsAction } from '@/features/chat/chat-jobs-action';
import { ChatSubagentsAction } from '@/features/chat/chat-subagents-action';
import { AgentPresetLabel } from '@/features/chat/agent-preset-label';
import { ChatTrajectoryView } from '@/features/chat/chat-trajectory-view';
import { ChatUsageMeter } from '@/features/chat/chat-usage-meter';
import {
  assetFolderBreadcrumbs,
  assetFolderChildren,
  normalizeAssetFolderPath,
} from '@/features/assets/asset-folder-model';
import {
  commentBounds,
  DEFAULT_COMMENT_COLOR,
  normalizeStructureColor,
} from '../canvas-structure-geometry';

export function CanvasToolButton({
  title,
  icon,
  active,
  onClick,
}: {
  title: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`grid size-10 place-items-center rounded-full border transition-all active:scale-[.92] ${
        active
          ? 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/15 dark:bg-white/10 dark:text-white'
          : 'border-transparent text-zinc-500 hover:border-zinc-200 hover:bg-black/5 hover:text-zinc-900 dark:hover:border-white/10 dark:hover:bg-white/[.06] dark:hover:text-white'
      }`}
    >
      {icon}
    </button>
  );
}

const minimapWidth = 200;
const minimapMaxHeight = 150;
const minimapInset = 10;
const minimapWorldPadding = 200;

const minimapNodeColors: Partial<Record<CanvasDocument['nodes'][number]['type'], string>> = {
  text: 'rgb(16, 185, 129)',
  'image-input': 'rgb(59, 130, 246)',
  'video-input': 'rgb(139, 92, 246)',
  'audio-input': 'rgb(245, 158, 11)',
  'image-gen': 'rgb(236, 72, 153)',
  'video-gen': 'rgb(139, 92, 246)',
  'audio-gen': 'rgb(245, 158, 11)',
  'named-route-decl': 'rgb(161, 161, 170)',
  'named-route-ref': 'rgb(161, 161, 170)',
};

function minimapStructureColor(
  color: CanvasStructureColor | string | undefined,
  fallback: { hex: string; a: number },
) {
  const normalized = normalizeStructureColor(color, fallback);
  const raw = normalized.hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(raw)) return 'rgba(99, 102, 241, 0.18)';
  return `rgba(${Number.parseInt(raw.slice(0, 2), 16)}, ${Number.parseInt(
    raw.slice(2, 4),
    16,
  )}, ${Number.parseInt(raw.slice(4, 6), 16)}, 0.18)`;
}

function minimapStructureBounds(document: CanvasDocument) {
  return (document.comments ?? []).map((comment) =>
      commentBounds(comment, document.nodes),
    );
}

function minimapGeometry(document: CanvasDocument) {
  const bounds = [
    ...document.nodes.map((node) => ({
      left: node.x,
      top: node.y,
      width: node.width,
      height: node.height,
    })),
    ...minimapStructureBounds(document),
  ];
  if (bounds.length === 0) return null;
  const minX = Math.min(...bounds.map((item) => item.left)) - minimapWorldPadding;
  const minY = Math.min(...bounds.map((item) => item.top)) - minimapWorldPadding;
  const maxX =
    Math.max(...bounds.map((item) => item.left + item.width)) +
    minimapWorldPadding;
  const maxY =
    Math.max(...bounds.map((item) => item.top + item.height)) +
    minimapWorldPadding;
  const width = maxX - minX;
  const height = maxY - minY;
  const scale = Math.min(
    (minimapWidth - minimapInset * 2) / width,
    (minimapMaxHeight - minimapInset * 2) / height,
  );
  return {
    minX,
    minY,
    maxX,
    maxY,
    scale,
    height: Math.max(
      40,
      Math.min(minimapMaxHeight, Math.round(height * scale + minimapInset * 2)),
    ),
  };
}

function minimapPoint(
  x: number,
  y: number,
  bounds: NonNullable<ReturnType<typeof minimapGeometry>>,
) {
  return {
    x: (x - bounds.minX) * bounds.scale + minimapInset,
    y: (y - bounds.minY) * bounds.scale + minimapInset,
  };
}

export function Minimap({
  document,
  surfaceRef,
  onViewportChange,
}: {
  document: CanvasDocument;
  surfaceRef?: RefObject<HTMLDivElement | null>;
  onViewportChange?: (viewport: CanvasDocument['viewport']) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);
  const geometry = minimapGeometry(document);

  const moveViewport = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const surface = surfaceRef?.current;
    if (!canvas || !surface || !onViewportChange || !geometry) return;
    const bounds = canvas.getBoundingClientRect();
    const surfaceBounds = surface.getBoundingClientRect();
    const worldX =
      (clientX - bounds.left - minimapInset) / geometry.scale + geometry.minX;
    const worldY =
      (clientY - bounds.top - minimapInset) / geometry.scale + geometry.minY;
    const zoom = document.viewport.zoom;
    onViewportChange({
      ...document.viewport,
      x: -(worldX * zoom - surfaceBounds.width / 2),
      y: -(worldY * zoom - surfaceBounds.height / 2),
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !geometry) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = minimapWidth * ratio;
    canvas.height = geometry.height * ratio;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    context.clearRect(0, 0, minimapWidth, geometry.height);
    context.fillStyle = 'rgba(9, 9, 11, 0.88)';
    context.fillRect(0, 0, minimapWidth, geometry.height);

    for (const comment of document.comments ?? []) {
      const bounds = commentBounds(comment, document.nodes);
      const point = minimapPoint(bounds.left, bounds.top, geometry);
      context.fillStyle = minimapStructureColor(
        comment.color,
        DEFAULT_COMMENT_COLOR,
      );
      context.fillRect(
        point.x,
        point.y,
        Math.max(1, bounds.width * geometry.scale),
        Math.max(1, bounds.height * geometry.scale),
      );
    }

    for (const node of document.nodes) {
      const point = minimapPoint(node.x, node.y, geometry);
      context.fillStyle =
        minimapNodeColors[node.type] ?? 'rgb(161, 161, 170)';
      context.globalAlpha = 0.85;
      context.fillRect(
        point.x,
        point.y,
        Math.max(2, node.width * geometry.scale),
        Math.max(2, node.height * geometry.scale),
      );
    }
    context.globalAlpha = 1;

    const surface = surfaceRef?.current;
    if (!surface) return;
    const surfaceBounds = surface.getBoundingClientRect();
    const zoom = document.viewport.zoom;
    const viewport = minimapPoint(
      -document.viewport.x / zoom,
      -document.viewport.y / zoom,
      geometry,
    );
    const viewportWidth = Math.max(
      4,
      (surfaceBounds.width / zoom) * geometry.scale,
    );
    const viewportHeight = Math.max(
      4,
      (surfaceBounds.height / zoom) * geometry.scale,
    );
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.beginPath();
    context.rect(0, 0, minimapWidth, geometry.height);
    context.rect(viewport.x, viewport.y, viewportWidth, viewportHeight);
    context.fill('evenodd');
    context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    context.lineWidth = 1.5;
    context.strokeRect(viewport.x, viewport.y, viewportWidth, viewportHeight);
  }, [document, geometry, surfaceRef]);

  if (!geometry) {
    return (
      <div
        className="overflow-hidden rounded-lg border border-zinc-300 shadow-lg shadow-zinc-400/20 dark:border-white/10 dark:shadow-black/30"
        style={{ width: minimapWidth, height: minimapMaxHeight }}
      >
        <div className="uw-minimap-surface relative h-full w-full overflow-hidden">
          <div className="absolute inset-0 uw-minimap-grid opacity-60" />
          <div className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 rounded border border-white/[.08]" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative overflow-hidden rounded-lg border border-zinc-300 shadow-lg shadow-zinc-400/20 dark:border-white/10 dark:shadow-black/30"
      style={{
        width: minimapWidth,
        height: geometry.height,
        cursor: draggingRef.current ? 'grabbing' : 'crosshair',
        touchAction: 'none',
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        draggingRef.current = true;
        moveViewport(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) return;
        event.stopPropagation();
        moveViewport(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        draggingRef.current = false;
      }}
      onPointerLeave={() => {
        draggingRef.current = false;
      }}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="画布迷你地图"
      />
    </div>
  );
}

export function AssetPanel({
  assets,
  folders,
  onAdd,
  onClose,
  onUpdateAsset,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveAssets,
  onUpdateFolderTags,
  onTrashAsset,
  onDownloadAsset,
  onRestoreAsset,
  onPurgeAsset,
  onEmptyTrash,
  onSetFolderCover,
  selectionMode = false,
  onSelectAsset,
  onFocusAsset,
  onImportWorkflowAsset,
}: {
  assets: AssetItem[];
  folders: AssetFolder[];
  onAdd: (file: File, folderPath: string) => void;
  onClose: () => void;
  onUpdateAsset: (id: string, patch: Partial<AssetItem>) => void;
  onCreateFolder: (name: string, parentPath: string) => void;
  onRenameFolder: (path: string, name: string) => void;
  onDeleteFolder: (path: string) => void;
  onMoveAssets: (ids: string[], folderPath: string) => void;
  onUpdateFolderTags: (path: string, tags: string[]) => void;
  onTrashAsset: (id: string) => void;
  onDownloadAsset: (asset: AssetItem) => void;
  onRestoreAsset: (id: string) => void;
  onPurgeAsset: (id: string) => void;
  onEmptyTrash: () => void;
  onSetFolderCover: (path: string, assetId: string) => void;
  selectionMode?: boolean;
  onSelectAsset?: (asset: AssetItem) => void;
  onFocusAsset?: (asset: AssetItem) => void;
  onImportWorkflowAsset?: (asset: AssetItem) => void;
}) {
  const assetFill = useSettingsStore((state) => state.assetFill);
  const groupByDate = useSettingsStore((state) => state.assetGroupByDate);
  const [tab, setTab] = useState<'assets' | 'workflow'>('assets');
  const [kind, setKind] = useState('全部');
  const [search, setSearch] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [sortMode, setSortMode] = useState<'newest' | 'oldest' | 'name' | 'size'>(
    'newest',
  );
  const [scale, setScale] = useState(100);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentFolderPath, setCurrentFolderPath] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [trashMode, setTrashMode] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedFolderPaths, setSelectedFolderPaths] = useState<Set<string>>(
    () => new Set(),
  );
  const tags = Array.from(
    new Set([
      ...assets.flatMap((asset) => asset.tags ?? []),
      ...folders.flatMap((folder) => folder.tags ?? []),
    ]),
  ).sort();
  const normalizedSearch = search.trim().toLowerCase();
  const normalizedFolderPath = normalizeAssetFolderPath(currentFolderPath);
  const breadcrumbs = assetFolderBreadcrumbs(normalizedFolderPath);
  const visibleFolders = trashMode
    ? []
    : assetFolderChildren(folders, normalizedFolderPath).filter((folder) => {
    const matchesSearch =
      !normalizedSearch ||
      folder.name.toLowerCase().includes(normalizedSearch) ||
      (folder.tags ?? []).some((tag) =>
        tag.toLowerCase().includes(normalizedSearch),
      );
    const matchesTag =
      !tagFilter || (folder.tags ?? []).includes(tagFilter);
    return matchesSearch && matchesTag;
  });
  const filteredAssets = assets
    .filter((asset) => {
    const kindMatches =
      kind === '全部' ||
      (kind === '图片' && asset.kind === 'image') ||
      (kind === '视频' && asset.kind === 'video') ||
      (kind === '音频' && asset.kind === 'audio') ||
      (kind === '3D' && asset.kind === '3d');
      const searchMatches =
        !normalizedSearch ||
        asset.name.toLowerCase().includes(normalizedSearch) ||
        (asset.tags ?? []).some((tag) =>
          tag.toLowerCase().includes(normalizedSearch),
        );
      const tabMatches =
        tab === 'assets' ? !asset.workflowId : Boolean(asset.workflowId);
      const folderMatches =
        normalizeAssetFolderPath(asset.folderPath ?? '') ===
        normalizedFolderPath;
      const trashMatches = trashMode
        ? Boolean(asset.trashedAt)
        : !asset.trashedAt;
      return (
        kindMatches &&
        searchMatches &&
        tabMatches &&
        trashMatches &&
        folderMatches &&
        (!favoriteOnly || asset.favorite) &&
        (showHidden || !asset.hidden) &&
        (!tagFilter || (asset.tags ?? []).includes(tagFilter))
      );
    })
    .sort((left, right) => {
      if (sortMode === 'oldest') return left.createdAt - right.createdAt;
      if (sortMode === 'name') return left.name.localeCompare(right.name);
      if (sortMode === 'size') return right.size - left.size;
      return right.createdAt - left.createdAt;
    });
  const groupedAssets = groupByDate
    ? Array.from(
        filteredAssets.reduce((groups, asset) => {
          const label = new Date(asset.createdAt).toLocaleDateString();
          groups.set(label, [...(groups.get(label) ?? []), asset]);
          return groups;
        }, new Map<string, AssetItem[]>()),
      )
    : [['全部资产', filteredAssets] as const];
  const cardWidth =
    scale <= 55 ? 'grid-cols-3' : scale <= 80 ? 'grid-cols-3' : 'grid-cols-2';
  const moveDroppedAssets = (
    event: React.DragEvent<HTMLElement>,
    folderPath: string,
  ) => {
    event.preventDefault();
    const payload =
      event.dataTransfer.getData('application/x-uw-assets') ||
      event.dataTransfer.getData('text/plain');
    const ids = payload.split(',').map((id) => id.trim()).filter(Boolean);
    if (ids.length > 0) onMoveAssets(ids, folderPath);
  };
  const toggleAssetSelection = (id: string) => {
    setSelectedAssetIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleFolderSelection = (path: string) => {
    setSelectedFolderPaths((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };
  const clearBulkSelection = () => {
    setSelectedAssetIds(new Set());
    setSelectedFolderPaths(new Set());
  };
  const editBulkTags = (remove: boolean) => {
    const value = window.prompt(
      remove ? '要移除的标签（逗号分隔）' : '要添加的标签（逗号分隔）',
      '',
    );
    if (value === null) return;
    const tags = Array.from(
      new Set(
        value
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    );
    if (tags.length === 0) return;
    selectedAssetIds.forEach((id) => {
      const asset = assets.find((item) => item.id === id);
      if (!asset) return;
      onUpdateAsset(id, {
        tags: remove
          ? (asset.tags ?? []).filter((tag) => !tags.includes(tag))
          : Array.from(new Set([...(asset.tags ?? []), ...tags])),
      });
    });
    selectedFolderPaths.forEach((path) => {
      const folder = folders.find((item) => item.path === path);
      if (!folder) return;
      onUpdateFolderTags(
        path,
        remove
          ? (folder.tags ?? []).filter((tag) => !tags.includes(tag))
          : Array.from(new Set([...(folder.tags ?? []), ...tags])),
      );
    });
  };

  return (
    <aside className="absolute left-[86px] top-[90px] z-[105] flex h-[min(700px,calc(100%-120px))] w-[min(520px,calc(100%-120px))] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1b1b1d]/95">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 px-3 dark:border-white/10">
        <div className="flex items-center gap-1">
          {selectionMode && (
            <span className="rounded-full bg-violet-500/10 px-2 py-1 text-[9px] text-violet-500">
              选择资产
            </span>
          )}
          <TabButton active={tab === 'assets'} onClick={() => setTab('assets')}>
            资产
          </TabButton>
          <TabButton active={tab === 'workflow'} onClick={() => setTab('workflow')}>
            工作流
          </TabButton>
          <button
            type="button"
            aria-label="回收站"
            onClick={() => {
              setTrashMode((current) => !current);
              clearBulkSelection();
            }}
            className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[10px] ${
              trashMode
                ? 'bg-rose-500/10 text-rose-500'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Trash2 size={12} />
            {assets.filter((asset) => asset.trashedAt).length}
          </button>
          <button
            type="button"
            aria-label="多选模式"
            disabled={selectionMode}
            onClick={() => {
              setBulkMode((current) => {
                if (current) clearBulkSelection();
                return !current;
              });
            }}
            className={`rounded-md px-2 py-1.5 text-xs disabled:opacity-40 ${
              bulkMode
                ? 'bg-violet-500/10 text-violet-500'
                : 'text-zinc-500'
            }`}
          >
            {bulkMode ? '退出多选' : '选择'}
          </button>
        </div>
        <div className="flex gap-1">
          <IconButton title="设置">
            <Settings2 size={14} />
          </IconButton>
          <IconButton title="关闭资产面板" onClick={onClose}>
            <X size={14} />
          </IconButton>
        </div>
      </div>
      {bulkMode && (
        <div className="flex min-h-10 items-center gap-2 border-b border-zinc-200 px-3 py-1.5 text-[10px] dark:border-white/10">
          <span className="text-zinc-500">
            已选 {selectedAssetIds.size + selectedFolderPaths.size} 项
          </span>
          <button
            type="button"
            disabled={selectedAssetIds.size + selectedFolderPaths.size === 0}
            onClick={() => editBulkTags(false)}
            className="rounded-md bg-violet-500/10 px-2 py-1 text-violet-500 disabled:opacity-40"
          >
            添加标签
          </button>
          <button
            type="button"
            disabled={selectedAssetIds.size + selectedFolderPaths.size === 0}
            onClick={() => editBulkTags(true)}
            className="rounded-md px-2 py-1 text-zinc-500 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          >
            移除标签
          </button>
        </div>
      )}
      {trashMode && (
        <div className="flex min-h-10 items-center gap-2 border-b border-zinc-200 px-3 py-1.5 text-[10px] dark:border-white/10">
          <span className="text-zinc-500">
            回收站 {filteredAssets.length} 项
          </span>
          <button
            type="button"
            disabled={filteredAssets.length === 0}
            onClick={() => {
              if (window.confirm('永久清除回收站中的全部资产？')) {
                onEmptyTrash();
              }
            }}
            className="ml-auto rounded-md px-2 py-1 text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
          >
            清空回收站
          </button>
        </div>
      )}
      <div className="flex items-center gap-1 border-b border-zinc-200 px-3 py-2 dark:border-white/10">
        <button
          type="button"
          aria-label="返回资产根目录"
          onClick={() => setCurrentFolderPath('')}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => moveDroppedAssets(event, '')}
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
            normalizedFolderPath
              ? 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]'
              : 'bg-black/5 dark:bg-white/[.07]'
          }`}
        >
          <FolderOpen size={13} />
          资产
        </button>
        {breadcrumbs.map((item, index) => (
          <div key={item.path} className="flex min-w-0 items-center gap-1">
            <ChevronRight size={12} className="shrink-0 text-zinc-400" />
            <button
              type="button"
              aria-label={`打开文件夹 ${item.label}`}
              onClick={() => setCurrentFolderPath(item.path)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => moveDroppedAssets(event, item.path)}
              className={`max-w-24 truncate rounded-lg px-1.5 py-1.5 text-xs ${
                index === breadcrumbs.length - 1
                  ? 'bg-black/5 text-zinc-800 dark:bg-white/[.07] dark:text-zinc-100'
                  : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]'
              }`}
            >
              {item.label}
            </button>
          </div>
        ))}
        <button
          type="button"
          aria-label="新建文件夹"
          onClick={() => {
            const name = window.prompt('文件夹名称', '');
            if (name?.trim()) onCreateFolder(name, normalizedFolderPath);
          }}
          className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 hover:text-amber-500 dark:hover:bg-white/[.06]"
        >
          <FolderPlus size={14} />
        </button>
        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]">
          <Plus size={13} />
          添加资源
          <input
            type="file"
            accept="image/*,video/*,audio/*,.glb,.gltf,.obj,.fbx"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onAdd(file, normalizedFolderPath);
              event.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          aria-label="只看收藏"
          onClick={() => setFavoriteOnly((current) => !current)}
          className={`grid size-8 place-items-center rounded-lg ${
            favoriteOnly
              ? 'bg-amber-500/15 text-amber-500'
              : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]'
          }`}
        >
          <Star size={13} fill={favoriteOnly ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          aria-label="显示隐藏资产"
          onClick={() => setShowHidden((current) => !current)}
          className={`rounded-lg px-2 py-1.5 text-[10px] ${
            showHidden
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
              : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]'
          }`}
        >
          {showHidden ? '含隐藏' : '隐藏项'}
        </button>
      </div>
      <div className="flex gap-1 border-b border-zinc-200 px-3 py-2 dark:border-white/10">
        {['全部', '图片', '视频', '音频', '3D'].map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setKind(item)}
            className={`rounded-md px-2 py-1 text-[11px] ${
              kind === item
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {visibleFolders.length === 0 && filteredAssets.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Package size={28} className="text-zinc-300 dark:text-zinc-600" />
            <p className="mt-3 text-xs text-zinc-500">
              暂无 {kind === '全部' ? '资产' : kind} 资产
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleFolders.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {visibleFolders.map((folder) => (
                  <div
                    key={folder.path}
                    className={`group relative rounded-xl border p-2.5 ${
                      selectedFolderPaths.has(folder.path)
                        ? 'border-violet-500 bg-violet-500/[.07]'
                        : 'border-zinc-200 bg-zinc-50/70 dark:border-white/10 dark:bg-white/[.035]'
                    }`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) =>
                      moveDroppedAssets(event, folder.path)
                    }
                  >
                    <button
                      type="button"
                      aria-label={`打开文件夹 ${folder.name}`}
                      onClick={() =>
                        bulkMode
                          ? toggleFolderSelection(folder.path)
                          : setCurrentFolderPath(folder.path)
                      }
                      className="flex min-w-0 items-center gap-2 pr-16 text-left"
                    >
                      <span
                        className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-amber-500/10 text-amber-500"
                        data-folder-cover-revision={folder.coverRevision ?? 0}
                      >
                        {folder.coverAssetId &&
                        assets.find(
                          (asset) => asset.id === folder.coverAssetId,
                        ) ? (
                          <img
                            src={
                              assets.find(
                                (asset) => asset.id === folder.coverAssetId,
                              )!.dataUrl
                            }
                            alt={`${folder.name} 封面`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Folder
                            size={17}
                            fill="currentColor"
                            fillOpacity={0.16}
                          />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">
                          {folder.name}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-zinc-400">
                          {
                            folders.filter(
                              (item) => item.parentPath === folder.path,
                            ).length
                          }{' '}
                          个子文件夹 ·{' '}
                          {
                            assets.filter(
                              (asset) =>
                                normalizeAssetFolderPath(
                                  asset.folderPath ?? '',
                                ) === folder.path,
                            ).length
                          }{' '}
                          个资产
                        </span>
                      </span>
                    </button>
                    <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        aria-label={`编辑文件夹标签 ${folder.name}`}
                        onClick={() => {
                          const value = window.prompt(
                            '文件夹标签（逗号分隔）',
                            (folder.tags ?? []).join(', '),
                          );
                          if (value === null) return;
                          onUpdateFolderTags(
                            folder.path,
                            value
                              .split(/[,，]/)
                              .map((tag) => tag.trim())
                              .filter(Boolean),
                          );
                        }}
                        className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white hover:text-zinc-700 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Tag size={10} />
                      </button>
                      <button
                        type="button"
                        aria-label={`重命名文件夹 ${folder.name}`}
                        onClick={() => {
                          const name = window.prompt(
                            '新的文件夹名称',
                            folder.name,
                          );
                          if (name?.trim() && name.trim() !== folder.name) {
                            onRenameFolder(folder.path, name);
                          }
                        }}
                        className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-white hover:text-zinc-700 dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Pencil size={10} />
                      </button>
                      <button
                        type="button"
                        aria-label={`删除文件夹 ${folder.name}`}
                        onClick={() => {
                          if (
                            window.confirm(
                              `删除文件夹「${folder.name}」？其中资产会移回上级文件夹。`,
                            )
                          ) {
                            onDeleteFolder(folder.path);
                          }
                        }}
                        className="grid size-6 place-items-center rounded text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {groupedAssets.map(([label, group]) => (
              <section key={label}>
                {groupByDate ? (
                  <div className="mb-2 flex items-center gap-2 text-[10px] font-medium text-zinc-500">
                    <span>{label}</span>
                    <span className="text-zinc-400">{group.length}</span>
                  </div>
                ) : null}
                <div className={`grid ${cardWidth} gap-2`}>
                  {group.map((asset) => (
                    <div
                      key={asset.id}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData(
                          'application/x-uw-assets',
                          asset.id,
                        );
                        event.dataTransfer.setData('text/plain', asset.id);
                      }}
                      className={`relative ${
                        bulkMode && selectedAssetIds.has(asset.id)
                          ? 'rounded-lg ring-2 ring-violet-500'
                          : selectionMode
                          ? 'rounded-lg ring-1 ring-violet-500/30 hover:ring-violet-500/70'
                          : ''
                      } ${asset.hidden ? 'opacity-45' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (bulkMode) {
                            toggleAssetSelection(asset.id);
                          } else if (asset.kind === 'workflow') {
                            onImportWorkflowAsset?.(asset);
                          } else {
                            onSelectAsset?.(asset);
                          }
                        }}
                        className="block w-full text-left"
                      >
                        <AssetCard asset={asset} fill={assetFill} />
                      </button>
                      <button
                        type="button"
                        aria-label={`${asset.favorite ? '取消收藏' : '收藏'} ${asset.name}`}
                        onClick={() =>
                          onUpdateAsset(asset.id, {
                            favorite: !asset.favorite,
                          })
                        }
                        className={`absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/55 backdrop-blur ${
                          asset.favorite ? 'text-amber-400' : 'text-white/70'
                        }`}
                      >
                        <Star
                          size={12}
                          fill={asset.favorite ? 'currentColor' : 'none'}
                        />
                      </button>
                      <button
                        type="button"
                        aria-label={`编辑标签 ${asset.name}`}
                        onClick={() => {
                          const value = window.prompt(
                            '资产标签（逗号分隔）',
                            (asset.tags ?? []).join(', '),
                          );
                          if (value === null) return;
                          onUpdateAsset(asset.id, {
                            tags: Array.from(
                              new Set(
                                value
                                  .split(/[,，]/)
                                  .map((tag) => tag.trim())
                                  .filter(Boolean),
                              ),
                            ),
                          });
                        }}
                        className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-white"
                      >
                        <Tag size={11} />
                      </button>
                      {!trashMode &&
                      Boolean(normalizedFolderPath) &&
                      asset.kind === 'image' ? (
                        <button
                          type="button"
                          aria-label={`设置文件夹封面 ${asset.name}`}
                          onClick={() =>
                            onSetFolderCover(normalizedFolderPath, asset.id)
                          }
                          className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-amber-400"
                        >
                          <Folder size={11} />
                        </button>
                      ) : null}
                      {!trashMode && asset.sourceNodeId && onFocusAsset ? (
                        <button
                          type="button"
                          aria-label={`聚焦资产节点 ${asset.name}`}
                          onClick={() => onFocusAsset(asset)}
                          className="absolute bottom-1.5 left-9 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-emerald-400"
                        >
                          <Focus size={11} />
                        </button>
                      ) : null}
                      {trashMode ? (
                        <>
                          <button
                            type="button"
                            aria-label={`恢复资产 ${asset.name}`}
                            onClick={() => onRestoreAsset(asset.id)}
                            className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-emerald-400"
                          >
                            <RotateCcw size={11} />
                          </button>
                          <button
                            type="button"
                            aria-label={`永久删除资产 ${asset.name}`}
                            onClick={() => onPurgeAsset(asset.id)}
                            className="absolute bottom-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-rose-400"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={`下载资产 ${asset.name}`}
                            onClick={() => onDownloadAsset(asset)}
                            className="absolute bottom-1.5 right-9 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-emerald-400"
                          >
                            <Download size={11} />
                          </button>
                          <button
                            type="button"
                            aria-label={`移到回收站 ${asset.name}`}
                            onClick={() => onTrashAsset(asset.id)}
                            className="absolute bottom-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white/70 backdrop-blur hover:text-rose-400"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
      {filtersOpen && (
        <div className="border-t border-zinc-200 bg-zinc-50/90 px-3 py-2 dark:border-white/10 dark:bg-white/[.025]">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[10px] text-zinc-500">
              排序
              <select
                value={sortMode}
                onChange={(event) =>
                  setSortMode(event.target.value as typeof sortMode)
                }
                className="mt-1 h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-700 dark:border-white/10 dark:bg-[#1b1b1d] dark:text-zinc-200"
              >
                <option value="newest">最新优先</option>
                <option value="oldest">最早优先</option>
                <option value="name">名称</option>
                <option value="size">文件大小</option>
              </select>
            </label>
            <label className="text-[10px] text-zinc-500">
              标签
              <select
                value={tagFilter}
                onChange={(event) => setTagFilter(event.target.value)}
                className="mt-1 h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-700 dark:border-white/10 dark:bg-[#1b1b1d] dark:text-zinc-200"
              >
                <option value="">全部标签</option>
                {tags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-2 flex items-center gap-2 text-[10px] text-zinc-500">
            缩略图大小
            <input
              type="range"
              min={40}
              max={100}
              value={scale}
              onChange={(event) => setScale(Number(event.target.value))}
              className="min-w-0 flex-1 accent-zinc-900 dark:accent-white"
            />
            <span className="w-8 text-right">{scale}%</span>
          </label>
        </div>
      )}
      <div className="flex items-center gap-1.5 border-t border-zinc-200 p-2.5 dark:border-white/10">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-zinc-200 px-2 text-zinc-400 dark:border-white/10">
          <Search size={13} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索资产..."
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-zinc-700 outline-none dark:text-zinc-200"
          />
        </label>
        <IconButton
          title="筛选"
          onClick={() => setFiltersOpen((current) => !current)}
        >
          <ListFilter size={14} />
        </IconButton>
      </div>
    </aside>
  );
}

export function ProjectPanel({
  documentName,
  onClose,
  onCreate,
  onLoad,
  onRestore,
  onBrowse,
}: {
  documentName: string;
  onClose: () => void;
  onCreate: () => void;
  onLoad: () => void;
  onRestore: () => void;
  onBrowse: () => void;
}) {
  return (
    <div className="absolute left-[98px] top-[45%] z-[110] w-[220px] -translate-y-1/2 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]">
      <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
        {documentName}
      </div>
      <MenuAction icon={<Plus size={14} />} onClick={onCreate}>
        创建工程
      </MenuAction>
      <MenuAction icon={<FolderOpen size={14} />} onClick={onLoad}>
        加载工程
      </MenuAction>
      <MenuAction icon={<RotateCcw size={14} />} onClick={onRestore}>
        恢复备份
      </MenuAction>
      <MenuAction icon={<FolderTree size={14} />} onClick={onBrowse}>
        浏览项目文件
      </MenuAction>
      <MenuAction icon={<X size={14} />} onClick={onClose} muted>
        关闭
      </MenuAction>
    </div>
  );
}

export function SavePanel({
  onSave,
  onSaveAll,
  onExport,
  onClose,
}: {
  onSave: () => void;
  onSaveAll: () => void;
  onExport: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute left-[98px] top-[56%] z-[110] w-[210px] -translate-y-1/2 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]">
      <MenuAction icon={<Save size={14} />} onClick={onSave}>
        保存工程
      </MenuAction>
      <MenuAction icon={<Download size={14} />} onClick={onSaveAll}>
        保存所有标签
      </MenuAction>
      <MenuAction icon={<FileJson size={14} />} onClick={onExport}>
        导出 JSON
      </MenuAction>
      <MenuAction icon={<X size={14} />} onClick={onClose} muted>
        关闭
      </MenuAction>
    </div>
  );
}

export function CopilotPanel({
  document,
  chatDraft,
  onChatDraft,
  onSend,
  sending,
  onCancel,
  historyOpen,
  onHistory,
  onClose,
  conversation,
  conversations,
  contextRefs,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onBranchConversation,
  onAddCanvasContext,
  onLocateCanvasContext,
  onRemoveCanvasContext,
  attachments,
  onAttachFile,
  onRemoveAttachment,
  mentionItems,
  onMentionSelect,
  toolApprovalMode,
  autoReviewEnabled,
  onToggleApprovalMode,
  projectId,
  onOpenSkills,
}: {
  document: CanvasDocument;
  chatDraft: string;
  onChatDraft: (value: string) => void;
  onSend: () => void;
  sending: boolean;
  onCancel: () => void;
  historyOpen: boolean;
  onHistory: () => void;
  onClose: () => void;
  conversation: Conversation | undefined;
  conversations: Conversation[];
  contextRefs: ChatContextRef[];
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onBranchConversation: (id: string) => void;
  onAddCanvasContext: () => void;
  onLocateCanvasContext: (nodeId: string) => void;
  onRemoveCanvasContext: (nodeId: string) => void;
  attachments: ChatAttachment[];
  onAttachFile: (file: File) => void;
  onRemoveAttachment: (id: string) => void;
  mentionItems: RichEditorMentionItem[];
  onMentionSelect: (item: RichEditorMentionItem) => void;
  toolApprovalMode: ToolApprovalMode;
  autoReviewEnabled: boolean;
  onToggleApprovalMode: () => void;
  projectId?: string;
  onOpenSkills: () => void;
}) {
  const [chatView, setChatView] = useState<'chat' | 'trajectory'>('chat');
  return (
    <aside className="absolute right-4 top-[102px] z-[105] flex h-[min(550px,calc(100%-150px))] w-[min(598px,calc(100%-120px))] overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1b1b1d]/95">
      {historyOpen && (
        <div className="flex w-[190px] shrink-0 flex-col border-r border-zinc-200 bg-zinc-50/90 dark:border-white/10 dark:bg-white/[.025]">
          <div className="flex h-12 items-center justify-between border-b border-zinc-200 px-3 dark:border-white/10">
            <span className="text-xs font-medium">历史对话</span>
            <IconButton title="关闭历史对话" onClick={onHistory}>
              <X size={13} />
            </IconButton>
          </div>
          <div className="p-2">
            <button
              type="button"
              onClick={onNewConversation}
              className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-xs text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
            >
              <Plus size={13} />
              新建对话
            </button>
          </div>
          {conversations.length === 0 ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 text-center text-[11px] text-zinc-400">
              暂无历史对话
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {conversations.map((item) => (
                <div
                  key={item.id}
                  className={`group flex items-center rounded-lg ${
                    item.id === conversation?.id
                      ? 'bg-black/[.06] dark:bg-white/[.08]'
                      : 'hover:bg-black/[.035] dark:hover:bg-white/[.05]'
                  }`}
                >
                  <button
                    type="button"
                    title="创建对话分支"
                    aria-label={`创建对话分支 ${item.title}`}
                    onClick={() => onBranchConversation(item.id)}
                    className="mr-0.5 grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 hover:bg-black/5 hover:text-zinc-700 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                  >
                    <GitBranch size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectConversation(item.id)}
                    className="flex h-8 min-w-0 flex-1 items-center px-2 text-left text-[11px] text-zinc-500 dark:text-zinc-400"
                  >
                    <span className="truncate">{item.title}</span>
                  </button>
                  <button
                    type="button"
                    title="删除对话"
                    aria-label={`删除对话 ${item.title}`}
                    onClick={() => onDeleteConversation(item.id)}
                    className="mr-1 grid size-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 hover:bg-rose-500/10 hover:text-rose-500 group-hover:opacity-100"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 px-3 dark:border-white/10">
          <img src="/logo_dark.ico" alt="" className="size-6" />
          <span className="min-w-0 truncate text-xs font-semibold">
            {conversation?.title ?? 'Copilot'}
          </span>
          <AgentPresetLabel conversation={conversation} />
          <div className="ml-auto flex items-center gap-1">
            <ChatJobsAction conversationId={conversation?.id} />
            <ChatSubagentsAction conversationId={conversation?.id} />
            <AgentTeamAction conversationId={conversation?.id} />
            {conversation?.contextCheckpoint && (
              <span
                title={`已压缩 ${conversation.contextCheckpoint.compactedMessageCount} 条较早消息`}
                className="rounded-full bg-emerald-500/10 px-2 py-1 text-[9px] text-emerald-500"
              >
                上下文已压缩
              </span>
            )}
            <button
              type="button"
              title={
                toolApprovalMode === 'ask'
                  ? '工具审批：每次询问'
                  : toolApprovalMode === 'review'
                    ? '工具审批：模型自动审查'
                    : autoReviewEnabled
                      ? '工具审批：自动执行（再次切换启用模型审查）'
                      : '工具审批：自动执行'
              }
              aria-label="切换工具审批模式"
              onClick={onToggleApprovalMode}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10px] ${
                toolApprovalMode === 'ask'
                  ? 'text-amber-500 hover:bg-amber-500/10'
                  : toolApprovalMode === 'review'
                    ? 'text-violet-500 hover:bg-violet-500/10'
                    : 'text-emerald-500 hover:bg-emerald-500/10'
              }`}
            >
              {toolApprovalMode === 'ask' ||
              toolApprovalMode === 'review' ? (
                <ShieldCheck size={12} />
              ) : (
                <Zap size={12} />
              )}
              {toolApprovalMode === 'ask'
                ? '审批'
                : toolApprovalMode === 'review'
                  ? '审查'
                  : '自动'}
            </button>
            <button
              type="button"
              title="创建对话分支"
              aria-label="创建当前对话分支"
              onClick={() => conversation && onBranchConversation(conversation.id)}
              className="grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
            >
              <GitBranch size={12} />
            </button>
            <button
              type="button"
              title="重命名"
              aria-label="重命名对话"
              onClick={onRenameConversation}
              className="grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              onClick={onHistory}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10px] text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
            >
              <MessageSquare size={12} />
              历史对话
            </button>
            <IconButton title="关闭" onClick={onClose}>
              <X size={14} />
            </IconButton>
          </div>
        </header>
        <div
          role="tablist"
          aria-label="会话视图"
          className="flex h-8 shrink-0 items-end gap-6 border-b border-zinc-200 px-3 dark:border-white/10"
        >
          {[
            ['chat', '对话'],
            ['trajectory', '轨迹'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={chatView === value}
              onClick={() =>
                setChatView(value as 'chat' | 'trajectory')
              }
              className={`h-7 border-b-2 pb-1 text-xs font-medium ${
                chatView === value
                  ? 'border-sky-500 text-zinc-900 dark:text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
          {chatView === 'trajectory' ? (
            <ChatTrajectoryView conversation={conversation} />
          ) : !conversation || conversation.messages.length === 0 ? (
            <CopilotEmptyState document={document} onChatDraft={onChatDraft} />
          ) : (
            <div className="space-y-3">
              {conversation.messages.map((message) => (
                <div
                  key={message.id}
                  className={`rounded-xl px-3 py-2.5 text-xs leading-5 ${
                    message.role === 'user'
                      ? 'ml-10 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'mr-10 border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[.04] dark:text-zinc-300'
                  }`}
                >
                  {message.content}
                </div>
              ))}
            </div>
          )}
        </div>
        {chatView === 'chat' && (
        <div className="border-t border-zinc-200 p-2 dark:border-white/10">
          <div className="flex items-center px-1 pb-1">
            <ChatUsageMeter conversation={conversation} />
          </div>
          {conversation?.origin === 'subagent' ? (
            <div className="flex min-h-[54px] items-center justify-center rounded-xl border-[.5px] border-zinc-200 bg-zinc-50 px-4 py-2.5 text-center text-xs leading-5 text-zinc-500 dark:border-white/10 dark:bg-white/[.035]">
              一次性子智能体记录，不支持继续发送消息。
            </div>
          ) : (
            <Composer
              compact
              value={chatDraft}
              onChange={onChatDraft}
              onSend={onSend}
              sending={sending}
              onCancel={onCancel}
              placeholder="随心输入"
              contextRefs={contextRefs}
              onAddCanvasContext={onAddCanvasContext}
              onLocateCanvasContext={onLocateCanvasContext}
              onRemoveCanvasContext={onRemoveCanvasContext}
              attachments={attachments}
              onAttachFile={onAttachFile}
              onRemoveAttachment={onRemoveAttachment}
              mentionItems={mentionItems}
              onMentionSelect={onMentionSelect}
              scopeProjectId={projectId}
              onOpenSkills={onOpenSkills}
            />
          )}
        </div>
        )}
      </div>
    </aside>
  );
}

function CopilotEmptyState({
  document,
  onChatDraft,
}: {
  document: CanvasDocument;
  onChatDraft: (value: string) => void;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      <img src="/logo_dark.ico" alt="" className="size-10" />
      <div className="mt-3 text-xs font-medium">Hi!</div>
      <h2 className="mt-1 text-xl font-semibold">今天一起创作点什么？</h2>
      <div className="mt-7 grid w-full max-w-[420px] grid-cols-2 gap-2">
        {[
          ['把我的创作流程做成 Skill', '把发散、整理、生成和复盘做成流程。'],
          ['讲清这个项目的创作思路', '解释主题、画面选择和关键验证点。'],
        ].map(([title, description]) => (
          <button
            key={title}
            type="button"
            onClick={() => onChatDraft(title)}
            className="rounded-xl border border-zinc-200 p-3 text-left hover:bg-black/[.03] dark:border-white/10 dark:hover:bg-white/[.04]"
          >
            <div className="text-xs font-medium">{title}</div>
            <div className="mt-1 text-[10px] leading-4 text-zinc-500">{description}</div>
          </button>
        ))}
      </div>
      <button type="button" className="mt-3 text-[10px] text-zinc-400">
        换一组
      </button>
      <div className="mt-5 rounded-lg bg-black/[.03] px-3 py-2 text-[10px] text-zinc-500 dark:bg-white/[.04]">
        当前画布：{document.name} · {document.nodes.length} 个节点
      </div>
    </div>
  );
}

function AssetCard({
  asset,
  fill,
}: {
  asset: AssetItem;
  fill: boolean;
}) {
  return (
    <article className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[.03]">
      <div className="flex aspect-square items-center justify-center overflow-hidden bg-zinc-100 dark:bg-white/[.04]">
        {asset.kind === 'image' ? (
          <img
            src={asset.dataUrl}
            alt={asset.name}
            className={`h-full w-full ${fill ? 'object-fill' : 'object-cover'}`}
          />
        ) : asset.kind === 'video' ? (
          <video src={asset.dataUrl} muted className="h-full w-full object-cover" />
        ) : asset.kind === 'audio' ? (
          <AudioLines size={22} className="text-cyan-500" />
        ) : asset.kind === 'workflow' ? (
          <GitBranch size={22} className="text-violet-500" />
        ) : (
          <Box size={22} className="text-blue-500" />
        )}
      </div>
      <div className="px-2 py-1.5">
        <div className="truncate text-[10px] font-medium">{asset.name}</div>
        <div className="mt-0.5 text-[9px] text-zinc-400">
          {(asset.size / 1024).toFixed(0)} KB
        </div>
        {asset.tags?.length ? (
          <div className="mt-1 flex gap-1 overflow-hidden">
            {asset.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="truncate rounded bg-black/5 px-1 py-0.5 text-[8px] text-zinc-500 dark:bg-white/10"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-2 py-1.5 text-xs ${
        active ? 'bg-black/5 font-medium dark:bg-white/10' : 'text-zinc-500'
      }`}
    >
      {children}
    </button>
  );
}

function IconButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
    >
      {children}
    </button>
  );
}

function MenuAction({
  icon,
  onClick,
  children,
  muted = false,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06] ${
        muted ? 'text-zinc-500' : ''
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

