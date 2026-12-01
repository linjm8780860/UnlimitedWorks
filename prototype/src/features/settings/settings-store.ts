'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppSettings } from '@/lib/types';
import { migrateLegacySettingsStore } from '@/features/shared/legacy-migration';
import { normalizeApiChannelConfig } from '@/features/settings/api-channel-config';

migrateLegacySettingsStore();

export const defaultSettings: AppSettings = {
  markdownRendering: true,
  promptCharCount: true,
  imageOverwriteMode: 'overwrite',
  assetCardMode: 'grouped',
  assetFill: false,
  assetGroupByDate: true,
  groupModelsByVendor: true,
  settingsSize: 'default',
  includeSecrets: false,
  floatingAgentPanel: true,
  connectionStyle: 'bezier',
  showMiniMap: true,
  namedRouteGhosts: true,
  autoFocusVideoAnalysis: true,
  spacePan: true,
  duplicateInheritsContainer: true,
  islandScales: true,
  islandVisibility: 'hover',
  wheelMode: 'zoom',
  zoomSensitivity: 1,
  focusPadding: 1,
  defaultNodeSizeMode: 'default',
  defaultNodeWidth: 420,
  defaultNodeHeight: 280,
  islandButtonCount: 5,
  persistIslandModes: true,
  dockButtonPreferences: {},
  performanceMode: 'off',
  showPerformanceHud: true,
  showMemoryHud: false,
  automaticMemoryCleanupEnabled: false,
  memoryCleanupThresholdGb: 3,
  autoSave: true,
  idleSaveSeconds: 30,
  saveIntervalMinutes: 3,
  panoramaThumbnail: false,
  viewportPadding: 50,
  viewportNodeLimit: 220,
  viewportLargeImageLimit: 48,
  showReferenceMemory: true,
  autoCompressLargeImages: true,
  compressionPixelThreshold: 16,
  compressionMaxEdge: 4096,
  compressionQuality: 92,
  maxUndoSteps: 42,
  referenceTotalLimitMb: 30,
  referencePerImageLimitMb: 30,
  localCacheLimitMb: 150,
  imageExportMode: 'original',
  redundancyBackup: false,
  maxBackups: 10,
  trashRetentionDays: 30,
  proxyMode: 'system',
  customProxyUrl: '',
  autoLink: true,
  defaultSubagentModel: 'DeepSeek Flash',
  defaultImageModel: 'GPT Image 2',
  defaultVideoModel: 'Seedance 1.5 Pro',
  depthProviderEndpoint: '',
  depthProviderApiKey: '',
  depthProviderModel: 'depth-anything-v2',
  depthLocalEnabled: false,
  depthLocalModel: 'onnx-community/depth-anything-v2-small',
  agentFocusNewNodes: true,
  showMultiInlineAiPrompts: true,
  localRepaint: true,
  localRepaintFeather: 12,
  localRepaintAutoFill: true,
  markedImageSendMode: 'both',
  referenceWatermark: false,
  referenceAutoDescribe: false,
  referenceDescriptionModelId: 'deepseek-flash',
  multimodalImageRecognition: 'onDemand',
  promptLighting: 'weak',
  defaultModel: 'DEEPSEEK FLASH',
  promptMode: 'default',
  promptModes: {
    image: 'default',
    video: 'default',
    audio: 'default',
    text: 'default',
    storyboardPolish: 'default',
    storyboardAdd: 'default',
  },
  promptOptimizationModelId: 'deepseek-flash',
  promptOptimizationConfigs: {
    image: { mode: 'default', customPrompt: '', agentId: '' },
    video: { mode: 'default', customPrompt: '', agentId: '' },
    audio: { mode: 'default', customPrompt: '', agentId: '' },
    text: { mode: 'default', customPrompt: '', agentId: '' },
    storyboardPolish: { mode: 'default', customPrompt: '', agentId: '' },
    storyboardAdd: { mode: 'default', customPrompt: '', agentId: '' },
  },
  reversePromptModelId: 'deepseek-flash',
  reversePromptMode: 'default',
  reversePromptCustomPrompt: '',
  reversePromptAgentId: '',
  reversePromptRewrite: false,
  reversePromptDistribute: false,
  reversePromptDistributeFormats: {
    zh: false,
    en: false,
    json: false,
  },
  mcpServerEnabled: false,
  automationPollingEnabled: true,
  globalBaseUrl: 'https://ai.comfly.org',
  globalApiKey: '',
  customBaseUrlPresets: [],
  apiChannels: {
    standard: {
      baseUrl: 'https://ai.comfly.org',
      apiKey: '',
    },
    runninghub: { baseUrl: '', apiKey: '' },
    comfyui: { baseUrl: '', apiKey: '' },
    bytedance: { baseUrl: '', apiKey: '' },
  },
  cloudinaryCloudName: '',
  cloudinaryApiKey: '',
  cloudinaryApiSecret: '',
  modelOverrides: {},
};

type SettingsState = AppSettings & {
  updateSettings: (patch: Partial<AppSettings>) => void;
  replaceSettings: (settings: Partial<AppSettings>) => void;
};

function normalizeSettings(settings: Partial<AppSettings> = {}): AppSettings {
  const storedStandard = settings.apiChannels?.standard;
  const standard = normalizeApiChannelConfig(
    'standard',
    storedStandard,
    {
      baseUrl:
        settings.globalBaseUrl ??
        defaultSettings.apiChannels.standard.baseUrl,
      apiKey:
        settings.globalApiKey ??
        defaultSettings.apiChannels.standard.apiKey,
    },
  );
  const apiChannels = {
    ...defaultSettings.apiChannels,
    ...(settings.apiChannels ?? {}),
    standard,
  };
  for (const channelId of [
    'runninghub',
    'comfyui',
    'bytedance',
  ] as const) {
    apiChannels[channelId] = normalizeApiChannelConfig(
      channelId,
      apiChannels[channelId],
    );
  }
  const promptModes = {
    ...defaultSettings.promptModes,
    ...(settings.promptModes ?? {}),
    ...(settings.promptModes
      ? {}
      : Object.fromEntries(
          Object.keys(defaultSettings.promptModes).map((key) => [
            key,
            settings.promptMode ?? 'default',
          ]),
        )),
  } as AppSettings['promptModes'];
  const promptOptimizationConfigs = Object.fromEntries(
    Object.keys(defaultSettings.promptOptimizationConfigs).map((key) => {
      const target = key as keyof AppSettings['promptOptimizationConfigs'];
      const current = settings.promptOptimizationConfigs?.[target];
      return [
        target,
        {
          ...defaultSettings.promptOptimizationConfigs[target],
          ...(current ?? {}),
          mode:
            current?.mode ??
            promptModes[target] ??
            settings.promptMode ??
            'default',
          customPrompt: current?.customPrompt ?? '',
          agentId: current?.agentId ?? '',
        },
      ];
    }),
  ) as AppSettings['promptOptimizationConfigs'];
  const syncedPromptModes = Object.fromEntries(
    Object.entries(promptOptimizationConfigs).map(([key, config]) => [
      key,
      config.mode,
    ]),
  ) as AppSettings['promptModes'];
  return {
    ...defaultSettings,
    ...settings,
    showMemoryHud: settings.showMemoryHud === true,
    automaticMemoryCleanupEnabled:
      settings.automaticMemoryCleanupEnabled === true,
    memoryCleanupThresholdGb: Math.min(
      4,
      Math.max(
        1,
        Math.round(settings.memoryCleanupThresholdGb ?? 3),
      ),
    ),
    focusPadding:
      settings.focusPadding === undefined
        ? defaultSettings.focusPadding
        : settings.focusPadding > 1
          ? Math.min(1, Math.max(0.25, settings.focusPadding / 100))
          : Math.min(1, Math.max(0.25, settings.focusPadding)),
    defaultNodeSizeMode:
      settings.defaultNodeSizeMode === 'custom' ? 'custom' : 'default',
    defaultNodeWidth: Math.min(
      840,
      Math.max(
        225,
        Math.round((settings.defaultNodeWidth ?? 420) / 5) * 5,
      ),
    ),
    defaultNodeHeight: Math.min(
      560,
      Math.max(
        150,
        Math.round((settings.defaultNodeHeight ?? 280) / 5) * 5,
      ),
    ),
    promptModes: syncedPromptModes,
    promptOptimizationConfigs,
    referenceDescriptionModelId:
      settings.referenceDescriptionModelId ?? 'deepseek-flash',
    promptOptimizationModelId:
      settings.promptOptimizationModelId ?? 'deepseek-flash',
    reversePromptModelId: settings.reversePromptModelId ?? 'deepseek-flash',
    reversePromptMode:
      settings.reversePromptMode === 'custom' ||
      settings.reversePromptMode === 'agent'
        ? settings.reversePromptMode
        : 'default',
    reversePromptCustomPrompt: settings.reversePromptCustomPrompt ?? '',
    reversePromptAgentId: settings.reversePromptAgentId ?? '',
    reversePromptRewrite: settings.reversePromptRewrite === true,
    reversePromptDistribute: settings.reversePromptDistribute === true,
    reversePromptDistributeFormats: {
      zh: settings.reversePromptDistributeFormats?.zh === true,
      en: settings.reversePromptDistributeFormats?.en === true,
      json: settings.reversePromptDistributeFormats?.json === true,
    },
    customBaseUrlPresets: settings.customBaseUrlPresets ?? [],
    globalBaseUrl: standard.baseUrl,
    globalApiKey: standard.apiKey,
    modelOverrides: {
      ...defaultSettings.modelOverrides,
      ...(settings.modelOverrides ?? {}),
    },
    apiChannels,
  };
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaultSettings,
      updateSettings: (patch) => set(patch),
      replaceSettings: (settings) =>
        set((state) => ({
          ...state,
          ...normalizeSettings(settings),
        })),
    }),
    {
      name: 'uw-next-settings-domain',
      version: 2,
      migrate: (persisted) =>
        normalizeSettings(persisted as Partial<AppSettings>),
      merge: (persisted, current) => ({
        ...current,
        ...normalizeSettings(persisted as Partial<AppSettings>),
      }),
      partialize: (state) => {
        const settings = { ...state } as Partial<SettingsState>;
        delete settings.updateSettings;
        delete settings.replaceSettings;
        return settings as AppSettings;
      },
    },
  ),
);

