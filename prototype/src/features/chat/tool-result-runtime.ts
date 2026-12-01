import type {
  ChatToolCall,
  ChatToolDefinition,
} from '@/lib/api';
import {
  measureToolResultBytes,
  readStoredToolResultSlice,
  storeToolResult,
} from './tool-result-repository';

export const TOOL_RESULT_SPILL_THRESHOLD_BYTES = 12 * 1024;
export const TOOL_RESULT_PREVIEW_CHARS = 2000;
export const TOOL_RESULT_READER_NAME = 'uw_read_tool_result';

export const TOOL_RESULT_READER_DEFINITION: ChatToolDefinition = {
  type: 'function',
  function: {
    name: TOOL_RESULT_READER_NAME,
    description:
      'Read a previously spilled oversized tool result in paginated chunks. Use this only when the compact result summary is insufficient.',
    parameters: {
      type: 'object',
      properties: {
        resultId: {
          type: 'string',
          description: 'The resultRef returned by the oversized tool result.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'Character offset to read from.',
        },
        limit: {
          type: 'integer',
          minimum: 200,
          maximum: 12000,
          description: 'Maximum characters to return.',
        },
      },
      required: ['resultId'],
    },
  },
};

function serializeToolResult(value: unknown) {
  try {
    return JSON.stringify(value ?? { ok: true });
  } catch {
    return JSON.stringify({
      error: 'Tool result could not be serialized',
      value: String(value),
    });
  }
}

function summarizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'string') {
      return {
        type: 'string',
        length: value.length,
        preview:
          value.length > 160 ? `${value.slice(0, 160)}…` : value,
      };
    }
    return value;
  }
  if (Array.isArray(value)) {
    return {
      type: 'array',
      length: value.length,
      sample: value.slice(0, 2).map(summarizeValue),
    };
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return {
    type: 'object',
    keys: keys.slice(0, 30),
    ...(keys.length > 30 ? { additionalKeys: keys.length - 30 } : {}),
    fields: Object.fromEntries(
      keys.slice(0, 12).map((key) => [key, summarizeValue(record[key])]),
    ),
  };
}

function parseToolArguments(value: string) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function stringArgument(args: Record<string, unknown>, key: string) {
  return typeof args[key] === 'string' ? String(args[key]) : '';
}

function numberArgument(args: Record<string, unknown>, key: string) {
  return typeof args[key] === 'number' ? Number(args[key]) : undefined;
}

export async function toolResultMessageContent(input: {
  conversationId: string;
  call: ChatToolCall;
  result: unknown;
}) {
  const serialized = serializeToolResult(input.result);
  const bytes = measureToolResultBytes(serialized);
  if (bytes <= TOOL_RESULT_SPILL_THRESHOLD_BYTES) {
    return { content: serialized, spilled: false, resultRef: null };
  }
  const record = await storeToolResult({
    conversationId: input.conversationId,
    toolCallId: input.call.id,
    toolName: input.call.function.name,
    content: serialized,
  });
  return {
    content: JSON.stringify({
      spilled: true,
      resultRef: record.id,
      toolName: input.call.function.name,
      bytes: record.bytes,
      characters: record.content.length,
      summary: summarizeValue(input.result),
      preview: serialized.slice(0, TOOL_RESULT_PREVIEW_CHARS),
      retrieval: {
        tool: TOOL_RESULT_READER_NAME,
        arguments: {
          resultId: record.id,
          offset: 0,
          limit: 6000,
        },
      },
      instruction:
        'The full result was stored outside the conversation. Call uw_read_tool_result with resultRef to read additional chunks.',
    }),
    spilled: true,
    resultRef: record.id,
  };
}

export async function executeToolResultReader(call: ChatToolCall) {
  const args = parseToolArguments(call.function.arguments);
  const resultId = stringArgument(args, 'resultId');
  if (!resultId) throw new Error('resultId is required');
  return readStoredToolResultSlice(
    resultId,
    numberArgument(args, 'offset') ?? 0,
    numberArgument(args, 'limit') ?? 6000,
  );
}

export function toolsWithToolResultReader(
  tools: ChatToolDefinition[] | undefined,
) {
  if (!tools || tools.length === 0) return tools;
  if (tools.some((tool) => tool.function.name === TOOL_RESULT_READER_NAME)) {
    return tools;
  }
  return [...tools, TOOL_RESULT_READER_DEFINITION];
}
