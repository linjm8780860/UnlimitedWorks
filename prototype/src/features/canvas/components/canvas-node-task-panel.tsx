'use client';

import {
  AudioLines,
  Box,
  CircleStop,
  Film,
  LoaderCircle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AssetItem, CanvasNode, GenerationTask } from '@/lib/types';
import {
  useGenerationTaskStore,
} from '@/features/canvas/generation-task-store';
import type { GenerationTaskStatus } from '@/lib/types';
import { createId } from '@/lib/id';
import { useSettingsStore } from '@/features/settings/settings-store';
import {
  cancelGenerationTask,
  downloadProviderAsset,
  getGenerationTaskStatus,
} from '@/lib/provider-generation';
import { modelCatalog } from '@/lib/catalog';
import {
  generationProviderCapabilities,
  isGenerationProviderId,
} from '@/lib/generation-provider';

const STATUS_TABS: Array<{ id: 'all' | GenerationTaskStatus; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'succeeded', label: '成功' },
  { id: 'running', label: '运行中' },
  { id: 'queued', label: '排队中' },
  { id: 'failed', label: '失败' },
  { id: 'interrupted', label: '已中断' },
  { id: 'cancelled', label: '已取消' },
  { id: 'expired', label: '超时' },
];

const STATUS_STYLES: Record<GenerationTaskStatus, string> = {
  succeeded: 'text-emerald-500',
  running: 'text-cyan-500',
  queued: 'text-amber-500',
  failed: 'text-rose-500',
  interrupted: 'text-amber-500',
  cancelled: 'text-zinc-500',
  expired: 'text-orange-500',
};

function providerTaskKind(
  kind: GenerationTask['kind'],
): 'video' | '3d' | 'audio' {
  return kind === '3d' || kind === 'audio' ? kind : 'video';
}

export function CanvasNodeTaskPanel({
  node,
  mode,
  assets,
  onAddAsset,
  onUpdateNode,
  onRetryTask,
  onClose,
}: {
  node: CanvasNode;
  mode: '3d' | 'video' | 'audio';
  assets: AssetItem[];
  onAddAsset: (asset: AssetItem) => Promise<void>;
  onUpdateNode: (patch: Partial<CanvasNode>) => void;
  onRetryTask?: () => void;
  onClose: () => void;
}) {
  const tasks = useGenerationTaskStore((state) => state.tasks);
  const removeTask = useGenerationTaskStore((state) => state.removeTask);
  const updateTask = useGenerationTaskStore((state) => state.updateTask);
  const byteDanceApiKey = useSettingsStore(
    (state) => state.apiChannels.bytedance.apiKey,
  );
  const globalApiKey = useSettingsStore((state) => state.globalApiKey);
  const modelOverrides = useSettingsStore((state) => state.modelOverrides);
  const [status, setStatus] = useState<'all' | GenerationTaskStatus>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [resumingTaskId, setResumingTaskId] = useState('');
  const [providerError, setProviderError] = useState('');
  const [importingTaskId, setImportingTaskId] = useState('');
  const [cancellingTaskId, setCancellingTaskId] = useState('');
  const [cancelConfirmTaskId, setCancelConfirmTaskId] = useState('');
  const filtered = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.kind === mode &&
          (task.nodeId === node.id || mode === '3d') &&
          (status === 'all' || task.status === status),
      ),
    [mode, node.id, status, tasks],
  );

  const providerDetails = (task: GenerationTask) => {
    const model =
      modelCatalog.find(
        (item) =>
          item.displayName === task.model ||
          item.modelName === task.model ||
          item.id === task.model,
      ) ?? undefined;
    return {
      modelConfig: model,
      modelName: model?.modelName ?? task.model,
      provider: isGenerationProviderId(task.provider)
        ? task.provider
        : undefined,
      apiKey:
        (model ? modelOverrides[model.id]?.key : undefined) ||
        (task.provider === 'bytedance'
          ? byteDanceApiKey || globalApiKey
          : globalApiKey || byteDanceApiKey),
    };
  };

  const refresh = async () => {
    setRefreshing(true);
    setProviderError('');
    try {
      const providerTasks = tasks.filter(
        (task) =>
          (task.kind === 'video' ||
            task.kind === 'audio' ||
            task.kind === '3d') &&
          Boolean(task.providerTaskId) &&
          Boolean(task.apiBaseUrl),
      );
      if (providerTasks.length === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 280));
        return;
      }
      const refreshErrors: string[] = [];
      await Promise.all(
        providerTasks.map(async (task) => {
          try {
            const details = providerDetails(task);
            if (!details.apiKey.trim()) {
              throw new Error('请配置对应 Provider 的 API Key 后刷新。');
            }
            const status = await getGenerationTaskStatus({
              provider: details.provider,
              kind: providerTaskKind(task.kind),
              baseUrl: task.apiBaseUrl!,
              apiKey: details.apiKey,
              model: details.modelName,
              taskId: task.providerTaskId!,
            });
            updateTask(task.id, {
              status: status.status,
              error: status.error,
              providerFileUrl: status.fileUrl,
              fileFormat: status.fileFormat,
            });
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            updateTask(task.id, {
              error: message,
            });
            refreshErrors.push(
              `${task.providerTaskId ?? task.id}: ${message}`,
            );
          }
        }),
      );
      if (refreshErrors.length > 0) {
        setProviderError(
          `部分任务刷新失败，已保留原状态以便稍后重试：${refreshErrors.join('；')}`,
        );
      }
    } catch (error) {
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setRefreshing(false);
    }
  };

  const importTask = async (
    task: (typeof tasks)[number],
    asset: AssetItem | undefined,
  ) => {
    setImportingTaskId(task.id);
    setProviderError('');
    try {
      let resolvedAsset = asset;
      if (!resolvedAsset && task.providerFileUrl) {
        const dataUrl = await downloadProviderAsset(task.providerFileUrl);
        const extension =
          task.fileFormat ||
          (mode === '3d' ? 'glb' : mode === 'audio' ? 'mp3' : 'mp4');
        const mimeType =
          mode === '3d'
            ? extension === 'gltf'
              ? 'model/gltf+json'
              : 'model/gltf-binary'
            : mode === 'audio'
              ? extension === 'wav'
                ? 'audio/wav'
                : extension === 'ogg'
                  ? 'audio/ogg'
                  : extension === 'webm'
                    ? 'audio/webm'
                    : extension === 'm4a'
                      ? 'audio/mp4'
                      : 'audio/mpeg'
              : extension === 'webm'
                ? 'video/webm'
                : 'video/mp4';
        resolvedAsset = {
          id: createId('asset'),
          name: `${task.title}-${task.providerTaskId?.slice(0, 8) ?? Date.now()}.${extension}`,
          kind: mode,
          mimeType,
          dataUrl,
          size: 0,
          createdAt: Date.now(),
          sourceNodeId: node.id,
        };
        await onAddAsset(resolvedAsset);
        updateTask(task.id, {
          assetId: resolvedAsset.id,
        });
      }
      if (!resolvedAsset) throw new Error('任务没有可导入的资源');
      onUpdateNode({
        assetId: resolvedAsset.id,
        assetIds:
          mode === '3d'
            ? Array.from(new Set([...(node.assetIds ?? []), resolvedAsset.id]))
            : node.assetIds,
        content: resolvedAsset.name,
        status: 'complete',
      });
    } catch (error) {
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setImportingTaskId('');
    }
  };

  const resumeProviderTask = async (task: (typeof tasks)[number]) => {
    if (!task.providerTaskId || !task.apiBaseUrl) {
      setProviderError('该任务没有可恢复的 Provider 任务标识。');
      return;
    }
    const details = providerDetails(task);
    if (!details.apiKey.trim()) {
      setProviderError('请配置对应 Provider 的 API Key 后恢复。');
      return;
    }
    setResumingTaskId(task.id);
    setProviderError('');
    updateTask(task.id, {
      status: 'running',
      error: '正在查询 Provider 原任务状态…',
    });
    try {
      const providerStatus = await getGenerationTaskStatus({
        provider: details.provider,
        kind: providerTaskKind(task.kind),
        baseUrl: task.apiBaseUrl,
        apiKey: details.apiKey,
        model: details.modelName,
        taskId: task.providerTaskId,
      });
      const nextTask = {
        ...task,
        status: providerStatus.status,
        error: providerStatus.error,
        providerFileUrl: providerStatus.fileUrl,
        fileFormat: providerStatus.fileFormat,
      };
      updateTask(task.id, {
        status: providerStatus.status,
        error: providerStatus.error,
        providerFileUrl: providerStatus.fileUrl,
        fileFormat: providerStatus.fileFormat,
      });
      if (providerStatus.status === 'succeeded') {
        if (!providerStatus.fileUrl) {
          throw new Error('Provider 任务已完成，但没有返回资源 URL。');
        }
        await importTask(nextTask, undefined);
      } else if (
        providerStatus.status === 'failed' ||
        providerStatus.status === 'cancelled' ||
        providerStatus.status === 'expired'
      ) {
        const message =
          providerStatus.error ||
          `Provider 原任务状态为 ${providerStatus.status}`;
        updateTask(task.id, {
          status: providerStatus.status,
          error: message,
        });
        setProviderError(message);
      } else {
        setProviderError(
          `Provider 原任务仍在 ${providerStatus.status}，请稍后再次恢复。`,
        );
      }
    } catch (error) {
      updateTask(task.id, {
        status: task.status,
        error: error instanceof Error ? error.message : String(error),
      });
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setResumingTaskId('');
    }
  };

  const cancelProviderTask = async (task: GenerationTask) => {
    const details = providerDetails(task);
    if (
      !details.provider ||
      !generationProviderCapabilities(details.provider)
        .supportsRemoteCancellation ||
      !task.providerTaskId ||
      !task.apiBaseUrl
    ) {
      setProviderError('当前 Provider 不支持已验证的远端任务取消。');
      return;
    }
    if (!details.apiKey.trim()) {
      setProviderError('请配置对应 Provider 的 API Key 后取消。');
      return;
    }
    if (cancelConfirmTaskId !== task.id) {
      setCancelConfirmTaskId(task.id);
      return;
    }
    setCancellingTaskId(task.id);
    setProviderError('');
    try {
      await cancelGenerationTask({
        provider: details.provider,
        kind: providerTaskKind(task.kind),
        baseUrl: task.apiBaseUrl,
        apiKey: details.apiKey,
        model: details.modelName,
        taskId: task.providerTaskId,
      });
      updateTask(task.id, {
        status: 'cancelled',
        error: '任务已取消',
      });
    } catch (error) {
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setCancellingTaskId('');
      setCancelConfirmTaskId('');
    }
  };

  return (
    <section
      data-node-no-drag="1"
      className="flex max-h-[420px] w-[420px] max-w-[calc(100vw-32px)] flex-col overflow-hidden border-b border-zinc-200 bg-white dark:border-white/10 dark:bg-[#18181b]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-zinc-200 px-3 dark:border-white/10">
        {mode === '3d' ? (
          <Box size={14} className="text-cyan-500" />
        ) : mode === 'audio' ? (
          <AudioLines size={14} className="text-cyan-500" />
        ) : (
          <Film size={14} className="text-cyan-500" />
        )}
        <span className="text-xs font-semibold">
          {mode === '3d'
            ? 'Seed3D 任务列表'
            : mode === 'audio'
              ? '音频任务列表'
              : 'Seedance 视频任务'}
        </span>
        <span className="text-[9px] text-zinc-500">本地任务记录</span>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            title="刷新任务列表"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            title="关闭任务列表"
          >
            <X size={13} />
          </button>
        </div>
      </div>
      {providerError ? (
        <div className="mx-2 mt-2 rounded-md bg-rose-500/10 px-2 py-1.5 text-[9px] text-rose-500">
          {providerError}
        </div>
      ) : null}
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 px-2 py-1.5 dark:border-white/10">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatus(tab.id)}
            className={`shrink-0 rounded px-2 py-0.5 text-[9px] ${
              status === tab.id
                ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                : 'text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="min-h-[120px] flex-1 overflow-y-auto">
        {refreshing ? (
          <div className="grid h-28 place-items-center text-zinc-500">
            <LoaderCircle size={20} className="animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex h-28 flex-col items-center justify-center gap-2 text-zinc-500">
            {mode === '3d' ? (
              <Box size={26} className="opacity-40" />
            ) : mode === 'audio' ? (
              <AudioLines size={26} className="opacity-40" />
            ) : (
              <Film size={26} className="opacity-40" />
            )}
            <span className="text-[10px]">暂无任务</span>
          </div>
        ) : (
          filtered.map((task) => {
            const asset = task.assetId
              ? assets.find((item) => item.id === task.assetId)
              : undefined;
            const providerId = isGenerationProviderId(task.provider)
              ? task.provider
              : undefined;
            const canCancel =
              providerId &&
              generationProviderCapabilities(providerId)
                .supportsRemoteCancellation &&
              Boolean(task.providerTaskId) &&
              Boolean(task.apiBaseUrl) &&
              (task.status === 'running' || task.status === 'queued');
            return (
              <div
                key={task.id}
                className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2 last:border-b-0 dark:border-white/[.07]"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-gradient-to-br from-cyan-500/20 to-teal-500/20 text-cyan-500">
                  {task.status === 'running' ? (
                    <LoaderCircle size={15} className="animate-spin" />
                  ) : mode === '3d' ? (
                    <Box size={15} />
                  ) : mode === 'audio' ? (
                    <AudioLines size={15} />
                  ) : (
                    <Film size={15} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                    {task.providerTaskId ?? task.id}
                  </div>
                  <div className="flex items-center gap-2 text-[9px]">
                    <span className={STATUS_STYLES[task.status]}>{task.status}</span>
                    <span className="truncate text-zinc-500">{task.model}</span>
                  </div>
                  {task.error ? (
                    <div className="truncate text-[9px] text-rose-500" title={task.error}>
                      {task.error}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {canCancel ? (
                    <button
                      type="button"
                      aria-label={`取消任务 ${task.providerTaskId}`}
                      disabled={cancellingTaskId === task.id}
                      onClick={() => void cancelProviderTask(task)}
                      className="flex items-center gap-1 rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-1 text-[9px] text-rose-600 disabled:opacity-45 dark:text-rose-400"
                    >
                      {cancellingTaskId === task.id ? (
                        <LoaderCircle size={10} className="animate-spin" />
                      ) : (
                        <CircleStop size={10} />
                      )}
                      {cancelConfirmTaskId === task.id
                        ? '确认取消'
                        : '取消'}
                    </button>
                  ) : null}
                  {task.status === 'succeeded' &&
                  (asset || task.providerFileUrl) ? (
                    <button
                      type="button"
                      disabled={importingTaskId === task.id}
                      onClick={() => void importTask(task, asset)}
                      className="rounded-md border border-cyan-500/20 bg-cyan-500/10 px-2 py-1 text-[9px] text-cyan-600 dark:text-cyan-400"
                    >
                      {importingTaskId === task.id ? '导入中…' : '导入节点'}
                    </button>
                  ) : null}
                  {task.status === 'interrupted' ||
                  task.status === 'failed' ||
                  task.status === 'expired' ? (
                    <>
                      {task.providerTaskId && task.apiBaseUrl ? (
                        <button
                          type="button"
                          aria-label={`恢复任务 ${task.providerTaskId}`}
                          disabled={
                            resumingTaskId === task.id
                          }
                          onClick={() => void resumeProviderTask(task)}
                          className="rounded-md border border-cyan-500/20 bg-cyan-500/10 px-2 py-1 text-[9px] text-cyan-600 disabled:opacity-45 dark:text-cyan-400"
                        >
                          {resumingTaskId === task.id ? '恢复中…' : '恢复'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={onRetryTask}
                        className="rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-[9px] text-amber-600 dark:text-amber-400"
                      >
                        重试
                      </button>
                    </>
                  ) : null}
                  {task.status !== 'running' ? (
                    <button
                      type="button"
                      onClick={() => removeTask(task.id)}
                      className="grid size-6 place-items-center rounded-md text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                      title="删除任务记录"
                    >
                      <Trash2 size={11} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
