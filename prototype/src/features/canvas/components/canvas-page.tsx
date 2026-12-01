'use client';

import {
  AudioLines,
  Box,
  ChevronDown,
  CircleHelp,
  Clapperboard,
  ExternalLink,
  Film,
  GalleryHorizontalEnd,
  Hand,
  Image as ImageIcon,
  Map as MapIcon,
  MessageSquare,
  MousePointer2,
  Package,
  PanelTop,
  Plus,
  Route,
  Save,
  Settings2,
  Signpost,
  Terminal,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Modal } from '@/components/ui/modal';
import type { RichEditorMentionItem } from '@/components/composer/rich-composer-editor';
import { createId } from '@/lib/id';
import {
  requestImageGeneration,
  requestLocalDepthInferenceBatch,
} from '@/lib/api';
import { imageModels } from '@/lib/catalog';
import { normalizeTripoSettings } from '@/lib/tripo-generation';
import type {
  AssetItem,
  CanvasComment,
  CanvasDocument,
  CanvasGroup,
  CanvasNode,
  CanvasNodeType,
  CanvasWorkspace,
  ChatAttachment,
  ChatContextRef,
} from '@/lib/types';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useAssetStore } from '@/features/assets/asset-store';
import { createAssetFromFile } from '@/features/assets/asset-service';
import { downloadAssetFile } from '@/features/assets/asset-download';
import {
  createCanvasWorkflowAsset,
  instantiateCanvasWorkflowAsset,
  parseCanvasWorkflowAsset,
} from '@/features/canvas/canvas-workflow-assets';
import { registerCanvasMcpExecutor } from '@/features/canvas/canvas-mcp-bridge';
import { CANVAS_MCP_TO_AGENT_TOOL } from '@/features/canvas/canvas-mcp-tools';
import {
  cancelActiveChatRun,
  useChatSender,
} from '@/features/chat/chat-service';
import { useChatStore } from '@/features/chat/chat-store';
import { useHomeChatHandoffStore } from '@/features/chat/home-chat-handoff-store';
import { CANVAS_AGENT_TOOLS } from '@/features/chat/canvas-agent-tools';
import { registerChatToolExecutor } from '@/features/chat/chat-tool-executor-registry';
import type { ChatToolCall } from '@/lib/api';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useProEntitlementStore } from '@/features/settings/pro-entitlement-store';
import { matchesShortcut } from '@/features/settings/keyboard-shortcuts';
import { useSkillsStore } from '@/features/skills/skills-store';
import { withSkillSystemPrompt } from '@/features/skills/skill-runtime';
import { usePluginsStore } from '@/features/plugins/plugins-store';
import { usePluginPermissionsStore } from '@/features/plugins/plugin-permissions-store';
import { usePluginPreviewStore } from '@/features/plugins/plugin-preview-store';
import { reviewToolCall } from '@/features/plugins/auto-review-runtime';
import { usePromptsStore } from '@/features/settings/prompts-store';
import {
  buildPluginAgentTools,
  invokePluginAgentTool,
} from '@/features/plugins/plugin-agent-tools';
import type { PluginHostBridge } from '@/features/plugins/plugin-runtime';
import {
  nodeTypeCatalog,
} from '../domain/canvas-document';
import { CanvasNodeCard } from '@/features/canvas/components/canvas-node-card';
import { CanvasNodeFrame } from '@/features/canvas/components/canvas-node-frame';
import { CanvasHud } from '@/features/canvas/components/canvas-hud';
import { CanvasAlignmentGuides } from '@/features/canvas/components/canvas-alignment-guides';
import { CanvasConnectionDraftOverlay } from '@/features/canvas/components/canvas-connection-draft-overlay';
import { CanvasNodeActionDialog } from '@/features/canvas/components/canvas-node-action-dialog';
import {
  CanvasImageEditorDialog,
  type CanvasImageEditorResult,
} from '@/features/canvas/components/canvas-image-editor-dialog';
import { CanvasVisionActionDialog } from '@/features/canvas/components/canvas-vision-action-dialog';
import { Canvas3DPreviewDialog } from '@/features/canvas/components/canvas-3d-preview-dialog';
import { CanvasVideoEditorDialog } from '@/features/canvas/components/canvas-video-editor-dialog';
import { CanvasVideoTimelineDialog } from '@/features/canvas/components/canvas-video-timeline-dialog';
import { CanvasStructureOverlays } from '@/features/canvas/components/canvas-structure-overlays';
import { resolveCanvasNodeRunAvailability } from '@/features/canvas/canvas-run-capabilities';
import { CanvasSelectionControls } from '@/features/canvas/components/canvas-selection-island';
import { CanvasProjectFilesDialog } from '@/features/canvas/components/canvas-project-files-dialog';
import {
  AssetPanel,
  CanvasToolButton,
  CopilotPanel,
  Minimap,
  ProjectPanel,
  SavePanel,
} from '@/features/canvas/components/canvas-panels';
import { useCanvasDocuments } from '@/features/canvas/use-canvas-documents';
import { useCanvasInteractions } from '@/features/canvas/use-canvas-interactions';
import { useCanvasNodeRunner } from '@/features/canvas/use-canvas-node-runner';
import { resolveCanvasPromptContext } from '@/features/canvas/canvas-prompt-context';
import {
  buildCanvasMentionCatalog,
  canvasPromptMentionNodeIds,
  connectedCanvasInputNodeIds,
} from '@/features/canvas/canvas-mention-catalog';
import { requestCanvasReversePrompt } from '@/features/canvas/canvas-reverse-prompt';
import { useCanvasTransientStore } from '@/features/canvas/canvas-transient-store';
import {
  COMMENT_MARGIN,
  COMMENT_TITLE_BAR_HEIGHT,
  commentBounds,
  DEFAULT_COMMENT_COLOR,
  DEFAULT_GROUP_COLOR,
  groupBounds,
  nodeBounds,
  selectionBounds,
} from '@/features/canvas/canvas-structure-geometry';
import {
  getCanvasNodeAction,
  getOrderedCanvasNodeActions,
} from '@/features/canvas/canvas-node-actions';
import {
  captureVideoFramesAssets,
  captureVideoFrameAsset,
  grayscaleImageAsset,
  gridSplitImageAsset,
} from '@/features/canvas/canvas-image-operations';
import {
  generateStabilizedVideoDepthSequence,
  renderDepthSequenceVideoAsset,
} from '@/features/canvas/canvas-video-depth';
import {
  createVideoTimeline,
  createVideoTimelineWorkspace,
  normalizeVideoTimeline,
} from '@/features/canvas/canvas-video-timeline';
import { cloneStageMannequin } from '@/features/canvas/canvas-stage-mannequin';
import { readVideoAssetDuration } from '@/features/canvas/canvas-video-media';
import {
  applyVideoTimelineShotCuts,
  videoTimelineSourceKey,
} from '@/features/canvas/canvas-video-shot-detection';
import { useGenerationTaskStore } from '@/features/canvas/generation-task-store';
import {
  separateCanvasMediaSource,
} from '@/features/canvas/canvas-media-separation';
import {
  createVocalSeparationNode,
  type CanvasVocalSeparationMode,
} from '@/features/canvas/canvas-media-separation-node';
import {
  createProjectCanvasBackup,
  deleteProjectCanvasBackup,
  listProjectCanvasBackups,
  listProjectDirectory,
  readProjectCanvasBackup,
  readProjectCanvasFile,
  readProjectTextFile,
  safeProjectFileName,
  writeProjectBinaryFile,
  writeProjectCanvasFile,
  writeProjectTextFile,
} from '@/features/workspace/project-file-repository';

function pluginPathArgument(value: unknown) {
  if (!Array.isArray(value)) throw new Error('Filesystem path must be an array');
  const path = value.map(String);
  if (
    path.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('/') ||
        segment.includes('\\'),
    )
  ) {
    throw new Error('Filesystem path contains an invalid segment');
  }
  return path;
}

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

const colorByType: Record<CanvasNodeType, string> = {
  'image-input': 'emerald',
  'video-input': 'violet',
  'video-timeline': 'sky',
  'audio-input': 'cyan',
  text: 'emerald',
  'image-gen': 'violet',
  'video-gen': 'rose',
  'audio-gen': 'cyan',
  '3d-gen': 'blue',
  stage: 'orange',
  'named-route-decl': 'indigo',
  'named-route-ref': 'purple',
  filmboard: 'amber',
};

type ToolPanel = 'assets' | 'chat' | 'project' | 'save' | null;

export function CanvasPage({ projectId }: { projectId?: string }) {
  const pushToast = useShellStore((state) => state.pushToast);
  const setActiveProjectId = useShellStore(
    (state) => state.setActiveProjectId,
  );
  const createConversation = useChatStore((state) => state.createConversation);
  const branchConversation = useChatStore((state) => state.branchConversation);
  const updateConversation = useChatStore((state) => state.updateConversation);
  const removeConversation = useChatStore((state) => state.removeConversation);
  const setActiveConversationId = useChatStore(
    (state) => state.setActiveConversationId,
  );
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const conversations = useChatStore((state) => state.conversations);
  const chatRuns = useChatStore((state) => state.runs);
  const pendingHomeChatHandoff = useHomeChatHandoffStore(
    (state) => state.pending,
  );
  const claimHomeChatHandoff = useHomeChatHandoffStore(
    (state) => state.claim,
  );
  const completeHomeChatHandoff = useHomeChatHandoffStore(
    (state) => state.complete,
  );
  const sendMessage = useChatSender();
  const selectedModel = useChatStore((state) => state.selectedModel);
  const accessMode = useChatStore((state) => state.accessMode);
  const toolApprovalMode = useChatStore((state) => state.toolApprovalMode);
  const setToolApprovalMode = useChatStore((state) => state.setToolApprovalMode);
  const allSkills = useSkillsStore((state) => state.skills);
  const skills = allSkills.filter(
    (skill) =>
      skill.source !== 'project' ||
      Boolean(projectId && skill.projectId === projectId),
  );
  const plugins = usePluginsStore((state) => state.plugins);
  const pluginPermissions = usePluginPermissionsStore(
    (state) => state.grants,
  );
  const pluginPreview = usePluginPreviewStore((state) => state.preview);
  const autoReviewEnabled = plugins.some(
    (plugin) => plugin.id === 'auto-review' && plugin.enabled,
  );
  const prompts = usePromptsStore((state) => state.prompts);
  const promptAgents = usePromptsStore((state) => state.agents);
  const assets = useAssetStore((state) => state.assets);
  const assetFolders = useAssetStore((state) => state.folders);
  const addAsset = useAssetStore((state) => state.addAsset);
  const updateAsset = useAssetStore((state) => state.updateAsset);
  const removeAsset = useAssetStore((state) => state.removeAsset);
  const trashAsset = useAssetStore((state) => state.trashAsset);
  const restoreAsset = useAssetStore((state) => state.restoreAsset);
  const emptyTrash = useAssetStore((state) => state.emptyTrash);
  const createAssetFolder = useAssetStore((state) => state.createFolder);
  const renameAssetFolder = useAssetStore((state) => state.renameFolder);
  const deleteAssetFolder = useAssetStore((state) => state.deleteFolder);
  const moveAssets = useAssetStore((state) => state.moveAssets);
  const updateAssetFolderTags = useAssetStore(
    (state) => state.updateFolderTags,
  );
  const setAssetFolderCover = useAssetStore((state) => state.setFolderCover);
  const connectionStyle = useSettingsStore((state) => state.connectionStyle);
  const showMiniMap = useSettingsStore((state) => state.showMiniMap);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const defaultNodeSizeMode = useSettingsStore(
    (state) => state.defaultNodeSizeMode,
  );
  const defaultNodeWidth = useSettingsStore(
    (state) => state.defaultNodeWidth,
  );
  const defaultNodeHeight = useSettingsStore(
    (state) => state.defaultNodeHeight,
  );
  const defaultSubagentModel = useSettingsStore(
    (state) => state.defaultSubagentModel,
  );
  const defaultImageModel = useSettingsStore(
    (state) => state.defaultImageModel,
  );
  const defaultVideoModel = useSettingsStore(
    (state) => state.defaultVideoModel,
  );
  const redundancyBackup = useSettingsStore((state) => state.redundancyBackup);
  const maxBackups = useSettingsStore((state) => state.maxBackups);
  const showPerformanceHud = useSettingsStore((state) => state.showPerformanceHud);
  const showMemoryHud = useSettingsStore((state) => state.showMemoryHud);
  const performanceMode = useSettingsStore((state) => state.performanceMode);
  const viewportNodeLimit = useSettingsStore((state) => state.viewportNodeLimit);
  const proUnlocked = useProEntitlementStore(
    (state) => state.localResearchUnlocked,
  );
  const dockButtonPreferences = useSettingsStore(
    (state) => state.dockButtonPreferences,
  );
  const {
    canvasWorkspace,
    setCanvasWorkspace,
    canvasHydrated,
    canvasPersistenceError,
    document,
    tabDocuments,
    setDocument,
    createCanvasDocument,
    closeCanvasDocument,
    undoDocument,
    redoDocument,
    recordCurrentDocument,
    historyPausedRef,
  } = useCanvasDocuments(projectId);
  const runningNodesReconciledRef = useRef(false);
  useEffect(() => {
    if (!canvasHydrated || runningNodesReconciledRef.current) return;
    runningNodesReconciledRef.current = true;
    const runningCount = document.nodes.filter(
      (node) => node.status === 'running',
    ).length;
    if (runningCount === 0) return;
    setDocument((current) => ({
      ...current,
      nodes: current.nodes.map((node) =>
        node.status === 'running' ? { ...node, status: 'idle' } : node,
      ),
      updatedAt: Date.now(),
    }));
    pushToast(
      `已恢复 ${runningCount} 个中断节点，可重新运行。`,
      'default',
      '画布恢复',
    );
  }, [canvasHydrated, document.nodes, pushToast, setDocument]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(
    null,
  );
  const [highlightedCommentId, setHighlightedCommentId] = useState<
    string | null
  >(null);
  const [alignMenuOpen, setAlignMenuOpen] = useState(false);
  const [toolPanel, setToolPanel] = useState<ToolPanel>(null);
  const [groupRunningId, setGroupRunningId] = useState<string | null>(null);
  const [reversePromptState, setReversePromptState] = useState<{
    groupId: string;
    completed: number;
    total: number;
  } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [showConnections, setShowConnections] = useState(true);
  const [splitConnectMode, setSplitConnectMode] = useState(false);
  const [workflowAssetMenuOpen, setWorkflowAssetMenuOpen] = useState(false);
  const [assetSelectionMode, setAssetSelectionMode] = useState(false);
  const [backupPanelOpen, setBackupPanelOpen] = useState(false);
  const [projectBackupsLoading, setProjectBackupsLoading] = useState(false);
  const [projectBackups, setProjectBackups] = useState<
    Array<{ name: string; updatedAt: number; size: number }>
  >([]);
  const [projectFilesOpen, setProjectFilesOpen] = useState(false);
  const [pendingToolApproval, setPendingToolApproval] = useState<
    ChatToolCall | null
  >(null);
  const toolApprovalResolverRef = useRef<((approved: boolean) => void) | null>(
    null,
  );
  const previewPlugin =
    pluginPreview?.conversationId === activeConversationId
      ? pluginPreview.plugin
      : null;
  const pluginAgentTools = buildPluginAgentTools(
    [
      ...plugins.filter((plugin) => plugin.id !== previewPlugin?.id),
      ...(previewPlugin ? [previewPlugin] : []),
    ],
    pluginPermissions,
  );
  const pluginHostBridge: PluginHostBridge = {
    methods: {
      'clipboard.readText': () => navigator.clipboard.readText(),
      'clipboard.writeText': ([value]) =>
        navigator.clipboard.writeText(String(value ?? '')),
      'canvas.summary': () => ({
        id: document.id,
        name: document.name,
        selectedNodeIds: selectedIds,
        nodes: document.nodes.map((node) => ({
          id: node.id,
          type: node.type,
          title: node.title,
          status: node.status,
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
        })),
      }),
      'canvas.getNode': ([value]) => {
        const nodeId = String(value ?? '');
        const node = document.nodes.find((item) => item.id === nodeId);
        if (!node) throw new Error(`Node not found: ${nodeId}`);
        return node;
      },
      'canvas.updateNode': ([value, patchValue]) => {
        const nodeId = String(value ?? '');
        if (!document.nodes.some((node) => node.id === nodeId)) {
          throw new Error(`Node not found: ${nodeId}`);
        }
        if (!patchValue || typeof patchValue !== 'object') {
          throw new Error('Node patch must be an object');
        }
        const source = patchValue as Record<string, unknown>;
        const patch: Partial<CanvasNode> = {};
        for (const key of ['title', 'prompt', 'content', 'model'] as const) {
          if (typeof source[key] === 'string') patch[key] = source[key];
        }
        for (const key of ['x', 'y', 'width', 'height'] as const) {
          if (typeof source[key] === 'number' && Number.isFinite(source[key])) {
            patch[key] = source[key];
          }
        }
        updateNode(nodeId, patch);
        return { nodeId, patch };
      },
      'canvas.createTextNode': ([value]) => {
        const input =
          value && typeof value === 'object'
            ? (value as Record<string, unknown>)
            : {};
        const node: CanvasNode = {
          id: createId('node'),
          type: 'text',
          title:
            typeof input.title === 'string' ? input.title : 'Plugin 文本节点',
          x: typeof input.x === 'number' ? input.x : 180,
          y: typeof input.y === 'number' ? input.y : 160,
          width: typeof input.width === 'number' ? input.width : 420,
          height: typeof input.height === 'number' ? input.height : 280,
          prompt: typeof input.prompt === 'string' ? input.prompt : '',
          content: typeof input.content === 'string' ? input.content : '',
          model: selectedModel,
          status: 'idle',
          fixedText: false,
          createdAt: Date.now(),
        };
        setDocument((current) => ({
          ...current,
          nodes: [...current.nodes, node],
          updatedAt: Date.now(),
        }));
        setSelectedIds([node.id]);
        return node;
      },
      'canvas.deleteNode': ([value]) => {
        const nodeId = String(value ?? '');
        if (!document.nodes.some((node) => node.id === nodeId)) {
          throw new Error(`Node not found: ${nodeId}`);
        }
        setDocument((current) => ({
          ...current,
          nodes: current.nodes.filter((node) => node.id !== nodeId),
          edges: current.edges.filter(
            (edge) => edge.from !== nodeId && edge.to !== nodeId,
          ),
          groups: (current.groups ?? [])
            .map((group) => ({
              ...group,
              nodeIds: group.nodeIds.filter((id) => id !== nodeId),
            }))
            .filter((group) => group.nodeIds.length > 0),
          updatedAt: Date.now(),
        }));
        setSelectedIds((current) => current.filter((id) => id !== nodeId));
        return { nodeId, deleted: true };
      },
      'filesystem.list': ([value]) => {
        if (!projectId) throw new Error('No project directory is connected');
        return listProjectDirectory(projectId, pluginPathArgument(value));
      },
      'filesystem.readText': ([value]) => {
        if (!projectId) throw new Error('No project directory is connected');
        return readProjectTextFile(projectId, pluginPathArgument(value));
      },
      'filesystem.writeText': ([value, content]) => {
        if (!projectId) throw new Error('No project directory is connected');
        return writeProjectTextFile(
          projectId,
          pluginPathArgument(value),
          String(content ?? ''),
        );
      },
    },
  };
  const [chatDraft, setChatDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [nodeActionDialog, setNodeActionDialog] = useState<{
    nodeId: string;
    actionId: string;
  } | null>(null);
  const [imageEditorState, setImageEditorState] = useState<{
    nodeId: string;
    actionId:
      | 'capture'
      | 'image-editor'
      | 'image-edit'
      | 'inpaint-crop'
      | 'inpaint'
      | 'outpaint';
  } | null>(null);
  const [visionActionState, setVisionActionState] = useState<{
    nodeId: string;
    action: 'reverse-prompt' | 'analyze';
  } | null>(null);
  const [threePreviewState, setThreePreviewState] = useState<{
    nodeId: string;
    mode: 'model' | 'stage';
  } | null>(null);
  const [videoEditorState, setVideoEditorState] = useState<{
    nodeId: string;
  } | null>(null);
  const [videoTimelineEditorState, setVideoTimelineEditorState] = useState<{
    nodeId: string;
  } | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const loadCanvasRef = useRef<HTMLInputElement>(null);
  const reportedPersistenceErrorRef = useRef<string | null>(null);
  const homeChatHandoffStartedRef = useRef<string | null>(null);
  const groupRunTokenRef = useRef(0);

  useEffect(() => {
    useCanvasTransientStore.getState().reset();
  }, [document]);

  const {
    menuAt,
    closeMenu,
    selectionBox,
    panning,
    connectingFrom,
    setConnectingFrom,
    onSurfacePointerDown,
    onDoubleClick,
    onWheel,
    onContextMenu,
    startNodeDrag,
    startNodeResize,
    startConnectionDrag,
    connectTo,
    resetZoom,
    alignSelection,
    distributeSelection,
    normalizeSelectedSize,
    focusIds,
    groupSelection,
    ungroup,
    setSelectionCollapsed,
    updateComment,
    removeComment,
  } = useCanvasInteractions({
    document,
    setDocument,
    selectedIds,
    setSelectedIds,
    selectedGroupId,
    setSelectedGroupId,
    surfaceRef,
    recordCurrentDocument,
    historyPausedRef,
    undoDocument,
    redoDocument,
    onHelp: () => setHelpOpen(true),
    toggleSplitConnectMode: () => setSplitConnectMode((current) => !current),
    openWorkflowAssetMenu: () => setWorkflowAssetMenuOpen(true),
    openAssetSelectMode: () => {
      setAssetSelectionMode(true);
      setToolPanel('assets');
    },
    toggleChatPanel: () =>
      setToolPanel((current) => (current === 'chat' ? null : 'chat')),
    toggleAssetPanel: () => {
      setAssetSelectionMode(false);
      setToolPanel((current) => (current === 'assets' ? null : 'assets'));
    },
    openAlignMenu: () => setAlignMenuOpen(true),
    openScaleMenu: () => setAlignMenuOpen(true),
    onGroupCreated: (id) => {
      setSelectedGroupId(id);
      setSelectedCommentId(null);
      setHighlightedCommentId(null);
    },
    onCommentCreated: (id) => {
      setSelectedCommentId(id);
      setHighlightedCommentId(null);
      setSelectedGroupId(null);
    },
  });

  useEffect(() => {
    setActiveProjectId(projectId ?? null);
  }, [projectId, setActiveProjectId]);

  useEffect(() => {
    if (
      !canvasPersistenceError ||
      reportedPersistenceErrorRef.current === canvasPersistenceError
    ) {
      return;
    }
    reportedPersistenceErrorRef.current = canvasPersistenceError;
    pushToast(canvasPersistenceError, 'error', '画布保存失败');
  }, [canvasPersistenceError, pushToast]);

  useEffect(() => {
    useCanvasTransientStore.getState().reset();
    setSelectedGroupId(null);
    setSelectedCommentId(null);
    setAlignMenuOpen(false);
  }, [document.id]);

  const updateNode = useCallback(
    (id: string, patch: Partial<CanvasNode>) => {
      setDocument((current) => ({
        ...current,
        updatedAt: Date.now(),
        nodes: current.nodes.map((node) => (node.id === id ? { ...node, ...patch } : node)),
      }));
    },
    [setDocument],
  );
  const updateGroup = useCallback(
    (id: string, patch: Partial<CanvasGroup>) => {
      setDocument((current) => ({
        ...current,
        groups: (current.groups ?? []).map((group) =>
          group.id === id ? { ...group, ...patch } : group,
        ),
        updatedAt: Date.now(),
      }));
    },
    [setDocument],
  );
  const startGroupDrag = useCallback(
    (event: React.PointerEvent, group: CanvasGroup) => {
      event.preventDefault();
      event.stopPropagation();
      const groupNodes = document.nodes.filter((node) =>
        group.nodeIds.includes(node.id),
      );
      if (groupNodes.length === 0) return;
      const starts = new Map(
        groupNodes.map((node) => [node.id, { x: node.x, y: node.y }]),
      );
      const transient = useCanvasTransientStore.getState();
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      const move = (moveEvent: PointerEvent) => {
        if (!moved) {
          recordCurrentDocument();
          historyPausedRef.current = true;
          moved = true;
        }
        const dx = (moveEvent.clientX - startX) / document.viewport.zoom;
        const dy = (moveEvent.clientY - startY) / document.viewport.zoom;
        for (const node of groupNodes) {
          const start = starts.get(node.id);
          if (!start) continue;
          transient.setGeometry(node.id, { x: start.x + dx, y: start.y + dy });
        }
      };
      const finish = (finishEvent: PointerEvent) => {
        if (moved) {
          const dx = (finishEvent.clientX - startX) / document.viewport.zoom;
          const dy = (finishEvent.clientY - startY) / document.viewport.zoom;
          setDocument(
            (current) => ({
              ...current,
              nodes: current.nodes.map((node) => {
                const start = starts.get(node.id);
                return start
                  ? { ...node, x: start.x + dx, y: start.y + dy }
                  : node;
              }),
              updatedAt: Date.now(),
            }),
            { recordHistory: false },
          );
          window.requestAnimationFrame(() => {
            for (const node of groupNodes) transient.clearGeometry(node.id);
          });
        } else {
          for (const node of groupNodes) transient.clearGeometry(node.id);
        }
        historyPausedRef.current = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      document.nodes,
      document.viewport.zoom,
      historyPausedRef,
      recordCurrentDocument,
      setDocument,
    ],
  );
  const startCommentDrag = useCallback(
    (event: React.PointerEvent, comment: CanvasComment) => {
      event.preventDefault();
      event.stopPropagation();
      const memberIds = comment.nodeIds ?? [];
      const memberNodes = document.nodes.filter((node) =>
        memberIds.includes(node.id),
      );
      if (memberNodes.length === 0) return;
      const starts = new Map(
        memberNodes.map((node) => [node.id, { x: node.x, y: node.y }]),
      );
      const initialBounds = commentBounds(
        comment,
        memberNodes,
        useCanvasTransientStore.getState().geometryByNodeId,
      );
      const transient = useCanvasTransientStore.getState();
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      const move = (moveEvent: PointerEvent) => {
        if (!moved) {
          recordCurrentDocument();
          historyPausedRef.current = true;
          moved = true;
        }
        const dx = (moveEvent.clientX - startX) / document.viewport.zoom;
        const dy = (moveEvent.clientY - startY) / document.viewport.zoom;
        for (const node of memberNodes) {
          const start = starts.get(node.id);
          if (!start) continue;
          transient.setGeometry(node.id, { x: start.x + dx, y: start.y + dy });
        }
      };
      const finish = (finishEvent: PointerEvent) => {
        if (moved) {
          const dx =
            (finishEvent.clientX - startX) / document.viewport.zoom;
          const dy =
            (finishEvent.clientY - startY) / document.viewport.zoom;
          setDocument(
            (current) => ({
              ...current,
              nodes: current.nodes.map((node) => {
                const start = starts.get(node.id);
                return start
                  ? { ...node, x: start.x + dx, y: start.y + dy }
                  : node;
              }),
              comments: (current.comments ?? []).map((item) =>
                item.id === comment.id
                  ? {
                      ...item,
                      x: initialBounds.left + dx,
                      y: initialBounds.top + dy,
                    }
                  : item,
              ),
              updatedAt: Date.now(),
            }),
            { recordHistory: false },
          );
          window.requestAnimationFrame(() => {
            for (const node of memberNodes) transient.clearGeometry(node.id);
          });
        } else {
          for (const node of memberNodes) transient.clearGeometry(node.id);
        }
        historyPausedRef.current = false;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [
      document.nodes,
      document.viewport.zoom,
      historyPausedRef,
      recordCurrentDocument,
      setDocument,
    ],
  );
  const collectInputAssets = useCallback(
    (node: CanvasNode) => {
      const nodeIds = document.edges
        .filter((edge) => edge.to === node.id)
        .map((edge) => edge.from);
      return nodeIds
        .map((id) => document.nodes.find((item) => item.id === id))
        .flatMap((inputNode) => [
          ...(inputNode?.assetIds ?? []),
          ...(inputNode?.assetId ? [inputNode.assetId] : []),
        ])
        .map((assetId) => assets.find((asset) => asset.id === assetId))
        .filter((asset): asset is AssetItem => Boolean(asset));
    },
    [assets, document.edges, document.nodes],
  );
  const { runNode, abortNodes } = useCanvasNodeRunner({
    selectedModel,
    updateNode,
    addAsset,
    pushToast,
  });
  const runNodeWithPromptContext = useCallback(
    (
      node: CanvasNode,
      inputAssets: AssetItem[] = [],
      execution: { operation?: 'video-quality-enhance' } = {},
    ) =>
      runNode(
        resolveCanvasPromptContext(node, document.nodes),
        inputAssets,
        execution,
      ),
    [document.nodes, runNode],
  );

  const updateGroupNodeIds = (
    group: CanvasGroup,
    action: 'replace' | 'add' | 'remove' | 'clear',
  ) => {
    if (action === 'clear') {
      ungroup(group.id);
      if (selectedGroupId === group.id) setSelectedGroupId(null);
      return;
    }
    const next =
      action === 'replace'
        ? [...selectedIds]
        : action === 'add'
          ? Array.from(new Set([...group.nodeIds, ...selectedIds]))
          : group.nodeIds.filter((id) => !selectedIds.includes(id));
    if (next.length === 0) {
      ungroup(group.id);
      if (selectedGroupId === group.id) setSelectedGroupId(null);
      return;
    }
    updateGroup(group.id, { nodeIds: next });
  };

  const updateCommentNodeIds = (
    comment: CanvasComment,
    action: 'replace' | 'add' | 'remove' | 'clear',
  ) => {
    const currentIds = comment.nodeIds ?? [];
    const bounds = commentBounds(
      comment,
      document.nodes,
      useCanvasTransientStore.getState().geometryByNodeId,
    );
    if (action === 'clear') {
      updateComment(comment.id, {
        nodeIds: [],
        x: bounds.left,
        y: bounds.top,
        width: bounds.width,
        height: bounds.height,
      });
      return;
    }
    const next =
      action === 'replace'
        ? [...selectedIds]
        : action === 'add'
          ? Array.from(new Set([...currentIds, ...selectedIds]))
          : currentIds.filter((id) => !selectedIds.includes(id));
    updateComment(comment.id, {
      nodeIds: next,
      ...(next.length === 0
        ? {
            x: bounds.left,
            y: bounds.top,
            width: bounds.width,
            height: bounds.height,
          }
        : {}),
    });
  };

  const runGroup = async (group: CanvasGroup) => {
    const groupNodes = document.nodes
      .filter(
        (node) =>
          group.nodeIds.includes(node.id) &&
          ['text', 'image-gen', 'video-gen', 'audio-gen', '3d-gen'].includes(
            node.type,
          ),
      )
      .sort((left, right) => left.y - right.y || left.x - right.x);
    if (groupRunningId === group.id) {
      groupRunTokenRef.current += 1;
      abortNodes(groupNodes.map((node) => node.id));
      setGroupRunningId(null);
      pushToast('已停止整组运行。', 'default', '整组运行');
      return;
    }
    if (groupNodes.length === 0) {
      pushToast('节点组内没有可运行的生成节点。', 'default', '整组运行');
      return;
    }
    if (groupRunningId) {
      pushToast('已有节点组正在运行，请先停止。', 'default', '整组运行');
      return;
    }
    const token = groupRunTokenRef.current + 1;
    groupRunTokenRef.current = token;
    setGroupRunningId(group.id);
    try {
      for (const node of groupNodes) {
        if (groupRunTokenRef.current !== token) break;
        await runNodeWithPromptContext(node, collectInputAssets(node));
      }
    } finally {
      if (groupRunTokenRef.current === token) {
        setGroupRunningId(null);
      }
    }
  };

  const reversePromptGroup = async (group: CanvasGroup) => {
    if (reversePromptState) {
      pushToast('已有节点组正在反推提示词。', 'default', '批量反推提示词');
      return;
    }
    const imageNodes = document.nodes.filter(
      (node) =>
        group.nodeIds.includes(node.id) &&
        node.type === 'image-input' &&
        Boolean(node.assetId),
    );
    if (imageNodes.length === 0) {
      pushToast(
        '节点组内没有带图片素材的图片输入节点。',
        'default',
        '批量反推提示词',
      );
      return;
    }
    const modelId = useSettingsStore.getState().reversePromptModelId;
    if (!modelId.trim()) {
      pushToast(
        '请先在生成设置中选择反推提示词模型。',
        'error',
        '批量反推提示词',
      );
      return;
    }
    const settings = useSettingsStore.getState();
    const agent = promptAgents.find(
      (item) => item.id === settings.reversePromptAgentId,
    );
    const layout = groupBounds(
      group,
      document.nodes,
      useCanvasTransientStore.getState().geometryByNodeId,
    );
    const createdNodes: CanvasNode[] = [];
    const createdEdges: CanvasDocument['edges'] = [];
    let layoutY = (layout ? layout.top + layout.height : 0) + 48;
    let completed = 0;
    let failures = 0;
    setReversePromptState({
      groupId: group.id,
      completed: 0,
      total: imageNodes.length,
    });
    try {
      for (const node of imageNodes) {
        const current = document.nodes.find((item) => item.id === node.id);
        const asset = current?.assetId
          ? assets.find(
              (item) =>
                item.id === current.assetId && item.kind === 'image',
            )
          : undefined;
        if (!current || !asset) {
          failures += 1;
          continue;
        }
        let reversePrompt = current.reversePrompt;
        if (!reversePrompt || settings.reversePromptRewrite) {
          try {
            reversePrompt = await requestCanvasReversePrompt({
              asset,
              modelId,
              settings,
              agentPrompt: agent?.systemPrompt,
            });
            updateNode(current.id, { reversePrompt });
          } catch {
            failures += 1;
            completed += 1;
            setReversePromptState({
              groupId: group.id,
              completed,
              total: imageNodes.length,
            });
            continue;
          }
        }
        if (settings.reversePromptDistribute) {
          const formats = [
            settings.reversePromptDistributeFormats.zh
              ? { key: 'zh' as const, label: '中文', content: reversePrompt.zh }
              : null,
            settings.reversePromptDistributeFormats.en
              ? { key: 'en' as const, label: 'EN', content: reversePrompt.en }
              : null,
            settings.reversePromptDistributeFormats.json
              ? {
                  key: 'json' as const,
                  label: 'JSON',
                  content: reversePrompt.json,
                }
              : null,
          ].filter(
            (
              item,
            ): item is {
              key: 'zh' | 'en' | 'json';
              label: string;
              content: string;
            } => Boolean(item?.content),
          );
          formats.forEach((format, index) => {
            const textNode: CanvasNode = {
              id: createId('node'),
              type: 'text',
              title: `反推 · ${format.label}`,
              x: (layout?.left ?? current.x) + index * 468,
              y: layoutY,
              width: 420,
              height: 280,
              prompt: '',
              content: format.content,
              model: defaultSubagentModel || selectedModel,
              status: 'complete',
              fixedText: false,
              createdAt: Date.now(),
            };
            createdNodes.push(textNode);
            createdEdges.push({
              id: createId('edge'),
              from: current.id,
              to: textNode.id,
            });
          });
          if (formats.length > 0) layoutY += 328;
        }
        completed += 1;
        setReversePromptState({
          groupId: group.id,
          completed,
          total: imageNodes.length,
        });
      }
      if (createdNodes.length > 0) {
        setDocument((currentDoc) => ({
          ...currentDoc,
          nodes: [...currentDoc.nodes, ...createdNodes],
          edges: [...currentDoc.edges, ...createdEdges],
          updatedAt: Date.now(),
        }));
        setSelectedIds(createdNodes.map((node) => node.id));
      }
      pushToast(
        failures > 0
          ? `已完成 ${completed - failures}/${imageNodes.length} 张图片的反推，${failures} 张失败。`
          : `已完成 ${imageNodes.length} 张图片的反推提示词。`,
        failures > 0 ? 'error' : 'success',
        '批量反推提示词',
      );
    } finally {
      setReversePromptState(null);
    }
  };

  const downloadSelectedAssets = () => {
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    const assetIds = Array.from(
      new Set(
        selectedNodes.flatMap((node) => [
          ...(node.assetIds ?? []),
          ...(node.assetId ? [node.assetId] : []),
        ]),
      ),
    );
    const selectedAssets = assetIds
      .map((id) => assets.find((asset) => asset.id === id))
      .filter((asset): asset is AssetItem => Boolean(asset));
    if (selectedAssets.length === 0) {
      pushToast('所选节点没有可下载素材。', 'default', '下载全部');
      return;
    }
    void Promise.all(selectedAssets.map((asset) => downloadAssetFile(asset)))
      .then((results) => {
        const saved = results.filter(
          (result) => result !== 'cancelled',
        ).length;
        pushToast(
          saved === selectedAssets.length
            ? `已下载 ${saved} 个素材。`
            : `已下载 ${saved}/${selectedAssets.length} 个素材。`,
          saved > 0 ? 'success' : 'default',
          '下载全部',
        );
      })
      .catch((error) =>
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '下载全部',
        ),
      );
  };

  const joinSelectionToChat = () => {
    addSelectedCanvasContext();
    setToolPanel('chat');
  };

  const insertVideoTimelineNode = (
    timeline: ReturnType<typeof createVideoTimeline>,
    sourceNodes: CanvasNode[],
  ) => {
    const meta = nodeTypeCatalog.find(
      (item) => item.type === 'video-timeline',
    );
    if (!meta) return undefined;
    const bounds = selectionBounds(
      document.nodes,
      sourceNodes.map((node) => node.id),
      useCanvasTransientStore.getState().geometryByNodeId,
    );
    const node: CanvasNode = {
      id: createId('node'),
      type: 'video-timeline',
      title: '剪辑时间线',
      x: bounds ? bounds.left + bounds.width + 96 : 720,
      y: bounds ? bounds.top + 24 : 320,
      width: meta.width,
      height: meta.height,
      prompt: '',
      content: `${timeline.clips.length} 个片段`,
      model: meta.model,
      status: 'idle',
      fixedText: false,
      createdAt: Date.now(),
      videoTimeline: timeline,
      videoTimelineWorkspace: createVideoTimelineWorkspace(timeline),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, node],
      edges: [
        ...current.edges,
        ...sourceNodes.map((sourceNode) => ({
          id: createId('edge'),
          from: sourceNode.id,
          to: node.id,
        })),
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([node.id]);
    setVideoTimelineEditorState({ nodeId: node.id });
    return node;
  };

  const createTimelineFromSelectedVideos = async () => {
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    const sources = selectedNodes.flatMap((node) => {
      const asset = node.assetId
        ? assets.find(
            (candidate) =>
              candidate.id === node.assetId && candidate.kind === 'video',
          )
        : undefined;
      return asset
        ? [
            {
              node,
              asset,
            },
          ]
        : [];
    });
    if (sources.length === 0 || sources.length !== selectedNodes.length) {
      pushToast(
        '请选择只包含视频资源的节点。',
        'error',
        '创建剪辑时间线',
      );
      return;
    }
    try {
      const durations = await Promise.all(
        sources.map(async ({ asset }) => {
          try {
            return await readVideoAssetDuration(asset.dataUrl);
          } catch {
            return 0;
          }
        }),
      );
      const timeline = createVideoTimeline(
        sources.map(({ node, asset }, index) => ({
          sourceNodeId: node.id,
          assetId: asset.id,
          name: node.title || asset.name,
          durationSec: durations[index] ?? 0,
        })),
      );
      insertVideoTimelineNode(
        timeline,
        sources.map(({ node: sourceNode }) => sourceNode),
      );
      pushToast(
        `已从 ${sources.length} 个视频节点创建剪辑时间线。`,
        'success',
      );
    } catch (cause) {
      pushToast(
        cause instanceof Error ? cause.message : String(cause),
        'error',
        '创建剪辑时间线失败',
      );
    }
  };

  const createTimelineFromVideoNode = async ({
    sourceNodeId,
    sourceIn,
    sourceOut,
    cuts = [],
    visualTransform,
  }: {
    sourceNodeId: string;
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
  }) => {
    const sourceNode = document.nodes.find(
      (node) => node.id === sourceNodeId,
    );
    const asset = sourceNode?.assetId
      ? assets.find(
          (candidate) =>
            candidate.id === sourceNode.assetId && candidate.kind === 'video',
        )
      : undefined;
    if (!sourceNode || !asset) {
      throw new Error('当前视频节点的素材已不存在。');
    }
    const durationSec = await readVideoAssetDuration(asset.dataUrl);
    const created = createVideoTimeline([
      {
        sourceNodeId: sourceNode.id,
        assetId: asset.id,
        name: sourceNode.title || asset.name,
        durationSec,
        sourceIn,
        sourceOut,
      },
    ]);
    const initial = visualTransform
      ? normalizeVideoTimeline({
          ...created,
          clips: created.clips.map((clip) => ({
            ...clip,
            ...visualTransform,
          })),
        })
      : created;
    const timeline =
      cuts.length > 0
        ? applyVideoTimelineShotCuts(initial, {
            [videoTimelineSourceKey(initial.clips[0])]: cuts,
          })
        : initial;
    insertVideoTimelineNode(timeline, [sourceNode]);
    setVideoEditorState(null);
    pushToast(
      cuts.length > 0
        ? `智能剪辑检测到 ${cuts.length} 个镜头切换，已创建 ${timeline.clips.length} 个片段。`
        : '已创建完整剪辑时间线。',
      'success',
    );
  };

  const createNode = (type: CanvasNodeType) => {
    if (!menuAt) return;
    const meta = nodeTypeCatalog.find((item) => item.type === type);
    if (!meta) return;
    const useConfiguredDefault =
      defaultNodeSizeMode === 'custom' &&
      meta.width === 420 &&
      meta.height === 280;
    const node: CanvasNode = {
      id: createId('node'),
      type,
      title: meta.label,
      x: menuAt.worldX,
      y: menuAt.worldY,
      width: useConfiguredDefault ? defaultNodeWidth : meta.width,
      height: useConfiguredDefault ? defaultNodeHeight : meta.height,
      prompt: '',
      content:
        type === 'text'
          ? ''
          : type === 'video-timeline'
            ? '0 个片段'
          : type === 'named-route-decl'
            ? 'route://new-route'
            : type === 'named-route-ref'
              ? 'route://new-route'
              : '',
      model:
        type === 'image-gen'
          ? defaultImageModel
          : type === 'video-gen'
            ? defaultVideoModel
            : meta.model,
      status: 'idle',
      fixedText: false,
      ...(type === 'video-gen'
        ? {
            generation: {
              duration: 5,
              resolution: '1080P',
              ratio: '16:9',
            },
          }
        : type === '3d-gen'
          ? {
              generation: {
                subdivisionLevel: 'medium' as const,
                fileFormat: 'glb' as const,
              },
              tripo: {
                settings: normalizeTripoSettings(),
              },
            }
          : type === 'audio-gen'
            ? {
                generation: {
                  voice: 'male-qn-qingse',
                  instrumental: false,
                },
              }
            : type === 'video-timeline'
              ? {
                  videoTimeline: createVideoTimeline([]),
                  videoTimelineWorkspace: createVideoTimelineWorkspace(
                    createVideoTimeline([]),
                  ),
                }
          : {}),
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, node],
      updatedAt: Date.now(),
    }));
    setSelectedIds([node.id]);
    closeMenu();
  };

  const splitTextNode = (node: CanvasNode) => {
    const source = (node.content || node.prompt).trim();
    if (!source) {
      pushToast('当前文本节点没有可拆分的内容。', 'error', '分镜拆分');
      return;
    }
    let parts = source
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length < 2) {
      parts = source
        .split(/\n/)
        .map((part) => part.trim())
        .filter(Boolean);
    }
    if (parts.length < 2) {
      parts = source
        .split(/(?<=[。！？.!?])\s*/)
        .map((part) => part.trim())
        .filter(Boolean);
    }
    if (parts.length < 2) {
      const midpoint = Math.ceil(source.length / 2);
      parts = [source.slice(0, midpoint), source.slice(midpoint)].filter(Boolean);
    }
    const now = Date.now();
    const created = parts.map((part, index) => ({
      ...node,
      id: createId('node'),
      title: `${node.title} ${index + 1}`,
      x: node.x + node.width + 72,
      y: node.y + index * (node.height + 48),
      content: part,
      prompt: part,
      status: 'idle' as const,
      fixedText: false,
      actionModes: undefined,
      createdAt: now,
    }));
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, ...created],
      edges: [
        ...current.edges,
        ...created.map((child) => ({
          id: createId('edge'),
          from: node.id,
          to: child.id,
        })),
      ],
      updatedAt: now,
    }));
    setSelectedIds(created.map((child) => child.id));
    setNodeActionDialog(null);
    pushToast(`已拆分为 ${created.length} 个分镜节点。`, 'success');
  };

  const handleNodeAction = (node: CanvasNode, actionId: string) => {
    if (actionId.startsWith('vocal-separation:')) {
      const mode = actionId.split(':')[1] as CanvasVocalSeparationMode;
      if (mode !== 'vocals' && mode !== 'background') return;
      const sourceAsset =
        (node.assetId
          ? assets.find((asset) => asset.id === node.assetId)
          : undefined) ??
        collectInputAssets(node).find(
          (asset) => asset.kind === 'audio' || asset.kind === 'video',
        );
      if (!sourceAsset) {
        pushToast(
          '请先为当前节点添加音频或视频资源。',
          'error',
          '人声分离',
        );
        return;
      }
      const previousStatus = node.status;
      const controller = new AbortController();
      const taskId = useGenerationTaskStore.getState().startTask({
        nodeId: node.id,
        nodeType: node.type,
        kind: 'audio',
        title: node.title,
        model: 'RunningHUB',
        prompt: mode === 'vocals' ? 'extract vocals' : 'extract background',
      });
      updateNode(node.id, { status: 'running', content: '人声分离中' });
      void separateCanvasMediaSource({
        sourceNode: node,
        sourceAsset,
        mode,
        signal: controller.signal,
        onProviderTask: (providerTaskId, apiBaseUrl) =>
          useGenerationTaskStore.getState().updateTask(taskId, {
            provider: 'runninghub',
            providerTaskId,
            apiBaseUrl,
          }),
      })
        .then(async ({ asset, task }) => {
          await addAsset(asset);
          const child = createVocalSeparationNode({
            sourceNode: node,
            asset,
            mode,
            taskId: task.taskId,
            apiBaseUrl: task.apiBaseUrl,
            nodes: document.nodes,
          });
          setDocument((current) => ({
            ...current,
            nodes: [...current.nodes, child],
            edges: [
              ...current.edges,
              {
                id: createId('edge'),
                from: node.id,
                to: child.id,
              },
            ],
            updatedAt: Date.now(),
          }));
          setSelectedIds([child.id]);
          updateNode(node.id, {
            status: 'complete',
            content: '人声分离完成',
          });
          useGenerationTaskStore.getState().updateTask(taskId, {
            status: 'succeeded',
            provider: 'runninghub',
            providerTaskId: task.taskId,
            apiBaseUrl: task.apiBaseUrl,
            assetId: asset.id,
          });
          pushToast(
            `已创建「${child.title}」并自动连接到源节点。`,
            'success',
            '人声分离',
          );
        })
        .catch((error) => {
          if (controller.signal.aborted) {
            useGenerationTaskStore.getState().updateTask(taskId, {
              status: 'cancelled',
            });
            updateNode(node.id, { status: previousStatus });
            return;
          }
          const message =
            error instanceof Error ? error.message : String(error);
          useGenerationTaskStore.getState().updateTask(taskId, {
            status: 'failed',
            error: message,
          });
          updateNode(node.id, { status: previousStatus });
          pushToast(message, 'error', '人声分离失败');
        });
      return;
    }
    if (actionId === 'video-quality-enhance') {
      const inputAssets = collectInputAssets(node);
      if (!inputAssets.some((asset) => asset.kind === 'video')) {
        pushToast(
          '请先连接一个视频输入节点。',
          'error',
          '视频画质增强',
        );
        return;
      }
      void runNodeWithPromptContext(node, inputAssets, {
        operation: 'video-quality-enhance',
      });
      return;
    }
    if (actionId === 'seedance-asset') {
      setSelectedIds([node.id]);
      setAssetSelectionMode(true);
      setToolPanel('assets');
      return;
    }
    if (actionId === 'video-edit') {
      const asset = node.assetId
        ? assets.find((item) => item.id === node.assetId)
        : undefined;
      if (asset?.kind !== 'video') {
        pushToast('请先为当前节点添加视频资源。', 'error', '视频剪辑');
        return;
      }
      setVideoEditorState({ nodeId: node.id });
      return;
    }
    if (actionId === 'open-video-timeline') {
      setVideoTimelineEditorState({ nodeId: node.id });
      return;
    }
    if (actionId === 'video-depth') {
      const asset = node.assetId
        ? assets.find((item) => item.id === node.assetId)
        : undefined;
      if (asset?.kind !== 'video') {
        pushToast('请先为当前节点添加视频资源。', 'error', '黑白画面');
        return;
      }
      void createVideoDepthNode(node, asset).catch((error) =>
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '黑白画面生成失败',
        ),
      );
      return;
    }
    if (actionId === '3d-preview') {
      const asset = node.assetId
        ? assets.find((item) => item.id === node.assetId)
        : undefined;
      if (asset?.kind !== '3d') {
        pushToast('请先为 3D 节点添加 GLB/GLTF 模型。', 'error', '3D 预览');
        return;
      }
      setThreePreviewState({ nodeId: node.id, mode: 'model' });
      return;
    }
    if (actionId === 'open-stage') {
      setThreePreviewState({ nodeId: node.id, mode: 'stage' });
      return;
    }
    if (actionId === 'send-to-stage') {
      const selectedModels = document.nodes
        .filter(
          (item) =>
            item.type === '3d-gen' &&
            selectedIds.includes(item.id) &&
            item.assetId,
        )
        .map((item) => item.assetId!)
        .filter((id): id is string => Boolean(id));
      const stageAssetIds = Array.from(
        new Set([...(node.assetId ? [node.assetId] : []), ...selectedModels]),
      ).filter((id) => assets.find((asset) => asset.id === id)?.kind === '3d');
      const firstAsset = stageAssetIds[0]
        ? assets.find((asset) => asset.id === stageAssetIds[0])
        : undefined;
      const existingStages = document.nodes.filter(
        (item) => item.type === 'stage' && item.id !== node.id,
      );
      if (existingStages.length === 1) {
        const existingStage = existingStages[0];
        const mergedAssetIds = Array.from(
          new Set([
            ...(existingStage.assetIds ?? []),
            ...(existingStage.assetId ? [existingStage.assetId] : []),
            ...stageAssetIds,
          ]),
        );
        setDocument((current) => ({
          ...current,
          nodes: current.nodes.map((item) =>
            item.id === existingStage.id
              ? {
                  ...item,
                  assetId: item.assetId ?? mergedAssetIds[0],
                  assetIds: mergedAssetIds,
                  content: mergedAssetIds.length
                    ? `${mergedAssetIds.length} 个 3D 模型`
                    : '空导演台场景',
                }
              : item,
          ),
          edges: current.edges.some(
            (edge) =>
              edge.from === node.id && edge.to === existingStage.id,
          )
            ? current.edges
            : [
                ...current.edges,
                {
                  id: createId('edge'),
                  from: node.id,
                  to: existingStage.id,
                },
              ],
          updatedAt: Date.now(),
        }));
        setSelectedIds([existingStage.id]);
        pushToast(
          stageAssetIds.length
            ? `已将 ${stageAssetIds.length} 个模型并入现有导演台。`
            : '现有导演台没有新增模型。',
          stageAssetIds.length ? 'success' : 'default',
        );
        return;
      }
      const stageNode: CanvasNode = {
        id: createId('node'),
        type: 'stage',
        title: `${node.title} 导演台`,
        x: node.x + node.width + 90,
        y: node.y,
        width: 520,
        height: 360,
        prompt: '',
        content: stageAssetIds.length
          ? `${stageAssetIds.length} 个 3D 模型`
          : '空导演台场景',
        model: 'Scene',
        status: 'complete',
        fixedText: false,
        createdAt: Date.now(),
        ...(firstAsset ? { assetId: firstAsset.id, assetIds: stageAssetIds } : {}),
      };
      setDocument((current) => ({
        ...current,
        nodes: [...current.nodes, stageNode],
        edges: [
          ...current.edges,
          { id: createId('edge'), from: node.id, to: stageNode.id },
        ],
        updatedAt: Date.now(),
      }));
      setSelectedIds([stageNode.id]);
      pushToast(
        stageAssetIds.length
          ? `已置入 ${stageAssetIds.length} 个 3D 模型。`
          : '已创建空导演台节点。',
        'success',
      );
      return;
    }
    if (actionId === 'reverse-prompt' || actionId === 'analyze') {
      const asset = node.assetId
        ? assets.find((item) => item.id === node.assetId)
        : undefined;
      if (
        !asset ||
        (actionId === 'reverse-prompt'
          ? asset.kind !== 'image'
          : asset.kind !== 'video')
      ) {
        pushToast(
          actionId === 'reverse-prompt'
            ? '请先为当前节点添加图片资源。'
            : '请先为当前节点添加视频资源。',
          'error',
          actionId === 'reverse-prompt' ? '反推提示词' : '视频分析',
        );
        return;
      }
      setVisionActionState({ nodeId: node.id, action: actionId });
      return;
    }
    if (
      [
        'capture',
        'image-editor',
        'image-edit',
        'inpaint-crop',
        'inpaint',
        'outpaint',
      ].includes(actionId)
    ) {
      const asset = node.assetId
        ? assets.find((item) => item.id === node.assetId)
        : undefined;
      if (asset?.kind !== 'image') {
        pushToast('请先为当前节点添加图片资源。', 'error', '图像操作');
        return;
      }
      setImageEditorState({
        nodeId: node.id,
        actionId: actionId as NonNullable<typeof imageEditorState>['actionId'],
      });
      return;
    }
    setNodeActionDialog({ nodeId: node.id, actionId });
  };

  const gridSplitImageNode = async (node: CanvasNode, asset: AssetItem) => {
    const generatedAssets = await gridSplitImageAsset(asset);
    await Promise.all(generatedAssets.map((item) => addAsset(item)));
    const now = Date.now();
    const createdNodes = generatedAssets.map((item, index) => ({
      ...node,
      id: createId('node'),
      title: `${node.title} ${index + 1}`,
      x: node.x + node.width + 72 + (index % 3) * 210,
      y: node.y + Math.floor(index / 3) * 230,
      width: 190,
      height: 190,
      content: item.name,
      prompt: '',
      assetId: item.id,
      status: 'complete' as const,
      fixedText: false,
      actionModes: undefined,
      createdAt: now,
    }));
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, ...createdNodes],
      updatedAt: now,
    }));
    setSelectedIds(createdNodes.map((item) => item.id));
    setNodeActionDialog(null);
    pushToast('已将图片拆切为 9 个节点。', 'success');
  };

  const captureVideoFrameNode = async (
    node: CanvasNode,
    asset: AssetItem,
    timeSeconds = 0,
  ) => {
    const frame = await captureVideoFrameAsset(asset, timeSeconds);
    await addAsset(frame);
    const createdNode: CanvasNode = {
      ...node,
      id: createId('node'),
      type: 'image-input',
      title: `${node.title} 截帧`,
      x: node.x + node.width + 72,
      y: node.y,
      width: 420,
      height: 280,
      content: frame.name,
      prompt: '',
      assetId: frame.id,
      status: 'complete',
      fixedText: false,
      actionModes: undefined,
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, createdNode],
      edges: [
        ...current.edges,
        { id: createId('edge'), from: node.id, to: createdNode.id },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([createdNode.id]);
    setNodeActionDialog(null);
    pushToast(`已截取 ${timeSeconds.toFixed(2)}s 视频帧。`, 'success');
  };

  const createImageNodesFromAssets = (
    sourceNode: CanvasNode,
    generatedAssets: AssetItem[],
    titleSuffix: string,
  ) => {
    const now = Date.now();
    const createdNodes = generatedAssets.map((asset, index) => ({
      ...sourceNode,
      id: createId('node'),
      type: 'image-input' as const,
      title: `${sourceNode.title} ${titleSuffix} ${index + 1}`,
      x: sourceNode.x + sourceNode.width + 72 + (index % 3) * 210,
      y: sourceNode.y + Math.floor(index / 3) * 230,
      width: 190,
      height: 190,
      content: asset.name,
      prompt: '',
      assetId: asset.id,
      status: 'complete' as const,
      fixedText: false,
      actionModes: undefined,
      createdAt: now,
    }));
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, ...createdNodes],
      edges: [
        ...current.edges,
        ...createdNodes.map((child) => ({
          id: createId('edge'),
          from: sourceNode.id,
          to: child.id,
        })),
      ],
      updatedAt: now,
    }));
    setSelectedIds(createdNodes.map((item) => item.id));
  };

  const gridSplitVideoNode = async (node: CanvasNode, asset: AssetItem) => {
    const generatedAssets = await captureVideoFramesAssets(asset, 9);
    await Promise.all(generatedAssets.map((item) => addAsset(item)));
    createImageNodesFromAssets(node, generatedAssets, '帧');
    setNodeActionDialog(null);
    pushToast('已从视频提取 9 帧并创建图片节点。', 'success');
  };

  const createVideoDepthNode = async (node: CanvasNode, asset: AssetItem) => {
    const settings = useSettingsStore.getState();
    const providerConfigured = Boolean(
      settings.depthProviderEndpoint.trim() &&
        settings.depthProviderApiKey.trim() &&
        settings.depthProviderModel.trim(),
    );
    const localConfigured = Boolean(
      settings.depthLocalEnabled && settings.depthLocalModel.trim(),
    );
    if (providerConfigured || localConfigured) {
      const engine = providerConfigured ? 'Provider' : '本地模型';
      pushToast(
        `正在通过${engine}逐帧推断深度并执行时序稳定，请保持页面开启。`,
        'default',
        '视频深度序列',
      );
      const depthAssets = await generateStabilizedVideoDepthSequence(asset, {
        ...(providerConfigured
          ? {
              endpoint: settings.depthProviderEndpoint.trim(),
              apiKey: settings.depthProviderApiKey.trim(),
              model: settings.depthProviderModel.trim(),
            }
          : {
              inferDepthBatch: (images: string[]) =>
                requestLocalDepthInferenceBatch(
                  images,
                  settings.depthLocalModel.trim(),
                ),
            }),
        frameCount: 9,
      });
      for (const depthAsset of depthAssets) {
        await addAsset(depthAsset);
      }
      const sourceDuration = await readVideoAssetDuration(asset.dataUrl);
      const depthVideo = await renderDepthSequenceVideoAsset(
        asset,
        depthAssets,
        { durationSec: sourceDuration, fps: 12 },
      );
      await addAsset(depthVideo);
      const depthNode: CanvasNode = {
        ...node,
        id: createId('node'),
        type: 'video-gen',
        title: '黑白深度视频',
        x: node.x + node.width + 72,
        y: node.y,
        width: 420,
        height: 320,
        content: depthVideo.name,
        prompt: '',
        assetId: depthVideo.id,
        status: 'complete',
        fixedText: false,
        actionModes: undefined,
        createdAt: Date.now(),
      };
      setDocument((current) => ({
        ...current,
        nodes: [...current.nodes, depthNode],
        edges: [
          ...current.edges,
          {
            id: createId('edge'),
            from: node.id,
            to: depthNode.id,
          },
        ],
        updatedAt: Date.now(),
      }));
      setSelectedIds([depthNode.id]);
      setNodeActionDialog(null);
      pushToast(
        `已通过${engine}生成 ${depthAssets.length} 帧边缘保护时序稳定深度，并合成黑白深度视频。`,
        'success',
      );
      return;
    }
    const frame = await captureVideoFrameAsset(asset);
    let depthAsset: AssetItem;
    depthAsset = await grayscaleImageAsset(frame);
    await addAsset(depthAsset);
    const createdNode: CanvasNode = {
      ...node,
      id: createId('node'),
      type: 'image-input',
      title: `${node.title} 亮度近似`,
      x: node.x + node.width + 72,
      y: node.y,
      width: 420,
      height: 280,
      content: depthAsset.name,
      prompt: '',
      assetId: depthAsset.id,
      status: 'complete',
      fixedText: false,
      actionModes: undefined,
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, createdNode],
      edges: [
        ...current.edges,
        { id: createId('edge'), from: node.id, to: createdNode.id },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([createdNode.id]);
    pushToast(
      '未配置深度 Provider，已生成亮度近似图。',
      'success',
    );
  };

  const saveVideoClip = async (blob: Blob) => {
    if (!videoEditorState) return;
    const sourceNode = document.nodes.find(
      (node) => node.id === videoEditorState.nodeId,
    );
    if (!sourceNode) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('视频读取失败'));
      reader.readAsDataURL(blob);
    });
    const asset: AssetItem = {
      id: createId('asset'),
      name: `${sourceNode.title}-clip-${Date.now()}.webm`,
      kind: 'video',
      mimeType: blob.type || 'video/webm',
      dataUrl,
      size: blob.size,
      createdAt: Date.now(),
    };
    await addAsset(asset);
    const createdNode: CanvasNode = {
      ...sourceNode,
      id: createId('node'),
      type: 'video-gen',
      title: `${sourceNode.title} 剪辑片段`,
      x: sourceNode.x + sourceNode.width + 72,
      y: sourceNode.y,
      width: 420,
      height: 320,
      content: asset.name,
      prompt: '',
      assetId: asset.id,
      status: 'complete',
      fixedText: false,
      actionModes: undefined,
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, createdNode],
      edges: [
        ...current.edges,
        { id: createId('edge'), from: sourceNode.id, to: createdNode.id },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([createdNode.id]);
    setVideoEditorState(null);
    pushToast('视频片段已创建为新节点。', 'success');
  };

  const saveTimelineExport = async (
    blob: Blob,
    mode: 'append' | 'overwrite',
  ) => {
    if (!videoTimelineEditorState) return;
    const sourceNode = document.nodes.find(
      (node) => node.id === videoTimelineEditorState.nodeId,
    );
    if (!sourceNode) return;
    const extension = blob.type.includes('mp4')
      ? 'mp4'
      : blob.type.includes('webm')
        ? 'webm'
        : sourceNode.videoTimeline?.exportSettings.format === 'webm'
          ? 'webm'
          : 'mp4';
    const exportFileName = `${sourceNode.title}-timeline-${Date.now()}.${extension}`
      .replace(/[\\/:*?"<>|]/g, '-')
      .trim();
    let projectPath: string | undefined;
    if (projectId) {
      try {
        await writeProjectBinaryFile(
          projectId,
          ['Content', 'Exports', exportFileName],
          blob,
        );
        projectPath = `Content/Exports/${exportFileName}`;
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '时间线文件写入项目失败',
        );
      }
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('视频读取失败'));
      reader.readAsDataURL(blob);
    });
    const asset: AssetItem = {
      id: createId('asset'),
      name: exportFileName,
      kind: 'video',
      mimeType:
        blob.type ||
        (sourceNode.videoTimeline?.exportSettings.format === 'webm'
          ? 'video/webm'
          : 'video/mp4'),
      dataUrl,
      size: blob.size,
      createdAt: Date.now(),
      sourceNodeId: sourceNode.id,
      ...(projectPath ? { projectPath } : {}),
    };
    await addAsset(asset);
    if (mode === 'overwrite') {
      updateNode(sourceNode.id, {
        assetId: asset.id,
        content: asset.name,
        status: 'complete',
      });
      setVideoTimelineEditorState(null);
      pushToast('剪辑时间线已覆盖当前节点。', 'success');
      return;
    }
    const createdNode: CanvasNode = {
      id: createId('node'),
      type: 'video-gen',
      title: `${sourceNode.title} 合成视频`,
      x: sourceNode.x + sourceNode.width + 72,
      y: sourceNode.y + 20,
      width: 420,
      height: 320,
      prompt: '',
      content: asset.name,
      model: 'Timeline Export',
      status: 'complete',
      fixedText: false,
      createdAt: Date.now(),
      assetId: asset.id,
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, createdNode],
      edges: [
        ...current.edges,
        { id: createId('edge'), from: sourceNode.id, to: createdNode.id },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([createdNode.id]);
    setVideoTimelineEditorState(null);
    pushToast('时间线已合成为新的视频节点。', 'success');
  };

  const saveImageEditorResult = async (result: CanvasImageEditorResult) => {
    if (!imageEditorState) return;
    const sourceNode = document.nodes.find(
      (node) => node.id === imageEditorState.nodeId,
    );
    if (!sourceNode) return;
    const actionId = imageEditorState.actionId;
    const settings = useSettingsStore.getState();
    const imageModel =
      imageModels.find((model) => model.displayName === sourceNode.model) ??
      imageModels.find((model) => model.displayName === settings.defaultImageModel) ??
      imageModels[0];
    const override = imageModel
      ? settings.modelOverrides[imageModel.id]
      : undefined;
    const apiKey = override?.key || settings.globalApiKey;
    const baseUrl = override?.url || settings.globalBaseUrl;
    const taskId = useGenerationTaskStore.getState().startTask({
      nodeId: sourceNode.id,
      nodeType: sourceNode.type,
      kind: 'image',
      title: sourceNode.title,
      model: override?.modelName || imageModel?.modelName || sourceNode.model,
      prompt: sourceNode.prompt || sourceNode.content,
    });
    let finalDataUrl = result.dataUrl;
    let apiError = '';
    if (
      ['inpaint', 'inpaint-crop', 'outpaint'].includes(actionId) &&
      apiKey.trim() &&
      baseUrl.trim()
    ) {
      try {
        finalDataUrl = await requestImageGeneration({
          baseUrl,
          apiKey,
          model: override?.modelName || imageModel?.modelName || sourceNode.model,
          prompt:
            sourceNode.prompt ||
            sourceNode.content ||
            (actionId === 'outpaint'
              ? 'Extend this image naturally while preserving its style and composition'
              : 'Inpaint the selected area naturally while preserving the surrounding image'),
          operation:
            actionId === 'outpaint'
              ? 'outpaint'
              : actionId === 'inpaint'
                ? 'inpaint'
                : 'edit',
          referenceImages: [
            actionId === 'outpaint' ? result.dataUrl : result.sourceDataUrl,
          ],
          ...(actionId === 'inpaint' && result.maskDataUrl
            ? { mask: result.maskDataUrl }
            : {}),
        });
        useGenerationTaskStore.getState().updateTask(taskId, {
          status: 'succeeded',
        });
      } catch (error) {
        apiError = error instanceof Error ? error.message : String(error);
        useGenerationTaskStore.getState().updateTask(taskId, {
          status: 'failed',
          error: apiError,
        });
        pushToast(
          `${apiError}。已保留本地编辑结果。`,
          'error',
          'AI 图像操作失败',
        );
      }
    } else {
      useGenerationTaskStore.getState().updateTask(taskId, {
        status: 'succeeded',
      });
      if (['inpaint', 'inpaint-crop', 'outpaint'].includes(actionId)) {
        pushToast(
          '未配置图片 API，已保存本地编辑结果。',
          'success',
          '本地回退',
        );
      }
    }
    const resultLabel =
      actionId === 'capture'
        ? '截取帧'
        : actionId === 'outpaint'
          ? '扩图结果'
          : actionId === 'inpaint' || actionId === 'inpaint-crop'
            ? '局部重绘结果'
            : '编辑结果';
    const asset: AssetItem = {
      id: createId('asset'),
      name: `${sourceNode.title}-${resultLabel}-${Date.now()}.png`,
      kind: 'image',
      mimeType: 'image/png',
      dataUrl: finalDataUrl,
      size: 0,
      createdAt: Date.now(),
    };
    await addAsset(asset);
    useGenerationTaskStore.getState().updateTask(taskId, {
      status: apiError ? 'failed' : 'succeeded',
      assetId: asset.id,
      ...(apiError ? { error: apiError } : {}),
    });
    const createdNode: CanvasNode = {
      ...sourceNode,
      id: createId('node'),
      type: 'image-input',
      title: `${sourceNode.title} ${resultLabel}`,
      x: sourceNode.x + sourceNode.width + 72,
      y: sourceNode.y,
      width: 420,
      height: 280,
      content: asset.name,
      prompt: '',
      assetId: asset.id,
      status: 'complete',
      fixedText: false,
      actionModes: undefined,
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, createdNode],
      edges: [
        ...current.edges,
        { id: createId('edge'), from: sourceNode.id, to: createdNode.id },
      ],
      updatedAt: Date.now(),
    }));
    setSelectedIds([createdNode.id]);
    setImageEditorState(null);
    pushToast(`${resultLabel}已创建为新节点。`, 'success');
  };

  const createTextResultNode = (content: string, title: string) => {
    if (!visionActionState) return;
    const sourceNode = document.nodes.find(
      (node) => node.id === visionActionState.nodeId,
    );
    const node: CanvasNode = {
      id: createId('node'),
      type: 'text',
      title,
      x: (sourceNode?.x ?? document.viewport.x) + (sourceNode?.width ?? 420) + 72,
      y: sourceNode?.y ?? document.viewport.y,
      width: 420,
      height: 280,
      prompt: '',
      content,
      model: selectedModel,
      status: 'complete',
      fixedText: false,
      createdAt: Date.now(),
    };
    setDocument((current) => ({
      ...current,
      nodes: [...current.nodes, node],
      edges: sourceNode
        ? [
            ...current.edges,
            { id: createId('edge'), from: sourceNode.id, to: node.id },
          ]
        : current.edges,
      updatedAt: Date.now(),
    }));
    setSelectedIds([node.id]);
    setVisionActionState(null);
    pushToast('分析结果已创建为文本节点。', 'success');
  };

  const downloadJson = (value: unknown, fileName: string) => {
    const blob = new Blob([JSON.stringify(value, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const saveCanvas = async () => {
    const payload = {
      id: document.id,
      name: document.name,
      nodes: document.nodes,
      edges: document.edges,
      groups: document.groups ?? [],
      comments: document.comments ?? [],
      viewport: document.viewport,
      assets: assets.filter((asset) =>
        document.nodes.some((node) => node.assetId === asset.id),
      ),
      exportedAt: new Date().toISOString(),
    };
    if (projectId) {
      try {
        const written = await writeProjectCanvasFile(
          projectId,
          safeProjectFileName(document.name),
          payload,
          {
            backup: redundancyBackup,
            maxBackups,
          },
        );
        if (written) {
          pushToast('画布工程已写入项目 Workflow 目录。', 'success');
          setToolPanel(null);
          return;
        }
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '工程写入失败',
        );
      }
    }
    downloadJson(payload, `${document.name || 'canvas'}.uw.json`);
    pushToast('画布工程已导出。', 'success');
    setToolPanel(null);
  };

  const saveAllCanvas = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspace: canvasWorkspace,
      assets,
    };
    if (projectId) {
      try {
        const written = await writeProjectCanvasFile(
          projectId,
          'unlimited-works-tabs.uw.json',
          payload,
          {
            backup: redundancyBackup,
            maxBackups,
          },
        );
        if (written) {
          pushToast(
            `已将 ${canvasWorkspace.documents.length} 个画布标签写入项目目录。`,
            'success',
          );
          return;
        }
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '工程写入失败',
        );
      }
    }
    downloadJson(payload, 'unlimited-works-tabs.json');
    pushToast(`已导出 ${canvasWorkspace.documents.length} 个画布标签。`, 'success');
  };

  const loadFromProjectFolder = async () => {
    if (!projectId) {
      loadCanvasRef.current?.click();
      return;
    }
    try {
      const parsed = (await readProjectCanvasFile(
        projectId,
        safeProjectFileName(document.name),
      )) as
        | (Partial<CanvasDocument> & {
            workspace?: CanvasWorkspace;
            assets?: AssetItem[];
          })
        | null;
      if (!parsed) {
        loadCanvasRef.current?.click();
        return;
      }
      if (Array.isArray(parsed.assets)) {
        await Promise.all(parsed.assets.map((asset) => addAsset(asset)));
      }
      if (parsed.workspace?.documents?.length) {
        setCanvasWorkspace(parsed.workspace);
        setSelectedIds([]);
        setToolPanel(null);
        pushToast(
          `已从项目目录加载 ${parsed.workspace.documents.length} 个画布标签。`,
          'success',
        );
        return;
      }
      const loaded: CanvasDocument = {
        id: parsed.id ?? createId('canvas'),
        projectId,
        name: parsed.name ?? document.name,
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        comments: Array.isArray(parsed.comments) ? parsed.comments : [],
        viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 },
        updatedAt: Date.now(),
      };
      setCanvasWorkspace((current) => ({
        documents: [...current.documents, loaded],
        activeDocumentId: loaded.id,
      }));
      setSelectedIds([]);
      setToolPanel(null);
      pushToast(`已从项目目录加载「${loaded.name}」。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '项目加载失败',
      );
    }
  };

  const openProjectBackups = async () => {
    if (!projectId) {
      pushToast('请先打开真实项目文件夹。', 'error', '工程备份');
      return;
    }
    setBackupPanelOpen(true);
    setProjectBackupsLoading(true);
    try {
      const backups = await listProjectCanvasBackups(
        projectId,
        safeProjectFileName(document.name),
      );
      setProjectBackups(backups);
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '读取备份失败',
      );
    } finally {
      setProjectBackupsLoading(false);
    }
  };

  const createBackupNow = async () => {
    if (!projectId) return;
    try {
      const backupName = await createProjectCanvasBackup(
        projectId,
        safeProjectFileName(document.name),
        maxBackups,
      );
      if (!backupName) {
        throw new Error('当前工程尚未保存到项目目录，无法创建备份。');
      }
      await openProjectBackups();
      pushToast(`已创建备份 ${backupName}。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '创建备份失败',
      );
    }
  };

  const removeProjectBackup = async (backupName: string) => {
    if (!projectId) return;
    try {
      const removed = await deleteProjectCanvasBackup(projectId, backupName);
      if (!removed) throw new Error('备份删除失败。');
      await openProjectBackups();
      pushToast(`已删除备份 ${backupName}。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '删除备份失败',
      );
    }
  };

  const restoreProjectBackup = async (backupName: string) => {
    if (!projectId) return;
    try {
      const parsed = (await readProjectCanvasBackup(projectId, backupName)) as
        | (Partial<CanvasDocument> & {
            workspace?: CanvasWorkspace;
            assets?: AssetItem[];
          })
        | null;
      if (!parsed) throw new Error('备份文件无法读取');
      if (Array.isArray(parsed.assets)) {
        await Promise.all(parsed.assets.map((asset) => addAsset(asset)));
      }
      if (parsed.workspace?.documents?.length) {
        setCanvasWorkspace(parsed.workspace);
      } else {
        const loaded: CanvasDocument = {
          id: parsed.id ?? createId('canvas'),
          projectId,
          name: parsed.name ?? document.name,
          nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
          edges: Array.isArray(parsed.edges) ? parsed.edges : [],
          groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          comments: Array.isArray(parsed.comments) ? parsed.comments : [],
          viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 },
          updatedAt: Date.now(),
        };
        setCanvasWorkspace((current) => ({
          documents: current.documents.some((item) => item.id === document.id)
            ? current.documents.map((item) =>
                item.id === document.id ? loaded : item,
              )
            : [...current.documents, loaded],
          activeDocumentId: loaded.id,
        }));
      }
      setSelectedIds([]);
      setBackupPanelOpen(false);
      setToolPanel(null);
      pushToast(`已恢复备份 ${backupName}。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '恢复备份失败',
      );
    }
  };

  const loadCanvasFromProjectFile = async (
    value: unknown,
    fileName: string,
  ) => {
    const parsed = value as
      | (Partial<CanvasDocument> & {
          workspace?: CanvasWorkspace;
          assets?: AssetItem[];
        })
      | null;
    if (!parsed) throw new Error('工程文件格式无效');
    if (Array.isArray(parsed.assets)) {
      await Promise.all(parsed.assets.map((asset) => addAsset(asset)));
    }
    if (parsed.workspace?.documents?.length) {
      setCanvasWorkspace(parsed.workspace);
    } else {
      const loaded: CanvasDocument = {
        id: parsed.id ?? createId('canvas'),
        projectId,
        name: parsed.name ?? fileName.replace(/\.uw\.json$/i, '').replace(/\.json$/i, ''),
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        groups: Array.isArray(parsed.groups) ? parsed.groups : [],
        comments: Array.isArray(parsed.comments) ? parsed.comments : [],
        viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 },
        updatedAt: Date.now(),
      };
      setCanvasWorkspace((current) => ({
        documents: [...current.documents, loaded],
        activeDocumentId: loaded.id,
      }));
    }
    setSelectedIds([]);
    setProjectFilesOpen(false);
    setToolPanel(null);
    pushToast(`已加载项目文件 ${fileName}。`, 'success');
  };

  const saveRef = useRef(saveCanvas);
  const saveAllRef = useRef(saveAllCanvas);
  useEffect(() => {
    saveRef.current = saveCanvas;
    saveAllRef.current = saveAllCanvas;
  });
  useEffect(() => {
    const saveShortcut = (event: KeyboardEvent) => {
      if (matchesShortcut(event, 'saveAllTabs')) {
        event.preventDefault();
        void saveAllRef.current();
      } else if (matchesShortcut(event, 'saveCurrentTab')) {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', saveShortcut);
    return () => window.removeEventListener('keydown', saveShortcut);
  }, []);

  const conversation = conversations.find((item) => item.id === activeConversationId);
  const chatSending = Object.values(chatRuns).some(
    (run) =>
      run.status === 'running' &&
      run.conversationId === activeConversationId,
  );
  const contextRefs = conversation?.contextRefs ?? [];
  const chatAttachments = conversation?.attachments ?? [];
  const allCanvasMentionItems = buildCanvasMentionCatalog(
    document.nodes,
    assets,
  );
  const canvasMentionItems = allCanvasMentionItems.filter((item) =>
    item.markerId
      ? !contextRefs.some(
          (reference) =>
            reference.nodeId === item.nodeId &&
            reference.markerId === item.markerId,
        )
      : !contextRefs.some(
          (reference) =>
            reference.nodeId === item.nodeId && !reference.markerId,
        ),
  );
  const promptMentionCatalogForNode = useCallback(
    (node: CanvasNode) =>
      buildCanvasMentionCatalog(document.nodes, assets, {
        preferredImageNodeIds: connectedCanvasInputNodeIds(
          node.id,
          document.edges,
        ),
        markerNodeIds: canvasPromptMentionNodeIds(node, document.edges),
      }),
    [assets, document.edges, document.nodes],
  );

  const mergeContextRefs = (
    current: ChatContextRef[],
    nodes: CanvasNode[],
  ) => {
    const next = [...current];
    for (const node of nodes) {
      if (next.some((reference) => reference.nodeId === node.id)) continue;
      next.push({
        id: createId('context'),
        nodeId: node.id,
        title: node.title,
        nodeType: node.type,
      });
    }
    return next;
  };

  const addSelectedCanvasContext = () => {
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    if (selectedNodes.length === 0) {
      pushToast('请先在画布中选择节点。', 'default', '添加上下文');
      return;
    }
    const target = conversation ?? createConversation('新对话');
    updateConversation(target.id, {
      contextRefs: mergeContextRefs(target.contextRefs ?? [], selectedNodes),
    });
    pushToast(`已添加 ${selectedNodes.length} 个画布引用。`, 'success');
  };

  const addCanvasMention = (item: RichEditorMentionItem) => {
    if (!item.nodeId) return;
    const node = document.nodes.find((candidate) => candidate.id === item.nodeId);
    if (!node) return;
    const target = conversation ?? createConversation('新对话');
    const current = target.contextRefs ?? [];
    if (current.some((reference) => reference.nodeId === node.id)) return;
    updateConversation(target.id, {
      contextRefs: [
        ...current,
        {
          id: item.id,
          nodeId: node.id,
          title: node.title,
          nodeType: node.type,
          ...(item.markerId ? { markerId: item.markerId } : {}),
        },
      ],
    });
  };

  const openPromptReference = (
    sourceNodeId: string,
    referenceId: string,
  ) => {
    const sourceNode = document.nodes.find(
      (node) => node.id === sourceNodeId,
    );
    const reference = sourceNode?.promptRefs?.find(
      (item) => item.id === referenceId,
    );
    if (!reference) return;
    setSelectedGroupId(null);
    setSelectedCommentId(null);
    setAlignMenuOpen(false);
    setSelectedIds([reference.nodeId]);
  };

  const removeCanvasContext = (nodeId: string) => {
    if (!conversation) return;
    updateConversation(conversation.id, {
      contextRefs: contextRefs.filter((reference) => reference.nodeId !== nodeId),
    });
  };

  const attachConversationFile = async (file: File) => {
    try {
      const asset = await createAssetFromFile(file);
      await addAsset(asset);
      const target = conversation ?? createConversation('新对话');
      const attachment: ChatAttachment = {
        id: createId('attachment'),
        assetId: asset.id,
        name: asset.name,
        kind: asset.kind,
        mimeType: asset.mimeType,
      };
      updateConversation(target.id, {
        attachments: [...(target.attachments ?? []), attachment],
      });
      pushToast(`附件「${file.name}」已加入对话。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '附件添加失败',
      );
    }
  };

  const removeConversationAttachment = (id: string) => {
    if (!conversation) return;
    updateConversation(conversation.id, {
      attachments: (conversation.attachments ?? []).filter(
        (attachment) => attachment.id !== id,
      ),
    });
  };

  const locateCanvasContext = (nodeId: string) => {
    const node = document.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    setSelectedIds([nodeId]);
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return;
    const zoom = Math.max(0.7, document.viewport.zoom);
    setDocument(
      (current) => ({
        ...current,
        viewport: {
          zoom,
          x: rect.width / 2 - (node.x + node.width / 2) * zoom,
          y: rect.height / 2 - (node.y + node.height / 2) * zoom,
        },
      }),
      { recordHistory: false },
    );
  };

  const openChatPanel = () => {
    const target = conversation ?? createConversation('新对话');
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    if (selectedNodes.length > 0) {
      updateConversation(target.id, {
        contextRefs: mergeContextRefs(target.contextRefs ?? [], selectedNodes),
      });
    }
    setToolPanel('chat');
  };

  const toggleChatPanel = () => {
    if (toolPanel === 'chat') {
      setToolPanel(null);
      return;
    }
    openChatPanel();
  };

  const newConversation = () => {
    const next = createConversation('新对话');
    const selectedNodes = document.nodes.filter((node) =>
      selectedIds.includes(node.id),
    );
    if (selectedNodes.length > 0) {
      updateConversation(next.id, {
        contextRefs: mergeContextRefs([], selectedNodes),
      });
    }
    setChatDraft('');
  };

  const renameConversation = () => {
    if (!conversation) return;
    const title = window.prompt('对话名称', conversation.title);
    if (title?.trim()) updateConversation(conversation.id, { title: title.trim() });
  };

  const deleteConversation = (id: string) => {
    removeConversation(id);
    if (conversation?.id === id) setHistoryOpen(false);
  };
  const createConversationBranch = (id: string) => {
    const branch = branchConversation(id);
    if (branch) {
      setChatDraft('');
      setHistoryOpen(false);
      pushToast(`已从「${branch.title}」创建分支。`, 'success');
    }
  };

  const requestCanvasToolApproval = (call: ChatToolCall) =>
    new Promise<boolean>((resolve) => {
      toolApprovalResolverRef.current = resolve;
      setPendingToolApproval(call);
    });

  const resolveToolApproval = (approved: boolean) => {
    toolApprovalResolverRef.current?.(approved);
    toolApprovalResolverRef.current = null;
    setPendingToolApproval(null);
  };

  const executeCanvasAgentTool = async (
    call: ChatToolCall,
    options: { approvalAlreadyGranted?: boolean } = {},
  ) => {
    if (toolApprovalMode === 'ask' && !options.approvalAlreadyGranted) {
      const approved = await requestCanvasToolApproval(call);
      if (!approved) throw new Error('用户拒绝了该画布工具调用。');
    }
    if (toolApprovalMode === 'review' && !options.approvalAlreadyGranted) {
      const decision = await reviewToolCall(call);
      if (!decision.allow) {
        throw new Error(`自动审查拒绝了该画布工具调用：${decision.reason}`);
      }
    }
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(call.function.arguments || '{}') as Record<
        string,
        unknown
      >;
    } catch {
      throw new Error('工具参数不是有效 JSON');
    }
    const stringValue = (key: string) =>
      typeof args[key] === 'string' ? String(args[key]) : '';
    const numberValue = (key: string) =>
      typeof args[key] === 'number' ? Number(args[key]) : undefined;
    const stringArray = (key: string) =>
      Array.isArray(args[key])
        ? args[key].filter((value): value is string => typeof value === 'string')
        : [];

    const pluginTool = pluginAgentTools.find(
      (binding) => binding.callName === call.function.name,
    );
    if (pluginTool) {
      const result = await invokePluginAgentTool(
        pluginTool,
        args,
        pluginHostBridge,
      );
      return {
        ok: true,
        plugin: pluginTool.plugin.name,
        tool: pluginTool.toolName,
        result,
      };
    }

    if (call.function.name === 'create_group') {
      const nodeIds = Array.from(
        new Set(
          stringArray('nodeIds').filter((id) =>
            document.nodes.some((node) => node.id === id),
          ),
        ),
      );
      if (nodeIds.length === 0) {
        throw new Error('节点组至少需要一个有效节点。');
      }
      const groupId = createId('group');
      const colorHex = stringValue('colorHex');
      const group: CanvasGroup = {
        id: groupId,
        title: stringValue('title') || '节点组',
        nodeIds,
        collapsed: false,
        padding: 40,
        color: {
          ...DEFAULT_GROUP_COLOR,
          ...(/^#[0-9a-f]{6}$/i.test(colorHex)
            ? { hex: colorHex }
            : {}),
        },
      };
      setDocument((current) => ({
        ...current,
        groups: [...(current.groups ?? []), group],
        updatedAt: Date.now(),
      }));
      setSelectedIds([]);
      setSelectedGroupId(groupId);
      setSelectedCommentId(null);
      return { ok: true, groupId, title: group.title, nodeIds };
    }

    if (call.function.name === 'delete_group') {
      const groupId = stringValue('groupId');
      if (!(document.groups ?? []).some((group) => group.id === groupId)) {
        throw new Error(`节点组不存在：${groupId}`);
      }
      setDocument((current) => ({
        ...current,
        groups: (current.groups ?? []).filter(
          (group) => group.id !== groupId,
        ),
        updatedAt: Date.now(),
      }));
      if (selectedGroupId === groupId) setSelectedGroupId(null);
      return { ok: true, deletedGroupId: groupId };
    }

    if (call.function.name === 'create_comment_box') {
      const nodeIds = Array.from(
        new Set(
          stringArray('nodeIds').filter((id) =>
            document.nodes.some((node) => node.id === id),
          ),
        ),
      );
      const memberNodes = document.nodes.filter((node) =>
        nodeIds.includes(node.id),
      );
      const bounds = nodeBounds(memberNodes);
      if (!bounds) throw new Error('注释框至少需要一个有效节点。');
      const commentId = createId('comment');
      const comment: CanvasComment = {
        id: commentId,
        title: stringValue('title') || '注释',
        text: stringValue('text'),
        nodeIds,
        x: bounds.left - COMMENT_MARGIN,
        y:
          bounds.top -
          COMMENT_MARGIN -
          COMMENT_TITLE_BAR_HEIGHT,
        width: bounds.width + COMMENT_MARGIN * 2,
        height:
          bounds.height +
          COMMENT_MARGIN * 2 +
          COMMENT_TITLE_BAR_HEIGHT,
        color: DEFAULT_COMMENT_COLOR,
        fontColor: { hex: '#ffffff', a: 0.8 },
        fontSize: 14,
      };
      setDocument((current) => ({
        ...current,
        comments: [...(current.comments ?? []), comment],
        updatedAt: Date.now(),
      }));
      setSelectedCommentId(commentId);
      setHighlightedCommentId(null);
      setSelectedGroupId(null);
      return { ok: true, commentId, title: comment.title, nodeIds };
    }

    if (call.function.name === 'delete_comment_box') {
      const commentId = stringValue('commentId');
      if (
        !(document.comments ?? []).some(
          (comment) => comment.id === commentId,
        )
      ) {
        throw new Error(`注释框不存在：${commentId}`);
      }
      setDocument((current) => ({
        ...current,
        comments: (current.comments ?? []).filter(
          (comment) => comment.id !== commentId,
        ),
        updatedAt: Date.now(),
      }));
      if (selectedCommentId === commentId) setSelectedCommentId(null);
      return { ok: true, deletedCommentId: commentId };
    }

    if (call.function.name === 'create_text_node') {
      const selectedNode = document.nodes.find((node) =>
        selectedIds.includes(node.id),
      );
      const node: CanvasNode = {
        id: createId('node'),
        type: 'text',
        title: stringValue('title') || 'Agent 文本节点',
        x:
          numberValue('x') ??
          (selectedNode ? selectedNode.x + selectedNode.width + 72 : 160),
        y: numberValue('y') ?? (selectedNode?.y ?? 140),
        width:
          defaultNodeSizeMode === 'custom' ? defaultNodeWidth : 420,
        height:
          defaultNodeSizeMode === 'custom' ? defaultNodeHeight : 280,
        prompt: stringValue('prompt'),
        content: stringValue('content'),
        model: defaultSubagentModel || selectedModel,
        status: 'idle',
        fixedText: false,
        createdAt: Date.now(),
      };
      setDocument((current) => ({
        ...current,
        nodes: [...current.nodes, node],
        edges: selectedNode
          ? [
              ...current.edges,
              { id: createId('edge'), from: selectedNode.id, to: node.id },
            ]
          : current.edges,
        updatedAt: Date.now(),
      }));
      setSelectedIds([node.id]);
      return { ok: true, nodeId: node.id, title: node.title };
    }

    if (call.function.name === 'update_node') {
      const nodeId = stringValue('nodeId');
      if (!document.nodes.some((node) => node.id === nodeId)) {
        throw new Error(`节点不存在：${nodeId}`);
      }
      const patch: Partial<CanvasNode> = {};
      for (const key of ['title', 'prompt', 'content', 'model'] as const) {
        const value = stringValue(key);
        if (value) patch[key] = value;
      }
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        const value = numberValue(key);
        if (value !== undefined) patch[key] = value;
      }
      updateNode(nodeId, patch);
      return { ok: true, nodeId, patch };
    }

    if (call.function.name === 'connect_nodes') {
      const from = stringValue('fromNodeId');
      const to = stringValue('toNodeId');
      if (
        !document.nodes.some((node) => node.id === from) ||
        !document.nodes.some((node) => node.id === to)
      ) {
        throw new Error('连接节点不存在');
      }
      setDocument((current) => ({
        ...current,
        edges: current.edges.some(
          (edge) => edge.from === from && edge.to === to,
        )
          ? current.edges
          : [
              ...current.edges,
              { id: createId('edge'), from, to },
            ],
        updatedAt: Date.now(),
      }));
      return { ok: true, from, to };
    }

    if (call.function.name === 'delete_nodes') {
      const ids = stringArray('nodeIds');
      setDocument((current) => ({
        ...current,
        nodes: current.nodes.filter((node) => !ids.includes(node.id)),
        edges: current.edges.filter(
          (edge) => !ids.includes(edge.from) && !ids.includes(edge.to),
        ),
        groups: (current.groups ?? [])
          .map((group) => ({
            ...group,
            nodeIds: group.nodeIds.filter((id) => !ids.includes(id)),
          }))
          .filter((group) => group.nodeIds.length > 0),
        updatedAt: Date.now(),
      }));
      setSelectedIds((current) => current.filter((id) => !ids.includes(id)));
      return { ok: true, deleted: ids };
    }

    if (call.function.name === 'select_nodes') {
      const ids = stringArray('nodeIds').filter((id) =>
        document.nodes.some((node) => node.id === id),
      );
      setSelectedIds(ids);
      return { ok: true, selected: ids };
    }

    if (call.function.name === 'run_node') {
      const nodeId = stringValue('nodeId');
      const node = document.nodes.find((item) => item.id === nodeId);
      if (!node) throw new Error(`节点不存在：${nodeId}`);
      void runNodeWithPromptContext(node, collectInputAssets(node));
      return { ok: true, nodeId, status: 'started' };
    }

    throw new Error(`未知画布工具：${call.function.name}`);
  };

  const executeCanvasAgentToolRef = useRef(executeCanvasAgentTool);
  executeCanvasAgentToolRef.current = executeCanvasAgentTool;
  useEffect(() => {
    if (!activeConversationId) return;
    return registerChatToolExecutor(activeConversationId, (call) =>
      executeCanvasAgentToolRef.current(call),
    );
  }, [activeConversationId]);
  const canvasMcpSnapshotRef = useRef({ document, selectedIds });
  canvasMcpSnapshotRef.current = { document, selectedIds };
  useEffect(
    () =>
      registerCanvasMcpExecutor(async (command) => {
        const snapshot = canvasMcpSnapshotRef.current;
        if (command.toolName === 'canvas_summary') {
          return {
            canvas: {
              id: snapshot.document.id,
              name: snapshot.document.name,
              nodeCount: snapshot.document.nodes.length,
              edgeCount: snapshot.document.edges.length,
              viewport: snapshot.document.viewport,
              selectedNodeIds: snapshot.selectedIds,
            },
            nodes: snapshot.document.nodes.map((node) => ({
              id: node.id,
              type: node.type,
              title: node.title,
              model: node.model,
              status: node.status,
              x: node.x,
              y: node.y,
              width: node.width,
              height: node.height,
              prompt: node.prompt,
              content: node.content,
            })),
            edges: snapshot.document.edges.map((edge) => ({
              id: edge.id,
              from: edge.from,
              to: edge.to,
            })),
          };
        }
        const agentTool = CANVAS_MCP_TO_AGENT_TOOL[command.toolName];
        if (!agentTool) {
          throw new Error(`未知远程画布工具：${command.toolName}`);
        }
        return executeCanvasAgentToolRef.current(
          {
            id: command.id,
            type: 'function',
            function: {
              name: agentTool,
              arguments: JSON.stringify(command.arguments),
            },
          },
          { approvalAlreadyGranted: true },
        );
      }),
    [],
  );

  const sendChat = async (
    submission?: { prompt: string; conversationId?: string },
  ) => {
    const submittedPrompt = submission?.prompt ?? chatDraft;
    if (!submittedPrompt.trim()) return;
    const prompt = submittedPrompt.trim();
    let conversationId = submission?.conversationId ?? activeConversationId;
    if (!conversationId) {
      conversationId = createConversation(
        prompt.slice(0, 24) || '画布对话',
        projectId,
      ).id;
    }
    setChatDraft('');
    const chatState = useChatStore.getState();
    const activeConversation = chatState.conversations.find(
      (item) => item.id === conversationId,
    );
    if (activeConversation?.title === '新对话') {
      updateConversation(conversationId, { title: prompt.slice(0, 24) });
    }
    const referencedNodes = document.nodes.filter((node) =>
      (activeConversation?.contextRefs ?? []).some(
        (reference) =>
          reference.nodeId === node.id && !reference.markerId,
      ),
    );
    const referencedMarkers = (activeConversation?.contextRefs ?? [])
      .filter((reference) => reference.markerId)
      .flatMap((reference) => {
        const node = document.nodes.find(
          (candidate) => candidate.id === reference.nodeId,
        );
        const marker = node?.markers?.find(
          (candidate) => candidate.id === reference.markerId,
        );
        return node && marker
          ? [
              `${node.title} · ${marker.label} (${node.type}) 位置 ${(
                marker.x * 100
              ).toFixed(1)}%, ${(marker.y * 100).toFixed(1)}%`,
            ]
          : [];
      });
    const canvasContext = `画布：${document.name}\n引用节点：${
      referencedNodes.length
        ? referencedNodes
            .map(
              (node) =>
                `${node.title}(${node.type})\n提示词：${
                  node.prompt || node.content || '空'
                }`,
            )
            .join('\n---\n')
        : '未选择节点引用'
    }\n引用标记：${
      referencedMarkers.length
        ? referencedMarkers.join('\n')
        : '未选择标记引用'
    }\n连线：${document.edges.length}\n请求：${prompt}`;
    const slashName = prompt.startsWith('/') ? prompt.slice(1).split(/\s/)[0] : '';
    const slashPrompt = slashName
      ? prompts.find((prompt) => prompt.command === `/${slashName}`)
      : undefined;
    const compactCommand = prompt === '/compact';
    const attachmentAssets = (activeConversation?.attachments ?? [])
      .map((attachment) =>
        assets.find((asset) => asset.id === attachment.assetId),
      )
      .filter((asset): asset is AssetItem => Boolean(asset));
    await sendMessage({
      conversationId,
      prompt: compactCommand ? prompt : canvasContext,
      displayPrompt: prompt,
      history: activeConversation?.messages ?? [],
      systemPrompt: await withSkillSystemPrompt({
        skills,
        prompt,
        projectId,
        systemPrompt: `${
          slashPrompt
            ? `当前 Prompt 命令：${slashPrompt.command}\n${slashPrompt.description}\n\n`
            : ''
        }${
          accessMode === 'view'
            ? '你是 Unlimited Works Copilot。当前访问模式仅可查看，只能分析和建议，不能调用画布修改工具。'
            : '你是 Unlimited Works Copilot。可以直接调用画布工具创建、更新、连接、选择、删除和运行节点。执行前理解用户意图，完成后简要说明修改结果。'
        }`,
      }),
      tools:
        accessMode === 'view'
          ? undefined
          : [
              ...CANVAS_AGENT_TOOLS,
              ...pluginAgentTools.map((binding) => binding.definition),
            ],
      executeTool: executeCanvasAgentTool,
      attachmentAssets,
      localFallback: `我已经读取当前画布「${document.name}」和 ${referencedNodes.length} 个引用节点。当前未配置 API，因此仅使用本地模拟。配置 API 后可以进行真实分析。`,
    });
  };
  const sendChatRef = useRef(sendChat);
  sendChatRef.current = sendChat;

  useEffect(() => {
    const handoff = pendingHomeChatHandoff;
    if (!canvasHydrated || !handoff || !projectId) return;
    if (handoff.projectId !== projectId) return;
    if (handoff.phase === 'sending') {
      if (homeChatHandoffStartedRef.current === handoff.id) return;
      setActiveConversationId(handoff.conversationId);
      setChatDraft(handoff.prompt);
      setToolPanel('chat');
      completeHomeChatHandoff(handoff.id);
      pushToast(
        '首页任务未能继续，输入已恢复到 ChatPanel。',
        'error',
        '任务恢复',
      );
      return;
    }
    if (homeChatHandoffStartedRef.current === handoff.id) return;
    if (!claimHomeChatHandoff(handoff.id)) return;
    homeChatHandoffStartedRef.current = handoff.id;
    setActiveConversationId(handoff.conversationId);
    setChatDraft('');
    setHistoryOpen(false);
    setToolPanel('chat');
    void sendChatRef
      .current({
        prompt: handoff.prompt,
        conversationId: handoff.conversationId,
      })
      .then(() => completeHomeChatHandoff(handoff.id))
      .catch((error) => {
        completeHomeChatHandoff(handoff.id);
        setChatDraft(handoff.prompt);
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '首页任务失败',
        );
      });
  }, [
    canvasHydrated,
    claimHomeChatHandoff,
    completeHomeChatHandoff,
    pendingHomeChatHandoff,
    projectId,
    pushToast,
    setActiveConversationId,
  ]);

  const ingestAsset = async (
    file: File,
    nodeId?: string,
    folderPath = '',
  ) => {
    try {
      const created = await createAssetFromFile(file, folderPath);
      const asset: AssetItem = nodeId
        ? { ...created, sourceNodeId: nodeId }
        : created;
      await addAsset(asset);
      if (nodeId) updateNode(nodeId, { assetId: asset.id, content: asset.name });
      pushToast(`资源「${file.name}」已加入资产库。`, 'success');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : String(error), 'error', '资源过大');
    }
  };

  const findInputAssetSource = (
    targetNodeId: string,
    assetId: string,
  ) =>
    document.edges
      .filter((edge) => edge.to === targetNodeId)
      .map((edge) =>
        document.nodes.find((node) => node.id === edge.from),
      )
      .find(
        (node) =>
          node?.assetId === assetId ||
          node?.assetIds?.includes(assetId),
      );

  const focusInputAsset = (targetNodeId: string, assetId: string) => {
    const source = findInputAssetSource(targetNodeId, assetId);
    if (!source) return;
    setSelectedGroupId(null);
    setSelectedCommentId(null);
    setSelectedIds([source.id]);
  };

  const removeInputAsset = (targetNodeId: string, assetId: string) => {
    const source = findInputAssetSource(targetNodeId, assetId);
    if (!source) return;
    recordCurrentDocument();
    setDocument((current) => ({
      ...current,
      edges: current.edges.filter(
        (edge) =>
          !(edge.to === targetNodeId && edge.from === source.id),
      ),
      updatedAt: Date.now(),
    }));
    pushToast('已移除参考素材连接。', 'success');
  };

  const replaceInputAsset = (
    targetNodeId: string,
    assetId: string,
    file: File,
  ) => {
    const source = findInputAssetSource(targetNodeId, assetId);
    if (!source) {
      pushToast('未找到参考素材来源节点。', 'error');
      return;
    }
    void ingestAsset(file, source.id);
  };

  const saveSelectedWorkflow = async () => {
    if (selectedIds.length === 0) {
      pushToast('请先选择要保存的节点。', 'error', '保存工作流资产');
      return;
    }
    const name = window.prompt(
      '工作流资产名称',
      `${document.name} 工作流`,
    );
    if (name === null) return;
    try {
      const asset = createCanvasWorkflowAsset({
        name,
        document,
        nodeIds: selectedIds,
      });
      await addAsset(asset);
      setWorkflowAssetMenuOpen(false);
      pushToast(`工作流「${asset.name}」已保存到资产库。`, 'success');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '保存工作流资产失败',
      );
    }
  };

  const importWorkflowAsset = (asset: AssetItem) => {
    try {
      const payload = parseCanvasWorkflowAsset(asset);
      const offset = 160 + (assets.filter((item) => item.kind === 'workflow').length % 5) * 40;
      const inserted = instantiateCanvasWorkflowAsset(payload, {
        offset: { x: offset, y: offset },
      });
      setDocument((current) => ({
        ...current,
        nodes: [...current.nodes, ...inserted.nodes],
        edges: [...current.edges, ...inserted.edges],
        groups: [...(current.groups ?? []), ...inserted.groups],
        comments: [...(current.comments ?? []), ...inserted.comments],
        updatedAt: Date.now(),
      }));
      setSelectedIds(inserted.nodes.map((node) => node.id));
      pushToast(
        `已导入工作流「${payload.name}」，共 ${inserted.nodes.length} 个节点。`,
        'success',
      );
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '导入工作流资产失败',
      );
    }
  };

  const focusAssetSource = (asset: AssetItem) => {
    const sourceId = asset.sourceNodeId?.trim();
    const sourceNode = sourceId
      ? document.nodes.find((node) => node.id === sourceId)
      : undefined;
    if (!sourceNode) {
      pushToast(
        '该资产没有可定位的画布来源节点。',
        'default',
        '聚焦资产节点',
      );
      return;
    }
    setSelectedIds([sourceNode.id]);
    setSelectedGroupId(null);
    setSelectedCommentId(null);
    focusIds([sourceNode.id]);
  };

  const assignAssetToSelectedNode = (asset: AssetItem) => {
    const target = document.nodes.find((node) => selectedIds.includes(node.id));
    if (!target) {
      pushToast('请先在画布中选择一个节点。', 'error', '选择资产');
      return;
    }
    const expectedKind: AssetItem['kind'] | null =
      target.type === 'image-input' || target.type === 'image-gen'
        ? 'image'
        : target.type === 'video-input' || target.type === 'video-gen'
          ? 'video'
          : target.type === 'audio-input' || target.type === 'audio-gen'
            ? 'audio'
            : target.type === '3d-gen' || target.type === 'stage'
              ? '3d'
              : null;
    if (expectedKind && asset.kind !== expectedKind) {
      pushToast(
        `当前节点需要 ${expectedKind} 类型资产。`,
        'error',
        '资产类型不匹配',
      );
      return;
    }
    updateNode(target.id, {
      assetId: asset.id,
      content: asset.name,
      status: 'complete',
    });
    setAssetSelectionMode(false);
    pushToast(`已将资产「${asset.name}」应用到节点。`, 'success');
  };

  const actionNode = nodeActionDialog
    ? document.nodes.find((node) => node.id === nodeActionDialog.nodeId)
    : undefined;
  const actionDefinition =
    actionNode && nodeActionDialog
      ? getCanvasNodeAction(actionNode.type, nodeActionDialog.actionId)
      : undefined;
  const actionAsset = actionNode?.assetId
    ? assets.find((asset) => asset.id === actionNode.assetId)
    : undefined;
  const actionCompareAssets = actionNode
    ? Array.from(
        new Set([
          ...(actionNode.assetId ? [actionNode.assetId] : []),
          ...document.edges
            .filter(
              (edge) =>
                edge.from === actionNode.id || edge.to === actionNode.id,
            )
            .map((edge) =>
              document.nodes.find(
                (node) => node.id === (edge.from === actionNode.id ? edge.to : edge.from),
              ),
            )
            .filter((node): node is CanvasNode => Boolean(node))
            .flatMap((node) => [
              ...(node.assetIds ?? []),
              ...(node.assetId ? [node.assetId] : []),
            ]),
        ]),
      )
        .map((assetId) => assets.find((asset) => asset.id === assetId))
        .filter(
          (asset): asset is AssetItem => asset?.kind === 'image',
        )
    : [];
  const imageEditorNode = imageEditorState
    ? document.nodes.find((node) => node.id === imageEditorState.nodeId)
    : undefined;
  const imageEditorAsset = imageEditorNode?.assetId
    ? assets.find((asset) => asset.id === imageEditorNode.assetId)
    : undefined;
  const visionNode = visionActionState
    ? document.nodes.find((node) => node.id === visionActionState.nodeId)
    : undefined;
  const visionAsset = visionNode?.assetId
    ? assets.find((asset) => asset.id === visionNode.assetId)
    : undefined;
  const threePreviewNode = threePreviewState
    ? document.nodes.find((node) => node.id === threePreviewState.nodeId)
    : undefined;
  const threePreviewAsset = threePreviewNode?.assetId
    ? assets.find((asset) => asset.id === threePreviewNode.assetId)
    : undefined;
  const threePreviewAssets =
    threePreviewNode && threePreviewState?.mode === 'stage'
      ? Array.from(
          new Set([
            ...(threePreviewNode.assetIds ?? []),
            ...(threePreviewNode.assetId ? [threePreviewNode.assetId] : []),
            ...document.edges
              .filter((edge) => edge.to === threePreviewNode.id)
              .map((edge) =>
                document.nodes.find(
                  (node) => node.id === edge.from && node.type === '3d-gen',
                ),
              )
              .filter((node): node is CanvasNode => Boolean(node))
              .flatMap((node) => [
                ...(node.assetIds ?? []),
                ...(node.assetId ? [node.assetId] : []),
              ]),
          ]),
        )
          .map((id) => assets.find((asset) => asset.id === id))
          .filter((asset): asset is AssetItem => asset?.kind === '3d')
      : threePreviewAsset
        ? [threePreviewAsset]
        : [];
  const videoEditorNode = videoEditorState
    ? document.nodes.find((node) => node.id === videoEditorState.nodeId)
    : undefined;
  const videoEditorAsset = videoEditorNode?.assetId
    ? assets.find((asset) => asset.id === videoEditorNode.assetId)
    : undefined;
  const videoTimelineEditorNode = videoTimelineEditorState
    ? document.nodes.find(
        (node) => node.id === videoTimelineEditorState.nodeId,
      )
    : undefined;
  const collapsedNodeIds = new Set(
    (document.groups ?? [])
      .filter((group) => group.collapsed)
      .flatMap((group) => group.nodeIds),
  );
  const workflowActions = Array.from(
    new Map(
      document.nodes
        .filter((node) => selectedIds.includes(node.id))
        .flatMap((node) =>
          getOrderedCanvasNodeActions(
            node.type,
            dockButtonPreferences[node.type],
          ).map((action) => [action.id, action] as const),
        ),
    ).values(),
  );
  const selectedAssetCount = new Set(
    document.nodes
      .filter((node) => selectedIds.includes(node.id))
      .flatMap((node) => [
        ...(node.assetIds ?? []),
        ...(node.assetId ? [node.assetId] : []),
      ]),
  ).size;
  const selectedNodes = document.nodes.filter((node) =>
    selectedIds.includes(node.id),
  );
  const selectedVideoNodeCount = selectedNodes.filter((node) => {
    const asset = node.assetId
      ? assets.find(
          (candidate) =>
            candidate.id === node.assetId && candidate.kind === 'video',
        )
      : undefined;
    return Boolean(asset);
  }).length;
  const canCollapseSelection =
    selectedNodes.length > 2 &&
    selectedNodes.some((node) => !node.collapsed);
  const canExpandSelection =
    selectedNodes.length > 0 &&
    selectedNodes.some((node) => node.collapsed);
  const performanceActive =
    performanceMode === 'global' ||
    (performanceMode === 'auto' && document.nodes.length > viewportNodeLimit);
  const surfaceBounds = surfaceRef.current?.getBoundingClientRect();
  const viewportNodeCount = surfaceBounds
    ? document.nodes.filter((node) => {
        const screenX =
          node.x * document.viewport.zoom + document.viewport.x;
        const screenY =
          node.y * document.viewport.zoom + document.viewport.y;
        const screenWidth = node.width * document.viewport.zoom;
        const screenHeight = node.height * document.viewport.zoom;
        return (
          screenX < surfaceBounds.width &&
          screenY < surfaceBounds.height &&
          screenX + screenWidth > 0 &&
          screenY + screenHeight > 0
        );
      }).length
    : 0;
  const handleSurfacePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    setSelectedGroupId(null);
    setSelectedCommentId(null);
    setAlignMenuOpen(false);
    onSurfacePointerDown(event);
  };

  if (!canvasHydrated) {
    return (
      <main className="uw-canvas-workspace grid h-full place-items-center overflow-hidden bg-[#111113]">
        <div className="rounded-xl border border-white/10 bg-[#1b1b1d] px-4 py-3 text-xs text-zinc-400">
          正在加载画布…
        </div>
      </main>
    );
  }

  return (
    <main
      className={`uw-canvas-workspace relative h-full overflow-hidden ${
        performanceActive ? 'uw-performance-mode' : ''
      }`}
    >
      <div
        ref={surfaceRef}
        data-canvas-surface="1"
        data-canvas-split-mode={splitConnectMode ? 'true' : 'false'}
        className={`absolute inset-0 overflow-hidden ${panning ? 'cursor-grabbing' : 'cursor-default'} ${
          document.viewport.zoom < 0.8 ? 'uw-canvas-dots-small' : 'uw-canvas-dots'
        } dark:bg-[#09090b] light:bg-[#f4f4f5]`}
        onPointerDown={handleSurfacePointerDown}
        onDoubleClick={onDoubleClick}
        onWheel={onWheel}
        onContextMenu={onContextMenu}
      >
        <div
          className="uw-canvas-world absolute left-0 top-0"
          style={{
            width: 8000,
            height: 8000,
            transform: `translate(${document.viewport.x}px, ${document.viewport.y}px) scale(${document.viewport.zoom})`,
            transformOrigin: '0 0',
          }}
        >
          <CanvasStructureOverlays
            groups={document.groups ?? []}
            comments={document.comments ?? []}
            nodes={document.nodes}
            zoom={document.viewport.zoom}
            projectConnected={Boolean(projectId)}
            proUnlocked={proUnlocked}
            selectedIds={selectedIds}
            selectedGroupId={selectedGroupId}
            selectedCommentId={selectedCommentId}
            highlightedCommentId={highlightedCommentId}
            groupRunningId={groupRunningId}
            reversePromptState={reversePromptState}
            onSelectGroup={(group) => {
              setSelectedGroupId(group.id);
              setSelectedCommentId(null);
              setHighlightedCommentId(null);
            }}
            onGroupDrag={startGroupDrag}
            onUpdateGroup={updateGroup}
            onUngroup={(id) => {
              ungroup(id);
              if (selectedGroupId === id) setSelectedGroupId(null);
            }}
            onRunGroup={(group) => void runGroup(group)}
            onReversePromptGroup={(group) =>
              void reversePromptGroup(group)
            }
            onGroupNodeAction={updateGroupNodeIds}
            onSelectComment={(comment) => {
              setSelectedCommentId(comment.id);
              setHighlightedCommentId(comment.id);
              setSelectedGroupId(null);
            }}
            onCommentDrag={startCommentDrag}
            onUpdateComment={updateComment}
            onRemoveComment={removeComment}
            onCommentNodeAction={updateCommentNodeIds}
          />
          {showConnections && (
            <svg
              data-canvas-connections="1"
              className={`absolute inset-0 z-[20] overflow-visible ${
                splitConnectMode ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              {document.edges.map((edge) => {
                const from = document.nodes.find((node) => node.id === edge.from);
                const to = document.nodes.find((node) => node.id === edge.to);
                if (
                  !from ||
                  !to ||
                  collapsedNodeIds.has(from.id) ||
                  collapsedNodeIds.has(to.id)
                ) {
                  return null;
                }
                const x1 = from.x + from.width;
                const y1 = from.y + (from.collapsed ? 64 : from.height) / 2;
                const x2 = to.x;
                const y2 = to.y + (to.collapsed ? 64 : to.height) / 2;
                const dx = Math.abs(x2 - x1) * 0.5;
                const path =
                  connectionStyle === 'straight'
                    ? `M ${x1} ${y1} L ${x2} ${y2}`
                    : connectionStyle === 'orthogonal'
                      ? `M ${x1} ${y1} H ${(x1 + x2) / 2} V ${y2} H ${x2}`
                      : `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                return (
                  <path
                    key={edge.id}
                    d={path}
                    fill="none"
                    stroke={
                      splitConnectMode
                        ? 'rgba(244,63,94,.8)'
                        : 'rgba(255,255,255,.5)'
                    }
                    strokeWidth={splitConnectMode ? 3 : 2}
                    vectorEffect="non-scaling-stroke"
                    className={splitConnectMode ? 'cursor-pointer' : ''}
                    onClick={() => {
                      if (!splitConnectMode) return;
                      setDocument((current) => ({
                        ...current,
                        edges: current.edges.filter((item) => item.id !== edge.id),
                        updatedAt: Date.now(),
                      }));
                      pushToast('连线已断开。', 'success');
                    }}
                  />
                );
              })}
            </svg>
          )}
          {document.nodes.filter((node) => !collapsedNodeIds.has(node.id)).map((node) => {
            const inputAssets = collectInputAssets(node);
            const runAvailability = resolveCanvasNodeRunAvailability({
              node,
              projectConnected: Boolean(projectId),
              proUnlocked,
              inputAssets,
            });
            return (
            <CanvasNodeFrame
              key={node.id}
              node={node}
              selected={selectedIds.includes(node.id)}
            >
              <CanvasNodeCard
                node={node}
                selected={selectedIds.includes(node.id)}
                showActions={selectedIds.length === 1}
                connecting={connectingFrom === node.id}
                canRun={runAvailability.enabled}
                runDisabledReason={runAvailability.reason}
                onHeaderPointerDown={(event) => {
                  setSelectedGroupId(null);
                  setSelectedCommentId(null);
                  setAlignMenuOpen(false);
                  startNodeDrag(event, node);
                }}
                onUpdate={(patch) => updateNode(node.id, patch)}
                onRun={() =>
                  runNodeWithPromptContext(node, inputAssets)
                }
                onSelect={(additive) => {
                  setSelectedGroupId(null);
                  setSelectedCommentId(null);
                  setAlignMenuOpen(false);
                  setSelectedIds((current) =>
                    additive
                      ? current.includes(node.id)
                        ? current.filter((id) => id !== node.id)
                        : [...current, node.id]
                      : [node.id],
                  );
                }}
                onInputPort={() => connectTo(node.id)}
                onOutputPort={() => setConnectingFrom(node.id)}
                onOutputDragStart={(event) =>
                  startConnectionDrag(event, node.id)
                }
                onResize={(event, edge) =>
                  startNodeResize(event, node, edge)
                }
                onAction={(actionId) => handleNodeAction(node, actionId)}
                promptMentionItems={promptMentionCatalogForNode(node)}
                referenceMentionItems={allCanvasMentionItems}
                onPromptReferenceClick={openPromptReference}
                assets={assets}
                inputAssets={collectInputAssets(node)}
                onUploadAsset={(file) => void ingestAsset(file, node.id)}
                onAddAsset={addAsset}
                onFocusInputAsset={(assetId) =>
                  focusInputAsset(node.id, assetId)
                }
                onRemoveInputAsset={(assetId) =>
                  removeInputAsset(node.id, assetId)
                }
                onReplaceInputAsset={(assetId, file) =>
                  replaceInputAsset(node.id, assetId, file)
                }
              />
            </CanvasNodeFrame>
            );
          })}
          <CanvasAlignmentGuides />
        </div>

        <CanvasConnectionDraftOverlay />

        {selectionBox && (
          <div
            className="pointer-events-none absolute z-[240] rounded-md border border-blue-500/50 bg-blue-500/10"
            style={{
              left: selectionBox.x,
              top: selectionBox.y,
              width: selectionBox.width,
              height: selectionBox.height,
            }}
          />
        )}

        <CanvasSelectionControls
          nodes={document.nodes}
          selectedIds={selectedIds}
          viewport={document.viewport}
          viewportWidth={surfaceBounds?.width ?? 1272}
          alignMenuOpen={alignMenuOpen}
          onCloseAlignMenu={() => setAlignMenuOpen(false)}
          onJoinChat={joinSelectionToChat}
          onGroup={() => {
            const id = groupSelection();
            if (id) {
              setSelectedGroupId(id);
              setSelectedIds([]);
            }
            setAlignMenuOpen(false);
          }}
          onCreateTimeline={() => void createTimelineFromSelectedVideos()}
          onDownload={downloadSelectedAssets}
          downloadDisabled={selectedAssetCount === 0}
          canCollapse={canCollapseSelection}
          canExpand={canExpandSelection}
          onCollapse={() => setSelectionCollapsed(true)}
          onExpand={() => setSelectionCollapsed(false)}
          canCreateTimeline={
            selectedNodes.length > 0 &&
            selectedVideoNodeCount === selectedNodes.length
          }
          onAlign={(axis) => {
            alignSelection(axis);
            setAlignMenuOpen(false);
          }}
          onDistribute={(axis) => {
            distributeSelection(axis);
            setAlignMenuOpen(false);
          }}
          onNormalizeSize={() => {
            normalizeSelectedSize();
            setAlignMenuOpen(false);
          }}
        />

        {menuAt && (
          <div
          className="absolute z-[260] grid w-[164px] grid-cols-1 gap-0 rounded-xl border border-zinc-200 bg-white p-1 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]"
          style={{ left: menuAt.x + 6, top: menuAt.y + 6 }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {nodeTypeCatalog
              .filter((item) => item.type !== 'video-timeline')
              .map((item) => {
                const Icon = iconByType[item.type];
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => createNode(item.type)}
                    className="flex h-8 min-h-8 w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-sm text-zinc-700 transition-colors hover:bg-black/5 hover:text-zinc-950 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-md uw-node-color-${colorByType[item.type]}`}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      <div
        className={`pointer-events-none fixed top-10 z-[100] flex min-w-[188px] max-w-[calc(100vw-var(--uw-sidebar-width)-24px)] items-center gap-1.5 rounded-full border border-zinc-200 bg-white/95 px-2.5 py-1 shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0a0c]/95 ${
          !projectId && document.nodes.length === 0 ? 'invisible' : ''
        }`}
        style={{ left: 'calc(var(--uw-sidebar-width) + 12px)' }}
      >
        <img src="/logo_dark.ico" alt="" className="size-8" />
        <div className="pointer-events-auto flex min-w-0 items-center gap-1 overflow-x-auto">
          {tabDocuments.map((canvasDocument) => {
            const active = canvasDocument.id === document.id;
            return (
              <div
                key={canvasDocument.id}
                className={`group flex h-8 shrink-0 items-center rounded-lg pr-0.5 transition-colors ${
                  active ? '' : 'hover:bg-black/[.035] dark:hover:bg-white/[.05]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setCanvasWorkspace((current) => ({
                      ...current,
                      activeDocumentId: canvasDocument.id,
                    }));
                    setSelectedIds([]);
                  }}
                  onDoubleClick={() => {
                    const name = window.prompt('工程名称', canvasDocument.name);
                    if (name?.trim()) {
                      setCanvasWorkspace((current) => ({
                        ...current,
                        documents: current.documents.map((item) =>
                          item.id === canvasDocument.id
                            ? { ...item, name: name.trim(), updatedAt: Date.now() }
                            : item,
                        ),
                      }));
                    }
                  }}
                  className="flex h-7 min-w-[78px] max-w-[220px] items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                  title="双击重命名"
                >
                  <span className="truncate">{canvasDocument.name}</span>
                  <ChevronDown
                    size={14}
                    className="shrink-0 opacity-70"
                  />
                </button>
                {tabDocuments.length > 1 && (
                  <button
                    type="button"
                    aria-label={`关闭标签 ${canvasDocument.name}`}
                    onClick={() => closeCanvasDocument(canvasDocument.id)}
                    className="grid size-6 place-items-center rounded-md text-zinc-400 opacity-0 hover:bg-black/5 hover:text-zinc-700 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            aria-label="新建标签页"
            title="新建标签页"
            onClick={createCanvasDocument}
            className="grid size-8 place-items-center rounded-full text-zinc-500 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div
        className="fixed top-1/2 z-[90] flex -translate-y-1/2 flex-col items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-1.5 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0a0c]/95"
        style={{ left: 'calc(var(--uw-sidebar-width) + 24px)' }}
      >
        <CanvasToolButton
          active={toolPanel === 'assets'}
          title="资产"
          onClick={() => {
            setAssetSelectionMode(false);
            setToolPanel(toolPanel === 'assets' ? null : 'assets');
          }}
          icon={<Package size={20} />}
        />
        <CanvasToolButton
          active={toolPanel === 'chat'}
          title="AI 对话"
          onClick={toggleChatPanel}
          icon={<MessageSquare size={20} />}
        />
        <CanvasToolButton
          active={toolPanel === 'project'}
          title="工程管理"
          onClick={() => setToolPanel(toolPanel === 'project' ? null : 'project')}
          icon={<Settings2 size={20} />}
        />
        <CanvasToolButton
          active={toolPanel === 'save'}
          title="保存/导出"
          onClick={() => setToolPanel(toolPanel === 'save' ? null : 'save')}
          icon={<Save size={20} />}
        />
      </div>

      {(showPerformanceHud || showMemoryHud) && (
        <CanvasHud
          selectedCount={selectedIds.length}
          nodeCount={document.nodes.length}
          viewportCount={viewportNodeCount}
        />
      )}

      <div className="absolute bottom-4 left-4 z-[95] flex flex-col items-start gap-2">
        {showMiniMap && (
          <Minimap
            document={document}
            surfaceRef={surfaceRef}
            onViewportChange={(viewport) =>
              setDocument((current) => ({
                ...current,
                viewport,
                updatedAt: Date.now(),
              }))
            }
          />
        )}
        <div className="flex h-8 items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-1.5 shadow-island backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0a0c]/95">
          <button
            type="button"
            title="显示/隐藏小地图"
            onClick={() => updateSettings({ showMiniMap: !showMiniMap })}
            className={`grid size-6 place-items-center rounded-full ${
              showMiniMap
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MapIcon size={13} />
          </button>
          <button
            type="button"
            aria-label={showConnections ? '隐藏节点连线' : '显示节点连线'}
            onClick={() => setShowConnections((current) => !current)}
            className="grid size-6 place-items-center rounded-full text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
          >
            {showConnections ? <MousePointer2 size={13} /> : <Hand size={13} />}
          </button>
          <div className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
          <button
            type="button"
            title="重置缩放"
            onClick={resetZoom}
            className="h-6 rounded-full px-2 font-mono text-xs font-semibold text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
          >
            {Math.round(document.viewport.zoom * 100)}%
          </button>
          <div className="h-4 w-px bg-zinc-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={() => setHelpMenuOpen((current) => !current)}
            className="grid size-6 place-items-center rounded-full text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            title="帮助"
          >
            <CircleHelp size={13} />
          </button>
        </div>
      </div>

      {helpMenuOpen && (
        <div className="absolute bottom-14 right-[calc(50%-40px)] z-[120] min-w-[190px] rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#1b1b1d]">
          <button
            type="button"
            onClick={() => {
              setShortcutOpen(true);
              setHelpMenuOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <CircleHelp size={14} />
            快捷键说明
          </button>
          <button
            type="button"
            onClick={() => {
              setHelpOpen(true);
              setHelpMenuOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/[.06]"
          >
            <img src="/logo_dark.ico" alt="" className="size-4" />
            用户手册
          </button>
        </div>
      )}

      {workflowAssetMenuOpen && (
        <div className="absolute bottom-24 left-1/2 z-[140] w-[min(640px,calc(100%-120px))] -translate-x-1/2 rounded-2xl border border-zinc-200 bg-white/95 p-3 shadow-2xl backdrop-blur-xl dark:border-white/10 dark:bg-[#1b1b1d]/95">
          <div className="flex items-center justify-between px-1 pb-2">
            <div>
              <div className="text-xs font-semibold">工作流资产</div>
              <div className="text-[10px] text-zinc-500">
                当前选中 {selectedIds.length} 个节点
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWorkflowAssetMenuOpen(false)}
              className="grid size-7 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X size={13} />
            </button>
          </div>
          <button
            type="button"
            aria-label="保存为工作流资产"
            disabled={selectedIds.length === 0}
            onClick={() => void saveSelectedWorkflow()}
            className="mb-2 flex w-full items-center gap-2 rounded-lg border border-violet-500/20 bg-violet-500/[.06] px-3 py-2 text-left text-xs font-medium text-violet-600 transition-colors hover:bg-violet-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-violet-300"
          >
            <Save size={14} />
            保存为工作流资产
          </button>
          {workflowActions.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-zinc-500">
              请先选择要操作的节点。
            </div>
          ) : (
            <div className="grid max-h-[280px] grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">
              {workflowActions.map((action) => {
                const ActionIcon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => {
                      if (action.mode) {
                        setDocument((current) => ({
                          ...current,
                          nodes: current.nodes.map((node) => {
                            if (!selectedIds.includes(node.id)) return node;
                            const currentValue =
                              action.id === 'fixedText'
                                ? node.fixedText
                                : Boolean(node.actionModes?.[action.id]);
                            return action.id === 'fixedText'
                              ? { ...node, fixedText: !currentValue }
                              : {
                                  ...node,
                                  actionModes: {
                                    ...node.actionModes,
                                    [action.id]: !currentValue,
                                  },
                                };
                          }),
                          updatedAt: Date.now(),
                        }));
                        return;
                      }
                      const target = document.nodes.find((node) =>
                        selectedIds.includes(node.id),
                      );
                      if (target) {
                        handleNodeAction(target, action.id);
                        setWorkflowAssetMenuOpen(false);
                      }
                    }}
                    className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-left text-[11px] text-zinc-600 hover:bg-black/5 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-white/[.06] dark:hover:text-white"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-black/[.05] dark:bg-white/[.06]">
                      {action.iconImage ? (
                        <img
                          src={action.iconImage.src}
                          alt={action.iconImage.alt ?? ''}
                          width={action.iconImage.width}
                          height={action.iconImage.height}
                          draggable={false}
                          className={action.iconImage.className}
                        />
                      ) : ActionIcon ? (
                        <ActionIcon size={action.iconSize ?? 13} />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {toolPanel === 'assets' && (
        <AssetPanel
          assets={assets}
          folders={assetFolders}
          onAdd={(file, folderPath) => void ingestAsset(file, undefined, folderPath)}
          onUpdateAsset={(id, patch) =>
            void updateAsset(id, patch).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '资产更新失败',
              ),
            )
          }
          onCreateFolder={(name, parentPath) =>
            void createAssetFolder(name, parentPath).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '创建文件夹失败',
              ),
            )
          }
          onRenameFolder={(path, name) =>
            void renameAssetFolder(path, name).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '重命名文件夹失败',
              ),
            )
          }
          onDeleteFolder={(path) =>
            void deleteAssetFolder(path).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '删除文件夹失败',
              ),
            )
          }
          onMoveAssets={(ids, folderPath) =>
            void moveAssets(ids, folderPath).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '移动资产失败',
              ),
            )
          }
          onUpdateFolderTags={(path, tags) =>
            void updateAssetFolderTags(path, tags).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '更新文件夹标签失败',
              ),
            )
          }
          onTrashAsset={(id) =>
            void trashAsset(id).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '移入回收站失败',
              ),
            )
          }
          onDownloadAsset={(asset) => {
            void downloadAssetFile(asset)
              .then((result) => {
                if (result === 'cancelled') return;
                pushToast(
                  `已下载「${asset.name}」。`,
                  'success',
                  '资产下载',
                );
              })
              .catch((error) =>
                pushToast(
                  error instanceof Error ? error.message : String(error),
                  'error',
                  '资产下载',
                ),
              );
          }}
          onRestoreAsset={(id) =>
            void restoreAsset(id).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '恢复资产失败',
              ),
            )
          }
          onPurgeAsset={(id) =>
            void removeAsset(id).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '删除资产失败',
              ),
            )
          }
          onEmptyTrash={() =>
            void emptyTrash().catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '清空回收站失败',
              ),
            )
          }
          onSetFolderCover={(path, assetId) =>
            void setAssetFolderCover(path, assetId).catch((error) =>
              pushToast(
                error instanceof Error ? error.message : String(error),
                'error',
                '设置文件夹封面失败',
              ),
            )
          }
          selectionMode={assetSelectionMode}
          onSelectAsset={assignAssetToSelectedNode}
          onFocusAsset={focusAssetSource}
          onImportWorkflowAsset={importWorkflowAsset}
          onClose={() => {
            setAssetSelectionMode(false);
            setToolPanel(null);
          }}
        />
      )}
      {toolPanel === 'project' && (
        <ProjectPanel
          documentName={document.name}
          onClose={() => setToolPanel(null)}
          onCreate={() => {
            createCanvasDocument();
            pushToast('已创建新工程。', 'success');
          }}
          onLoad={() => void loadFromProjectFolder()}
          onRestore={() => void openProjectBackups()}
          onBrowse={() => setProjectFilesOpen(true)}
        />
      )}

      <input
        ref={loadCanvasRef}
        type="file"
        accept=".json,.uw.json,application/json"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            const parsed = JSON.parse(await file.text()) as Partial<CanvasDocument> & {
              workspace?: CanvasWorkspace;
              assets?: AssetItem[];
            };
            if (Array.isArray(parsed.assets)) {
              await Promise.all(parsed.assets.map((asset) => addAsset(asset)));
            }
            if (parsed.workspace?.documents?.length) {
              setCanvasWorkspace(parsed.workspace);
              setSelectedIds([]);
              setToolPanel(null);
              pushToast(`已加载 ${parsed.workspace.documents.length} 个画布标签。`, 'success');
              event.target.value = '';
              return;
            }
            const loaded: CanvasDocument = {
              id: parsed.id ?? createId('canvas'),
              name: parsed.name ?? file.name.replace(/\.\w+$/, ''),
              nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
              edges: Array.isArray(parsed.edges) ? parsed.edges : [],
              groups: Array.isArray(parsed.groups) ? parsed.groups : [],
              comments: Array.isArray(parsed.comments) ? parsed.comments : [],
              viewport: parsed.viewport ?? { x: 0, y: 0, zoom: 1 },
              updatedAt: Date.now(),
            };
            setCanvasWorkspace((current) => ({
              documents: [...current.documents, loaded],
              activeDocumentId: loaded.id,
            }));
            setSelectedIds([]);
            setToolPanel(null);
            pushToast(`已加载工程「${loaded.name}」。`, 'success');
          } catch {
            pushToast('工程文件格式无效。', 'error', '加载失败');
          }
          event.target.value = '';
        }}
      />
      {toolPanel === 'save' && (
        <SavePanel
          onSave={() => void saveCanvas()}
          onSaveAll={() => void saveAllCanvas()}
          onClose={() => setToolPanel(null)}
          onExport={() => {
            const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const anchor = window.document.createElement('a');
            anchor.href = url;
            anchor.download = `${document.name || 'canvas'}.json`;
            anchor.click();
            URL.revokeObjectURL(url);
          }}
        />
      )}
      {toolPanel === 'chat' && (
        <CopilotPanel
          document={document}
          chatDraft={chatDraft}
          onChatDraft={setChatDraft}
          onSend={() => void sendChat()}
          sending={chatSending}
          onCancel={() => {
            if (conversation?.id) cancelActiveChatRun(conversation.id);
          }}
          historyOpen={historyOpen}
          onHistory={() => setHistoryOpen((current) => !current)}
          onClose={() => setToolPanel(null)}
          conversation={conversation}
          conversations={conversations}
          contextRefs={contextRefs}
          onSelectConversation={setActiveConversationId}
          onNewConversation={newConversation}
          onRenameConversation={renameConversation}
          onDeleteConversation={deleteConversation}
          onBranchConversation={createConversationBranch}
          onAddCanvasContext={addSelectedCanvasContext}
          onLocateCanvasContext={locateCanvasContext}
          onRemoveCanvasContext={removeCanvasContext}
          attachments={chatAttachments}
          onAttachFile={(file) => void attachConversationFile(file)}
          onRemoveAttachment={removeConversationAttachment}
          mentionItems={canvasMentionItems}
          onMentionSelect={addCanvasMention}
          toolApprovalMode={toolApprovalMode}
          autoReviewEnabled={autoReviewEnabled}
          onToggleApprovalMode={() =>
            setToolApprovalMode(
              toolApprovalMode === 'ask'
                ? 'auto'
                : toolApprovalMode === 'auto' && autoReviewEnabled
                  ? 'review'
                  : 'ask',
            )
          }
          projectId={projectId}
          onOpenSkills={() => {
            window.location.assign(
              projectId
                ? `/skills?project=${encodeURIComponent(projectId)}`
                : '/skills',
            );
          }}
        />
      )}

      <button
        type="button"
        aria-label="展开 UW Agent ChatPanel"
        onClick={toggleChatPanel}
        className="fixed bottom-6 right-6 z-[108] flex size-11 items-center justify-center overflow-hidden rounded-full border border-zinc-600/50 bg-zinc-800 p-1 text-white shadow-xl transition-all hover:border-zinc-500"
      >
        <img
          src="/agent-motion/motion-slow.png"
          alt=""
          aria-hidden="true"
          className="size-8 rounded-full object-cover"
        />
      </button>

      <Modal open={shortcutOpen} onClose={() => setShortcutOpen(false)} title="" width="max-w-3xl">
        <div className="max-h-[76vh] overflow-y-auto p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">快捷键说明</h2>
            <button
              type="button"
              aria-label="关闭快捷键说明"
              onClick={() => setShortcutOpen(false)}
              className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X size={16} />
            </button>
          </div>
          <div className="mt-5 grid gap-6 md:grid-cols-3">
            <ShortcutCard title="画布操作" rows={canvasShortcutRows} />
            <ShortcutCard title="节点操作" rows={nodeShortcutRows} />
            <ShortcutCard title="工程操作" rows={projectShortcutRows} />
          </div>
        </div>
      </Modal>
      <CanvasNodeActionDialog
        open={Boolean(actionNode && actionDefinition)}
        node={actionNode}
        action={actionDefinition}
        asset={actionAsset}
        compareAssets={actionCompareAssets}
        onClose={() => setNodeActionDialog(null)}
        onSplit={() => actionNode && splitTextNode(actionNode)}
        onGridSplit={() =>
          actionNode && actionAsset
            ? void gridSplitImageNode(actionNode, actionAsset)
            : undefined
        }
        onVideoGridSplit={() =>
          actionNode && actionAsset
            ? void gridSplitVideoNode(actionNode, actionAsset).catch((error) =>
                pushToast(
                  error instanceof Error ? error.message : String(error),
                  'error',
                  '视频拆切失败',
                ),
              )
            : undefined
        }
        onCaptureFrame={() =>
          actionNode && actionAsset
            ? (timeSeconds: number) =>
                void captureVideoFrameNode(actionNode, actionAsset, timeSeconds)
            : undefined
        }
      />
      <CanvasImageEditorDialog
        open={Boolean(imageEditorState && imageEditorNode && imageEditorAsset)}
        asset={imageEditorAsset}
        mode={imageEditorState?.actionId ?? 'image-editor'}
        onClose={() => setImageEditorState(null)}
        onSave={saveImageEditorResult}
      />
      <CanvasVisionActionDialog
        open={Boolean(visionActionState && visionNode && visionAsset)}
        asset={visionAsset}
        action={visionActionState?.action ?? 'reverse-prompt'}
        onClose={() => setVisionActionState(null)}
        onCreateTextNode={createTextResultNode}
      />
      <Canvas3DPreviewDialog
        open={Boolean(threePreviewState)}
        asset={threePreviewAsset}
        assets={threePreviewAssets}
        transforms={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageTransforms
            : undefined
        }
        animations={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageAnimations ?? {}
            : undefined
        }
        animationClips={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageAnimationClips ?? {}
            : undefined
        }
        bonePoses={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageBonePoses ?? {}
            : undefined
        }
        ikConstraints={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageIkConstraints ?? {}
            : undefined
        }
        snapSettings={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageSnapSettings
            : undefined
        }
        cameras={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageCameras ?? []
            : undefined
        }
        activeCameraId={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageActiveCameraId ?? null
            : null
        }
        mainCameraId={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageMainCameraId ?? null
            : null
        }
        mainCameraPipVisible={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageMainCameraPipVisible ?? true
            : true
        }
        gizmoSpaces={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageGizmoSpaces ?? {}
            : undefined
        }
        objectParents={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageObjectParents ?? {}
            : undefined
        }
        objectNames={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageObjectNames ?? {}
            : undefined
        }
        view={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageView
            : undefined
        }
        background={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageBackground
            : undefined
        }
        mannequins={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageMannequins ?? []
            : undefined
        }
        customPosePresets={
          threePreviewState?.mode === 'stage'
            ? threePreviewNode?.stageCustomPosePresets ?? {}
            : undefined
        }
        onTransformChange={(assetId, transform) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          setDocument((current) => ({
            ...current,
            nodes: current.nodes.map((node) =>
              node.id === threePreviewNode.id
                ? {
                    ...node,
                    stageTransforms: {
                      ...node.stageTransforms,
                      [assetId]: transform,
                    },
                  }
                : node,
            ),
            updatedAt: Date.now(),
          }));
        }}
        onAnimationsChange={(animations) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, { stageAnimations: animations });
        }}
        onAnimationClipsChange={(animationClips) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageAnimationClips: animationClips,
          });
        }}
        onBonePosesChange={(bonePoses) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, { stageBonePoses: bonePoses });
        }}
        onIkConstraintsChange={(ikConstraints) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageIkConstraints: ikConstraints,
          });
        }}
        onSnapSettingsChange={(snapSettings) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, { stageSnapSettings: snapSettings });
        }}
        onCamerasChange={(cameras, activeCameraId) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageCameras: cameras,
            stageActiveCameraId: activeCameraId,
          });
        }}
        onMainCameraChange={(mainCameraId) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageMainCameraId: mainCameraId,
          });
        }}
        onMainCameraPipVisibleChange={(visible) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageMainCameraPipVisible: visible,
          });
        }}
        onGizmoSpacesChange={(gizmoSpaces) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageGizmoSpaces: gizmoSpaces,
          });
        }}
        onObjectParentsChange={(objectParents) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageObjectParents: objectParents,
          });
        }}
        onObjectNamesChange={(objectNames) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageObjectNames: objectNames,
          });
        }}
        onExportCamera={async (stageCamera, dataUrl) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          const blob = await (await fetch(dataUrl)).blob();
          const file = new File(
            [blob],
            `导演台-${stageCamera.name.replace(/[^\w\u4e00-\u9fff-]+/g, '-')}-${Date.now()}.png`,
            { type: 'image/png' },
          );
          const exported = await createAssetFromFile(file);
          await addAsset(exported);
          createImageNodesFromAssets(
            threePreviewNode,
            [exported],
            `机位 ${stageCamera.name}`,
          );
          pushToast(
            `已导出机位「${stageCamera.name}」并创建图片节点。`,
            'success',
            '导演台机位导出',
          );
        }}
        onViewChange={(view) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, { stageView: view });
        }}
        onBackgroundChange={(background) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageBackground: background,
          });
        }}
        onUploadBackground={async (file) => {
          const uploaded = await createAssetFromFile(file);
          await addAsset(uploaded);
          return uploaded;
        }}
        onMannequinsChange={(mannequins) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageMannequins: mannequins,
          });
        }}
        onCustomPosePresetsChange={(customPosePresets) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          updateNode(threePreviewNode.id, {
            stageCustomPosePresets: customPosePresets,
          });
        }}
        onDuplicateObject={async (assetId) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          const sourceMannequin = threePreviewNode.stageMannequins?.find(
            (mannequin) => mannequin.id === assetId,
          );
          if (sourceMannequin) {
            const clone = cloneStageMannequin(
              sourceMannequin,
              createId('mannequin'),
            );
            const sourceTransform = threePreviewNode.stageTransforms?.[
              assetId
            ] ?? {
              x: 0,
              y: 0,
              z: 0,
              scale: 1,
              rotationX: 0,
              rotationY: 0,
              rotationZ: 0,
              visible: true,
            };
            updateNode(threePreviewNode.id, {
              stageMannequins: [
                ...(threePreviewNode.stageMannequins ?? []),
                clone,
              ],
              stageTransforms: {
                ...threePreviewNode.stageTransforms,
                [clone.id]: {
                  ...sourceTransform,
                  x: sourceTransform.x + 0.25,
                },
              },
              stageObjectParents: {
                ...threePreviewNode.stageObjectParents,
                [clone.id]:
                  threePreviewNode.stageObjectParents?.[assetId] ?? null,
              },
              stageObjectNames: {
                ...threePreviewNode.stageObjectNames,
                [clone.id]: `${
                  threePreviewNode.stageObjectNames?.[assetId] ??
                  sourceMannequin.name
                } 副本`,
              },
            });
            return;
          }
          const source = threePreviewAssets.find(
            (item) => item.id === assetId && item.kind === '3d',
          );
          if (!source) throw new Error('待复制的 3D 对象已不存在。');
          const clone: AssetItem = {
            ...source,
            id: createId('asset'),
            name: `${source.name.replace(/\.[^.]+$/, '')} 副本${
              source.name.match(/\.[^.]+$/)?.[0] ?? ''
            }`,
            createdAt: Date.now(),
          };
          await addAsset(clone);
          const sourceTransform = threePreviewNode.stageTransforms?.[
            assetId
          ] ?? {
            x: 0,
            y: 0,
            z: 0,
            scale: 1,
            rotationX: 0,
            rotationY: 0,
            rotationZ: 0,
            visible: true,
          };
          updateNode(threePreviewNode.id, {
            assetIds: [
              ...(threePreviewNode.assetIds ?? []),
              clone.id,
            ],
            stageTransforms: {
              ...threePreviewNode.stageTransforms,
              [clone.id]: {
                ...sourceTransform,
                x: sourceTransform.x + 0.25,
              },
            },
            stageObjectParents: {
              ...threePreviewNode.stageObjectParents,
              [clone.id]:
                threePreviewNode.stageObjectParents?.[assetId] ?? null,
            },
            stageObjectNames: {
              ...threePreviewNode.stageObjectNames,
              [clone.id]: (() => {
                const sourceName =
                  threePreviewNode.stageObjectNames?.[assetId] ?? source.name;
                const extension = sourceName.match(/\.[^.]+$/)?.[0] ?? '';
                return `${sourceName.replace(/\.[^.]+$/, '')} 副本${extension}`;
              })(),
            },
          });
        }}
        onDeleteObject={(assetId) => {
          if (!threePreviewNode || threePreviewState?.mode !== 'stage') return;
          const removeKey = <T,>(record: Record<string, T> | undefined) => {
            if (!record) return undefined;
            const next = { ...record };
            delete next[assetId];
            return next;
          };
          updateNode(threePreviewNode.id, {
            assetIds: (threePreviewNode.assetIds ?? []).filter(
              (id) => id !== assetId,
            ),
            stageMannequins: (threePreviewNode.stageMannequins ?? []).filter(
              (mannequin) => mannequin.id !== assetId,
            ),
            stageTransforms: removeKey(threePreviewNode.stageTransforms),
            stageObjectParents: Object.fromEntries(
              Object.entries(threePreviewNode.stageObjectParents ?? {})
                .filter(([id]) => id !== assetId)
                .map(([id, parentId]) => [
                  id,
                  parentId === assetId ? null : parentId,
                ]),
            ),
            stageObjectNames: Object.fromEntries(
              Object.entries(threePreviewNode.stageObjectNames ?? {}).filter(
                ([id]) => id !== assetId,
              ),
            ),
            stageAnimations: removeKey(threePreviewNode.stageAnimations),
            stageAnimationClips: removeKey(
              threePreviewNode.stageAnimationClips,
            ),
            stageBonePoses: removeKey(threePreviewNode.stageBonePoses),
            stageIkConstraints: removeKey(
              threePreviewNode.stageIkConstraints,
            ),
            stageCameras: (threePreviewNode.stageCameras ?? []).map(
              (camera) => ({
                ...camera,
                bindToHeadOf:
                  camera.bindToHeadOf === assetId
                    ? null
                    : camera.bindToHeadOf,
                constraint:
                  camera.constraint?.type === 'follow' ||
                  camera.constraint?.type === 'look-at'
                    ? camera.constraint.assetId === assetId
                      ? undefined
                      : camera.constraint
                    : camera.constraint?.type === 'rail'
                      ? {
                          ...camera.constraint,
                          lookAtAssetId:
                            camera.constraint.lookAtAssetId === assetId
                              ? null
                              : camera.constraint.lookAtAssetId,
                        }
                      : undefined,
              }),
            ),
          });
        }}
        mode={threePreviewState?.mode ?? 'model'}
        onClose={() => setThreePreviewState(null)}
      />
      <CanvasVideoEditorDialog
        open={Boolean(videoEditorState && videoEditorAsset)}
        asset={videoEditorAsset}
        onClose={() => setVideoEditorState(null)}
        onSave={saveVideoClip}
        onCreateTimeline={async (request) => {
          if (!videoEditorState) {
            throw new Error('当前视频节点已关闭。');
          }
          await createTimelineFromVideoNode({
            sourceNodeId: videoEditorState.nodeId,
            ...request,
          });
        }}
      />
      <CanvasVideoTimelineDialog
        open={Boolean(videoTimelineEditorNode)}
        node={videoTimelineEditorNode}
        nodes={document.nodes}
        assets={assets}
        onCommit={(timeline) => {
          if (!videoTimelineEditorNode) return;
          const normalized = normalizeVideoTimeline(timeline);
          updateNode(videoTimelineEditorNode.id, {
            videoTimeline: normalized,
            content: `${normalized.clips.length} 个片段`,
          });
        }}
        onWorkspaceChange={(workspace) => {
          if (!videoTimelineEditorNode) return;
          const active =
            workspace.timelines.find(
              (entry) => entry.id === workspace.activeId,
            ) ?? workspace.timelines[0];
          updateNode(videoTimelineEditorNode.id, {
            videoTimelineWorkspace: workspace,
            videoTimeline: active.timeline,
            content: `${active.timeline.clips.length} 个片段`,
          });
        }}
        onClose={() => setVideoTimelineEditorState(null)}
        onExport={saveTimelineExport}
        onImportAsset={async (file) => {
          const asset = await createAssetFromFile(file);
          await addAsset(asset);
          return asset;
        }}
      />
      <Modal
        open={backupPanelOpen}
        onClose={() => setBackupPanelOpen(false)}
        title="工程备份"
        width="max-w-xl"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              备份保存在项目目录 `Workflow/Backups` 中。
            </p>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                className="SettingsAction"
                onClick={() => void createBackupNow()}
              >
                立即备份
              </button>
              <button
                type="button"
                className="SettingsAction"
                onClick={() => void openProjectBackups()}
              >
                刷新
              </button>
            </div>
          </div>
          {projectBackupsLoading ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-10 text-center text-xs text-zinc-500 dark:border-white/10">
              正在读取备份…
            </div>
          ) : projectBackups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-10 text-center text-xs text-zinc-500 dark:border-white/10">
              暂无可用备份
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto">
              {projectBackups.map((backup) => (
                <div
                  key={backup.name}
                  className="flex items-center gap-3 rounded-xl border border-zinc-200 p-3 dark:border-white/10"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium">{backup.name}</div>
                    <div className="mt-1 text-[10px] text-zinc-500">
                      {new Date(backup.updatedAt).toLocaleString('zh-CN')}
                      {' · '}
                      {backup.size < 1024 * 1024
                        ? `${(backup.size / 1024).toFixed(1)} KB`
                        : `${(backup.size / (1024 * 1024)).toFixed(1)} MB`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="px-2 py-1 text-[10px] text-zinc-400 hover:text-rose-500"
                    onClick={() => void removeProjectBackup(backup.name)}
                  >
                    删除
                  </button>
                  <button
                    type="button"
                    className="SettingsAction"
                    onClick={() => void restoreProjectBackup(backup.name)}
                  >
                    恢复
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
      <CanvasProjectFilesDialog
        open={projectFilesOpen}
        projectId={projectId}
        onClose={() => setProjectFilesOpen(false)}
        onLoadCanvas={loadCanvasFromProjectFile}
      />
      <Modal
        open={Boolean(pendingToolApproval)}
        onClose={() => resolveToolApproval(false)}
        title="工具调用审批"
        width="max-w-lg"
      >
        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-4">
            <div className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
              {pendingToolApproval?.function.name}
            </div>
            <pre className="mt-2 max-h-[220px] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-5 text-zinc-600 dark:text-zinc-300">
              {pendingToolApproval?.function.arguments}
            </pre>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => resolveToolApproval(false)}
              className="h-9 rounded-lg border border-zinc-200 px-3 text-sm text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[.06]"
            >
              拒绝
            </button>
            <button
              type="button"
              onClick={() => resolveToolApproval(true)}
              className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
            >
              允许执行
            </button>
          </div>
        </div>
      </Modal>
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title="Unlimited Works 用户手册" width="max-w-xl">
        <div className="space-y-4 p-6 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
          <p>这是一个从桌面应用编译产物重建的本地研究工作台。</p>
          <p>画布支持双击创建节点、拖拽移动、选择、运行、复制、删除和连线。</p>
          <p>资产、AI 对话、工程管理与保存导出通过左侧悬浮工具岛打开。</p>
          <button type="button" onClick={() => window.open('https://github.com/morluto/rea', '_blank')} className="SettingsAction">
            <ExternalLink size={13} />
            查看 REA
          </button>
        </div>
      </Modal>
    </main>
  );
}

function ShortcutCard({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <div className="space-y-1.5">
        {rows.map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between gap-2 text-xs">
            <span className="text-zinc-500">{label}</span>
            <kbd className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[9px] text-zinc-500 dark:border-white/10 dark:bg-white/[.04]">
              {keys}
            </kbd>
          </div>
        ))}
      </div>
    </section>
  );
}

const canvasShortcutRows: Array<[string, string]> = [
  ['缩放画布', '鼠标滚轮'],
  ['移动画布', '右键 / Space + 左键'],
  ['创建节点', '左键双击'],
  ['框选节点', '拖拽空白区域'],
  ['聚焦节点', 'F'],
];

const nodeShortcutRows: Array<[string, string]> = [
  ['复制/粘贴/剪切', 'Ctrl C/V/X'],
  ['复制节点（带连线）', 'Ctrl D'],
  ['复制节点（不带连线）', 'Shift D'],
  ['删除', 'Delete / X'],
  ['撤销', 'Ctrl Z'],
  ['重做', 'Ctrl Shift Z'],
  ['打组', 'Ctrl G'],
];

const projectShortcutRows: Array<[string, string]> = [
  ['保存工程', 'Ctrl S'],
  ['保存所有标签', 'Ctrl Shift S'],
  ['资产面板', 'Ctrl B'],
  ['AI 对话面板', 'Ctrl Q'],
  ['工作流资产菜单', 'Shift E'],
];

