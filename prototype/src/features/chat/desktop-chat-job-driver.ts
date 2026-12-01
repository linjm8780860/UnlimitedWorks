import type { ChatToolCall } from '@/lib/api';
import {
  getDesktopChatJob,
  submitDesktopChatJobToolResults,
  type DesktopChatJobState,
  type DesktopChatToolResult,
} from '@/platform/desktop-bridge';
import {
  executeToolResultReader,
  toolResultMessageContent,
  TOOL_RESULT_READER_NAME,
} from './tool-result-runtime';

type ChatJobTrajectoryEvent = {
  kind: 'tool';
  type: 'tool-started' | 'tool-completed' | 'tool-failed';
  title: string;
  detail?: string;
  status: 'running' | 'success' | 'error';
};

type DriveDesktopChatJobInput = {
  jobId: string;
  conversationId: string;
  executeTool?: (call: ChatToolCall) => Promise<unknown> | unknown;
  signal?: AbortSignal;
  initial?: DesktopChatJobState;
  pollIntervalMs?: number;
  maxPolls?: number;
  knownToolResults?: DesktopChatToolResult[];
  onToolResults?: (results: DesktopChatToolResult[]) => void;
  onTrajectoryEvent?: (event: ChatJobTrajectoryEvent) => void;
};

export type DriveDesktopChatJobResult = {
  state: DesktopChatJobState;
  executedToolCount: number;
  failedToolCount: number;
  blockedByMissingToolRuntime: boolean;
};

function waitForPoll(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function isTerminal(state: DesktopChatJobState) {
  return (
    state.status === 'completed' ||
    state.status === 'failed' ||
    state.status === 'cancelled'
  );
}

function missingToolRuntime(calls: ChatToolCall[]) {
  return calls.some(
    (call) => call.function.name !== TOOL_RESULT_READER_NAME,
  );
}

async function executePendingToolCalls(input: {
  conversationId: string;
  calls: ChatToolCall[];
  executeTool?: (call: ChatToolCall) => Promise<unknown> | unknown;
  onTrajectoryEvent?: (event: ChatJobTrajectoryEvent) => void;
}): Promise<{
  results: DesktopChatToolResult[];
  failedToolCount: number;
}> {
  const results: DesktopChatToolResult[] = [];
  let failedToolCount = 0;

  for (const call of input.calls) {
    input.onTrajectoryEvent?.({
      kind: 'tool',
      type: 'tool-started',
      title: `调用工具 ${call.function.name}`,
      detail: call.function.arguments.slice(0, 2_000),
      status: 'running',
    });
    try {
      const result =
        call.function.name === TOOL_RESULT_READER_NAME
          ? await executeToolResultReader(call)
          : await input.executeTool!(call);
      const content = await toolResultMessageContent({
        conversationId: input.conversationId,
        call,
        result,
      });
      results.push({
        toolCallId: call.id,
        content: content.content,
      });
      input.onTrajectoryEvent?.({
        kind: 'tool',
        type: 'tool-completed',
        title: `工具完成 ${call.function.name}`,
        detail: content.content.slice(0, 2_000),
        status: 'success',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failedToolCount += 1;
      results.push({
        toolCallId: call.id,
        content: JSON.stringify({ error: message }),
        isError: true,
      });
      input.onTrajectoryEvent?.({
        kind: 'tool',
        type: 'tool-failed',
        title: `工具失败 ${call.function.name}`,
        detail: message.slice(0, 2_000),
        status: 'error',
      });
    }
  }

  return {
    results,
    failedToolCount,
  };
}

export async function driveDesktopChatJob(
  input: DriveDesktopChatJobInput,
): Promise<DriveDesktopChatJobResult> {
  const maxPolls = input.maxPolls ?? 300;
  const pollIntervalMs = input.pollIntervalMs ?? 1_200;
  let state = input.initial ?? (await getDesktopChatJob(input.jobId));
  let executedToolCount = 0;
  let failedToolCount = 0;
  const handledToolCallIds = new Set<string>();
  const knownToolResults = new Map(
    (input.knownToolResults ?? []).map((result) => [
      result.toolCallId,
      result,
    ]),
  );

  for (let attempt = 0; attempt < maxPolls; attempt += 1) {
    input.signal?.throwIfAborted();
    if (isTerminal(state)) {
      return {
        state,
        executedToolCount,
        failedToolCount,
        blockedByMissingToolRuntime: false,
      };
    }
    const pendingToolCalls = state.pendingToolCalls ?? [];
    const newToolCalls = pendingToolCalls.filter(
      (call) => !handledToolCallIds.has(call.id),
    );
    if (newToolCalls.length > 0) {
      const knownResults: DesktopChatToolResult[] = [];
      const callsToExecute: ChatToolCall[] = [];
      for (const call of newToolCalls) {
        const known = knownToolResults.get(call.id);
        if (known) {
          knownResults.push(known);
          handledToolCallIds.add(call.id);
        } else {
          callsToExecute.push(call);
        }
      }
      if (!input.executeTool && missingToolRuntime(callsToExecute)) {
        return {
          state,
          executedToolCount,
          failedToolCount,
          blockedByMissingToolRuntime: true,
        };
      }
      const executed = await executePendingToolCalls({
        conversationId: input.conversationId,
        calls: callsToExecute,
        executeTool: input.executeTool,
        onTrajectoryEvent: input.onTrajectoryEvent,
      });
      callsToExecute.forEach((call) => handledToolCallIds.add(call.id));
      executedToolCount += executed.results.length;
      failedToolCount += executed.failedToolCount;
      const results = [...knownResults, ...executed.results];
      if (results.length > 0) {
        input.onToolResults?.(results);
        await submitDesktopChatJobToolResults(input.jobId, results);
      }
    }
    await waitForPoll(pollIntervalMs, input.signal);
    state = await getDesktopChatJob(input.jobId);
  }

  throw new Error('Desktop Chat job polling timed out.');
}
