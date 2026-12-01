import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  dirname,
  extname,
  isAbsolute,
  join,
  resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_REQUEST_BYTES = 64 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;
const PLUGIN_EXECUTOR = fileURLToPath(
  new URL('./plugin-host-executor.mjs', import.meta.url),
);
const PACKAGE_JSON = fileURLToPath(
  new URL('../package.json', import.meta.url),
);

function readRequest() {
  const text = readFileSync(0, 'utf8');
  if (Buffer.byteLength(text, 'utf8') > MAX_REQUEST_BYTES) {
    throw new Error('Desktop host request exceeds the 8 MiB limit');
  }
  if (!text.trim()) throw new Error('Desktop host request is empty');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Desktop host request is invalid JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Desktop host request must be an object');
  }
  return value;
}

function writeResponse(value) {
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: 'Desktop host response exceeds the 8 MiB limit',
      }),
    );
    return;
  }
  process.stdout.write(serialized);
}

function runPluginExecutor(request) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [PLUGIN_EXECUTOR], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: process.env.TMPDIR,
      },
    });
    const stdout = [];
    const stderr = [];
    let outputBytes = 0;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('Desktop plugin execution timed out'));
    }, 31_000);
    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    };
    child.stdout.on('data', (chunk) => {
      outputBytes += chunk.byteLength;
      if (outputBytes > MAX_RESPONSE_BYTES) {
        child.kill('SIGKILL');
        fail(new Error('Desktop plugin response exceeds the 8 MiB limit'));
        return;
      }
      stdout.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 20) stderr.push(chunk);
    });
    child.on('error', (error) => fail(error));
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(
          new Error(
            Buffer.concat(stderr).toString('utf8').slice(0, 8_000) ||
              `Plugin executor exited with code ${code}`,
          ),
        );
        return;
      }
      try {
        resolve(
          JSON.parse(Buffer.concat(stdout).toString('utf8')),
        );
      } catch {
        reject(new Error('Plugin executor returned invalid JSON'));
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

function appInfo() {
  let version = 'unknown';
  try {
    version = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8')).version;
  } catch {
    // The host can still identify itself without package metadata.
  }
  return {
    version,
    platform: process.platform,
    arch: process.arch,
  };
}

function canvasStorePath() {
  return resolve(
    process.env.UW_HOST_CANVAS_STORE ||
      '.cache/desktop-canvas-workspace.json',
  );
}

function assertCanvasWorkspace(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Canvas workspace is invalid');
  }
  if (
    typeof value.activeDocumentId !== 'string' ||
    !value.activeDocumentId.trim() ||
    !Array.isArray(value.documents) ||
    value.documents.length === 0
  ) {
    throw new Error('Canvas workspace is invalid');
  }
  for (const document of value.documents) {
    if (
      !document ||
      typeof document !== 'object' ||
      typeof document.id !== 'string' ||
      typeof document.name !== 'string' ||
      !Array.isArray(document.nodes) ||
      !Array.isArray(document.edges) ||
      !document.viewport ||
      typeof document.viewport !== 'object'
    ) {
      throw new Error('Canvas workspace contains an invalid document');
    }
  }
  return value;
}

function readCanvasStore() {
  let text;
  try {
    text = readFileSync(canvasStorePath(), 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  let stored;
  try {
    stored = JSON.parse(text);
  } catch {
    throw new Error('Desktop Canvas store is invalid JSON');
  }
  if (
    !stored ||
    typeof stored !== 'object' ||
    stored.format !== 'uw-canvas-workspace.v1' ||
    typeof stored.revision !== 'string' ||
    !stored.revision.trim()
  ) {
    throw new Error('Desktop Canvas store metadata is invalid');
  }
  return {
    format: stored.format,
    revision: stored.revision,
    updatedAt:
      typeof stored.updatedAt === 'number' ? stored.updatedAt : Date.now(),
    workspace: assertCanvasWorkspace(stored.workspace),
  };
}

function writeCanvasStore(workspace, expectedRevision) {
  const normalized = assertCanvasWorkspace(workspace);
  const current = readCanvasStore();
  if (
    typeof expectedRevision === 'string' &&
    expectedRevision.trim() &&
    current?.revision !== expectedRevision.trim()
  ) {
    throw new Error(
      `Canvas workspace revision conflict: expected ${expectedRevision.trim()}, current ${current?.revision ?? 'none'}`,
    );
  }
  const revision = randomUUID();
  const updatedAt = Date.now();
  const path = canvasStorePath();
  mkdirSync(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(
    temporaryPath,
    JSON.stringify(
      {
        format: 'uw-canvas-workspace.v1',
        revision,
        updatedAt,
        workspace: normalized,
      },
      null,
      2,
    ),
    { encoding: 'utf8', mode: 0o600 },
  );
  renameSync(temporaryPath, path);
  return { revision, updatedAt };
}

function loadCanvasWorkspace() {
  const stored = readCanvasStore();
  if (!stored) return { exists: false };
  return {
    exists: true,
    revision: stored.revision,
    updatedAt: stored.updatedAt,
    workspace: stored.workspace,
  };
}

function saveCanvasWorkspace(args) {
  const receipt = writeCanvasStore(
    args.workspace,
    typeof args.expectedRevision === 'string'
      ? args.expectedRevision
      : undefined,
  );
  return { ok: true, ...receipt };
}

function parseToolArguments(call) {
  if (!call || typeof call !== 'object' || Array.isArray(call)) {
    throw new Error('Canvas tool call is invalid');
  }
  const name =
    call.function && typeof call.function.name === 'string'
      ? call.function.name.trim()
      : '';
  if (!name) throw new Error('Canvas tool name is required');
  const raw = call.function.arguments;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return { name, args: raw };
  if (typeof raw !== 'string' || !raw.trim()) return { name, args: {} };
  let args;
  try {
    args = JSON.parse(raw);
  } catch {
    throw new Error('Canvas tool arguments are invalid JSON');
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('Canvas tool arguments must be an object');
  }
  return { name, args };
}

function canvasString(args, key, fallback = '') {
  return typeof args[key] === 'string' ? args[key] : fallback;
}

function canvasNumber(args, key) {
  return typeof args[key] === 'number' && Number.isFinite(args[key])
    ? args[key]
    : undefined;
}

function canvasStringArray(args, key) {
  if (!Array.isArray(args[key])) return [];
  return args[key].filter(
    (value) => typeof value === 'string' && value.trim(),
  );
}

function canvasBounds(nodes, padding = 40) {
  return {
    left: Math.min(...nodes.map((node) => node.x)) - padding,
    top: Math.min(...nodes.map((node) => node.y)) - padding,
    right:
      Math.max(...nodes.map((node) => node.x + node.width)) + padding,
    bottom:
      Math.max(...nodes.map((node) => node.y + node.height)) + padding,
  };
}

function applyCanvasTool(workspace, projectId, call) {
  const { name, args } = parseToolArguments(call);
  const documentIndex = projectId
    ? workspace.documents.findIndex(
        (document) => document.projectId === projectId,
      )
    : workspace.documents.findIndex(
        (document) => document.id === workspace.activeDocumentId,
      );
  if (documentIndex < 0) {
    throw new Error(
      projectId
        ? `Canvas document was not found for project ${projectId}`
        : 'Active Canvas document was not found',
    );
  }
  const document = structuredClone(workspace.documents[documentIndex]);
  if (name === 'canvas_summary') {
    return {
      canvas: {
        id: document.id,
        name: document.name,
        nodeCount: document.nodes.length,
        edgeCount: document.edges.length,
        viewport: document.viewport,
      },
      nodes: document.nodes.map((node) => ({
        id: node.id,
        type: node.type,
        title: node.title,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      })),
      edges: document.edges,
    };
  }
  if (name === 'create_text_node') {
    const content = canvasString(args, 'content');
    if (!content) throw new Error('Text node content is required');
    const node = {
      id: `host-node-${randomUUID()}`,
      type: 'text',
      title: canvasString(args, 'title', 'Agent 文本节点'),
      x: canvasNumber(args, 'x') ?? 160,
      y: canvasNumber(args, 'y') ?? 140,
      width: 420,
      height: 280,
      prompt: canvasString(args, 'prompt'),
      content,
      model: canvasString(args, 'model', 'GPT 5.5'),
      status: 'idle',
      fixedText: false,
      createdAt: Date.now(),
    };
    document.nodes.push(node);
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, nodeId: node.id, title: node.title };
  }
  if (name === 'update_node') {
    const nodeId = canvasString(args, 'nodeId');
    const node = document.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) throw new Error(`Node not found: ${nodeId}`);
    for (const key of ['title', 'prompt', 'content', 'model']) {
      if (typeof args[key] === 'string' && args[key]) node[key] = args[key];
    }
    for (const key of ['x', 'y', 'width', 'height']) {
      const value = canvasNumber(args, key);
      if (value !== undefined) node[key] = value;
    }
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, nodeId };
  }
  if (name === 'connect_nodes') {
    const from = canvasString(args, 'fromNodeId');
    const to = canvasString(args, 'toNodeId');
    if (
      !document.nodes.some((node) => node.id === from) ||
      !document.nodes.some((node) => node.id === to)
    ) {
      throw new Error('Connection node was not found');
    }
    if (
      !document.edges.some(
        (edge) => edge.from === from && edge.to === to,
      )
    ) {
      document.edges.push({
        id: `host-edge-${randomUUID()}`,
        from,
        to,
      });
    }
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, from, to };
  }
  if (name === 'delete_nodes') {
    const ids = canvasStringArray(args, 'nodeIds');
    document.nodes = document.nodes.filter((node) => !ids.includes(node.id));
    document.edges = document.edges.filter(
      (edge) => !ids.includes(edge.from) && !ids.includes(edge.to),
    );
    document.groups = (document.groups ?? [])
      .map((group) => ({
        ...group,
        nodeIds: group.nodeIds.filter((nodeId) => !ids.includes(nodeId)),
      }))
      .filter((group) => group.nodeIds.length > 0);
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, deleted: ids };
  }
  if (name === 'select_nodes') {
    const ids = canvasStringArray(args, 'nodeIds').filter((nodeId) =>
      document.nodes.some((node) => node.id === nodeId),
    );
    return { ok: true, selected: ids };
  }
  if (name === 'create_group') {
    const nodeIds = canvasStringArray(args, 'nodeIds').filter((nodeId) =>
      document.nodes.some((node) => node.id === nodeId),
    );
    if (nodeIds.length === 0) throw new Error('Group node IDs are required');
    const group = {
      id: `host-group-${randomUUID()}`,
      title: canvasString(args, 'title', '节点组'),
      nodeIds,
      collapsed: false,
      padding: 40,
      color: canvasString(args, 'colorHex', '#6d5efc'),
    };
    document.groups = [...(document.groups ?? []), group];
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, groupId: group.id, nodeIds };
  }
  if (name === 'delete_group') {
    const groupId = canvasString(args, 'groupId');
    document.groups = (document.groups ?? []).filter(
      (group) => group.id !== groupId,
    );
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, deletedGroupId: groupId };
  }
  if (name === 'create_comment_box') {
    const nodeIds = canvasStringArray(args, 'nodeIds').filter((nodeId) =>
      document.nodes.some((node) => node.id === nodeId),
    );
    const members = document.nodes.filter((node) =>
      nodeIds.includes(node.id),
    );
    if (members.length === 0) {
      throw new Error('Comment box node IDs are required');
    }
    const bounds = canvasBounds(members);
    const comment = {
      id: `host-comment-${randomUUID()}`,
      title: canvasString(args, 'title', '注释'),
      text: canvasString(args, 'text'),
      nodeIds,
      x: bounds.left,
      y: bounds.top - 36,
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top + 36,
      color: '#6d5efc',
      fontColor: { hex: '#ffffff', a: 0.8 },
      fontSize: 14,
    };
    document.comments = [...(document.comments ?? []), comment];
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, commentId: comment.id, nodeIds };
  }
  if (name === 'delete_comment_box') {
    const commentId = canvasString(args, 'commentId');
    document.comments = (document.comments ?? []).filter(
      (comment) => comment.id !== commentId,
    );
    document.updatedAt = Date.now();
    workspace.documents[documentIndex] = document;
    return { ok: true, deletedCommentId: commentId };
  }
  if (name === 'run_node') {
    throw new Error(
      'run_node requires the packaged provider runtime; the durable host document can create and edit nodes but cannot fake model execution',
    );
  }
  throw new Error(`Unsupported Canvas tool: ${name}`);
}

function executeCanvasTool(args) {
  const startedAt = Date.now();
  const executionId = `canvas-${randomUUID()}`;
  try {
    const stored = readCanvasStore();
    if (!stored) throw new Error('Desktop Canvas workspace was not found');
    const projectId =
      typeof args.projectId === 'string' && args.projectId.trim()
        ? args.projectId.trim()
        : undefined;
    const workspace = structuredClone(stored.workspace);
    const result = applyCanvasTool(workspace, projectId, args.call);
    writeCanvasStore(workspace, stored.revision);
    return {
      ok: true,
      result,
      executionId,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message.slice(0, 8_000)
          : String(error).slice(0, 8_000),
      executionId,
      durationMs: Date.now() - startedAt,
    };
  }
}

export const DESKTOP_HOST_COMMANDS = Object.freeze([
  'app:get-info',
  'set_title_bar_theme',
  'notification:show',
  'filesystem:read-text',
  'filesystem:write-text',
  'filesystem:write-text-atomic',
  'filesystem:create-directory',
  'filesystem:write-base64',
  'filesystem:write-base64-atomic',
  'filesystem:read-base64',
  'filesystem:list-directory',
  'filesystem:delete-file',
  'media:probe-tools',
  'canvas:load-workspace',
  'canvas:save-workspace',
  'canvas:execute-tool',
  'plugin:execute-tool',
]);

const MAX_TEXT_FILE_BYTES = 64 * 1024 * 1024;
const MAX_BINARY_FILE_BYTES = 256 * 1024 * 1024;
const mediaMimeTypes = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.mp4', 'video/mp4'],
  ['.mov', 'video/quicktime'],
  ['.webm', 'video/webm'],
  ['.mkv', 'video/x-matroska'],
  ['.mp3', 'audio/mpeg'],
  ['.wav', 'audio/wav'],
  ['.ogg', 'audio/ogg'],
  ['.m4a', 'audio/mp4'],
  ['.glb', 'model/gltf-binary'],
  ['.gltf', 'model/gltf+json'],
  ['.json', 'application/json'],
  ['.md', 'text/markdown'],
  ['.txt', 'text/plain'],
  ['.ts', 'text/typescript'],
  ['.tsx', 'text/typescript'],
  ['.zip', 'application/zip'],
]);

function absoluteHostPath(args, key = 'path') {
  const value =
    typeof args[key] === 'string' ? args[key].trim() : '';
  if (
    !value ||
    value.length > 8_192 ||
    value.includes('\u0000') ||
    !isAbsolute(value)
  ) {
    throw new Error('Desktop host path must be an absolute path');
  }
  return resolve(value);
}

function readTextFile(args) {
  const path = absoluteHostPath(args);
  try {
    const stats = statSync(path);
    if (!stats.isFile()) throw new Error('Path is not a file');
    if (stats.size > MAX_TEXT_FILE_BYTES) {
      throw new Error('Text file exceeds the 64 MiB limit');
    }
    return {
      exists: true,
      content: readFileSync(path, 'utf8'),
      size: stats.size,
      updatedAt: stats.mtimeMs,
    };
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return { exists: false };
    }
    throw error;
  }
}

function atomicWrite(path, value, encoding) {
  mkdirSync(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
  let moved = false;
  try {
    writeFileSync(temporaryPath, value, {
      encoding,
      mode: 0o600,
    });
    renameSync(temporaryPath, path);
    moved = true;
  } finally {
    if (!moved) {
      try {
        unlinkSync(temporaryPath);
      } catch {
        // The temporary file may not have been created.
      }
    }
  }
}

function writeTextFile(args, atomic) {
  const path = absoluteHostPath(args);
  if (typeof args.content !== 'string') {
    throw new Error('Desktop text file content is required');
  }
  const bytes = Buffer.byteLength(args.content, 'utf8');
  if (bytes > MAX_TEXT_FILE_BYTES) {
    throw new Error('Text file exceeds the 64 MiB limit');
  }
  if (atomic) {
    atomicWrite(path, args.content, 'utf8');
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, args.content, { encoding: 'utf8', mode: 0o600 });
  }
  return { ok: true, path, size: bytes };
}

function binaryFileData(args) {
  if (typeof args.base64 !== 'string' || !args.base64.trim()) {
    throw new Error('Desktop binary file data is required');
  }
  const base64 = args.base64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new Error('Desktop binary file data is invalid base64');
  }
  const value = Buffer.from(base64, 'base64');
  if (value.byteLength > MAX_BINARY_FILE_BYTES) {
    throw new Error('Binary file exceeds the 256 MiB limit');
  }
  return value;
}

function writeBinaryFile(args, atomic) {
  const path = absoluteHostPath(args);
  const value = binaryFileData(args);
  if (atomic) {
    atomicWrite(path, value, undefined);
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value, { mode: 0o600 });
  }
  return { ok: true, path, size: value.byteLength };
}

function readBinaryFile(args) {
  const path = absoluteHostPath(args);
  try {
    const stats = statSync(path);
    if (!stats.isFile()) throw new Error('Path is not a file');
    if (stats.size > MAX_BINARY_FILE_BYTES) {
      throw new Error('Binary file exceeds the 256 MiB limit');
    }
    const mimeType =
      typeof args.mimeType === 'string' && args.mimeType.trim()
        ? args.mimeType.trim().slice(0, 200)
        : mediaMimeTypes.get(extname(path).toLowerCase()) ??
          'application/octet-stream';
    return {
      exists: true,
      base64: readFileSync(path).toString('base64'),
      mimeType,
      size: stats.size,
      updatedAt: stats.mtimeMs,
    };
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return { exists: false };
    }
    throw error;
  }
}

function createDirectory(args) {
  const path = absoluteHostPath(args);
  mkdirSync(path, { recursive: true });
  return { ok: true, path };
}

function listDirectory(args) {
  const path = absoluteHostPath(args);
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isFile() || entry.isDirectory())
    .map((entry) => {
      const entryPath = join(path, entry.name);
      const stats = lstatSync(entryPath);
      return {
        name: entry.name,
        kind: entry.isDirectory() ? 'directory' : 'file',
        path: entryPath,
        ...(entry.isFile() ? { size: stats.size } : {}),
        updatedAt: stats.mtimeMs,
      };
    })
    .sort((left, right) => {
      if (left.kind !== right.kind) {
        return left.kind === 'directory' ? -1 : 1;
      }
      return left.name.localeCompare(right.name);
    });
}

function deleteFile(args) {
  const path = absoluteHostPath(args);
  const stats = lstatSync(path);
  if (!stats.isFile()) throw new Error('Only regular files can be deleted');
  unlinkSync(path);
  return { ok: true, path };
}

function probeCommand(command) {
  const result = spawnSync(command, ['-version'], {
    encoding: 'utf8',
    timeout: 5_000,
  });
  if (result.error || result.status !== 0) {
    return { available: false };
  }
  const version = String(result.stdout || result.stderr || '')
    .split(/\r?\n/)
    .find((line) => line.trim())
    ?.trim()
    .slice(0, 500);
  return {
    available: true,
    path: command,
    ...(version ? { version } : {}),
  };
}

function probeMediaTools() {
  return {
    ffmpeg: probeCommand('ffmpeg'),
    ffprobe: probeCommand('ffprobe'),
    checkedAt: Date.now(),
  };
}

export async function dispatchDesktopHostCommand(request) {
  const command =
    typeof request.command === 'string' ? request.command.trim() : '';
  const args =
    request.args && typeof request.args === 'object' && !Array.isArray(request.args)
      ? request.args
      : {};
  if (!command) throw new Error('Desktop host command is required');
  if (command === 'app:get-info') {
    return { ok: true, result: appInfo() };
  }
  if (command === 'set_title_bar_theme') {
    return {
      ok: true,
      result: { dark: args.dark === true },
    };
  }
  if (command === 'notification:show') {
    if (
      typeof args.title !== 'string' ||
      !args.title.trim() ||
      typeof args.body !== 'string'
    ) {
      throw new Error('Notification title and body are required');
    }
    return {
      ok: true,
      result: {
        shown: true,
        title: args.title.trim().slice(0, 200),
      },
    };
  }
  if (command === 'filesystem:read-text') {
    return { ok: true, result: readTextFile(args) };
  }
  if (command === 'filesystem:write-text') {
    return { ok: true, result: writeTextFile(args, false) };
  }
  if (command === 'filesystem:write-text-atomic') {
    return { ok: true, result: writeTextFile(args, true) };
  }
  if (command === 'filesystem:create-directory') {
    return { ok: true, result: createDirectory(args) };
  }
  if (command === 'filesystem:write-base64') {
    return { ok: true, result: writeBinaryFile(args, false) };
  }
  if (command === 'filesystem:write-base64-atomic') {
    return { ok: true, result: writeBinaryFile(args, true) };
  }
  if (command === 'filesystem:read-base64') {
    return { ok: true, result: readBinaryFile(args) };
  }
  if (command === 'filesystem:list-directory') {
    return { ok: true, result: listDirectory(args) };
  }
  if (command === 'filesystem:delete-file') {
    return { ok: true, result: deleteFile(args) };
  }
  if (command === 'media:probe-tools') {
    return { ok: true, result: probeMediaTools() };
  }
  if (command === 'canvas:load-workspace') {
    return { ok: true, result: loadCanvasWorkspace() };
  }
  if (command === 'canvas:save-workspace') {
    return { ok: true, result: saveCanvasWorkspace(args) };
  }
  if (command === 'canvas:execute-tool') {
    return { ok: true, result: executeCanvasTool(args) };
  }
  if (command === 'plugin:execute-tool') {
    return runPluginExecutor(args);
  }
  throw new Error(`Unsupported desktop host command: ${command}`);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  try {
    const request = readRequest();
    const result = await dispatchDesktopHostCommand(request);
    writeResponse(result);
  } catch (error) {
    writeResponse({
      ok: false,
      error:
        error instanceof Error
          ? error.message.slice(0, 8_000)
          : String(error),
    });
  }
}
