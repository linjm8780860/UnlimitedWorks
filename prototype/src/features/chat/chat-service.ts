'use client';

import { useCallback } from 'react';
import { useChatStore } from './chat-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { buildChatModels } from '@/lib/catalog';
import { getAvailableModelConfigs } from '@/features/models/model-catalog-store';
import {
  DEFAULT_CONTEXT_TOKEN_BUDGET,
  estimateChatTokens,
  prepareChatContext,
} from '@/features/chat/chat-context';
import type {
  AssetItem,
  ChatMessage,
  ChatRun,
  ChatUsage,
} from '@/lib/types';
import {
  ApiRequestError,
  cancelBackgroundChatTurn,
  retrieveBackgroundChatTurn,
  requestChatTurn,
  resolveChatApiFormat,
  type ChatCompletionMessage,
  type ChatToolCall,
  type ChatToolDefinition,
  type ChatTurnUsage,
} from '@/lib/api';
import {
  executeToolResultReader,
  toolResultMessageContent,
  toolsWithToolResultReader,
  TOOL_RESULT_READER_NAME,
} from './tool-result-runtime';
import { getAgentLoopPolicy } from '@/features/plugins/agent-loop-runtime';
import { usePromptsStore } from '@/features/settings/prompts-store';
import {
  cancelDesktopChatJob,
  detectDesktopBridge,
  probeDesktopChatJobs,
  startDesktopChatJob,
  type DesktopChatJobState,
} from '@/platform/desktop-bridge';
import { driveDesktopChatJob } from './desktop-chat-job-driver';
import {
  executeGlobalReadTool,
  toolsWithGlobalReadTools,
} from './global-read-tools';

type ActiveChatControl = {
  runId: string;
  controller: AbortController;
  providerBackground?: {
    baseUrl: string;
    apiKey: string;
    apiFormat: ReturnType<typeof resolveChatRuntimeConfig>['apiFormat'];
    responseId: string;
  };
};

const activeChatControls = new Map<string, ActiveChatControl>();

export function createChatUsage(input: {
  messages: ChatCompletionMessage[];
  systemPrompt: string;
  completionTokens: number;
  providerUsage?: ChatTurnUsage;
}): ChatUsage {
  const estimatedTotal = estimateChatTokens(input.messages);
  const estimatedSystem = estimateChatTokens([
    { role: 'system', content: input.systemPrompt },
  ]);
  const estimatedTools = estimateChatTokens(
    input.messages.filter((message) => message.role === 'tool'),
  );
  const estimatedMessages = Math.max(
    0,
    estimatedTotal - estimatedSystem - estimatedTools,
  );
  const promptTokens =
    input.providerUsage?.promptTokens ?? estimatedTotal;
  const scale =
    estimatedTotal > 0 ? promptTokens / estimatedTotal : 1;
  const completionTokens =
    input.completionTokens ||
    input.providerUsage?.completionTokens ||
    0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    cachedTokens: Math.min(
      promptTokens,
      input.providerUsage?.cachedTokens ?? 0,
    ),
    windowTokens: DEFAULT_CONTEXT_TOKEN_BUDGET,
    systemTokens: Math.round(estimatedSystem * scale),
    toolTokens: Math.round(estimatedTools * scale),
    messageTokens: Math.round(estimatedMessages * scale),
    source: input.providerUsage ? 'provider' : 'estimated',
  };
}

export function createNativeChatUsage(
  state: DesktopChatJobState,
): ChatUsage | undefined {
  if (!state.usage) return undefined;
  const promptTokens = state.usage.promptTokens ?? 0;
  const completionTokens = state.usage.completionTokens ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens:
      state.usage.totalTokens ?? promptTokens + completionTokens,
    cachedTokens: Math.min(
      promptTokens,
      state.usage.cachedTokens ?? 0,
    ),
    windowTokens: DEFAULT_CONTEXT_TOKEN_BUDGET,
    systemTokens: 0,
    toolTokens: 0,
    messageTokens: promptTokens,
    source: 'provider',
  };
}

export function cancelActiveChatRun(conversationId: string) {
  const active = activeChatControls.get(conversationId);
  if (!active) return false;
  active.controller.abort();
  if (active.providerBackground) {
    void cancelBackgroundChatTurn(active.providerBackground).catch(() => {});
  }
  return true;
}

export function hasActiveChatRun(conversationId: string) {
  return activeChatControls.has(conversationId);
}

export async function cancelPersistedChatRun(runId: string) {
  const store = useChatStore.getState();
  const run = store.runs[runId];
  if (!run || run.status !== 'running') return false;
  if (run.nativeJobId) {
    const state = await cancelDesktopChatJob(run.nativeJobId);
    store.finishChatRun(
      run.id,
      'cancelled',
      state.error || '用户停止了生成。',
    );
    store.addMessage(run.conversationId, 'assistant', '已停止生成。');
    return true;
  }
  if (run.providerBackground && run.providerResponseId) {
    const config = resolveChatRuntimeConfig(run.modelName);
    try {
      await cancelBackgroundChatTurn({
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        apiFormat: config.apiFormat,
        responseId: run.providerResponseId,
      });
    } finally {
      store.finishChatRun(
        run.id,
        'cancelled',
        '用户停止了 provider 后台任务。',
      );
      store.addMessage(run.conversationId, 'assistant', '已停止生成。');
    }
    return true;
  }
  return cancelActiveChatRun(run.conversationId);
}

function waitForRetry(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function requestChatTurnWithRetry(
  input: Parameters<typeof requestChatTurn>[0],
  signal: AbortSignal,
  onDelta?: (delta: string) => void,
) {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await requestChatTurn(input, { signal, onDelta });
    } catch (error) {
      if (signal.aborted) throw error;
      const retryable =
        error instanceof ApiRequestError
          ? error.status === 429 || error.status >= 500
          : error instanceof TypeError ||
            (error instanceof Error &&
              /fetch|network|socket|timeout/i.test(error.message));
      if (!retryable || attempt === maxRetries) throw error;
      await waitForRetry(400 * 2 ** attempt, signal);
    }
  }
  throw new Error('Chat request retry loop ended unexpectedly.');
}

export function resolveChatRuntimeConfig(
  selectedModel = useChatStore.getState().selectedModel,
) {
  const settings = useSettingsStore.getState();
  const chatModels = buildChatModels(getAvailableModelConfigs());
  const model =
    chatModels.find((item) => item.id === selectedModel) ??
    chatModels.find((item) => item.name === selectedModel) ??
    chatModels[0];
  const override = model ? settings.modelOverrides[model.id] : undefined;
  const channel = model?.channelId
    ? settings.apiChannels[model.channelId]
    : undefined;
  const baseUrl =
    override?.url || channel?.baseUrl || settings.globalBaseUrl;
  const modelName =
    override?.modelName || model?.modelName || selectedModel;
  const apiFormat = resolveChatApiFormat({
    baseUrl,
    modelName,
    configuredFormat: override?.chatApiFormat ?? model?.chatApiFormat,
    geminiFormat: model?.geminiChatApiFormat,
  });
  return {
    model,
    baseUrl,
    apiKey: override?.key || channel?.apiKey || settings.globalApiKey,
    modelName,
    apiFormat,
    maxOutputTokens: model?.maxOutputTokens,
    responsesStore: model?.responsesStore ?? 'auto',
    responsesBackground: override?.responsesBackground === true,
  };
}

export async function pollBackgroundChatTurn(
  input: {
    baseUrl: string;
    apiKey: string;
    apiFormat?: Parameters<typeof retrieveBackgroundChatTurn>[0]['apiFormat'];
    responseId: string;
  },
  options: {
    signal: AbortSignal;
    onStatus?: (status: string) => void;
  },
) {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    options.signal.throwIfAborted();
    const turn = await retrieveBackgroundChatTurn(input, {
      signal: options.signal,
    });
    const status = turn.backgroundStatus;
    if (status) options.onStatus?.(status);
    if (
      status === 'completed' ||
      status === 'failed' ||
      status === 'incomplete' ||
      status === 'cancelled'
    ) {
      return turn;
    }
    await waitForRetry(1_000, options.signal);
  }
  throw new Error('Provider background response polling timed out.');
}

export function useChatSender() {
  const addMessage = useChatStore((state) => state.addMessage);
  const updateMessage = useChatStore((state) => state.updateMessage);
  const setContextCheckpoint = useChatStore(
    (state) => state.setContextCheckpoint,
  );
  const setLastResponseId = useChatStore(
    (state) => state.setLastResponseId,
  );
  const beginChatRun = useChatStore((state) => state.beginChatRun);
  const finishChatRun = useChatStore((state) => state.finishChatRun);
  const updateChatRun = useChatStore((state) => state.updateChatRun);
  const appendTrajectoryEvent = useChatStore(
    (state) => state.appendTrajectoryEvent,
  );
  const pushToast = useShellStore((state) => state.pushToast);

  return useCallback(
    async ({
      conversationId,
      prompt,
      displayPrompt,
      systemPrompt,
      history = [],
      localFallback,
      notify = false,
      tools,
      executeTool,
      attachmentAssets = [],
    }: {
      conversationId: string;
      prompt: string;
      displayPrompt?: string;
      systemPrompt: string;
      history?: ChatMessage[];
      localFallback: string;
      notify?: boolean;
      tools?: ChatToolDefinition[];
      executeTool?: (call: ChatToolCall) => Promise<unknown> | unknown;
      attachmentAssets?: AssetItem[];
    }) => {
      const chatState = useChatStore.getState();
      const conversation = chatState.conversations.find(
        (item) => item.id === conversationId,
      );
      const {
        apiKey,
        baseUrl,
        modelName,
        apiFormat,
        maxOutputTokens,
        responsesStore,
        responsesBackground,
      } = resolveChatRuntimeConfig(chatState.selectedModel);
      const agentPreset = conversation?.agentPresetId
        ? usePromptsStore
            .getState()
            .agents.find((agent) => agent.id === conversation.agentPresetId)
        : undefined;
      const effectiveSystemPrompt = agentPreset?.systemPrompt.trim()
        ? `${agentPreset.systemPrompt.trim()}\n\n${systemPrompt}`
        : systemPrompt;
      if (prompt.trim() === '/compact') {
        const compacted = prepareChatContext({
          systemPrompt: effectiveSystemPrompt,
          history,
          userContent: '',
          checkpoint: conversation?.contextCheckpoint,
          forceCompact: true,
        });
        if (!compacted.checkpoint) {
          addMessage(conversationId, 'assistant', '当前没有可压缩的较早会话上下文。');
          return {
            content: '当前没有可压缩的较早会话上下文。',
            simulated: true,
            compacted: false,
          };
        }
        setContextCheckpoint(conversationId, compacted.checkpoint);
        const content =
          `已压缩 ${compacted.compactedMessageCount} 条较早消息，` +
          `上下文估算从 ${compacted.originalTokenEstimate} 降至 ` +
          `${compacted.compactedTokenEstimate} tokens。`;
        addMessage(conversationId, 'assistant', content);
        return { content, simulated: true, compacted: true };
      }
      if (activeChatControls.has(conversationId)) {
        const content = '当前会话已有正在运行的请求，请先停止或等待完成。';
        addMessage(conversationId, 'assistant', content);
        return { content, simulated: true, busy: true };
      }
      addMessage(conversationId, 'user', displayPrompt ?? prompt);
      if (!apiKey.trim()) {
        addMessage(conversationId, 'assistant', localFallback);
        return { content: localFallback, simulated: true };
      }
      let run: ChatRun | null = null;
      let contextUsage: ChatUsage | undefined;
      let previousResponseId = conversation?.lastResponseId;
      let streamingMessageId: string | null = null;
      let streamedContent = '';
      const handleDelta = (delta: string) => {
        if (!delta) return;
        streamedContent += delta;
        if (streamingMessageId) {
          updateMessage(
            conversationId,
            streamingMessageId,
            streamedContent,
          );
        } else {
          streamingMessageId = addMessage(
            conversationId,
            'assistant',
            streamedContent,
          ).id;
        }
      };
      const controller = new AbortController();
      try {
        if (notify) pushToast(`正在调用 ${chatState.selectedModel}…`, 'default');
        const userContent =
          attachmentAssets.length > 0
            ? [
                { type: 'text' as const, text: prompt },
                ...attachmentAssets
                  .filter((asset) => asset.kind === 'image')
                  .map((asset) => ({
                    type: 'image_url' as const,
                    image_url: { url: asset.dataUrl },
                  })),
              ]
            : prompt;
        const compacted = prepareChatContext({
          systemPrompt: effectiveSystemPrompt,
          history,
          userContent,
          checkpoint: conversation?.contextCheckpoint,
        });
        const messages = compacted.messages;
        if (compacted.checkpoint) {
          setContextCheckpoint(conversationId, compacted.checkpoint);
        }
        const effectiveTools = toolsWithToolResultReader(
          toolsWithGlobalReadTools(tools, prompt),
        );
        const resolvedExecuteTool = async (call: ChatToolCall) => {
          const globalResult = await executeGlobalReadTool(call);
          if (globalResult.handled) return globalResult.result;
          if (!executeTool) {
            throw new Error(
              `Tool execution is unavailable: ${call.function.name}`,
            );
          }
          return executeTool(call);
        };
        let nativeChatJobsAvailable = false;
        if (detectDesktopBridge().capabilities.nativeChatJobs) {
          try {
            const probe = await probeDesktopChatJobs();
            nativeChatJobsAvailable =
              probe.available &&
              (!effectiveTools?.length || probe.supportsTools);
          } catch {
            nativeChatJobsAvailable = false;
          }
        }
        run = beginChatRun(conversationId, modelName);
        activeChatControls.set(conversationId, {
          runId: run.id,
          controller,
        });
        let providerUsage: ChatTurnUsage | undefined;
        if (nativeChatJobsAvailable) {
          const started = await startDesktopChatJob({
            runId: run.id,
            conversationId,
            baseUrl,
            apiKey,
            model: modelName,
            apiFormat,
            previousResponseId,
            responsesStore,
            messages: messages as Array<Record<string, unknown>>,
            ...(effectiveTools?.length ? { tools: effectiveTools } : {}),
          });
          updateChatRun(run.id, {
            nativeJobId: started.jobId,
            nativeJobProvider: 'desktop',
          });
          const driven = await driveDesktopChatJob({
            jobId: started.jobId,
            conversationId,
            initial: started,
            signal: controller.signal,
            executeTool: resolvedExecuteTool,
            knownToolResults: run.nativeToolResults,
            onToolResults: (results) =>
              updateChatRun(run!.id, {
                nativeToolResults: results,
              }),
            onTrajectoryEvent: (event) =>
              appendTrajectoryEvent(conversationId, event),
          });
          const state = driven.state;
          if (state.responseId) {
            previousResponseId = state.responseId;
            setLastResponseId(conversationId, state.responseId);
            updateChatRun(run.id, {
              providerResponseId: state.responseId,
            });
          }
          if (state.status === 'completed') {
            const content = state.content?.trim() ?? '';
            const estimatedPromptTokens = estimateChatTokens(messages);
            const estimatedCompletionTokens = estimateChatTokens([
              { role: 'assistant', content },
            ]);
            providerUsage = {
              promptTokens:
                state.usage?.promptTokens ?? estimatedPromptTokens,
              completionTokens:
                state.usage?.completionTokens ??
                estimatedCompletionTokens,
              totalTokens:
                state.usage?.totalTokens ??
                estimatedPromptTokens + estimatedCompletionTokens,
              cachedTokens: state.usage?.cachedTokens ?? 0,
            };
            contextUsage =
              createNativeChatUsage(state) ??
              createChatUsage({
                messages,
                systemPrompt: effectiveSystemPrompt,
                completionTokens: providerUsage.completionTokens,
                providerUsage,
              });
            appendTrajectoryEvent(conversationId, {
              kind: 'run',
              type: 'model-response',
              title: '桌面宿主持久响应',
              detail: content.slice(0, 500),
              status: 'success',
            });
            addMessage(conversationId, 'assistant', content);
            updateChatRun(run.id, { nativeToolResults: [] });
            finishChatRun(
              run.id,
              'completed',
              undefined,
              contextUsage,
            );
            return { content, simulated: false };
          }
          if (state.status === 'failed') {
            throw new Error(
              state.error || '桌面 Chat job 执行失败。',
            );
          }
          if (state.status === 'cancelled') {
            finishChatRun(
              run.id,
              'cancelled',
              state.error || '桌面 Chat job 已取消。',
              contextUsage,
            );
            const content = '已停止生成。';
            addMessage(conversationId, 'assistant', content);
            return {
              content,
              simulated: false,
              cancelled: true,
            };
          }
          if (driven.blockedByMissingToolRuntime) {
            throw new Error('桌面 Chat job 等待画布工具运行时。');
          }
          throw new Error('桌面 Chat job 未进入终态。');
        }
        const agentLoopPolicy = getAgentLoopPolicy();
        let content = '';
        let executedTools = 0;
        let consecutiveToolFailures = 0;
        let completionTokens = 0;
        for (
          let round = 0;
          round < agentLoopPolicy.maxToolRounds;
          round += 1
        ) {
          controller.signal.throwIfAborted();
          const useBackground =
            apiFormat === 'responses' &&
            responsesBackground &&
            !effectiveTools?.length;
          let turn = await requestChatTurnWithRetry(
            {
              baseUrl,
              apiKey,
              model: modelName,
              messages,
              tools: effectiveTools,
              apiFormat,
              maxOutputTokens,
              previousResponseId,
              responsesStore,
              background: useBackground,
              stream: !useBackground,
            },
            controller.signal,
            handleDelta,
          );
          if (useBackground) {
            if (!turn.responseId) {
              throw new Error(
                'Responses provider did not return a background response ID.',
              );
            }
            updateChatRun(run.id, {
              providerBackground: true,
              providerResponseId: turn.responseId,
              providerResponseStatus:
                turn.backgroundStatus ?? 'queued',
            });
            const activeControl = activeChatControls.get(conversationId);
            if (activeControl) {
              activeControl.providerBackground = {
                baseUrl,
                apiKey,
                apiFormat,
                responseId: turn.responseId,
              };
            }
            turn = await pollBackgroundChatTurn(
              {
                baseUrl,
                apiKey,
                apiFormat,
                responseId: turn.responseId,
              },
              {
                signal: controller.signal,
                onStatus: (status) =>
                  updateChatRun(run!.id, {
                    providerResponseStatus:
                      status as ChatRun['providerResponseStatus'],
                  }),
              },
            );
            if (
              turn.backgroundStatus === 'failed' ||
              turn.backgroundStatus === 'incomplete' ||
              turn.backgroundStatus === 'cancelled'
            ) {
              throw new Error(
                turn.backgroundError ||
                  `Responses background task ${turn.backgroundStatus}.`,
              );
            }
          }
          if (turn.responseId) {
            previousResponseId = turn.responseId;
            setLastResponseId(conversationId, turn.responseId);
            updateChatRun(run.id, {
              providerResponseId: turn.responseId,
              providerResponseStatus:
                turn.backgroundStatus ?? 'completed',
            });
          }
          providerUsage = turn.usage ?? providerUsage;
          completionTokens +=
            turn.usage?.completionTokens ??
            estimateChatTokens([
              { role: 'assistant', content: turn.content },
              ...turn.toolCalls.map((call) => ({
                role: 'assistant' as const,
                content: call.function.arguments,
              })),
            ]);
          contextUsage = createChatUsage({
            messages,
            systemPrompt: effectiveSystemPrompt,
            completionTokens,
            providerUsage,
          });
          appendTrajectoryEvent(conversationId, {
            kind: 'run',
            type: 'model-response',
            title: '模型响应',
            detail: `${
              turn.toolCalls.length > 0
                ? `请求 ${turn.toolCalls.length} 个工具调用`
                : '返回文本结果'
            }${turn.content.trim() ? `：${turn.content.trim().slice(0, 500)}` : ''}`,
            status: 'success',
          });
          content = turn.content.trim();
          if (turn.toolCalls.length === 0) break;
          messages.push({
            role: 'assistant',
            content,
            tool_calls: turn.toolCalls,
          });
          for (const call of turn.toolCalls) {
            controller.signal.throwIfAborted();
            if (
              call.function.name !== TOOL_RESULT_READER_NAME &&
              !resolvedExecuteTool
            ) {
              messages.push({
                role: 'tool',
                tool_call_id: call.id,
                content: JSON.stringify({ error: 'Tool execution is unavailable.' }),
              });
              continue;
            }
            try {
              appendTrajectoryEvent(conversationId, {
                kind: 'tool',
                type: 'tool-started',
                title: `调用工具 ${call.function.name}`,
                detail: call.function.arguments.slice(0, 2_000),
                status: 'running',
              });
              const result =
                call.function.name === TOOL_RESULT_READER_NAME
                  ? await executeToolResultReader(call)
                  : await resolvedExecuteTool(call);
              executedTools += 1;
              const toolMessage = await toolResultMessageContent({
                conversationId,
                call,
                result,
              });
              messages.push({
                role: 'tool',
                tool_call_id: call.id,
                content: toolMessage.content,
              });
              appendTrajectoryEvent(conversationId, {
                kind: 'tool',
                type: 'tool-completed',
                title: `工具完成 ${call.function.name}`,
                detail: toolMessage.content.slice(0, 2_000),
                status: 'success',
              });
            } catch (toolError) {
              const toolErrorMessage =
                toolError instanceof Error
                  ? toolError.message
                  : String(toolError);
              appendTrajectoryEvent(conversationId, {
                kind: 'tool',
                type: 'tool-failed',
                title: `工具失败 ${call.function.name}`,
                detail: toolErrorMessage.slice(0, 2_000),
                status: 'error',
              });
              consecutiveToolFailures += 1;
              messages.push({
                role: 'tool',
                tool_call_id: call.id,
                content: JSON.stringify({
                  error: toolErrorMessage,
                }),
              });
              if (
                consecutiveToolFailures >=
                agentLoopPolicy.maxConsecutiveToolFailures
              ) {
                break;
              }
              continue;
            }
            consecutiveToolFailures = 0;
          }
          if (
            consecutiveToolFailures >=
            agentLoopPolicy.maxConsecutiveToolFailures
          ) {
            break;
          }
        }
        if (!content.trim() && executedTools > 0) {
          content = `已完成 ${executedTools} 个画布操作。`;
        }
        if (!content.trim()) {
          throw new Error('模型没有返回文本或工具调用。');
        }
        if (streamingMessageId) {
          updateMessage(
            conversationId,
            streamingMessageId,
            streamedContent.trim() || content,
          );
        } else {
          addMessage(conversationId, 'assistant', content);
        }
        finishChatRun(run.id, 'completed', undefined, contextUsage);
        return { content, simulated: false };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const cancelled =
          controller.signal.aborted ||
          (error instanceof Error && error.name === 'AbortError');
        if (cancelled) {
          if (run) {
            finishChatRun(
              run.id,
              'cancelled',
              '用户停止了生成。',
              contextUsage,
            );
          }
          const content = '已停止生成。';
          addMessage(conversationId, 'assistant', content);
          return { content, simulated: false, cancelled: true };
        }
        if (run) finishChatRun(run.id, 'failed', message, contextUsage);
        addMessage(conversationId, 'assistant', `模型请求失败：${message}`);
        pushToast(message, 'error', '模型请求失败');
        return { content: message, simulated: false, error: message };
      } finally {
        if (
          activeChatControls.get(conversationId)?.controller === controller
        ) {
          activeChatControls.delete(conversationId);
        }
      }
    },
    [
      addMessage,
      beginChatRun,
      finishChatRun,
      updateChatRun,
      appendTrajectoryEvent,
      updateMessage,
      pushToast,
      setContextCheckpoint,
      setLastResponseId,
    ],
  );
}

