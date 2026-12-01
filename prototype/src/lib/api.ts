import { parseChatStream } from '@/lib/chat-stream-parser';

export type ChatCompletionMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
  tool_calls?: ChatToolCall[];
  tool_call_id?: string;
};

export type ChatToolDefinition = {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ChatToolCall = {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
};

export type ChatApiFormat =
  | 'chat-completions'
  | 'responses'
  | 'anthropic-messages'
  | 'gemini';
export type ResponsesStoreMode = 'auto' | 'on' | 'off';
export type ChatBackgroundStatus =
  | 'queued'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'incomplete'
  | 'cancelled';

export function resolveChatApiFormat(input: {
  baseUrl: string;
  modelName: string;
  configuredFormat?: ChatApiFormat;
  geminiFormat?: 'native' | 'openai-compat';
}): ChatApiFormat {
  let nativeGeminiHost = false;
  try {
    nativeGeminiHost =
      new URL(input.baseUrl).hostname.toLowerCase() ===
      'generativelanguage.googleapis.com';
  } catch {
    nativeGeminiHost = false;
  }
  if (
    input.geminiFormat === 'native' ||
    (nativeGeminiHost && /^gemini-/i.test(input.modelName))
  ) {
    return 'gemini';
  }
  if (input.configuredFormat) return input.configuredFormat;
  let anthropicCompatibleEndpoint = false;
  try {
    const url = new URL(input.baseUrl);
    anthropicCompatibleEndpoint =
      url.hostname.toLowerCase() === 'api.anthropic.com' ||
      /\/anthropic(?:\/v1)?$/i.test(url.pathname);
  } catch {
    anthropicCompatibleEndpoint = false;
  }
  return anthropicCompatibleEndpoint
    ? 'anthropic-messages'
    : 'chat-completions';
}

export type ChatCompletionRequest = {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatCompletionMessage[];
  apiFormat?: ChatApiFormat;
  previousResponseId?: string;
  responsesStore?: ResponsesStoreMode;
  background?: boolean;
  stream?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  tools?: ChatToolDefinition[];
  toolChoice?: 'auto' | 'none';
};

export type ChatTurnUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
};

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export async function requestChatCompletion(
  input: ChatCompletionRequest,
  options: { signal?: AbortSignal } = {},
) {
  const turn = await requestChatTurn(input, options);
  if (!turn.content.trim()) {
    throw new Error('API returned an empty response');
  }
  return turn.content.trim();
}

export async function requestChatTurn(
  input: ChatCompletionRequest,
  options: {
    signal?: AbortSignal;
    onDelta?: (delta: string) => void;
  } = {},
) {
  const { toolChoice, ...request } = input;
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...request,
      toolChoice,
    }),
    signal: options.signal,
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new ApiRequestError(
      payload.error || `API request failed with ${response.status}`,
      response.status,
    );
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (
    input.stream &&
    response.body &&
    !contentType.includes('application/json')
  ) {
    const streamed = await parseChatStream(
      input.apiFormat ?? 'chat-completions',
      response.body,
      options.onDelta,
    );
    return {
      ...streamed,
      background: false,
      backgroundStatus: 'completed' as const,
      backgroundError: undefined,
    };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    content?: string;
    toolCalls?: ChatToolCall[];
    usage?: ChatTurnUsage;
    responseId?: string;
    background?: boolean;
    backgroundStatus?: ChatBackgroundStatus;
    backgroundError?: string;
    error?: string;
  };
  if (input.stream && payload.content) {
    options.onDelta?.(payload.content);
  }
  return {
    content: payload.content ?? '',
    toolCalls: payload.toolCalls ?? [],
    usage: payload.usage,
    responseId: payload.responseId,
    background: payload.background === true,
    backgroundStatus: payload.backgroundStatus,
    backgroundError: payload.backgroundError,
  };
}

export async function retrieveBackgroundChatTurn(
  input: {
    baseUrl: string;
    apiKey: string;
    apiFormat?: ChatApiFormat;
    responseId: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      action: 'retrieve-background',
    }),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    content?: string;
    toolCalls?: ChatToolCall[];
    usage?: ChatTurnUsage;
    responseId?: string;
    background?: boolean;
    backgroundStatus?: ChatBackgroundStatus;
    backgroundError?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new ApiRequestError(
      payload.error || `API request failed with ${response.status}`,
      response.status,
    );
  }
  return {
    content: payload.content ?? '',
    toolCalls: payload.toolCalls ?? [],
    usage: payload.usage,
    responseId: payload.responseId,
    background: payload.background === true,
    backgroundStatus: payload.backgroundStatus,
    backgroundError: payload.backgroundError,
  };
}

export async function cancelBackgroundChatTurn(
  input: {
    baseUrl: string;
    apiKey: string;
    apiFormat?: ChatApiFormat;
    responseId: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      action: 'cancel-background',
    }),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    backgroundStatus?: ChatBackgroundStatus;
    responseId?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new ApiRequestError(
      payload.error || `API request failed with ${response.status}`,
      response.status,
    );
  }
  return {
    backgroundStatus:
      payload.backgroundStatus ?? ('cancelled' as ChatBackgroundStatus),
    responseId: payload.responseId ?? input.responseId,
  };
}

export type ImageGenerationRequest = {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  size?: string;
  operation?: 'generate' | 'edit' | 'inpaint' | 'outpaint';
  referenceImages?: string[];
  mask?: string;
};

export async function requestImageGeneration(
  input: ImageGenerationRequest,
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  const payload = (await response.json()) as { imageUrl?: string; error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Image request failed with ${response.status}`);
  }
  if (!payload.imageUrl) throw new Error('API returned no image');
  return payload.imageUrl;
}

export type AudioGenerationRequest = {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  voice?: string;
  quality?: string;
  emotion?: string;
  version?: string;
  stylePreset?: string;
  provider?: 'auto' | 'minimax' | 'openai' | 'suno';
  instrumental?: boolean;
};

export async function requestAudioGeneration(
  input: AudioGenerationRequest,
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  const payload = (await response.json()) as { audioUrl?: string; error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Audio request failed with ${response.status}`);
  }
  if (!payload.audioUrl) throw new Error('API returned no audio');
  return payload.audioUrl;
}

export type DepthInferenceRequest = {
  endpoint: string;
  apiKey: string;
  model: string;
  image: string;
};

export async function requestDepthInference(
  input: DepthInferenceRequest,
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/depth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    depthUrl?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Depth request failed with ${response.status}`);
  }
  if (!payload.depthUrl) throw new Error('Depth provider returned no image');
  return payload.depthUrl;
}

export async function requestLocalDepthInference(
  image: string,
  model: string,
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/depth/local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image, model }),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    depthUrl?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error || `Local depth request failed with ${response.status}`,
    );
  }
  if (!payload.depthUrl) throw new Error('Local depth model returned no image');
  return payload.depthUrl;
}

export async function requestLocalDepthInferenceBatch(
  images: string[],
  model: string,
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/depth/local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ images, model }),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    depthUrls?: string[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error || `Local depth request failed with ${response.status}`,
    );
  }
  if (
    !Array.isArray(payload.depthUrls) ||
    payload.depthUrls.length !== images.length
  ) {
    throw new Error('Local depth model returned an incomplete batch');
  }
  return payload.depthUrls;
}

export function normalizeChatEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

export function normalizeResponsesEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/responses$/i.test(trimmed)) return trimmed;
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed.replace(/\/chat\/completions$/i, '/responses');
  }
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/responses`;
  return `${trimmed}/v1/responses`;
}

export function normalizeAnthropicEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/messages$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/messages`;
  return `${trimmed}/v1/messages`;
}

export function normalizeGeminiEndpoint(
  baseUrl: string,
  modelName: string,
) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/:generateContent$/i.test(trimmed)) return trimmed;
  const model = modelName.trim();
  if (!model) return '';
  const root = trimmed
    .replace(/\/openai$/i, '')
    .replace(/\/v1beta$/i, '')
    .replace(/\/v1$/i, '');
  return `${root}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export function normalizeModelsEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/models$/i.test(trimmed)) return trimmed;
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed.replace(/\/chat\/completions$/i, '/models');
  }
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/models`;
  return `${trimmed}/v1/models`;
}

export function normalizeImageEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/images\/generations$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/images/generations`;
  return `${trimmed}/v1/images/generations`;
}

export function normalizeImageEditEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/images\/edits$/i.test(trimmed)) return trimmed;
  if (/\/images\/generations$/i.test(trimmed)) {
    return trimmed.replace(/\/images\/generations$/i, '/images/edits');
  }
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/images/edits`;
  return `${trimmed}/v1/images/edits`;
}

export function normalizeAudioEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/audio\/speech$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/audio/speech`;
  return `${trimmed}/v1/audio/speech`;
}

export function normalizeDepthEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/\/depth(?:-estimation)?$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/depth`;
  return `${trimmed}/v1/depth`;
}

