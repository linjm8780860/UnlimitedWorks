'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Plugin } from '@/lib/types';

type PluginSettingsState = {
  values: Record<string, Record<string, string | number | boolean>>;
  setSetting: (
    pluginId: string,
    settingId: string,
    value: string | number | boolean,
  ) => void;
  clearPluginSettings: (pluginId: string) => void;
};

export const usePluginSettingsStore = create<PluginSettingsState>()(
  persist(
    (set) => ({
      values: {},
      setSetting: (pluginId, settingId, value) =>
        set((state) => ({
          values: {
            ...state.values,
            [pluginId]: {
              ...(state.values[pluginId] ?? {}),
              [settingId]: value,
            },
          },
        })),
      clearPluginSettings: (pluginId) =>
        set((state) => {
          const values = { ...state.values };
          delete values[pluginId];
          return { values };
        }),
    }),
    {
      name: 'uw-next-plugin-settings-domain',
      version: 1,
      partialize: (state) => ({ values: state.values }),
    },
  ),
);

export function getPluginSettingsSnapshot(plugin: Plugin) {
  const stored = usePluginSettingsStore.getState().values[plugin.id] ?? {};
  return Object.fromEntries(
    (plugin.settings ?? []).map((setting) => [
      setting.id,
      stored[setting.id] ?? setting.defaultValue,
    ]),
  );
}
