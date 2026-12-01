'use client';

import { create } from 'zustand';
import type { Plugin } from '@/lib/types';

type PluginPreviewState = {
  preview:
    | {
        conversationId: string;
        plugin: Plugin;
        startedAt: number;
      }
    | null;
  startPreview: (conversationId: string, plugin: Plugin) => void;
  stopPreview: () => void;
  clearForConversation: (conversationId: string | null) => void;
};

export const usePluginPreviewStore = create<PluginPreviewState>()((set) => ({
  preview: null,
  startPreview: (conversationId, plugin) =>
    set({ preview: { conversationId, plugin, startedAt: Date.now() } }),
  stopPreview: () => set({ preview: null }),
  clearForConversation: (conversationId) =>
    set((state) =>
      state.preview && state.preview.conversationId !== conversationId
        ? { preview: null }
        : state,
    ),
}));
