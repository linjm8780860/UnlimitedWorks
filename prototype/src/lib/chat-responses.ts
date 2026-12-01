import type {
  ChatBackgroundStatus,
  ChatCompletionMessage,
  ChatToolCall,
  ChatToolDefinition,
  ChatTurnUsage,
  ResponsesStoreMode,
} from '@/lib/api';

type ResponsesInputPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string };

export type ResponsesInputItem =
  | {
      role: 'user' | 'assistant';
      content: Array<
        | { type: 'input_text'; text: string }
        | { type: 'input_image'; image_url: string }
        | { type: 'output_text'; text: string }
      >;
    }
  | {
      type: 'function_call';
      call_id: string;
      name: string;
      arguments: string;
    }
  | {
      type: 'function_call_output';
      call_id: string;
      output: string;
    };

type ResponsesTool = {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  strict: false;
};

export type ResponsesRequest = {
  model: string;
  input: ResponsesInputItem[];
  stream: boolean;
  store: boolean;
  background?: boolean;
  previous_response_id?: string;
  instructions?: string;
  temperature?: number;
  tools?: ResponsesTool[];
  tool_choice?: 'auto' | 'none';
};

function messageText(
  content: ChatCompletionMessage['content'],
): string {
  if (typeof content === 'string') return content;
  return content
    .filter(
      (part): part is { type: 'text'; text: string } =>
        part.type === 'text',
    )
    .map((part) => part.text)
    .join('');
}

function userContent(
  content: ChatCompletionMessage['content'],
): ResponsesInputPart[] {
  if (typeof content === 'string') {
    return [{ type: 'input_text', text: content }];
  }
  return content.flatMap((part): ResponsesInputPart[] => {
    if (part.type === 'text') {
      return [{ type: 'input_text', text: part.text }];
    }
    if (part.type === 'image_url' && part.image_url.url.trim()) {
      return [
        {
          type: 'input_image',
          image_url: part.image_url.url,
        },
      ];
    }
    return [];
  });
}

function toolDefinition(tool: ChatToolDefinition): ResponsesTool {
  return {
    type: 'function',
    name: tool.function.name,
    description: tool.function.description,
    parameters: tool.function.parameters,
    strict: false,
  };
}

function continuationInput(
  input: ResponsesInputItem[],
  previousResponseId: string,
) {
  if (!previousResponseId) return input;
  let startIndex = -1;
  for (let index = input.length - 1; index >= 0; index -= 1) {
    const item = input[index];
    if (
      ('role' in item && item.role === 'user') ||
      ('type' in item && item.type === 'function_call_output')
    ) {
      startIndex = index;
      break;
    }
  }
  return startIndex >= 0 ? input.slice(startIndex) : input;
}

export function buildResponsesRequest(input: {
  model: string;
  messages: ChatCompletionMessage[];
  stream?: boolean;
  previousResponseId?: string;
  responsesStore?: ResponsesStoreMode;
  background?: boolean;
  temperature?: number;
  tools?: ChatToolDefinition[];
  toolChoice?: 'auto' | 'none';
}): ResponsesRequest {
  const instructions = input.messages
    .filter((message) => message.role === 'system')
    .map((message) => messageText(message.content).trim())
    .filter(Boolean)
    .join('\n\n');
  const fullInput = input.messages.flatMap(
    (message): ResponsesInputItem[] => {
      if (message.role === 'system') return [];
      if (message.role === 'tool') {
        return [
          {
            type: 'function_call_output',
            call_id: message.tool_call_id ?? '',
            output: messageText(message.content),
          },
        ];
      }
      const text = messageText(message.content);
      if (
        message.role === 'assistant' &&
        message.tool_calls?.length
      ) {
        return [
          ...(text
            ? [
                {
                  role: 'assistant' as const,
                  content: [
                    { type: 'output_text' as const, text },
                  ],
                },
              ]
            : []),
          ...message.tool_calls.map((call) => ({
            type: 'function_call' as const,
            call_id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
          })),
        ];
      }
      if (message.role === 'assistant') {
        return text
          ? [
              {
                role: 'assistant',
                content: [{ type: 'output_text', text }],
              },
            ]
          : [];
      }
      return [
        {
          role: 'user',
          content: userContent(message.content),
        },
      ];
    },
  );
  const responsesStore =
    input.responsesStore === 'on' ||
    (input.responsesStore !== 'off' &&
      Boolean(input.previousResponseId));
  const responseInput =
    responsesStore && input.previousResponseId
      ? continuationInput(fullInput, input.previousResponseId)
      : fullInput;
  const tools = (input.tools ?? []).map(toolDefinition);
  return {
    model: input.model,
    input: responseInput,
    stream: input.background === true ? false : input.stream === true,
    store: responsesStore,
    ...(input.background === true ? { background: true } : {}),
    ...(responsesStore && input.previousResponseId
      ? { previous_response_id: input.previousResponseId }
      : {}),
    ...(!responsesStore || !input.previousResponseId
      ? instructions
        ? { instructions }
        : {}
      : {}),
    ...(typeof input.temperature === 'number'
      ? { temperature: input.temperature }
      : {}),
    ...(tools.length ? { tools } : {}),
    ...(tools.length
      ? { tool_choice: input.toolChoice ?? 'auto' }
      : {}),
  };
}

export function responsesErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return 'Responses API returned an invalid response.';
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
  const status = typeof record.status === 'string' ? record.status : '';
  if (status === 'failed' || status === 'incomplete') {
    return `Responses API finished with status ${status}.`;
  }
  return undefined;
}

export function parseResponsesPayload(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Responses API returned an invalid payload.');
  }
  const record = payload as Record<string, unknown>;
  const backgroundStatus =
    typeof record.status === 'string' &&
    [
      'queued',
      'in_progress',
      'completed',
      'failed',
      'incomplete',
      'cancelled',
    ].includes(record.status)
      ? (record.status as ChatBackgroundStatus)
      : undefined;
  const output = Array.isArray(record.output) ? record.output : [];
  const texts: string[] = [];
  const toolCalls: ChatToolCall[] = [];
  for (const candidate of output) {
    if (!candidate || typeof candidate !== 'object') continue;
    const item = candidate as Record<string, unknown>;
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const content of item.content) {
        if (!content || typeof content !== 'object') continue;
        const part = content as Record<string, unknown>;
        if (
          (part.type === 'output_text' || part.type === 'text') &&
          typeof part.text === 'string'
        ) {
          texts.push(part.text);
        }
      }
    }
    if (
      item.type === 'function_call' &&
      typeof item.name === 'string' &&
      item.name.trim() &&
      typeof item.arguments === 'string'
    ) {
      const id =
        typeof item.call_id === 'string' && item.call_id.trim()
          ? item.call_id.trim()
          : typeof item.id === 'string'
            ? item.id.trim()
            : '';
      if (id) {
        toolCalls.push({
          id,
          type: 'function',
          function: {
            name: item.name.trim(),
            arguments: item.arguments,
          },
        });
      }
    }
  }
  if (
    texts.length === 0 &&
    typeof record.output_text === 'string'
  ) {
    texts.push(record.output_text);
  }
  const usageRecord =
    record.usage && typeof record.usage === 'object'
      ? (record.usage as Record<string, unknown>)
      : {};
  const inputTokens =
    typeof usageRecord.input_tokens === 'number'
      ? usageRecord.input_tokens
      : 0;
  const outputTokens =
    typeof usageRecord.output_tokens === 'number'
      ? usageRecord.output_tokens
      : 0;
  const inputDetails =
    usageRecord.input_tokens_details &&
    typeof usageRecord.input_tokens_details === 'object'
      ? (usageRecord.input_tokens_details as Record<string, unknown>)
      : {};
  const usage: ChatTurnUsage | undefined =
    Object.keys(usageRecord).length > 0
      ? {
          promptTokens: inputTokens,
          completionTokens: outputTokens,
          totalTokens:
            typeof usageRecord.total_tokens === 'number'
              ? usageRecord.total_tokens
              : inputTokens + outputTokens,
          cachedTokens:
            typeof inputDetails.cached_tokens === 'number'
              ? inputDetails.cached_tokens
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
    backgroundStatus,
  };
}
