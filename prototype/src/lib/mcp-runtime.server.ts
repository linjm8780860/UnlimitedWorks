import { randomUUID } from 'node:crypto';
import type { CanvasMcpCommand } from '@/features/canvas/canvas-mcp-tools';
import { isMcpEnabled } from './mcp-token-store.server';

type McpConnection = {
  clientId: string;
  clientName: string;
  connectedAt: number;
  lastSeenAt: number;
};

type QueuedCommand = CanvasMcpCommand & {
  createdAt: number;
  delivered: boolean;
  targetClientId: string;
};

type CommandWaiter = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

type RuntimeState = {
  commands: QueuedCommand[];
  waiters: Map<string, CommandWaiter>;
  connections: Map<string, McpConnection>;
  tokenBindings: Map<string, string>;
};

const runtimeKey = Symbol.for('unlimited-works.mcp.runtime');
const globalRuntime = globalThis as typeof globalThis & {
  [runtimeKey]?: RuntimeState;
};

const initialRuntime: RuntimeState = {
  commands: [],
  waiters: new Map(),
  connections: new Map(),
  tokenBindings: new Map(),
};

const runtime =
  globalRuntime[runtimeKey] ??
  (globalRuntime[runtimeKey] = initialRuntime);

const COMMAND_TIMEOUT_MS = 30_000;
const CONNECTION_TTL_MS = 5_000;

function pruneRuntime() {
  const now = Date.now();
  runtime.commands = runtime.commands.filter(
    (command) => now - command.createdAt < COMMAND_TIMEOUT_MS,
  );
  for (const [clientId, connection] of runtime.connections) {
    if (now - connection.lastSeenAt > CONNECTION_TTL_MS) {
      runtime.connections.delete(clientId);
    }
  }
}

export async function pollMcpRuntime(input: {
  clientId: string;
  clientName: string;
  ready: boolean;
}) {
  pruneRuntime();
  const enabled = await isMcpEnabled();
  if (!enabled || !input.ready) {
    disconnectMcpRuntime(input.clientId);
    return { enabled, ready: input.ready, command: null };
  }
  const now = Date.now();
  const existing = runtime.connections.get(input.clientId);
  runtime.connections.set(input.clientId, {
    clientId: input.clientId,
    clientName: input.clientName,
    connectedAt: existing?.connectedAt ?? now,
    lastSeenAt: now,
  });
  const command = runtime.commands.find(
    (item) =>
      !item.delivered && item.targetClientId === input.clientId,
  );
  if (command) command.delivered = true;
  return {
    enabled,
    ready: true,
    command: command
      ? {
          id: command.id,
          toolName: command.toolName,
          arguments: command.arguments,
        }
      : null,
  };
}

export function completeMcpRuntimeCommand(input: {
  id: string;
  clientId: string;
  result?: unknown;
  error?: string;
}) {
  const command = runtime.commands.find((item) => item.id === input.id);
  if (
    !command ||
    command.targetClientId !== input.clientId ||
    !command.delivered
  ) {
    return { accepted: false };
  }
  runtime.commands = runtime.commands.filter(
    (command) => command.id !== input.id,
  );
  const waiter = runtime.waiters.get(input.id);
  if (!waiter) return { accepted: false };
  runtime.waiters.delete(input.id);
  clearTimeout(waiter.timeout);
  if (input.error) waiter.reject(new Error(input.error));
  else waiter.resolve(input.result ?? null);
  return { accepted: true };
}

export function disconnectMcpRuntime(clientId: string) {
  runtime.connections.delete(clientId);
  for (const [tokenId, boundClientId] of runtime.tokenBindings) {
    if (boundClientId === clientId) runtime.tokenBindings.delete(tokenId);
  }
  const disconnectedCommands = runtime.commands.filter(
    (command) => command.targetClientId === clientId,
  );
  runtime.commands = runtime.commands.filter(
    (command) => command.targetClientId !== clientId,
  );
  for (const command of disconnectedCommands) {
    const waiter = runtime.waiters.get(command.id);
    if (!waiter) continue;
    runtime.waiters.delete(command.id);
    clearTimeout(waiter.timeout);
    waiter.reject(new Error('画布客户端已断开。'));
  }
  return { disconnected: true };
}

export function bindMcpRuntimeToken(tokenId: string, clientId: string) {
  if (!runtime.connections.has(clientId)) {
    return { bound: false };
  }
  runtime.tokenBindings.set(tokenId, clientId);
  return { bound: true };
}

export async function queueMcpToolCall(
  toolName: string,
  args: Record<string, unknown>,
  tokenId?: string,
) {
  if (!(await isMcpEnabled())) {
    throw new Error('MCP 服务端未启用。');
  }
  pruneRuntime();
  if (runtime.connections.size === 0) {
    throw new Error('没有已连接且打开画布的 Unlimited Works 客户端。');
  }
  const boundClientId = tokenId
    ? runtime.tokenBindings.get(tokenId)
    : undefined;
  const targetConnection = boundClientId
    ? runtime.connections.get(boundClientId)
    : Array.from(runtime.connections.values()).sort(
        (left, right) =>
          right.connectedAt - left.connectedAt ||
          right.lastSeenAt - left.lastSeenAt,
      )[0];
  if (!targetConnection) {
    throw new Error('绑定的画布客户端已断开。');
  }
  if (tokenId) runtime.tokenBindings.set(tokenId, targetConnection.clientId);
  const id = randomUUID();
  const promise = new Promise<unknown>((resolve, reject) => {
    const timeout = setTimeout(() => {
      runtime.waiters.delete(id);
      runtime.commands = runtime.commands.filter(
        (command) => command.id !== id,
      );
      reject(new Error('画布工具执行超时。'));
    }, COMMAND_TIMEOUT_MS);
    runtime.waiters.set(id, { resolve, reject, timeout });
  });
  runtime.commands.push({
    id,
    toolName,
    arguments: args,
    createdAt: Date.now(),
    delivered: false,
    targetClientId: targetConnection.clientId,
  });
  return promise;
}

export function listMcpRuntimeConnections() {
  pruneRuntime();
  return Array.from(runtime.connections.values()).map((connection) => ({
    client_id: connection.clientId,
    client_name: connection.clientName,
    connected_at: connection.connectedAt,
    last_seen_at: connection.lastSeenAt,
  }));
}

export function clearMcpRuntime() {
  for (const waiter of runtime.waiters.values()) {
    clearTimeout(waiter.timeout);
    waiter.reject(new Error('MCP 服务端已停用。'));
  }
  runtime.waiters.clear();
  runtime.commands = [];
  runtime.connections.clear();
  runtime.tokenBindings.clear();
}
