import type {
  TripoGenerationSettings,
  TripoPostProcessOperation,
} from '@/lib/tripo-generation';
import type { ChatApiFormat } from '@/lib/api';

export type Theme = 'dark' | 'light';
export type AgentMode = 'standard' | 'ptc' | 'minimal' | 'creative';
export type AccessMode = 'view' | 'workspace' | 'full';
export type ToolApprovalMode = 'ask' | 'auto' | 'review';

export type PromptOptimizationTarget =
  | 'image'
  | 'video'
  | 'audio'
  | 'text'
  | 'storyboardPolish'
  | 'storyboardAdd';

export type PromptOptimizationMode = 'default' | 'custom' | 'agent';

export type PromptOptimizationConfig = {
  mode: PromptOptimizationMode;
  customPrompt: string;
  agentId: string;
};
export type ReasoningLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export type Project = {
  id: string;
  name: string;
  path: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
};

export type Workspace = {
  id: string;
  name: string;
  path: string;
  createdAt: number;
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
};

export type ChatTrajectoryEvent = {
  id: string;
  kind: 'message' | 'run' | 'tool';
  type: string;
  title: string;
  detail?: string;
  status?: 'running' | 'success' | 'error' | 'warning';
  createdAt: number;
};

export type ChatContextRef = {
  id: string;
  nodeId: string;
  title: string;
  nodeType: CanvasNodeType;
  markerId?: string;
};

export type ChatAttachment = {
  id: string;
  assetId: string;
  name: string;
  kind: AssetItem['kind'];
  mimeType: string;
};

export type ChatContextCheckpoint = {
  summary: string;
  throughMessageId: string;
  compactedMessageCount: number;
  originalTokenEstimate: number;
  compactedTokenEstimate: number;
  createdAt: number;
};

export type ChatRun = {
  id: string;
  conversationId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  modelName: string;
  startedAt: number;
  finishedAt?: number;
  error?: string;
  usage?: ChatUsage;
  nativeJobId?: string;
  nativeJobProvider?: 'desktop';
  providerBackground?: boolean;
  providerResponseStatus?:
    | 'queued'
    | 'in_progress'
    | 'completed'
    | 'failed'
    | 'incomplete'
    | 'cancelled';
  nativeToolResults?: Array<{
    toolCallId: string;
    content: string;
    isError?: boolean;
  }>;
  providerResponseId?: string;
};

export type ChatUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
  windowTokens: number;
  systemTokens: number;
  toolTokens: number;
  messageTokens: number;
  source: 'provider' | 'estimated';
};

export type Conversation = {
  id: string;
  title: string;
  projectId?: string;
  origin?: 'branch' | 'team' | 'subagent';
  subagentModel?: string;
  agentPresetId?: string;
  agentMode?: AgentMode;
  messages: ChatMessage[];
  trajectory?: ChatTrajectoryEvent[];
  contextUsage?: ChatUsage;
  lastResponseId?: string;
  contextRefs?: ChatContextRef[];
  contextCheckpoint?: ChatContextCheckpoint;
  attachments?: ChatAttachment[];
  parentConversationId?: string;
  branchFromMessageId?: string;
  createdAt: number;
  updatedAt: number;
};

export type Skill = {
  id: string;
  name: string;
  displayName?: string;
  description: string;
  whenToUse: string;
  content: string;
  source: 'built-in' | 'global' | 'project';
  projectId?: string;
  category: string;
  enabled: boolean;
  slash: boolean;
  implicit: boolean;
  userVisible?: boolean;
  internal?: boolean;
  requiresProject?: boolean;
  resourceStorage?: 'program' | 'filesystem';
  resources?: Array<{ path: string; size: number }>;
  resourceContents?: Array<{ path: string; size: number; text: string }>;
  createdAt: number;
};

export type PluginCapability =
  | 'network'
  | 'filesystem'
  | 'canvas'
  | 'clipboard'
  | 'terminal';

export type Plugin = {
  id: string;
  name: string;
  version: string;
  description: string;
  tags: string[];
  enabled: boolean;
  source?: string;
  tools?: PluginToolDescriptor[];
  capabilities?: PluginCapability[];
  components?: PluginComponentDescriptor[];
  settings?: PluginSettingDescriptor[];
  usage?: PluginUsage;
  installedAt: number;
};

export type PluginComponentDescriptor = {
  id: string;
  label: string;
  description?: string;
  defaultEnabled?: boolean;
};

export type PluginSettingDescriptor = {
  id: string;
  label: string;
  description?: string;
  group?: string;
  kind: 'boolean' | 'number' | 'text' | 'select';
  defaultValue: string | number | boolean;
  options?: Array<{ value: string; label: string }>;
};

export type PluginUsage = {
  summary: string;
  steps?: string[];
  examples?: string[];
};

export type PluginToolDescriptor = {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  handler: string;
};

export type AutomationType = 'after' | 'every' | 'daily' | 'weekly' | 'cron';

export type AutomationSchedule =
  | {
      kind: 'after';
      intervalMs: number;
      timeZone?: string;
    }
  | {
      kind: 'every';
      intervalMs: number;
      timeZone?: string;
    }
  | {
      kind: 'daily';
      time: string;
      timeZone?: string;
    }
  | {
      kind: 'weekly';
      time: string;
      weekdays: number[];
      timeZone?: string;
    }
  | {
      kind: 'cron';
      expression: string;
      timeZone?: string;
    };

export type AutomationStatus = 'active' | 'ended' | 'inactive' | 'error';

export type Automation = {
  id: string;
  title: string;
  prompt: string;
  schedule: AutomationSchedule;
  createdAt: number;
  nextAt?: number;
  status?: AutomationStatus;
  lastAt?: number;
  lastCheckedAt?: number;
  lastRunAt?: number;
  lastSuccessAt?: number;
  lastError?: string;
  lastResult?: string;
  runCount?: number;
  nativeTaskId?: string;
  nativeTaskSignature?: string;
  nativeTaskError?: string;
};

export type ModelOverride = {
  modelName?: string;
  url?: string;
  key?: string;
  chatApiFormat?: ChatApiFormat;
  responsesBackground?: boolean;
  enabled?: boolean;
  mediaUploadMode?: ModelMediaUploadMode;
  rhChannel?: 'standard' | 'official' | 'official-ultra';
};

export type ModelMediaUploadMode =
  | 'auto'
  | 'base64'
  | 'cloudinary'
  | 'url'
  | 'object-storage'
  | 'runninghub'
  | 'files'
  | 'fal'
  | 'google-files'
  | 'local'
  | 'provider-native';

export type PromptCommand = {
  id: string;
  type: 'Image' | 'Text' | 'Audio' | 'Video';
  command: string;
  description: string;
  createdAt: number;
};

export type PromptAgentPreset = {
  id: string;
  name: string;
  systemPrompt: string;
  color?: string;
  createdAt: number;
};

export type ApiChannelId =
  | 'standard'
  | 'runninghub'
  | 'comfyui'
  | 'bytedance';

export type ApiKeyColor =
  | 'violet'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'cyan'
  | 'orange'
  | 'zinc';

export type ApiKeyEntry = {
  id: string;
  label: string;
  key: string;
  color: ApiKeyColor;
};

export type ApiChannelConfig = {
  baseUrl: string;
  apiKey: string;
  keys?: ApiKeyEntry[];
  activeKeyId?: string;
};

export type BaseUrlPreset = {
  id: string;
  label: string;
  url: string;
  icon?: string;
  isCustom?: boolean;
};

export type WorkflowAppParameter = {
  id: string;
  label: string;
  type: string;
  description?: string;
  required?: boolean;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ value: string; label: string }>;
  acceptMultiple?: boolean;
  maxImages?: number;
  visible?: boolean;
  uiPlacement?: string;
  buttonLabel?: string;
};

export type WorkflowApp = {
  id: string;
  name: string;
  description?: string;
  provider: string;
  outputType: string;
  category: string;
  params: WorkflowAppParameter[];
  requiresPrompt?: boolean;
  requiresInputImage?: boolean;
  maxInputImages?: number;
  imageUploadStrategy?: string;
  platformData?: {
    appId?: string;
    appUrl?: string;
    workflowName?: string;
    rawSchema?: unknown;
  };
};

export type WorkflowCategory = {
  key: string;
  label: string;
  iconType: 'lucide' | 'image';
  iconName?: string;
  iconSrc?: string;
};

export type RunningHubSite = 'cn' | 'ai';

export type RunningHubSiteCredentials = {
  apiKeys: ApiKeyEntry[];
  activeKeyId?: string;
};

export type RunningHubWorkflowConfig = {
  activeSite: RunningHubSite;
  sites: Record<RunningHubSite, RunningHubSiteCredentials>;
};

export type VolcengineAuthMode = 'access-key' | 'api-key';

export type VolcengineCredentialConfig = {
  authMode: VolcengineAuthMode;
  accessKeyId: string;
  secretAccessKey: string;
  apiKeyId: string;
  apiKeySecret: string;
};

export type VolcengineAssetConfig = {
  projectName: string;
  defaultGroupId: string;
};

export type VolcengineAssetGroup = {
  id: string;
  name: string;
  title?: string;
  description?: string;
  groupType?: string;
  projectName?: string;
  createTime?: string;
  updateTime?: string;
};

export type CanvasDockPreference = {
  order: string[];
  hidden: string[];
};

export type AppSettings = {
  markdownRendering: boolean;
  promptCharCount: boolean;
  imageOverwriteMode: 'overwrite' | 'append';
  assetCardMode: 'grouped' | 'aggregate';
  assetFill: boolean;
  assetGroupByDate: boolean;
  groupModelsByVendor: boolean;
  settingsSize: 'compact' | 'default' | 'wide';
  includeSecrets: boolean;
  floatingAgentPanel: boolean;
  connectionStyle: 'bezier' | 'straight' | 'orthogonal';
  showMiniMap: boolean;
  namedRouteGhosts: boolean;
  autoFocusVideoAnalysis: boolean;
  spacePan: boolean;
  duplicateInheritsContainer: boolean;
  islandScales: boolean;
  islandVisibility: 'hover' | 'selected';
  wheelMode: 'zoom' | 'none' | 'pan';
  zoomSensitivity: number;
  focusPadding: number;
  defaultNodeSizeMode: 'default' | 'custom';
  defaultNodeWidth: number;
  defaultNodeHeight: number;
  islandButtonCount: number;
  persistIslandModes: boolean;
  dockButtonPreferences: Partial<Record<CanvasNodeType, CanvasDockPreference>>;
  performanceMode: 'off' | 'auto' | 'global';
  showPerformanceHud: boolean;
  showMemoryHud: boolean;
  automaticMemoryCleanupEnabled: boolean;
  memoryCleanupThresholdGb: number;
  autoSave: boolean;
  idleSaveSeconds: number;
  saveIntervalMinutes: number;
  panoramaThumbnail: boolean;
  viewportPadding: number;
  viewportNodeLimit: number;
  viewportLargeImageLimit: number;
  showReferenceMemory: boolean;
  autoCompressLargeImages: boolean;
  compressionPixelThreshold: number;
  compressionMaxEdge: number;
  compressionQuality: number;
  maxUndoSteps: number;
  referenceTotalLimitMb: number;
  referencePerImageLimitMb: number;
  localCacheLimitMb: number;
  imageExportMode: 'original' | 'compressed';
  redundancyBackup: boolean;
  maxBackups: number;
  trashRetentionDays: number;
  proxyMode: 'disabled' | 'system' | 'custom';
  customProxyUrl: string;
  autoLink: boolean;
  defaultSubagentModel: string;
  defaultImageModel: string;
  defaultVideoModel: string;
  depthProviderEndpoint: string;
  depthProviderApiKey: string;
  depthProviderModel: string;
  depthLocalEnabled: boolean;
  depthLocalModel: string;
  agentFocusNewNodes: boolean;
  showMultiInlineAiPrompts: boolean;
  localRepaint: boolean;
  localRepaintFeather: number;
  localRepaintAutoFill: boolean;
  markedImageSendMode: 'original' | 'marked' | 'both';
  referenceWatermark: boolean;
  referenceAutoDescribe: boolean;
  referenceDescriptionModelId: string;
  multimodalImageRecognition: 'disabled' | 'onDemand' | 'forced';
  promptLighting: 'strong' | 'weak' | 'off';
  defaultModel: string;
  promptMode: 'default' | 'custom' | 'agent';
  promptModes: Record<PromptOptimizationTarget, PromptOptimizationMode>;
  promptOptimizationModelId: string;
  promptOptimizationConfigs: Record<
    PromptOptimizationTarget,
    PromptOptimizationConfig
  >;
  reversePromptModelId: string;
  reversePromptMode: PromptOptimizationMode;
  reversePromptCustomPrompt: string;
  reversePromptAgentId: string;
  reversePromptRewrite: boolean;
  reversePromptDistribute: boolean;
  reversePromptDistributeFormats: {
    zh: boolean;
    en: boolean;
    json: boolean;
  };
  mcpServerEnabled: boolean;
  automationPollingEnabled: boolean;
  globalBaseUrl: string;
  globalApiKey: string;
  apiChannels: Record<ApiChannelId, ApiChannelConfig>;
  customBaseUrlPresets: BaseUrlPreset[];
  cloudinaryCloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  modelOverrides: Record<string, ModelOverride>;
};

export type ToastMessage = {
  id: string;
  title?: string;
  message: string;
  tone: 'default' | 'success' | 'error';
};

export type CanvasNodeType =
  | 'image-input'
  | 'video-input'
  | 'video-timeline'
  | 'audio-input'
  | 'text'
  | 'image-gen'
  | 'video-gen'
  | 'audio-gen'
  | '3d-gen'
  | 'stage'
  | 'named-route-decl'
  | 'named-route-ref'
  | 'filmboard';

export type CanvasImageMarker = {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
};

export type CanvasNode = {
  id: string;
  type: CanvasNodeType;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  prompt: string;
  promptRefs?: ChatContextRef[];
  promptDock?: {
    width?: number;
    editorHeight?: number;
  };
  content: string;
  model: string;
  status: 'idle' | 'running' | 'complete' | 'error';
  fixedText: boolean;
  actionModes?: Record<string, boolean>;
  collapsed?: boolean;
  createdAt: number;
  assetId?: string;
  assetIds?: string[];
  cameraPose?: {
    azimuth: number;
    elevation: number;
    distance: number;
  };
  markers?: CanvasImageMarker[];
  reversePrompt?: {
    zh: string;
    en?: string;
    json?: string;
    modelId: string;
    updatedAt: number;
  };
  generation?: {
    duration?: number;
    resolution?: string;
    ratio?: string;
    subdivisionLevel?: 'low' | 'medium' | 'high';
    fileFormat?: 'glb' | 'gltf';
    voice?: string;
    instrumental?: boolean;
    audioTitle?: string;
    audioStyle?: string;
    audioVersion?: '4.5' | '5' | '5.5';
    audioMode?: 'single' | 'custom';
    audioProviderVersion?: string;
    audioQuality?: string;
    audioEmotion?: string;
    audioStylePreset?: string;
    videoEnhanceVersion?: 'fast' | 'generative' | 'standard' | 'professional';
    videoEnhanceResolution?: '720p' | '1080p' | '2k' | '4k';
    seedanceFramesMode?: boolean;
    videoAdvanced?: {
      generateAudio?: boolean;
      returnLastFrame?: boolean;
      bitrateMode?: 'standard' | 'high';
      seed?: number;
      outputFormat?: 'mp4' | 'mov';
      webSearch?: boolean;
      realPersonMode?: boolean;
      framesMode?: boolean;
      referenceOrder?: string[];
      soraHd?: boolean;
      veoFramesMode?: boolean;
      veoMultiRef?: boolean;
      klingMode?: 'std' | 'pro' | '4k';
      negativePrompt?: string;
      klingCfgScale?: number;
      soundEnabled?: boolean;
      multiShotEnabled?: boolean;
      shotType?: 'customize' | 'intelligence';
      multiPrompt?: Array<{
        prompt: string;
        duration: number;
      }>;
      elementList?: Array<{
        element_id: string;
      }>;
      keepOriginalSound?: boolean;
      klingReferenceMode?: boolean;
      motionTransferMode?: boolean;
      motionTransferOrientation?: 'image' | 'video';
    };
  };
  tripo?: {
    settings?: TripoGenerationSettings;
    sourceTaskId?: string;
    segmentTaskId?: string;
    lastOperation?: TripoPostProcessOperation;
  };
  mediaSeparation?: {
    parentNodeId: string;
    kind: 'vocals' | 'background';
    taskId?: string;
    apiBaseUrl?: string;
  };
  stageTransforms?: Record<string, CanvasStageTransform>;
  stageAnimations?: Record<string, CanvasStageObjectAnimation>;
  stageAnimationClips?: Record<string, CanvasStageAnimationClipState>;
  stageBonePoses?: Record<
    string,
    Record<string, CanvasStageBonePose>
  >;
  stageIkConstraints?: Record<
    string,
    CanvasStageIkConstraint[]
  >;
  stageSnapSettings?: CanvasStageSnapSettings;
  stageCameras?: CanvasStageCamera[];
  stageActiveCameraId?: string | null;
  stageMainCameraId?: string | null;
  stageMainCameraPipVisible?: boolean;
  stageGizmoSpaces?: Record<string, CanvasStageGizmoSpace>;
  stageObjectParents?: Record<string, string | null>;
  stageObjectNames?: Record<string, string>;
  stageView?: CanvasStageView;
  stageBackground?: {
    assetId: string;
    fit: 'contain' | 'cover';
    scale: number;
    x: number;
    y: number;
  };
  stageMannequins?: CanvasStageMannequin[];
  stageCustomPosePresets?: Record<string, CanvasStagePosePreset>;
  videoTimeline?: CanvasVideoTimeline;
  videoTimelineWorkspace?: CanvasVideoTimelineWorkspace;
};

export type CanvasVideoTimelineTransitionType =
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
export type CanvasVideoTimelineTransitionCurve =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out';
export type CanvasVideoTimelineTransitionDirection =
  | 'left'
  | 'right'
  | 'up'
  | 'down';
export type CanvasVideoTimelineClipKind = 'video' | 'image' | 'audio';

export type CanvasVideoTimelineClip = {
  id: string;
  kind: CanvasVideoTimelineClipKind;
  sourceNodeId: string;
  assetId: string;
  name: string;
  trackId: string;
  start: number;
  duration: number;
  sourceIn: number;
  sourceOut: number;
  sourceDuration: number;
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
  transitionIn: CanvasVideoTimelineTransitionType;
  transitionInDuration: number;
  transitionOut: CanvasVideoTimelineTransitionType;
  transitionOutDuration: number;
  transitionInCurve?: CanvasVideoTimelineTransitionCurve;
  transitionOutCurve?: CanvasVideoTimelineTransitionCurve;
  transitionInDirection?: CanvasVideoTimelineTransitionDirection;
  transitionOutDirection?: CanvasVideoTimelineTransitionDirection;
  audioProcessing: CanvasVideoTimelineAudioProcessing;
};

export type CanvasVideoTimelineAudioProcessing = {
  eq: {
    lowGainDb: number;
    midGainDb: number;
    highGainDb: number;
  };
  ducking: {
    enabled: boolean;
    thresholdDb: number;
    ratio: number;
    attackMs: number;
    releaseMs: number;
  };
};

export type CanvasVideoTimelineTrack = {
  id: string;
  type: 'video' | 'overlay' | 'audio' | 'subtitle';
  name: string;
  hidden: boolean;
  locked: boolean;
  muted: boolean;
  solo: boolean;
};

export type CanvasVideoTimelineSubtitle = {
  id: string;
  start: number;
  end: number;
  text: string;
  style: CanvasVideoTimelineSubtitleStyle;
};

export type CanvasVideoTimelineSubtitleStyle = {
  fontFamily: 'sans' | 'serif' | 'mono';
  fontSizeScale: number;
  color: string;
  backgroundOpacity: number;
  position: 'top' | 'middle' | 'bottom';
  alignment: 'left' | 'center' | 'right';
  outline: boolean;
};

export type CanvasVideoTimelineSubtitlePreset = {
  id: string;
  name: string;
  style: CanvasVideoTimelineSubtitleStyle;
  builtIn?: boolean;
  createdAt: number;
};

export type CanvasVideoTimelineExportSettings = {
  format: 'mp4' | 'webm';
  resolution: 'source' | '720P' | '1080P';
  fps: 24 | 30 | 60;
  frameInterpolation: boolean;
  crf: number;
  bitrateKbps: number;
  fit: 'contain' | 'cover';
  muted: boolean;
};

export type CanvasVideoTimeline = {
  version: 'uw-video-timeline-v1';
  tracks: CanvasVideoTimelineTrack[];
  clips: CanvasVideoTimelineClip[];
  subtitles: CanvasVideoTimelineSubtitle[];
  subtitlePresets: CanvasVideoTimelineSubtitlePreset[];
  durationSec: number;
  playhead: number;
  selectedClipId: string | null;
  exportSettings: CanvasVideoTimelineExportSettings;
};

export type CanvasVideoTimelineEntry = {
  id: string;
  name: string;
  timeline: CanvasVideoTimeline;
};

export type CanvasVideoTimelineWorkspace = {
  version: 'uw-video-timeline-workspace-v1';
  timelines: CanvasVideoTimelineEntry[];
  activeId: string;
};

export type CanvasStageTransform = {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationX?: number;
  rotationY: number;
  rotationZ?: number;
  visible: boolean;
};

export type CanvasStageObjectKeyframe = {
  id: string;
  time: number;
  transform: CanvasStageTransform;
  easing: 'linear' | 'ease-in-out';
};

export type CanvasStageObjectAnimation = {
  duration: number;
  keyframes: CanvasStageObjectKeyframe[];
};

export type CanvasStageAnimationClipState = {
  clipIndex: number;
  secondaryClipIndex?: number | null;
  blendWeight?: number;
  speed: number;
  loop: boolean;
  playing: boolean;
  sequence?: CanvasStageAnimationSequence;
};

export type CanvasStageAnimationSequenceTrigger =
  | 'clip-end'
  | 'clip-loop'
  | 'elapsed';

export type CanvasStageAnimationSequenceStep = {
  id: string;
  clipIndex: number;
  trigger: CanvasStageAnimationSequenceTrigger;
  playLoops: number;
  delaySeconds: number;
  speed: number;
  fadeSeconds: number;
  secondaryClipIndex?: number | null;
  blendWeight?: number;
};

export type CanvasStageAnimationSequence = {
  enabled: boolean;
  loop: boolean;
  steps: CanvasStageAnimationSequenceStep[];
};

export type CanvasStageBonePose = {
  rotationX: number;
  rotationY: number;
  rotationZ: number;
};

export type CanvasStageIkConstraint = {
  id: string;
  boneName: string;
  target: CanvasStageVec3;
  chainLength: number;
  iterations: number;
  enabled: boolean;
  poleTarget?: CanvasStageVec3;
  jointLimits?: Record<
    'x' | 'y' | 'z',
    { min: number; max: number }
  >;
  lockTarget?: boolean;
  footPlant?: boolean;
  plantedY?: number;
  collisionAvoidance?: boolean;
  collisionRadius?: number;
  collisionIterations?: number;
};

export type CanvasStageSnapSettings = {
  enabled: boolean;
  translation: number;
  rotationDegrees: number;
  scale: number;
};

export type CanvasStageVec3 = {
  x: number;
  y: number;
  z: number;
};

export type CanvasStageCamera = {
  id: string;
  name: string;
  parentId?: string | null;
  position: CanvasStageVec3;
  target: CanvasStageVec3;
  fov: number;
  focalLength?: number;
  aspect: number;
  resolution?: {
    width: number;
    height: number;
  };
  locked?: boolean;
  showName?: boolean;
  showNameOffsetY?: number;
  showNameScale?: number;
  showNameOpacity?: number;
  showNameColor?: string;
  bindToHeadOf?: string | null;
  animation?: CanvasStageCameraAnimation;
  constraint?: CanvasStageCameraConstraint;
};

export type CanvasStageCameraConstraint =
  | {
      type: 'follow';
      assetId: string;
      offset: CanvasStageVec3;
      damping: number;
      lookAtTarget: boolean;
    }
  | {
      type: 'look-at';
      assetId: string;
      damping: number;
    }
  | {
      type: 'rail';
      points: CanvasStageVec3[];
      speed: number;
      loop: boolean;
      lookAtAssetId?: string | null;
      curve?: 'polyline' | 'smooth' | 'bezier';
      tension?: number;
      avoidCollisions?: boolean;
      collisionMode?: 'bounds' | 'raycast';
      collisionRadius?: number;
      handles?: Array<{
        in: CanvasStageVec3;
        out: CanvasStageVec3;
      }>;
    };

export type CanvasStageCameraKeyframe = {
  id: string;
  time: number;
  position: CanvasStageVec3;
  target: CanvasStageVec3;
  fov: number;
  easing: 'linear' | 'ease-in-out';
};

export type CanvasStageCameraAnimation = {
  duration: number;
  keyframes: CanvasStageCameraKeyframe[];
};

export type CanvasStageView = {
  position: CanvasStageVec3;
  target: CanvasStageVec3;
  fov: number;
};

export type CanvasStageGizmoSpace = 'world' | 'local';

export type CanvasStagePoseRotation = [number, number, number];

export type CanvasStagePosePreset = {
  label: string;
  boneRotations: Record<string, CanvasStagePoseRotation>;
};

export type CanvasStageMannequin = {
  id: string;
  name: string;
  color: string;
  posePreset?: string;
  boneRotations: Record<string, CanvasStagePoseRotation>;
};

export type GenerationTaskStatus =
  | 'queued'
  | 'running'
  | 'interrupted'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'expired';

export type GenerationTask = {
  id: string;
  nodeId: string;
  nodeType: CanvasNodeType;
  kind: 'text' | 'image' | 'video' | 'audio' | '3d';
  title: string;
  model: string;
  prompt: string;
  status: GenerationTaskStatus;
  assetId?: string;
  error?: string;
  provider?: string;
  providerTaskId?: string;
  apiBaseUrl?: string;
  providerFileUrl?: string;
  fileFormat?: string;
  createdAt: number;
  updatedAt: number;
};

export type CanvasEdge = {
  id: string;
  from: string;
  to: string;
};

export type CanvasStructureColor = {
  hex: string;
  a: number;
};

export type CanvasGroup = {
  id: string;
  title: string;
  nodeIds: string[];
  collapsed: boolean;
  padding?: number;
  color?: CanvasStructureColor | string;
  stackMode?: 'card';
  collapsedX?: number;
  collapsedY?: number;
  stackRestoreLayout?: Array<{
    nodeId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
};

export type CanvasComment = {
  id: string;
  text: string;
  title?: string;
  nodeIds?: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  color?: CanvasStructureColor | string;
  fontColor?: CanvasStructureColor | string;
  fontSize?: number;
};

export type CanvasDocument = {
  id: string;
  projectId?: string;
  name: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  groups?: CanvasGroup[];
  comments?: CanvasComment[];
  viewport: { x: number; y: number; zoom: number };
  updatedAt: number;
};

export type CanvasWorkspace = {
  documents: CanvasDocument[];
  activeDocumentId: string;
};

export type AssetItem = {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | '3d' | 'workflow';
  mimeType: string;
  dataUrl: string;
  size: number;
  createdAt: number;
  tags?: string[];
  favorite?: boolean;
  hidden?: boolean;
  sourceNodeId?: string;
  workflowId?: string;
  folderPath?: string;
  libraryId?: string;
  libraryPath?: string;
  projectPath?: string;
  trashedAt?: number;
  trashedFromFolder?: string;
};

export type AssetFolder = {
  path: string;
  name: string;
  parentPath: string;
  tags?: string[];
  createdAt: number;
  coverAssetId?: string;
  coverRevision?: number;
  coverUpdatedAt?: number;
};

export type AssetLibrary = {
  id: string;
  name: string;
  path?: string;
  source?: 'fsa' | 'desktop';
  createdAt: number;
  lastScannedAt?: number;
  fileCount?: number;
  importedCount?: number;
  lastError?: string;
};

export type CanvasWorkflowAsset = {
  version: 'uw-workflow-v1';
  name: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  groups: CanvasGroup[];
  comments: CanvasComment[];
  createdAt: number;
};

