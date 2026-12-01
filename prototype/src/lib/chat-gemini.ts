import type {
  ChatCompletionMessage,
  ChatToolCall,
  ChatToolDefinition,
  ChatTurnUsage,
} from '@/lib/api';

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } }
  | { functionCall: { name: string; args: Record<string, unknown> } }
  | {
      functionResponse: {
        name: string;
        response: Record<string, unknown>;
      };
    };

type GeminiContent = {
  role: 'user' | 'model';
  parts: GeminiPart[];
};

type GeminiFunctionDeclaration = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type GeminiRequest = {
  contents: GeminiContent[];
  systemInstruction?: {
    parts: Array<{ text: string }>;
  };
  tools?: Array<{
    functionDeclarations: GeminiFunctionDeclaration[];
  }>;
  generationConfig?: {
    temperature?: number;
  };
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

function mediaPart(url: string): GeminiPart | null {
  const dataMatch = /^data:([^;,]+);base64,(.+)$/is.exec(url);
  if (dataMatch) {
    return {
      inlineData: {
        mimeType: dataMatch[1],
        data: dataMatch[2].replace(/\s+/g, ''),
      },
    };
  }
  if (/^https?:\/\//i.test(url)) {
    return {
      fileData: {
        mimeType: /\.jpe?g(?:\?|$)/i.test(url)
          ? 'image/jpeg'
          : 'image/png',
        fileUri: url,
      },
    };
  }
  return null;
}

function userParts(
  content: ChatCompletionMessage['content'],
): GeminiPart[] {
  if (typeof content === 'string') return [{ text: content }];
  return content.flatMap((part): GeminiPart[] => {
    if (part.type === 'text') return [{ text: part.text }];
    if (part.type === 'image_url') {
      const media = mediaPart(part.image_url.url);
      return media ? [media] : [];
    }
    return [];
  });
}

function parseArguments(value: string) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toolResponse(
  content: ChatCompletionMessage['content'],
): Record<string, unknown> {
  const text = messageText(content);
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : { result: parsed };
  } catch {
    return { result: text };
  }
}

export function buildGeminiRequest(input: {
  messages: ChatCompletionMessage[];
  temperature?: number;
  tools?: ChatToolDefinition[];
}): GeminiRequest {
  const systemInstruction = input.messages
    .filter((message) => message.role === 'system')
    .map((message) => messageText(message.content).trim())
    .filter(Boolean)
    .join('\n\n');
  const toolNames = new Map<string, string>();
  const contents = input.messages.flatMap(
    (message): GeminiContent[] => {
      if (message.role === 'system') return [];
      if (message.role === 'tool') {
        const callId = message.tool_call_id ?? '';
        return [
          {
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name: toolNames.get(callId) ?? 'tool',
                  response: toolResponse(message.content),
                },
              },
            ],
          },
        ];
      }
      const text = messageText(message.content);
      if (message.role === 'assistant') {
        const parts: GeminiPart[] = [
          ...(text ? [{ text }] : []),
          ...(message.tool_calls ?? []).map((call) => {
            toolNames.set(call.id, call.function.name);
            return {
              functionCall: {
                name: call.function.name,
                args: parseArguments(call.function.arguments),
              },
            };
          }),
        ];
        return parts.length > 0
          ? [{ role: 'model', parts }]
          : [];
      }
      const parts = userParts(message.content);
      return parts.length > 0
        ? [{ role: 'user', parts }]
        : [];
    },
  );
  const declarations = (input.tools ?? []).map((tool) => ({
    name: tool.function.name,
    description: tool.function.description,
    parameters: tool.function.parameters,
  }));
  return {
    contents,
    ...(systemInstruction
      ? {
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
        }
      : {}),
    ...(declarations.length
      ? {
          tools: [{ functionDeclarations: declarations }],
        }
      : {}),
    ...(typeof input.temperature === 'number'
      ? {
          generationConfig: {
            temperature: input.temperature,
          },
        }
      : {}),
  };
}

export function geminiErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return 'Gemini API returned an invalid response.';
  }
  const error = (payload as Record<string, unknown>).error;
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error && typeof error === 'object') {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === 'string' && message.trim()) {
      return message.trim();
    }
  }
  return undefined;
}

export function parseGeminiPayload(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Gemini API returned an invalid payload.');
  }
  const record = payload as Record<string, unknown>;
  const candidates = Array.isArray(record.candidates)
    ? record.candidates
    : [];
  const candidate =
    candidates[0] && typeof candidates[0] === 'object'
      ? (candidates[0] as Record<string, unknown>)
      : {};
  const content =
    candidate.content && typeof candidate.content === 'object'
      ? (candidate.content as Record<string, unknown>)
      : {};
  const parts = Array.isArray(content.parts) ? content.parts : [];
  const texts: string[] = [];
  const toolCalls: ChatToolCall[] = [];
  const responseId =
    typeof record.responseId === 'string' && record.responseId.trim()
      ? record.responseId.trim()
      : `gemini-${Date.now()}`;
  for (const [index, candidatePart] of parts.entries()) {
    if (!candidatePart || typeof candidatePart !== 'object') continue;
    const part = candidatePart as Record<string, unknown>;
    if (typeof part.text === 'string') {
      texts.push(part.text);
    }
    if (
      part.functionCall &&
      typeof part.functionCall === 'object'
    ) {
      const call = part.functionCall as Record<string, unknown>;
      if (
        typeof call.name === 'string' &&
        call.name.trim() &&
        call.args &&
        typeof call.args === 'object'
      ) {
        toolCalls.push({
          id: `${responseId}-call-${index + 1}`,
          type: 'function',
          function: {
            name: call.name.trim(),
            arguments: JSON.stringify(call.args),
          },
        });
      }
    }
  }
  const usageRecord =
    record.usageMetadata && typeof record.usageMetadata === 'object'
      ? (record.usageMetadata as Record<string, unknown>)
      : {};
  const promptTokens =
    typeof usageRecord.promptTokenCount === 'number'
      ? usageRecord.promptTokenCount
      : 0;
  const completionTokens =
    typeof usageRecord.candidatesTokenCount === 'number'
      ? usageRecord.candidatesTokenCount
      : 0;
  const usage: ChatTurnUsage | undefined =
    Object.keys(usageRecord).length > 0
      ? {
          promptTokens,
          completionTokens,
          totalTokens:
            typeof usageRecord.totalTokenCount === 'number'
              ? usageRecord.totalTokenCount
              : promptTokens + completionTokens,
          cachedTokens:
            typeof usageRecord.cachedContentTokenCount === 'number'
              ? usageRecord.cachedContentTokenCount
              : 0,
        }
      : undefined;
  return {
    content: texts.join(''),
    toolCalls,
    usage,
    responseId,
  };
}
