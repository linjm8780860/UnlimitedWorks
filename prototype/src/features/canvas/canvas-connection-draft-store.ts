'use client';

import { create } from 'zustand';

export type CanvasConnectionDraft = {
  sourceId: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
};

type CanvasConnectionDraftState = {
  draft: CanvasConnectionDraft | null;
  setDraft: (draft: CanvasConnectionDraft) => void;
  clear: () => void;
};

export const useCanvasConnectionDraftStore =
  create<CanvasConnectionDraftState>((set) => ({
    draft: null,
    setDraft: (draft) => set({ draft }),
    clear: () => set({ draft: null }),
  }));
