import type { ChatToolCall } from '@/lib/api';

export type ChatToolExecutor = (
  call: ChatToolCall,
) => Promise<unknown> | unknown;

const executors = new Map<string, ChatToolExecutor>();

export function registerChatToolExecutor(
  conversationId: string,
  executor: ChatToolExecutor,
) {
  const normalizedConversationId = conversationId.trim();
  if (!normalizedConversationId) {
    throw new Error('A conversation ID is required to register a tool executor.');
  }
  executors.set(normalizedConversationId, executor);
  return () => {
    if (executors.get(normalizedConversationId) === executor) {
      executors.delete(normalizedConversationId);
    }
  };
}

export function getChatToolExecutor(conversationId: string) {
  return executors.get(conversationId);
}
