'use client';

import { create } from 'zustand';
import type { PluginDependencyStatus } from './plugin-dependencies';
import { loadPluginDependencyStatuses } from './plugin-dependency-service';

type PluginDependencyState = {
  statuses: Record<string, PluginDependencyStatus>;
  refresh: () => Promise<void>;
};

export const usePluginDependencyStore = create<PluginDependencyState>()(
  (set, get) => ({
    statuses: {},
    refresh: async () => {
      const current = get().statuses;
      const checking = Object.fromEntries(
        Object.keys(current).map((pluginId) => [
          pluginId,
          { ...current[pluginId], state: 'checking' as const },
        ]),
      );
      set({ statuses: checking });
      try {
        const results = await loadPluginDependencyStatuses();
        set({
          statuses: Object.fromEntries(
            results.map((status) => [
              status.pluginId,
              status,
            ]),
          ),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        set((state) => ({
          statuses: Object.fromEntries(
            Object.entries(state.statuses).map(([pluginId, status]) => [
              pluginId,
              {
                ...status,
                state: 'error' as const,
                error: message,
                checkedAt: Date.now(),
              },
            ]),
          ),
        }));
      }
    },
  }),
);
