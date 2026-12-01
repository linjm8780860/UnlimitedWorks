'use client';

import {
  Boxes,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GripHorizontal,
  GripVertical,
  Layers3,
  List,
  LoaderCircle,
  LockKeyhole,
  Network,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import { Fragment, useMemo, useRef, useState } from 'react';
import {
  apiConfigProviderGroup,
  apiConfigProviderIcon,
  baseUrlPresets,
  type ModelConfig,
} from '@/lib/catalog';
import {
  useAllModelConfigs,
  useModelCatalogStore,
} from '@/features/models/model-catalog-store';
import { synchronizeModelCatalog } from '@/features/models/model-catalog-service';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import type {
  ApiChannelConfig,
  ApiChannelId,
  BaseUrlPreset,
  ModelOverride,
} from '@/lib/types';
import {
  requestCloudinaryDiagnostics,
  requestEndpointDiagnostics,
} from '@/lib/diagnostics';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import { Segmented } from '@/features/settings/components/settings-controls';
import {
  ApiBaseUrlField,
  ApiKeyField,
} from '@/features/settings/sections/api/api-channel-fields';
import { RunningHubSettings } from '@/features/settings/sections/api/runninghub-settings';
import { ByteDanceSettings } from '@/features/settings/sections/api/byte-dance-settings';
import { ComfyUiSettings } from '@/features/settings/sections/api/comfyui-settings';
import { useProEntitlementStore } from '@/features/settings/pro-entitlement-store';
import { normalizeApiChannelConfig } from '@/features/settings/api-channel-config';
import { configuredModelMediaUploadMode } from '@/lib/media-upload';

const apiTabs: Array<[ApiChannelId, string]> = [
  ['standard', '标准 API'],
  ['runninghub', 'RH 工作流 API'],
  ['comfyui', 'ComfyUI API（需要 Pro）'],
  ['bytedance', 'ByteDance API'],
];

const channelLabels: Record<ApiChannelId, string> = {
  standard: '标准 API',
  runninghub: 'RH 工作流 API',
  comfyui: 'ComfyUI API',
  bytedance: 'ByteDance API',
};

type ModelViewMode = 'list' | 'type' | 'provider';

const modelViewControls = [
  { id: 'list', label: '列表视图', icon: List },
  { id: 'type', label: '按类型分组', icon: Layers3 },
  { id: 'provider', label: '按厂商分组', icon: Boxes },
] as const;

export function ApiSettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const pushToast = useShellStore((state) => state.pushToast);
  const setSettingsTab = useShellStore((state) => state.setSettingsTab);
  const proUnlocked = useProEntitlementStore(
    (state) => state.localResearchUnlocked,
  );
  const availableModels = useAllModelConfigs().filter(
    (model) => !model.settingsHidden,
  );
  const removeChannelModels = useModelCatalogStore(
    (state) => state.removeChannelModels,
  );
  const clearDiscoveredModels = useModelCatalogStore(
    (state) => state.clearDiscoveredModels,
  );
  const copyModel = useModelCatalogStore((state) => state.copyModel);
  const removeCustomModel = useModelCatalogStore(
    (state) => state.removeCustomModel,
  );
  const [apiTab, setApiTab] = useState<ApiChannelId>('standard');
  const [modelViewMode, setModelViewMode] = useState<ModelViewMode>('provider');
  const [editingModel, setEditingModel] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState<ModelOverride>({});
  const [pinging, setPinging] = useState(false);
  const [pingingModelId, setPingingModelId] = useState<string | null>(null);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [testingCloudinary, setTestingCloudinary] = useState(false);
  const [cloudinaryStatus, setCloudinaryStatus] = useState<
    'idle' | 'ok' | 'fail'
  >('idle');

  const activeChannel = useMemo(
    () => normalizeApiChannelConfig(apiTab, settings.apiChannels[apiTab]),
    [apiTab, settings.apiChannels],
  );

  const presets = useMemo(
    () => [...baseUrlPresets, ...settings.customBaseUrlPresets],
    [settings.customBaseUrlPresets],
  );

  const updateChannel = (next: ApiChannelConfig) => {
    const normalized = normalizeApiChannelConfig(apiTab, next);
    if (normalized.baseUrl !== activeChannel.baseUrl) {
      removeChannelModels(apiTab);
    }
    if (apiTab === 'standard') {
      updateSettings({
        globalBaseUrl: normalized.baseUrl,
        globalApiKey: normalized.apiKey,
        apiChannels: {
          ...settings.apiChannels,
          standard: normalized,
        },
      });
      return;
    }
    updateSettings({
      apiChannels: {
        ...settings.apiChannels,
        [apiTab]: normalized,
      },
    });
  };

  const pingAll = async () => {
    const channels: Array<[string, string]> = [
      ['标准 API', settings.apiChannels.standard.baseUrl],
      ['RH 工作流 API', settings.apiChannels.runninghub.baseUrl],
      ['ComfyUI API', settings.apiChannels.comfyui.baseUrl],
      ['ByteDance API', settings.apiChannels.bytedance.baseUrl],
    ];
    const targets = channels
      .filter(([, url]) => url.trim())
      .map(([label, url]) => ({ id: label, label, url }));
    if (targets.length === 0) {
      pushToast('没有可测试的 Base URL。', 'error', 'Ping 全部');
      return;
    }
    setPinging(true);
    try {
      const results = await requestEndpointDiagnostics(targets);
      for (const result of results) {
        recordRuntimeLog(
          result.ok ? 'INFO' : 'ERROR',
          'api-diagnostics',
          `${result.label}: ${result.ok ? 'reachable' : result.error}`,
          result,
        );
      }
      const reachable = results.filter((result) => result.ok).length;
      pushToast(
        `${reachable}/${results.length} 个端点可达。`,
        reachable === results.length ? 'success' : 'error',
        'Ping 全部',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRuntimeLog('ERROR', 'api-diagnostics', message);
      pushToast(message, 'error', 'Ping 全部失败');
    } finally {
      setPinging(false);
    }
  };

  const pingModel = async (model: ModelConfig) => {
    const override = settings.modelOverrides[model.id];
    const url = override?.url?.trim() || activeChannel.baseUrl.trim();
    if (!url) {
      pushToast('当前渠道未配置 Base URL。', 'error', 'Ping 模型');
      return;
    }
    setPingingModelId(model.id);
    try {
      const [result] = await requestEndpointDiagnostics([
        {
          id: model.id,
          label: model.displayName,
          url,
        },
      ]);
      recordRuntimeLog(
        result?.ok ? 'INFO' : 'ERROR',
        'api-diagnostics',
        `${model.displayName}: ${result?.ok ? 'reachable' : result?.error}`,
        result,
      );
      pushToast(
        result?.ok
          ? `${model.displayName} 可达。`
          : result?.error || '模型端点不可达。',
        result?.ok ? 'success' : 'error',
        'Ping 模型',
      );
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        'Ping 模型失败',
      );
    } finally {
      setPingingModelId(null);
    }
  };

  const syncCatalog = async () => {
    if (!activeChannel.baseUrl.trim()) {
      pushToast('请先填写 Base URL。', 'error', '同步模型目录');
      return;
    }
    setSyncingCatalog(true);
    try {
      const result = await synchronizeModelCatalog({
        channelId: apiTab,
        channel: activeChannel,
        channelAlias: channelLabels[apiTab],
      });
      pushToast(`已同步 ${result.count} 个模型。`, 'success', '模型目录');
      recordRuntimeLog('INFO', 'model-catalog', result.endpoint, {
        channelId: apiTab,
        count: result.count,
        ownedBy: result.ownedBy,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRuntimeLog('ERROR', 'model-catalog', message, {
        channelId: apiTab,
      });
      pushToast(message, 'error', '同步模型目录失败');
    } finally {
      setSyncingCatalog(false);
    }
  };

  const restoreDefaults = (event: React.MouseEvent<HTMLButtonElement>) => {
    clearDiscoveredModels();
    if (event.ctrlKey || event.metaKey) {
      for (const model of useModelCatalogStore.getState().customModels) {
        removeCustomModel(model.id);
      }
    }
    updateSettings({
      modelOverrides: {},
      globalBaseUrl: 'https://ai.comfly.org',
      globalApiKey: '',
      apiChannels: {
        standard: normalizeApiChannelConfig('standard', {
          baseUrl: 'https://ai.comfly.org',
          apiKey: '',
        }),
        runninghub: normalizeApiChannelConfig('runninghub', {
          baseUrl: '',
          apiKey: '',
        }),
        comfyui: normalizeApiChannelConfig('comfyui', {
          baseUrl: '',
          apiKey: '',
        }),
        bytedance: normalizeApiChannelConfig('bytedance', {
          baseUrl: '',
          apiKey: '',
        }),
      },
    });
    pushToast(
      event.ctrlKey || event.metaKey
        ? 'API 模型配置已全量恢复默认。'
        : 'API 模型配置已恢复默认，复制模型已保留。',
      'success',
    );
  };

  const testCloudinary = async () => {
    if (
      !settings.cloudinaryCloudName.trim() ||
      !settings.cloudinaryApiKey.trim() ||
      !settings.cloudinaryApiSecret.trim()
    ) {
      pushToast('请先填写完整的 Cloudinary 配置。', 'error', 'Cloudinary 测试');
      return;
    }
    setTestingCloudinary(true);
    setCloudinaryStatus('idle');
    try {
      const result = await requestCloudinaryDiagnostics({
        cloudName: settings.cloudinaryCloudName,
        apiKey: settings.cloudinaryApiKey,
        apiSecret: settings.cloudinaryApiSecret,
      });
      setCloudinaryStatus(result.ok ? 'ok' : 'fail');
      recordRuntimeLog(
        result.ok ? 'INFO' : 'WARN',
        'api-diagnostics',
        result.ok ? 'Cloudinary ok' : result.error || 'Cloudinary failed',
        { status: result.status, latencyMs: result.latencyMs },
      );
      pushToast(
        result.ok
          ? `Cloudinary 连接成功（${result.latencyMs}ms）。`
          : result.error || 'Cloudinary 连接失败。',
        result.ok ? 'success' : 'error',
        'Cloudinary 测试',
      );
    } catch (error) {
      setCloudinaryStatus('fail');
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        'Cloudinary 测试失败',
      );
    } finally {
      setTestingCloudinary(false);
    }
  };

  const addPreset = (preset: BaseUrlPreset) => {
    updateSettings({
      customBaseUrlPresets: [...settings.customBaseUrlPresets, preset],
    });
  };

  const saveModelOverride = (model: ModelConfig) => {
    updateSettings({
      modelOverrides: {
        ...settings.modelOverrides,
        [model.id]: modelDraft,
      },
    });
    setEditingModel(null);
    pushToast('模型配置已保存。', 'success');
  };
  const selectedApiPreset = presets.find(
    (preset) =>
      preset.url.trim().replace(/\/+$/, '').toLowerCase() ===
      activeChannel.baseUrl.trim().replace(/\/+$/, '').toLowerCase(),
  );

  return (
    <div className="VOzbGW_options space-y-4 px-6 pb-6 pt-[54px]">
      <Segmented
        value={apiTab}
        options={apiTabs.map(([id, label]) => [
          id,
          id === 'comfyui' && proUnlocked ? 'ComfyUI API' : label,
        ] as [string, string])}
        onChange={(value) => setApiTab(value as ApiChannelId)}
      />
      {apiTab === 'standard' && (
        <div className="flex flex-col">
          <div className="shrink-0 space-y-4 p-1">
            <div>
              <label className="mb-2 block text-sm font-medium text-zinc-800 dark:text-[#f9fafb]">
                全局 API 密钥
              </label>
              <ApiKeyField
                channel={activeChannel}
                channelId={apiTab}
                onChange={updateChannel}
                multiKeyEnabled={Boolean(selectedApiPreset)}
              />
              <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
                {selectedApiPreset
                  ? '点击右侧下拉按钮切换 Key，每个 Base URL 独立存储'
                  : '在下方预设列表中添加自定义预设以启用多 Key 与标签'}
              </p>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-zinc-800 dark:text-[#f9fafb]">
                全局 Base URL
              </label>
              <ApiBaseUrlField
                value={activeChannel.baseUrl}
                presets={presets}
                onChange={(baseUrl) =>
                  updateChannel({ ...activeChannel, baseUrl })
                }
                onAddPreset={addPreset}
              />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Cloudinary 图床
                </label>
                <button
                  type="button"
                  onClick={() => void testCloudinary()}
                  disabled={testingCloudinary}
                  className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-zinc-600 transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10"
                >
                  {testingCloudinary ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : cloudinaryStatus === 'ok' ? (
                    <CheckCircle2 size={14} className="text-green-400" />
                  ) : cloudinaryStatus === 'fail' ? (
                    <XCircle size={14} className="text-red-400" />
                  ) : (
                    <Wifi size={14} />
                  )}
                  <span>测试</span>
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <CloudinaryField
                  label="Cloud Name"
                  value={settings.cloudinaryCloudName}
                  placeholder="例如: demo"
                  onChange={(cloudinaryCloudName) =>
                    updateSettings({ cloudinaryCloudName })
                  }
                />
                <CloudinaryField
                  label="API Key"
                  value={settings.cloudinaryApiKey}
                  placeholder="Cloudinary API Key"
                  onChange={(cloudinaryApiKey) =>
                    updateSettings({ cloudinaryApiKey })
                  }
                />
                <CloudinaryField
                  label="API Secret"
                  value={settings.cloudinaryApiSecret}
                  placeholder="Cloudinary API Secret"
                  secret
                  onChange={(cloudinaryApiSecret) =>
                    updateSettings({ cloudinaryApiSecret })
                  }
                />
              </div>
            </div>
          </div>
          <ApiModelList
            models={availableModels}
            viewMode={modelViewMode}
            onViewModeChange={setModelViewMode}
            baseUrl={activeChannel.baseUrl}
            selectedPreset={selectedApiPreset?.label}
            modelOverrides={settings.modelOverrides}
            editingModel={editingModel}
            modelDraft={modelDraft}
            pinging={pinging}
            pingingModelId={pingingModelId}
            syncingCatalog={syncingCatalog}
            onPingAll={() => void pingAll()}
            onPingModel={(model) => void pingModel(model)}
            onRestoreDefaults={restoreDefaults}
            onEditModel={(model) => {
              if (editingModel === model.id) {
                setEditingModel(null);
                return;
              }
              setEditingModel(model.id);
              setModelDraft({
                modelName:
                  settings.modelOverrides[model.id]?.modelName ??
                  model.modelName,
                url:
                  settings.modelOverrides[model.id]?.url ?? model.url ?? '',
                key: settings.modelOverrides[model.id]?.key ?? '',
                mediaUploadMode: configuredModelMediaUploadMode(
                  model,
                  settings.modelOverrides[model.id],
                ),
              });
            }}
            onDraftChange={setModelDraft}
            onSaveModel={saveModelOverride}
            onCancelModel={() => setEditingModel(null)}
            onCopyModel={(model) => {
              const copy = copyModel(model);
              pushToast(`已复制 ${copy.displayName}。`, 'success');
            }}
            onDeleteModel={(model) => removeCustomModel(model.id)}
            onSyncCatalog={() => void syncCatalog()}
          />
        </div>
      )}
      {apiTab === 'runninghub' && <RunningHubSettings />}
      {apiTab === 'bytedance' && <ByteDanceSettings />}
      {apiTab === 'comfyui' && proUnlocked && <ComfyUiSettings />}
      {apiTab === 'comfyui' && !proUnlocked && (
        <GenericChannelSettings
          channelId={apiTab}
          channel={activeChannel}
          presets={presets}
          onChange={updateChannel}
          onAddPreset={addPreset}
          syncingCatalog={syncingCatalog}
          onSyncCatalog={() => void syncCatalog()}
          onOpenPro={() => setSettingsTab('UW Pro')}
        />
      )}
    </div>
  );
}

function CloudinaryField({
  label,
  value,
  placeholder,
  secret = false,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  secret?: boolean;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">
        {label}
      </label>
      <div className="relative">
        <input
          type={secret && !visible ? 'password' : 'text'}
          value={value}
          aria-label={label}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="uw-password-field w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 outline-none transition-colors placeholder:text-zinc-400 focus:border-blue-500/50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:placeholder:text-zinc-600"
        />
        {secret && (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            title={visible ? '隐藏' : '显示'}
            aria-label={
              visible
                ? '隐藏 Cloudinary API Secret'
                : '显示 Cloudinary API Secret'
            }
            className="absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
          >
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}

function ApiModelList({
  models,
  viewMode,
  onViewModeChange,
  baseUrl,
  selectedPreset,
  modelOverrides,
  editingModel,
  modelDraft,
  pinging,
  pingingModelId,
  syncingCatalog,
  onPingAll,
  onPingModel,
  onRestoreDefaults,
  onEditModel,
  onDraftChange,
  onSaveModel,
  onCancelModel,
  onCopyModel,
  onDeleteModel,
  onSyncCatalog,
}: {
  models: ModelConfig[];
  viewMode: ModelViewMode;
  onViewModeChange: (mode: ModelViewMode) => void;
  baseUrl: string;
  selectedPreset?: string;
  modelOverrides: Record<string, ModelOverride>;
  editingModel: string | null;
  modelDraft: ModelOverride;
  pinging: boolean;
  pingingModelId: string | null;
  syncingCatalog: boolean;
  onPingAll: () => void;
  onPingModel: (model: ModelConfig) => void;
  onRestoreDefaults: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onEditModel: (model: ModelConfig) => void;
  onDraftChange: (draft: ModelOverride) => void;
  onSaveModel: (model: ModelConfig) => void;
  onCancelModel: () => void;
  onCopyModel: (model: ModelConfig) => void;
  onDeleteModel: (model: ModelConfig) => void;
  onSyncCatalog: () => void;
}) {
  const [listHeight, setListHeight] = useState(900);
  const resizeRef = useRef<{ startY: number; startHeight: number } | null>(
    null,
  );
  const groups = useMemo(() => {
    const result: Array<[string, ModelConfig[]]> =
      viewMode === 'list' ? [['all', models]] : [];
    if (viewMode === 'list') return result;
    const grouped = new Map<string, ModelConfig[]>();
    for (const model of models) {
      const key =
        viewMode === 'type'
          ? model.type
          : apiConfigProviderGroup(model.provider);
      grouped.set(key, [...(grouped.get(key) ?? []), model]);
    }
    return Array.from(grouped.entries());
  }, [models, viewMode]);

  return (
    <div
      className="mt-4 flex shrink-0 flex-col"
      style={{ height: listHeight }}
    >
      <div className="mb-2 flex shrink-0 items-center justify-between">
        <label className="block text-sm font-medium text-zinc-800 dark:text-zinc-200">
          API 配置列表
        </label>
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/50">
            {modelViewControls.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onViewModeChange(id)}
                title={label}
                aria-label={label}
                aria-pressed={viewMode === id}
                className={`rounded p-1 transition-colors ${
                  viewMode === id
                    ? 'bg-white text-zinc-900 shadow dark:bg-zinc-600 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRestoreDefaults}
            title="恢复默认配置（普通点击保留复制模型，Ctrl+点击删除复制模型）"
            className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-zinc-600 transition-colors hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
          >
            <RotateCcw size={14} />
            <span>恢复默认</span>
          </button>
          <button
            type="button"
            onClick={onPingAll}
            disabled={pinging}
            className="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-zinc-600 transition-colors hover:bg-black/5 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10"
          >
            {pinging ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Wifi size={14} />
            )}
            <span>Ping 全部</span>
          </button>
        </div>
      </div>
      <div
        data-api-model-list="1"
        className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-zinc-200 dark:border-white/10"
      >
        {groups.map(([group, groupModels]) => (
          <Fragment key={group}>
            {viewMode !== 'list' && (
              <div
                data-api-model-group={group}
                className="sticky top-0 z-10 flex items-center gap-2 border-b border-zinc-100 bg-white/95 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:border-white/10 dark:bg-zinc-900/95 dark:text-[#cfd3d6]"
              >
                <img
                  src={apiConfigProviderIcon(group)}
                  alt={group}
                  data-api-model-group-icon={group}
                  className="h-4 w-4 object-contain"
                />
                {group}
                <span className="ml-auto font-normal normal-case opacity-50">
                  {groupModels.length} models
                </span>
              </div>
            )}
            {groupModels.map((model) => {
              const override = modelOverrides[model.id];
              const editing = editingModel === model.id;
              const copied = model.id.startsWith('uw-copy:');
              const protocol =
                modelDraft.chatApiFormat ?? model.chatApiFormat;
              return (
                <div
                  key={model.id}
                  data-api-model-row={model.id}
                  className={`${
                    editing ? '' : 'h-[58px]'
                  } border-b border-white/5 text-sm leading-[22px] last:border-b-0`}
                >
                  <div className="flex min-h-[58px] items-center justify-between px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        title="拖拽排序"
                        aria-label={`拖拽 ${model.displayName}`}
                        className="-ml-1 cursor-grab rounded p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-zinc-300 active:cursor-grabbing"
                      >
                        <GripVertical size={16} />
                      </button>
                      <img
                        src={apiConfigProviderIcon(model.provider)}
                        alt={apiConfigProviderGroup(model.provider)}
                        data-api-model-provider-icon={model.id}
                        className="h-5 w-5 shrink-0 rounded-sm bg-black/5 object-contain dark:bg-white/5"
                      />
                      {model.source === 'catalog' && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-500">
                          已同步
                        </span>
                      )}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium text-zinc-700 dark:text-[#cfd3d6]">
                          {model.displayName}
                        </span>
                        <span
                          data-api-model-provider-label={model.id}
                          className="truncate text-[10px] leading-[22px] text-zinc-500 dark:text-[#cfd3d6]"
                        >
                          {model.provider}
                        </span>
                      </div>
                      <span
                        data-api-model-status={model.id}
                        className="ml-2 rounded bg-black/5 px-1.5 py-0.5 text-[10px] leading-[22px] text-zinc-500 dark:bg-white/5 dark:text-[#cfd3d6]"
                      >
                        {override?.url
                          ? '自定义'
                          : selectedPreset || (baseUrl ? '全局' : '未配置')}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPingModel(model)}
                        title="Ping 该模型"
                        aria-label={`Ping ${model.displayName}`}
                        className="rounded-lg p-1.5 text-zinc-600 transition-colors hover:bg-black/5 dark:text-[#cfd3d6] dark:hover:bg-white/10"
                      >
                        {pingingModelId === model.id ? (
                          <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                          <Wifi size={16} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyModel(model)}
                        title="复制模型配置"
                        aria-label={`复制 ${model.displayName}`}
                        className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-black/5 dark:text-[#cfd3d6] dark:hover:bg-white/10"
                      >
                        <Copy size={15} />
                      </button>
                      {copied && (
                        <button
                          type="button"
                          onClick={() => onDeleteModel(model)}
                          title="删除复制的模型配置"
                          aria-label={`删除 ${model.displayName}`}
                          className="rounded-lg p-1.5 text-red-500 transition-colors hover:bg-red-500/10"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditModel(model)}
                        className="rounded px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-black/5 dark:text-[#cfd3d6] dark:hover:bg-white/10"
                      >
                        {editing ? '收起' : '编辑'}
                      </button>
                    </div>
                  </div>
                  {editing && (
                    <div className="bg-black/[.02] px-3 pb-3 pt-1 dark:bg-white/[.02]">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <ModelDraftField
                          label="Model Name"
                          value={modelDraft.modelName ?? ''}
                          onChange={(modelName) =>
                            onDraftChange({ ...modelDraft, modelName })
                          }
                        />
                        <ModelDraftField
                          label="Base URL 覆盖"
                          value={modelDraft.url ?? ''}
                          onChange={(url) =>
                            onDraftChange({ ...modelDraft, url })
                          }
                        />
                        <ModelDraftField
                          label="API Key 覆盖"
                          value={modelDraft.key ?? ''}
                          secret
                          onChange={(key) =>
                            onDraftChange({ ...modelDraft, key })
                          }
                        />
                        {model.type === 'Chat' || model.type === 'Text' ? (
                          <>
                            <label>
                              <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">
                                接口协议
                              </span>
                              <select
                                value={protocol ?? ''}
                                aria-label="接口协议"
                                onChange={(event) =>
                                  onDraftChange({
                                    ...modelDraft,
                                    chatApiFormat: event.target.value
                                      ? (event.target.value as NonNullable<
                                          ModelOverride['chatApiFormat']
                                        >)
                                      : undefined,
                                  })
                                }
                                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
                              >
                                <option value="">自动识别</option>
                                <option value="chat-completions">
                                  OpenAI Chat Completions
                                </option>
                                <option value="responses">
                                  OpenAI Responses
                                </option>
                                <option value="anthropic-messages">
                                  Anthropic Messages
                                </option>
                                <option value="gemini">Gemini</option>
                              </select>
                            </label>
                            {protocol === 'responses' && (
                              <label className="flex min-h-9 items-center gap-2 rounded-xl border border-zinc-200 px-3 text-xs text-zinc-600 dark:border-white/10 dark:text-zinc-300">
                                <input
                                  type="checkbox"
                                  checked={
                                    modelDraft.responsesBackground === true
                                  }
                                  onChange={(event) =>
                                    onDraftChange({
                                      ...modelDraft,
                                      responsesBackground:
                                        event.target.checked,
                                    })
                                  }
                                  aria-label="启用 Responses 后台响应"
                                />
                                后台响应（无工具请求）
                              </label>
                            )}
                          </>
                        ) : null}
                        {['Image', 'Video', 'Audio'].includes(model.type) ? (
                          <label>
                            <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">
                              媒体上传方式
                            </span>
                            <select
                              value={modelDraft.mediaUploadMode ?? 'auto'}
                              aria-label="媒体上传方式"
                              onChange={(event) =>
                                onDraftChange({
                                  ...modelDraft,
                                  mediaUploadMode:
                                    event.target.value === 'base64' ||
                                    event.target.value === 'cloudinary'
                                      ? event.target.value
                                      : 'auto',
                                })
                              }
                              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
                            >
                              <option value="auto">Auto</option>
                              <option value="base64">Base64</option>
                              <option value="cloudinary">Cloudinary</option>
                            </select>
                            {modelDraft.mediaUploadMode === 'cloudinary' ? (
                              <span className="mt-1 block text-[10px] text-amber-600 dark:text-amber-400">
                                需要配置 Cloudinary 凭据。
                              </span>
                            ) : null}
                          </label>
                        ) : null}
                        <div className="flex items-end gap-2">
                          <button
                            type="button"
                            onClick={() => onSaveModel(model)}
                            className="h-9 rounded-lg bg-zinc-900 px-3 text-xs text-white dark:bg-white dark:text-zinc-900"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={onCancelModel}
                            className="h-9 rounded-lg border border-zinc-200 px-3 text-xs dark:border-white/10"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onSyncCatalog}
                        disabled={syncingCatalog}
                        className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-blue-600 disabled:opacity-50 dark:text-blue-300"
                      >
                        {syncingCatalog ? (
                          <LoaderCircle size={12} className="animate-spin" />
                        ) : (
                          <RefreshCw size={12} />
                        )}
                        同步模型目录
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
      <div
        data-api-model-list-resizer="1"
        title="拖拽调整列表高度"
        onPointerDown={(event) => {
          resizeRef.current = {
            startY: event.clientY,
            startHeight: listHeight,
          };
          event.currentTarget.setPointerCapture?.(event.pointerId);
          const move = (moveEvent: PointerEvent) => {
            const resize = resizeRef.current;
            if (!resize) return;
            setListHeight(
              Math.max(
                160,
                Math.min(900, resize.startHeight + moveEvent.clientY - resize.startY),
              ),
            );
          };
          const end = () => {
            resizeRef.current = null;
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', end);
        }}
        className="flex h-7 cursor-row-resize select-none items-center justify-center border-t border-zinc-200 bg-white/40 text-zinc-500 hover:text-zinc-700 dark:border-white/10 dark:bg-black/20 dark:text-zinc-500 dark:hover:text-zinc-300"
      >
        <GripHorizontal size={16} />
      </div>
    </div>
  );
}

function ModelDraftField({
  label,
  value,
  secret = false,
  onChange,
}: {
  label: string;
  value: string;
  secret?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <input
        type={secret ? 'password' : 'text'}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
      />
    </label>
  );
}

function GenericChannelSettings({
  channelId,
  channel,
  presets,
  onChange,
  onAddPreset,
  syncingCatalog,
  onSyncCatalog,
  onOpenPro,
}: {
  channelId: ApiChannelId;
  channel: ApiChannelConfig;
  presets: BaseUrlPreset[];
  onChange: (channel: ApiChannelConfig) => void;
  onAddPreset: (preset: BaseUrlPreset) => void;
  syncingCatalog: boolean;
  onSyncCatalog: () => void;
  onOpenPro: () => void;
}) {
  const selectedPreset = presets.find(
    (preset) =>
      preset.url.trim().replace(/\/+$/, '').toLowerCase() ===
      channel.baseUrl.trim().replace(/\/+$/, '').toLowerCase(),
  );
  if (channelId === 'comfyui') {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <div className="rounded-2xl border border-zinc-200 bg-white/50 p-5 dark:border-white/10 dark:bg-black/20">
          <div className="flex items-center gap-2">
            <LockKeyhole size={16} className="text-zinc-500" />
            <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              ComfyUI API（Pro）
            </div>
          </div>
          <div className="mt-2 text-xs text-zinc-600 dark:text-zinc-500">
            ComfyUI API 仅 Pro 等级及以上可用。请先激活或升级后使用。
          </div>
          <button
            type="button"
            onClick={onOpenPro}
            className="mt-4 rounded-lg border border-yellow-400 px-3 py-1.5 text-xs text-yellow-700 hover:bg-yellow-50 dark:border-yellow-500/30 dark:text-yellow-200 dark:hover:bg-yellow-500/10"
          >
            前往 UW Pro
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1">
      <div>
        <label className="mb-2 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {channelLabels[channelId]} API 密钥
        </label>
        <ApiKeyField
          channel={channel}
          channelId={channelId}
          onChange={onChange}
          multiKeyEnabled={Boolean(selectedPreset)}
        />
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
          {channelLabels[channelId]} Base URL
        </label>
        <ApiBaseUrlField
          value={channel.baseUrl}
          presets={presets}
          onChange={(baseUrl) => onChange({ ...channel, baseUrl })}
          onAddPreset={onAddPreset}
        />
      </div>
      <button
        type="button"
        onClick={onSyncCatalog}
        disabled={syncingCatalog}
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs disabled:opacity-50 dark:border-white/10"
      >
        {syncingCatalog ? (
          <LoaderCircle size={13} className="animate-spin" />
        ) : (
          <Network size={13} />
        )}
        同步模型目录
      </button>
    </div>
  );
}
