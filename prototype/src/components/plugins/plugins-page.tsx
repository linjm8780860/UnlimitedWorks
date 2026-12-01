'use client';

import {
  ArrowLeft,
  Box,
  CheckCircle2,
  CircleAlert,
  Copy,
  Download,
  LoaderCircle,
  Package,
  Play,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import { usePluginsStore } from '@/features/plugins/plugins-store';
import { usePluginPermissionsStore } from '@/features/plugins/plugin-permissions-store';
import { usePluginPreviewStore } from '@/features/plugins/plugin-preview-store';
import {
  pluginOperationLabels,
  usePluginOperationsStore,
  type PluginOperation,
} from '@/features/plugins/plugin-operations-store';
import {
  PLUGIN_DEPENDENCY_REQUIREMENTS,
  type PluginDependencyStatus,
} from '@/features/plugins/plugin-dependencies';
import { usePluginDependencyStore } from '@/features/plugins/plugin-dependency-store';
import {
  installPluginDependency,
  loadPluginDependencyInstallState,
} from '@/features/plugins/plugin-dependency-service';
import { AgentTeamTaskBoard } from '@/features/plugins/agent-team-task-board';
import {
  getPluginSettingsSnapshot,
  usePluginSettingsStore,
} from '@/features/plugins/plugin-settings-store';
import { usePluginComponentsStore } from '@/features/plugins/plugin-components-store';
import {
  catalogPluginAsDefinition,
  pluginComponents,
  pluginUsage,
} from '@/features/plugins/plugin-definition';
import {
  validatePluginDraft,
  type PluginValidationReport,
} from '@/features/plugins/plugin-validation';
import { useChatStore } from '@/features/chat/chat-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { pluginMarket } from '@/lib/catalog';
import type { Plugin, PluginCapability } from '@/lib/types';
import {
  invokePluginTool,
} from '@/features/plugins/plugin-runtime';
import {
  hasBuiltinPluginTools,
  isBuiltinPluginRuntimeEnabled,
  invokeBuiltinPluginTool,
} from '@/features/plugins/plugin-builtins';

const templateSource = `// describe 声明能力；handler 指向本文件导出的函数。
export function describe() {
  return { tools: [{
    name: "text_helper_zj1tg9",
    description: "将输入文字转为大写",
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
    handler: "transform"
  }] };
}

export function transform(input: { text: string }): string {
  const settings = (globalThis as any).uw?.settings?.snapshot?.() ?? {};
  return settings.uppercase === false
    ? input.text.toLowerCase()
    : input.text.toUpperCase();
}
`;

const templateManifest = JSON.stringify(
  {
    id: 'text-helper',
    name: 'Text Helper',
    version: '0.1.0',
    description: '将输入文字转为大写',
    tags: ['Tools'],
    settings: [
      {
        id: 'uppercase',
        label: '转换为大写',
        kind: 'boolean',
        defaultValue: true,
      },
    ],
  },
  null,
  2,
);

const capabilityLabels: Record<PluginCapability, string> = {
  network: '联网',
  filesystem: '文件系统',
  canvas: '画布',
  clipboard: '剪贴板',
  terminal: '终端',
};

export function PluginsPage() {
  const plugins = usePluginsStore((state) => state.plugins);
  const installPlugin = usePluginsStore((state) => state.installPlugin);
  const updatePlugin = usePluginsStore((state) => state.updatePlugin);
  const removePlugin = usePluginsStore((state) => state.removePlugin);
  const permissions = usePluginPermissionsStore((state) => state.grants);
  const grantCapabilities = usePluginPermissionsStore(
    (state) => state.grantCapabilities,
  );
  const revokeCapability = usePluginPermissionsStore(
    (state) => state.revokeCapability,
  );
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const preview = usePluginPreviewStore((state) => state.preview);
  const startPreview = usePluginPreviewStore((state) => state.startPreview);
  const stopPreview = usePluginPreviewStore((state) => state.stopPreview);
  const operations = usePluginOperationsStore((state) => state.operations);
  const runPluginOperation = usePluginOperationsStore((state) => state.run);
  const cancelPluginOperation = usePluginOperationsStore((state) => state.cancel);
  const clearCompletedOperations = usePluginOperationsStore(
    (state) => state.clearCompleted,
  );
  const dependencyStatuses = usePluginDependencyStore(
    (state) => state.statuses,
  );
  const refreshDependencies = usePluginDependencyStore(
    (state) => state.refresh,
  );
  const pluginSettingValues = usePluginSettingsStore((state) => state.values);
  const setPluginSetting = usePluginSettingsStore((state) => state.setSetting);
  const componentEnabled = usePluginComponentsStore(
    (state) => state.enabled,
  );
  const setComponentEnabled = usePluginComponentsStore(
    (state) => state.setComponentEnabled,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const [tab, setTab] = useState<'installed' | 'built-in' | 'market'>('installed');
  const [tag, setTag] = useState('全部标签');
  const [query, setQuery] = useState('');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorTab, setCreatorTab] = useState<'source' | 'manifest'>('source');
  const [source, setSource] = useState(templateSource);
  const [manifest, setManifest] = useState(templateManifest);
  const [validation, setValidation] = useState('');
  const [validationReport, setValidationReport] =
    useState<PluginValidationReport | null>(null);
  const [operationBusy, setOperationBusy] = useState('');
  const [previewTool, setPreviewTool] = useState('');
  const [previewInput, setPreviewInput] = useState('{}');
  const [previewResult, setPreviewResult] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [previewRunning, setPreviewRunning] = useState(false);
  const [runtimePlugin, setRuntimePlugin] = useState<Plugin | null>(null);
  const [runtimeTool, setRuntimeTool] = useState('');
  const [runtimeInput, setRuntimeInput] = useState('{}');
  const [runtimeResult, setRuntimeResult] = useState('');
  const [runtimeError, setRuntimeError] = useState('');
  const [runtimeRunning, setRuntimeRunning] = useState(false);
  const [detailPluginId, setDetailPluginId] = useState<string | null>(null);
  const [removeConfirmationOpen, setRemoveConfirmationOpen] = useState(false);
  const [dependencyInstallerPluginId, setDependencyInstallerPluginId] =
    useState<string | null>(null);
  const runtimeGrantedCapabilities = runtimePlugin
    ? permissions[runtimePlugin.id] ?? []
    : [];
  const runtimeMissingCapabilities = (runtimePlugin?.capabilities ?? []).filter(
    (capability) => !runtimeGrantedCapabilities.includes(capability),
  );
  const previewActive = preview !== null;
  const previewCapabilities = preview?.plugin.capabilities ?? [];
  const previewGrantedCapabilities = preview
    ? permissions[preview.plugin.id] ?? []
    : [];
  const previewMissingCapabilities = previewCapabilities.filter(
    (capability) => !previewGrantedCapabilities.includes(capability),
  );

  useEffect(() => {
    setPreviewTool(preview?.plugin.tools?.[0]?.name ?? '');
    setPreviewInput('{}');
    setPreviewResult('');
    setPreviewError('');
  }, [preview?.plugin.id, preview?.plugin.tools]);

  useEffect(() => () => stopPreview(), [stopPreview]);

  useEffect(() => {
    setValidation('');
    setValidationReport(null);
    if (usePluginPreviewStore.getState().preview) stopPreview();
  }, [manifest, source, stopPreview]);

  const tags = useMemo(
    () => ['全部标签', ...Array.from(new Set(pluginMarket.flatMap((plugin) => plugin.tags)))],
    [],
  );
  const market = pluginMarket.filter((item) => {
    const normalized = query.trim().toLowerCase();
    return (
      (tag === '全部标签' || item.tags.includes(tag as never)) &&
      (!normalized ||
        item.name.toLowerCase().includes(normalized) ||
        item.description.toLowerCase().includes(normalized))
    );
  });
  const detailInstalledPlugin = detailPluginId
    ? plugins.find((plugin) => plugin.id === detailPluginId)
    : undefined;
  const detailCatalogPlugin = detailPluginId
    ? pluginMarket.find((plugin) => plugin.id === detailPluginId)
    : undefined;
  const detailPlugin =
    detailInstalledPlugin ??
    (detailCatalogPlugin
      ? catalogPluginAsDefinition(detailCatalogPlugin)
      : undefined);
  const runningPluginIds = new Set(
    operations
      .filter(
        (operation) =>
          operation.state === 'verifying' ||
          operation.state === 'applying',
      )
      .map((operation) => operation.pluginId),
  );

  const install = async (plugin: (typeof pluginMarket)[number]) => {
    const operation = await runPluginOperation(plugin.id, () => {
      const definition = catalogPluginAsDefinition(plugin);
      installPlugin({
        id: definition.id,
        name: definition.name,
        version: definition.version,
        description: definition.description,
        tags: definition.tags,
        enabled: true,
        tools: definition.tools,
        capabilities: definition.capabilities,
        components: definition.components,
        usage: definition.usage,
        settings: definition.settings,
      });
    });
    if (operation.state === 'completed') {
      pushToast(`插件「${plugin.name}」已重新安装。`, 'success');
    } else if (operation.state === 'failed') {
      pushToast(operation.error ?? '插件安装失败。', 'error', '插件安装');
    }
  };

  const openRuntime = (plugin: Plugin) => {
    setRuntimePlugin(plugin);
    setRuntimeTool(plugin.tools?.[0]?.name ?? '');
    setRuntimeInput('{}');
    setRuntimeResult('');
    setRuntimeError('');
  };

  const editPluginSource = (plugin: Plugin) => {
    if (!plugin.source) return;
    setSource(plugin.source);
    setManifest(
      JSON.stringify(
        {
          id: plugin.id,
          name: plugin.name,
          version: plugin.version,
          description: plugin.description,
          tags: plugin.tags,
          capabilities: plugin.capabilities ?? [],
          settings: plugin.settings ?? [],
        },
        null,
        2,
      ),
    );
    setCreatorTab('source');
    setDetailPluginId(null);
    setCreatorOpen(true);
  };

  const validateDraft = async () => {
    setValidation('');
    setValidationReport(null);
    const report = await validatePluginDraft({ source, manifest });
    setValidationReport(report);
    setValidation(
      `编译与能力声明校验通过：${report.tools.length} 个工具，${report.program.compiledBytes} bytes。`,
    );
    return report;
  };

  const installCustomPlugin = async () => {
    setOperationBusy('正在安装');
    try {
      const report = await validateDraft();
      installPlugin({
        id: report.manifest.id,
        name: report.manifest.name,
        version: report.manifest.version,
        description: report.manifest.description,
        tags: report.manifest.tags,
        enabled: true,
        source,
        tools: report.tools,
        capabilities: report.manifest.capabilities,
        settings: report.manifest.settings,
      });
      stopPreview();
      setCreatorOpen(false);
      pushToast('插件已保存并生效。', 'success');
    } catch (error) {
      setValidation(error instanceof Error ? error.message : String(error));
      setValidationReport(null);
    } finally {
      setOperationBusy('');
    }
  };

  const previewDraft = async () => {
    if (!activeConversationId) {
      setValidation('请先创建或选择一个对话，再预览插件。');
      return;
    }
    setOperationBusy('正在启动预览');
    try {
      const report = await validateDraft();
      const plugin: Plugin = {
        id: report.manifest.id,
        name: report.manifest.name,
        version: report.manifest.version,
        description: report.manifest.description,
        tags: report.manifest.tags,
        enabled: true,
        source,
        tools: report.tools,
        capabilities: report.manifest.capabilities,
        settings: report.manifest.settings,
        installedAt: Date.now(),
      };
      startPreview(activeConversationId, plugin);
      setValidation(
        '预览已启动，仅在当前对话临时生效；关闭编辑器或切换对话时自动停止。',
      );
    } catch (error) {
      setValidation(error instanceof Error ? error.message : String(error));
      setValidationReport(null);
    } finally {
      setOperationBusy('');
    }
  };

  return (
    <main
      aria-label={detailPlugin ? '插件详情' : '插件'}
      className="uw-workspace-page h-full overflow-y-auto bg-white px-10 py-8 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100"
    >
      {detailPlugin ? (
        <PluginDetailPage
          plugin={detailPlugin}
          installed={Boolean(detailInstalledPlugin)}
          grantedCapabilities={permissions[detailPlugin.id] ?? []}
          operations={operations.filter(
            (operation) => operation.pluginId === detailPlugin.id,
          )}
          dependencyStatus={dependencyStatuses[detailPlugin.id]}
          onRefreshDependencies={() => void refreshDependencies()}
          onInstallDependencies={() =>
            setDependencyInstallerPluginId(detailPlugin.id)
          }
          settingValues={pluginSettingValues[detailPlugin.id] ?? {}}
          onSettingChange={(settingId, value) =>
            setPluginSetting(detailPlugin.id, settingId, value)
          }
          componentEnabled={componentEnabled[detailPlugin.id] ?? {}}
          onComponentToggle={(componentId, enabled) =>
            setComponentEnabled(detailPlugin.id, componentId, enabled)
          }
          onCancelOperation={cancelPluginOperation}
          onClearOperations={clearCompletedOperations}
          onBack={() => setDetailPluginId(null)}
          onEditSource={
            detailPlugin.source
              ? () => editPluginSource(detailPlugin)
              : undefined
          }
          onRun={() =>
            openRuntime({
              ...detailPlugin,
              tools: (detailPlugin.tools ?? []).filter(
                (tool) =>
                  componentEnabled[detailPlugin.id]?.[
                    `tool:${tool.name}`
                  ] !== false,
              ),
            })
          }
          onToggleCapability={(capability, granted) =>
            granted
              ? revokeCapability(detailPlugin.id, capability)
              : grantCapabilities(detailPlugin.id, [capability])
          }
          onToggle={() =>
            updatePlugin(detailPlugin.id, {
              enabled: !detailPlugin.enabled,
            })
          }
          onRemove={() => setRemoveConfirmationOpen(true)}
          onReinstall={
            detailCatalogPlugin
              ? () => void install(detailCatalogPlugin)
              : undefined
          }
          running={runningPluginIds.has(detailPlugin.id)}
        />
      ) : (
      <div className="w-full">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 id="plugins-title" className="text-2xl font-medium leading-8">
              插件
            </h1>
            <p className="mt-2 flex items-center gap-1 text-sm text-zinc-400">
              安装、启用和配置插件
              <span
                role="img"
                aria-label="插件说明"
                title="在这里配置官方插件，安装和管理其他插件。内置插件列表及运行状态可在「设置 → 内置插件」中查看"
                className="inline-flex h-5 w-5 flex-none cursor-help items-center justify-center text-xs"
              >
                ⓘ
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatorOpen(true)}
            className="inline-flex h-8 items-center justify-center rounded-xl bg-zinc-900 px-3 text-[13px] font-medium leading-5 text-white transition-colors hover:bg-zinc-800"
          >
            制作插件
          </button>
        </header>

        <div
          role="tablist"
          aria-label="插件视图"
          className="mt-9 flex gap-5 border-b border-zinc-200"
        >
          {[
            ['installed', `已安装插件${plugins.length ? ` ${plugins.length}` : ''}`],
            ['built-in', '内置插件'],
            ['market', '插件市场'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value as typeof tab)}
              className={`border-b-2 px-1 pb-3 text-sm transition-colors ${
                tab === value
                  ? 'border-zinc-900 font-medium'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'installed' && (
          <section className="pt-6">
            {plugins.length === 0 ? (
              <EmptyPluginState
                icon={<Puzzle size={36} strokeWidth={1.3} />}
                title="暂无已安装插件"
                description="从插件市场安装扩展插件。软件自带的运行能力请在「内置插件」中查看。"
                action={
                  <button
                    type="button"
                    onClick={() => setTab('market')}
                    className="mt-5 rounded-xl bg-white px-4 py-2 text-sm text-zinc-900"
                  >
                    浏览插件市场
                  </button>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {plugins.map((plugin) => (
                  <InstalledPluginCard
                    key={plugin.id}
                    plugin={plugin}
                    onOpen={() => setDetailPluginId(plugin.id)}
                    onToggle={(enabled) => updatePlugin(plugin.id, { enabled })}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'built-in' && (
          <section className="pt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">随包运行能力</h2>
              <span className="text-[10px] text-zinc-400">
                {pluginMarket.length} 项
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {pluginMarket.map((plugin) => {
                const installed = plugins.find((item) => item.id === plugin.id);
                const requirements =
                  PLUGIN_DEPENDENCY_REQUIREMENTS[plugin.id] ?? [];
                const dependency = dependencyStatuses[plugin.id];
                const requiresNative = requirements.length > 0;
                const dependencyReady =
                  !requiresNative || dependency?.state === 'ready';
                const dependencyLabel = !requiresNative
                  ? '运行时就绪'
                  : !dependency || dependency.state === 'checking'
                    ? '检查依赖中'
                    : dependency.state === 'ready'
                      ? '运行时依赖就绪'
                      : dependency.state === 'error'
                        ? '依赖检查失败'
                        : `缺少 ${dependency.checks
                            .filter(
                              (check) =>
                                check.required && !check.available,
                            )
                            .map((check) => check.label)
                            .join(' / ')}`;
                return (
                  <article
                    key={plugin.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`查看插件 ${plugin.name}`}
                    onClick={() => setDetailPluginId(plugin.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setDetailPluginId(plugin.id);
                      }
                    }}
                    className="cursor-pointer rounded-xl border border-zinc-200 p-4 transition hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-white/10 dark:hover:border-white/20 dark:hover:bg-white/[.04]"
                  >
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-500">
                        <Package size={16} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold">{plugin.name}</h3>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] ${
                              !dependencyReady
                                ? 'bg-amber-500/10 text-amber-500'
                                : 'bg-emerald-500/10 text-emerald-500'
                            }`}
                          >
                            {dependencyLabel}
                          </span>
                          {installed && (
                            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[9px] text-blue-500">
                              {installed.enabled ? '已启用' : '已停用'}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-zinc-500">
                          {plugin.description}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3">
              <InfoCard icon={<Wrench size={18} />} title="扩展工具" />
              <InfoCard icon={<Box size={18} />} title="连接服务与 MCP" />
            </div>
          </section>
        )}

        {tab === 'market' && (
          <section className="pt-5">
            <div className="flex flex-wrap gap-1.5" aria-label="市场插件标签">
              {tags.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTag(item)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                    tag === item
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-black/[.04] text-zinc-500 hover:bg-black/[.07] dark:bg-white/[.06] dark:text-zinc-400 dark:hover:bg-white/[.1]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="mt-4 flex h-9 items-center gap-2 rounded-lg border border-zinc-200 px-2.5 text-zinc-400 dark:border-white/10">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索市场插件"
                aria-label="搜索市场插件"
                className="h-full min-w-0 flex-1 bg-transparent text-sm text-zinc-800 outline-none dark:text-zinc-200"
              />
            </label>
            <div className="mt-4 divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-white/10 dark:border-white/10">
              {market.map((plugin) => {
                const installed = plugins.some((item) => item.id === plugin.id);
                return (
                  <article key={plugin.id} className="flex items-start gap-4 py-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-400/15 to-blue-500/15 text-blue-500">
                      <Puzzle size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold">{plugin.name}</h3>
                        <span className="text-[10px] text-zinc-400">v {plugin.version} · 随包插件</span>
                        {installed && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-500">
                            <CheckCircle2 size={11} />
                            已安装
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-zinc-500">{plugin.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {plugin.tags.map((pluginTag) => (
                          <span
                            key={pluginTag}
                            className="rounded bg-black/[.04] px-1.5 py-0.5 text-[9px] text-zinc-500 dark:bg-white/[.06] dark:text-zinc-400"
                          >
                            {pluginTag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void install(plugin)}
                      disabled={runningPluginIds.has(plugin.id)}
                      aria-busy={runningPluginIds.has(plugin.id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 hover:bg-black/[.04] disabled:cursor-wait disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[.05]"
                    >
                      {runningPluginIds.has(plugin.id) ? (
                        <LoaderCircle size={12} className="animate-spin" />
                      ) : (
                        <RefreshCw size={12} />
                      )}
                      {runningPluginIds.has(plugin.id)
                        ? '安装中…'
                        : '重新安装'}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        )}
        <PluginOperationList
          operations={operations}
          onCancel={cancelPluginOperation}
          onClear={clearCompletedOperations}
        />
      </div>
      )}

      <Modal
        open={creatorOpen}
        onClose={() => {
          stopPreview();
          setCreatorOpen(false);
          setValidation('');
          setValidationReport(null);
        }}
        title="制作插件"
        width="max-w-4xl"
      >
        <div className="space-y-4 overflow-y-auto p-5">
          <p className="text-sm leading-6 text-zinc-500">
            编辑 TypeScript
            源码，为 UW 添加工具、命令、设置或提示词。文件、画布与联网工具需声明调用权限，并遵循当前会话的审批和文件访问设置。
          </p>
          <div
            role="tablist"
            aria-label="插件编辑文件"
            className="flex gap-4 border-b border-zinc-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={creatorTab === 'source'}
              onClick={() => setCreatorTab('source')}
              className={`pb-2 text-sm ${
                creatorTab === 'source'
                  ? 'border-b-2 border-current font-medium'
                  : 'text-zinc-500'
              }`}
            >
              源码
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={creatorTab === 'manifest'}
              onClick={() => setCreatorTab('manifest')}
              className={`pb-2 text-sm ${
                creatorTab === 'manifest'
                  ? 'border-b-2 border-current font-medium'
                  : 'text-zinc-500'
              }`}
            >
              插件声明
            </button>
          </div>
          {creatorTab === 'source' ? (
            <textarea
              aria-label="插件 TypeScript 源码"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              spellCheck={false}
              className="h-[min(45vh,420px)] w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-6 text-zinc-800 outline-none focus:ring-2 focus:ring-violet-400 dark:border-white/10 dark:bg-black/20 dark:text-zinc-200"
            />
          ) : (
            <textarea
              aria-label="插件 JSON 声明"
              value={manifest}
              onChange={(event) => setManifest(event.target.value)}
              spellCheck={false}
              className="h-[min(45vh,420px)] w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-6 text-zinc-800 outline-none focus:ring-2 focus:ring-violet-400 dark:border-white/10 dark:bg-black/20 dark:text-zinc-200"
            />
          )}
          {validationReport && (
            <div
              role="status"
              className="space-y-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-600 dark:text-emerald-400"
            >
              <div>
                编译通过 · {validationReport.tools.length} 个工具 ·{' '}
                {validationReport.program.compiledBytes} bytes
              </div>
              <div className="flex flex-wrap gap-1.5">
                {validationReport.tools.map((tool) => (
                  <span
                    key={tool.name}
                    className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px]"
                  >
                    {tool.name}
                  </span>
                ))}
              </div>
              <div className="font-mono text-[10px] text-emerald-600/70 dark:text-emerald-400/70">
                {validationReport.program.hash}
              </div>
            </div>
          )}
          {validation && (
            <p
              role="alert"
              className={`rounded-xl px-4 py-3 text-sm ${
                validationReport || validation.startsWith('预览')
                  ? 'bg-emerald-500/10 text-emerald-600'
                  : 'bg-rose-500/10 text-rose-500'
              }`}
            >
              {validation}
            </p>
          )}
          {previewActive && previewCapabilities.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.05] p-3">
              <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                预览能力授权
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {previewCapabilities.map((capability) => {
                  const granted =
                    previewGrantedCapabilities.includes(capability);
                  return (
                    <button
                      key={capability}
                      type="button"
                      aria-label={`${granted ? '撤销' : '授予'} ${capability} 能力 ${preview?.plugin.name ?? ''}`}
                      onClick={() =>
                        granted
                          ? revokeCapability(preview!.plugin.id, capability)
                          : grantCapabilities(preview!.plugin.id, [capability])
                      }
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] ${
                        granted
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-black/[.05] text-zinc-500 dark:bg-white/[.06]'
                      }`}
                    >
                      <ShieldCheck size={10} />
                      {capabilityLabels[capability]} ·{' '}
                      {granted ? '已授权' : '未授权'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {previewActive && preview?.plugin.tools?.length ? (
            <div className="space-y-3 rounded-xl border border-blue-500/20 bg-blue-500/[.04] p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  预览工具执行
                </div>
                <span className="text-[10px] text-zinc-500">
                  仅当前对话临时运行
                </span>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] text-zinc-500">
                  工具
                </span>
                <select
                  aria-label="预览工具"
                  value={previewTool}
                  onChange={(event) => setPreviewTool(event.target.value)}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
                >
                  {preview!.plugin.tools.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name} · {tool.description}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] text-zinc-500">
                  输入 JSON
                </span>
                <textarea
                  aria-label="预览输入 JSON"
                  value={previewInput}
                  onChange={(event) => setPreviewInput(event.target.value)}
                  spellCheck={false}
                  className="h-24 w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-xs dark:border-white/10 dark:bg-black/20"
                />
              </label>
              {previewMissingCapabilities.length > 0 && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">
                  运行前需授权：{previewMissingCapabilities.join(', ')}
                </p>
              )}
              <button
                type="button"
                disabled={
                  previewRunning ||
                  !previewTool ||
                  previewMissingCapabilities.length > 0
                }
                onClick={async () => {
                  setPreviewRunning(true);
                  setPreviewError('');
                  setPreviewResult('');
                  try {
                    const result = await invokePluginTool(
                      source,
                      previewTool,
                      JSON.parse(previewInput),
                      {
                        pluginId: preview!.plugin.id,
                        capabilities: previewGrantedCapabilities,
                        host: {
                          methods: {
                            'clipboard.readText': () =>
                              navigator.clipboard.readText(),
                            'clipboard.writeText': ([value]) =>
                              navigator.clipboard.writeText(String(value ?? '')),
                          },
                        },
                        settings: getPluginSettingsSnapshot(preview!.plugin),
                      },
                    );
                    setPreviewResult(
                      typeof result === 'string'
                        ? result
                        : JSON.stringify(result, null, 2),
                    );
                  } catch (error) {
                    setPreviewError(
                      error instanceof Error ? error.message : String(error),
                    );
                  } finally {
                    setPreviewRunning(false);
                  }
                }}
                className="SettingsAction disabled:opacity-40"
              >
                <Play size={13} />
                {previewRunning ? '执行中…' : '运行预览工具'}
              </button>
              {(previewResult || previewError) && (
                <pre
                  className={`max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border p-2.5 font-mono text-xs ${
                    previewError
                      ? 'border-rose-500/20 bg-rose-500/[.05] text-rose-500'
                      : 'border-emerald-500/20 bg-emerald-500/[.05] text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {previewError || previewResult}
                </pre>
              )}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-zinc-500">
              {operationBusy ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Sparkles size={14} />
              )}
              {operationBusy ??
                (validationReport
                  ? '校验通过'
                  : '修改后需重新校验')}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={Boolean(operationBusy)}
                onClick={async () => {
                  setOperationBusy('正在校验');
                  try {
                    await validateDraft();
                  } catch (error) {
                    setValidation(
                      error instanceof Error ? error.message : String(error),
                    );
                  } finally {
                    setOperationBusy('');
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"
              >
                <CheckCircle2 size={15} />
                校验
              </button>
              {previewActive ? (
                <button
                  type="button"
                  disabled={Boolean(operationBusy)}
                  onClick={() => {
                    stopPreview();
                    setValidation('预览已停止。');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <Square size={15} />
                  停止预览
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(operationBusy)}
                  onClick={() => void previewDraft()}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3 py-2 text-sm hover:bg-black/5 disabled:opacity-40 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <Play size={15} />
                  预览
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(operationBusy)}
                onClick={() => void installCustomPlugin()}
                className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
              >
                <Package size={15} />
                安装插件
              </button>
            </div>
          </div>
        </div>
      </Modal>
      <Modal
        open={Boolean(runtimePlugin)}
        onClose={() => setRuntimePlugin(null)}
        title={`运行插件 · ${runtimePlugin?.name ?? ''}`}
        width="max-w-2xl"
      >
        <div className="space-y-4 p-5">
          {!runtimePlugin?.tools?.length ? (
            <div className="rounded-xl border border-zinc-200 p-4 text-xs text-zinc-500 dark:border-white/10">
              该插件没有可执行的源码工具。
            </div>
          ) : (
            <>
              {runtimePlugin.capabilities?.length ? (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.05] p-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-amber-400">
                    <ShieldCheck size={14} />
                    插件能力授权
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {runtimePlugin.capabilities.map((capability) => {
                      const granted =
                        runtimeGrantedCapabilities.includes(capability);
                      return (
                        <button
                          key={capability}
                          type="button"
                          aria-label={`${granted ? '撤销' : '授予'} ${capability} 能力 ${runtimePlugin.name}`}
                          onClick={() =>
                            granted
                              ? revokeCapability(
                                  runtimePlugin.id,
                                  capability,
                                )
                              : grantCapabilities(runtimePlugin.id, [
                                  capability,
                                ])
                          }
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] ${
                            granted
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-black/[.05] text-zinc-500 hover:bg-black/[.08] dark:bg-white/[.06] dark:hover:bg-white/[.1]'
                          }`}
                        >
                          <ShieldCheck size={10} />
                          {capabilityLabels[capability]} ·{' '}
                          {granted ? '已授权' : '未授权'}
                        </button>
                      );
                    })}
                  </div>
                  {runtimeMissingCapabilities.length > 0 && (
                    <p className="mt-2 text-[10px] text-amber-600 dark:text-amber-400">
                      运行前需要授予插件声明的全部能力。
                    </p>
                  )}
                </div>
              ) : null}
              <label className="block">
                <span className="mb-1.5 block text-xs text-zinc-500">工具</span>
                <select
                  value={runtimeTool}
                  onChange={(event) => setRuntimeTool(event.target.value)}
                  className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#1b1b1d]"
                >
                  {runtimePlugin.tools.map((tool) => (
                    <option key={tool.name} value={tool.name}>
                      {tool.name} · {tool.description}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-zinc-500">
                  输入 JSON
                </span>
                <textarea
                  value={runtimeInput}
                  onChange={(event) => setRuntimeInput(event.target.value)}
                  spellCheck={false}
                  className="h-[180px] w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-5 dark:border-white/10 dark:bg-black/20"
                />
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={
                    runtimeRunning ||
                    !runtimeTool ||
                    runtimeMissingCapabilities.length > 0
                  }
                  onClick={async () => {
                    setRuntimeRunning(true);
                    setRuntimeError('');
                    setRuntimeResult('');
                    try {
                      const input = JSON.parse(runtimeInput);
                      const result = runtimePlugin.source
                        ? await invokePluginTool(
                            runtimePlugin.source,
                            runtimeTool,
                            input,
                            {
                              pluginId: runtimePlugin.id,
                              capabilities: runtimeGrantedCapabilities,
                              host: {
                                methods: {
                                  'clipboard.readText': () =>
                                    navigator.clipboard.readText(),
                                  'clipboard.writeText': ([value]) =>
                                    navigator.clipboard.writeText(
                                      String(value ?? ''),
                                    ),
                                },
                              },
                              settings:
                                getPluginSettingsSnapshot(runtimePlugin),
                            },
                          )
                        : await invokeBuiltinPluginTool(
                            runtimePlugin.id,
                            runtimeTool,
                            input,
                            getPluginSettingsSnapshot(runtimePlugin),
                          );
                      setRuntimeResult(
                        typeof result === 'string'
                          ? result
                          : JSON.stringify(result, null, 2),
                      );
                    } catch (error) {
                      setRuntimeError(
                        error instanceof Error ? error.message : String(error),
                      );
                    } finally {
                      setRuntimeRunning(false);
                    }
                  }}
                  className="SettingsAction disabled:opacity-40"
                >
                  <Play size={13} />
                  {runtimeRunning ? '执行中…' : '运行工具'}
                </button>
              </div>
              {(runtimeResult || runtimeError) && (
                <pre
                  className={`max-h-[260px] overflow-auto whitespace-pre-wrap rounded-xl border p-3 font-mono text-xs leading-5 ${
                    runtimeError
                      ? 'border-rose-500/20 bg-rose-500/[.05] text-rose-500'
                      : 'border-emerald-500/20 bg-emerald-500/[.05] text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {runtimeError || runtimeResult}
                </pre>
              )}
            </>
          )}
        </div>
      </Modal>
      <Modal
        open={removeConfirmationOpen}
        onClose={() => setRemoveConfirmationOpen(false)}
        title="确认卸载插件"
        width="max-w-md"
      >
        <div role="alertdialog" aria-modal="true">
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-300/20 dark:bg-rose-300/[.06]">
            <CircleAlert
              size={19}
              className="mt-0.5 shrink-0 text-rose-500"
            />
            <div>
              <h2 className="text-sm font-medium">
                将卸载“{detailPlugin?.name ?? ''}”
              </h2>
              <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
                卸载后可在插件市场重新安装，已保存的插件配置和权限授权会一并移除。
              </p>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRemoveConfirmationOpen(false)}
              className="h-9 rounded-xl border border-zinc-200 px-3.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              取消
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => {
                if (!detailPlugin) return;
                removePlugin(detailPlugin.id);
                setRemoveConfirmationOpen(false);
                setDetailPluginId(null);
                pushToast(
                  `插件「${detailPlugin.name}」已卸载。`,
                  'success',
                  '插件卸载',
                );
              }}
              className="h-9 rounded-xl bg-rose-600 px-3.5 text-xs font-medium text-white hover:bg-rose-700"
            >
              确认卸载
            </button>
          </div>
        </div>
      </Modal>
      <PluginDependencyInstallDialog
        pluginId={dependencyInstallerPluginId}
        onClose={() => setDependencyInstallerPluginId(null)}
        onReady={() => void refreshDependencies()}
      />
    </main>
  );
}

function PluginDetailPage({
  plugin,
  installed,
  grantedCapabilities,
  operations,
  dependencyStatus,
  onRefreshDependencies,
  onInstallDependencies,
  settingValues,
  onSettingChange,
  componentEnabled,
  onComponentToggle,
  onCancelOperation,
  onClearOperations,
  onBack,
  onEditSource,
  onRun,
  onToggle,
  onRemove,
  onReinstall,
  onToggleCapability,
  running,
}: {
  plugin: Plugin;
  installed: boolean;
  grantedCapabilities: PluginCapability[];
  operations: PluginOperation[];
  dependencyStatus?: PluginDependencyStatus;
  onRefreshDependencies: () => void;
  onInstallDependencies: () => void;
  settingValues: Record<string, string | number | boolean>;
  onSettingChange: (
    settingId: string,
    value: string | number | boolean,
  ) => void;
  componentEnabled: Record<string, boolean>;
  onComponentToggle: (componentId: string, enabled: boolean) => void;
  onCancelOperation: (id: string) => void;
  onClearOperations: () => void;
  onBack: () => void;
  onEditSource?: () => void;
  onRun: () => void;
  onToggle: () => void;
  onRemove: () => void;
  onReinstall?: () => void;
  onToggleCapability: (
    capability: PluginCapability,
    granted: boolean,
  ) => void;
  running: boolean;
}) {
  const components = pluginComponents(plugin);
  const usage = pluginUsage(plugin);
  const enabledComponents = components.filter(
    (component) =>
      componentEnabled[component.id] ?? component.defaultEnabled !== false,
  );
  const enabledToolNames = new Set(
    enabledComponents
      .filter((component) => component.id.startsWith('tool:'))
      .map((component) => component.id.slice('tool:'.length)),
  );
  const runtimeEnabled = isBuiltinPluginRuntimeEnabled(
    plugin.id,
    settingValues,
  );
  const enabledTools =
    runtimeEnabled
      ? enabledComponents.length === components.length
        ? plugin.tools ?? []
        : (plugin.tools ?? []).filter((tool) =>
            enabledToolNames.has(tool.name),
          )
      : [];
  const dependencyRequirements =
    PLUGIN_DEPENDENCY_REQUIREMENTS[plugin.id] ?? [];
  const dependencyBlocked =
    dependencyRequirements.length > 0 &&
    dependencyStatus?.state !== 'ready';
  const runtimeReady =
    installed &&
    plugin.enabled &&
    !dependencyBlocked &&
    (components.length === 0 || enabledComponents.length > 0);
  const missingCapabilities = (plugin.capabilities ?? []).filter(
    (capability) => !grantedCapabilities.includes(capability),
  );
  return (
    <div className="mx-auto w-full max-w-[1200px] pt-12">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
      >
        <ArrowLeft size={16} />
        插件列表
      </button>
      <div className="mt-8 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500">{plugin.id}</p>
          <h1
            id="plugin-detail-title"
            className="mt-2 flex items-center gap-2 text-2xl font-medium leading-8"
          >
            {plugin.name}
            <span className="rounded-full bg-zinc-100 px-2 py-1 text-xs font-normal text-zinc-500 dark:bg-white/10">
              v {plugin.version}
            </span>
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-zinc-500">
            {plugin.description || '暂无插件介绍。'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {onEditSource && (
            <button
              type="button"
              onClick={onEditSource}
              className="h-9 rounded-xl border border-zinc-200 px-3 text-xs dark:border-white/10"
            >
              编辑源码
            </button>
          )}
          <span
            className={`rounded-full px-2.5 py-1 text-xs ${
              installed
                ? plugin.enabled
                  ? dependencyBlocked
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'bg-zinc-100 text-zinc-500 dark:bg-white/10'
            }`}
          >
            {installed
              ? plugin.enabled
                ? dependencyBlocked
                  ? '需要处理'
                  : '运行中'
                : '已停用'
              : '未安装'}
          </span>
          {installed && (
            <>
              <button
                type="button"
                disabled={plugin.enabled || running}
                title={plugin.enabled ? '请先停用插件再卸载' : undefined}
                onClick={onRemove}
                className="h-9 rounded-xl border border-rose-200 px-3 text-xs text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-300/20 dark:text-rose-300 dark:hover:bg-rose-300/10"
              >
                卸载
              </button>
              <button
                type="button"
                disabled={running}
                onClick={onToggle}
                className="h-9 rounded-xl bg-zinc-900 px-3 text-xs text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {plugin.enabled ? '停用插件' : '启用插件'}
              </button>
            </>
          )}
          {!installed && onReinstall && (
            <button
              type="button"
              disabled={running}
              onClick={onReinstall}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
            >
              {running && (
                <LoaderCircle size={13} className="animate-spin" />
              )}
              {running ? '安装中…' : '重新安装'}
            </button>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Puzzle size={16} />
            插件组成部分
            <span className="text-xs font-normal text-zinc-500">
              {components.length} 项
            </span>
          </h2>
          <div className="mt-4 space-y-2">
            {components.map((component) => (
              <div
                key={component.id}
                className="rounded-lg border border-zinc-100 px-3 py-2.5 dark:border-white/[.06]"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium">{component.label}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] ${
                        installed &&
                        plugin.enabled &&
                        (componentEnabled[component.id] ??
                          component.defaultEnabled !== false)
                          ? 'text-emerald-500'
                          : 'text-zinc-400'
                      }`}
                    >
                      {installed &&
                      plugin.enabled &&
                      (componentEnabled[component.id] ??
                        component.defaultEnabled !== false)
                        ? '运行中'
                        : '已关闭'}
                    </span>
                    <Switch
                      checked={
                        componentEnabled[component.id] ??
                        component.defaultEnabled !== false
                      }
                      disabled={!installed || !plugin.enabled}
                      onChange={(enabled) =>
                        onComponentToggle(component.id, enabled)
                      }
                      label={`启用组件 ${component.label}`}
                    />
                  </div>
                </div>
                {component.description && (
                  <p className="mt-1 text-[10px] leading-4 text-zinc-500">
                    {component.description}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Wrench size={16} />
            插件用法
          </h2>
          <p className="mt-4 text-sm leading-6 text-zinc-500">
            {usage.summary}
          </p>
          {usage.steps?.length ? (
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-zinc-500">
              {usage.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
          {usage.examples?.length ? (
            <div className="mt-4 space-y-2">
              {usage.examples.map((example) => (
                <p
                  key={example}
                  className="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500 dark:bg-white/5"
                >
                  {example}
                </p>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
        <h2 className="text-sm font-medium">宿主能力与状态</h2>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-500">
          <span>Host {runtimeReady ? 'ready' : 'offline'}</span>
          <span>Client 未挂载</span>
          <span>工具 {plugin.tools?.length ?? 0}</span>
          <span>
            权限：
            {plugin.capabilities?.length
              ? plugin.capabilities.join('、')
              : '无'}
          </span>
        </div>
        {dependencyRequirements.length > 0 && (
          <div
            className="mt-4 rounded-lg border border-zinc-100 p-3 dark:border-white/[.06]"
            aria-label="插件原生依赖"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium">原生依赖</div>
                <div className="mt-0.5 text-[10px] text-zinc-500">
                  {dependencyStatus?.error ??
                    (dependencyStatus?.state === 'checking'
                      ? '正在检查本机 PATH'
                      : dependencyStatus?.state === 'ready'
                        ? '全部必需命令可用'
                        : dependencyStatus?.state === 'missing'
                          ? '缺少必需命令'
                          : '尚未完成检查')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onInstallDependencies}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-zinc-900 px-2 text-[10px] text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900"
                >
                  安装/修复依赖
                </button>
                <button
                  type="button"
                  onClick={onRefreshDependencies}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 px-2 text-[10px] hover:bg-zinc-50 dark:border-white/10 dark:hover:bg-white/5"
                >
                  <RefreshCw size={11} />
                  重新检查
                </button>
              </div>
            </div>
            <div className="mt-2 space-y-1.5">
              {(dependencyStatus?.checks ?? dependencyRequirements).map(
                (dependency) => {
                  const available =
                    'available' in dependency
                      ? dependency.available
                      : false;
                  const dependencyPath =
                    'path' in dependency ? dependency.path : undefined;
                  const dependencyVersion =
                    'version' in dependency
                      ? dependency.version
                      : undefined;
                  const dependencyError =
                    'error' in dependency
                      ? dependency.error
                      : undefined;
                  return (
                    <div
                      key={dependency.id}
                      className="flex items-center justify-between gap-3 rounded bg-zinc-50 px-2.5 py-1.5 text-[10px] dark:bg-white/5"
                    >
                      <span>{dependency.label}</span>
                      <span
                        className={
                          available
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {available
                          ? `${dependencyPath ?? '可用'}${
                              dependencyVersion
                                ? ` · ${dependencyVersion}`
                                : ''
                            }`
                          : dependencyError
                            ? dependencyError
                            : '待检查'}
                      </span>
                    </div>
                  );
                },
              )}
            </div>
          </div>
        )}
        {plugin.capabilities?.length ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {plugin.capabilities.map((capability) => {
              const granted = grantedCapabilities.includes(capability);
              return (
                <button
                  key={capability}
                  type="button"
                  aria-label={`${granted ? '撤销' : '授予'} ${capability} 能力 ${plugin.name}`}
                  onClick={() => onToggleCapability(capability, granted)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
                    granted
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <ShieldCheck size={10} />
                  {capabilityLabels[capability]} ·{' '}
                  {granted ? '已授权' : '未授权'}
                </button>
              );
            })}
          </div>
        ) : null}
        {missingCapabilities.length > 0 && installed && plugin.enabled && (
          <p className="mt-2 text-[10px] text-amber-600 dark:text-amber-400">
            Agent 调用前仍需授权：{missingCapabilities.join('、')}
          </p>
        )}
        {operations.length > 0 && (
          <PluginOperationList
            operations={operations}
            onCancel={onCancelOperation}
            onClear={onClearOperations}
            compact
          />
        )}
      </section>

      {installed && plugin.enabled && plugin.id === 'agent-team' ? (
        <AgentTeamTaskBoard plugin={plugin} />
      ) : null}

      {installed && plugin.enabled && plugin.settings?.length ? (
        <section className="mt-4 rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
          <h2 className="text-sm font-medium">插件设置</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {plugin.settings.map((setting) => {
              const value =
                settingValues[setting.id] ?? setting.defaultValue;
              return (
                <label
                  key={setting.id}
                  className="min-w-0 rounded-lg border border-zinc-100 p-3 dark:border-white/[.06]"
                >
                  <span className="block text-xs font-medium">
                    {setting.label}
                  </span>
                  {setting.description && (
                    <span className="mt-1 block text-[10px] leading-4 text-zinc-500">
                      {setting.description}
                    </span>
                  )}
                  <span className="mt-2 block">
                    {setting.kind === 'boolean' ? (
                      <Switch
                        checked={value === true}
                        onChange={(checked) =>
                          onSettingChange(setting.id, checked)
                        }
                        label={setting.label}
                      />
                    ) : setting.kind === 'select' ? (
                      <select
                        aria-label={setting.label}
                        value={String(value)}
                        onChange={(event) =>
                          onSettingChange(setting.id, event.target.value)
                        }
                        className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
                      >
                        {(setting.options ?? []).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        aria-label={setting.label}
                        type={setting.kind === 'number' ? 'number' : 'text'}
                        value={String(value)}
                        onChange={(event) =>
                          onSettingChange(
                            setting.id,
                            setting.kind === 'number'
                              ? Number(event.target.value)
                              : event.target.value,
                          )
                        }
                        className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
                      />
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      ) : null}

      {plugin.tools?.length && runtimeEnabled ? (
        <section className="mt-4 rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium">可运行工具</h2>
            <button
              type="button"
              disabled={
                !installed ||
                (!plugin.source && !hasBuiltinPluginTools(plugin.id)) ||
                !plugin.enabled ||
                enabledTools.length === 0 ||
                dependencyBlocked
              }
              onClick={onRun}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs disabled:opacity-40 dark:border-white/10"
            >
              <Play size={12} />
              运行工具
            </button>
          </div>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {plugin.tools.map((tool) => (
              <div
                key={tool.name}
                className="rounded-lg bg-zinc-50 px-3 py-2 dark:bg-white/5"
              >
                <div className="font-mono text-xs">{tool.name}</div>
                <p className="mt-1 text-[10px] text-zinc-500">
                  {tool.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function PluginOperationList({
  operations,
  onCancel,
  onClear,
  compact = false,
}: {
  operations: PluginOperation[];
  onCancel: (id: string) => void;
  onClear: () => void;
  compact?: boolean;
}) {
  if (operations.length === 0) return null;
  return (
    <section className={compact ? 'mt-4' : 'mt-8'} aria-label="插件安装操作">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">最近操作</h2>
        <button
          type="button"
          onClick={onClear}
          className="text-[10px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
        >
          清理记录
        </button>
      </div>
      <ul className="mt-3 space-y-2">
        {operations
          .slice()
          .reverse()
          .slice(0, compact ? 3 : 6)
          .map((operation) => {
            const active =
              operation.state === 'verifying' ||
              operation.state === 'applying';
            return (
              <li
                key={operation.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs dark:border-white/10 dark:bg-white/[.02]"
              >
                <div className="min-w-0">
                  <span className="font-medium">{operation.pluginId}</span>
                  <span className="ml-2 text-zinc-500">
                    {pluginOperationLabels[operation.state]}
                  </span>
                  {operation.error && (
                    <p className="mt-1 truncate text-rose-500">
                      {operation.error}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {active && (
                    <button
                      type="button"
                      onClick={() => onCancel(operation.id)}
                      className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                    >
                      取消
                    </button>
                  )}
                  {active && (
                    <LoaderCircle
                      size={14}
                      className="animate-spin text-amber-500"
                    />
                  )}
                </div>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function PluginDependencyInstallDialog({
  pluginId,
  onClose,
  onReady,
}: {
  pluginId: string | null;
  onClose: () => void;
  onReady: () => void;
}) {
  const [status, setStatus] = useState<PluginDependencyStatus>();
  const [plan, setPlan] = useState<{
    packageManager?: string;
    displayCommand?: string;
    autoInstall: boolean;
    reason: string;
  }>();
  const [loading, setLoading] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!pluginId) return;
    let cancelled = false;
    setLoading(true);
    setMessage('');
    setError('');
    setCopied(false);
    void loadPluginDependencyInstallState(pluginId)
      .then((payload) => {
        if (cancelled) return;
        setStatus(payload.status);
        setPlan(payload.plan);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pluginId]);

  const runInstall = async () => {
    if (!pluginId || !plan?.autoInstall) return;
    setInstalling(true);
    setError('');
    setMessage('');
    try {
      const payload = await installPluginDependency(pluginId);
      setStatus(payload.status);
      if (payload.state === 'ready') {
        setMessage('依赖安装完成，已重新检查。');
        onReady();
      } else {
        setError(payload.error || '安装完成，但依赖仍不可用。');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <Modal
      open={Boolean(pluginId)}
      onClose={onClose}
      title="安装插件原生依赖"
      width="max-w-xl"
    >
      <div className="space-y-4 p-5">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <LoaderCircle size={15} className="animate-spin" />
            正在检查本机依赖
          </div>
        ) : status?.state === 'ready' ? (
          <div className="rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-600 dark:text-emerald-400">
            依赖已就绪，无需安装。
          </div>
        ) : plan ? (
          <>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.05] p-4 text-sm text-zinc-600 dark:text-zinc-300">
              {plan.reason}
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-black/20">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium">
                  {plan.packageManager ?? '手动安装'}
                </span>
                {plan.displayCommand && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(plan.displayCommand ?? '')
                        .then(() => {
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 2_000);
                        });
                    }}
                    className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    {copied ? <CheckCircle2 size={12} /> : <Copy size={12} />}
                    {copied ? '已复制' : '复制命令'}
                  </button>
                )}
              </div>
              <code className="mt-2 block break-all font-mono text-xs text-zinc-700 dark:text-zinc-300">
                {plan.displayCommand ?? '请安装 FFmpeg 并确保命令位于 PATH'}
              </code>
            </div>
            {plan.autoInstall && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void runInstall()}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
                >
                  {installing ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {installing ? '安装中…' : '自动安装'}
                </button>
              </div>
            )}
          </>
        ) : null}
        {message && (
          <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function EmptyPluginState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="my-auto mt-3 flex flex-col items-center rounded-3xl border border-dashed border-white/10 bg-white/[.015] px-6 py-20 text-center">
      <div className="mb-6 grid size-[76px] place-items-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-white/[.05] dark:text-zinc-500">
        {icon}
      </div>
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="mt-3 max-w-[448px] text-sm leading-7 text-zinc-500">
        {description}
      </p>
      {action}
      <div className="mt-7 flex flex-wrap justify-center gap-5 text-xs text-zinc-500">
        <span className="flex items-center gap-2">
          <Wrench size={15} />
          扩展工具
        </span>
        <span className="flex items-center gap-2">
          <Box size={15} />
          连接服务与 MCP
        </span>
      </div>
    </div>
  );
}

function InfoCard({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm text-zinc-600 dark:border-white/10 dark:text-zinc-300">
      <span className="grid size-8 place-items-center rounded-lg bg-black/[.04] text-zinc-400 dark:bg-white/[.05]">
        {icon}
      </span>
      {title}
    </div>
  );
}

function InstalledPluginCard({
  plugin,
  onOpen,
  onToggle,
}: {
  plugin: Plugin;
  onOpen: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const tags = pluginComponents(plugin)
    .slice(0, 3)
    .map((component) => component.label);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`查看插件 ${plugin.name}`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
      className="flex min-h-[148px] min-w-0 cursor-pointer flex-col rounded-xl border border-zinc-200 bg-white p-4 text-left transition hover:-translate-y-0.5 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-white/10 dark:bg-white/[.045] dark:hover:bg-white/[.075]"
    >
      <div className="flex w-full items-center gap-3.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-zinc-200 text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          <Puzzle size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-medium leading-5">
            {plugin.name}
          </h3>
          <div className="mt-0.5 truncate text-xs text-zinc-500">
            v {plugin.version}
          </div>
        </div>
        <span onClick={(event) => event.stopPropagation()}>
          <Switch
            checked={plugin.enabled}
            onChange={onToggle}
            label={`启用插件 ${plugin.name}`}
          />
        </span>
      </div>
      <p className="mt-3 line-clamp-1 text-[13px] leading-[18px] text-zinc-500">
        {plugin.description || '暂无插件说明'}
      </p>
      <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
          用户管理
        </span>
        {tags.map((tag) => (
          <span
            key={tag}
            className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-500 dark:bg-white/10 dark:text-zinc-400"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

