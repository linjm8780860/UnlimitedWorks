'use client';

import {
  CheckCircle2,
  Folder,
  GripVertical,
  LoaderCircle,
  Server,
  Upload,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import {
  useWorkflowAppStore,
} from '@/features/workflows/workflow-app-store';
import {
  checkComfyUiStatus,
  listComfyUiWorkflows,
  synchronizeComfyUiWorkflow,
} from '@/lib/comfyui-service';
import type {
  WorkflowApp,
  WorkflowCategory,
} from '@/lib/types';

type ComfyUiStatus = {
  online: boolean;
  version?: string;
  device?: string;
  vram?: number;
  error?: string;
};

export function ComfyUiSettings() {
  const settings = useSettingsStore();
  const pushToast = useShellStore((state) => state.pushToast);
  const workflowApps = useWorkflowAppStore((state) => state.workflowApps);
  const categories = useWorkflowAppStore((state) => state.workflowCategories);
  const addApp = useWorkflowAppStore((state) => state.addWorkflowApp);
  const updateApp = useWorkflowAppStore((state) => state.updateWorkflowApp);
  const removeApp = useWorkflowAppStore((state) => state.removeWorkflowApp);
  const reorderApps = useWorkflowAppStore(
    (state) => state.reorderWorkflowApps,
  );
  const restoreDefaults = useWorkflowAppStore(
    (state) => state.restoreWorkflowDefaults,
  );
  const [status, setStatus] = useState<ComfyUiStatus>({ online: false });
  const [checking, setChecking] = useState(false);
  const [workflows, setWorkflows] = useState<string[]>([]);
  const [workflowPickerOpen, setWorkflowPickerOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [editingApp, setEditingApp] = useState<WorkflowApp | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const baseUrl = settings.apiChannels.comfyui.baseUrl || 'http://127.0.0.1:8188';
  const comfyApps = useMemo(
    () => workflowApps.filter((app) => app.provider === 'ComfyUI'),
    [workflowApps],
  );
  const groupedApps = useMemo(() => {
    const groupMap = new Map<string, WorkflowApp[]>();
    for (const app of comfyApps) {
      groupMap.set(app.category || 'utility', [
        ...(groupMap.get(app.category || 'utility') ?? []),
        app,
      ]);
    }
    return Array.from(groupMap.entries());
  }, [comfyApps]);

  const updateBaseUrl = (value: string) => {
    settings.updateSettings({
      apiChannels: {
        ...settings.apiChannels,
        comfyui: {
          ...settings.apiChannels.comfyui,
          baseUrl: value,
        },
      },
    });
  };

  const checkStatus = async () => {
    setChecking(true);
    try {
      const next = await checkComfyUiStatus(baseUrl);
      setStatus(next);
      if (!next.online && next.error) setMessage(next.error);
    } catch (error) {
      setStatus({ online: false });
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkStatus();
    const interval = window.setInterval(() => {
      void checkStatus();
    }, 10_000);
    return () => window.clearInterval(interval);
    // The server URL change intentionally restarts connectivity polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl]);

  const importWorkflow = async (workflowName: string) => {
    setImporting(true);
    setWorkflowPickerOpen(false);
    setMessage(`正在导入: ${workflowName}`);
    try {
      const app = await synchronizeComfyUiWorkflow(baseUrl, workflowName);
      const existing = workflowApps.find(
        (item) =>
          item.platformData?.workflowName === workflowName &&
          item.provider === 'ComfyUI',
      );
      if (existing) {
        updateApp(existing.id, { ...app, id: existing.id });
      } else {
        addApp(app);
      }
      setMessage(`已导入: ${app.name}`);
      pushToast(`工作流 ${app.name} 已导入。`, 'success');
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      setMessage(`导入失败: ${errorMessage}`);
      pushToast(errorMessage, 'error', '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const openWorkflowPicker = async () => {
    setMessage('');
    try {
      setWorkflows(await listComfyUiWorkflows(baseUrl));
      setWorkflowPickerOpen(true);
    } catch (error) {
      setMessage(
        `获取工作流列表失败: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };

  const syncApplication = async (app: WorkflowApp) => {
    const workflowName = app.platformData?.workflowName;
    if (!workflowName) {
      setMessage('缺少工作流名称');
      return;
    }
    setSyncingId(app.id);
    setMessage('');
    try {
      const synchronized = await synchronizeComfyUiWorkflow(
        baseUrl,
        workflowName,
      );
      updateApp(app.id, {
        ...synchronized,
        id: app.id,
        name: app.name || synchronized.name,
        description: app.description || synchronized.description,
        category: app.category || synchronized.category,
        platformData: {
          ...synchronized.platformData,
          workflowName,
        },
      });
      setMessage(`应用 ${app.name} 同步成功`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setSyncingId(null);
    }
  };

  const saveApplication = (app: WorkflowApp) => {
    if (!app.name.trim() || !app.platformData?.workflowName?.trim()) {
      pushToast('请填写应用名称和工作流文件。', 'error', '保存应用');
      return;
    }
    const normalized = {
      ...app,
      name: app.name.trim(),
      provider: 'ComfyUI',
      platformData: {
        ...app.platformData,
        workflowName: app.platformData.workflowName.trim(),
      },
    };
    if (workflowApps.some((item) => item.id === app.id)) {
      updateApp(app.id, normalized);
    } else {
      addApp(normalized);
    }
    setEditorOpen(false);
    setEditingApp(null);
    setMessage('应用配置已保存');
  };

  const restore = () => {
    if (!window.confirm('确认恢复默认应用列表？你自定义添加的应用将被移除。')) {
      return;
    }
    restoreDefaults();
    setMessage('已恢复默认应用列表');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-zinc-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
            ComfyUI 服务器
          </div>
          <div className="flex items-center gap-2">
            {status.online ? (
              <div className="flex items-center gap-1.5">
                <CheckCircle2 size={12} className="text-emerald-400" />
                <span className="text-[10px] text-emerald-400">
                  v{status.version ?? '-'} · {status.device ?? 'Unknown'}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <XCircle size={12} className="text-red-400" />
                <span className="text-[10px] text-red-400">离线</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void checkStatus()}
              disabled={checking}
              className="h-[26px] rounded px-2 text-[10px] text-zinc-500 hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              {checking ? (
                <LoaderCircle size={10} className="animate-spin" />
              ) : (
                '测试'
              )}
            </button>
          </div>
        </div>
        <input
          type="text"
          value={baseUrl}
          aria-label="ComfyUI 服务器地址"
          onChange={(event) => updateBaseUrl(event.target.value)}
          placeholder="http://127.0.0.1:8188"
          className="mt-3 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none dark:border-white/10 dark:bg-black/30 dark:text-zinc-100"
        />
        <button
          type="button"
          onClick={() => void openWorkflowPicker()}
          disabled={!status.online || importing}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-blue-400 px-3 py-2 text-xs text-blue-600 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:text-zinc-400 dark:border-blue-400/40 dark:text-blue-300 dark:hover:bg-blue-500/15 dark:disabled:border-white/5 dark:disabled:text-zinc-600"
        >
          {importing ? (
            <LoaderCircle size={14} className="animate-spin" />
          ) : (
            <Upload size={14} />
          )}
          {importing ? '导入中...' : '从 ComfyUI 导入工作流'}
        </button>
      </div>

      {workflowPickerOpen && (
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-400/30 dark:bg-blue-500/5">
          <div className="mb-2 text-xs font-medium text-blue-700 dark:text-blue-300">
            选择工作流:
          </div>
          {workflows.map((workflow) => (
            <button
              key={workflow}
              type="button"
              onClick={() => void importWorkflow(workflow)}
              className="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-700 hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
            >
              {workflow.replace(/\.json$/i, '')}
            </button>
          ))}
          {workflows.length === 0 && (
            <div className="px-3 py-2 text-xs text-zinc-500">
              未找到 ComfyUI 工作流文件。
            </div>
          )}
          <button
            type="button"
            onClick={() => setWorkflowPickerOpen(false)}
            className="w-full rounded-lg px-3 py-1.5 text-[10px] text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
          >
            取消
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
          应用列表
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={restore}
            className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-50 dark:border-amber-400/40 dark:text-amber-300 dark:hover:bg-amber-500/15"
          >
            恢复默认
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingApp({
                id: `comfyui-custom-${Date.now()}`,
                name: '',
                description: '',
                provider: 'ComfyUI',
                outputType: 'image',
                category: categories[0]?.key ?? 'utility',
                params: [],
                imageUploadStrategy: 'local',
                platformData: { workflowName: '' },
              });
              setEditorOpen(true);
            }}
            className="rounded-lg bg-blue-500 px-3 py-1.5 text-xs text-white hover:bg-blue-600 dark:bg-blue-500/25 dark:text-blue-200"
          >
            添加应用
          </button>
        </div>
      </div>

      <div className="space-y-1">
        {comfyApps.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 px-3 py-4 text-xs text-zinc-500 dark:border-white/10">
            暂无 ComfyUI 应用，点击“从 ComfyUI 导入工作流”添加。
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-200 bg-white/70 dark:border-white/10 dark:bg-white/5">
            <div className="max-h-[520px] overflow-y-auto px-1 py-1">
              {groupedApps.map(([categoryKey, apps]) => {
                const category =
                  categories.find((item) => item.key === categoryKey) ??
                  ({
                    key: categoryKey,
                    label: categoryKey,
                    iconType: 'lucide',
                    iconName: 'Folder',
                  } satisfies WorkflowCategory);
                return (
                  <section key={categoryKey}>
                    <div className="sticky top-0 z-10 mb-[2px] flex items-center gap-2 bg-white/95 px-3 py-1.5 text-[11px] font-medium leading-[22px] text-zinc-500 dark:bg-zinc-900/95 dark:text-zinc-400">
                      <Folder size={12} />
                      {category.label}
                      <span className="ml-auto font-mono opacity-60">
                        {apps.length}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {apps.map((app) => (
                        <div
                          key={app.id}
                          draggable
                          onDragStart={(event) => {
                            setDraggingId(app.id);
                            event.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => setDraggingId(null)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (!draggingId || draggingId === app.id) return;
                            const ids = comfyApps.map((item) => item.id);
                            const from = ids.indexOf(draggingId);
                            const to = ids.indexOf(app.id);
                            if (from < 0 || to < 0) return;
                            ids.splice(to, 0, ids.splice(from, 1)[0]);
                            reorderApps('ComfyUI', ids);
                            setDraggingId(null);
                          }}
                          className={`flex min-h-[82px] items-center gap-1 rounded-lg px-1 ${
                            draggingId === app.id
                              ? 'pointer-events-none opacity-70'
                              : ''
                          }`}
                        >
                          <button
                            type="button"
                            title="拖拽排序"
                            className="rounded p-1 text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            <GripVertical size={14} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5">
                              <div className="flex min-w-0 items-center">
                                <div className="grid size-6 shrink-0 place-items-center rounded bg-black/5 text-zinc-500 dark:bg-white/5 dark:text-zinc-400">
                                  <Server size={14} />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                      {app.name}
                                    </div>
                                    <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-500">
                                      {app.outputType.toUpperCase()}
                                    </span>
                                  </div>
                                  <div className="mt-1 truncate text-[10px] leading-[22px] text-zinc-500">
                                    {app.description || '未填写说明'} · 参数{' '}
                                    {app.params.length} 个
                                  </div>
                                </div>
                              </div>
                              <div className="ml-3 flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void syncApplication(app)}
                                  disabled={syncingId === app.id}
                                  className="rounded px-2 py-1 text-xs text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                                >
                                  {syncingId === app.id ? (
                                    <LoaderCircle
                                      size={13}
                                      className="animate-spin"
                                    />
                                  ) : (
                                    '同步'
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingApp(structuredClone(app));
                                    setEditorOpen(true);
                                  }}
                                  className="rounded px-2 py-1 text-xs text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
                                >
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `确认删除应用「${app.name}」吗？`,
                                      )
                                    ) {
                                      removeApp(app.id);
                                    }
                                  }}
                                  className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-300"
                                >
                                  删除
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}
        {message && (
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {message}
          </div>
        )}
      </div>

      <ComfyUiAppEditor
        open={editorOpen}
        app={editingApp}
        categories={categories}
        onClose={() => {
          setEditorOpen(false);
          setEditingApp(null);
        }}
        onSave={saveApplication}
      />
    </div>
  );
}

function ComfyUiAppEditor({
  open,
  app,
  categories,
  onClose,
  onSave,
}: {
  open: boolean;
  app: WorkflowApp | null;
  categories: WorkflowCategory[];
  onClose: () => void;
  onSave: (app: WorkflowApp) => void;
}) {
  const [draft, setDraft] = useState<WorkflowApp | null>(null);
  useEffect(() => {
    setDraft(app ? structuredClone(app) : null);
  }, [app, open]);
  if (!app) return null;
  const value = draft?.id === app.id ? draft : app;
  const update = (patch: Partial<WorkflowApp>) =>
    setDraft({ ...value, ...patch });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="编辑 ComfyUI 应用"
      width="max-w-2xl"
    >
      <div className="flex flex-col">
        <div className="space-y-3 overflow-y-auto px-5 py-4">
          <EditorField
            label="应用名称"
            value={value.name}
            onChange={(name) => update({ name })}
          />
          <EditorField
            label="工作流文件"
            value={value.platformData?.workflowName ?? ''}
            onChange={(workflowName) =>
              update({
                platformData: {
                  ...value.platformData,
                  workflowName,
                },
              })
            }
            placeholder="example.json"
          />
          <label>
            <span className="mb-1 block text-xs text-zinc-500">分类</span>
            <select
              value={value.category}
              onChange={(event) => update({ category: event.target.value })}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-white/5"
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
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-white/5"
            >
              <option value="image">IMAGE</option>
              <option value="video">VIDEO</option>
              <option value="audio">AUDIO</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs text-zinc-500">说明</span>
            <textarea
              value={value.description ?? ''}
              onChange={(event) => update({ description: event.target.value })}
              rows={3}
              className="w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5"
            />
          </label>
          <div className="text-xs text-zinc-500">
            当前参数 Schema：{value.params.length} 个
          </div>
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
            className="h-8 rounded-lg bg-blue-500 px-3 text-xs text-white hover:bg-blue-600"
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
        className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-white/5"
      />
    </label>
  );
}
