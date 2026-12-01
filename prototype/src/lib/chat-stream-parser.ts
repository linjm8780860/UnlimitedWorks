import type {
  ChatApiFormat,
  ChatToolCall,
  ChatTurnUsage,
} from '@/lib/api';
import { parseResponsesPayload } from '@/lib/chat-responses';
import { parseGeminiPayload } from '@/lib/chat-gemini';
import { parseAnthropicPayload } from '@/lib/chat-anthropic';

export type ChatStreamParseResult = {
  content: string;
  toolCalls: ChatToolCall[];
  usage?: ChatTurnUsage;
  responseId?: string;
};

async function* ssePayloads(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<Record<string, unknown>> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n')
          .trim();
        if (data && data !== '[DONE]') {
          try {
            const parsed = JSON.parse(data);
            if (parsed && typeof parsed === 'object') {
              yield parsed as Record<string, unknown>;
            }
          } catch {
            // Compatible providers occasionally emit non-JSON keepalives.
          }
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail) {
      const data = tail
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n')
        .trim();
      if (data && data !== '[DONE]') {
        try {
          const parsed = JSON.parse(data);
          if (parsed && typeof parsed === 'object') {
            yield parsed as Record<string, unknown>;
          }
        } catch {
          // Ignore a truncated keepalive tail.
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function chatText(content: unknown) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .flatMap((part) => {
      if (!part || typeof part !== 'object') return [];
      const value = (part as Record<string, unknown>).text;
      return typeof value === 'string' ? [value] : [];
    })
    .join('');
}

function chatUsage(payload: Record<string, unknown>) {
  const usage =
    payload.usage && typeof payload.usage === 'object'
      ? (payload.usage as Record<string, unknown>)
      : {};
  if (Object.keys(usage).length === 0) return undefined;
  const promptTokens =
    typeof usage.prompt_tokens === 'number'
      ? usage.prompt_tokens
      : typeof usage.input_tokens === 'number'
        ? usage.input_tokens
        : 0;
  const completionTokens =
    typeof usage.completion_tokens === 'number'
      ? usage.completion_tokens
      : typeof usage.output_tokens === 'number'
        ? usage.output_tokens
        : 0;
  const promptDetails =
    usage.prompt_tokens_details &&
    typeof usage.prompt_tokens_details === 'object'
      ? (usage.prompt_tokens_details as Record<string, unknown>)
      : {};
  return {
    promptTokens,
    completionTokens,
    totalTokens:
      typeof usage.total_tokens === 'number'
        ? usage.total_tokens
        : promptTokens + completionTokens,
    cachedTokens:
      typeof promptDetails.cached_tokens === 'number'
        ? promptDetails.cached_tokens
        : typeof usage.cache_read_input_tokens === 'number'
          ? usage.cache_read_input_tokens
          : 0,
  } satisfies ChatTurnUsage;
}

async function parseChatCompletionsStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void,
) {
  let content = '';
  let usage: ChatTurnUsage | undefined;
  let responseId: string | undefined;
  const tools = new Map<
    number,
    { id: string; name: string; arguments: string }
  >();
  for await (const payload of ssePayloads(stream)) {
    if (typeof payload.id === 'string') responseId = payload.id;
    usage = chatUsage(payload) ?? usage;
    const choices = Array.isArray(payload.choices) ? payload.choices : [];
    const choice =
      choices[0] && typeof choices[0] === 'object'
        ? (choices[0] as Record<string, unknown>)
        : {};
    const delta =
      choice.delta && typeof choice.delta === 'object'
        ? (choice.delta as Record<string, unknown>)
        : {};
    const text = chatText(delta.content);
    if (text) {
      content += text;
      onDelta(text);
    }
    const calls = Array.isArray(delta.tool_calls)
      ? delta.tool_calls
      : [];
    for (const [fallbackIndex, candidate] of calls.entries()) {
      if (!candidate || typeof candidate !== 'object') continue;
      const call = candidate as Record<string, unknown>;
      const index =
        typeof call.index === 'number' ? call.index : fallbackIndex;
      const current = tools.get(index) ?? {
        id: '',
        name: '',
        arguments: '',
      };
      if (typeof call.id === 'string' && call.id.trim()) {
        current.id = call.id.trim();
      }
      const fn =
        call.function && typeof call.function === 'object'
          ? (call.function as Record<string, unknown>)
          : {};
      if (typeof fn.name === 'string' && fn.name.trim()) {
        current.name = fn.name.trim();
      }
      if (typeof fn.arguments === 'string') {
        current.arguments += fn.arguments;
      }
      tools.set(index, current);
    }
  }
  return {
    content,
    toolCalls: [...tools.entries()]
      .sort(([left], [right]) => left - right)
      .flatMap(([index, call]): ChatToolCall[] =>
        call.name
          ? [
              {
                id: call.id || `stream-call-${index + 1}`,
                type: 'function',
                function: {
                  name: call.name,
                  arguments: call.arguments || '{}',
                },
              },
            ]
          : [],
      ),
    usage,
    responseId,
  } satisfies ChatStreamParseResult;
}

async function parseResponsesStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void,
) {
  let content = '';
  let usage: ChatTurnUsage | undefined;
  let responseId: string | undefined;
  let finalResult: ChatStreamParseResult | undefined;
  const calls = new Map<
    string,
    { id: string; name: string; arguments: string; outputIndex?: number }
  >();
  for await (const payload of ssePayloads(stream)) {
    const type =
      typeof payload.type === 'string' ? payload.type : '';
    if (type === 'response.output_text.delta') {
      const delta =
        typeof payload.delta === 'string' ? payload.delta : '';
      if (delta) {
        content += delta;
        onDelta(delta);
      }
      continue;
    }
    if (type === 'response.output_item.added') {
      const item =
        payload.item && typeof payload.item === 'object'
          ? (payload.item as Record<string, unknown>)
          : {};
      if (item.type === 'function_call') {
        const key =
          typeof item.id === 'string'
            ? item.id
            : typeof item.call_id === 'string'
              ? item.call_id
              : `item-${calls.size}`;
        calls.set(key, {
          id:
            typeof item.call_id === 'string'
              ? item.call_id
              : key,
          name: typeof item.name === 'string' ? item.name : '',
          arguments:
            typeof item.arguments === 'string'
              ? item.arguments
              : '',
          ...(typeof payload.output_index === 'number'
            ? { outputIndex: payload.output_index }
            : {}),
        });
      }
      continue;
    }
    if (
      type === 'response.function_call_arguments.delta' &&
      typeof payload.delta === 'string'
    ) {
      const key =
        typeof payload.item_id === 'string'
          ? payload.item_id
          : `item-${payload.output_index ?? 0}`;
      const current = calls.get(key) ?? {
        id: key,
        name: '',
        arguments: '',
        ...(typeof payload.output_index === 'number'
          ? { outputIndex: payload.output_index }
          : {}),
      };
      current.arguments += payload.delta;
      calls.set(key, current);
      continue;
    }
    if (type === 'response.failed' || type === 'response.incomplete') {
      const response =
        payload.response && typeof payload.response === 'object'
          ? (payload.response as Record<string, unknown>)
          : {};
      const error =
        response.error && typeof response.error === 'object'
          ? (response.error as Record<string, unknown>)
          : {};
      throw new Error(
        typeof error.message === 'string'
          ? error.message
          : `Responses stream ended with ${type}`,
      );
    }
    if (type === 'response.completed') {
      const response =
        payload.response && typeof payload.response === 'object'
          ? payload.response
          : payload;
      finalResult = parseResponsesPayload(response);
      continue;
    }
  }
  if (finalResult) {
    if (!content && finalResult.content) {
      content = finalResult.content;
      onDelta(finalResult.content);
    }
    return {
      ...finalResult,
      content,
    };
  }
  return {
    content,
    toolCalls: [...calls.values()]
      .sort(
        (left, right) =>
          (left.outputIndex ?? 0) - (right.outputIndex ?? 0),
      )
      .flatMap((call): ChatToolCall[] =>
        call.name
          ? [
              {
                id: call.id,
                type: 'function',
                function: {
                  name: call.name,
                  arguments: call.arguments || '{}',
                },
              },
            ]
          : [],
      ),
    usage,
    responseId,
  } satisfies ChatStreamParseResult;
}

async function parseGeminiStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void,
) {
  let content = '';
  let usage: ChatTurnUsage | undefined;
  let responseId: string | undefined;
  const toolCalls: ChatToolCall[] = [];
  const seenCalls = new Set<string>();
  for await (const payload of ssePayloads(stream)) {
    if (
      typeof payload.responseId === 'string' &&
      payload.responseId.trim()
    ) {
      responseId = payload.responseId.trim();
    }
    const parsed = parseGeminiPayload(payload);
    if (parsed.content) {
      content += parsed.content;
      onDelta(parsed.content);
    }
    usage = parsed.usage ?? usage;
    for (const call of parsed.toolCalls) {
      const key = `${call.function.name}:${call.function.arguments}`;
      if (seenCalls.has(key)) continue;
      seenCalls.add(key);
      toolCalls.push({
        ...call,
        id: `${responseId ?? 'gemini-stream'}-call-${toolCalls.length + 1}`,
      });
    }
  }
  return {
    content,
    toolCalls,
    usage,
    responseId,
  } satisfies ChatStreamParseResult;
}

async function parseAnthropicMessagesStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void,
) {
  let content = '';
  let responseId: string | undefined;
  let promptTokens = 0;
  let completionTokens = 0;
  let cachedTokens = 0;
  const blocks = new Map<
    number,
    {
      type: 'text' | 'tool_use';
      text: string;
      id: string;
      name: string;
      arguments: string;
    }
  >();
  for await (const payload of ssePayloads(stream)) {
    const type =
      typeof payload.type === 'string' ? payload.type : '';
    if (type === 'error') {
      const error =
        payload.error && typeof payload.error === 'object'
          ? (payload.error as Record<string, unknown>)
          : {};
      throw new Error(
        typeof error.message === 'string'
          ? error.message
          : 'Anthropic Messages stream failed.',
      );
    }
    if (type === 'message_start') {
      const message =
        payload.message && typeof payload.message === 'object'
          ? parseAnthropicPayload(payload.message)
          : undefined;
      if (message) {
        responseId = message.responseId;
        promptTokens = message.usage?.promptTokens ?? promptTokens;
        cachedTokens = message.usage?.cachedTokens ?? cachedTokens;
      }
      continue;
    }
    if (type === 'content_block_start') {
      const index =
        typeof payload.index === 'number' ? payload.index : blocks.size;
      const block =
        payload.content_block &&
        typeof payload.content_block === 'object'
          ? (payload.content_block as Record<string, unknown>)
          : {};
      blocks.set(index, {
        type: block.type === 'tool_use' ? 'tool_use' : 'text',
        text: typeof block.text === 'string' ? block.text : '',
        id: typeof block.id === 'string' ? block.id : '',
        name: typeof block.name === 'string' ? block.name : '',
        arguments:
          block.input &&
          typeof block.input === 'object' &&
          !Array.isArray(block.input) &&
          Object.keys(block.input).length > 0
            ? JSON.stringify(block.input)
            : '',
      });
      continue;
    }
    if (type === 'content_block_delta') {
      const index =
        typeof payload.index === 'number' ? payload.index : 0;
      const delta =
        payload.delta && typeof payload.delta === 'object'
          ? (payload.delta as Record<string, unknown>)
          : {};
      const current = blocks.get(index) ?? {
        type: delta.type === 'input_json_delta' ? 'tool_use' : 'text',
        text: '',
        id: '',
        name: '',
        arguments: '',
      };
      if (
        delta.type === 'text_delta' &&
        typeof delta.text === 'string'
      ) {
        current.text += delta.text;
        content += delta.text;
        if (delta.text) onDelta(delta.text);
      }
      if (
        delta.type === 'input_json_delta' &&
        typeof delta.partial_json === 'string'
      ) {
        current.arguments += delta.partial_json;
      }
      blocks.set(index, current);
      continue;
    }
    if (type === 'message_delta') {
      const usage =
        payload.usage && typeof payload.usage === 'object'
          ? (payload.usage as Record<string, unknown>)
          : {};
      if (typeof usage.output_tokens === 'number') {
        completionTokens = usage.output_tokens;
      }
      if (typeof usage.input_tokens === 'number') {
        promptTokens = usage.input_tokens;
      }
      if (typeof usage.cache_read_input_tokens === 'number') {
        cachedTokens = usage.cache_read_input_tokens;
      }
    }
  }
  return {
    content,
    toolCalls: [...blocks.entries()]
      .sort(([left], [right]) => left - right)
      .flatMap(([index, block]): ChatToolCall[] =>
        block.type === 'tool_use' && block.name
          ? [
              {
                id: block.id || `anthropic-tool-${index + 1}`,
                type: 'function',
                function: {
                  name: block.name,
                  arguments: block.arguments || '{}',
                },
              },
            ]
          : [],
      ),
    usage:
      promptTokens > 0 || completionTokens > 0 || cachedTokens > 0
        ? {
            promptTokens,
            completionTokens,
            totalTokens: promptTokens + completionTokens,
            cachedTokens,
          }
        : undefined,
    responseId,
  } satisfies ChatStreamParseResult;
}

export function parseChatStream(
  format: ChatApiFormat,
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void = () => {},
) {
  if (format === 'responses') {
    return parseResponsesStream(stream, onDelta);
  }
  if (format === 'anthropic-messages') {
    return parseAnthropicMessagesStream(stream, onDelta);
  }
  if (format === 'gemini') {
    return parseGeminiStream(stream, onDelta);
  }
  return parseChatCompletionsStream(stream, onDelta);
}
