import { NextResponse } from 'next/server';
import {
  normalizeAnthropicEndpoint,
  normalizeChatEndpoint,
  normalizeGeminiEndpoint,
  normalizeResponsesEndpoint,
  type ChatApiFormat,
  type ChatCompletionMessage,
  type ChatToolDefinition,
  type ResponsesStoreMode,
} from '@/lib/api';
import {
  buildResponsesRequest,
  parseResponsesPayload,
  responsesErrorMessage,
} from '@/lib/chat-responses';
import type { ChatBackgroundStatus } from '@/lib/api';
import {
  buildGeminiRequest,
  geminiErrorMessage,
  parseGeminiPayload,
} from '@/lib/chat-gemini';
import {
  anthropicErrorMessage,
  buildAnthropicMessagesRequest,
  parseAnthropicPayload,
} from '@/lib/chat-anthropic';

type RequestBody = {
  action?: 'retrieve-background' | 'cancel-background';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  messages?: ChatCompletionMessage[];
  apiFormat?: ChatApiFormat;
  previousResponseId?: string;
  responsesStore?: ResponsesStoreMode;
  background?: boolean;
  responseId?: string;
  stream?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  tools?: ChatToolDefinition[];
  toolChoice?: 'auto' | 'none';
};

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = (await request.json()) as RequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const apiFormat: ChatApiFormat =
    body.apiFormat === 'responses'
      ? 'responses'
      : body.apiFormat === 'anthropic-messages'
        ? 'anthropic-messages'
      : body.apiFormat === 'gemini'
        ? 'gemini'
      : 'chat-completions';
  const apiKey = body.apiKey?.trim();
  const model = body.model?.trim();
  const messages = body.messages;
  const endpoint =
    apiFormat === 'responses'
      ? normalizeResponsesEndpoint(body.baseUrl ?? '')
      : apiFormat === 'anthropic-messages'
        ? normalizeAnthropicEndpoint(body.baseUrl ?? '')
      : apiFormat === 'gemini'
        ? normalizeGeminiEndpoint(body.baseUrl ?? '', model ?? '')
      : normalizeChatEndpoint(body.baseUrl ?? '');

  if (
    !endpoint ||
    !apiKey ||
    (body.action !== 'retrieve-background' &&
      body.action !== 'cancel-background' &&
      (!model || !Array.isArray(messages) || messages.length === 0))
  ) {
    return NextResponse.json(
      { error: 'baseUrl, apiKey, model and messages are required' },
      { status: 400 },
    );
  }
  try {
    const parsed = new URL(endpoint);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol');
  } catch {
    return NextResponse.json({ error: 'baseUrl must be a valid HTTP(S) URL' }, { status: 400 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    if (body.action === 'retrieve-background') {
      if (apiFormat !== 'responses') {
        return NextResponse.json(
          { error: 'Background retrieval requires the Responses API format.' },
          { status: 400 },
        );
      }
      const responseId = body.responseId?.trim();
      if (!responseId) {
        return NextResponse.json(
          { error: 'responseId is required' },
          { status: 400 },
        );
      }
      const upstreamEndpoint = `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(responseId)}`;
      const upstream = await fetch(upstreamEndpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
        cache: 'no-store',
      });
      const payload = (await upstream.json()) as unknown;
      if (!upstream.ok) {
        return NextResponse.json(
          {
            error:
              responsesErrorMessage(payload) ||
              `Upstream returned ${upstream.status}`,
          },
          { status: upstream.status },
        );
      }
      const parsed = parseResponsesPayload(payload);
      const backgroundStatus =
        parsed.backgroundStatus ??
        (parsed.content || parsed.toolCalls.length > 0
          ? ('completed' as ChatBackgroundStatus)
          : ('in_progress' as ChatBackgroundStatus));
      const responseError =
        backgroundStatus === 'failed' ||
        backgroundStatus === 'incomplete'
          ? responsesErrorMessage(payload)
          : undefined;
      return NextResponse.json({
        ...parsed,
        background: true,
        backgroundStatus,
        backgroundError: responseError,
      });
    }
    if (body.action === 'cancel-background') {
      if (apiFormat !== 'responses') {
        return NextResponse.json(
          { error: 'Background cancellation requires the Responses API format.' },
          { status: 400 },
        );
      }
      const responseId = body.responseId?.trim();
      if (!responseId) {
        return NextResponse.json(
          { error: 'responseId is required' },
          { status: 400 },
        );
      }
      const upstreamEndpoint = `${endpoint.replace(/\/+$/, '')}/${encodeURIComponent(responseId)}/cancel`;
      const upstream = await fetch(upstreamEndpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
        cache: 'no-store',
      });
      const payload = (await upstream.json().catch(() => ({}))) as unknown;
      if (!upstream.ok) {
        return NextResponse.json(
          {
            error:
              responsesErrorMessage(payload) ||
              `Upstream returned ${upstream.status}`,
          },
          { status: upstream.status },
        );
      }
      const parsed = parseResponsesPayload(payload);
      return NextResponse.json({
        background: true,
        backgroundStatus: 'cancelled',
        responseId: parsed.responseId ?? responseId,
      });
    }
    if (!model || !messages || messages.length === 0) {
      return NextResponse.json(
        { error: 'model and messages are required' },
        { status: 400 },
      );
    }
    const upstreamEndpoint =
      apiFormat === 'gemini'
        ? (() => {
            const url = new URL(endpoint);
            if (body.stream) {
              url.pathname = url.pathname.replace(
                /:generateContent$/i,
                ':streamGenerateContent',
              );
              url.searchParams.set('alt', 'sse');
            }
            url.searchParams.set('key', apiKey);
            return url.toString();
          })()
        : endpoint;
    const upstream = await fetch(upstreamEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(body.stream
          ? { Accept: 'text/event-stream' }
          : {}),
        ...(apiFormat === 'gemini'
          ? {}
          : apiFormat === 'anthropic-messages'
            ? {
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01',
              }
            : { Authorization: `Bearer ${apiKey}` }),
      },
      body: JSON.stringify(
        apiFormat === 'responses'
          ? buildResponsesRequest({
              model,
              messages,
              stream: body.stream,
              previousResponseId: body.previousResponseId?.trim(),
              responsesStore: body.responsesStore,
              background: body.background,
              temperature: body.temperature ?? 0.7,
              tools: body.tools,
              toolChoice: body.toolChoice,
            })
          : apiFormat === 'anthropic-messages'
            ? buildAnthropicMessagesRequest({
                model,
                messages,
                maxOutputTokens: body.maxOutputTokens,
                stream: body.stream,
                temperature: body.temperature ?? 0.7,
                tools: body.tools,
                toolChoice: body.toolChoice,
              })
          : apiFormat === 'gemini'
            ? buildGeminiRequest({
                messages,
                temperature: body.temperature ?? 0.7,
                tools: body.tools,
              })
          : {
              model,
              messages,
              temperature: body.temperature ?? 0.7,
              ...(Array.isArray(body.tools) && body.tools.length > 0
                ? {
                    tools: body.tools,
                    tool_choice: body.toolChoice ?? 'auto',
                  }
                : {}),
              stream: body.stream === true,
            },
      ),
      signal: controller.signal,
      cache: 'no-store',
    });
    const upstreamContentType =
      upstream.headers.get('content-type') ?? '';
    if (
      body.stream &&
      upstream.ok &&
      upstream.body &&
      upstreamContentType.includes('text/event-stream')
    ) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }
    const payload = (await upstream.json()) as unknown;
    if (!upstream.ok) {
      const message =
        (apiFormat === 'anthropic-messages'
          ? anthropicErrorMessage(payload)
          : apiFormat === 'gemini'
          ? geminiErrorMessage(payload)
          : undefined) ||
        responsesErrorMessage(payload) ||
        `Upstream returned ${upstream.status}`;
      return NextResponse.json(
        { error: message },
        { status: upstream.status },
      );
    }
    if (apiFormat === 'responses') {
      const responseError = responsesErrorMessage(payload);
      if (responseError) {
        return NextResponse.json(
          { error: responseError },
          { status: 502 },
        );
      }
      const parsed = parseResponsesPayload(payload);
      const backgroundStatus =
        parsed.backgroundStatus ??
        (parsed.content || parsed.toolCalls.length > 0
          ? ('completed' as ChatBackgroundStatus)
          : undefined);
      if (
        body.background &&
        (backgroundStatus === 'queued' ||
          backgroundStatus === 'in_progress')
      ) {
        return NextResponse.json({
          ...parsed,
          background: true,
          backgroundStatus,
        });
      }
      if (!parsed.content.trim() && parsed.toolCalls.length === 0) {
        return NextResponse.json(
          { error: 'Responses API returned no text or tool calls.' },
          { status: 502 },
        );
      }
      const {
        backgroundStatus: parsedBackgroundStatus,
        ...response
      } = parsed;
      return NextResponse.json(
        body.background
          ? {
              ...response,
              background: true,
              backgroundStatus:
                parsedBackgroundStatus ?? backgroundStatus,
            }
          : response,
      );
    }
    if (apiFormat === 'anthropic-messages') {
      const responseError = anthropicErrorMessage(payload);
      if (responseError) {
        return NextResponse.json(
          { error: responseError },
          { status: 502 },
        );
      }
      const parsed = parseAnthropicPayload(payload);
      if (!parsed.content.trim() && parsed.toolCalls.length === 0) {
        return NextResponse.json(
          { error: 'Anthropic Messages API returned no text or tool calls.' },
          { status: 502 },
        );
      }
      return NextResponse.json(parsed);
    }
    if (apiFormat === 'gemini') {
      const responseError = geminiErrorMessage(payload);
      if (responseError) {
        return NextResponse.json(
          { error: responseError },
          { status: 502 },
        );
      }
      const parsed = parseGeminiPayload(payload);
      if (!parsed.content.trim() && parsed.toolCalls.length === 0) {
        return NextResponse.json(
          { error: 'Gemini API returned no text or tool calls.' },
          { status: 502 },
        );
      }
      return NextResponse.json(parsed);
    }
    const chatPayload = payload as {
      id?: string;
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
          tool_calls?: Array<{
            id?: string;
            type?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
        cache_read_input_tokens?: number;
        input_tokens?: number;
        output_tokens?: number;
      };
      error?: { message?: string } | string;
    };
    const content = chatPayload.choices?.[0]?.message?.content;
    const text = Array.isArray(content)
      ? content.map((part) => part.text ?? '').join('')
      : (content ?? '');
    const toolCalls = (chatPayload.choices?.[0]?.message?.tool_calls ?? [])
      .filter(
        (call) =>
          typeof call.id === 'string' &&
          typeof call.function?.name === 'string' &&
          typeof call.function?.arguments === 'string',
      )
      .map((call) => ({
        id: call.id!,
        type: 'function' as const,
        function: {
          name: call.function!.name!,
          arguments: call.function!.arguments!,
        },
      }));
    const promptTokens =
      chatPayload.usage?.prompt_tokens ??
      chatPayload.usage?.input_tokens ??
      0;
    const completionTokens =
      chatPayload.usage?.completion_tokens ??
      chatPayload.usage?.output_tokens ??
      0;
    const usage = chatPayload.usage
      ? {
          promptTokens,
          completionTokens,
          totalTokens:
            chatPayload.usage.total_tokens ??
            promptTokens + completionTokens,
          cachedTokens:
            chatPayload.usage.prompt_tokens_details?.cached_tokens ??
            chatPayload.usage.cache_read_input_tokens ??
            0,
        }
      : undefined;
    return NextResponse.json({
      content: text,
      toolCalls,
      usage,
      responseId:
        typeof chatPayload.id === 'string'
          ? chatPayload.id
          : undefined,
    });
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'API request timed out'
        : error instanceof Error
          ? error.message
          : 'API request failed';
    return NextResponse.json({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}

