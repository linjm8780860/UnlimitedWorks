'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type ShortcutState = {
  overrides: Record<string, string[]>;
  setShortcut: (actionId: string, keys: string[]) => void;
  resetShortcut: (actionId: string) => void;
  resetAll: () => void;
};

export const useShortcutStore = create<ShortcutState>()(
  persist(
    (set) => ({
      overrides: {},
      setShortcut: (actionId, keys) =>
        set((state) => ({
          overrides: { ...state.overrides, [actionId]: keys },
        })),
      resetShortcut: (actionId) =>
        set((state) => {
          const overrides = { ...state.overrides };
          delete overrides[actionId];
          return { overrides };
        }),
      resetAll: () => set({ overrides: {} }),
    }),
    {
      name: 'uw-next-shortcuts-domain',
      version: 2,
      partialize: (state) => ({ overrides: state.overrides }),
    },
  ),
);
