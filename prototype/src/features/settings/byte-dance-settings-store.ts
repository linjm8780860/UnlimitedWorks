'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  VolcengineAssetConfig,
  VolcengineCredentialConfig,
} from '@/lib/types';

const defaultCredentialConfig: VolcengineCredentialConfig = {
  authMode: 'access-key',
  accessKeyId: '',
  secretAccessKey: '',
  apiKeyId: '',
  apiKeySecret: '',
};

const defaultAssetConfig: VolcengineAssetConfig = {
  projectName: 'default',
  defaultGroupId: '',
};

type ByteDanceSettingsState = {
  volcengineCredentialConfig: VolcengineCredentialConfig;
  volcengineAssetConfig: VolcengineAssetConfig;
  setVolcengineCredentialConfig: (
    config: VolcengineCredentialConfig,
  ) => void;
  setVolcengineAssetConfig: (config: VolcengineAssetConfig) => void;
};

function normalizeCredentialConfig(
  value?: Partial<VolcengineCredentialConfig>,
): VolcengineCredentialConfig {
  return {
    ...defaultCredentialConfig,
    ...value,
    authMode: value?.authMode === 'api-key' ? 'api-key' : 'access-key',
    accessKeyId: value?.accessKeyId ?? '',
    secretAccessKey: value?.secretAccessKey ?? '',
    apiKeyId: value?.apiKeyId ?? '',
    apiKeySecret: value?.apiKeySecret ?? '',
  };
}

function normalizeAssetConfig(
  value?: Partial<VolcengineAssetConfig>,
): VolcengineAssetConfig {
  return {
    projectName: value?.projectName?.trim() || 'default',
    defaultGroupId: value?.defaultGroupId ?? '',
  };
}

export const useByteDanceSettingsStore = create<ByteDanceSettingsState>()(
  persist(
    (set) => ({
      volcengineCredentialConfig: defaultCredentialConfig,
      volcengineAssetConfig: defaultAssetConfig,
      setVolcengineCredentialConfig: (volcengineCredentialConfig) =>
        set({ volcengineCredentialConfig }),
      setVolcengineAssetConfig: (volcengineAssetConfig) =>
        set({ volcengineAssetConfig }),
    }),
    {
      name: 'uw-next-byte-dance-domain',
      version: 1,
      migrate: (persisted) => {
        const state = persisted as Partial<ByteDanceSettingsState>;
        return {
          volcengineCredentialConfig: normalizeCredentialConfig(
            state.volcengineCredentialConfig,
          ),
          volcengineAssetConfig: normalizeAssetConfig(
            state.volcengineAssetConfig,
          ),
        };
      },
      merge: (persisted, current) => {
        const state = persisted as Partial<ByteDanceSettingsState>;
        return {
          ...current,
          volcengineCredentialConfig: normalizeCredentialConfig(
            state.volcengineCredentialConfig,
          ),
          volcengineAssetConfig: normalizeAssetConfig(
            state.volcengineAssetConfig,
          ),
        };
      },
      partialize: (state) => ({
        volcengineCredentialConfig: state.volcengineCredentialConfig,
        volcengineAssetConfig: state.volcengineAssetConfig,
      }),
    },
  ),
);
