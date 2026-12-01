import type {
  ChatCompletionMessage,
  ChatToolCall,
  ChatToolDefinition,
  ChatTurnUsage,
} from '@/lib/api';

type AnthropicTextBlock = {
  type: 'text';
  text: string;
};

type AnthropicImageBlock = {
  type: 'image';
  source:
    | {
        type: 'base64';
        media_type: string;
        data: string;
      }
    | {
        type: 'url';
        url: string;
      };
};

type AnthropicToolUseBlock = {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
};

type AnthropicToolResultBlock = {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicImageBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock;

type AnthropicMessage = {
  role: 'user' | 'assistant';
  content: AnthropicContentBlock[];
};

type AnthropicTool = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export type AnthropicMessagesRequest = {
  model: string;
  max_tokens: number;
  messages: AnthropicMessage[];
  system?: string;
  stream?: boolean;
  temperature?: number;
  tools?: AnthropicTool[];
  tool_choice?: {
    type: 'auto' | 'none';
  };
};

function messageText(content: ChatCompletionMessage['content']) {
  if (typeof content === 'string') return content;
  return content
    .filter(
      (part): part is { type: 'text'; text: string } =>
        part.type === 'text',
    )
    .map((part) => part.text)
    .join('');
}

function parseArguments(value: string) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return {};
  }
}

function imageBlock(url: string): AnthropicImageBlock | null {
  const dataMatch = /^data:([^;,]+);base64,(.+)$/is.exec(url);
  if (dataMatch) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: dataMatch[1],
        data: dataMatch[2].replace(/\s+/g, ''),
      },
    };
  }
  if (/^https?:\/\//i.test(url)) {
    return {
      type: 'image',
      source: {
        type: 'url',
        url,
      },
    };
  }
  return null;
}

function userBlocks(
  content: ChatCompletionMessage['content'],
): AnthropicContentBlock[] {
  if (typeof content === 'string') {
    return content ? [{ type: 'text', text: content }] : [];
  }
  return content.flatMap((part): AnthropicContentBlock[] => {
    if (part.type === 'text') {
      return part.text ? [{ type: 'text', text: part.text }] : [];
    }
    if (part.type === 'image_url') {
      const image = imageBlock(part.image_url.url);
      return image ? [image] : [];
    }
    return [];
  });
}

function appendMessage(
  messages: AnthropicMessage[],
  role: AnthropicMessage['role'],
  content: AnthropicContentBlock[],
) {
  if (content.length === 0) return;
  const previous = messages.at(-1);
  if (previous?.role === role) {
    previous.content.push(...content);
    return;
  }
  messages.push({ role, content });
}

export function buildAnthropicMessagesRequest(input: {
  model: string;
  messages: ChatCompletionMessage[];
  maxOutputTokens?: number;
  stream?: boolean;
  temperature?: number;
  tools?: ChatToolDefinition[];
  toolChoice?: 'auto' | 'none';
}): AnthropicMessagesRequest {
  const system = input.messages
    .filter((message) => message.role === 'system')
    .map((message) => messageText(message.content).trim())
    .filter(Boolean)
    .join('\n\n');
  const messages: AnthropicMessage[] = [];
  for (const message of input.messages) {
    if (message.role === 'system') continue;
    if (message.role === 'tool') {
      appendMessage(messages, 'user', [
        {
          type: 'tool_result',
          tool_use_id: message.tool_call_id ?? '',
          content: messageText(message.content),
        },
      ]);
      continue;
    }
    if (message.role === 'assistant') {
      const text = messageText(message.content);
      appendMessage(messages, 'assistant', [
        ...(text ? [{ type: 'text' as const, text }] : []),
        ...(message.tool_calls ?? []).map((call) => ({
          type: 'tool_use' as const,
          id: call.id,
          name: call.function.name,
          input: parseArguments(call.function.arguments),
        })),
      ]);
      continue;
    }
    appendMessage(messages, 'user', userBlocks(message.content));
  }
  const maxTokens =
    Number.isFinite(input.maxOutputTokens) &&
    Number(input.maxOutputTokens) > 0
      ? Math.min(64_000, Math.trunc(Number(input.maxOutputTokens)))
      : 4096;
  const tools = (input.tools ?? []).map((tool) => ({
    name: tool.function.name,
    description: tool.function.description,
    input_schema: tool.function.parameters,
  }));
  return {
    model: input.model,
    max_tokens: maxTokens,
    messages,
    ...(system ? { system } : {}),
    ...(typeof input.temperature === 'number'
      ? { temperature: input.temperature }
      : {}),
    ...(input.stream === true ? { stream: true } : {}),
    ...(tools.length ? { tools } : {}),
    ...(tools.length
      ? {
          tool_choice: {
            type: input.toolChoice === 'none' ? 'none' : 'auto',
          },
        }
      : {}),
  };
}

export function anthropicErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return 'Anthropic Messages API returned an invalid response.';
  }
  const record = payload as Record<string, unknown>;
  const error = record.error;
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error && typeof error === 'object') {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string' && message.trim()) {
      return message.trim();
    }
  }
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }
  return undefined;
}

export function parseAnthropicPayload(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Anthropic Messages API returned an invalid payload.');
  }
  const record = payload as Record<string, unknown>;
  const blocks = Array.isArray(record.content) ? record.content : [];
  const texts: string[] = [];
  const toolCalls: ChatToolCall[] = [];
  for (const candidate of blocks) {
    if (!candidate || typeof candidate !== 'object') continue;
    const block = candidate as Record<string, unknown>;
    if (block.type === 'text' && typeof block.text === 'string') {
      texts.push(block.text);
    }
    if (
      block.type === 'tool_use' &&
      typeof block.id === 'string' &&
      block.id.trim() &&
      typeof block.name === 'string' &&
      block.name.trim()
    ) {
      toolCalls.push({
        id: block.id.trim(),
        type: 'function',
        function: {
          name: block.name.trim(),
          arguments:
            block.input &&
            typeof block.input === 'object' &&
            !Array.isArray(block.input)
              ? JSON.stringify(block.input)
              : '{}',
        },
      });
    }
  }
  const usageRecord =
    record.usage && typeof record.usage === 'object'
      ? (record.usage as Record<string, unknown>)
      : {};
  const promptTokens =
    typeof usageRecord.input_tokens === 'number'
      ? usageRecord.input_tokens
      : 0;
  const completionTokens =
    typeof usageRecord.output_tokens === 'number'
      ? usageRecord.output_tokens
      : 0;
  const usage: ChatTurnUsage | undefined =
    Object.keys(usageRecord).length > 0
      ? {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          cachedTokens:
            typeof usageRecord.cache_read_input_tokens === 'number'
              ? usageRecord.cache_read_input_tokens
              : 0,
        }
      : undefined;
  return {
    content: texts.join(''),
    toolCalls,
    usage,
    responseId:
      typeof record.id === 'string' && record.id.trim()
        ? record.id.trim()
        : undefined,
  };
}
