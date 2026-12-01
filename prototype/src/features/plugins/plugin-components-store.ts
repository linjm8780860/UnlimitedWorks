'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PluginComponentDescriptor } from '@/lib/types';

type PluginComponentsState = {
  enabled: Record<string, Record<string, boolean>>;
  setComponentEnabled: (
    pluginId: string,
    componentId: string,
    enabled: boolean,
  ) => void;
  clearPluginComponents: (pluginId: string) => void;
};

export const usePluginComponentsStore = create<PluginComponentsState>()(
  persist(
    (set) => ({
      enabled: {},
      setComponentEnabled: (pluginId, componentId, enabled) =>
        set((state) => ({
          enabled: {
            ...state.enabled,
            [pluginId]: {
              ...(state.enabled[pluginId] ?? {}),
              [componentId]: enabled,
            },
          },
        })),
      clearPluginComponents: (pluginId) =>
        set((state) => {
          const enabled = { ...state.enabled };
          delete enabled[pluginId];
          return { enabled };
        }),
    }),
    {
      name: 'uw-next-plugin-components-domain',
      version: 1,
      partialize: (state) => ({ enabled: state.enabled }),
    },
  ),
);

export function isPluginComponentEnabled(
  pluginId: string,
  component: PluginComponentDescriptor,
) {
  return (
    usePluginComponentsStore.getState().enabled[pluginId]?.[component.id] ??
    component.defaultEnabled !== false
  );
}
