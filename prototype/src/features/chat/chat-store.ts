'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';
import type {
  AccessMode,
  AgentMode,
  ChatContextCheckpoint,
  ChatMessage,
  ChatRun,
  ChatTrajectoryEvent,
  ChatUsage,
  Conversation,
  ReasoningLevel,
  ToolApprovalMode,
} from '@/lib/types';
import { migrateLegacyChatStore } from '@/features/shared/legacy-migration';

migrateLegacyChatStore();

type ChatState = {
  conversations: Conversation[];
  activeConversationId: string | null;
  agentMode: AgentMode;
  accessMode: AccessMode;
  reasoning: ReasoningLevel;
  selectedModel: string;
  toolApprovalMode: ToolApprovalMode;
  defaultAgentPresetId: string | null;
  runs: Record<string, ChatRun>;
  setActiveConversationId: (id: string | null) => void;
  createConversation: (title?: string, projectId?: string) => Conversation;
  branchConversation: (
    sourceConversationId: string,
    throughMessageId?: string,
  ) => Conversation | null;
  createSubagentConversation: (
    parentConversationId: string,
    title: string,
    userContent: string,
    assistantContent: string,
    model: string,
  ) => Conversation | null;
  updateConversation: (id: string, patch: Partial<Conversation>) => void;
  removeConversation: (id: string) => void;
  addMessage: (
    conversationId: string,
    role: ChatMessage['role'],
    content: string,
  ) => ChatMessage;
  updateMessage: (
    conversationId: string,
    messageId: string,
    content: string,
  ) => void;
  appendTrajectoryEvent: (
    conversationId: string,
    event: Omit<ChatTrajectoryEvent, 'id' | 'createdAt'>,
  ) => void;
  mergeTrajectoryEvents: (
    conversationId: string,
    events: ChatTrajectoryEvent[],
  ) => void;
  setContextCheckpoint: (
    conversationId: string,
    checkpoint: ChatContextCheckpoint | undefined,
  ) => void;
  setLastResponseId: (
    conversationId: string,
    responseId: string | undefined,
  ) => void;
  beginChatRun: (
    conversationId: string,
    modelName: string,
  ) => ChatRun;
  finishChatRun: (
    runId: string,
    status: ChatRun['status'],
    error?: string,
    usage?: ChatUsage,
  ) => void;
  updateChatRun: (runId: string, patch: Partial<ChatRun>) => void;
  removeChatRun: (runId: string) => void;
  recoverInterruptedChatRuns: () => number;
  setAgentMode: (mode: AgentMode) => void;
  setAccessMode: (mode: AccessMode) => void;
  setReasoning: (level: ReasoningLevel) => void;
  setSelectedModel: (model: string) => void;
  setToolApprovalMode: (mode: ToolApprovalMode) => void;
  setDefaultAgentPresetId: (id: string | null) => void;
};

const MAX_TRAJECTORY_EVENTS = 200;

function appendTrajectory(
  conversation: Conversation,
  events: ChatTrajectoryEvent[],
) {
  return [...(conversation.trajectory ?? []), ...events].slice(
    -MAX_TRAJECTORY_EVENTS,
  );
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeConversationId: null,
      agentMode: 'standard',
      accessMode: 'view',
      reasoning: 'medium',
      selectedModel: 'DeepSeek Flash',
      toolApprovalMode: 'ask',
      defaultAgentPresetId: null,
      runs: {},
      setActiveConversationId: (activeConversationId) => set({ activeConversationId }),
      createConversation: (title = '新对话', projectId) => {
        const now = Date.now();
        const conversation: Conversation = {
          id: createId('conversation'),
          title,
          projectId,
          agentPresetId: get().defaultAgentPresetId ?? undefined,
          agentMode: get().agentMode,
          messages: [],
          trajectory: [],
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          activeConversationId: conversation.id,
        }));
        return conversation;
      },
      branchConversation: (sourceConversationId, throughMessageId) => {
        const source = get().conversations.find(
          (item) => item.id === sourceConversationId,
        );
        if (!source) return null;
        const messageIndex = throughMessageId
          ? source.messages.findIndex((message) => message.id === throughMessageId)
          : source.messages.length - 1;
        const messages =
          messageIndex >= 0
            ? structuredClone(source.messages.slice(0, messageIndex + 1))
            : [];
        const now = Date.now();
        const conversation: Conversation = {
          id: createId('conversation'),
          title: `${source.title} · 分支`,
          projectId: source.projectId,
          agentPresetId: source.agentPresetId,
          agentMode: source.agentMode,
          messages,
          trajectory: structuredClone(source.trajectory ?? []),
          contextUsage: source.contextUsage,
          contextRefs: structuredClone(source.contextRefs ?? []),
          parentConversationId: source.id,
          origin: 'branch',
          branchFromMessageId:
            throughMessageId ?? messages[messages.length - 1]?.id,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          activeConversationId: conversation.id,
        }));
        return conversation;
      },
      createSubagentConversation: (
        parentConversationId,
        title,
        userContent,
        assistantContent,
        model,
      ) => {
        const parent = get().conversations.find(
          (conversation) => conversation.id === parentConversationId,
        );
        if (!parent) return null;
        const now = Date.now();
        const conversation: Conversation = {
          id: createId('conversation'),
          title,
          projectId: parent.projectId,
          parentConversationId,
          origin: 'subagent',
          subagentModel: model,
          messages: [
            {
              id: createId('message'),
              role: 'user',
              content: userContent,
              createdAt: now,
            },
            {
              id: createId('message'),
              role: 'assistant',
              content: assistantContent,
              createdAt: now,
            },
          ],
          trajectory: [
            {
              id: createId('trajectory'),
              kind: 'message',
              type: 'message-user',
              title: '子智能体任务',
              detail: userContent.slice(0, 2_000),
              createdAt: now,
            },
            {
              id: createId('trajectory'),
              kind: 'message',
              type: 'message-assistant',
              title: '子智能体结果',
              detail: assistantContent.slice(0, 2_000),
              status: 'success',
              createdAt: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          conversations: [conversation, ...state.conversations],
        }));
        return conversation;
      },
      updateConversation: (id, patch) =>
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item,
          ),
        })),
      removeConversation: (id) =>
        set((state) => ({
          conversations: state.conversations.filter((item) => item.id !== id),
          activeConversationId:
            state.activeConversationId === id ? null : state.activeConversationId,
          runs: Object.fromEntries(
            Object.entries(state.runs).filter(
              ([, run]) => run.conversationId !== id,
            ),
          ),
        })),
      addMessage: (conversationId, role, content) => {
        const now = Date.now();
        const message: ChatMessage = {
          id: createId('message'),
          role,
          content,
          createdAt: now,
        };
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  messages: [...item.messages, message],
                  trajectory: appendTrajectory(item, [
                    {
                      id: createId('trajectory'),
                      kind: 'message',
                      type: `message-${role}`,
                      title: role === 'user' ? '用户消息' : '助手回复',
                      detail: content.slice(0, 2_000),
                      status: 'success',
                      createdAt: now,
                    },
                  ]),
                  updatedAt: now,
                }
              : item,
          ),
        }));
        return message;
      },
      updateMessage: (conversationId, messageId, content) =>
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages: conversation.messages.map((message) =>
                    message.id === messageId
                      ? { ...message, content }
                      : message,
                  ),
                  updatedAt: Date.now(),
                }
              : conversation,
          ),
        })),
      appendTrajectoryEvent: (conversationId, event) =>
        set((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  trajectory: appendTrajectory(conversation, [
                    {
                      ...event,
                      id: createId('trajectory'),
                      createdAt: Date.now(),
                    },
                  ]),
                  updatedAt: Date.now(),
                }
              : conversation,
          ),
        })),
      mergeTrajectoryEvents: (conversationId, events) =>
        set((state) => ({
          conversations: state.conversations.map((conversation) => {
            if (conversation.id !== conversationId || events.length === 0) {
              return conversation;
            }
            const byId = new Map(
              (conversation.trajectory ?? []).map((event) => [
                event.id,
                event,
              ]),
            );
            for (const event of events) byId.set(event.id, event);
            return {
              ...conversation,
              trajectory: Array.from(byId.values())
                .sort((left, right) => left.createdAt - right.createdAt)
                .slice(-MAX_TRAJECTORY_EVENTS),
              updatedAt: Date.now(),
            };
          }),
        })),
      setContextCheckpoint: (conversationId, checkpoint) =>
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  contextCheckpoint: checkpoint,
                  updatedAt: Date.now(),
                }
              : item,
          ),
        })),
      setLastResponseId: (conversationId, lastResponseId) =>
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  ...(lastResponseId
                    ? { lastResponseId }
                    : { lastResponseId: undefined }),
                  updatedAt: Date.now(),
                }
              : item,
          ),
        })),
      beginChatRun: (conversationId, modelName) => {
        const run: ChatRun = {
          id: createId('chat-run'),
          conversationId,
          status: 'running',
          modelName,
          startedAt: Date.now(),
        };
        set((state) => ({
          runs: Object.fromEntries(
            [...Object.entries(state.runs), [run.id, run]].slice(-50),
          ),
          conversations: state.conversations.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  trajectory: appendTrajectory(conversation, [
                    {
                      id: createId('trajectory'),
                      kind: 'run',
                      type: 'run-started',
                      title: '开始运行',
                      detail: `模型：${modelName}`,
                      status: 'running',
                      createdAt: run.startedAt,
                    },
                  ]),
                  updatedAt: run.startedAt,
                }
              : conversation,
          ),
        }));
        return run;
      },
      finishChatRun: (runId, status, error, usage) =>
        set((state) => {
          const run = state.runs[runId];
          if (!run) return state;
          return {
            runs: {
              ...state.runs,
              [runId]: {
                ...run,
                status,
                finishedAt: Date.now(),
                ...(error ? { error } : {}),
                ...(usage ? { usage } : {}),
              },
            },
            conversations: state.conversations.map((conversation) =>
              conversation.id === run.conversationId
                ? {
                    ...conversation,
                    trajectory: appendTrajectory(conversation, [
                      {
                        id: createId('trajectory'),
                        kind: 'run',
                        type: `run-${status}`,
                        title:
                          status === 'completed'
                            ? '运行完成'
                            : status === 'cancelled'
                              ? '运行已取消'
                              : '运行失败',
                        detail: error,
                        status:
                          status === 'completed'
                            ? 'success'
                            : status === 'cancelled'
                              ? 'warning'
                              : 'error',
                        createdAt: Date.now(),
                      },
                    ]),
                    ...(usage ? { contextUsage: usage } : {}),
                    updatedAt: Date.now(),
                  }
                : conversation,
            ),
          };
        }),
      updateChatRun: (runId, patch) =>
        set((state) => {
          const run = state.runs[runId];
          if (!run) return state;
          return {
            runs: {
              ...state.runs,
              [runId]: {
                ...run,
                ...patch,
                id: run.id,
                conversationId: run.conversationId,
              },
            },
          };
        }),
      removeChatRun: (runId) =>
        set((state) => ({
          runs: Object.fromEntries(
            Object.entries(state.runs).filter(([id]) => id !== runId),
          ),
        })),
      recoverInterruptedChatRuns: () => {
        const interrupted = Object.values(get().runs).filter(
          (run) =>
            run.status === 'running' &&
            !run.nativeJobId &&
            !(run.providerBackground && run.providerResponseId),
        );
        if (interrupted.length === 0) return 0;
        const interruptedIds = new Set(interrupted.map((run) => run.id));
        const messageByConversation = new Map<string, ChatMessage>();
        const now = Date.now();
        interrupted.forEach((run) => {
          if (messageByConversation.has(run.conversationId)) return;
          messageByConversation.set(run.conversationId, {
            id: createId('message'),
            role: 'assistant',
            content:
              '上次生成在应用关闭或刷新时中断。可以重新发送上一条消息继续。',
            createdAt: now,
          });
        });
        set((state) => ({
          runs: Object.fromEntries(
            Object.entries(state.runs).map(([id, run]) =>
              interruptedIds.has(id)
                ? [
                    id,
                    {
                      ...run,
                      status: 'interrupted',
                      finishedAt: now,
                      error: 'Application runtime interrupted the request.',
                    },
                  ]
                : [id, run],
            ),
          ),
          conversations: state.conversations.map((conversation) => {
            const message = messageByConversation.get(conversation.id);
            return message
              ? {
                  ...conversation,
                  messages: [...conversation.messages, message],
                  trajectory: appendTrajectory(conversation, [
                    {
                      id: createId('trajectory'),
                      kind: 'message',
                      type: 'message-assistant',
                      title: '中断恢复',
                      detail: message.content,
                      status: 'warning',
                      createdAt: message.createdAt,
                    },
                    {
                      id: createId('trajectory'),
                      kind: 'run',
                      type: 'run-interrupted',
                      title: '运行已中断',
                      status: 'warning',
                      createdAt: now,
                    },
                  ]),
                  updatedAt: now,
                }
              : conversation;
          }),
        }));
        return interrupted.length;
      },
      setAgentMode: (agentMode) =>
        set((state) => ({
          agentMode,
          conversations: state.conversations.map((conversation) =>
            conversation.id === state.activeConversationId &&
            conversation.messages.length === 0
              ? { ...conversation, agentMode }
              : conversation,
          ),
        })),
      setAccessMode: (accessMode) => set({ accessMode }),
      setReasoning: (reasoning) => set({ reasoning }),
      setSelectedModel: (selectedModel) => set({ selectedModel }),
      setToolApprovalMode: (toolApprovalMode) => set({ toolApprovalMode }),
      setDefaultAgentPresetId: (defaultAgentPresetId) =>
        set((state) => ({
          defaultAgentPresetId,
          conversations: state.conversations.map((conversation) =>
            conversation.id === state.activeConversationId &&
            conversation.messages.length === 0
              ? {
                  ...conversation,
                  agentPresetId: defaultAgentPresetId ?? undefined,
                }
              : conversation,
          ),
        })),
    }),
    {
      name: 'uw-next-chat-domain',
      version: 2,
      partialize: (state) => ({
        conversations: state.conversations,
        activeConversationId: state.activeConversationId,
        agentMode: state.agentMode,
        accessMode: state.accessMode,
        reasoning: state.reasoning,
        selectedModel: state.selectedModel,
        toolApprovalMode: state.toolApprovalMode,
        defaultAgentPresetId: state.defaultAgentPresetId,
        runs: state.runs,
      }),
    },
  ),
);

export function getActiveConversation(state: ChatState) {
  return state.conversations.find((item) => item.id === state.activeConversationId);
}

