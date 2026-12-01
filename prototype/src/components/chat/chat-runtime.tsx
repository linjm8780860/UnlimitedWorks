'use client';

import { useEffect, useRef } from 'react';
import { useChatStore } from '@/features/chat/chat-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import {
  createChatUsage,
  createNativeChatUsage,
  hasActiveChatRun,
  pollBackgroundChatTurn,
  resolveChatRuntimeConfig,
} from '@/features/chat/chat-service';
import { driveDesktopChatJob } from '@/features/chat/desktop-chat-job-driver';
import { resolveConversationToolExecutor } from '@/features/chat/desktop-canvas-tool-executor';
import {
  appendDesktopChatEvents,
  detectDesktopBridge,
  listDesktopChatEvents,
} from '@/platform/desktop-bridge';

export function ChatRuntime() {
  const recoverInterruptedChatRuns = useChatStore(
    (state) => state.recoverInterruptedChatRuns,
  );
  const conversations = useChatStore((state) => state.conversations);
  const mergeTrajectoryEvents = useChatStore(
    (state) => state.mergeTrajectoryEvents,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const recoveredRef = useRef(false);
  const hydratedHostConversationIdsRef = useRef(new Set<string>());
  const mirroredHostEventIdsRef = useRef(new Set<string>());
  const hostEventSyncRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (recoveredRef.current) return;
    recoveredRef.current = true;
    const count = recoverInterruptedChatRuns();
    if (count > 0) {
      recordRuntimeLog('WARN', 'chat-runtime', 'Recovered interrupted chat runs', {
        count,
      });
      pushToast(
        `已恢复 ${count} 个中断的会话请求。`,
        'default',
        '会话恢复',
      );
    }

    let stopped = false;
    let polling = false;
    const pollNativeJobs = async () => {
      if (stopped || polling) return;
      polling = true;
      try {
        const store = useChatStore.getState();
        const nativeRuns = Object.values(store.runs).filter(
          (run) =>
            run.status === 'running' &&
            run.nativeJobId &&
            !hasActiveChatRun(run.conversationId),
        );
        const providerBackgroundRuns = Object.values(store.runs).filter(
          (run) =>
            run.status === 'running' &&
            run.providerBackground &&
            run.providerResponseId &&
            !hasActiveChatRun(run.conversationId),
        );
        if (nativeRuns.length === 0 && providerBackgroundRuns.length === 0) {
          return;
        }
        for (const run of providerBackgroundRuns) {
          try {
            const config = resolveChatRuntimeConfig(run.modelName);
            const controller = new AbortController();
            const turn = await pollBackgroundChatTurn(
              {
                baseUrl: config.baseUrl,
                apiKey: config.apiKey,
                apiFormat: config.apiFormat,
                responseId: run.providerResponseId!,
              },
              {
                signal: controller.signal,
                onStatus: (status) =>
                  store.updateChatRun(run.id, {
                    providerResponseStatus:
                      status as typeof run.providerResponseStatus,
                  }),
              },
            );
            if (turn.backgroundStatus === 'completed') {
              if (turn.responseId) {
                store.setLastResponseId(
                  run.conversationId,
                  turn.responseId,
                );
              }
              const content = turn.content.trim();
              if (!content) {
                store.finishChatRun(
                  run.id,
                  'failed',
                  'Provider background response completed without text.',
                );
                continue;
              }
              const conversation = store.conversations.find(
                (item) => item.id === run.conversationId,
              );
              const messages = (conversation?.messages ?? []).map(
                (message) => ({
                  role: message.role,
                  content: message.content,
                }),
              );
              const usage = createChatUsage({
                messages,
                systemPrompt: '',
                completionTokens:
                  turn.usage?.completionTokens ?? 0,
                providerUsage: turn.usage,
              });
              store.appendTrajectoryEvent(run.conversationId, {
                kind: 'run',
                type: 'model-response',
                title: 'Provider 后台响应',
                detail: content.slice(0, 500),
                status: 'success',
              });
              store.addMessage(
                run.conversationId,
                'assistant',
                content,
              );
              store.finishChatRun(
                run.id,
                'completed',
                undefined,
                usage,
              );
            } else if (
              turn.backgroundStatus === 'failed' ||
              turn.backgroundStatus === 'incomplete' ||
              turn.backgroundStatus === 'cancelled'
            ) {
              store.finishChatRun(
                run.id,
                turn.backgroundStatus === 'cancelled'
                  ? 'cancelled'
                  : 'failed',
                turn.backgroundError ||
                  `Provider background response ${turn.backgroundStatus}.`,
              );
            }
          } catch (error) {
            recordRuntimeLog(
              'WARN',
              'chat-runtime',
              'Provider background response recovery failed',
              {
                runId: run.id,
                responseId: run.providerResponseId,
                error:
                  error instanceof Error ? error.message : String(error),
              },
            );
          }
        }
        for (const run of nativeRuns) {
          try {
            const conversation = store.conversations.find(
              (item) => item.id === run.conversationId,
            );
            const execution = await driveDesktopChatJob({
              jobId: run.nativeJobId!,
              conversationId: run.conversationId,
              executeTool: resolveConversationToolExecutor(
                run.conversationId,
                {
                  allowDesktopHost:
                    window.location.pathname !== '/canvas',
                  projectId: conversation?.projectId,
                },
              ),
              knownToolResults: run.nativeToolResults,
              onToolResults: (results) =>
                store.updateChatRun(run.id, {
                  nativeToolResults: results,
                }),
              onTrajectoryEvent: (event) =>
                store.appendTrajectoryEvent(run.conversationId, event),
            });
            if (execution.blockedByMissingToolRuntime) {
              continue;
            }
            const job = execution.state;
            if (job.responseId) {
              store.setLastResponseId(
                run.conversationId,
                job.responseId,
              );
              store.updateChatRun(run.id, {
                providerResponseId: job.responseId,
              });
            }
            if (job.status === 'completed' && job.content?.trim()) {
              store.appendTrajectoryEvent(run.conversationId, {
                kind: 'run',
                type: 'model-response',
                title: '桌面宿主持久响应',
                detail: job.content.trim().slice(0, 500),
                status: 'success',
              });
              store.addMessage(
                run.conversationId,
                'assistant',
                job.content.trim(),
              );
              store.updateChatRun(run.id, { nativeToolResults: [] });
              store.finishChatRun(
                run.id,
                'completed',
                undefined,
                createNativeChatUsage(job),
              );
            } else if (job.status === 'failed') {
              store.finishChatRun(
                run.id,
                'failed',
                job.error || 'Desktop Chat job failed.',
              );
            } else if (job.status === 'cancelled') {
              store.finishChatRun(
                run.id,
                'cancelled',
                job.error || 'Desktop Chat job cancelled.',
              );
            }
          } catch (error) {
            recordRuntimeLog(
              'WARN',
              'chat-runtime',
              'Desktop Chat job recovery failed',
              {
                runId: run.id,
                nativeJobId: run.nativeJobId,
                error: error instanceof Error ? error.message : String(error),
              },
            );
          }
        }
      } finally {
        polling = false;
      }
    };
    void pollNativeJobs();
    const timer = window.setInterval(() => void pollNativeJobs(), 2_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [pushToast, recoverInterruptedChatRuns]);

  useEffect(() => {
    const bridge = detectDesktopBridge();
    if (!bridge.capabilities.nativeChatJobs) return;
    const sync = async () => {
      for (const conversation of conversations) {
        if (hydratedHostConversationIdsRef.current.has(conversation.id)) {
          continue;
        }
        hydratedHostConversationIdsRef.current.add(conversation.id);
        const events = await listDesktopChatEvents(conversation.id);
        if (events.length === 0) continue;
        events.forEach((event) =>
          mirroredHostEventIdsRef.current.add(event.id),
        );
        mergeTrajectoryEvents(conversation.id, events);
      }
      for (const conversation of conversations) {
        const pending = (conversation.trajectory ?? []).filter(
          (event) =>
            !mirroredHostEventIdsRef.current.has(event.id),
        );
        if (pending.length === 0) continue;
        for (let offset = 0; offset < pending.length; offset += 200) {
          const batch = pending.slice(offset, offset + 200);
          await appendDesktopChatEvents(conversation.id, batch);
          batch.forEach((event) =>
            mirroredHostEventIdsRef.current.add(event.id),
          );
        }
      }
    };
    hostEventSyncRef.current = (
      hostEventSyncRef.current ?? Promise.resolve()
    )
      .then(sync)
      .catch((error) => {
        recordRuntimeLog(
          'WARN',
          'chat-runtime',
          'Host Chat event synchronization failed',
          {
            error:
              error instanceof Error ? error.message : String(error),
          },
        );
      });
  }, [conversations, mergeTrajectoryEvents]);

  return null;
}
