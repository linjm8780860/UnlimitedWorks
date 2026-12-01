'use client';

import {
  AudioLines,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CirclePlus,
  Clapperboard,
  Clock,
  Copy,
  Crosshair,
  Film,
  GalleryHorizontalEnd,
  Grid3X3,
  Image as ImageIcon,
  LoaderCircle,
  Lock,
  Monitor,
  Music2,
  PanelTop,
  Play,
  Route,
  Settings2,
  Signpost,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  TriangleAlert,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  audioModels,
  chatModels,
  generalProvider,
  imageModels,
  modelCatalog,
  videoModels,
} from '@/lib/catalog';
import type { ModelConfig } from '@/lib/catalog';
import {
  RichComposerEditor,
  richEditorReferenceKind,
  type RichEditorMentionItem,
  type RichEditorReference,
} from '@/components/composer/rich-composer-editor';
import type {
  AssetItem,
  CanvasImageMarker,
  CanvasNode,
  CanvasNodeType,
} from '@/lib/types';
import { createId } from '@/lib/id';
import { getOrderedCanvasNodeActions } from '../canvas-node-actions';
import { canvasNodeUsesFullBleedBody } from '../domain/canvas-document';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  optimizeCanvasPrompt,
  promptOptimizationTargetForNode,
} from '../canvas-prompt-optimizer';
import {
  audioProviderCapability,
  minimaxAudioOptions,
  mimoStyleOptions,
  normalizeAudioGenerationCapabilities,
} from '../audio-generation-capabilities';
import {
  threeDFormatOptions,
  threeDMeshOptions,
  threeDProviderCapability,
} from '../three-d-generation-capabilities';
import { CanvasCameraPosePanel } from './canvas-camera-pose-panel';
import { CanvasNodeTaskPanel } from './canvas-node-task-panel';
import { CanvasTripoSettings } from './canvas-tripo-settings';
import { CanvasVideoReferenceThumbnail } from './canvas-video-reference-thumbnail';
import {
  CanvasKlingO34KReferenceZones,
  isKlingO34KReferenceLayout,
} from './canvas-kling-o3-reference-zones';
import { CanvasKlingO3PromptDetails } from './canvas-kling-o3-prompt-details';
import { formatVideoTimelineTime } from '../canvas-video-timeline';
import {
  imageRatioOptions,
  imageResolutionOptions,
  normalizeGenerationSelection,
  videoDurationOptions,
  videoRatioOptions,
  videoResolutionOptions,
} from '../generation-capabilities';
import { videoReferenceCapabilities } from '../video-reference-capabilities';
import { Popover } from '@/components/ui/popover';
import { mediaAssetValidation } from '@/lib/media-format';
import { resolveGenerationProvider } from '@/lib/generation-provider';
import {
  KLING_ELEMENT_LIMIT,
  KLING_MULTI_PROMPT_LIMIT,
  klingSupportsMultiShot,
} from '@/lib/kling-video';
import {
  probeDesktopBlenderLiveLink,
  sendDesktopBlenderLiveLinkImage,
} from '@/platform/desktop-bridge';

const iconByType: Record<CanvasNodeType, typeof Terminal> = {
  'image-input': ImageIcon,
  'video-input': Film,
  'video-timeline': GalleryHorizontalEnd,
  'audio-input': AudioLines,
  text: Terminal,
  'image-gen': ImageIcon,
  'video-gen': Clapperboard,
  'audio-gen': AudioLines,
  '3d-gen': Box,
  stage: Clapperboard,
  'named-route-decl': Route,
  'named-route-ref': Signpost,
  filmboard: PanelTop,
};

const textColorByType: Record<CanvasNodeType, string> = {
  'image-input': 'text-emerald-400',
  'video-input': 'text-violet-400',
  'video-timeline': 'text-sky-400',
  'audio-input': 'text-cyan-400',
  text: 'text-emerald-400',
  'image-gen': 'text-violet-400',
  'video-gen': 'text-rose-400',
  'audio-gen': 'text-cyan-400',
  '3d-gen': 'text-blue-400',
  stage: 'text-orange-400',
  'named-route-decl': 'text-indigo-400',
  'named-route-ref': 'text-purple-400',
  filmboard: 'text-amber-400',
};

const selectedRingByType: Record<CanvasNodeType, string> = {
  'image-input': 'ring-blue-500',
  'video-input': 'ring-violet-500',
  'video-timeline': 'ring-zinc-400',
  'audio-input': 'ring-amber-500',
  text: 'ring-emerald-500',
  'image-gen': 'ring-pink-500',
  'video-gen': 'ring-violet-500',
  'audio-gen': 'ring-pink-500',
  '3d-gen': 'ring-cyan-500',
  stage: 'ring-zinc-400',
  'named-route-decl': 'ring-zinc-400',
  'named-route-ref': 'ring-zinc-400',
  filmboard: 'ring-zinc-400',
};

const glowColorByType: Record<CanvasNodeType, string> = {
  'image-input': 'rgba(59,130,246,.26)',
  'video-input': 'rgba(139,92,246,.26)',
  'video-timeline': 'rgba(161,161,170,.2)',
  'audio-input': 'rgba(245,158,11,.26)',
  text: 'rgba(16,185,129,.2)',
  'image-gen': 'rgba(236,72,153,.26)',
  'video-gen': 'rgba(139,92,246,.26)',
  'audio-gen': 'rgba(236,72,153,.26)',
  '3d-gen': 'rgba(6,182,212,.26)',
  stage: 'rgba(161,161,170,.2)',
  'named-route-decl': 'rgba(161,161,170,.2)',
  'named-route-ref': 'rgba(161,161,170,.2)',
  filmboard: 'rgba(161,161,170,.2)',
};

const promptEditorHeightByType: Record<CanvasNodeType, number> = {
  'image-input': 90,
  'video-input': 90,
  'video-timeline': 90,
  'audio-input': 90,
  text: 90,
  'image-gen': 120,
  'video-gen': 80,
  'audio-gen': 120,
  '3d-gen': 160,
  stage: 90,
  'named-route-decl': 90,
  'named-route-ref': 90,
  filmboard: 90,
};

const promptPlaceholderByType: Partial<Record<CanvasNodeType, string>> = {
  text: "Type '/' for commands or ask AI...",
  'image-gen': 'Describe image to generate...',
  'video-gen': '描述你想要生成的视频内容...',
  'audio-gen': '输入歌词，支持 [Verse]、[Chorus] 等结构标签...',
  '3d-gen': '可选：附加文本命令（如 --subdivisionlevel high）...',
};

type GeneratedDockType = 'image-gen' | 'video-gen' | 'audio-gen' | '3d-gen';

const generatedDockLayoutByType: Record<
  GeneratedDockType,
  {
    width: number;
    editorHeight: number;
    frameClassName: string;
  }
> = {
  'image-gen': {
    width: 600,
    editorHeight: 120,
    frameClassName:
      'rounded-xl bg-[#111]/95 text-white shadow-2xl overflow-visible transition-all group',
  },
  'video-gen': {
    width: 620,
    editorHeight: 80,
    frameClassName:
      'rounded-xl bg-[#111]/95 text-white shadow-2xl overflow-visible',
  },
  'audio-gen': {
    width: 480,
    editorHeight: 120,
    frameClassName:
      'rounded-2xl border border-white/10 bg-[#18181b]/95 text-white shadow-[0_25px_50px_-12px_rgba(0,0,0,.5)] overflow-visible',
  },
  '3d-gen': {
    width: 620,
    editorHeight: 160,
    frameClassName:
      'rounded-xl bg-[#111]/95 text-white shadow-2xl overflow-visible transition-all group',
  },
};

function isGeneratedDockType(type: CanvasNodeType): type is GeneratedDockType {
  return type in generatedDockLayoutByType;
}

const generatedDockFooterClassName: Record<GeneratedDockType, string> = {
  'image-gen':
    'flex h-11 items-center justify-between gap-2 overflow-visible rounded-b-2xl border-t border-white/5 bg-black/40 px-3 py-2',
  'video-gen':
    'flex min-h-11 items-center justify-between gap-2 overflow-visible rounded-b-xl border-t border-white/5 bg-black/40 px-3 py-2',
  'audio-gen':
    'flex h-11 min-w-0 items-center justify-between gap-2 overflow-visible border-t border-white/5 bg-black/20 px-3 py-2',
  '3d-gen':
    'flex h-11 items-center justify-between gap-2 overflow-visible rounded-b-2xl border-t border-white/10 bg-black/20 px-3 py-2',
};

function GeneratedDockFooter({
  type,
  children,
}: {
  type: GeneratedDockType;
  children: React.ReactNode;
}) {
  return (
    <div
      data-canvas-node-dock-footer={type}
      className={generatedDockFooterClassName[type]}
    >
      {children}
    </div>
  );
}

export type CanvasNodeCardProps = {
  node: CanvasNode;
  selected: boolean;
  showActions: boolean;
  connecting: boolean;
  canRun: boolean;
  runDisabledReason?: string;
  onHeaderPointerDown: (event: React.PointerEvent) => void;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onRun: () => void;
  onSelect: (additive: boolean) => void;
  onInputPort: () => void;
  onOutputPort: () => void;
  onOutputDragStart: (event: React.PointerEvent) => void;
  onResize: (event: React.PointerEvent, edge: 'right' | 'bottom' | 'corner') => void;
  onAction: (actionId: string) => void;
  promptMentionItems: RichEditorMentionItem[];
  referenceMentionItems: RichEditorMentionItem[];
  onPromptReferenceClick: (sourceNodeId: string, referenceId: string) => void;
  assets: AssetItem[];
  inputAssets: AssetItem[];
  onUploadAsset: (file: File) => void;
  onAddAsset: (asset: AssetItem) => Promise<void>;
  onFocusInputAsset: (assetId: string) => void;
  onRemoveInputAsset: (assetId: string) => void;
  onReplaceInputAsset: (assetId: string, file: File) => void;
};

export function CanvasNodeCard({
  node,
  selected,
  showActions,
  connecting,
  canRun,
  runDisabledReason,
  onHeaderPointerDown,
  onUpdate,
  onRun,
  onSelect,
  onInputPort,
  onOutputPort,
  onOutputDragStart,
  onResize,
  onAction,
  promptMentionItems,
  referenceMentionItems,
  onPromptReferenceClick,
  assets,
  inputAssets,
  onUploadAsset,
  onAddAsset,
  onFocusInputAsset,
  onRemoveInputAsset,
  onReplaceInputAsset,
}: CanvasNodeCardProps) {
  const Icon = iconByType[node.type];
  const [editing, setEditing] = useState(false);
  const additivePointerRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vocalSeparationOpen, setVocalSeparationOpen] = useState(false);
  const [blenderLiveLinkBusy, setBlenderLiveLinkBusy] = useState(false);
  const [actionPanel, setActionPanel] = useState<
    | 'camera-pose'
    | '3d-task-list'
    | 'seedance-task-query'
    | 'audio-task-list'
    | null
  >(null);
  const [optimizingPrompt, setOptimizingPrompt] = useState(false);
  const [videoActionDockHovered, setVideoActionDockHovered] = useState(false);
  const [nodeHovered, setNodeHovered] = useState(false);
  const [nodePortHovered, setNodePortHovered] = useState(false);
  const [dockResizePreview, setDockResizePreview] = useState<{
    width?: number;
    editorHeight?: number;
  } | null>(null);
  const dockResizeRef = useRef<{
    edge: 'right' | 'bottom' | 'corner';
    startX: number;
    startY: number;
    width: number;
    editorHeight: number;
    latestWidth: number;
    latestEditorHeight: number;
  } | null>(null);
  const dockResizeCleanupRef = useRef<(() => void) | null>(null);
  const previousPromptRef = useRef<string | null>(null);
  const promptOptimizationAbortRef = useRef<AbortController | null>(null);
  const pushToast = useShellStore((state) => state.pushToast);
  const islandButtonCount = useSettingsStore((state) => state.islandButtonCount);
  const settingsGlobalBaseUrl = useSettingsStore(
    (state) => state.globalBaseUrl,
  );
  const modelOverrides = useSettingsStore((state) => state.modelOverrides);
  const dockPreference = useSettingsStore(
    (state) => state.dockButtonPreferences[node.type],
  );
  const asset = assets.find((item) => item.id === node.assetId);
  const sendBlenderLiveLink = async () => {
    if (!asset || asset.kind !== 'image') {
      pushToast(
        '请先为图片输入节点上传图片，再发送到 Blender LiveLink。',
        'error',
        'Blender LiveLink',
      );
      return;
    }
    setBlenderLiveLinkBusy(true);
    try {
      const status = await probeDesktopBlenderLiveLink();
      if (!status.available || !status.connected) {
        throw new Error(
          status.error ||
            'Blender LiveLink 宿主未连接，请先在桌面端启动 Blender 连接。',
        );
      }
      await sendDesktopBlenderLiveLinkImage({
        nodeId: node.id,
        dataUrl: asset.dataUrl,
      });
      onUpdate({
        actionModes: {
          ...node.actionModes,
          'blender-livelink': true,
        },
      });
      pushToast(
        '当前图片已发送到 Blender LiveLink。',
        'success',
        'Blender LiveLink',
      );
    } catch (error) {
      onUpdate({
        actionModes: {
          ...node.actionModes,
          'blender-livelink': false,
        },
      });
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        'Blender LiveLink 失败',
      );
    } finally {
      setBlenderLiveLinkBusy(false);
    }
  };
  const orderedNodeActions = getOrderedCanvasNodeActions(
    node.type,
    dockPreference,
  );
  const videoBaseActionIds = new Set([
    'video-quality-enhance',
    'workflow-mode',
    'dreamina-mode',
    'seedance-asset',
  ]);
  const nodeActions =
    node.type === 'video-gen' && asset?.kind !== 'video'
      ? orderedNodeActions.filter((action) =>
          videoBaseActionIds.has(action.id),
        )
      : orderedNodeActions;
  const fullBleedBody = canvasNodeUsesFullBleedBody(node.type);
  const actionsRendered = selected && showActions;
  const actionsVisible =
    actionsRendered &&
    ((nodeHovered && !nodePortHovered) ||
      actionPanel !== null ||
      vocalSeparationOpen);
  const videoActionDockVisible =
    node.type !== 'video-gen' || videoActionDockHovered;
  const modelOptions =
    node.type === 'image-gen' || node.type === 'image-input'
      ? imageModels.map((model) => model.displayName)
      : node.type === 'video-gen' || node.type === 'video-input'
        ? videoModels.map((model) => model.displayName)
        : node.type === 'audio-gen' || node.type === 'audio-input'
          ? audioModels.map((model) => model.displayName)
          : chatModels.map((model) => model.name);
  const videoConfig = videoModels.find((model) => model.displayName === node.model);
  const videoRuntimeBaseUrl =
    (videoConfig ? modelOverrides[videoConfig.id]?.url : '') ||
    videoConfig?.url ||
    settingsGlobalBaseUrl;
  const klingO3Model =
    node.type === 'video-gen' &&
    /kling[-_.\s]*(?:o3|video[-_.\s]*o3)/i.test(
      `${videoConfig?.modelName ?? ''} ${videoConfig?.provider ?? ''} ${node.model}`,
    );
  const klingO3ProviderSupported =
    klingO3Model &&
    resolveGenerationProvider({
      kind: 'video',
      baseUrl: videoRuntimeBaseUrl,
      model: videoConfig?.modelName ?? node.model,
    }) === 'runninghub';
  const kling26Model =
    node.type === 'video-gen' &&
    /kling[-_.\s]*v2[-_.\s]*6/i.test(
      `${videoConfig?.modelName ?? ''} ${videoConfig?.provider ?? ''} ${node.model}`,
    );
  const kling26ProviderSupported =
    kling26Model &&
    resolveGenerationProvider({
      kind: 'video',
      baseUrl: videoRuntimeBaseUrl,
      model: videoConfig?.modelName ?? node.model,
    }) === 'runninghub';
  const kling26MotionTransfer =
    kling26ProviderSupported &&
    node.generation?.videoAdvanced?.motionTransferMode === true;
  const klingO3PromptLayout = isKlingO34KReferenceLayout(
    node,
    videoConfig,
  ) && klingO3ProviderSupported;
  const klingO3PromptDetailsLayout =
    klingO3Model && klingO3ProviderSupported;
  const generatedDockLayout = isGeneratedDockType(node.type)
    ? generatedDockLayoutByType[node.type]
    : null;
  const generatedDockDefaultWidth =
    node.type === 'video-gen' && kling26ProviderSupported
      ? kling26MotionTransfer
        ? 850
        : 720
      : generatedDockLayout?.width;
  const promptDockWidth =
    dockResizePreview?.width ??
    node.promptDock?.width ??
    generatedDockDefaultWidth;
  const promptEditorHeight =
    dockResizePreview?.editorHeight ??
    node.promptDock?.editorHeight ??
    promptEditorHeightByType[node.type];
  const audioMetadataEnabled =
    node.type === 'audio-gen' &&
    audioProviderCapability(
      audioModels.find((model) => model.displayName === node.model),
    ) === 'suno';
  const promptOptimizationTarget = promptOptimizationTargetForNode(node.type);
  const promptReferences: RichEditorReference[] = (node.promptRefs ?? []).map(
    (reference) => {
      const mention = referenceMentionItems.find(
        (item) => item.id === reference.id,
      );
      return {
        id: reference.id,
        label: reference.title,
        kind: richEditorReferenceKind(reference.nodeType),
        nodeId: reference.nodeId,
        ...(reference.markerId ? { markerId: reference.markerId } : {}),
        ...(mention?.color ? { color: mention.color } : {}),
        ...(mention?.thumbnailUrl
          ? { thumbnailUrl: mention.thumbnailUrl }
          : {}),
      };
    },
  );

  useEffect(() => {
    if (!selected || !showActions || node.collapsed) setActionPanel(null);
  }, [node.collapsed, selected, showActions]);

  useEffect(
    () => () => {
      promptOptimizationAbortRef.current?.abort();
      dockResizeCleanupRef.current?.();
    },
    [],
  );

  const optimizePrompt = async (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (!promptOptimizationTarget || optimizingPrompt) return;
    if (event.altKey && previousPromptRef.current !== null) {
      onUpdate({ prompt: previousPromptRef.current });
      return;
    }
    let extraInstruction = '';
    if (event.metaKey || event.ctrlKey) {
      const value = window.prompt('添加额外优化要求', '');
      if (value === null) return;
      extraInstruction = value;
    }
    promptOptimizationAbortRef.current?.abort();
    const controller = new AbortController();
    promptOptimizationAbortRef.current = controller;
    const previousPrompt = node.prompt;
    setOptimizingPrompt(true);
    try {
      const optimized = await optimizeCanvasPrompt({
        node,
        extraInstruction,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      previousPromptRef.current = previousPrompt;
      onUpdate({ prompt: optimized });
    } catch (error) {
      if (controller.signal.aborted) return;
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '提示词优化失败',
      );
    } finally {
      if (promptOptimizationAbortRef.current === controller) {
        promptOptimizationAbortRef.current = null;
        setOptimizingPrompt(false);
      }
    }
  };

  const startDockResize = (
    event: React.PointerEvent<HTMLDivElement>,
    edge: 'right' | 'bottom' | 'corner',
  ) => {
    if (!generatedDockLayout || !promptDockWidth) return;
    event.preventDefault();
    event.stopPropagation();
    dockResizeCleanupRef.current?.();
    dockResizeRef.current = {
      edge,
      startX: event.clientX,
      startY: event.clientY,
      width: promptDockWidth,
      editorHeight: promptEditorHeight,
      latestWidth: promptDockWidth,
      latestEditorHeight: promptEditorHeight,
    };
    const move = (pointerEvent: PointerEvent) => {
      const start = dockResizeRef.current;
      if (!start) return;
      const nextWidth =
        edge === 'right' || edge === 'corner'
          ? Math.round(
              Math.min(
                1_200,
                Math.max(
                  360,
                  start.width + (pointerEvent.clientX - start.startX) * 2,
                ),
              ),
            )
          : start.width;
      const nextEditorHeight =
        edge === 'bottom' || edge === 'corner'
          ? Math.round(
              Math.min(
                420,
                Math.max(
                  80,
                  start.editorHeight +
                    (pointerEvent.clientY - start.startY),
                ),
              ),
            )
          : start.editorHeight;
      dockResizeRef.current = {
        ...start,
        latestWidth: nextWidth,
        latestEditorHeight: nextEditorHeight,
      };
      setDockResizePreview({
        width: nextWidth,
        editorHeight: nextEditorHeight,
      });
    };
    const finish = () => {
      const start = dockResizeRef.current;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      dockResizeCleanupRef.current = null;
      dockResizeRef.current = null;
      if (start) {
        onUpdate({
          promptDock: {
            width: start.latestWidth,
            editorHeight: start.latestEditorHeight,
          },
        });
      }
      setDockResizePreview(null);
    };
    dockResizeCleanupRef.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  return (
    <div
      data-canvas-node-card="1"
      className="group relative h-full w-full touch-none overflow-visible cursor-grab active:cursor-grabbing"
      onPointerDownCapture={(event) => {
        const target = event.target as HTMLElement;
        const interactive = Boolean(
          target.closest(
            'button,input,textarea,select,a,label,[contenteditable="true"],[data-node-no-drag="1"]',
          ),
        );
        additivePointerRef.current = interactive
          ? false
          : event.shiftKey || event.metaKey || event.ctrlKey;
        if (!interactive) onSelect(additivePointerRef.current);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        const target = event.target as HTMLElement;
        if (
          target.closest(
            'button,input,textarea,select,a,label,[contenteditable="true"],[data-node-no-drag="1"]',
          )
        ) {
          return;
        }
        onHeaderPointerDown(event);
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (!additivePointerRef.current) onSelect(false);
      }}
      onPointerMove={() => {
        setNodeHovered(true);
        if (node.type === 'video-gen' && !videoActionDockHovered) {
          setVideoActionDockHovered(true);
        }
      }}
      onPointerLeave={() => {
        setNodeHovered(false);
        setVideoActionDockHovered(false);
      }}
    >
      {selected && (
        <div
          data-canvas-node-selection-glow="1"
          className="pointer-events-none absolute -inset-0.5 -z-[1] rounded-[14px] opacity-80"
          style={{
            background: glowColorByType[node.type],
            boxShadow: `0 0 32px 10px ${glowColorByType[node.type]}`,
            transform: 'scale(1.05)',
          }}
        />
      )}

      <div
        data-node-port="1"
        data-node-port-node-id={node.id}
        data-node-port-type="input"
        data-node-port-index="0"
        data-node-port-active={connecting ? '1' : '0'}
        className={`absolute -left-8 top-1/2 z-[60] grid size-6 -translate-y-1/2 place-items-center rounded-full bg-transparent text-gray-500 transition-all duration-150 ease-out hover:text-white ${
          nodeHovered || connecting
            ? 'translate-x-0 opacity-100'
            : 'translate-x-0 opacity-0'
        } ${connecting ? 'ring-2 ring-violet-500' : ''}`}
        data-node-no-drag="1"
        onPointerEnter={() => setNodePortHovered(true)}
        onPointerLeave={() => setNodePortHovered(false)}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onInputPort();
        }}
        title="输入端口"
      >
        <CirclePlus size={20} strokeWidth={1.35} />
      </div>
      <div
        data-node-port="1"
        data-node-port-node-id={node.id}
        data-node-port-type="output"
        data-node-port-index="0"
        data-node-port-active={connecting ? '1' : '0'}
        className={`absolute -right-8 top-1/2 z-[60] grid size-6 -translate-y-1/2 cursor-crosshair place-items-center rounded-full bg-transparent text-gray-500 transition-all duration-150 ease-out hover:text-purple-400 ${
          nodeHovered || connecting
            ? 'translate-x-0 opacity-100'
            : 'translate-x-0 opacity-0'
        } ${connecting ? 'ring-2 ring-violet-500' : ''}`}
        data-node-no-drag="1"
        onPointerEnter={() => setNodePortHovered(true)}
        onPointerLeave={() => setNodePortHovered(false)}
        onPointerDown={onOutputDragStart}
        onClick={(event) => {
          event.stopPropagation();
          onOutputPort();
        }}
        title="输出端口"
      >
        <CirclePlus size={20} strokeWidth={1.35} />
      </div>
      <div
        className={`absolute -top-7 left-0 z-[70] flex cursor-grab items-center gap-2 select-none transition-opacity active:cursor-grabbing ${
          nodeHovered ? 'opacity-100' : 'opacity-60'
        }`}
        data-canvas-node-drag-handle={node.id}
        data-node-no-drag="1"
        onPointerDown={onHeaderPointerDown}
      >
        <Icon size={12} className={textColorByType[node.type]} />
        <span
          className="max-w-[220px] truncate text-[11px] font-bold tracking-wide text-white/90"
          onDoubleClick={(event) => {
            event.stopPropagation();
            const title = window.prompt('节点名称', node.title);
            if (title?.trim()) onUpdate({ title: title.trim() });
          }}
        >
          {node.title}
        </span>
      </div>
      <div
        data-canvas-node-body="1"
        className={`relative z-10 flex h-full w-full flex-col rounded-xl bg-white shadow-2xl dark:bg-[#141414] ${
          node.type === '3d-gen' ? 'overflow-visible' : 'overflow-hidden'
        } ${
          selected
            ? fullBleedBody
              ? `border-0 ring-1 ${selectedRingByType[node.type]}`
              : `border border-zinc-200 ring-1 dark:border-white/10 ${selectedRingByType[node.type]}`
            : fullBleedBody
              ? 'border-0 border-transparent'
              : 'border border-zinc-200 dark:border-white/10'
        }`}
      >
        <NodeBody
          node={node}
          editing={editing}
          onEditing={setEditing}
          onUpdate={onUpdate}
          asset={asset}
          onUploadAsset={onUploadAsset}
        />
      </div>

      {actionsRendered && !node.collapsed && (
        <>
          <div
            data-node-no-drag="1"
            className={`absolute bottom-1 right-1 z-[90] flex size-4 cursor-nwse-resize items-end justify-end p-0.5 text-zinc-500 transition-opacity ${
              actionsVisible
                ? 'opacity-100'
                : 'pointer-events-none opacity-0'
            }`}
            onPointerDown={(event) => onResize(event, 'corner')}
          >
            <span className="block size-[6px] border-b-2 border-r-2 border-current" />
          </div>
        </>
      )}

      {actionsRendered && nodeActions.length > 0 && (
        <div
          data-node-no-drag="1"
          data-canvas-action-dock="1"
          className={`absolute left-1/2 z-[90] flex max-w-[calc(100vw-160px)] -translate-x-1/2 items-center gap-1 overflow-visible rounded-full border border-white/10 bg-black/80 p-1 text-zinc-900 transition-opacity duration-100 ease-out dark:text-zinc-100 ${
            node.type === 'video-gen'
              ? '-top-2 bottom-auto -translate-y-full'
              : 'bottom-full mb-px'
          } ${
            actionsVisible && videoActionDockVisible
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
        >
          {nodeActions.map((action, index) => {
            const ActionIcon = action.icon;
            const toggled =
              action.id === 'fixedText'
                ? node.fixedText
                : Boolean(node.actionModes?.[action.id]);
            const active =
              toggled ||
              actionPanel === action.id ||
              (action.id === 'vocal-separation' && vocalSeparationOpen);
            const disabled =
              action.id === 'split' &&
              !(node.content || node.prompt).trim();
            const actionButton = (
                <button
                  key={action.id}
                  type="button"
                  title={
                    action.id === 'blender-livelink'
                      ? blenderLiveLinkBusy
                        ? '正在发送到 Blender LiveLink'
                        : '发送到 Blender LiveLink'
                      : action.id === 'fixedText'
                        ? '固定文本'
                        : action.id === 'kling-elements'
                          ? `${active ? '关闭' : '启用'} kling-elements`
                      : action.id === 'workflow-mode' ||
                    action.id === 'dreamina-mode'
                      ? active
                        ? `${action.label}已启用`
                        : `启用${action.label}`
                      : action.mode
                      ? `${active ? '关闭' : '启用'} ${action.label}`
                      : action.label
                  }
                  aria-label={action.label}
                  disabled={disabled}
                  onClick={() => {
                    if (action.id === 'vocal-separation') {
                      setVocalSeparationOpen(true);
                      return;
                    }
                    setVocalSeparationOpen(false);
                    if (action.id === 'blender-livelink') {
                      if (!blenderLiveLinkBusy) {
                        void sendBlenderLiveLink();
                      }
                      return;
                    }
                    if (action.id === 'fixedText') {
                      onUpdate({ fixedText: !node.fixedText });
                      return;
                    }
                    if (action.id === 'camera-pose') {
                      const enabled = !toggled;
                      onUpdate({
                        actionModes: {
                          ...node.actionModes,
                          'camera-pose': enabled,
                        },
                      });
                      setActionPanel(enabled ? 'camera-pose' : null);
                      return;
                    }
                    if (
                      action.id === '3d-task-list' ||
                      action.id === 'seedance-task-query' ||
                      action.id === 'audio-task-list'
                    ) {
                      const panel =
                        action.id === '3d-task-list'
                          ? '3d-task-list'
                          : action.id === 'audio-task-list'
                            ? 'audio-task-list'
                            : 'seedance-task-query';
                      setActionPanel((current) =>
                        current === panel ? null : panel,
                      );
                      return;
                    }
                    if (action.mode) {
                      onUpdate({
                        actionModes: {
                          ...node.actionModes,
                          [action.id]: !toggled,
                        },
                      });
                      return;
                    }
                    onAction(action.id);
                  }}
                  className={`grid size-7 shrink-0 place-items-center rounded-full border transition-colors ${
                    active
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                      : disabled
                        ? 'border-transparent bg-white/5 text-white/30'
                        : 'border-transparent text-zinc-500 hover:border-zinc-200 hover:bg-black/5 hover:text-zinc-900 dark:text-white/80 dark:hover:border-white/10 dark:hover:bg-white/[.06] dark:hover:text-white'
                  } ${index >= islandButtonCount ? 'opacity-60' : ''}`}
                >
                  {action.iconImage ? (
                    <img
                      src={action.iconImage.src}
                      alt={action.iconImage.alt ?? ''}
                      width={action.iconImage.width}
                      height={action.iconImage.height}
                      draggable={false}
                      className={action.iconImage.className}
                    />
                  ) : action.id === 'video-quality-enhance' ? (
                    <span className="text-[9px] font-black leading-none">HD</span>
                  ) : action.id === 'workflow-mode' ? (
                    <img
                      src="/icons/providers/runninghub2.png"
                      alt="RunningHUB"
                      className={`h-6 w-6 rounded-full object-cover ${
                        active ? 'saturate-100' : 'saturate-0 opacity-70'
                      }`}
                    />
                  ) : action.id === 'dreamina-mode' ? (
                    <img
                      src="/icons/providers/dreamina.png"
                      alt="Dreamina"
                      className={`h-6 w-6 rounded object-contain ${
                        active ? 'saturate-100' : 'saturate-0 opacity-70'
                      }`}
                    />
                  ) : action.id === 'blender-livelink' &&
                    blenderLiveLinkBusy ? (
                    <LoaderCircle size={13} className="animate-spin" />
                  ) : ActionIcon ? (
                    <ActionIcon size={action.iconSize ?? 13} />
                  ) : null}
                </button>
            );
            if (action.id !== 'vocal-separation') return actionButton;
            return (
              <div
                key={action.id}
                className="relative shrink-0"
                onMouseEnter={() => setVocalSeparationOpen(true)}
              >
                {actionButton}
                {vocalSeparationOpen ? (
                  <div
                    data-vocal-separation-menu="1"
                    className="absolute left-full top-0 z-20 ml-1 flex w-max min-w-32 flex-col gap-0.5 rounded-xl border border-black/10 bg-white p-1 text-zinc-600 shadow-xl dark:border-white/10 dark:bg-black dark:text-zinc-300"
                  >
                    {[
                      { mode: 'vocals' as const, label: '仅保留人声' },
                      { mode: 'background' as const, label: '仅保留背景音' },
                    ].map((item) => (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() => {
                          setVocalSeparationOpen(false);
                          onAction(`vocal-separation:${item.mode}`);
                        }}
                        className="flex h-7 w-full items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-left text-[10px] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <AudioLines size={13} />
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {selected && showActions && (
        <div
          data-node-no-drag="1"
          data-canvas-node-prompt-dock="1"
          data-canvas-node-prompt-dock-kind={node.type}
          className={
            generatedDockLayout
              ? `absolute left-1/2 top-full z-[80] mt-4 flex -translate-x-1/2 flex-col ${generatedDockLayout.frameClassName}`
              : `absolute top-full z-[80] mt-4 overflow-visible rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl transition-colors dark:border-white/10 dark:bg-[#111] dark:text-white dark:hover:border-purple-500/30 ${
                  node.type === 'video-timeline'
                    ? 'left-1/2 w-[520px] -translate-x-1/2'
                    : 'left-1/2 w-[360px] -translate-x-1/2'
                }`
          }
          style={
            generatedDockLayout
              ? {
                  width: promptDockWidth,
                }
              : undefined
          }
        >
          {actionPanel === 'camera-pose' ? (
            <CanvasCameraPosePanel
              node={node}
              onUpdate={onUpdate}
              onClose={() =>
                setActionPanel(null)
              }
            />
          ) : null}
          {actionPanel === '3d-task-list' ? (
            <CanvasNodeTaskPanel
              node={node}
              mode="3d"
              assets={assets}
              onAddAsset={onAddAsset}
              onUpdateNode={onUpdate}
              onRetryTask={onRun}
              onClose={() => setActionPanel(null)}
            />
          ) : null}
          {actionPanel === 'seedance-task-query' ? (
            <CanvasNodeTaskPanel
              node={node}
              mode="video"
              assets={assets}
              onAddAsset={onAddAsset}
              onUpdateNode={onUpdate}
              onRetryTask={onRun}
              onClose={() => setActionPanel(null)}
            />
          ) : null}
          {actionPanel === 'audio-task-list' ? (
            <CanvasNodeTaskPanel
              node={node}
              mode="audio"
              assets={assets}
              onAddAsset={onAddAsset}
              onUpdateNode={onUpdate}
              onRetryTask={onRun}
              onClose={() => setActionPanel(null)}
            />
          ) : null}
          {audioMetadataEnabled ? (
            <AudioGenerationMetadataHeader
              node={node}
              onUpdate={onUpdate}
            />
          ) : null}
          {node.type !== 'video-timeline' && (
            <div
              data-canvas-node-prompt-area="1"
              className={
                klingO3PromptDetailsLayout ? 'space-y-3 p-3' : 'p-3'
              }
            >
              {klingO3PromptLayout ? (
                <CanvasKlingO34KReferenceZones
                  node={node}
                  model={videoConfig}
                  inputAssets={inputAssets}
                  onUpdate={onUpdate}
                  onFocusInputAsset={onFocusInputAsset}
                  onRemoveInputAsset={onRemoveInputAsset}
                  onReplaceInputAsset={onReplaceInputAsset}
                />
              ) : null}
              {klingO3PromptLayout ? (
                <div
                  data-rh-kling-o3-main-prompt-label="1"
                  className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500"
                >
                  主提示词
                </div>
              ) : null}
              <RichComposerEditor
                variant="node"
                height={promptEditorHeight}
                ariaLabel={`${node.title}提示词`}
                value={node.prompt}
                onChange={(prompt) => onUpdate({ prompt })}
                onSubmit={() => {
                  if (canRun) onRun();
                }}
                references={promptReferences}
                mentionItems={promptMentionItems.filter(
                  (item) => item.markerId || item.nodeId !== node.id,
                )}
                onMentionSelect={(item) => {
                  if (!item.nodeId || !item.nodeType) return;
                  const nextReference = {
                    id: item.id,
                    nodeId: item.nodeId,
                    title: item.label,
                    nodeType: item.nodeType as CanvasNodeType,
                    ...(item.markerId ? { markerId: item.markerId } : {}),
                  };
                  onUpdate({
                    promptRefs: [
                      ...(node.promptRefs ?? []).filter(
                        (reference) => reference.id !== item.id,
                      ),
                      nextReference,
                    ],
                  });
                }}
                onRemoveReference={(referenceId) =>
                  onUpdate({
                    promptRefs: (node.promptRefs ?? []).filter(
                      (reference) => reference.id !== referenceId,
                    ),
                  })
                }
                onReferenceClick={(referenceId) =>
                  onPromptReferenceClick(node.id, referenceId)
                }
                overlay={
                  promptOptimizationTarget ? (
                    <button
                      type="button"
                      data-prompt-optimizer="1"
                      disabled={optimizingPrompt}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={optimizePrompt}
                      title="优化提示词 (Ctrl+点击添加额外指令, Alt+点击恢复上次结果)"
                      aria-label="优化提示词"
                      className={`rounded bg-gray-700/80 p-1 transition-opacity duration-200 hover:bg-gray-600 disabled:opacity-50 ${
                        node.type === 'image-gen'
                          ? 'text-pink-400'
                          : node.type === 'video-gen'
                            ? 'text-violet-400'
                            : node.type === 'audio-gen'
                              ? 'text-cyan-400'
                              : 'text-emerald-400'
                      }`}
                    >
                      {optimizingPrompt ? (
                        <LoaderCircle size={14} className="animate-spin" />
                      ) : (
                        <Sparkles size={14} />
                      )}
                    </button>
                  ) : undefined
                }
                placeholder={
                  node.type === 'video-gen' &&
                  node.generation?.videoAdvanced?.motionTransferMode === true
                    ? '描述动作迁移的额外指引（可选）...'
                    : promptPlaceholderByType[node.type] ??
                      "Type '/' for commands or ask AI..."
                }
                disabled={node.status === 'running'}
              />
              {klingO3PromptDetailsLayout ? (
                <CanvasKlingO3PromptDetails
                  node={node}
                  editorHeight={promptEditorHeight}
                  onUpdate={onUpdate}
                />
              ) : null}
            </div>
          )}
          {settingsOpen && (
            <div className="grid grid-cols-2 gap-2 border-t border-zinc-200 p-3 dark:border-white/10">
              <NodeSettingField
                label="节点名称"
                value={node.title}
                onChange={(value) => onUpdate({ title: value })}
              />
              <NodeSettingField
                label="模型"
                value={node.model}
                onChange={(value) => onUpdate({ model: value })}
              />
              <NodeSettingField
                label="宽度"
                value={String(Math.round(node.width))}
                inputMode="numeric"
                onChange={(value) => onUpdate({ width: Math.max(220, Number(value)) })}
              />
              <NodeSettingField
                label="高度"
                value={String(Math.round(node.height))}
                inputMode="numeric"
                onChange={(value) => onUpdate({ height: Math.max(140, Number(value)) })}
              />
              {node.type === 'video-gen' && (
                <>
                  <NodeSelectField
                    label="时长"
                    value={String(node.generation?.duration ?? 5)}
                    options={(
                      videoConfig?.durations ?? ['4s', '5s', '6s', '8s', '10s']
                    ).map((value) => ({
                      value: String(Number.parseFloat(value)),
                      label: value,
                    }))}
                    onChange={(value) =>
                      onUpdate({
                        generation: {
                          ...node.generation,
                          duration: Number(value),
                        },
                      })
                    }
                  />
                  <NodeSelectField
                    label="分辨率"
                    value={node.generation?.resolution ?? '720P'}
                    options={(
                      videoConfig?.resolutions ?? ['480P', '720P', '1080P']
                    ).map((value) => ({ value, label: value }))}
                    onChange={(resolution) =>
                      onUpdate({
                        generation: { ...node.generation, resolution },
                      })
                    }
                  />
                  <NodeSelectField
                    label="画面比例"
                    value={node.generation?.ratio ?? '16:9'}
                    options={['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].map(
                      (value) => ({ value, label: value }),
                    )}
                    onChange={(ratio) =>
                      onUpdate({
                        generation: { ...node.generation, ratio },
                      })
                    }
                  />
                </>
              )}
              {node.type === '3d-gen' && (
                <>
                  <NodeSelectField
                    label="细分级别"
                    value={node.generation?.subdivisionLevel ?? 'medium'}
                    options={[
                      { value: 'low', label: '低' },
                      { value: 'medium', label: '中' },
                      { value: 'high', label: '高' },
                    ]}
                    onChange={(subdivisionLevel) =>
                      onUpdate({
                        generation: {
                          ...node.generation,
                          subdivisionLevel:
                            subdivisionLevel as NonNullable<
                              CanvasNode['generation']
                            >['subdivisionLevel'],
                        },
                      })
                    }
                  />
                  <NodeSelectField
                    label="模型格式"
                    value={node.generation?.fileFormat ?? 'glb'}
                    options={[
                      { value: 'glb', label: 'GLB' },
                      { value: 'gltf', label: 'GLTF' },
                    ]}
                    onChange={(fileFormat) =>
                      onUpdate({
                        generation: {
                          ...node.generation,
                          fileFormat:
                            fileFormat as NonNullable<
                              CanvasNode['generation']
                            >['fileFormat'],
                        },
                      })
                    }
                  />
                </>
              )}
              {node.type === 'audio-gen' && (
                <>
                  <NodeSelectField
                    label="音色"
                    value={node.generation?.voice ?? 'male-qn-qingse'}
                    options={[
                      { value: 'male-qn-qingse', label: '青涩青年音色' },
                      { value: 'female-shaonv', label: '少女音色' },
                      { value: 'presenter_male', label: '男主持' },
                      { value: 'presenter_female', label: '女主持' },
                      {
                        value: 'English_expressive_narrator',
                        label: 'English Narrator',
                      },
                      {
                        value: 'English_Graceful_Lady',
                        label: 'English Grace',
                      },
                    ]}
                    onChange={(voice) =>
                      onUpdate({
                        generation: { ...node.generation, voice },
                      })
                    }
                  />
                  <label className="flex items-center justify-between rounded-md border border-zinc-200 px-2 py-1.5 dark:border-white/10">
                    <span className="text-[9px] text-zinc-500">纯音乐</span>
                    <input
                      type="checkbox"
                      aria-label="生成纯音乐"
                      checked={node.generation?.instrumental ?? false}
                      onChange={(event) =>
                        onUpdate({
                          generation: {
                            ...node.generation,
                            instrumental: event.target.checked,
                          },
                        })
                      }
                      className="size-3.5 accent-zinc-900 dark:accent-white"
                    />
                  </label>
                </>
              )}
            </div>
          )}
          {node.type === 'image-gen' ? (
            <ImageGenerationDock
              node={node}
              onUpdate={onUpdate}
              onRun={onRun}
              canRun={canRun}
              runDisabledReason={runDisabledReason}
              onOpenCamera={() => {
                onUpdate({
                  actionModes: {
                    ...node.actionModes,
                    'camera-pose': true,
                  },
                });
                setActionPanel('camera-pose');
              }}
            />
          ) : node.type === 'video-timeline' ? (
            <VideoTimelineDock
              node={node}
              onOpen={() => onAction('open-video-timeline')}
            />
          ) : node.type === 'video-gen' ? (
            <VideoGenerationDock
              node={node}
              inputAssets={inputAssets}
              klingO3ProviderSupported={klingO3ProviderSupported}
              kling26ProviderSupported={kling26ProviderSupported}
              onUpdate={onUpdate}
              onRun={onRun}
              canRun={canRun}
              runDisabledReason={runDisabledReason}
              onFocusInputAsset={onFocusInputAsset}
              onRemoveInputAsset={onRemoveInputAsset}
              onReplaceInputAsset={onReplaceInputAsset}
            />
          ) : node.type === 'audio-gen' ? (
            <AudioGenerationDock
              node={node}
              onUpdate={onUpdate}
              onRun={onRun}
              canRun={canRun}
              runDisabledReason={runDisabledReason}
              onOpenSettings={() =>
                setSettingsOpen((current) => !current)
              }
            />
          ) : node.type === '3d-gen' ? (
            <ThreeDGenerationDock
              node={node}
              inputAssets={inputAssets}
              onUpdate={onUpdate}
              onRun={onRun}
              canRun={canRun}
              runDisabledReason={runDisabledReason}
              onAddAsset={onAddAsset}
              onOpenSettings={() =>
                setSettingsOpen((current) => !current)
              }
            />
          ) : (
          <div className="relative flex h-[46px] min-w-0 items-center justify-between gap-2 overflow-visible rounded-b-2xl border-t border-white/5 bg-black/40 px-3 py-2">
            <button
              type="button"
              onClick={() => {
                const index = modelOptions.indexOf(node.model);
                const next = modelOptions[(index + 1 + modelOptions.length) % modelOptions.length];
                if (next) onUpdate({ model: next });
              }}
              title="切换模型"
              className="inline-flex h-[29px] w-[116.61px] shrink-0 items-center gap-2 truncate rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[10px] font-medium uppercase tracking-wider text-gray-400 transition-colors hover:border-white/10 hover:bg-white/5 hover:text-white"
            >
              <img
                src="/icons/providers/openai.svg"
                alt={node.model}
                className="size-3 shrink-0 rounded-sm bg-white/5 object-contain"
              />
              <span className="whitespace-nowrap">{node.model}</span>
              <span className="ml-1 size-1.5 shrink-0 rounded-full bg-zinc-600" />
              <ChevronDown size={10} />
            </button>
            <button
              type="button"
              title="Prompt Tool 设置"
              onClick={() => setSettingsOpen((current) => !current)}
              className="inline-flex w-[75.15px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/10"
            >
              <Settings2 size={14} className="text-violet-400" />
              <span>设置</span>
              <ChevronDown size={12} />
            </button>
            <button
              type="button"
              className={`ml-auto inline-flex h-[27px] min-w-[68.078px] shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:pointer-events-none ${
                canRun
                  ? 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900'
                  : 'cursor-not-allowed bg-white/5 text-gray-600'
              }`}
              disabled={!canRun || node.status === 'running'}
              onClick={onRun}
              title={canRun ? undefined : runDisabledReason}
            >
              <span>Run</span>
              {node.status === 'running' ? (
                <LoaderCircle size={11} className="animate-spin" />
              ) : canRun ? (
                <Play size={10} />
              ) : (
                <Lock size={12} />
              )}
            </button>
          </div>
          )}
          {generatedDockLayout ? (
            <>
              <div
                data-prompt-dock-resize="right"
                className="absolute bottom-[10px] right-[-6px] top-0 z-50 w-4 cursor-ew-resize touch-none"
                onPointerDown={(event) =>
                  startDockResize(event, 'right')
                }
              />
              <div
                data-prompt-dock-resize="bottom"
                className="absolute bottom-[-6px] left-0 right-[10px] z-50 h-4 cursor-ns-resize touch-none"
                onPointerDown={(event) =>
                  startDockResize(event, 'bottom')
                }
              />
              <div
                data-prompt-dock-resize="corner"
                className="absolute bottom-[-6px] right-[-6px] z-50 size-6 cursor-nwse-resize touch-none"
                onPointerDown={(event) =>
                  startDockResize(event, 'corner')
                }
              />
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AudioGenerationMetadataHeader({
  node,
  onUpdate,
}: {
  node: CanvasNode;
  onUpdate: (patch: Partial<CanvasNode>) => void;
}) {
  return (
    <div
      data-canvas-node-audio-metadata="1"
      className="flex h-[45px] gap-2 border-b border-white/5 bg-white/5 px-3 py-2"
    >
      <textarea
        rows={1}
        aria-label="歌曲标题"
        placeholder="歌曲标题"
        value={node.generation?.audioTitle ?? ''}
        onChange={(event) =>
          onUpdate({
            generation: {
              ...node.generation,
              audioTitle: event.target.value,
            },
          })
        }
        className="h-7 min-h-7 flex-1 resize-none overflow-hidden rounded-none border-0 bg-transparent px-2 py-0.5 text-sm leading-snug text-zinc-200 outline-none placeholder:text-zinc-500"
      />
      <div className="h-4 w-px self-center bg-white/10" />
      <textarea
        rows={1}
        aria-label="歌曲风格"
        placeholder="pop, rock, male vocals"
        value={node.generation?.audioStyle ?? ''}
        onChange={(event) =>
          onUpdate({
            generation: {
              ...node.generation,
              audioStyle: event.target.value,
            },
          })
        }
        className="h-7 min-h-7 flex-1 resize-none overflow-hidden whitespace-pre-wrap rounded-none border-0 bg-transparent px-2 py-0.5 text-sm leading-snug text-zinc-200 outline-none placeholder:text-zinc-500"
      />
    </div>
  );
}

const generationProviderLabels: Record<string, string> = {
  OpenAI: 'OpenAI',
  Google: 'Google',
  Grok: 'Grok',
  xAI: 'Grok',
  Alibaba: '阿里巴巴',
  ByteDance: '火山引擎',
  Kuaishou: '快手可灵',
  MiniMax: 'MiniMax',
  Flux: 'Flux',
  Midjourney: 'Midjourney',
  Suno: 'Suno',
  Xiaomi: 'Xiaomi',
  RunningHUB: 'RunningHUB',
};

const generationProviderIcons: Record<string, string> = {
  OpenAI: 'openai.svg',
  Google: 'google.svg',
  Grok: 'grok.svg',
  xAI: 'grok.svg',
  Alibaba: 'alibaba-color.svg',
  ByteDance: 'volcengine.svg',
  Kuaishou: 'kling.svg',
  MiniMax: 'minimax.svg',
  Flux: 'flux.svg',
  Midjourney: 'midjourney.svg',
  Suno: 'suno.svg',
  Xiaomi: 'xiaomimimo.svg',
  RunningHUB: 'runninghub2.png',
};

function generationProvider(model: ModelConfig) {
  return generalProvider(model.provider);
}

function generationProviderIcon(provider: string) {
  return `/icons/providers/${
    generationProviderIcons[provider] ?? 'uw.png'
  }`;
}

function GenerationModelPicker({
  models,
  value,
  tone,
  trigger,
  onChange,
}: {
  models: ModelConfig[];
  value: string;
  tone: 'image' | 'video' | 'audio' | '3d';
  trigger: React.ReactNode;
  onChange: (model: ModelConfig) => void;
}) {
  const [open, setOpen] = useState(false);
  const currentModel = models.find((model) => model.displayName === value);
  const groups = Array.from(
    models.reduce((result, model) => {
      const provider = generationProvider(model);
      const existing = result.get(provider) ?? [];
      existing.push(model);
      result.set(provider, existing);
      return result;
    }, new Map<string, ModelConfig[]>()),
  ).map(([provider, providerModels]) => ({
    provider,
    label: generationProviderLabels[provider] ?? provider,
    models: providerModels,
  }));
  const [activeProvider, setActiveProvider] = useState(
    currentModel ? generationProvider(currentModel) : groups[0]?.provider ?? '',
  );
  const activeGroup =
    groups.find((group) => group.provider === activeProvider) ?? groups[0];
  const activeClass = {
    image: 'bg-pink-500/20 text-pink-200',
    video: 'bg-violet-500/20 text-violet-200',
    audio: 'bg-cyan-500/20 text-cyan-200',
    '3d': 'bg-cyan-500/20 text-cyan-200',
  }[tone];

  useEffect(() => {
    if (!open || !currentModel) return;
    setActiveProvider(generationProvider(currentModel));
  }, [currentModel, open]);

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="left"
      className="!min-w-0 !border-gray-800 !bg-[#1a1a1a] !p-0"
      wrapperClassName="shrink-0"
      trigger={
        <div
          onClick={(event) => {
            event.stopPropagation();
            setOpen((current) => !current);
          }}
        >
          {trigger}
        </div>
      }
    >
      <div
        data-generation-model-menu={tone}
        className="flex"
        style={{ width: tone === 'image' || tone === 'audio' ? 406 : 414 }}
      >
        <div className="max-h-[280px] w-[38%] min-w-[130px] overflow-y-auto border-r border-gray-700/70 py-1">
          {groups.map((group) => (
            <button
              key={group.provider}
              type="button"
              data-generation-provider={group.provider}
              onClick={() => setActiveProvider(group.provider)}
              className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left transition-colors ${
                group.provider === activeProvider
                  ? activeClass
                  : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              <img
                src={generationProviderIcon(group.provider)}
                alt=""
                className="size-3.5 rounded-sm bg-white/5 object-contain"
              />
              <span className="flex-1 whitespace-nowrap text-[11px] font-semibold">
                {group.label}
              </span>
              <span className="text-[10px] text-zinc-600">
                {group.models.length}
              </span>
              <ChevronRight size={10} className="text-zinc-600" />
            </button>
          ))}
        </div>
        <div className="min-w-[180px] flex-1 overflow-auto py-1">
          {(activeGroup?.models ?? []).map((model) => {
            const provider = generationProvider(model);
            const selected = model.displayName === value;
            return (
              <button
                key={model.id}
                type="button"
                data-generation-model={model.displayName}
                onClick={() => {
                  onChange(model);
                  setOpen(false);
                }}
                className={`flex w-max min-w-full items-center gap-2 px-3 py-2 text-left text-[11px] transition-colors ${
                  selected
                    ? 'bg-white/5 text-white'
                    : 'text-gray-300 hover:bg-white/10'
                }`}
              >
                <img
                  src={generationProviderIcon(provider)}
                  alt=""
                  className="size-3.5 rounded-sm bg-white/5 object-contain"
                />
                <span className="flex-1 whitespace-nowrap pr-2 font-semibold tracking-wide">
                  {model.displayName}
                </span>
                <span className="size-1.5 shrink-0 rounded-full bg-zinc-500" />
              </button>
            );
          })}
        </div>
      </div>
    </Popover>
  );
}

function GenerationOptionMenu({
  value,
  options,
  trigger,
  onChange,
  wide = false,
  labels,
}: {
  value: string;
  options: string[];
  trigger: React.ReactNode;
  onChange: (value: string) => void;
  wide?: boolean;
  labels?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="left"
      wrapperClassName="shrink-0"
      className={`!min-w-0 !rounded-lg !border-gray-700 !bg-[#1a1a1a] !p-0 ${
        wide ? '!w-24' : '!w-20'
      }`}
      trigger={
        <div onClick={() => setOpen((current) => !current)}>
          {trigger}
        </div>
      }
    >
      <div
        data-generation-option-menu="1"
        className={`${
          wide ? 'w-24' : 'w-20'
        } max-h-48 overflow-y-auto py-1`}
      >
        {options.map((option) => (
          <button
            key={option}
            type="button"
            data-generation-option={option}
            onClick={() => {
              onChange(option);
              setOpen(false);
            }}
            className={`flex h-8 w-full items-center px-2.5 text-left text-[11px] transition-colors ${
              option === value
                ? 'bg-white/5 text-white'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            {labels?.[option] ?? option}
          </button>
        ))}
      </div>
    </Popover>
  );
}

function AspectRatioIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      className="shrink-0 text-white"
      aria-hidden="true"
    >
      <path
        d="M5 3H3v2M11 3h2v2M13 11v2h-2M3 11v2h2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.6 10.2L10.4 5.8M10.4 5.8H7.8M10.4 5.8v2.6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KlingGenericSettingsContent({
  advanced,
  onUpdate,
  onClose,
}: {
  advanced: NonNullable<CanvasNode['generation']>['videoAdvanced'];
  onUpdate: (
    patch: NonNullable<CanvasNode['generation']>['videoAdvanced'],
  ) => void;
  onClose: () => void;
}) {
  const cfgScale = Math.max(
    0,
    Math.min(1, Number(advanced?.klingCfgScale ?? 0.5)),
  );
  return (
    <div data-kling-generic-settings="1" className="p-3">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-200">可灵设置</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
          title="关闭设置"
        >
          <X size={14} />
        </button>
      </div>
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-500">负向提示词</span>
          <textarea
            value={
              advanced?.negativePrompt ??
              'blur, distort, and low quality'
            }
            data-video-advanced-input="kling-negative-prompt"
            onChange={(event) =>
              onUpdate({
                negativePrompt: event.target.value.slice(0, 200),
              })
            }
            className="min-h-16 w-full resize-y rounded-md border border-white/10 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 outline-none focus:border-violet-500/60"
            placeholder="不希望出现的内容"
          />
        </label>
        <label className="block space-y-1">
          <span className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>CFG Scale</span>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={cfgScale}
              onChange={(event) =>
                onUpdate({
                  klingCfgScale: Math.max(
                    0,
                    Math.min(1, Number(event.target.value)),
                  ),
                })
              }
              className="w-16 rounded-md border border-white/10 bg-zinc-950 px-1.5 py-0.5 text-right text-[11px] text-zinc-200"
              aria-label="CFG Scale"
            />
          </span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={cfgScale}
            data-video-advanced-input="kling-cfg-scale"
            onChange={(event) =>
              onUpdate({ klingCfgScale: Number(event.target.value) })
            }
            className="w-full accent-violet-500"
          />
        </label>
        <button
          type="button"
          data-video-advanced-toggle="soundEnabled"
          aria-pressed={advanced?.soundEnabled === true}
          onClick={() =>
            onUpdate({
              soundEnabled: advanced?.soundEnabled !== true,
            })
          }
          className={`flex w-full items-center justify-between rounded-md border px-2.5 py-2 text-xs ${
            advanced?.soundEnabled
              ? 'border-violet-500/40 bg-violet-500/15 text-violet-400'
              : 'border-white/10 text-zinc-300 hover:bg-white/5'
          }`}
        >
          <span className="flex items-center gap-2">
            <AudioLines size={14} />
            生成声音
          </span>
          <span>{advanced?.soundEnabled ? '开' : '关'}</span>
        </button>
      </div>
    </div>
  );
}

function VideoAdvancedSettingsMenu({
  node,
  model,
  inputAssets,
  klingO3ProviderSupported,
  kling26ProviderSupported,
  onUpdate,
  onFocusInputAsset,
  onRemoveInputAsset,
  onReplaceInputAsset,
}: {
  node: CanvasNode;
  model: ModelConfig | undefined;
  inputAssets: AssetItem[];
  klingO3ProviderSupported: boolean;
  kling26ProviderSupported: boolean;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onFocusInputAsset: (assetId: string) => void;
  onRemoveInputAsset: (assetId: string) => void;
  onReplaceInputAsset: (assetId: string, file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  const seedance = /seedance[-_.\s]*2[-_.\s]*5/i.test(
    model?.modelName ?? node.model,
  );
  const minimaxH3 = /minimax[-_.\s]*h3|hailuo[-_.\s]*h3/i.test(
    `${model?.modelName ?? ''} ${model?.displayName ?? node.model}`,
  );
  const sora = /sora/i.test(`${model?.modelName ?? ''} ${node.model}`);
  const veo = /veo/i.test(`${model?.modelName ?? ''} ${node.model}`);
  const veoLite = /veo[-_.\s]*3[-_.\s]*1[-_.\s]*lite/i.test(
    `${model?.modelName ?? ''} ${model?.displayName ?? ''} ${node.model}`,
  );
  const kling = /kling/i.test(`${model?.modelName ?? ''} ${node.model}`);
  if (!seedance && !minimaxH3 && !sora && !veo && !kling) return null;
  const advanced = node.generation?.videoAdvanced ?? {};
  const klingO3 =
    kling &&
    /kling[-_.\s]*(?:o3|video[-_.\s]*o3)/i.test(
      `${model?.modelName ?? ''} ${model?.displayName ?? ''} ${node.model}`,
    );
  const klingMultiShotCapable =
    kling &&
    (!klingO3 || klingO3ProviderSupported) &&
    klingSupportsMultiShot(
      `${model?.modelName ?? ''} ${model?.displayName ?? ''} ${node.model}`,
    );
  const klingO34K =
    klingO3 &&
    klingO3ProviderSupported &&
    advanced.klingMode === '4k';
  const klingO34KReferenceLayout =
    klingO34K && advanced.klingReferenceMode === true;
  const klingO3GenericSettings =
    klingO3 && !klingO3ProviderSupported;
  const klingMotionTransfer =
    kling26ProviderSupported &&
    advanced.motionTransferMode === true;
  const klingMultiPrompt = Array.isArray(advanced.multiPrompt)
    ? advanced.multiPrompt
        .slice(0, KLING_MULTI_PROMPT_LIMIT)
        .map((segment) => ({
          prompt: String(segment.prompt ?? ''),
          duration: Math.max(
            1,
            Math.min(15, Math.trunc(Number(segment.duration) || 1)),
          ),
        }))
    : [];
  const klingElementList = Array.isArray(advanced.elementList)
    ? advanced.elementList.slice(0, KLING_ELEMENT_LIMIT).map((element) => ({
        element_id: String(element.element_id ?? ''),
      }))
    : [];
  const klingMultiPromptTotal = klingMultiPrompt.reduce(
    (total, segment) => total + segment.duration,
    0,
  );
  const updateAdvanced = (
    patch: NonNullable<CanvasNode['generation']>['videoAdvanced'],
  ) =>
    onUpdate({
      generation: {
        ...node.generation,
        videoAdvanced: {
          ...advanced,
          ...patch,
        },
      },
    });
  const toggle = (
    label: string,
    key:
      | 'generateAudio'
      | 'returnLastFrame'
      | 'webSearch'
      | 'realPersonMode'
      | 'framesMode'
      | 'soraHd',
    defaultValue: boolean,
  ) => {
    const enabled = advanced[key] ?? defaultValue;
    return (
      <button
        type="button"
        data-video-advanced-toggle={key}
        aria-pressed={enabled}
        onClick={() => updateAdvanced({ [key]: !enabled })}
        className="flex h-9 w-full items-center justify-between rounded-lg px-2 text-[11px] text-zinc-300 transition-colors hover:bg-white/5"
      >
        <span>{label}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${
            enabled
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-white/5 text-zinc-500'
          }`}
        >
          {enabled ? '开启' : '关闭'}
        </span>
      </button>
    );
  };
  const updateKlingMultiPrompt = (
    index: number,
    patch: Partial<(typeof klingMultiPrompt)[number]>,
  ) => {
    updateAdvanced({
      multiPrompt: klingMultiPrompt.map((segment, segmentIndex) =>
        segmentIndex === index ? { ...segment, ...patch } : segment,
      ),
    });
  };
  const updateKlingElement = (index: number, elementId: string) => {
    updateAdvanced({
      elementList: klingElementList.map((element, elementIndex) =>
        elementIndex === index
          ? { element_id: elementId }
          : element,
      ),
    });
  };
  const orderedInputAssets = [...inputAssets].sort((left, right) => {
    const order = advanced.referenceOrder ?? [];
    const leftIndex = order.indexOf(left.id);
    const rightIndex = order.indexOf(right.id);
    if (leftIndex === -1 && rightIndex === -1) return 0;
    if (leftIndex === -1) return 1;
    if (rightIndex === -1) return -1;
    return leftIndex - rightIndex;
  });
  const framesActive = seedance
    ? node.generation?.seedanceFramesMode === true
    : advanced.framesMode === true;
  const referenceCapabilities = videoReferenceCapabilities({
    model: `${model?.modelName ?? ''} ${model?.provider ?? ''} ${node.model}`,
    framesMode: framesActive,
    multiReference: advanced.veoMultiRef === true,
    klingMode: advanced.klingMode,
    klingReferenceMode: advanced.klingReferenceMode === true,
    motionTransferMode: advanced.motionTransferMode === true,
  });
  const referenceGroupDefinitions = [
    {
      kind: 'image' as const,
      label: '参考图片',
      assets: orderedInputAssets.filter((asset) => asset.kind === 'image'),
    },
    {
      kind: 'video' as const,
      label: '参考视频',
      assets: orderedInputAssets.filter((asset) => asset.kind === 'video'),
    },
    {
      kind: 'audio' as const,
      label: '参考音频',
      assets: orderedInputAssets.filter((asset) => asset.kind === 'audio'),
    },
  ].map((group) => ({
    ...group,
    limit: referenceCapabilities[group.kind],
  }));
  const referenceGroups = referenceGroupDefinitions.filter(
    (group) =>
      group.limit > 0 &&
      group.assets.length > 0 &&
      !(
        klingO34KReferenceLayout &&
        (group.kind === 'image' || group.kind === 'video')
      ),
  );
  const unsupportedReferenceGroups = referenceGroupDefinitions.filter(
    (group) => group.limit === 0 && group.assets.length > 0,
  );
  const reorderReference = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    const ids = orderedInputAssets.map((asset) => asset.id);
    const from = ids.indexOf(draggedId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, draggedId);
    updateAdvanced({ referenceOrder: next });
  };
  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      align="right"
      wrapperClassName="shrink-0"
      className={`${
        klingO3GenericSettings ? '!w-[288px]' : '!w-[280px]'
      } !rounded-lg !border-gray-700 !bg-[#1a1a1a] !p-0`}
      trigger={
        <button
          type="button"
          data-generation-control="video-advanced"
          onClick={() => setOpen((current) => !current)}
          className={`grid size-[24.5px] place-items-center rounded-md transition-colors ${
            open
              ? 'bg-white/10 text-white'
              : 'text-gray-500 hover:bg-white/10 hover:text-gray-200'
          }`}
          title={klingO3GenericSettings ? '可灵设置' : '高级视频参数'}
        >
          <Settings2 size={13} />
        </button>
      }
    >
      <div
        data-video-advanced="1"
        className={klingO3GenericSettings ? 'p-3' : 'p-2'}
      >
        {klingO3GenericSettings ? (
          <KlingGenericSettingsContent
            advanced={advanced}
            onUpdate={updateAdvanced}
            onClose={() => setOpen(false)}
          />
        ) : (
          <>
        <div className="flex items-center gap-2 px-1 pb-2">
          <SlidersHorizontal size={13} className="text-cyan-400" />
          <span className="text-[11px] font-semibold text-zinc-200">
            高级参数
          </span>
          <span className="ml-auto text-[9px] text-zinc-600">
            {seedance
              ? 'Seedance 2.5'
              : minimaxH3
                ? 'MiniMax H3'
                : veo
                  ? 'Google Veo'
                  : kling
                    ? 'Kling'
                    : 'Sora'}
          </span>
        </div>
        <div className="space-y-0.5">
          {seedance ? (
            <>
              {toggle('原生音频', 'generateAudio', true)}
              {toggle('返回末帧', 'returnLastFrame', false)}
              {toggle('真人模式', 'realPersonMode', true)}
              {toggle('联网搜索', 'webSearch', false)}
              <div className="px-2 py-1.5">
                <div className="mb-1.5 text-[10px] text-zinc-500">
                  码率模式
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['standard', 'high'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-video-advanced-option={`bitrate-${mode}`}
                      aria-pressed={(advanced.bitrateMode ?? 'standard') === mode}
                      onClick={() => updateAdvanced({ bitrateMode: mode })}
                      className={`h-7 rounded-md text-[10px] font-medium ${
                        (advanced.bitrateMode ?? 'standard') === mode
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'bg-white/5 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {mode === 'standard' ? '标准' : '高码率'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-2 py-1.5">
                <div className="mb-1.5 text-[10px] text-zinc-500">
                  输出格式
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['mp4', 'mov'] as const).map((format) => (
                    <button
                      key={format}
                      type="button"
                      data-video-advanced-option={`format-${format}`}
                      aria-pressed={(advanced.outputFormat ?? 'mp4') === format}
                      onClick={() => updateAdvanced({ outputFormat: format })}
                      className={`h-7 rounded-md text-[10px] font-medium uppercase ${
                        (advanced.outputFormat ?? 'mp4') === format
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'bg-white/5 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {format}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex h-9 items-center gap-2 px-2 text-[11px] text-zinc-300">
                <span>随机种子</span>
                <input
                  type="number"
                  min={-1}
                  max={2147483647}
                  value={advanced.seed ?? -1}
                  aria-label="随机种子"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    updateAdvanced({
                      seed: Number.isFinite(value)
                        ? Math.max(
                            -1,
                            Math.min(2147483647, Math.trunc(value)),
                          )
                        : -1,
                    });
                  }}
                  className="ml-auto h-7 w-28 rounded-md border border-white/10 bg-black/20 px-2 text-right text-[10px] text-zinc-300 outline-none focus:border-cyan-500/40"
                />
              </label>
            </>
          ) : minimaxH3 ? (
            <p className="px-2 pb-2 pt-1 text-[9px] leading-4 text-zinc-600">
              H3 的参考模式与素材顺序在视频 Dock 和下方槽位中管理。
            </p>
          ) : sora ? (
            toggle('HD 模式', 'soraHd', false)
          ) : veo ? (
            <>
              <button
                type="button"
                data-video-advanced-toggle="veoFramesMode"
                aria-pressed={advanced.veoFramesMode === true}
                onClick={() =>
                  updateAdvanced({
                    veoFramesMode: advanced.veoFramesMode !== true,
                    ...(advanced.veoFramesMode !== true
                      ? { veoMultiRef: false }
                      : {}),
                  })
                }
                className="flex h-9 w-full items-center justify-between rounded-lg px-2 text-[11px] text-zinc-300 hover:bg-white/5"
              >
                <span>首尾帧</span>
                <span className="text-[9px] text-zinc-500">
                  {advanced.veoFramesMode ? '开启' : '关闭'}
                </span>
              </button>
              <button
                type="button"
                data-video-advanced-toggle="veoMultiRef"
                disabled={veoLite}
                aria-pressed={advanced.veoMultiRef === true}
                onClick={() =>
                  updateAdvanced({
                    veoMultiRef: advanced.veoMultiRef !== true,
                    ...(advanced.veoMultiRef !== true
                      ? { veoFramesMode: false }
                      : {}),
                  })
                }
                className="flex h-9 w-full items-center justify-between rounded-lg px-2 text-[11px] text-zinc-300 hover:bg-white/5"
              >
                <span>多图参考</span>
                <span className="text-[9px] text-zinc-500">
                  {veoLite
                    ? 'Lite 不支持'
                    : advanced.veoMultiRef
                      ? '开启'
                      : '关闭'}
                </span>
              </button>
              <label className="mt-1 block px-2">
                <span className="mb-1 block text-[10px] text-zinc-500">
                  负向提示词
                </span>
                <textarea
                  value={advanced.negativePrompt ?? ''}
                  data-video-advanced-input="veo-negative-prompt"
                  onChange={(event) =>
                    updateAdvanced({
                      negativePrompt: event.target.value.slice(0, 500),
                    })
                  }
                  className="h-12 w-full resize-none rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[10px] text-zinc-300 outline-none focus:border-cyan-500/40"
                  placeholder="可选，最多 500 字符"
                />
              </label>
              <label className="mt-1 flex h-9 items-center gap-2 px-2 text-[11px] text-zinc-300">
                <span>随机种子</span>
                <input
                  type="number"
                  min={-1}
                  max={2147483647}
                  value={advanced.seed ?? -1}
                  aria-label="Veo 随机种子"
                  data-video-advanced-input="veo-seed"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    updateAdvanced({
                      seed: Number.isFinite(value)
                        ? Math.max(
                            -1,
                            Math.min(2147483647, Math.trunc(value)),
                          )
                        : -1,
                    });
                  }}
                  className="ml-auto h-7 w-28 rounded-md border border-white/10 bg-black/20 px-2 text-right text-[10px] text-zinc-300 outline-none focus:border-cyan-500/40"
                />
              </label>
            </>
          ) : kling ? (
            <div className="px-2 py-1.5">
              {(!klingO3 || klingO3ProviderSupported) &&
              !klingMotionTransfer ? (
                <>
                  <div className="mb-1.5 text-[10px] text-zinc-500">
                    生成模式
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['std', 'pro', '4k'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        data-video-advanced-option={`kling-${mode}`}
                        aria-pressed={(advanced.klingMode ?? 'std') === mode}
                        onClick={() => updateAdvanced({ klingMode: mode })}
                        className={`h-7 rounded-md text-[10px] font-semibold uppercase ${
                          (advanced.klingMode ?? 'std') === mode
                            ? 'bg-cyan-500/15 text-cyan-300'
                            : 'bg-white/5 text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              {(!klingO3 || !klingO3ProviderSupported) &&
              !klingMotionTransfer ? (
                <label className="mt-2 block">
                  <span className="mb-1 block text-[10px] text-zinc-500">
                    负向提示词
                  </span>
                  <textarea
                    value={advanced.negativePrompt ?? ''}
                    data-video-advanced-input="kling-negative-prompt"
                    onChange={(event) =>
                      updateAdvanced({
                        negativePrompt: event.target.value.slice(0, 200),
                      })
                    }
                    className="h-12 w-full resize-none rounded-md border border-white/10 bg-black/20 px-2 py-1 text-[10px] text-zinc-300 outline-none focus:border-cyan-500/40"
                    placeholder="可选，最多 200 字符"
                  />
                </label>
              ) : null}
              {!klingMotionTransfer ? (
                <label className="mt-1.5 block">
                <span className="mb-1 flex items-center justify-between text-[10px] text-zinc-500">
                  <span>CFG Scale</span>
                  <span className="font-mono text-zinc-400">
                    {(advanced.klingCfgScale ?? 0.5).toFixed(2)}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={advanced.klingCfgScale ?? 0.5}
                  data-video-advanced-input="kling-cfg-scale"
                  onChange={(event) =>
                    updateAdvanced({
                      klingCfgScale: Number(event.target.value),
                    })
                  }
                  className="w-full accent-cyan-500"
                />
                </label>
              ) : null}
              {!klingMotionTransfer ? (
                <button
                type="button"
                data-video-advanced-toggle="soundEnabled"
                aria-pressed={advanced.soundEnabled === true}
                onClick={() =>
                  updateAdvanced({
                    soundEnabled: advanced.soundEnabled !== true,
                  })
                }
                className={`mt-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-[10px] ${
                  advanced.soundEnabled
                    ? 'bg-cyan-500/15 text-cyan-300'
                    : 'bg-white/5 text-zinc-500'
                }`}
              >
                <span>原生声音</span>
                <span>{advanced.soundEnabled ? '开启' : '关闭'}</span>
                </button>
              ) : null}
              {klingO34K ? (
                <>
                  <button
                    type="button"
                    data-video-advanced-toggle="klingReferenceMode"
                    aria-pressed={
                      advanced.klingReferenceMode === true
                    }
                    title="多图参考模式支持图片与参考视频组合"
                    onClick={() =>
                      updateAdvanced({
                        klingReferenceMode:
                          advanced.klingReferenceMode !== true,
                      })
                    }
                    className={`mt-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-[10px] ${
                      advanced.klingReferenceMode
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <GalleryHorizontalEnd size={12} />
                      多图参考
                    </span>
                    <span>
                      {advanced.klingReferenceMode ? '开启' : '关闭'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-video-advanced-toggle="keepOriginalSound"
                    aria-pressed={
                      advanced.keepOriginalSound !== false
                    }
                    title="是否保留参考视频的原始音频"
                    onClick={() =>
                      updateAdvanced({
                        keepOriginalSound:
                          advanced.keepOriginalSound === false,
                      })
                    }
                    className={`mt-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-[10px] ${
                      advanced.keepOriginalSound !== false
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <AudioLines size={12} />
                      保留原声
                    </span>
                    <span>
                      {advanced.keepOriginalSound !== false
                        ? '开启'
                        : '关闭'}
                    </span>
                  </button>
                </>
              ) : null}
              {klingMultiShotCapable ? (
                <>
                  <button
                    type="button"
                    data-video-advanced-toggle="multiShotEnabled"
                    aria-pressed={advanced.multiShotEnabled === true}
                    onClick={() =>
                      updateAdvanced({
                        multiShotEnabled:
                          advanced.multiShotEnabled !== true,
                        shotType: advanced.shotType ?? 'customize',
                      })
                    }
                    className={`mt-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-[10px] ${
                      advanced.multiShotEnabled
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Clapperboard size={12} />
                      多镜头
                    </span>
                    <span>
                      {advanced.multiShotEnabled ? '开启' : '关闭'}
                    </span>
                  </button>
                  {advanced.multiShotEnabled ? (
                    <div
                      data-video-advanced-section="kling-shot-plan"
                      className="mt-1 rounded-md border border-white/10 bg-black/10 p-1.5"
                    >
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9px] text-zinc-500">
                          镜头策略
                        </span>
                        <span className="font-mono text-[9px] text-zinc-600">
                          {klingMultiPromptTotal}/
                          {node.generation?.duration ?? 5}s
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(['customize', 'intelligence'] as const).map(
                          (shotType) => (
                            <button
                              key={shotType}
                              type="button"
                              data-video-advanced-option={`kling-shot-${shotType}`}
                              aria-pressed={
                                (advanced.shotType ?? 'customize') ===
                                shotType
                              }
                              onClick={() =>
                                updateAdvanced({ shotType })
                              }
                              className={`h-7 rounded-md text-[9px] font-medium ${
                                (advanced.shotType ?? 'customize') ===
                                shotType
                                  ? 'bg-cyan-500/15 text-cyan-300'
                                  : 'bg-white/5 text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              {shotType === 'customize'
                                ? '自定义分镜'
                                : '智能分镜'}
                            </button>
                          ),
                        )}
                      </div>
                      {!klingO3 ? (
                        <>
                      <div className="mt-2 flex items-center justify-between px-1">
                        <span className="text-[9px] text-zinc-500">
                          分段提示词
                        </span>
                        <button
                          type="button"
                          data-video-advanced-action="add-kling-multi-prompt"
                          disabled={
                            klingMultiPrompt.length >=
                            KLING_MULTI_PROMPT_LIMIT
                          }
                          onClick={() =>
                            updateAdvanced({
                              multiPrompt: [
                                ...klingMultiPrompt,
                                { prompt: '', duration: 1 },
                              ],
                            })
                          }
                          className="rounded px-1.5 py-0.5 text-[9px] text-cyan-400 hover:bg-cyan-500/10 disabled:opacity-40"
                        >
                          添加分镜
                        </button>
                      </div>
                      <div className="mt-1 space-y-1">
                        {klingMultiPrompt.map((segment, index) => (
                          <div
                            key={index}
                            data-kling-multi-prompt={index}
                            className="rounded-md bg-white/[0.03] p-1.5"
                          >
                            <textarea
                              value={segment.prompt}
                              data-video-advanced-input={`kling-multi-prompt-${index}`}
                              aria-label={`分镜提示词 ${index + 1}`}
                              onChange={(event) =>
                                updateKlingMultiPrompt(index, {
                                  prompt: event.target.value,
                                })
                              }
                              className="h-10 w-full resize-none rounded border border-white/10 bg-black/20 px-1.5 py-1 text-[9px] text-zinc-300 outline-none focus:border-cyan-500/40"
                              placeholder={`分镜 ${index + 1} 提示词`}
                            />
                            <div className="mt-1 flex items-center gap-1">
                              <span className="text-[9px] text-zinc-600">
                                时长
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={15}
                                value={segment.duration}
                                data-video-advanced-input={`kling-multi-duration-${index}`}
                                aria-label={`分镜时长 ${index + 1}`}
                                onChange={(event) => {
                                  const value = Math.max(
                                    1,
                                    Math.min(
                                      15,
                                      Math.trunc(
                                        Number(event.target.value) || 1,
                                      ),
                                    ),
                                  );
                                  updateKlingMultiPrompt(index, {
                                    duration: value,
                                  });
                                }}
                                className="h-6 w-12 rounded border border-white/10 bg-black/20 px-1 text-right font-mono text-[9px] text-zinc-300 outline-none focus:border-cyan-500/40"
                              />
                              <span className="text-[9px] text-zinc-600">
                                秒
                              </span>
                              <button
                                type="button"
                                data-video-advanced-action={`remove-kling-multi-prompt-${index}`}
                                onClick={() =>
                                  updateAdvanced({
                                    multiPrompt: klingMultiPrompt.filter(
                                      (_, segmentIndex) =>
                                        segmentIndex !== index,
                                    ),
                                  })
                                }
                                className="ml-auto rounded px-1.5 py-0.5 text-[9px] text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex items-center justify-between px-1">
                        <span className="text-[9px] text-zinc-500">
                          对象引用
                        </span>
                        <button
                          type="button"
                          data-video-advanced-action="add-kling-element"
                          disabled={
                            klingElementList.length >= KLING_ELEMENT_LIMIT
                          }
                          onClick={() =>
                            updateAdvanced({
                              elementList: [
                                ...klingElementList,
                                { element_id: '' },
                              ],
                            })
                          }
                          className="rounded px-1.5 py-0.5 text-[9px] text-cyan-400 hover:bg-cyan-500/10 disabled:opacity-40"
                        >
                          添加对象
                        </button>
                      </div>
                      <div className="mt-1 space-y-1">
                        {klingElementList.map((element, index) => (
                          <div
                            key={index}
                            className="flex items-center gap-1"
                          >
                            <input
                              value={element.element_id}
                              data-video-advanced-input={`kling-element-${index}`}
                              aria-label={`对象引用 ${index + 1}`}
                              onChange={(event) =>
                                updateKlingElement(
                                  index,
                                  event.target.value,
                                )
                              }
                              className="h-7 min-w-0 flex-1 rounded border border-white/10 bg-black/20 px-1.5 text-[9px] text-zinc-300 outline-none focus:border-cyan-500/40"
                              placeholder="Element ID"
                            />
                            <button
                              type="button"
                              data-video-advanced-action={`remove-kling-element-${index}`}
                              onClick={() =>
                                updateAdvanced({
                                  elementList: klingElementList.filter(
                                    (_, elementIndex) =>
                                      elementIndex !== index,
                                  ),
                                })
                              }
                              className="rounded px-1.5 py-0.5 text-[9px] text-zinc-500 hover:bg-white/5 hover:text-zinc-300"
                            >
                              删除
                            </button>
                          </div>
                        ))}
                      </div>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : (
            toggle('HD 模式', 'soraHd', false)
          )}
        </div>
        {inputAssets.length > 0 ? (
          <div className="mt-1 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between px-2 pb-1.5">
              <span className="text-[10px] font-medium text-zinc-400">
                参考素材
              </span>
              <span className="text-[9px] text-zinc-600">
                {inputAssets.length} 项
              </span>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
              {unsupportedReferenceGroups.map((group) => (
                <div
                  key={`unsupported-${group.kind}`}
                  data-video-reference-unsupported={group.kind}
                  className="mx-1 flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[9px] text-amber-400"
                >
                  <TriangleAlert size={10} />
                  <span>
                    当前模型不支持{group.label.replace('参考', '')}参考
                  </span>
                  <span className="ml-auto font-mono">
                    {group.assets.length}
                  </span>
                </div>
              ))}
              {referenceGroups.map((group) => {
                const warnings = group.assets
                  .map((asset) => ({
                    asset,
                    validation: mediaAssetValidation({
                      kind: group.kind,
                      mimeType: asset.mimeType,
                      size: asset.size,
                      sourceUrl: asset.dataUrl,
                    }),
                  }))
                  .filter(({ validation }) => !validation.valid);
                const GroupIcon =
                  group.kind === 'image'
                    ? ImageIcon
                    : group.kind === 'video'
                      ? Film
                      : AudioLines;
                return (
                  <div
                    key={group.kind}
                    data-video-reference-group={group.kind}
                    data-video-reference-limit={group.limit}
                  >
                    <div className="mb-1 flex items-center gap-1 px-1 text-[9px] font-semibold tracking-[0.08em] text-zinc-500">
                      <GroupIcon
                        size={10}
                        className={
                          group.kind === 'image'
                            ? 'text-emerald-400'
                            : group.kind === 'video'
                              ? 'text-sky-400'
                              : 'text-amber-400'
                        }
                      />
                      <span>{group.label}</span>
                      <span>
                        {group.assets.length}/{group.limit}
                      </span>
                      {warnings.length > 0 ? (
                        <span
                          data-video-reference-warning="format"
                          title={warnings
                            .map(({ validation }) => validation.message)
                            .join('\n')}
                          className="ml-1 inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-medium tracking-normal text-amber-400"
                        >
                          <TriangleAlert size={10} />
                          {warnings.length} 条提示
                        </span>
                      ) : null}
                    </div>
                    <div
                      data-video-reference-row={group.kind}
                      className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide"
                    >
                      {group.assets.map((asset, groupIndex) => {
                        const globalIndex = orderedInputAssets.findIndex(
                          (item) => item.id === asset.id,
                        );
                        const frameCandidate =
                          group.kind === 'image' &&
                          framesActive &&
                          globalIndex < 2;
                        const frameRole = frameCandidate
                          ? globalIndex === 0
                            ? '首帧'
                            : '尾帧'
                          : undefined;
                        return (
                          <CanvasVideoReferenceThumbnail
                            key={asset.id}
                            asset={asset}
                            number={groupIndex + 1}
                            order={globalIndex}
                            role={frameRole}
                            onFocus={() => onFocusInputAsset(asset.id)}
                            onRemove={() => onRemoveInputAsset(asset.id)}
                            onReplace={(file) =>
                              onReplaceInputAsset(asset.id, file)
                            }
                            onDrop={(assetId) =>
                              reorderReference(assetId, asset.id)
                            }
                          />
                        );
                      })}
                      {group.kind === 'image' && framesActive
                        ? Array.from({
                            length: Math.max(0, 2 - group.assets.length),
                          }).map((_, index) => (
                            <div
                              key={`frame-placeholder-${index}`}
                              data-video-reference-placeholder={
                                group.assets.length === 0 && index === 0
                                  ? 'first'
                                  : 'last'
                              }
                              className="flex size-12 shrink-0 items-center justify-center rounded-md border border-dashed border-gray-600 bg-black/10 text-[9px] text-gray-500"
                            >
                              {group.assets.length === 0 && index === 0
                                ? '首帧'
                                : '尾帧'}
                            </div>
                          ))
                        : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
          </>
        )}
      </div>
    </Popover>
  );
}

function ImageGenerationDock({
  node,
  onUpdate,
  onRun,
  canRun,
  runDisabledReason,
  onOpenCamera,
}: {
  node: CanvasNode;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onRun: () => void;
  canRun: boolean;
  runDisabledReason?: string;
  onOpenCamera: () => void;
}) {
  const model = imageModels.find(
    (candidate) => candidate.displayName === node.model,
  );
  const imageResolutions = imageResolutionOptions(model);
  const resolution = normalizeGenerationSelection(
    node.generation?.resolution,
    imageResolutions,
    'Auto',
  );
  const ratio = normalizeGenerationSelection(
    node.generation?.ratio,
    imageRatioOptions,
    'Auto',
  );
  return (
    <GeneratedDockFooter type="image-gen">
      <div className="mr-1 flex min-w-0 flex-1 items-center gap-2 overflow-visible">
        <GenerationModelPicker
          models={imageModels}
          value={node.model}
          tone="image"
          onChange={(nextModel) => {
            const nextResolutions = imageResolutionOptions(nextModel);
            onUpdate({
              model: nextModel.displayName,
              generation: {
                ...node.generation,
                resolution: normalizeGenerationSelection(
                  resolution,
                  nextResolutions,
                  'Auto',
                ),
              },
            });
          }}
          trigger={
            <button
              type="button"
              data-generation-model-trigger="image-gen"
              title={node.model}
              className="flex h-[24.5px] w-[141.4px] shrink-0 items-center gap-2 rounded-md px-2 py-1 text-[11px] font-semibold text-gray-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <img
                src={generationProviderIcon(
                  generationProvider(
                    imageModels.find(
                      (model) => model.displayName === node.model,
                    ) ?? imageModels[0],
                  ),
                )}
                alt={node.model}
                className="size-3.5 shrink-0 rounded-sm bg-white/5 object-contain"
              />
              <span className="normal-case whitespace-nowrap">{node.model}</span>
              <span className="size-1.5 shrink-0 rounded-full bg-zinc-500" />
              <ChevronDown size={12} className="shrink-0" />
            </button>
          }
        />
        <div className="h-3 w-px shrink-0 bg-white/10" />
        <GenerationOptionMenu
          value={resolution}
          options={imageResolutions}
          onChange={(nextResolution) =>
            onUpdate({
              generation: {
                ...node.generation,
                resolution: nextResolution,
              },
            })
          }
          trigger={
            <button
              type="button"
              data-generation-control="image-resolution"
              className="flex h-[24.5px] w-[57.55px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
            >
              <Monitor size={14} className="text-[#4A7EBD]" />
              <span>{resolution}</span>
            </button>
          }
        />
        <GenerationOptionMenu
          value={ratio}
          options={imageRatioOptions}
          wide
          onChange={(nextRatio) =>
            onUpdate({
              generation: {
                ...node.generation,
                ratio: nextRatio,
              },
            })
          }
          trigger={
            <button
              type="button"
              data-generation-control="image-ratio"
              className="flex h-[24.5px] w-[57.55px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
            >
              <AspectRatioIcon />
              <span>{ratio}</span>
            </button>
          }
        />
        <div className="flex h-[24.5px] w-[93px] shrink-0 items-center rounded-md">
          <button
            type="button"
            onClick={onOpenCamera}
            className="grid size-[22px] place-items-center rounded-l-md text-gray-400 hover:bg-white/10 hover:text-white"
            title="摄像机姿态"
          >
            <Camera size={14} />
          </button>
          <button
            type="button"
            onClick={onOpenCamera}
            className="h-[24.5px] w-[68.84px] whitespace-nowrap rounded-r-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
          >
            摄像机控制
          </button>
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          className="flex h-[24.5px] w-[62.16px] shrink-0 items-center justify-center gap-1.5 rounded-md bg-white/5 px-1.5 py-1 text-[11px] font-bold text-pink-400 hover:bg-white/10"
          title="执行条数"
        >
          <Copy size={14} />
          <span>x1</span>
          <ChevronDown size={12} />
        </button>
        <button
          type="button"
          onClick={onRun}
          disabled={!canRun || node.status === 'running'}
          className="flex h-[27px] w-[77.72px] shrink-0 items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-600 transition-colors hover:bg-white/10 hover:text-gray-400 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
          title={canRun ? undefined : runDisabledReason}
        >
          {node.status === 'running' ? (
            <LoaderCircle size={12} className="animate-spin" />
          ) : null}
          <span>Draw</span>
          {!canRun && node.status !== 'running' ? <Lock size={12} /> : null}
        </button>
      </div>
    </GeneratedDockFooter>
  );
}

function VideoTimelineDock({
  node,
  onOpen,
}: {
  node: CanvasNode;
  onOpen: () => void;
}) {
  return (
    <div className="relative flex h-[46px] items-center rounded-b-xl border-t border-zinc-200 bg-zinc-50/80 px-[11px] dark:border-white/10 dark:bg-white/[.035]">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[10px] text-zinc-500">
        <GalleryHorizontalEnd size={13} className="text-sky-400" />
        <span className="truncate">
          {node.videoTimeline?.clips.length ?? 0} 个片段 ·{' '}
          {formatVideoTimelineTime(node.videoTimeline?.durationSec ?? 0)}
        </span>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-[27px] shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-[10px] font-bold text-white transition-colors hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
      >
        <Play size={10} />
        打开剪辑
      </button>
    </div>
  );
}

function VideoGenerationDock({
  node,
  inputAssets,
  klingO3ProviderSupported,
  kling26ProviderSupported,
  onUpdate,
  onRun,
  canRun,
  runDisabledReason,
  onFocusInputAsset,
  onRemoveInputAsset,
  onReplaceInputAsset,
}: {
  node: CanvasNode;
  inputAssets: AssetItem[];
  klingO3ProviderSupported: boolean;
  kling26ProviderSupported: boolean;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onRun: () => void;
  canRun: boolean;
  runDisabledReason?: string;
  onFocusInputAsset: (assetId: string) => void;
  onRemoveInputAsset: (assetId: string) => void;
  onReplaceInputAsset: (assetId: string, file: File) => void;
}) {
  const config = videoModels.find((model) => model.displayName === node.model);
  const durations = videoDurationOptions(config);
  const resolutions = videoResolutionOptions(config);
  const duration = normalizeGenerationSelection(
    node.generation?.duration === undefined
      ? undefined
      : `${node.generation.duration}s`,
    durations,
    '5s',
  );
  const ratio = normalizeGenerationSelection(
    node.generation?.ratio,
    videoRatioOptions,
    '16:9',
  );
  const resolution = normalizeGenerationSelection(
    node.generation?.resolution,
    resolutions,
    '1080P',
  );
  const seedance2 = /seedance[-_.\s]*2[-_.\s]*5/i.test(
    config?.modelName ?? node.model,
  );
  const minimaxH3 = /minimax[-_.\s]*h3|hailuo[-_.\s]*h3/i.test(
    `${config?.modelName ?? ''} ${config?.displayName ?? node.model}`,
  );
  const klingO3 =
    /kling[-_.\s]*(?:o3|video[-_.\s]*o3)/i.test(
      `${config?.modelName ?? ''} ${config?.displayName ?? node.model}`,
    );
  const klingAdvanced = node.generation?.videoAdvanced ?? {};
  const klingMultiPrompts = Array.isArray(klingAdvanced.multiPrompt)
    ? klingAdvanced.multiPrompt
        .slice(0, KLING_MULTI_PROMPT_LIMIT)
        .map((segment) => ({
          prompt: String(segment.prompt ?? ''),
          duration: Math.max(
            1,
            Math.min(15, Math.trunc(Number(segment.duration) || 1)),
          ),
        }))
    : [];
  const klingElements = Array.isArray(klingAdvanced.elementList)
    ? klingAdvanced.elementList
        .slice(0, KLING_ELEMENT_LIMIT)
        .map((element) => ({
          element_id: String(element.element_id ?? ''),
        }))
    : [];
  const modeAvailable = seedance2 || minimaxH3;
  const framesMode =
    seedance2
      ? node.generation?.seedanceFramesMode === true
      : node.generation?.videoAdvanced?.framesMode === true;
  return (
    <GeneratedDockFooter type="video-gen">
      <div
        className={`flex min-w-0 flex-1 items-center gap-x-2 gap-y-1 overflow-visible ${
          klingAdvanced.motionTransferMode === true ? 'flex-wrap' : ''
        }`}
      >
      <GenerationModelPicker
        models={videoModels}
        value={node.model}
        tone="video"
        onChange={(nextModel) => {
          const nextDurations = videoDurationOptions(nextModel);
          const nextResolutions = videoResolutionOptions(nextModel);
          onUpdate({
            model: nextModel.displayName,
            generation: {
              ...node.generation,
              duration: Number.parseFloat(
                normalizeGenerationSelection(
                  duration,
                  nextDurations,
                  '5s',
                ),
              ),
              resolution: normalizeGenerationSelection(
                resolution,
                nextResolutions,
                nextResolutions[0],
              ),
            },
          });
        }}
        trigger={
          <button
            type="button"
            data-generation-model-trigger="video-gen"
            title={node.model}
            className="flex h-[24.5px] w-[160.16px] shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/10"
          >
            <img
              src={generationProviderIcon(
                generationProvider(
                  videoModels.find(
                    (model) => model.displayName === node.model,
                  ) ?? videoModels[0],
                ),
              )}
              alt={node.model}
              className="size-3.5 shrink-0 rounded-sm bg-white/5 object-contain"
            />
            <span className="whitespace-nowrap">{node.model}</span>
            <span className="size-1.5 shrink-0 rounded-full bg-zinc-500" />
            <ChevronDown size={12} className="shrink-0" />
          </button>
        }
      />
      <div className="h-3 w-px shrink-0 bg-white/10" />
      <GenerationOptionMenu
        value={duration}
        options={durations}
        onChange={(nextDuration) =>
          onUpdate({
            generation: {
              ...node.generation,
              duration: Number.parseFloat(nextDuration),
            },
          })
        }
        trigger={
          <button
            type="button"
            data-generation-control="video-duration"
            className="flex h-[24.5px] w-[67.35px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
          >
            <Clock size={14} className="text-[#FACC15]" />
            <span>{duration}</span>
            <ChevronDown size={12} />
          </button>
        }
      />
      <div className="h-3 w-px shrink-0 bg-white/10" />
      <GenerationOptionMenu
        value={ratio}
        options={videoRatioOptions}
        wide
        onChange={(nextRatio) =>
          onUpdate({
            generation: {
              ...node.generation,
              ratio: nextRatio,
            },
          })
        }
        trigger={
          <button
            type="button"
            data-generation-control="video-ratio"
            className="flex h-[24.5px] w-[78.05px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
          >
            <AspectRatioIcon />
            <span>{ratio}</span>
            <ChevronDown size={12} />
          </button>
        }
      />
      {!klingO3 ? (
        <>
          <div className="h-3 w-px shrink-0 bg-white/10" />
          <GenerationOptionMenu
            value={resolution}
            options={resolutions}
            onChange={(nextResolution) =>
              onUpdate({
                generation: {
                  ...node.generation,
                  resolution: nextResolution,
                },
              })
            }
            trigger={
              <button
                type="button"
                data-generation-control="video-resolution"
                title="分辨率"
                className="flex h-[24.5px] w-[89.11px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
              >
                <Monitor size={14} className="text-[#4A7EBD]" />
                <span className="truncate">{resolution}</span>
                <ChevronDown size={12} />
              </button>
            }
          />
        </>
      ) : null}
      {modeAvailable ? (
        <>
          <div className="h-3 w-px shrink-0 bg-white/10" />
          <GenerationOptionMenu
            value={framesMode ? 'frames' : 'reference'}
            options={['reference', 'frames']}
            labels={{
              reference: '全能参考',
              frames: seedance2 ? '首帧/首尾帧' : '首尾帧',
            }}
            onChange={(mode) =>
              onUpdate({
                generation: {
                  ...node.generation,
                  ...(seedance2
                    ? { seedanceFramesMode: mode === 'frames' }
                    : {}),
                  videoAdvanced: {
                    ...node.generation?.videoAdvanced,
                    ...(!seedance2
                      ? { framesMode: mode === 'frames' }
                      : {}),
                  },
                },
              })
            }
            trigger={
              <button
                type="button"
                data-generation-control="video-generation-mode"
                className={`flex h-[24.5px] w-[82px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                  framesMode
                    ? 'bg-cyan-500/15 text-cyan-300'
                    : 'text-gray-400 hover:bg-white/10 hover:text-gray-200'
                }`}
                title="首尾帧只接受 1-2 张图片；全能参考可使用图片、视频和音频"
              >
                <Film size={12} />
                <span>
                  {framesMode
                    ? seedance2
                      ? '首帧/首尾帧'
                      : '首尾帧'
                    : '全能参考'}
                </span>
                <ChevronDown size={10} />
              </button>
            }
          />
        </>
      ) : null}
      <VideoAdvancedSettingsMenu
        node={node}
        model={config}
        inputAssets={inputAssets}
        klingO3ProviderSupported={klingO3ProviderSupported}
        kling26ProviderSupported={kling26ProviderSupported}
        onUpdate={onUpdate}
        onFocusInputAsset={onFocusInputAsset}
        onRemoveInputAsset={onRemoveInputAsset}
        onReplaceInputAsset={onReplaceInputAsset}
      />
      {kling26ProviderSupported ? (
        <>
          <button
            type="button"
            data-video-advanced-toggle="motionTransferMode"
            aria-pressed={klingAdvanced.motionTransferMode === true}
            title={
              klingAdvanced.motionTransferMode
                ? '动作迁移模式已启用'
                : '启用动作迁移模式（需 1 图 + 1 视频）'
            }
            onClick={() =>
              onUpdate({
                generation: {
                  ...node.generation,
                  videoAdvanced: {
                    ...klingAdvanced,
                    motionTransferMode:
                      klingAdvanced.motionTransferMode !== true,
                  },
                },
              })
            }
            className={`flex h-7 min-w-[66px] shrink-0 items-center justify-center gap-1 rounded-md px-2 text-[10px] font-bold ${
              klingAdvanced.motionTransferMode
                ? 'border border-violet-500/30 bg-violet-500/20 text-violet-400'
                : 'text-zinc-500 hover:bg-white/5 hover:text-zinc-300'
            }`}
          >
            <Route size={12} />
            动作迁移
          </button>
          {klingAdvanced.motionTransferMode ? (
            <>
              <button
                type="button"
                data-video-advanced-toggle="motionTransferOrientation"
                title={
                  klingAdvanced.motionTransferOrientation === 'image'
                    ? '人物方向：跟图片一致'
                    : '人物方向：跟视频一致'
                }
                onClick={() =>
                  onUpdate({
                    generation: {
                      ...node.generation,
                      videoAdvanced: {
                        ...klingAdvanced,
                        motionTransferOrientation:
                          klingAdvanced.motionTransferOrientation === 'image'
                            ? 'video'
                            : 'image',
                      },
                    },
                  })
                }
                className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[10px] font-semibold text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              >
                <Crosshair size={12} />
                {klingAdvanced.motionTransferOrientation === 'image'
                  ? '跟图片一致'
                  : '跟视频一致'}
              </button>
              <button
                type="button"
                data-video-advanced-toggle="keepOriginalSound"
                aria-pressed={klingAdvanced.keepOriginalSound !== false}
                title="是否保留参考视频的原始音频"
                onClick={() =>
                  onUpdate({
                    generation: {
                      ...node.generation,
                      videoAdvanced: {
                        ...klingAdvanced,
                        keepOriginalSound:
                          klingAdvanced.keepOriginalSound === false,
                      },
                    },
                  })
                }
                className={`flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-[10px] font-bold ${
                  klingAdvanced.keepOriginalSound !== false
                    ? 'border border-violet-500/30 bg-violet-500/20 text-violet-400'
                    : 'text-zinc-500 hover:bg-white/5 hover:text-zinc-300'
                }`}
              >
                <AudioLines size={12} />
                保留原声
              </button>
            </>
          ) : null}
        </>
      ) : null}
      {klingO3ProviderSupported && klingAdvanced.multiShotEnabled ? (
        <button
          type="button"
          data-video-advanced-action="add-kling-multi-prompt"
          disabled={klingMultiPrompts.length >= KLING_MULTI_PROMPT_LIMIT}
          title="添加分段提示词"
          aria-label="添加分段提示词"
          onClick={() =>
            onUpdate({
              generation: {
                ...node.generation,
                videoAdvanced: {
                  ...klingAdvanced,
                  multiPrompt: [
                    ...klingMultiPrompts,
                    { prompt: '', duration: 1 },
                  ],
                },
              },
            })
          }
          className="grid size-7 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-white/10 hover:text-zinc-200 disabled:opacity-40"
        >
          <CirclePlus size={12} />
        </button>
      ) : null}
      {klingO3ProviderSupported ? (
        <button
          type="button"
          data-video-advanced-action="add-kling-element"
          disabled={klingElements.length >= KLING_ELEMENT_LIMIT}
          title="添加对象引用"
          aria-label="添加对象引用"
          onClick={() =>
            onUpdate({
              generation: {
                ...node.generation,
                videoAdvanced: {
                  ...klingAdvanced,
                  elementList: [
                    ...klingElements,
                    { element_id: '' },
                  ],
                },
              },
            })
          }
          className="grid size-7 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-white/10 hover:text-zinc-200 disabled:opacity-40"
        >
          <Box size={12} />
        </button>
      ) : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 self-stretch pl-4">
      <button
        type="button"
        onClick={onRun}
        disabled={!canRun || node.status === 'running'}
        className="flex h-[27px] w-[65.36px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-600 transition-colors hover:bg-white/10 hover:text-gray-400 disabled:pointer-events-none disabled:opacity-50"
        title={canRun ? undefined : runDisabledReason}
      >
        {node.status === 'running' ? (
          <LoaderCircle size={10} className="animate-spin" />
        ) : null}
        GEN
      </button>
      </div>
    </GeneratedDockFooter>
  );
}

function AudioCapabilityControls({
  capability,
  node,
  onUpdate,
  onOpenSettings,
}: {
  capability: ReturnType<typeof audioProviderCapability>;
  node: CanvasNode;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onOpenSettings: () => void;
}) {
  const buttonClass =
    'flex h-[24.5px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/10';
  if (capability === 'minimax') {
    const voiceLabels = Object.fromEntries(minimaxAudioOptions.voices);
    return (
      <>
        <GenerationOptionMenu
          value={node.generation?.audioProviderVersion ?? '2.8'}
          options={minimaxAudioOptions.versions}
          labels={{ '2.8': '2.8' }}
          onChange={(audioProviderVersion) =>
            onUpdate({
              generation: { ...node.generation, audioProviderVersion },
            })
          }
          trigger={
            <button
              type="button"
              data-audio-provider-control="minimax-version"
              className={buttonClass}
            >
              {node.generation?.audioProviderVersion ?? '2.8'}
              <ChevronDown size={10} />
            </button>
          }
        />
        <GenerationOptionMenu
          value={node.generation?.audioQuality ?? 'HD'}
          options={minimaxAudioOptions.qualities}
          onChange={(audioQuality) =>
            onUpdate({
              generation: { ...node.generation, audioQuality },
            })
          }
          trigger={
            <button
              type="button"
              data-audio-provider-control="minimax-quality"
              className={buttonClass}
            >
              {node.generation?.audioQuality ?? 'HD'}
              <ChevronDown size={10} />
            </button>
          }
        />
        <GenerationOptionMenu
          value={node.generation?.audioEmotion ?? '默认'}
          options={minimaxAudioOptions.emotions}
          onChange={(audioEmotion) =>
            onUpdate({
              generation: { ...node.generation, audioEmotion },
            })
          }
          trigger={
            <button
              type="button"
              data-audio-provider-control="minimax-emotion"
              className={buttonClass}
            >
              {node.generation?.audioEmotion ?? '默认'}
              <ChevronDown size={10} />
            </button>
          }
        />
        <GenerationOptionMenu
          value={node.generation?.voice ?? minimaxAudioOptions.voices[0][0]}
          options={minimaxAudioOptions.voices.map(([id]) => id)}
          labels={voiceLabels}
          wide
          onChange={(voice) =>
            onUpdate({
              generation: { ...node.generation, voice },
            })
          }
          trigger={
            <button
              type="button"
              data-audio-provider-control="minimax-voice"
              className={buttonClass}
            >
              {voiceLabels[
                node.generation?.voice ?? minimaxAudioOptions.voices[0][0]
              ]}
              <ChevronDown size={10} />
            </button>
          }
        />
        <button
          type="button"
          data-audio-provider-control="parameters"
          onClick={onOpenSettings}
          className={buttonClass}
        >
          参数
        </button>
      </>
    );
  }
  if (capability === 'doubao') {
    return (
      <>
        <button type="button" className={buttonClass}>
          {node.generation?.voice || '默认'}
          <ChevronDown size={10} />
        </button>
        <button
          type="button"
          data-audio-provider-control="parameters"
          onClick={onOpenSettings}
          className={buttonClass}
        >
          参数
        </button>
      </>
    );
  }
  if (capability === 'mimo') {
    const style = node.generation?.audioStylePreset ?? mimoStyleOptions[0];
    return (
      <>
        <button type="button" className={buttonClass}>
          {node.generation?.voice || 'MiMo-默认'}
          <ChevronDown size={10} />
        </button>
        <GenerationOptionMenu
          value={style}
          options={mimoStyleOptions}
          onChange={(audioStylePreset) =>
            onUpdate({
              generation: { ...node.generation, audioStylePreset },
            })
          }
          trigger={
            <button
              type="button"
              data-audio-provider-control="mimo-style"
              className={buttonClass}
            >
              风格
              <ChevronDown size={10} />
            </button>
          }
        />
      </>
    );
  }
  if (capability === 'separation' || capability === 'generic') {
    return (
      <button
        type="button"
        data-audio-provider-control="parameters"
        onClick={onOpenSettings}
        className={buttonClass}
      >
        参数
      </button>
    );
  }
  return null;
}

function AudioGenerationDock({
  node,
  onUpdate,
  onRun,
  canRun,
  runDisabledReason,
  onOpenSettings,
}: {
  node: CanvasNode;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onRun: () => void;
  canRun: boolean;
  runDisabledReason?: string;
  onOpenSettings: () => void;
}) {
  const [openMenu, setOpenMenu] = useState<'version' | 'mode' | null>(null);
  const audioModel = audioModels.find(
    (model) => model.displayName === node.model,
  );
  const capability = audioProviderCapability(audioModel);
  const isSunoModel = capability === 'suno';
  const audioVersion = node.generation?.audioVersion ?? '5.5';
  const audioMode = node.generation?.audioMode ?? 'custom';
  return (
    <GeneratedDockFooter type="audio-gen">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-visible whitespace-nowrap">
      <GenerationModelPicker
        models={audioModels}
        value={node.model}
        tone="audio"
        onChange={(model) =>
          onUpdate({
            model: model.displayName,
            generation: normalizeAudioGenerationCapabilities(
              model,
              node.generation,
            ),
          })
        }
        trigger={
          <button
            type="button"
            data-generation-model-trigger="audio-gen"
            title={node.model}
            className="flex h-[24.5px] w-[97.75px] shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            <img
              src={generationProviderIcon(
                generationProvider(audioModel ?? audioModels[0]),
              )}
              alt={node.model}
              className="size-3 shrink-0 rounded-sm bg-white/5 object-contain"
            />
            <span>{node.model}</span>
            <span className="size-1.5 shrink-0 rounded-full bg-zinc-500" />
            <ChevronDown size={12} className="shrink-0" />
          </button>
        }
      />
      {isSunoModel ? (
        <>
      <div className="relative shrink-0">
        <button
          type="button"
          data-suno-version-button="1"
          aria-expanded={openMenu === 'version'}
          onClick={() =>
            setOpenMenu((current) =>
              current === 'version' ? null : 'version',
            )
          }
          className="flex h-[24.5px] w-[91.47px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/10"
        >
          <SlidersHorizontal size={12} />
          <span>版本 {audioVersion}</span>
          <ChevronDown size={10} />
        </button>
        {openMenu === 'version' ? (
          <div
            data-suno-version-menu="1"
            className="absolute bottom-full left-0 z-[220] mb-2 min-w-[132px] rounded-xl border border-gray-800 bg-[#1a1a1a] p-1 shadow-2xl"
          >
            {(['4.5', '5', '5.5'] as const).map((version) => (
              <button
                key={version}
                type="button"
                onClick={() => {
                  onUpdate({
                    generation: {
                      ...node.generation,
                      audioVersion: version,
                    },
                  });
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[11px] transition-colors ${
                  audioVersion === version
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-300 hover:bg-white/[.06]'
                }`}
              >
                Suno {version}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="relative shrink-0">
        <button
          type="button"
          data-suno-mode-button="1"
          aria-expanded={openMenu === 'mode'}
          onClick={() =>
            setOpenMenu((current) => (current === 'mode' ? null : 'mode'))
          }
          className="flex h-[24.5px] w-[126.96px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/10"
        >
          <Music2 size={12} />
          <span>
            {audioMode === 'custom' ? 'Custom 自定义' : 'Single 简单模式'}
          </span>
          <ChevronDown size={10} />
        </button>
        {openMenu === 'mode' ? (
          <div
            data-suno-mode-menu="1"
            className="absolute bottom-full left-0 z-[220] mb-2 min-w-[152px] rounded-xl border border-gray-800 bg-[#1a1a1a] p-1 shadow-2xl"
          >
            {(
              [
                ['single', 'Single 简单模式'],
                ['custom', 'Custom 自定义'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  onUpdate({
                    generation: {
                      ...node.generation,
                      audioMode: mode,
                    },
                  });
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[11px] transition-colors ${
                  audioMode === mode
                    ? 'bg-white/10 text-white'
                    : 'text-zinc-300 hover:bg-white/[.06]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
        </>
      ) : null}
      {!isSunoModel ? (
        <AudioCapabilityControls
          capability={capability}
          node={node}
          onUpdate={onUpdate}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      </div>
      <button
        type="button"
        onClick={onRun}
        disabled={!canRun || node.status === 'running'}
        className="flex h-[27px] w-[67.36px] shrink-0 items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-600 transition-colors hover:bg-white/10 hover:text-gray-400 disabled:pointer-events-none disabled:opacity-50"
        title={canRun ? undefined : runDisabledReason}
      >
        {node.status === 'running' ? (
          <LoaderCircle size={10} className="animate-spin" />
        ) : null}
        GEN
      </button>
    </GeneratedDockFooter>
  );
}

function ThreeDGenerationDock({
  node,
  inputAssets,
  onUpdate,
  onRun,
  canRun,
  runDisabledReason,
  onAddAsset,
  onOpenSettings,
}: {
  node: CanvasNode;
  inputAssets: AssetItem[];
  onUpdate: (patch: Partial<CanvasNode>) => void;
  onRun: () => void;
  canRun: boolean;
  runDisabledReason?: string;
  onAddAsset: (asset: AssetItem) => Promise<void>;
  onOpenSettings: () => void;
}) {
  const models = modelCatalog.filter((model) => model.type === '3D');
  const model = models.find((candidate) => candidate.displayName === node.model);
  const capability = threeDProviderCapability(model);
  const formatOptions = threeDFormatOptions(capability);
  const meshOptions = threeDMeshOptions(capability);
  const format = formatOptions.includes(node.generation?.fileFormat ?? '')
    ? node.generation?.fileFormat ?? 'glb'
    : formatOptions[0];
  const meshLevel: 'low' | 'medium' | 'high' = meshOptions.includes(
    node.generation?.subdivisionLevel ?? '',
  )
    ? (node.generation?.subdivisionLevel as 'low' | 'medium' | 'high')
    : ((meshOptions[1] ?? meshOptions[0] ?? 'medium') as
        | 'low'
        | 'medium'
        | 'high');
  const meshLabels = {
    low: '低面数',
    medium: '中面数',
    high: '高面数',
  } as const;
  return (
    <GeneratedDockFooter type="3d-gen">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-visible">
      <GenerationModelPicker
        models={models}
        value={node.model}
        tone="3d"
        onChange={(nextModel) => {
          const nextCapability = threeDProviderCapability(nextModel);
          const nextFormats = threeDFormatOptions(nextCapability);
          const nextMeshes = threeDMeshOptions(nextCapability);
          onUpdate({
            model: nextModel.displayName,
            generation: {
              ...node.generation,
              fileFormat: nextFormats.includes(
                node.generation?.fileFormat ?? '',
              )
                ? (node.generation?.fileFormat as 'glb' | 'gltf')
                : (nextFormats[0] as 'glb' | 'gltf' | undefined),
              subdivisionLevel: nextMeshes.includes(
                node.generation?.subdivisionLevel ?? '',
              )
                ? node.generation?.subdivisionLevel
                : (nextMeshes[1] ?? nextMeshes[0]) as
                    | 'low'
                    | 'medium'
                    | 'high'
                    | undefined,
            },
          });
        }}
        trigger={
          <button
            type="button"
            data-generation-model-trigger="3d-gen"
            title={node.model}
            className="flex h-[24.5px] w-[126.53px] shrink-0 items-center gap-2 rounded-md px-2 py-1 text-[11px] font-semibold text-gray-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            <img
              src={generationProviderIcon(
                generationProvider(
                  models.find((model) => model.displayName === node.model) ??
                    models[0],
                ),
              )}
              alt=""
              className="size-4 shrink-0 rounded-full object-cover"
            />
            <span className="whitespace-nowrap">{node.model}</span>
            <ChevronDown size={12} className="shrink-0" />
          </button>
        }
      />
      {formatOptions.length > 0 ? (
        <>
      <div className="h-3 w-px shrink-0 bg-white/10" />
      <GenerationOptionMenu
        value={format ?? 'glb'}
        options={formatOptions}
        labels={{ glb: 'GLB', gltf: 'GLTF' }}
        onChange={(fileFormat) =>
          onUpdate({
            generation: {
              ...node.generation,
              fileFormat: fileFormat as 'glb' | 'gltf',
            },
          })
        }
        trigger={
          <button
            type="button"
            data-generation-control="3d-format"
            className="flex h-[24.5px] w-[76.45px] shrink-0 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
          >
            <Box size={14} className="text-cyan-400" />
            <span>{(format ?? 'glb').toUpperCase()}</span>
            <ChevronDown size={12} />
          </button>
        }
      />
        </>
      ) : null}
      {capability === 'hyper3d' ? (
        <button
          type="button"
          data-generation-control="3d-parameters"
          onClick={onOpenSettings}
          className="flex h-[24.5px] shrink-0 items-center justify-center rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
        >
          参数
        </button>
      ) : null}
      {meshOptions.length > 0 ? (
        <>
      <div className="h-3 w-px shrink-0 bg-white/10" />
      <GenerationOptionMenu
        value={meshLevel ?? 'medium'}
        options={meshOptions}
        labels={meshLabels}
        onChange={(nextMeshLevel) => {
          onUpdate({
            generation: {
              ...node.generation,
              subdivisionLevel:
                nextMeshLevel as 'low' | 'medium' | 'high',
            },
          });
        }}
        trigger={
          <button
            type="button"
            data-generation-control="3d-mesh"
            className="flex h-[24.5px] w-[85.7px] shrink-0 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-gray-200 hover:bg-white/10"
          >
            <Grid3X3 size={14} className="text-cyan-400" />
            <span className="whitespace-nowrap">
              {meshLabels[meshLevel ?? 'medium']}
            </span>
            <ChevronDown size={12} />
          </button>
        }
      />
        </>
      ) : null}
      {capability === 'tripo' ? (
        <CanvasTripoSettings
          node={node}
          inputAssets={inputAssets}
          onUpdate={onUpdate}
          onAddAsset={onAddAsset}
        />
      ) : null}
      </div>
      <button
        type="button"
        onClick={onRun}
        disabled={!canRun || node.status === 'running'}
        className="flex h-[27px] w-[67.36px] shrink-0 items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-600 transition-colors hover:bg-white/10 hover:text-gray-400 disabled:pointer-events-none disabled:opacity-50"
        title={canRun ? undefined : runDisabledReason}
      >
        {node.status === 'running' ? (
          <LoaderCircle size={10} className="animate-spin" />
        ) : null}
        GEN
      </button>
    </GeneratedDockFooter>
  );
}

function NodeSettingField({
  label,
  value,
  onChange,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: 'numeric';
}) {
  return (
    <label>
      <span className="mb-1 block text-[9px] text-zinc-500">{label}</span>
      <input
        aria-label={label}
        value={value}
        inputMode={inputMode}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 w-full rounded-md border border-zinc-200 bg-white px-2 text-[10px] dark:border-white/10 dark:bg-white/[.04]"
      />
    </label>
  );
}

function NodeSelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const normalizedOptions = options.some((option) => option.value === value)
    ? options
    : [{ value, label: value }, ...options];
  return (
    <label>
      <span className="mb-1 block text-[9px] text-zinc-500">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 w-full rounded-md border border-zinc-200 bg-white px-2 text-[10px] dark:border-white/10 dark:bg-white/[.04]"
      >
        {normalizedOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function NodeBody({
  node,
  editing,
  onEditing,
  onUpdate,
  asset,
  onUploadAsset,
}: {
  node: CanvasNode;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onUpdate: (patch: Partial<CanvasNode>) => void;
  asset?: AssetItem;
  onUploadAsset: (file: File) => void;
}) {
  if (node.collapsed) {
    const Icon = iconByType[node.type];
    return (
      <div className="flex h-full items-center gap-2 px-3 text-zinc-400">
        <Icon size={16} className={textColorByType[node.type]} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
            {node.title}
          </div>
          <div className="truncate text-[9px] text-zinc-500">
            {node.content || node.model} · 已折叠
          </div>
        </div>
      </div>
    );
  }

  if (node.type === 'text') {
    return (
      <div
        data-canvas-node-content="1"
        className="min-h-0 flex-1 select-none overflow-hidden p-4"
        onDoubleClick={() => onEditing(true)}
      >
        {editing ? (
          <textarea
            autoFocus
            value={node.content}
            onChange={(event) => onUpdate({ content: event.target.value })}
            onBlur={() => onEditing(false)}
            className="h-full w-full resize-none rounded-lg border border-zinc-200 bg-white p-2 font-mono text-xs leading-5 outline-none dark:border-white/10 dark:bg-white/[.03]"
            placeholder="Double click to edit Markdown..."
          />
        ) : (
          <div
            data-canvas-node-content-preview="1"
            className="h-full overflow-auto whitespace-pre-wrap font-mono text-[14px] leading-[1.625] text-white/15"
          >
            {node.content || 'Double click to edit Markdown...'}
          </div>
        )}
      </div>
    );
  }

  if (
    node.type === 'image-input' ||
    node.type === 'video-input' ||
    node.type === 'audio-input'
  ) {
    return (
      <div className="min-h-0 flex-1 p-4">
        {asset ? (
          node.type === 'image-input' && asset.kind === 'image' ? (
            <ImageMarkerSurface
              asset={asset}
              markers={node.markers ?? []}
              editable={Boolean(node.actionModes?.mark)}
              onChange={(markers) => onUpdate({ markers })}
            />
          ) : (
            <AssetPreview asset={asset} />
          )
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-600">
            {node.type === 'image-input' ? (
              <ImageIcon size={32} />
            ) : node.type === 'video-input' ? (
              <Film size={32} />
            ) : (
              <AudioLines size={32} />
            )}
            <label className="cursor-pointer rounded-lg bg-white/5 px-3 py-1.5 text-[10px] font-bold text-zinc-200 transition-colors hover:bg-white/10">
              {node.type === 'image-input'
                ? '选择图片'
                : node.type === 'video-input'
                  ? '选择视频'
                  : '选择音频'}
              <input
                type="file"
                accept={
                  node.type === 'image-input'
                    ? 'image/*'
                    : node.type === 'video-input'
                      ? 'video/*,image/gif,audio/*'
                      : 'audio/*'
                }
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onUploadAsset(file);
                }}
              />
            </label>
            <div className="text-[10px] text-zinc-600">
              {node.type === 'image-input'
                ? '或拖拽图片到此处'
                : node.type === 'video-input'
                  ? '或拖拽视频到此处'
                  : '或拖拽音频到此处'}
            </div>
            <span className="text-xs uppercase tracking-widest">
              {node.type === 'image-input'
                ? 'NO IMAGE'
                : node.type === 'video-input'
                  ? 'NO VIDEO'
                  : 'NO AUDIO'}
            </span>
          </div>
        )}
      </div>
    );
  }

  if (node.type === 'stage') {
    return (
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#26262b]">
        <div className="absolute inset-0 uw-stage-grid opacity-50" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-white/50">
          <Box size={34} className="mx-auto" />
          <div className="mt-2 max-w-[260px] truncate text-[10px]">
            {node.stageMannequins?.length
              ? `${(node.assetIds?.length ?? 0) + node.stageMannequins.length} 个场景对象`
              : node.assetIds?.length
                ? `${node.assetIds.length} 个 3D 模型`
                : asset?.name ?? '点击打开,编排 3D 场景'}
          </div>
        </div>
      </div>
    );
  }

  if (node.type === 'video-timeline') {
    const timeline = node.videoTimeline;
    if (asset?.kind === 'video') {
      return (
        <div className="min-h-0 flex-1 p-2">
          <AssetPreview asset={asset} />
        </div>
      );
    }
    return (
      <div className="flex min-h-0 flex-1 items-center gap-2 overflow-hidden px-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-sky-400/20 bg-sky-500/10 text-sky-400">
          <GalleryHorizontalEnd size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex items-center justify-between text-[9px] text-zinc-500">
            <span>
              {timeline?.clips.length
                ? `${timeline.clips.length} 个片段`
                : '剪辑时间线'}
            </span>
            <span className="font-mono">
              {formatVideoTimelineTime(timeline?.durationSec ?? 0)}
            </span>
          </div>
          <div className="flex h-8 w-full items-stretch gap-0.5 overflow-hidden rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-white/10 dark:bg-white/[.03]">
            {timeline?.clips.length ? (
              timeline.clips.map((clip, index) => (
                <div
                  key={clip.id}
                  className={`min-w-1 rounded-sm ${
                    index % 3 === 0
                      ? 'bg-sky-500/55'
                      : index % 3 === 1
                        ? 'bg-cyan-500/45'
                        : 'bg-indigo-500/45'
                  }`}
                  style={{ flex: Math.max(0.08, clip.duration) }}
                  title={`${clip.name} · ${clip.duration.toFixed(1)}s`}
                />
              ))
            ) : (
              <div className="grid w-full place-items-center text-[8px] uppercase tracking-[0.16em] text-zinc-500">
                No timeline clips
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (node.type === 'filmboard') {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-1.5 p-2.5">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-center rounded-md border border-dashed border-zinc-300 bg-zinc-50 text-[10px] text-zinc-400 dark:border-white/10 dark:bg-white/[.03]"
          >
            镜头 {index + 1}
          </div>
        ))}
      </div>
    );
  }

  if (node.type === 'named-route-decl' || node.type === 'named-route-ref') {
    return (
      <div className="min-h-0 flex-1 p-3">
        <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/[.06] p-3">
          <div className="text-[10px] font-medium uppercase tracking-wide text-indigo-500">
            {node.type === 'named-route-decl' ? 'Route declaration' : 'Route reference'}
          </div>
          <div className="mt-2 font-mono text-xs text-zinc-700 dark:text-zinc-300">
            {node.content}
          </div>
        </div>
      </div>
    );
  }

  if (node.type === '3d-gen') {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-zinc-600">
        <Box size={34} />
        {asset?.kind === '3d' ? (
          <>
            <div className="max-w-[260px] truncate text-xs text-zinc-400">
              {asset.name}
            </div>
            <div className="text-[10px] text-zinc-500">
              使用节点操作栏中的“3D 预览”打开模型
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 p-6">
            <Box size={48} className="text-cyan-400" />
            <label className="cursor-pointer text-sm text-zinc-400 transition-colors hover:text-zinc-200">
              No 3D Model
              <input
                type="file"
                accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onUploadAsset(file);
                  event.target.value = '';
                }}
              />
            </label>
          </div>
        )}
      </div>
    );
  }

  if (node.type === 'video-gen' && (!asset || asset.kind !== 'video')) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-gray-600">
        <Video size={32} />
        <span className="text-xs uppercase tracking-widest">NO VIDEO</span>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 p-4">
      {asset &&
      ((node.type === 'image-gen' && asset.kind === 'image') ||
        (node.type === 'video-gen' && asset.kind === 'video') ||
        (node.type === 'audio-gen' && asset.kind === 'audio')) ? (
        node.type === 'image-gen' ? (
        <div className="relative h-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-white/10 dark:bg-white/[.03]">
          <ImageMarkerSurface
            asset={asset}
            markers={node.markers ?? []}
            editable={Boolean(node.actionModes?.mark)}
            onChange={(markers) => onUpdate({ markers })}
          />
          <div className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-[9px] text-white">
            <Check size={10} />
            生成完成
          </div>
        </div>
        ) : (
          <AssetPreview asset={asset} />
        )
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
          {node.type === 'image-gen' ? (
            <ImageIcon size={32} className="text-zinc-600" />
          ) : node.type === 'video-gen' ? (
            <Film size={32} className="text-zinc-600" />
          ) : (
            <AudioLines size={32} className="text-zinc-600" />
          )}
          <div
            className={
              node.type === 'audio-gen'
                ? 'text-sm text-zinc-400'
                : 'text-xs uppercase tracking-widest text-zinc-600'
            }
          >
            {node.status === 'running'
              ? '正在生成…'
              : node.status === 'complete'
                ? node.content
                : node.type === 'image-gen'
                  ? 'NO IMAGE'
                  : node.type === 'video-gen'
                    ? 'NO VIDEO'
                    : '音频生成节点'}
          </div>
        </div>
      )}
    </div>
  );
}

const imageMarkerColors = [
  '#f59e0b',
  '#3b82f6',
  '#22c55e',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
];

function ImageMarkerSurface({
  asset,
  markers,
  editable,
  onChange,
}: {
  asset: AssetItem;
  markers: CanvasImageMarker[];
  editable: boolean;
  onChange: (markers: CanvasImageMarker[]) => void;
}) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);
  const [draft, setDraft] = useState<CanvasImageMarker | null>(null);
  const draftRef = useRef<CanvasImageMarker | null>(null);

  const pointerPosition = (event: React.PointerEvent) => {
    const bounds = surfaceRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: Math.max(
        0,
        Math.min(1, (event.clientX - bounds.left) / bounds.width),
      ),
      y: Math.max(
        0,
        Math.min(1, (event.clientY - bounds.top) / bounds.height),
      ),
    };
  };

  const beginMarker = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const position = pointerPosition(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      ...position,
      pointerId: event.pointerId,
    };
    const marker = {
      id: createId('image-marker'),
      label: '',
      x: position.x,
      y: position.y,
      width: 0,
      height: 0,
      color: imageMarkerColors[markers.length % imageMarkerColors.length],
    };
    draftRef.current = marker;
    setDraft(marker);
  };

  const updateMarker = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const position = pointerPosition(event);
    const current = draftRef.current;
    if (!current) return;
    const x = Math.min(drag.x, position.x);
    const y = Math.min(drag.y, position.y);
    const next = {
      ...current,
      x,
      y,
      width: Math.abs(position.x - drag.x),
      height: Math.abs(position.y - drag.y),
    };
    draftRef.current = next;
    setDraft(next);
  };

  const finishMarker = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = null;
    const marker = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (!marker || marker.width < 0.02 || marker.height < 0.02) return;
    const label = window.prompt(
      '标记名称',
      `标记 ${markers.length + 1}`,
    );
    if (label === null) return;
    const normalized = label.trim() || `标记 ${markers.length + 1}`;
    onChange([
      ...markers,
      {
        ...marker,
        label: normalized,
      },
    ]);
  };

  const displayedMarkers = draft ? [...markers, draft] : markers;

  return (
    <div
      ref={surfaceRef}
      data-image-marker-surface="1"
      data-image-marker-editable={editable ? 'true' : 'false'}
      className={`relative h-full min-h-28 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-white/10 dark:bg-white/[.03] ${
        editable ? 'cursor-crosshair' : ''
      }`}
      onPointerDown={beginMarker}
      onPointerMove={updateMarker}
      onPointerUp={finishMarker}
      onPointerCancel={() => {
        dragRef.current = null;
        draftRef.current = null;
        setDraft(null);
      }}
    >
      <img
        src={asset.dataUrl}
        alt={asset.name}
        className="h-full w-full object-cover"
        draggable={false}
      />
      {displayedMarkers.map((marker) => (
        <div
          key={marker.id}
          data-image-marker-id={marker.id}
          className="group/marker pointer-events-none absolute z-10 rounded border-2"
          style={{
            left: `${marker.x * 100}%`,
            top: `${marker.y * 100}%`,
            width: `${marker.width * 100}%`,
            height: `${marker.height * 100}%`,
            borderColor: marker.color,
            backgroundColor: `${marker.color}20`,
          }}
        >
          <span
            className="absolute -top-5 left-0 max-w-40 truncate rounded px-1.5 py-0.5 text-[8px] font-semibold text-white shadow"
            style={{ backgroundColor: marker.color }}
          >
            {marker.label || '新标记'}
          </span>
          {editable && marker.label && (
            <button
              type="button"
              aria-label={`删除标记 ${marker.label}`}
              className="pointer-events-auto absolute right-0.5 top-0.5 hidden size-4 place-items-center rounded-full bg-black/70 text-[10px] text-white group-hover/marker:grid"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onChange(markers.filter((item) => item.id !== marker.id));
              }}
            >
              ×
            </button>
          )}
        </div>
      ))}
      <div className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-[9px] text-white">
        <Check size={10} />
        {editable
          ? `标记模式 · ${markers.length}`
          : markers.length > 0
            ? `${markers.length} 个标记`
            : '图像'}
      </div>
    </div>
  );
}

function AssetPreview({ asset }: { asset: AssetItem }) {
  return (
    <div className="flex h-full min-h-28 flex-col overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[.03]">
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {asset.kind === 'image' ? (
          <img src={asset.dataUrl} alt={asset.name} className="h-full w-full object-contain" />
        ) : asset.kind === 'video' ? (
          <video src={asset.dataUrl} controls className="h-full w-full object-contain" />
        ) : asset.kind === 'audio' ? (
          <audio src={asset.dataUrl} controls className="w-full px-3" />
        ) : (
          <Box size={28} className="text-zinc-400" />
        )}
      </div>
      <div className="truncate border-t border-zinc-200 px-2 py-1.5 text-[10px] text-zinc-500 dark:border-white/10">
        {asset.name}
      </div>
    </div>
  );
}

