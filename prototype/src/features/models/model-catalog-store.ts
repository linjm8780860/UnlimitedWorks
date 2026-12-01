'use client';

import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  buildChatModels,
  buildChatProviders,
  modelCatalog,
  type ModelConfig,
} from '@/lib/catalog';
import type { ApiChannelId } from '@/lib/types';

type ModelCatalogState = {
  discoveredModels: ModelConfig[];
  customModels: ModelConfig[];
  replaceChannelModels: (
    channelId: ApiChannelId,
    models: ModelConfig[],
  ) => void;
  removeChannelModels: (channelId: ApiChannelId) => void;
  clearDiscoveredModels: () => void;
  copyModel: (model: ModelConfig) => ModelConfig;
  removeCustomModel: (modelId: string) => void;
};

export function mergeModelCatalog(
  customModels: ModelConfig[],
  discoveredModels: ModelConfig[],
) {
  const seen = new Set<string>();
  return [...modelCatalog, ...customModels, ...discoveredModels].filter((model) => {
    if (seen.has(model.id)) return false;
    seen.add(model.id);
    return true;
  });
}

export const useModelCatalogStore = create<ModelCatalogState>()(
  persist(
    (set) => ({
      discoveredModels: [],
      customModels: [],
      replaceChannelModels: (channelId, models) =>
        set((state) => ({
          discoveredModels: [
            ...state.discoveredModels.filter(
              (model) => model.channelId !== channelId,
            ),
            ...models,
          ].slice(0, 500),
        })),
      removeChannelModels: (channelId) =>
        set((state) => ({
          discoveredModels: state.discoveredModels.filter(
            (model) => model.channelId !== channelId,
          ),
        })),
      clearDiscoveredModels: () => set({ discoveredModels: [] }),
      copyModel: (model) => {
        const copy = {
          ...model,
          id:
            typeof crypto !== 'undefined' && 'randomUUID' in crypto
              ? `uw-copy:${crypto.randomUUID()}`
              : `uw-copy:${Date.now()}-${model.id}`,
          displayName: `${model.displayName} 副本`,
          source: 'built-in' as const,
          hidden: false,
        };
        set((state) => ({
          customModels: [...state.customModels, copy],
        }));
        return copy;
      },
      removeCustomModel: (modelId) =>
        set((state) => ({
          customModels: state.customModels.filter(
            (model) => model.id !== modelId,
          ),
        })),
    }),
    {
      name: 'uw-next-model-catalog-domain',
      version: 2,
      migrate: (persisted) => {
        const state = persisted as Partial<ModelCatalogState>;
        return {
          discoveredModels: state.discoveredModels ?? [],
          customModels: state.customModels ?? [],
        };
      },
      partialize: (state) => ({
        discoveredModels: state.discoveredModels,
        customModels: state.customModels,
      }),
    },
  ),
);

export function getAvailableModelConfigs() {
  const state = useModelCatalogStore.getState();
  return mergeModelCatalog(state.customModels, state.discoveredModels);
}

export function useAllModelConfigs() {
  const discoveredModels = useModelCatalogStore(
    (state) => state.discoveredModels,
  );
  const customModels = useModelCatalogStore((state) => state.customModels);
  return useMemo(
    () => mergeModelCatalog(customModels, discoveredModels),
    [customModels, discoveredModels],
  );
}

export function useChatModelCatalog() {
  const configs = useAllModelConfigs();
  return useMemo(
    () => ({
      models: buildChatModels(configs),
      providers: buildChatProviders(configs),
    }),
    [configs],
  );
}
