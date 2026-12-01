'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';

export type HomeChatHandoff = {
  id: string;
  projectId: string;
  conversationId: string;
  prompt: string;
  phase: 'queued' | 'sending';
  createdAt: number;
};

type HomeChatHandoffState = {
  pending: HomeChatHandoff | null;
  queue: (input: {
    projectId: string;
    conversationId: string;
    prompt: string;
  }) => HomeChatHandoff;
  claim: (id: string) => boolean;
  complete: (id: string) => void;
};

export const useHomeChatHandoffStore = create<HomeChatHandoffState>()(
  persist(
    (set, get) => ({
      pending: null,
      queue: ({ projectId, conversationId, prompt }) => {
        const handoff: HomeChatHandoff = {
          id: createId('home-chat'),
          projectId,
          conversationId,
          prompt,
          phase: 'queued',
          createdAt: Date.now(),
        };
        set({ pending: handoff });
        return handoff;
      },
      claim: (id) => {
        const pending = get().pending;
        if (!pending || pending.id !== id || pending.phase !== 'queued') {
          return false;
        }
        set({ pending: { ...pending, phase: 'sending' } });
        return true;
      },
      complete: (id) => {
        if (get().pending?.id === id) set({ pending: null });
      },
    }),
    {
      name: 'uw-next-home-chat-handoff-domain',
      version: 1,
      partialize: (state) => ({ pending: state.pending }),
    },
  ),
);
