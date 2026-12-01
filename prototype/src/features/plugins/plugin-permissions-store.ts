'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Plugin, PluginCapability } from '@/lib/types';

type PluginPermissionsState = {
  grants: Record<string, PluginCapability[]>;
  grantCapabilities: (
    pluginId: string,
    capabilities: PluginCapability[],
  ) => void;
  revokeCapability: (
    pluginId: string,
    capability: PluginCapability,
  ) => void;
  clearPluginGrants: (pluginId: string) => void;
};

export const usePluginPermissionsStore = create<PluginPermissionsState>()(
  persist(
    (set) => ({
      grants: {},
      grantCapabilities: (pluginId, capabilities) =>
        set((state) => ({
          grants: {
            ...state.grants,
            [pluginId]: Array.from(
              new Set([...(state.grants[pluginId] ?? []), ...capabilities]),
            ),
          },
        })),
      revokeCapability: (pluginId, capability) =>
        set((state) => {
          const next = (state.grants[pluginId] ?? []).filter(
            (item) => item !== capability,
          );
          return {
            grants: {
              ...state.grants,
              [pluginId]: next,
            },
          };
        }),
      clearPluginGrants: (pluginId) =>
        set((state) => {
          const grants = { ...state.grants };
          delete grants[pluginId];
          return { grants };
        }),
    }),
    {
      name: 'uw-next-plugin-permissions-domain',
      version: 1,
      partialize: (state) => ({ grants: state.grants }),
    },
  ),
);

export function getGrantedPluginCapabilities(pluginId: string) {
  return usePluginPermissionsStore.getState().grants[pluginId] ?? [];
}

export function getMissingPluginCapabilities(plugin: Plugin) {
  const granted = new Set(getGrantedPluginCapabilities(plugin.id));
  return (plugin.capabilities ?? []).filter(
    (capability) => !granted.has(capability),
  );
}

export function hasAllPluginCapabilities(plugin: Plugin) {
  return getMissingPluginCapabilities(plugin).length === 0;
}
