'use client';

import { create } from 'zustand';
import { createId } from '@/lib/id';

export type RuntimeLogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export type RuntimeLogEntry = {
  id: string;
  at: number;
  level: RuntimeLogLevel;
  tag: string;
  message: string;
  data?: unknown;
};

type RuntimeLogState = {
  entries: RuntimeLogEntry[];
  add: (
    level: RuntimeLogLevel,
    tag: string,
    message: string,
    data?: unknown,
  ) => void;
  clear: () => void;
};

export const useRuntimeLogStore = create<RuntimeLogState>((set) => ({
  entries: [],
  add: (level, tag, message, data) =>
    set((state) => ({
      entries: [
        ...state.entries,
        {
          id: createId('log'),
          at: Date.now(),
          level,
          tag,
          message,
          ...(data === undefined ? {} : { data }),
        },
      ].slice(-500),
    })),
  clear: () => set({ entries: [] }),
}));

export function recordRuntimeLog(
  level: RuntimeLogLevel,
  tag: string,
  message: string,
  data?: unknown,
) {
  useRuntimeLogStore.getState().add(level, tag, message, data);
}
