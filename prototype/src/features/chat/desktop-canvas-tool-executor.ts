import type { ChatToolCall } from '@/lib/api';
import type { ChatToolExecutor } from './chat-tool-executor-registry';
import { getChatToolExecutor } from './chat-tool-executor-registry';
import {
  detectDesktopBridge,
  executeDesktopCanvasTool,
} from '@/platform/desktop-bridge';

export function resolveConversationToolExecutor(
  conversationId: string,
  options: { allowDesktopHost?: boolean; projectId?: string } = {},
): ChatToolExecutor | undefined {
  const localExecutor = getChatToolExecutor(conversationId);
  if (localExecutor) return localExecutor;
  if (options.allowDesktopHost === false) return undefined;
  if (!detectDesktopBridge().capabilities.nativeCanvasTools) return undefined;
  return async (call: ChatToolCall) => {
    const result = await executeDesktopCanvasTool({
      conversationId,
      projectId: options.projectId,
      call,
    });
    if (!result) {
      throw new Error('Desktop Canvas tool runtime is unavailable.');
    }
    if (!result.ok) throw new Error(result.error);
    return result.result;
  };
}
