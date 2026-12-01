'use client';

import {
  ChevronDown,
  Eye,
  EyeOff,
  Folder,
  GripVertical,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  Sparkles,
  SunMedium,
  Trash2,
  UserRound,
  Wand2,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { useShellStore } from '@/features/app-shell/shell-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import {
  createRunningHubApiKey,
  runningHubActiveKey,
  runningHubBaseUrl,
  runningHubSiteLabel,
  useWorkflowAppStore,
} from '@/features/workflows/workflow-app-store';
import { synchronizeRunningHubApp } from '@/lib/workflow-app-sync';
import type {
  ApiKeyColor,
  RunningHubSite,
  RunningHubSiteCredentials,
  WorkflowApp,
  WorkflowAppParameter,
  WorkflowCategory,
} from '@/lib/types';

const keyColorClasses: Record<ApiKeyColor, string> = {
  violet: 'bg-violet-500',
  blue: 'bg-blue-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  cyan: 'bg-cyan-500',
  orange: 'bg-orange-500',
  zinc: 'bg-zinc-500',
};

const keyColors = Object.keys(keyColorClasses) as ApiKeyColor[];

const categoryIcons = {
  Wand2,
  Sparkles,
  UserRound,
  SunMedium,
  Wrench,
  Folder,
} as const;

function extractAppId(value: string) {
  const source = value.trim();
  if (!source) return '';
  try {
    const url = new URL(source);
    const query =
      url.searchParams.get('appId') ??
      url.searchParams.get('appid') ??
      url.searchParams.get('id') ??
      url.searchParams.get('workflowId');
    if (query) return query;
    return (
      url.pathname
        .split('/')
        .filter(Boolean)
        .reverse()
        .find((segment) => /^[\w-]{3,}$/.test(segment)) ?? ''
    );
  } catch {
    return source.match(/([\w-]{3,})$/)?.[1] ?? '';
  }
}

function appIdFor(app: WorkflowApp) {
  return (
    app.platformData?.appId ||
    extractAppId(app.platformData?.appUrl ?? '') ||
    app.id.replace(/^runninghub-/, '')
  );
}

function appUrlFor(app: WorkflowApp, site: RunningHubSite) {
  const appId = appIdFor(app);
  return appId
    ? `${runningHubBaseUrl(site)}/openapi/v2/run/ai-app/${encodeURIComponent(appId)}`
    : app.platformData?.appUrl ?? '';
}

export function RunningHubSettings() {
  const pushToast = useShellStore((state) => state.pushToast);
  const workflowApps = useWorkflowAppStore((state) => state.workflowApps);
  const workflowCategories = useWorkflowAppStore(
    (state) => state.workflowCategories,
  );
  const config = useWorkflowAppStore(
    (state) => state.runningHubWorkflowConfig,
  );
  const setSite = useWorkflowAppStore(
    (state) => state.setRunningHubWorkflowSite,
  );
  const setCredentials = useWorkflowAppStore(
    (state) => state.setRunningHubWorkflowSiteCredentials,
  );
  const addApp = useWorkflowAppStore((state) => state.addWorkflowApp);
  const updateApp = useWorkflowAppStore((state) => state.updateWorkflowApp);
  const removeApp = useWorkflowAppStore((state) => state.removeWorkflowApp);
  const reorderApps = useWorkflowAppStore(
    (state) => state.reorderWorkflowApps,
  );
  const restoreDefaults = useWorkflowAppStore(
    (state) => state.restoreWorkflowDefaults,
  );
  const [editingApp, setEditingApp] = useState<WorkflowApp | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const activeSite = config.activeSite;
  const credentials = config.sites[activeSite];
  const activeKey = runningHubActiveKey(config);
  const siteApps = useMemo(
    () =>
      workflowApps
        .filter((app) => app.provider === 'RunningHUB')
        .map((app) => ({
          ...app,
          platformData: {
            ...app.platformData,
            appUrl: appUrlFor(app, activeSite),
          },
        })),
    [activeSite, workflowApps],
  );
  const categoryMap = useMemo(
    () =>
      new Map(workflowCategories.map((category) => [category.key, category])),
    [workflowCategories],
  );
  const groupedApps = useMemo(() => {
    const groups = new Map<string, WorkflowApp[]>();
    for (const app of siteApps) {
      groups.set(app.category || '__ungrouped__', [
        ...(groups.get(app.category || '__ungrouped__') ?? []),
        app,
      ]);
    }
    return Array.from(groups.entries());
  }, [siteApps]);

  const saveCredentials = (next: RunningHubSiteCredentials) => {
    setCredentials(activeSite, next);
  };

  const openCreate = () => {
    setEditingApp({
      id: `runninghub-custom-${Date.now()}`,
      name: '',
      description: '',
      provider: 'RunningHUB',
      outputType: 'image',
      category: workflowCategories[0]?.key ?? 'utility',
      params: [],
      requiresPrompt: false,
      requiresInputImage: false,
      maxInputImages: 0,
      imageUploadStrategy: 'runninghub',
      platformData: {
        appId: '',
        appUrl: '',
      },
    });
    setEditorOpen(true);
  };

  const syncApp = async (app: WorkflowApp) => {
    if (!activeKey?.key.trim()) {
      pushToast(
        `${runningHubSiteLabel(activeSite)}尚未配置 Key。`,
        'error',
        '同步应用',
      );
      return;
    }
    const appUrl = appUrlFor(app, activeSite);
    if (!extractAppId(appUrl)) {
      pushToast('应用缺少 RunningHUB URL 或 appId。', 'error', '同步应用');
      return;
    }
    setSyncingId(app.id);
    try {
      const synchronized = await synchronizeRunningHubApp({
        appUrl,
        apiKey: activeKey.key,
        site: activeSite,
      });
      updateApp(app.id, {
        ...synchronized,
        id: app.id,
        name: app.name || synchronized.name,
        description: app.description || synchronized.description,
        category: app.category || synchronized.category,
      });
      recordRuntimeLog('INFO', 'workflow-schema', `已同步 ${app.name}`, {
        appId: appIdFor(app),
        site: activeSite,
        parameterCount: synchronized.params.length,
      });
      pushToast(`应用 ${app.name} 同步成功。`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRuntimeLog('ERROR', 'workflow-schema', message, {
        appId: appIdFor(app),
        site: activeSite,
      });
      pushToast(message, 'error', '同步应用失败');
    } finally {
      setSyncingId(null);
    }
  };

  const saveApp = (app: WorkflowApp) => {
    if (!app.name.trim()) {
      pushToast('应用名称不能为空。', 'error', '保存应用');
      return;
    }
    if (!extractAppId(app.platformData?.appUrl ?? '')) {
      pushToast('请填写有效的 RunningHUB 应用 URL 或 appId。', 'error', '保存应用');
      return;
    }
    const normalized = {
      ...app,
      name: app.name.trim(),
      description: app.description?.trim() || undefined,
      platformData: {
        ...app.platformData,
        appId: appIdFor(app),
        appUrl: app.platformData?.appUrl || appUrlFor(app, activeSite),
      },
    };
    if (workflowApps.some((item) => item.id === app.id)) {
      updateApp(app.id, normalized);
    } else {
      addApp(normalized);
    }
    setEditorOpen(false);
    setEditingApp(null);
    pushToast('应用配置已保存。', 'success');
  };

  const deleteApp = (app: WorkflowApp) => {
    if (!window.confirm(`确认删除应用「${app.name}」吗？`)) return;
    removeApp(app.id);
    pushToast('应用已删除。', 'success');
  };

  const restore = () => {
    if (!window.confirm('确认恢复默认应用列表？你自定义添加的应用将被移除。')) {
      return;
    }
    restoreDefaults();
    pushToast('已恢复默认工作流应用。', 'success');
  };

  return (
    <div className="space-y-4">
      <RunningHubCredentialsCard
        site={activeSite}
        credentials={credentials}
        onSiteChange={setSite}
        onChange={saveCredentials}
      />
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          应用列表
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={restore}
            className="h-[30px] rounded-lg border border-amber-400 px-3 text-xs text-amber-700 transition-colors hover:bg-amber-50 dark:border-amber-400/40 dark:text-amber-300 dark:hover:bg-amber-500/15"
          >
            恢复默认
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="h-7 rounded-lg bg-blue-500 px-3 text-xs text-white transition-colors hover:bg-blue-600 dark:bg-blue-500/25 dark:text-blue-200 dark:hover:bg-blue-500/35"
          >
            添加应用
          </button>
        </div>
      </div>
      <div className="space-y-1">
        {groupedApps.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 px-3 py-4 text-xs text-zinc-500 dark:border-white/10">
            暂无工作流应用，点击“添加应用”创建。
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white/70 dark:border-white/10 dark:bg-white/5">
            <div className="max-h-[520px] overflow-y-auto px-1 py-1">
              {groupedApps.map(([categoryKey, apps]) => {
                const category =
                  categoryMap.get(categoryKey) ??
                  ({
                    key: categoryKey,
                    label: categoryKey === '__ungrouped__' ? '未分类' : categoryKey,
                    iconType: 'lucide',
                    iconName: 'Folder',
                  } satisfies WorkflowCategory);
                return (
                  <section key={categoryKey}>
                    <CategoryHeader category={category} count={apps.length} />
                    <div className="space-y-1">
                      {apps.map((app) => (
                        <RunningHubAppRow
                          key={app.id}
                          app={app}
                          syncing={syncingId === app.id}
                          dragging={draggingId === app.id}
                          onDragStart={() => setDraggingId(app.id)}
                          onDragEnd={() => setDraggingId(null)}
                          onDrop={() => {
                            if (!draggingId || draggingId === app.id) return;
                            const ids = siteApps.map((item) => item.id);
                            const from = ids.indexOf(draggingId);
                            const to = ids.indexOf(app.id);
                            if (from < 0 || to < 0) return;
                            ids.splice(to, 0, ids.splice(from, 1)[0]);
                            reorderApps('RunningHUB', ids);
                            setDraggingId(null);
                          }}
                          onSync={() => void syncApp(app)}
                          onEdit={() => {
                            setEditingApp(structuredClone(app));
                            setEditorOpen(true);
                          }}
                          onDelete={() => deleteApp(app)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <RunningHubAppEditor
        open={editorOpen}
        app={editingApp}
        categories={workflowCategories}
        apiKey={activeKey?.key ?? ''}
        site={activeSite}
        onClose={() => {
          setEditorOpen(false);
          setEditingApp(null);
        }}
        onSave={saveApp}
      />
    </div>
  );
}

function RunningHubCredentialsCard({
  site,
  credentials,
  onSiteChange,
  onChange,
}: {
  site: RunningHubSite;
  credentials: RunningHubSiteCredentials;
  onSiteChange: (site: RunningHubSite) => void;
  onChange: (credentials: RunningHubSiteCredentials) => void;
}) {
  const [showKey, setShowKey] = useState(false);
  const [keyMenuOpen, setKeyMenuOpen] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const activeKey =
    credentials.apiKeys.find(
      (entry) => entry.id === credentials.activeKeyId,
    ) ?? credentials.apiKeys[0];
  const currentLabel = activeKey?.label ?? '';

  useEffect(() => {
    setLabelDraft('');
    setKeyMenuOpen(false);
    setShowKey(false);
  }, [activeKey?.id, site]);

  const updateKey = (
    id: string,
    patch: Partial<(typeof credentials.apiKeys)[number]>,
  ) =>
    onChange({
      ...credentials,
      apiKeys: credentials.apiKeys.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    });

  const addKey = () => {
    const entry = createRunningHubApiKey(credentials.apiKeys.length);
    onChange({
      apiKeys: [...credentials.apiKeys, entry],
      activeKeyId: entry.id,
    });
    setKeyMenuOpen(false);
  };

  const removeKey = (id: string) => {
    const apiKeys = credentials.apiKeys.filter((entry) => entry.id !== id);
    onChange({
      apiKeys,
      ...(apiKeys[0] ? { activeKeyId: apiKeys[0].id } : {}),
    });
  };

  return (
    <div className="rounded-lg border border-zinc-200 bg-white/80 p-4 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.045]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            RunningHUB
          </div>
          <div className="mt-0.5 text-[11px] leading-[22px] text-zinc-500">
            工作流、上传与轮询使用当前站点凭据
          </div>
        </div>
        <div className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-white/10 dark:bg-black/20">
          {(['cn', 'ai'] as RunningHubSite[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={site === value}
              onClick={() => onSiteChange(value)}
              className={`min-w-[68px] rounded-md px-2.5 py-1.5 text-xs font-medium transition-[background-color,color,transform,box-shadow] active:scale-[0.97] ${
                site === value
                  ? 'bg-white text-zinc-950 shadow-sm dark:bg-white/15 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {runningHubSiteLabel(value)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-[15px] flex items-center gap-2">
        <div className="flex min-h-10 w-[185px] shrink-0 items-center gap-2 rounded-lg border border-zinc-200 bg-white/80 px-2.5 py-2 dark:border-white/10 dark:bg-white/[0.045]">
          <span
            className={`size-2.5 shrink-0 rounded-full ${
              keyColorClasses[activeKey?.color ?? 'zinc']
            }`}
          />
          <input
            value={labelDraft || currentLabel}
            disabled={!activeKey}
            aria-label="RunningHUB Key 标签"
            onChange={(event) => setLabelDraft(event.target.value)}
            onFocus={() => setLabelDraft(currentLabel)}
            onBlur={() => {
              if (!activeKey) return;
              updateKey(activeKey.id, {
                label: labelDraft.trim() || '未命名 Key',
              });
              setLabelDraft('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') {
                setLabelDraft(currentLabel);
                event.currentTarget.blur();
              }
            }}
            placeholder="标签"
            className="min-w-0 w-full bg-transparent text-xs font-semibold outline-none disabled:opacity-50"
          />
        </div>
        <div className="relative min-w-0 flex-1">
          <input
            type={showKey ? 'text' : 'password'}
            value={activeKey?.key ?? ''}
            disabled={!activeKey}
            aria-label="RunningHUB API Key"
            onChange={(event) => {
              if (activeKey) updateKey(activeKey.id, { key: event.target.value });
            }}
            placeholder={activeKey ? '输入 RunningHUB API Key' : '请先添加 Key'}
            className="uw-password-field w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-16 text-sm outline-none disabled:opacity-60 dark:border-white/10 dark:bg-black/20"
          />
          <KeyRound
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
            <button
              type="button"
              disabled={!activeKey}
              onClick={() => setShowKey((current) => !current)}
              title={showKey ? '隐藏 Key' : '显示 Key'}
              aria-label={showKey ? '隐藏 RunningHUB Key' : '显示 RunningHUB Key'}
              className="grid size-[27px] place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button
              type="button"
              onClick={() => setKeyMenuOpen((current) => !current)}
              title="管理 Key"
              aria-label="管理 RunningHUB Key"
              aria-expanded={keyMenuOpen}
              className="grid size-[27px] place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              <ChevronDown
                size={15}
                className={`transition-transform ${keyMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
          {keyMenuOpen && (
            <div className="absolute right-0 top-full z-50 mt-1 w-full min-w-[260px] overflow-hidden rounded-lg border border-zinc-200 bg-white/95 py-1 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-zinc-900/95">
              {credentials.apiKeys.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex items-center gap-2 px-2 py-1.5 ${
                    entry.id === activeKey?.id
                      ? 'bg-zinc-100 dark:bg-white/[.08]'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChange({ ...credentials, activeKeyId: entry.id });
                      setKeyMenuOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-zinc-600 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
                  >
                    <span
                      className={`size-2.5 shrink-0 rounded-full ${
                        keyColorClasses[entry.color]
                      }`}
                    />
                    <span className="truncate">{entry.label}</span>
                    {entry.id === activeKey?.id && (
                      <span className="ml-auto text-emerald-500">✓</span>
                    )}
                  </button>
                  <div className="flex items-center gap-0.5" aria-label="标签颜色">
                    {keyColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => updateKey(entry.id, { color })}
                        title={`颜色：${color}`}
                        className={`size-3.5 rounded-full ${keyColorClasses[color]} ${
                          entry.color === color
                            ? 'ring-2 ring-blue-400 ring-offset-1 ring-offset-transparent'
                            : 'opacity-45 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeKey(entry.id)}
                    title="删除 Key"
                    aria-label={`删除 RunningHUB Key ${entry.label}`}
                    className="rounded-md p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addKey}
                className="mt-1 flex w-full items-center justify-center gap-1.5 border-t border-zinc-100 px-3 py-2 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-white/5 dark:text-zinc-400 dark:hover:bg-white/5"
              >
                <Plus size={14} />
                添加 Key
              </button>
            </div>
          )}
        </div>
      </div>
      {credentials.apiKeys.length === 0 && (
        <div className="mt-[7px] text-[11px] leading-[22px] text-amber-700 dark:text-amber-400/90">
          {runningHubSiteLabel(site)}尚未配置 Key，相关请求将被拦截
        </div>
      )}
    </div>
  );
}

function CategoryHeader({
  category,
  count,
}: {
  category: WorkflowCategory;
  count: number;
}) {
  const Icon = categoryIcons[
    (category.iconName ?? 'Folder') as keyof typeof categoryIcons
  ] ?? Folder;
  return (
    <div className="sticky top-0 z-10 mb-[2px] flex items-center gap-2 bg-white/95 px-3 py-1.5 text-[11px] font-medium leading-[22px] text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
      <Icon size={12} />
      <span>{category.label}</span>
      <span className="ml-auto font-mono opacity-60">{count}</span>
    </div>
  );
}

function RunningHubAppRow({
  app,
  syncing,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
  onSync,
  onEdit,
  onDelete,
}: {
  app: WorkflowApp;
  syncing: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onSync: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={(event) => {
        onDragStart();
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
      className={`flex min-h-[82px] items-center gap-1 rounded-lg px-1 transition-colors ${
        dragging ? 'pointer-events-none opacity-70' : ''
      }`}
    >
      <button
        type="button"
        title="拖拽排序"
        aria-label={`拖拽 ${app.name}`}
        className="shrink-0 cursor-grab rounded p-1 text-zinc-400 hover:bg-black/5 hover:text-zinc-700 active:cursor-grabbing dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-300"
      >
        <GripVertical size={14} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5">
          <div className="flex min-w-0 items-center gap-0">
            <div className="mr-0 grid size-6 shrink-0 place-items-center rounded bg-black/5 text-zinc-500 dark:bg-white/5 dark:text-zinc-400">
              <Sparkles size={14} />
            </div>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {app.name}
                </div>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    app.outputType === 'video'
                      ? 'bg-purple-500/10 text-purple-500'
                      : app.outputType === 'audio'
                        ? 'bg-orange-500/10 text-orange-500'
                        : 'bg-blue-500/10 text-blue-500'
                  }`}
                >
                  {app.outputType.toUpperCase()}
                </span>
              </div>
              <div className="mt-1 truncate text-[10px] leading-[22px] text-zinc-500">
                {app.description || '未填写应用说明'} · 参数 {app.params.length} 个
              </div>
            </div>
          </div>
          <div className="ml-3 flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onSync}
              disabled={syncing}
              title="从 RunningHUB 重新拉取应用参数 Schema"
              className="rounded px-2 py-1 text-xs text-zinc-700 hover:bg-black/5 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              {syncing ? (
                <LoaderCircle size={13} className="animate-spin" />
              ) : (
                '同步'
              )}
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="rounded px-2 py-1 text-xs text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              编辑
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-300"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function RunningHubAppEditor({
  open,
  app,
  categories,
  apiKey,
  site,
  onClose,
  onSave,
}: {
  open: boolean;
  app: WorkflowApp | null;
  categories: WorkflowCategory[];
  apiKey: string;
  site: RunningHubSite;
  onClose: () => void;
  onSave: (app: WorkflowApp) => void;
}) {
  const [draft, setDraft] = useState<WorkflowApp | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !app) {
      setDraft(null);
      setError('');
      return;
    }
    setDraft(structuredClone(app));
    setError('');
  }, [app, open]);

  if (!app) return null;
  const value = draft?.id === app.id ? draft : app;

  const update = (patch: Partial<WorkflowApp>) =>
    setDraft({ ...value, ...patch });
  const updatePlatform = (
    patch: Partial<NonNullable<WorkflowApp['platformData']>>,
  ) =>
    update({
      platformData: {
        ...value.platformData,
        ...patch,
      },
    });
  const updateParameter = (
    index: number,
    patch: Partial<WorkflowAppParameter>,
  ) =>
    update({
      params: value.params.map((parameter, current) =>
        current === index ? { ...parameter, ...patch } : parameter,
      ),
    });

  const sync = async () => {
    if (!apiKey.trim()) {
      setError(`${runningHubSiteLabel(site)}尚未配置 RunningHUB API Key`);
      return;
    }
    setSyncing(true);
    setError('');
    try {
      const synchronized = await synchronizeRunningHubApp({
        appUrl: value.platformData?.appUrl ?? '',
        apiKey,
        site,
      });
      setDraft({
        ...synchronized,
        id: value.id,
        name: value.name || synchronized.name,
        description: value.description || synchronized.description,
        category: value.category || synchronized.category,
      });
    } catch (syncError) {
      setError(
        syncError instanceof Error ? syncError.message : String(syncError),
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="编辑工作流应用"
      width="max-w-[960px]"
    >
      <div className="flex max-h-[calc(100vh-120px)] flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void sync()}
              disabled={syncing}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 px-3 text-xs disabled:opacity-50 dark:border-white/10"
            >
              {syncing ? (
                <LoaderCircle size={13} className="animate-spin" />
              ) : (
                <RefreshCw size={13} />
              )}
              同步 Schema
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <EditorField
              label="应用名称"
              value={value.name}
              onChange={(name) => update({ name })}
              placeholder="例如：Flux2精修渲染放大"
            />
            <EditorField
              label="RunningHUB URL / appId"
              value={value.platformData?.appUrl ?? ''}
              onChange={(appUrl) =>
                updatePlatform({
                  appUrl,
                  appId: extractAppId(appUrl),
                })
              }
              placeholder="https://www.runninghub.cn/ai-detail/..."
            />
            <label>
              <span className="mb-1 block text-xs text-zinc-500">分类</span>
              <select
                value={value.category}
                onChange={(event) => update({ category: event.target.value })}
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
              >
                {categories.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="mb-1 block text-xs text-zinc-500">输出类型</span>
              <select
                value={value.outputType}
                onChange={(event) => update({ outputType: event.target.value })}
                className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
              >
                <option value="image">IMAGE</option>
                <option value="video">VIDEO</option>
                <option value="audio">AUDIO</option>
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs text-zinc-500">说明</span>
              <textarea
                value={value.description ?? ''}
                onChange={(event) => update({ description: event.target.value })}
                rows={2}
                className="w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-white/10 dark:bg-white/5"
              />
            </label>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                参数 Schema（{value.params.length}）
              </div>
              <button
                type="button"
                onClick={() =>
                  update({
                    params: [
                      ...value.params,
                      {
                        id: `${value.params.length + 1}.value`,
                        label: `参数 ${value.params.length + 1}`,
                        type: 'string',
                        required: false,
                        visible: true,
                        uiPlacement: 'settings',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-300"
              >
                <Plus size={12} />
                添加参数
              </button>
            </div>
            <div className="max-h-[320px] space-y-2 overflow-y-auto rounded-xl border border-zinc-200 p-2 dark:border-white/10">
              {value.params.length === 0 ? (
                <div className="px-3 py-4 text-xs text-zinc-500">
                  暂无参数，点击“同步 Schema”获取。
                </div>
              ) : (
                value.params.map((parameter, index) => (
                  <div
                    key={`${parameter.id}-${index}`}
                    className="grid grid-cols-2 gap-2 rounded-lg bg-black/[.02] p-2 dark:bg-white/[.03]"
                  >
                    <EditorField
                      label="ID"
                      value={parameter.id}
                      onChange={(id) => updateParameter(index, { id })}
                    />
                    <EditorField
                      label="显示名"
                      value={parameter.label}
                      onChange={(label) => updateParameter(index, { label })}
                    />
                    <label>
                      <span className="mb-1 block text-[10px] text-zinc-500">
                        类型
                      </span>
                      <select
                        value={parameter.type}
                        onChange={(event) =>
                          updateParameter(index, { type: event.target.value })
                        }
                        className="h-8 w-full rounded-lg border border-zinc-200 bg-white px-2 text-xs dark:border-white/10 dark:bg-white/5"
                      >
                        {[
                          'string',
                          'text',
                          'int',
                          'float',
                          'boolean',
                          'select',
                          'image',
                          'video',
                          'audio',
                        ].map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </label>
                    <EditorField
                      label="默认值"
                      value={String(parameter.defaultValue ?? '')}
                      onChange={(defaultValue) =>
                        updateParameter(index, { defaultValue })
                      }
                    />
                    <label className="col-span-2">
                      <span className="mb-1 block text-[10px] text-zinc-500">
                        选项（每行一个，实际值 = 展示值）
                      </span>
                      <textarea
                        value={(parameter.options ?? [])
                          .map((option) =>
                            option.label === option.value
                              ? option.value
                              : `${option.value} = ${option.label}`,
                          )
                          .join('\n')}
                        onChange={(event) =>
                          updateParameter(index, {
                            options: event.target.value
                              .split('\n')
                              .map((line) => line.trim())
                              .filter(Boolean)
                              .map((line) => {
                                const [optionValue, optionLabel] = line
                                  .split('=')
                                  .map((part) => part.trim());
                                return {
                                  value: optionValue,
                                  label: optionLabel || optionValue,
                                };
                              }),
                          })
                        }
                        rows={2}
                        className="w-full resize-y rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-white/5"
                      />
                    </label>
                    <div className="col-span-2 flex items-center gap-4 text-xs">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={parameter.required !== false}
                          onChange={(event) =>
                            updateParameter(index, {
                              required: event.target.checked,
                            })
                          }
                        />
                        必填
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={parameter.visible !== false}
                          onChange={(event) =>
                            updateParameter(index, {
                              visible: event.target.checked,
                            })
                          }
                        />
                        显示
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          update({
                            params: value.params.filter(
                              (_, current) => current !== index,
                            ),
                          })
                        }
                        className="ml-auto inline-flex items-center gap-1 text-red-500"
                      >
                        <Trash2 size={12} />
                        删除参数
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          {error && <div className="text-xs text-red-500">{error}</div>}
        </div>
        <div className="flex justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg px-3 text-xs text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onSave(value)}
            className="h-8 rounded-lg bg-blue-500 px-3 text-xs text-white hover:bg-blue-600 dark:bg-blue-500/25 dark:text-blue-200 dark:hover:bg-blue-500/35"
          >
            保存
          </button>
        </div>
      </div>
    </Modal>
  );
}

function EditorField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs text-zinc-500">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-white/10 dark:bg-white/5"
      />
    </label>
  );
}
