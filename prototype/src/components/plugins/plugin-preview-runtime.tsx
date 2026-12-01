'use client';

import { useEffect } from 'react';
import { useChatStore } from '@/features/chat/chat-store';
import { usePluginPreviewStore } from '@/features/plugins/plugin-preview-store';

export function PluginPreviewRuntime() {
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const clearForConversation = usePluginPreviewStore(
    (state) => state.clearForConversation,
  );

  useEffect(() => {
    clearForConversation(activeConversationId);
  }, [activeConversationId, clearForConversation]);

  return null;
}
