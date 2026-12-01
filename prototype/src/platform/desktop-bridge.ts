import type {
  ChatApiFormat,
  ChatToolCall,
  ChatToolDefinition,
} from '@/lib/api';
import type {
  CanvasWorkspace,
  ChatTrajectoryEvent,
  PluginCapability,
} from '@/lib/types';

export type DesktopHostKind = 'browser' | 'tauri' | 'electron';

export type DesktopCapabilities = {
  nativeFileSystem: boolean;
  nativeTerminal: boolean;
  windowControls: boolean;
  nativeDialogs: boolean;
  backgroundTasks: boolean;
  nativeMediaProcessing: boolean;
  nativeChatJobs: boolean;
  nativeCanvasDocuments: boolean;
  nativeCanvasTools: boolean;
  nativeMemoryTelemetry: boolean;
  nativeProviderCatalog: boolean;
  nativePluginRuntime: boolean;
  nativeBlenderLiveLink: boolean;
};

export type DesktopBridgeStatus = {
  kind: DesktopHostKind;
  version?: string;
  capabilities: DesktopCapabilities;
};

export type DesktopBridgeProbeResult = {
  ok: boolean;
  kind: DesktopHostKind;
  version?: string;
  latencyMs: number;
  checkedAt: number;
  error?: string;
};

export type DesktopPathSelection = {
  canceled: boolean;
  path?: string;
};

export type DesktopBackgroundTask = {
  kind: 'chat' | 'automation' | 'terminal' | 'workflow';
  label: string;
  prompt?: string;
  conversationId?: string;
  scheduledAt?: number;
  schedule?: {
    type: 'once' | 'interval' | 'daily' | 'weekly' | 'cron';
    expression: string;
    enabled: boolean;
  };
};

export type DesktopBackgroundTaskReceipt = {
  taskId: string;
  scheduledAt?: number;
};

export type DesktopBridgeContractResult = {
  ok: boolean;
  commands: string[];
  error?: string;
};

export type DesktopDirectoryEntry = {
  name: string;
  kind: 'file' | 'directory';
  path: string;
  size?: number;
  updatedAt?: number;
};

export type DesktopTextFile = {
  exists: boolean;
  content?: string;
  size?: number;
  updatedAt?: number;
};

export type DesktopBinaryFile = {
  exists: boolean;
  dataUrl?: string;
  size?: number;
  updatedAt?: number;
};

export type DesktopMediaTool = {
  available: boolean;
  path?: string;
  version?: string;
};

export type DesktopMediaToolsProbe = {
  ffmpeg: DesktopMediaTool;
  ffprobe: DesktopMediaTool;
  checkedAt: number;
};

export type DesktopTimelineExportRequest = {
  durationSec: number;
  clips: Array<Record<string, unknown>>;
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
  suggestedName?: string;
};

export type DesktopTimelineExportResult = {
  dataUrl?: string;
  outputPath?: string;
  bytes?: number;
  durationSec?: number;
};

export type DesktopChatJobProbe = {
  available: boolean;
  supportsTools: boolean;
  version?: string;
};

export type DesktopMemorySnapshot = {
  supported: boolean;
  sampledAt: number;
  webviewProcessBytes?: number;
  totalSystemBytes?: number;
  availableSystemBytes?: number;
  error?: string;
};

export type DesktopProviderCatalogRequest = {
  baseUrl: string;
  apiKey?: string;
  providerHint?:
    | 'auto'
    | 'openai'
    | 'gemini'
    | 'anthropic'
    | 'ollama';
};

export type DesktopProviderCatalogResult = {
  supported: boolean;
  endpoint?: string;
  provider?: string;
  models: Array<{
    id: string;
    name: string;
    ownedBy?: string;
  }>;
};

export type DesktopChatJobRequest = {
  runId: string;
  conversationId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiFormat?: ChatApiFormat;
  previousResponseId?: string;
  responsesStore?: 'auto' | 'on' | 'off';
  messages: Array<Record<string, unknown>>;
  tools?: ChatToolDefinition[];
};

export type DesktopChatToolResult = {
  toolCallId: string;
  content: string;
  isError?: boolean;
};

export type DesktopChatJobState = {
  jobId: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  content?: string;
  error?: string;
  responseId?: string;
  pendingToolCalls?: ChatToolCall[];
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    cachedTokens?: number;
  };
};

export type DesktopCanvasToolRequest = {
  conversationId: string;
  projectId?: string;
  call: ChatToolCall;
};

export type DesktopCanvasWorkspaceSnapshot = {
  exists: boolean;
  workspace?: CanvasWorkspace;
  revision?: string;
  updatedAt?: number;
};

export type DesktopCanvasWorkspaceReceipt = {
  revision: string;
  updatedAt: number;
};

export type DesktopCanvasToolResult =
  | {
      ok: true;
      result: unknown;
      executionId?: string;
      durationMs?: number;
    }
  | {
      ok: false;
      error: string;
      executionId?: string;
      durationMs?: number;
    };

export type DesktopChatEvent = ChatTrajectoryEvent & {
  conversationId: string;
};

export type DesktopPluginDependencyCheck = {
  id: string;
  label: string;
  required: boolean;
  available: boolean;
  path?: string;
  version?: string;
  error?: string;
};

export type DesktopPluginDependencyStatus = {
  pluginId: string;
  state: 'checking' | 'ready' | 'missing' | 'error';
  checks: DesktopPluginDependencyCheck[];
  checkedAt: number;
  error?: string;
};

export type DesktopPluginDependencyInstallPlan = {
  pluginId: string;
  platform: string;
  packageManager?: string;
  command?: string[];
  displayCommand?: string;
  autoInstall: boolean;
  reason: string;
};

export type DesktopBlenderLiveLinkStatus = {
  available: boolean;
  connected: boolean;
  version?: string;
  endpoint?: string;
  error?: string;
};

export type DesktopPluginProgram = {
  format: 'uw-plugin-program.v1';
  code: string;
  hash: string;
  sourceBytes: number;
  compiledBytes: number;
};

export type DesktopPluginToolExecutionRequest = {
  pluginId: string;
  program: DesktopPluginProgram;
  toolName: string;
  input: unknown;
  capabilities: PluginCapability[];
  settings: Record<string, string | number | boolean>;
  timeoutMs: number;
};

export type DesktopPluginToolExecutionResult =
  | {
      ok: true;
      result: unknown;
      executionId?: string;
      durationMs?: number;
    }
  | {
      ok: false;
      error: string;
      executionId?: string;
      durationMs?: number;
    };

export const DESKTOP_COMMANDS = {
  appInfo: 'app:get-info',
  selectPath: 'dialog:select-path',
  openPath: 'filesystem:open-path',
  moveToTrash: 'filesystem:move-to-trash',
  scheduleTask: 'background:schedule-task',
  cancelTask: 'background:cancel-task',
  notify: 'notification:show',
  readTextFile: 'filesystem:read-text',
  writeTextFile: 'filesystem:write-text',
  writeTextFileAtomic: 'filesystem:write-text-atomic',
  createDirectory: 'filesystem:create-directory',
  writeBase64File: 'filesystem:write-base64',
  writeBase64FileAtomic: 'filesystem:write-base64-atomic',
  listDirectory: 'filesystem:list-directory',
  deleteFile: 'filesystem:delete-file',
  readBase64File: 'filesystem:read-base64',
  probeMediaTools: 'media:probe-tools',
  exportTimeline: 'media:export-timeline',
  probeChatJobs: 'chat:probe-jobs',
  startChatJob: 'chat:start-job',
  getChatJob: 'chat:get-job',
  cancelChatJob: 'chat:cancel-job',
  submitChatJobToolResults: 'chat:submit-job-tool-results',
  loadCanvasWorkspace: 'canvas:load-workspace',
  saveCanvasWorkspace: 'canvas:save-workspace',
  executeCanvasTool: 'canvas:execute-tool',
  appendChatEvents: 'chat:append-events',
  listChatEvents: 'chat:list-events',
  clearChatEvents: 'chat:clear-events',
  probePluginDependencies: 'plugin:probe-dependencies',
  planPluginDependencyInstall: 'plugin:plan-dependency-install',
  runPluginDependencyInstall: 'plugin:run-dependency-install',
  executePluginTool: 'plugin:execute-tool',
  setTitlebarTheme: 'set_title_bar_theme',
  probeBlenderLiveLink: 'blender:probe-livelink',
  sendBlenderLiveLinkImage: 'blender:send-livelink-image',
  sampleMemory: 'get_webview_memory_snapshot',
  listProviderCatalog: 'models:list-catalog',
} as const;

type DesktopWindow = Window & {
  __UNLIMITED_WORKS_HOST_CAPABILITIES__?: Partial<DesktopCapabilities>;
  __TAURI_INTERNALS__?: {
    invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
  __TAURI__?: {
    app?: { getVersion?: () => Promise<string> };
  };
  electronAPI?: {
    invoke?: (channel: string, ...args: unknown[]) => Promise<unknown>;
    windowControl?: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
    appInfo?: () => Promise<{ version?: string }>;
  };
};

const browserCapabilities: DesktopCapabilities = {
  nativeFileSystem: false,
  nativeTerminal: false,
  windowControls: false,
  nativeDialogs: false,
  backgroundTasks: false,
  nativeMediaProcessing: false,
  nativeChatJobs: false,
  nativeCanvasDocuments: false,
  nativeCanvasTools: false,
  nativeMemoryTelemetry: false,
  nativeProviderCatalog: false,
  nativePluginRuntime: false,
  nativeBlenderLiveLink: false,
};

export function detectDesktopBridge(): DesktopBridgeStatus {
  if (typeof window === 'undefined') {
    return { kind: 'browser', capabilities: browserCapabilities };
  }
  const desktopWindow = window as DesktopWindow;
  const advertisedCapabilities =
    desktopWindow.__UNLIMITED_WORKS_HOST_CAPABILITIES__;
  const applyAdvertisedCapabilities = (
    capabilities: DesktopCapabilities,
  ): DesktopCapabilities => ({
    ...capabilities,
    ...Object.fromEntries(
      Object.entries(advertisedCapabilities ?? {}).filter(
        ([key, value]) =>
          key in capabilities && typeof value === 'boolean',
      ),
    ),
  });
  if (desktopWindow.__TAURI_INTERNALS__ || desktopWindow.__TAURI__) {
    return {
      kind: 'tauri',
      capabilities: applyAdvertisedCapabilities({
        nativeFileSystem: true,
        nativeTerminal: true,
        windowControls: true,
        nativeDialogs: true,
        backgroundTasks: true,
        nativeMediaProcessing: true,
        nativeChatJobs: true,
        nativeCanvasDocuments: false,
        nativeCanvasTools: true,
        nativeMemoryTelemetry: true,
        nativeProviderCatalog: true,
        nativePluginRuntime: true,
        nativeBlenderLiveLink: true,
      }),
    };
  }
  if (desktopWindow.electronAPI) {
    return {
      kind: 'electron',
      capabilities: applyAdvertisedCapabilities({
        nativeFileSystem: true,
        nativeTerminal: true,
        windowControls: Boolean(desktopWindow.electronAPI.windowControl),
        nativeDialogs: true,
        backgroundTasks: true,
        nativeMediaProcessing: true,
        nativeChatJobs: true,
        nativeCanvasDocuments: false,
        nativeCanvasTools: true,
        nativeMemoryTelemetry: true,
        nativeProviderCatalog: true,
        nativePluginRuntime: true,
        nativeBlenderLiveLink: true,
      }),
    };
  }
  return { kind: 'browser', capabilities: browserCapabilities };
}

export async function invokeDesktop(
  command: string,
  args?: Record<string, unknown>,
) {
  if (typeof window === 'undefined') {
    throw new Error('Desktop bridge is unavailable on the server.');
  }
  const desktopWindow = window as DesktopWindow;
  if (desktopWindow.__TAURI_INTERNALS__?.invoke) {
    return desktopWindow.__TAURI_INTERNALS__.invoke(command, args);
  }
  if (desktopWindow.electronAPI?.invoke) {
    return desktopWindow.electronAPI.invoke(command, args);
  }
  throw new Error('Desktop bridge is unavailable in the browser.');
}

export async function controlDesktopWindow(
  action: 'minimize' | 'maximize' | 'close',
) {
  if (typeof window === 'undefined') return;
  const desktopWindow = window as DesktopWindow;
  if (desktopWindow.electronAPI?.windowControl) {
    await desktopWindow.electronAPI.windowControl(action);
    return;
  }
  if (desktopWindow.__TAURI_INTERNALS__?.invoke) {
    await desktopWindow.__TAURI_INTERNALS__.invoke(
      `plugin:window|${action}`,
      {},
    );
    return;
  }
  throw new Error('Window controls are unavailable in the browser.');
}

export async function setDesktopTitlebarTheme(dark: boolean) {
  if (typeof window === 'undefined') return;
  if (detectDesktopBridge().kind === 'browser') return;
  await invokeDesktop(DESKTOP_COMMANDS.setTitlebarTheme, { dark });
}

export async function probeDesktopBlenderLiveLink(): Promise<DesktopBlenderLiveLinkStatus> {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativeBlenderLiveLink) {
    return {
      available: false,
      connected: false,
      error: 'Blender LiveLink requires an Electron or Tauri host.',
    };
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.probeBlenderLiveLink,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid Blender LiveLink status.');
  }
  return {
    available: result.available === true,
    connected: result.connected === true,
    ...(typeof result.version === 'string' && result.version.trim()
      ? { version: result.version.trim().slice(0, 500) }
      : {}),
    ...(typeof result.endpoint === 'string' && result.endpoint.trim()
      ? { endpoint: result.endpoint.trim().slice(0, 2_000) }
      : {}),
    ...(typeof result.error === 'string' && result.error.trim()
      ? { error: result.error.trim().slice(0, 4_000) }
      : {}),
  };
}

export async function sendDesktopBlenderLiveLinkImage(input: {
  nodeId: string;
  dataUrl: string;
  width?: number;
  height?: number;
}) {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativeBlenderLiveLink) {
    throw new Error('Blender LiveLink requires an Electron or Tauri host.');
  }
  const nodeId = requireText(input.nodeId, 'Canvas node ID', 500);
  const match = input.dataUrl.match(
    /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    throw new Error('Blender LiveLink requires a PNG, JPEG, or WebP image.');
  }
  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length > 128 * 1024 * 1024) {
    throw new Error('Blender LiveLink image exceeds the transfer limit.');
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.sendBlenderLiveLinkImage,
    {
      nodeId,
      mimeType: match[1],
      base64,
      ...(Number.isFinite(input.width) && Number(input.width) > 0
        ? { width: Math.round(Number(input.width)) }
        : {}),
      ...(Number.isFinite(input.height) && Number(input.height) > 0
        ? { height: Math.round(Number(input.height)) }
        : {}),
    },
  )) as { ok?: unknown; error?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error(
      typeof result.error === 'string' && result.error.trim()
        ? result.error.trim().slice(0, 4_000)
        : 'Blender LiveLink rejected the image.',
    );
  }
}

export async function getDesktopVersion() {
  if (typeof window === 'undefined') return undefined;
  const desktopWindow = window as DesktopWindow;
  if (desktopWindow.__TAURI__?.app?.getVersion) {
    return desktopWindow.__TAURI__.app.getVersion();
  }
  return undefined;
}

function requireText(value: unknown, label: string, maxLength = 8_192) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`);
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new Error(`${label} exceeds ${maxLength} characters.`);
  }
  return normalized;
}

function requireBoundedJson(
  value: unknown,
  label: string,
  maxBytes: number,
) {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error(`${label} must be JSON serializable.`);
  }
  if (serialized === undefined) {
    throw new Error(`${label} must be JSON serializable.`);
  }
  const bytes = new TextEncoder().encode(serialized).byteLength;
  if (bytes > maxBytes) {
    throw new Error(`${label} exceeds the ${maxBytes} byte limit.`);
  }
  return bytes;
}

export async function selectDesktopPath(
  kind: 'file' | 'directory' | 'any' = 'file',
  title?: string,
): Promise<DesktopPathSelection> {
  const result = await invokeDesktop(DESKTOP_COMMANDS.selectPath, {
    kind,
    title: title?.trim().slice(0, 200),
  });
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid path selection.');
  }
  const selection = result as Record<string, unknown>;
  const canceled = selection.canceled === true;
  const path =
    typeof selection.path === 'string' ? selection.path.trim() : '';
  if (!canceled && !path) {
    throw new Error('Desktop host did not return a selected path.');
  }
  return { canceled, ...(path ? { path } : {}) };
}

export async function openDesktopPath(path: string) {
  const normalized = requireText(path, 'Path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.openPath, {
    path: normalized,
  })) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not open the path.');
  }
}

export async function moveDesktopPathToTrash(path: string) {
  const normalized = requireText(path, 'Path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.moveToTrash, {
    path: normalized,
  })) as { ok?: unknown; path?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not move the path to trash.');
  }
}

export async function scheduleDesktopBackgroundTask(
  task: DesktopBackgroundTask,
): Promise<DesktopBackgroundTaskReceipt> {
  const label = requireText(task.label, 'Task label', 500);
  const prompt = task.prompt?.slice(0, 60_000);
  const conversationId = task.conversationId?.trim().slice(0, 200);
  const result = (await invokeDesktop(DESKTOP_COMMANDS.scheduleTask, {
    kind: task.kind,
    label,
    ...(prompt ? { prompt } : {}),
    ...(conversationId ? { conversationId } : {}),
    ...(typeof task.scheduledAt === 'number'
      ? { scheduledAt: task.scheduledAt }
      : {}),
    ...(task.schedule ? { schedule: task.schedule } : {}),
  })) as Record<string, unknown> | undefined;
  const taskId =
    result && typeof result.taskId === 'string'
      ? result.taskId.trim()
      : '';
  if (!taskId) {
    throw new Error('Desktop host did not return a background task ID.');
  }
  return {
    taskId,
    ...(typeof result?.scheduledAt === 'number'
      ? { scheduledAt: result.scheduledAt }
      : {}),
  };
}

export async function cancelDesktopBackgroundTask(taskId: string) {
  const normalized = requireText(taskId, 'Task ID', 500);
  await invokeDesktop(DESKTOP_COMMANDS.cancelTask, { taskId: normalized });
}

export async function showDesktopNotification(input: {
  title: string;
  body?: string;
}) {
  const title = requireText(input.title, 'Notification title', 200);
  const body = input.body?.trim().slice(0, 2_000);
  await invokeDesktop(DESKTOP_COMMANDS.notify, {
    title,
    ...(body ? { body } : {}),
  });
}

export function joinDesktopPath(base: string, ...segments: string[]) {
  const normalizedBase = requireText(base, 'Base path').replace(/[\\/]+$/, '');
  const safeSegments = segments.map((segment) => {
    const normalized = requireText(segment, 'Path segment', 500);
    if (
      normalized === '.' ||
      normalized === '..' ||
      normalized.includes('/') ||
      normalized.includes('\\') ||
      normalized.includes('\u0000')
    ) {
      throw new Error(`Invalid desktop path segment: ${normalized}`);
    }
    return normalized;
  });
  return [normalizedBase, ...safeSegments].join('/');
}

export async function readDesktopTextFile(
  path: string,
): Promise<DesktopTextFile> {
  const normalized = requireText(path, 'File path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.readTextFile, {
    path: normalized,
  })) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid file response.');
  }
  if (result.exists !== true) return { exists: false };
  if (typeof result.content !== 'string') {
    throw new Error('Desktop host returned no file content.');
  }
  return {
    exists: true,
    content: result.content,
    ...(typeof result.size === 'number' ? { size: result.size } : {}),
    ...(typeof result.updatedAt === 'number'
      ? { updatedAt: result.updatedAt }
      : {}),
  };
}

export async function writeDesktopTextFile(path: string, content: string) {
  const normalized = requireText(path, 'File path');
  if (typeof content !== 'string' || content.length > 64 * 1024 * 1024) {
    throw new Error('Desktop file content is invalid or too large.');
  }
  const result = (await invokeDesktop(DESKTOP_COMMANDS.writeTextFile, {
    path: normalized,
    content,
  })) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not write the file.');
  }
}

export async function writeDesktopTextFileAtomic(
  path: string,
  content: string,
) {
  const normalized = requireText(path, 'File path');
  if (typeof content !== 'string' || content.length > 64 * 1024 * 1024) {
    throw new Error('Desktop file content is invalid or too large.');
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.writeTextFileAtomic,
    {
      path: normalized,
      content,
    },
  )) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not atomically write the file.');
  }
  const written = await readDesktopTextFile(normalized);
  if (!written.exists || written.content !== content) {
    throw new Error('Desktop atomic write verification failed.');
  }
}

export async function createDesktopDirectory(path: string) {
  const normalized = requireText(path, 'Directory path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.createDirectory, {
    path: normalized,
  })) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not create the directory.');
  }
}

export async function writeDesktopBinaryFile(path: string, dataUrl: string) {
  const normalized = requireText(path, 'File path');
  const match = dataUrl.match(
    /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    throw new Error('Desktop binary data URL is invalid.');
  }
  if (match[2].length > 256 * 1024 * 1024) {
    throw new Error('Desktop binary file exceeds the transfer limit.');
  }
  const result = (await invokeDesktop(DESKTOP_COMMANDS.writeBase64File, {
    path: normalized,
    mimeType: match[1],
    base64: match[2].replace(/\s+/g, ''),
  })) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not write the binary file.');
  }
}

export async function writeDesktopBinaryFileAtomic(
  path: string,
  dataUrl: string,
) {
  const normalized = requireText(path, 'File path');
  const match = dataUrl.match(
    /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    throw new Error('Desktop binary data URL is invalid.');
  }
  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length > 256 * 1024 * 1024) {
    throw new Error('Desktop binary file exceeds the transfer limit.');
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.writeBase64FileAtomic,
    {
      path: normalized,
      mimeType: match[1],
      base64,
    },
  )) as { ok?: unknown } | undefined;
  if (result && typeof result === 'object' && result.ok === false) {
    throw new Error('Desktop host could not atomically write the binary file.');
  }
  const written = await readDesktopBinaryFile(normalized);
  if (
    !written.exists ||
    !written.dataUrl?.startsWith(`data:${match[1]};base64,`) ||
    written.dataUrl.slice(written.dataUrl.indexOf(',') + 1) !== base64
  ) {
    throw new Error('Desktop atomic binary write verification failed.');
  }
}

export async function listDesktopDirectory(path: string) {
  const normalized = requireText(path, 'Directory path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.listDirectory, {
    path: normalized,
  })) as unknown;
  if (!Array.isArray(result)) {
    throw new Error('Desktop host returned an invalid directory listing.');
  }
  return result.flatMap((candidate): DesktopDirectoryEntry[] => {
    if (!candidate || typeof candidate !== 'object') return [];
    const entry = candidate as Record<string, unknown>;
    if (
      typeof entry.name !== 'string' ||
      (entry.kind !== 'file' && entry.kind !== 'directory') ||
      typeof entry.path !== 'string'
    ) {
      return [];
    }
    return [
      {
        name: entry.name,
        kind: entry.kind,
        path: entry.path,
        ...(typeof entry.size === 'number' ? { size: entry.size } : {}),
        ...(typeof entry.updatedAt === 'number'
          ? { updatedAt: entry.updatedAt }
          : {}),
      },
    ];
  });
}

export async function deleteDesktopFile(path: string) {
  const normalized = requireText(path, 'File path');
  await invokeDesktop(DESKTOP_COMMANDS.deleteFile, { path: normalized });
}

export async function readDesktopBinaryFile(
  path: string,
): Promise<DesktopBinaryFile> {
  const normalized = requireText(path, 'File path');
  const result = (await invokeDesktop(DESKTOP_COMMANDS.readBase64File, {
    path: normalized,
  })) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid binary file response.');
  }
  if (result.exists !== true) return { exists: false };
  if (
    typeof result.base64 !== 'string' ||
    typeof result.mimeType !== 'string'
  ) {
    throw new Error('Desktop host returned invalid binary file data.');
  }
  return {
    exists: true,
    dataUrl: `data:${result.mimeType};base64,${result.base64}`,
    ...(typeof result.size === 'number' ? { size: result.size } : {}),
    ...(typeof result.updatedAt === 'number'
      ? { updatedAt: result.updatedAt }
      : {}),
  };
}

function normalizeDesktopMediaTool(value: unknown): DesktopMediaTool {
  const entry =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  return {
    available: entry.available === true,
    ...(typeof entry.path === 'string' && entry.path.trim()
      ? { path: entry.path.trim() }
      : {}),
    ...(typeof entry.version === 'string' && entry.version.trim()
      ? { version: entry.version.trim().slice(0, 500) }
      : {}),
  };
}

export async function probeDesktopMediaTools(): Promise<DesktopMediaToolsProbe> {
  const status = detectDesktopBridge();
  if (!status.capabilities.nativeMediaProcessing) {
    return {
      ffmpeg: { available: false },
      ffprobe: { available: false },
      checkedAt: Date.now(),
    };
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.probeMediaTools,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid media-tools response.');
  }
  return {
    ffmpeg: normalizeDesktopMediaTool(result.ffmpeg),
    ffprobe: normalizeDesktopMediaTool(result.ffprobe),
    checkedAt:
      typeof result.checkedAt === 'number'
        ? result.checkedAt
        : Date.now(),
  };
}

function byteValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

export async function sampleDesktopMemory(): Promise<DesktopMemorySnapshot> {
  const sampledAt = Date.now();
  const status = detectDesktopBridge();
  if (!status.capabilities.nativeMemoryTelemetry) {
    return { supported: false, sampledAt };
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.sampleMemory,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid memory snapshot.');
  }
  const webviewProcessBytes =
    byteValue(result.webviewProcessBytes) ??
    byteValue(result.webview_process_bytes);
  const totalSystemBytes =
    byteValue(result.totalSystemBytes) ??
    byteValue(result.total_system_bytes);
  const availableSystemBytes =
    byteValue(result.availableSystemBytes) ??
    byteValue(result.available_system_bytes);
  return {
    supported: result.supported === true,
    sampledAt:
      typeof result.sampledAt === 'number'
        ? result.sampledAt
        : sampledAt,
    ...(webviewProcessBytes !== undefined
      ? { webviewProcessBytes }
      : {}),
    ...(totalSystemBytes !== undefined ? { totalSystemBytes } : {}),
    ...(availableSystemBytes !== undefined
      ? { availableSystemBytes }
      : {}),
    ...(typeof result.error === 'string' && result.error.trim()
      ? { error: result.error.trim().slice(0, 2_000) }
      : {}),
  };
}

export async function listDesktopProviderCatalog(
  input: DesktopProviderCatalogRequest,
): Promise<DesktopProviderCatalogResult> {
  const status = detectDesktopBridge();
  if (!status.capabilities.nativeProviderCatalog) {
    return { supported: false, models: [] };
  }
  const baseUrl = requireText(input.baseUrl, 'Provider base URL', 4_096);
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error('Provider base URL must use HTTP(S).');
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.listProviderCatalog,
    {
      baseUrl,
      ...(input.apiKey?.trim()
        ? { apiKey: input.apiKey.trim().slice(0, 20_000) }
        : {}),
      providerHint: input.providerHint ?? 'auto',
    },
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid provider catalog.');
  }
  const source = Array.isArray(result.models) ? result.models : [];
  const seen = new Set<string>();
  const normalizedModels = source.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object') return [];
    const entry = candidate as Record<string, unknown>;
    const id =
      typeof entry.id === 'string'
        ? entry.id.trim()
        : typeof entry.name === 'string'
          ? entry.name.trim()
          : '';
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim()
        : id;
    const ownedBy =
      typeof entry.ownedBy === 'string' && entry.ownedBy.trim()
        ? entry.ownedBy.trim()
        : undefined;
    return [{ id, name, ...(ownedBy ? { ownedBy } : {}) }];
  });
  const models = normalizedModels.slice(0, 500);
  return {
    supported: result.supported === true,
    ...(typeof result.endpoint === 'string' && result.endpoint.trim()
      ? { endpoint: result.endpoint.trim().slice(0, 4_096) }
      : {}),
    ...(typeof result.provider === 'string' && result.provider.trim()
      ? { provider: result.provider.trim().slice(0, 100) }
      : {}),
    models,
  };
}

function normalizeDesktopPluginDependencyStatus(
  value: unknown,
): DesktopPluginDependencyStatus | null {
  if (!value || typeof value !== 'object') return null;
  const status = value as Record<string, unknown>;
  const pluginId =
    typeof status.pluginId === 'string' ? status.pluginId.trim() : '';
  const state =
    status.state === 'checking' ||
    status.state === 'ready' ||
    status.state === 'missing' ||
    status.state === 'error'
      ? status.state
      : undefined;
  if (!pluginId || !state || !Array.isArray(status.checks)) return null;
  const checks = status.checks.flatMap(
    (candidate): DesktopPluginDependencyCheck[] => {
      if (!candidate || typeof candidate !== 'object') return [];
      const check = candidate as Record<string, unknown>;
      const id = typeof check.id === 'string' ? check.id.trim() : '';
      const label =
        typeof check.label === 'string' ? check.label.trim() : '';
      if (!id || !label) return [];
      return [
        {
          id,
          label,
          required: check.required === true,
          available: check.available === true,
          ...(typeof check.path === 'string' && check.path.trim()
            ? { path: check.path.trim().slice(0, 8_192) }
            : {}),
          ...(typeof check.version === 'string' && check.version.trim()
            ? { version: check.version.trim().slice(0, 2_000) }
            : {}),
          ...(typeof check.error === 'string' && check.error.trim()
            ? { error: check.error.trim().slice(0, 4_000) }
            : {}),
        },
      ];
    },
  );
  return {
    pluginId,
    state,
    checks,
    checkedAt:
      typeof status.checkedAt === 'number' &&
      Number.isFinite(status.checkedAt)
        ? status.checkedAt
        : Date.now(),
    ...(typeof status.error === 'string' && status.error.trim()
      ? { error: status.error.trim().slice(0, 4_000) }
      : {}),
  };
}

export async function probeDesktopPluginDependencies() {
  const status = detectDesktopBridge();
  if (!status.capabilities.nativePluginRuntime) return null;
  const result = await invokeDesktop(
    DESKTOP_COMMANDS.probePluginDependencies,
  );
  const source =
    Array.isArray(result)
      ? result
      : result && typeof result === 'object'
        ? (result as Record<string, unknown>).results
        : [];
  if (!Array.isArray(source)) return [];
  return source
    .map(normalizeDesktopPluginDependencyStatus)
    .filter(
      (item): item is DesktopPluginDependencyStatus => Boolean(item),
    );
}

function normalizeDesktopPluginDependencyPlan(
  value: unknown,
  pluginId: string,
): DesktopPluginDependencyInstallPlan | null {
  if (!value || typeof value !== 'object') return null;
  const plan = value as Record<string, unknown>;
  const reason =
    typeof plan.reason === 'string' ? plan.reason.trim() : '';
  if (!reason) return null;
  return {
    pluginId,
    platform:
      typeof plan.platform === 'string'
        ? plan.platform.slice(0, 100)
        : 'desktop',
    ...(typeof plan.packageManager === 'string' &&
    plan.packageManager.trim()
      ? { packageManager: plan.packageManager.trim().slice(0, 500) }
      : {}),
    ...(Array.isArray(plan.command)
      ? {
          command: plan.command
            .filter((entry): entry is string => typeof entry === 'string')
            .slice(0, 32)
            .map((entry) => entry.slice(0, 8_192)),
        }
      : {}),
    ...(typeof plan.displayCommand === 'string' &&
    plan.displayCommand.trim()
      ? { displayCommand: plan.displayCommand.trim().slice(0, 8_192) }
      : {}),
    autoInstall: plan.autoInstall === true,
    reason,
  };
}

export async function planDesktopPluginDependencyInstall(
  pluginId: string,
) {
  const normalized = requireText(pluginId, 'Plugin ID', 500);
  const status = detectDesktopBridge();
  if (!status.capabilities.nativePluginRuntime) return null;
  const result = await invokeDesktop(
    DESKTOP_COMMANDS.planPluginDependencyInstall,
    { pluginId: normalized },
  );
  const plan =
    result && typeof result === 'object' &&
    'plan' in (result as Record<string, unknown>)
      ? (result as Record<string, unknown>).plan
      : result;
  return normalizeDesktopPluginDependencyPlan(plan, normalized);
}

export async function runDesktopPluginDependencyInstall(
  pluginId: string,
) {
  const normalized = requireText(pluginId, 'Plugin ID', 500);
  const status = detectDesktopBridge();
  if (!status.capabilities.nativePluginRuntime) return null;
  const result = await invokeDesktop(
    DESKTOP_COMMANDS.runPluginDependencyInstall,
    { pluginId: normalized },
  );
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid dependency install result.');
  }
  const record = result as Record<string, unknown>;
  const state =
    record.state === 'ready' ||
    record.state === 'manual' ||
    record.state === 'failed'
      ? record.state
      : undefined;
  const normalizedStatus = normalizeDesktopPluginDependencyStatus(
    record.status,
  );
  if (!state || !normalizedStatus) {
    throw new Error('Desktop host returned an incomplete dependency install result.');
  }
  return {
    state,
    status: normalizedStatus,
    ...(typeof record.error === 'string' && record.error.trim()
      ? { error: record.error.trim().slice(0, 8_000) }
      : {}),
  };
}

const PLUGIN_CAPABILITIES = new Set<PluginCapability>([
  'network',
  'filesystem',
  'canvas',
  'clipboard',
  'terminal',
]);

function normalizeDesktopPluginExecutionRequest(
  request: DesktopPluginToolExecutionRequest,
): DesktopPluginToolExecutionRequest {
  const pluginId = requireText(request.pluginId, 'Plugin ID', 500);
  const toolName = requireText(request.toolName, 'Plugin tool name', 200);
  if (!/^[a-z][a-z0-9_-]*$/.test(toolName)) {
    throw new Error('Plugin tool name is invalid.');
  }
  if (request.program?.format !== 'uw-plugin-program.v1') {
    throw new Error('Plugin program format is unsupported.');
  }
  if (
    typeof request.program.code !== 'string' ||
    !request.program.code.trim()
  ) {
    throw new Error('Plugin program code is required.');
  }
  const codeBytes = new TextEncoder().encode(request.program.code).byteLength;
  if (codeBytes > 1024 * 1024) {
    throw new Error('Plugin program exceeds the 1 MiB limit.');
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(request.program.hash)) {
    throw new Error('Plugin program hash is invalid.');
  }
  if (
    !Number.isSafeInteger(request.program.sourceBytes) ||
    request.program.sourceBytes < 1 ||
    request.program.sourceBytes > 256 * 1024 ||
    !Number.isSafeInteger(request.program.compiledBytes) ||
    request.program.compiledBytes !== codeBytes
  ) {
    throw new Error('Plugin program byte metadata is invalid.');
  }
  if (
    !Array.isArray(request.capabilities) ||
    request.capabilities.length > 5 ||
    new Set(request.capabilities).size !== request.capabilities.length ||
    request.capabilities.some(
      (capability) => !PLUGIN_CAPABILITIES.has(capability),
    )
  ) {
    throw new Error('Plugin capability list is invalid.');
  }
  if (
    !request.settings ||
    typeof request.settings !== 'object' ||
    Array.isArray(request.settings) ||
    Object.keys(request.settings).length > 128
  ) {
    throw new Error('Plugin settings snapshot is invalid.');
  }
  for (const [key, value] of Object.entries(request.settings)) {
    if (
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,199}$/.test(key) ||
      !(
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      ) ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw new Error('Plugin settings snapshot contains an invalid value.');
    }
  }
  requireBoundedJson(request.input ?? null, 'Plugin tool input', 4 * 1024 * 1024);
  requireBoundedJson(request.settings, 'Plugin settings snapshot', 64 * 1024);
  if (
    !Number.isSafeInteger(request.timeoutMs) ||
    request.timeoutMs < 100 ||
    request.timeoutMs > 30_000
  ) {
    throw new Error('Plugin execution timeout is invalid.');
  }
  return {
    ...request,
    pluginId,
    toolName,
    capabilities: [...request.capabilities],
    settings: { ...request.settings },
  };
}

export async function executeDesktopPluginTool(
  request: DesktopPluginToolExecutionRequest,
): Promise<DesktopPluginToolExecutionResult | null> {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativePluginRuntime) return null;
  const normalized = normalizeDesktopPluginExecutionRequest(request);
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.executePluginTool,
    normalized as unknown as Record<string, unknown>,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid plugin execution result.');
  }
  requireBoundedJson(result, 'Plugin execution response', 1024 * 1024);
  const executionId =
    typeof result.executionId === 'string' && result.executionId.trim()
      ? result.executionId.trim().slice(0, 500)
      : undefined;
  const durationMs =
    typeof result.durationMs === 'number' &&
    Number.isFinite(result.durationMs) &&
    result.durationMs >= 0
      ? Math.round(result.durationMs)
      : undefined;
  if (result.ok === true) {
    return {
      ok: true,
      result: result.result ?? null,
      ...(executionId ? { executionId } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
  }
  if (result.ok === false) {
    return {
      ok: false,
      error:
        typeof result.error === 'string' && result.error.trim()
          ? result.error.trim().slice(0, 8_000)
          : 'Desktop plugin execution failed.',
      ...(executionId ? { executionId } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
  }
  throw new Error('Desktop host returned an incomplete plugin execution result.');
}

export async function exportDesktopTimeline(
  request: DesktopTimelineExportRequest,
): Promise<DesktopTimelineExportResult> {
  if (
    !Number.isFinite(request.durationSec) ||
    request.durationSec <= 0 ||
    request.durationSec > 600 ||
    !Array.isArray(request.clips) ||
    request.clips.length === 0 ||
    request.clips.length > 200 ||
    !request.export
  ) {
    throw new Error('Desktop timeline export request is invalid.');
  }
  const transferBytes = request.clips.reduce((total, clip) => {
    const dataUrl =
      typeof clip.dataUrl === 'string' ? clip.dataUrl : '';
    return total + dataUrl.length;
  }, 0);
  if (transferBytes > 256 * 1024 * 1024) {
    throw new Error('Desktop timeline export exceeds the transfer limit.');
  }
  const result = (await invokeDesktop(DESKTOP_COMMANDS.exportTimeline, {
    request,
  })) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid timeline export result.');
  }
  if (result.ok === false) {
    throw new Error(
      typeof result.error === 'string' && result.error.trim()
        ? result.error.trim()
        : 'Desktop host timeline export failed.',
    );
  }
  const dataUrl =
    typeof result.dataUrl === 'string' ? result.dataUrl.trim() : '';
  if (dataUrl && !/^data:video\/[^;]+;base64,/i.test(dataUrl)) {
    throw new Error('Desktop host returned invalid timeline video data.');
  }
  const outputPath =
    typeof result.outputPath === 'string' ? result.outputPath.trim() : '';
  if (!dataUrl && !outputPath) {
    throw new Error('Desktop host returned no timeline output.');
  }
  return {
    ...(dataUrl ? { dataUrl } : {}),
    ...(outputPath ? { outputPath } : {}),
    ...(typeof result.bytes === 'number' ? { bytes: result.bytes } : {}),
    ...(typeof result.durationSec === 'number'
      ? { durationSec: result.durationSec }
      : {}),
  };
}

export async function probeDesktopChatJobs(): Promise<DesktopChatJobProbe> {
  const status = detectDesktopBridge();
  if (!status.capabilities.nativeChatJobs) {
    return { available: false, supportsTools: false };
  }
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.probeChatJobs,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid Chat job probe.');
  }
  return {
    available: result.available === true,
    supportsTools: result.supportsTools === true,
    ...(typeof result.version === 'string' && result.version.trim()
      ? { version: result.version.trim().slice(0, 500) }
      : {}),
  };
}

function normalizeDesktopChatToolCalls(value: unknown): ChatToolCall[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate): ChatToolCall[] => {
    if (!candidate || typeof candidate !== 'object') return [];
    const call = candidate as Record<string, unknown>;
    const functionRecord =
      call.function && typeof call.function === 'object'
        ? (call.function as Record<string, unknown>)
        : {};
    const id = typeof call.id === 'string' ? call.id.trim() : '';
    const name =
      typeof functionRecord.name === 'string'
        ? functionRecord.name.trim()
        : '';
    const args =
      typeof functionRecord.arguments === 'string'
        ? functionRecord.arguments.slice(0, 1_000_000)
        : '';
    if (!id || !name) return [];
    return [
      {
        id,
        type: 'function',
        function: { name, arguments: args },
      },
    ];
  });
}

function normalizeDesktopChatJobState(value: unknown): DesktopChatJobState {
  if (!value || typeof value !== 'object') {
    throw new Error('Desktop host returned an invalid Chat job state.');
  }
  const recordValue = value as Record<string, unknown>;
  const jobId =
    typeof recordValue.jobId === 'string' ? recordValue.jobId.trim() : '';
  const status =
    recordValue.status === 'queued' ||
    recordValue.status === 'running' ||
    recordValue.status === 'completed' ||
    recordValue.status === 'failed' ||
    recordValue.status === 'cancelled'
      ? recordValue.status
      : undefined;
  if (!jobId || !status) {
    throw new Error('Desktop host returned an incomplete Chat job state.');
  }
  const content =
    typeof recordValue.content === 'string'
      ? recordValue.content.slice(0, 2_000_000)
      : '';
  if (status === 'completed' && !content.trim()) {
    throw new Error('Desktop Chat job completed without content.');
  }
  const usageRecord =
    recordValue.usage && typeof recordValue.usage === 'object'
      ? (recordValue.usage as Record<string, unknown>)
      : {};
  const pendingToolCalls = normalizeDesktopChatToolCalls(
    recordValue.pendingToolCalls,
  );
  return {
    jobId,
    status,
    ...(content ? { content } : {}),
    ...(pendingToolCalls.length > 0
      ? { pendingToolCalls }
      : {}),
    ...(typeof recordValue.responseId === 'string' &&
    recordValue.responseId.trim()
      ? { responseId: recordValue.responseId.trim().slice(0, 500) }
      : {}),
    ...(typeof recordValue.error === 'string' && recordValue.error.trim()
      ? { error: recordValue.error.trim().slice(0, 20_000) }
      : {}),
    ...(Object.keys(usageRecord).length > 0
      ? {
          usage: {
            ...(typeof usageRecord.promptTokens === 'number'
              ? { promptTokens: usageRecord.promptTokens }
              : {}),
            ...(typeof usageRecord.completionTokens === 'number'
              ? { completionTokens: usageRecord.completionTokens }
              : {}),
            ...(typeof usageRecord.totalTokens === 'number'
              ? { totalTokens: usageRecord.totalTokens }
              : {}),
            ...(typeof usageRecord.cachedTokens === 'number'
              ? { cachedTokens: usageRecord.cachedTokens }
              : {}),
          },
        }
      : {}),
  };
}

export async function startDesktopChatJob(
  input: DesktopChatJobRequest,
): Promise<DesktopChatJobState> {
  if (
    !input.runId.trim() ||
    !input.conversationId.trim() ||
    !/^https?:\/\//i.test(input.baseUrl.trim()) ||
    !input.apiKey.trim() ||
    !input.model.trim() ||
    !Array.isArray(input.messages) ||
    input.messages.length === 0 ||
    input.messages.length > 200 ||
    (input.tools !== undefined &&
      (!Array.isArray(input.tools) || input.tools.length > 64))
  ) {
    throw new Error('Desktop Chat job request is invalid.');
  }
  if (
    JSON.stringify({
      messages: input.messages,
      tools: input.tools ?? [],
    }).length >
    4 * 1024 * 1024
  ) {
    throw new Error('Desktop Chat job messages exceed the transfer limit.');
  }
  const result = await invokeDesktop(DESKTOP_COMMANDS.startChatJob, {
    request: input,
  });
  return normalizeDesktopChatJobState(result);
}

export async function getDesktopChatJob(jobId: string) {
  const normalized = requireText(jobId, 'Chat job ID', 500);
  const result = await invokeDesktop(DESKTOP_COMMANDS.getChatJob, {
    jobId: normalized,
  });
  return normalizeDesktopChatJobState(result);
}

export async function cancelDesktopChatJob(jobId: string) {
  const normalized = requireText(jobId, 'Chat job ID', 500);
  const result = await invokeDesktop(DESKTOP_COMMANDS.cancelChatJob, {
    jobId: normalized,
  });
  return normalizeDesktopChatJobState(result);
}

export async function loadDesktopCanvasWorkspace(): Promise<DesktopCanvasWorkspaceSnapshot> {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativeCanvasDocuments) return { exists: false };
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.loadCanvasWorkspace,
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid Canvas workspace.');
  }
  if (result.exists !== true) return { exists: false };
  if (
    !result.workspace ||
    typeof result.workspace !== 'object' ||
    Array.isArray(result.workspace)
  ) {
    throw new Error('Desktop host returned no Canvas workspace data.');
  }
  requireBoundedJson(
    result.workspace,
    'Desktop Canvas workspace',
    64 * 1024 * 1024,
  );
  const revision =
    typeof result.revision === 'string' && result.revision.trim()
      ? result.revision.trim().slice(0, 500)
      : undefined;
  if (!revision) {
    throw new Error('Desktop host returned no Canvas workspace revision.');
  }
  return {
    exists: true,
    workspace: result.workspace as CanvasWorkspace,
    revision,
    ...(typeof result.updatedAt === 'number' &&
    Number.isFinite(result.updatedAt)
      ? { updatedAt: result.updatedAt }
      : {}),
  };
}

export async function saveDesktopCanvasWorkspace(
  workspace: CanvasWorkspace,
  expectedRevision?: string,
): Promise<DesktopCanvasWorkspaceReceipt> {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativeCanvasDocuments) {
    throw new Error('Desktop Canvas documents are unavailable.');
  }
  if (
    !workspace ||
    !Array.isArray(workspace.documents) ||
    workspace.documents.length === 0 ||
    typeof workspace.activeDocumentId !== 'string' ||
    !workspace.activeDocumentId.trim()
  ) {
    throw new Error('Canvas workspace is invalid.');
  }
  requireBoundedJson(
    workspace,
    'Desktop Canvas workspace',
    64 * 1024 * 1024,
  );
  const normalizedRevision =
    typeof expectedRevision === 'string' && expectedRevision.trim()
      ? expectedRevision.trim().slice(0, 500)
      : undefined;
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.saveCanvasWorkspace,
    {
      workspace,
      ...(normalizedRevision
        ? { expectedRevision: normalizedRevision }
        : {}),
    },
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid Canvas save receipt.');
  }
  if (result.ok === false) {
    throw new Error(
      typeof result.error === 'string' && result.error.trim()
        ? result.error.trim().slice(0, 8_000)
        : 'Desktop host could not save the Canvas workspace.',
    );
  }
  const revision =
    typeof result.revision === 'string' && result.revision.trim()
      ? result.revision.trim().slice(0, 500)
      : '';
  if (!revision) {
    throw new Error('Desktop host returned no Canvas save revision.');
  }
  return {
    revision,
    updatedAt:
      typeof result.updatedAt === 'number' && Number.isFinite(result.updatedAt)
        ? result.updatedAt
        : Date.now(),
  };
}

export async function executeDesktopCanvasTool(
  request: DesktopCanvasToolRequest,
): Promise<DesktopCanvasToolResult | null> {
  const bridge = detectDesktopBridge();
  if (!bridge.capabilities.nativeCanvasTools) return null;
  const conversationId = requireText(
    request.conversationId,
    'Conversation ID',
    500,
  );
  const projectId = request.projectId?.trim()
    ? requireText(request.projectId, 'Project ID', 500)
    : undefined;
  const call = normalizeDesktopChatToolCalls([request.call])[0];
  if (
    !call ||
    !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(call.function.name) ||
    call.function.arguments.length > 1_000_000
  ) {
    throw new Error('Desktop Canvas tool call is invalid.');
  }
  requireBoundedJson(
    { conversationId, projectId, call },
    'Desktop Canvas tool request',
    1 * 1024 * 1024,
  );
  const result = (await invokeDesktop(
    DESKTOP_COMMANDS.executeCanvasTool,
    { conversationId, ...(projectId ? { projectId } : {}), call },
  )) as Record<string, unknown> | undefined;
  if (!result || typeof result !== 'object') {
    throw new Error('Desktop host returned an invalid Canvas tool result.');
  }
  requireBoundedJson(result, 'Desktop Canvas tool response', 4 * 1024 * 1024);
  const executionId =
    typeof result.executionId === 'string' && result.executionId.trim()
      ? result.executionId.trim().slice(0, 500)
      : undefined;
  const durationMs =
    typeof result.durationMs === 'number' &&
    Number.isFinite(result.durationMs) &&
    result.durationMs >= 0
      ? Math.round(result.durationMs)
      : undefined;
  if (result.ok === true) {
    return {
      ok: true,
      result: result.result ?? null,
      ...(executionId ? { executionId } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
  }
  if (result.ok === false) {
    return {
      ok: false,
      error:
        typeof result.error === 'string' && result.error.trim()
          ? result.error.trim().slice(0, 8_000)
          : 'Desktop Canvas tool execution failed.',
      ...(executionId ? { executionId } : {}),
      ...(durationMs !== undefined ? { durationMs } : {}),
    };
  }
  throw new Error(
    'Desktop host returned an incomplete Canvas tool result.',
  );
}

export async function submitDesktopChatJobToolResults(
  jobId: string,
  results: DesktopChatToolResult[],
) {
  const normalizedJobId = requireText(jobId, 'Chat job ID', 500);
  if (!Array.isArray(results) || results.length === 0 || results.length > 64) {
    throw new Error('Desktop Chat job tool results are invalid.');
  }
  const normalizedResults = results.map((result) => {
    const toolCallId = requireText(result.toolCallId, 'Tool call ID', 500);
    if (
      typeof result.content !== 'string' ||
      !result.content ||
      result.content.length > 4 * 1024 * 1024
    ) {
      throw new Error('Desktop Chat job tool result content is invalid.');
    }
    return {
      toolCallId,
      content: result.content,
      isError: result.isError === true,
    };
  });
  if (JSON.stringify(normalizedResults).length > 8 * 1024 * 1024) {
    throw new Error('Desktop Chat job tool results exceed the transfer limit.');
  }
  const result = await invokeDesktop(
    DESKTOP_COMMANDS.submitChatJobToolResults,
    {
      jobId: normalizedJobId,
      results: normalizedResults,
    },
  );
  return normalizeDesktopChatJobState(result);
}

function normalizeDesktopChatEvents(
  value: unknown,
  conversationId: string,
): DesktopChatEvent[] {
  const source = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? (value as Record<string, unknown>).events
      : [];
  if (!Array.isArray(source)) return [];
  return source
    .flatMap((candidate): DesktopChatEvent[] => {
      if (!candidate || typeof candidate !== 'object') return [];
      const event = candidate as Record<string, unknown>;
      const id = typeof event.id === 'string' ? event.id.trim() : '';
      const kind =
        event.kind === 'message' ||
        event.kind === 'run' ||
        event.kind === 'tool'
          ? event.kind
          : undefined;
      const title =
        typeof event.title === 'string' ? event.title.trim() : '';
      const type =
        typeof event.type === 'string' ? event.type.trim() : '';
      const createdAt =
        typeof event.createdAt === 'number' &&
        Number.isFinite(event.createdAt)
          ? event.createdAt
          : 0;
      if (!id || !kind || !type || !title || createdAt <= 0) return [];
      const status =
        event.status === 'running' ||
        event.status === 'success' ||
        event.status === 'error' ||
        event.status === 'warning'
          ? event.status
          : undefined;
      return [
        {
          id,
          conversationId,
          kind,
          type,
          title,
          ...(typeof event.detail === 'string'
            ? { detail: event.detail.slice(0, 200_000) }
            : {}),
          ...(status ? { status } : {}),
          createdAt,
        },
      ];
    })
    .sort((left, right) => left.createdAt - right.createdAt)
    .slice(-200);
}

export async function appendDesktopChatEvents(
  conversationId: string,
  events: ChatTrajectoryEvent[],
) {
  const normalizedConversationId = requireText(
    conversationId,
    'Conversation ID',
    500,
  );
  if (!Array.isArray(events) || events.length === 0 || events.length > 200) {
    throw new Error('Desktop Chat events are invalid.');
  }
  const normalizedEvents = events.map((event) => ({
    id: requireText(event.id, 'Chat event ID', 500),
    kind: event.kind,
    type: requireText(event.type, 'Chat event type', 500),
    title: requireText(event.title, 'Chat event title', 2_000),
    ...(typeof event.detail === 'string'
      ? { detail: event.detail.slice(0, 200_000) }
      : {}),
    ...(event.status ? { status: event.status } : {}),
    createdAt: event.createdAt,
  }));
  if (JSON.stringify(normalizedEvents).length > 8 * 1024 * 1024) {
    throw new Error('Desktop Chat events exceed the transfer limit.');
  }
  const result = await invokeDesktop(DESKTOP_COMMANDS.appendChatEvents, {
    conversationId: normalizedConversationId,
    events: normalizedEvents,
  });
  return result !== undefined;
}

export async function listDesktopChatEvents(conversationId: string) {
  const normalizedConversationId = requireText(
    conversationId,
    'Conversation ID',
    500,
  );
  const result = await invokeDesktop(DESKTOP_COMMANDS.listChatEvents, {
    conversationId: normalizedConversationId,
  });
  return normalizeDesktopChatEvents(result, normalizedConversationId);
}

export async function clearDesktopChatEvents(conversationId: string) {
  const normalizedConversationId = requireText(
    conversationId,
    'Conversation ID',
    500,
  );
  await invokeDesktop(DESKTOP_COMMANDS.clearChatEvents, {
    conversationId: normalizedConversationId,
  });
}

export async function probeDesktopContract(): Promise<DesktopBridgeContractResult> {
  const status = detectDesktopBridge();
  if (status.kind === 'browser') {
    return {
      ok: false,
      commands: [],
      error: 'Native desktop transport is unavailable in the browser.',
    };
  }
  try {
    const selection = await selectDesktopPath('file', 'Desktop bridge check');
    if (!selection.canceled && selection.path) {
      await openDesktopPath(selection.path);
    }
    const task = await scheduleDesktopBackgroundTask({
      kind: 'chat',
      label: 'Desktop bridge check',
      prompt: 'Verify the desktop bridge.',
    });
    await cancelDesktopBackgroundTask(task.taskId);
    await showDesktopNotification({
      title: 'Unlimited Works',
      body: 'Desktop bridge check completed.',
    });
    return {
      ok: true,
      commands: [
        DESKTOP_COMMANDS.selectPath,
        ...(selection.path ? [DESKTOP_COMMANDS.openPath] : []),
        DESKTOP_COMMANDS.scheduleTask,
        DESKTOP_COMMANDS.cancelTask,
        DESKTOP_COMMANDS.notify,
      ],
    };
  } catch (error) {
    return {
      ok: false,
      commands: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function probeDesktopBridge(): Promise<DesktopBridgeProbeResult> {
  const checkedAt = Date.now();
  const startedAt = performance.now();
  const status = detectDesktopBridge();
  if (status.kind === 'browser') {
    return {
      ok: false,
      kind: 'browser',
      latencyMs: 0,
      checkedAt,
      error: 'Native desktop transport is unavailable in the browser.',
    };
  }
  try {
    let version = await getDesktopVersion();
    if (!version && status.kind === 'tauri') {
      const desktopWindow = window as DesktopWindow;
      const result = await desktopWindow.__TAURI_INTERNALS__?.invoke?.(
        'plugin:app|version',
      );
      if (typeof result === 'string') version = result;
    }
    if (!version && status.kind === 'electron') {
      const desktopWindow = window as DesktopWindow;
      const info = await desktopWindow.electronAPI?.appInfo?.();
      if (typeof info?.version === 'string') version = info.version;
      if (!version && desktopWindow.electronAPI?.invoke) {
        const result = await desktopWindow.electronAPI.invoke('app:get-info');
        if (
          result &&
          typeof result === 'object' &&
          typeof (result as { version?: unknown }).version === 'string'
        ) {
          version = (result as { version: string }).version;
        }
      }
    }
    if (!version) {
      throw new Error('Desktop host did not return an application version.');
    }
    return {
      ok: true,
      kind: status.kind,
      version,
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
      checkedAt,
    };
  } catch (error) {
    return {
      ok: false,
      kind: status.kind,
      latencyMs: Math.round((performance.now() - startedAt) * 10) / 10,
      checkedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
