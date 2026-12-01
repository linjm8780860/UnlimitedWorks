'use client';

import { Database, Download, PlugZap, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppSettings } from '@/lib/types';
import { useSettingsStore } from '@/features/settings/settings-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  Segmented,
  SettingsRow,
  SettingsToggle,
  SliderSetting,
} from '@/features/settings/components/settings-controls';
import {
  detectDesktopBridge,
  getDesktopVersion,
  probeDesktopContract,
  probeDesktopBridge,
  probeDesktopChatJobs,
  probeDesktopMediaTools,
  type DesktopBridgeContractResult,
  type DesktopBridgeStatus,
  type DesktopBridgeProbeResult,
  type DesktopMediaToolsProbe,
  type DesktopChatJobProbe,
} from '@/platform/desktop-bridge';
import { requestEndpointDiagnostics } from '@/lib/diagnostics';
import {
  recordRuntimeLog,
  useRuntimeLogStore,
} from '@/features/settings/runtime-log-store';
import { useGenerationTaskStore } from '@/features/canvas/generation-task-store';
import {
  collectLocalStorageDiagnostics,
  formatStorageBytes,
  type LocalStorageDiagnostics,
} from '@/features/settings/storage-diagnostics';
import { useProEntitlementStore } from '@/features/settings/pro-entitlement-store';
import {
  cleanupRuntimeMemory,
  formatMemoryBytes,
  useMemoryTelemetryStore,
} from '@/features/settings/memory-telemetry-store';

export function ProxySettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const pushToast = useShellStore((state) => state.pushToast);
  const [testing, setTesting] = useState(false);
  const testProxy = async () => {
    const url =
      settings.proxyMode === 'custom'
        ? settings.customProxyUrl.trim()
        : settings.globalBaseUrl.trim();
    if (!url) {
      pushToast('请先填写代理地址或 API Base URL。', 'error', '测试连接');
      return;
    }
    setTesting(true);
    try {
      const [result] = await requestEndpointDiagnostics([
        { id: 'proxy', label: '代理端点', url },
      ]);
      if (!result?.ok) throw new Error(result?.error || 'Connection failed');
      recordRuntimeLog('INFO', 'diagnostics', 'Proxy endpoint reachable', result);
      pushToast(
        `端点可达 · HTTP ${result.status ?? '-'} · ${result.latencyMs}ms`,
        'success',
        settings.proxyMode === 'custom' ? '代理测试' : '网络测试',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRuntimeLog('ERROR', 'diagnostics', 'Proxy endpoint failed', {
        url,
        message,
      });
      pushToast(message, 'error', '测试连接失败');
    } finally {
      setTesting(false);
    }
  };
  return (
    <div className="space-y-5 px-6 py-5">
      <SettingsRow
        title="代理模式"
        description={
          settings.proxyMode === 'disabled'
            ? '不使用任何代理，直接连接。'
            : settings.proxyMode === 'system'
              ? '使用操作系统当前的网络代理。'
              : '使用自定义 HTTP/SOCKS 代理。'
        }
        control={
          <Segmented
            value={settings.proxyMode}
            options={[
              ['disabled', '禁用代理'],
              ['system', '系统代理'],
              ['custom', '自定义代理'],
            ]}
            onChange={(proxyMode) =>
              updateSettings({ proxyMode: proxyMode as AppSettings['proxyMode'] })
            }
          />
        }
      />
      {settings.proxyMode === 'custom' && (
        <label className="block rounded-xl border border-zinc-200 p-3 dark:border-white/10">
          <span className="block text-xs text-zinc-500">代理地址</span>
          <input
            value={settings.customProxyUrl}
            onChange={(event) =>
              updateSettings({ customProxyUrl: event.target.value })
            }
            placeholder="http://127.0.0.1:7890"
            className="mt-1.5 h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 text-sm outline-none dark:border-white/10"
          />
        </label>
      )}
      <button
        type="button"
        disabled={testing}
        onClick={() => void testProxy()}
        className="SettingsAction disabled:opacity-40"
      >
        <PlugZap size={14} />
        {testing ? '测试中…' : '测试连接'}
      </button>
    </div>
  );
}

export function PerformanceSettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const pushToast = useShellStore((state) => state.pushToast);
  const nativeSnapshot = useMemoryTelemetryStore(
    (state) => state.nativeSnapshot,
  );
  const jsHeapSnapshot = useMemoryTelemetryStore(
    (state) => state.jsHeapSnapshot,
  );
  const cleanupInProgress = useMemoryTelemetryStore(
    (state) => state.cleanupInProgress,
  );
  const runMemoryCleanup = async () => {
    try {
      const result = await cleanupRuntimeMemory();
      pushToast(
        `内存清理完成 · WebView2 ${formatMemoryBytes(
          result.nativeBefore?.webviewProcessBytes,
        )} → ${formatMemoryBytes(
          result.nativeAfter?.webviewProcessBytes,
        )} · JS Heap ${formatMemoryBytes(
          result.before.usedBytes,
        )} → ${formatMemoryBytes(result.after.usedBytes)}`,
        'success',
        '内存清理',
      );
      recordRuntimeLog('INFO', 'memory-guard', 'Manual memory cleanup completed', {
        webviewBeforeBytes:
          result.nativeBefore?.webviewProcessBytes,
        webviewAfterBytes:
          result.nativeAfter?.webviewProcessBytes,
        jsHeapBeforeBytes: result.before.usedBytes,
        jsHeapAfterBytes: result.after.usedBytes,
        gcAvailable: result.gcAvailable,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRuntimeLog('ERROR', 'memory-guard', message);
      pushToast(message, 'error', '内存清理失败');
    }
  };
  return (
    <div className="space-y-4 px-6 pb-6 pt-[54px]">
      <section className="rounded-xl px-0 py-4 ring-1 ring-inset ring-zinc-200 dark:ring-white/10">
        <div className="mb-2 text-xs font-semibold uppercase leading-5 tracking-wider text-zinc-500">
          性能模式
        </div>
        <Segmented
          value={settings.performanceMode}
          options={[
            ['off', '关闭'],
            ['auto', '自动'],
            ['global', '全局'],
          ]}
          onChange={(performanceMode) =>
            updateSettings({
              performanceMode:
                performanceMode as AppSettings['performanceMode'],
            })
          }
          fill
          large
        />
        <p className="mt-2 text-[10px] leading-4 text-zinc-500">
          关闭：正常渲染。自动：节点过多时自动进入性能模式。全局：始终性能模式。
        </p>
      </section>
      <SettingsToggle
        title="性能显示"
        description="管理画布 HUD、WebView2 内存监测与后台清理"
        checked={settings.showPerformanceHud}
        onChange={(showPerformanceHud) => updateSettings({ showPerformanceHud })}
      />
      <SettingsToggle
        title="内存显示"
        description="在画布 HUD 显示 WebView2 进程内存、JS Heap 和自动清理状态"
        checked={settings.showMemoryHud}
        onChange={(showMemoryHud) => updateSettings({ showMemoryHud })}
      />
      {settings.showMemoryHud && (
        <>
          <SettingsToggle
            title="自动内存清理"
            description="任务空闲且 WebView2 内存达到阈值时释放临时缓存；正在运行的任务结束后再执行"
            checked={settings.automaticMemoryCleanupEnabled}
            onChange={(automaticMemoryCleanupEnabled) =>
              updateSettings({ automaticMemoryCleanupEnabled })
            }
          />
          <SettingsRow
            title="自动清理阈值"
            description="WebView2 进程内存达到该值时触发自动清理"
            control={
              <Segmented
                value={String(settings.memoryCleanupThresholdGb)}
                options={[
                  ['1', '1 GB'],
                  ['2', '2 GB'],
                  ['3', '3 GB'],
                  ['4', '4 GB'],
                ]}
                onChange={(value) =>
                  updateSettings({
                    memoryCleanupThresholdGb: Number(value),
                  })
                }
              />
            }
          />
          <section className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
            <div className="text-xs font-medium">实时内存</div>
            <div className="mt-2 space-y-1 font-mono text-[10px] leading-4 text-zinc-500">
              <div>
                WebView2:{' '}
                {nativeSnapshot?.supported
                  ? formatMemoryBytes(
                      nativeSnapshot.webviewProcessBytes,
                    )
                  : '不可用（需要桌面宿主）'}
              </div>
              <div>
                JS Heap:{' '}
                {jsHeapSnapshot.available
                  ? `${formatMemoryBytes(
                      jsHeapSnapshot.usedBytes,
                    )} / ${formatMemoryBytes(
                      jsHeapSnapshot.limitBytes,
                    )}`
                  : '不可用'}
              </div>
              <div>
                系统内存:{' '}
                {nativeSnapshot?.totalSystemBytes
                  ? `${formatMemoryBytes(
                      nativeSnapshot.availableSystemBytes,
                    )} 可用 / ${formatMemoryBytes(
                      nativeSnapshot.totalSystemBytes,
                    )}`
                  : '不可用'}
              </div>
            </div>
            <button
              type="button"
              disabled={cleanupInProgress}
              onClick={() => void runMemoryCleanup()}
              className="SettingsAction mt-3 disabled:opacity-40"
            >
              <Trash2
                size={13}
                className={cleanupInProgress ? 'animate-pulse' : undefined}
              />
              {cleanupInProgress ? '清理中…' : '立即清理内存'}
            </button>
          </section>
        </>
      )}
      <SettingsToggle
        title="自动保存"
        description="空闲且工程有未保存更改时自动保存；任务进行中不会执行。"
        checked={settings.autoSave}
        onChange={(autoSave) => updateSettings({ autoSave })}
      />
      <SettingsRow
        title="空闲等待"
        description="开始自动保存前的空闲时间"
        control={
          <Segmented
            value={String(settings.idleSaveSeconds)}
            options={[
              ['30', '30 秒'],
              ['60', '60 秒'],
              ['120', '2 分钟'],
              ['300', '5 分钟'],
              ['600', '10 分钟'],
            ]}
            onChange={(value) => updateSettings({ idleSaveSeconds: Number(value) })}
          />
        }
      />
      <SettingsRow
        title="保存间隔"
        description="工程持续有更改时，按固定间隔自动保存"
        control={
          <Segmented
            value={String(settings.saveIntervalMinutes)}
            options={[
              ['1', '1 分钟'],
              ['3', '3 分钟'],
              ['5', '5 分钟'],
              ['10', '10 分钟'],
              ['15', '15 分钟'],
              ['30', '30 分钟'],
            ]}
            onChange={(value) =>
              updateSettings({ saveIntervalMinutes: Number(value) })
            }
          />
        }
      />
      <SettingsToggle
        title="全景预览使用缩略图"
        description="开启后全景预览使用缩略图（更流畅），关闭则使用原图（更清晰）"
        checked={settings.panoramaThumbnail}
        onChange={(panoramaThumbnail) => updateSettings({ panoramaThumbnail })}
      />
      <SliderSetting
        title="视口裁剪边距（px）"
        description="边距越大，渲染越平滑但视口统计会更大；边距为 0 时更贴近真实视口。"
        value={settings.viewportPadding}
        min={0}
        max={300}
        step={10}
        suffix="px"
        onChange={(viewportPadding) => updateSettings({ viewportPadding })}
      />
      <SliderSetting
        title="视口内节点数阈值"
        description="超过阈值后自动切换性能策略"
        value={settings.viewportNodeLimit}
        min={50}
        max={500}
        step={10}
        suffix=""
        onChange={(viewportNodeLimit) => updateSettings({ viewportNodeLimit })}
      />
      <SliderSetting
        title="视口内大图节点数阈值（边长>3000）"
        description="限制大图同时渲染数量"
        value={settings.viewportLargeImageLimit}
        min={8}
        max={100}
        step={4}
        suffix=""
        onChange={(viewportLargeImageLimit) => updateSettings({ viewportLargeImageLimit })}
      />
      <SettingsToggle
        title="显示参考图片内存使用"
        description="在参考图片栏显示图片总大小"
        checked={settings.showReferenceMemory}
        onChange={(showReferenceMemory) => updateSettings({ showReferenceMemory })}
      />
      <SettingsToggle
        title="导入时自动压缩大图"
        description="仅在像素总量超过阈值时压缩，避免导入卡顿与内存峰值"
        checked={settings.autoCompressLargeImages}
        onChange={(autoCompressLargeImages) => updateSettings({ autoCompressLargeImages })}
      />
      <SliderSetting
        title="触发压缩像素阈值（宽×高超过此值才压缩）"
        description="单位：百万像素"
        value={settings.compressionPixelThreshold}
        min={1}
        max={128}
        step={1}
        suffix="MP"
        onChange={(compressionPixelThreshold) => updateSettings({ compressionPixelThreshold })}
      />
      <SliderSetting
        title="压缩后最大边长"
        description="压缩时会缩放到此边长以内"
        value={settings.compressionMaxEdge}
        min={1024}
        max={8192}
        step={256}
        suffix="px"
        onChange={(compressionMaxEdge) => updateSettings({ compressionMaxEdge })}
      />
      <SliderSetting
        title="压缩质量（越高画质越好，文件越大）"
        description="压缩质量"
        value={settings.compressionQuality}
        min={50}
        max={100}
        step={1}
        suffix="%"
        onChange={(compressionQuality) => updateSettings({ compressionQuality })}
      />
      <SliderSetting
        title="参考图总量上限"
        description="所有参考图合计超过此值时按策略压缩"
        value={settings.referenceTotalLimitMb}
        min={10}
        max={300}
        step={10}
        suffix="MB"
        onChange={(referenceTotalLimitMb) =>
          updateSettings({ referenceTotalLimitMb })
        }
      />
      <SliderSetting
        title="单张参考图上限"
        description="任意单张参考图超过此值时按策略压缩"
        value={settings.referencePerImageLimitMb}
        min={1}
        max={100}
        step={1}
        suffix="MB"
        onChange={(referencePerImageLimitMb) =>
          updateSettings({ referencePerImageLimitMb })
        }
      />
      <SliderSetting
        title="最大撤销步数"
        description="较大的值会占用更多内存，建议范围 20-100"
        value={settings.maxUndoSteps}
        min={10}
        max={100}
        step={1}
        suffix=""
        onChange={(maxUndoSteps) => updateSettings({ maxUndoSteps })}
      />
      <SettingsRow
        title="图片导出设置"
        description="下载或复制图片时是否压缩。常规模式保持原图不变；压缩模式可选格式与质量。"
        control={
          <Segmented
            value={settings.imageExportMode}
            options={[
              ['original', '常规'],
              ['compressed', '压缩'],
            ]}
            onChange={(imageExportMode) =>
              updateSettings({ imageExportMode: imageExportMode as AppSettings['imageExportMode'] })
            }
          />
        }
      />
      <SettingsToggle
        title="启用冗余备份"
        description="CTRL+S 保存时自动创建备份文件，存放在工程目录/Workflow/ 下"
        checked={settings.redundancyBackup}
        onChange={(redundancyBackup) => updateSettings({ redundancyBackup })}
      />
      <SliderSetting
        title="最多保留备份数量"
        description="超过此数量时自动删除最旧的备份（范围 1-50）"
        value={settings.maxBackups}
        min={1}
        max={50}
        step={1}
        suffix=""
        onChange={(maxBackups) => updateSettings({ maxBackups })}
      />
      <SliderSetting
        title="回收站自动保留天数"
        description="启动时清理超过期限的软删除资产；设为 0 表示永久保留"
        value={settings.trashRetentionDays}
        min={0}
        max={365}
        step={1}
        suffix="天"
        onChange={(trashRetentionDays) =>
          updateSettings({ trashRetentionDays })
        }
      />
      <LocalStorageDiagnosticsPanel />
    </div>
  );
}

function LocalStorageDiagnosticsPanel() {
  const localCacheLimitMb = useSettingsStore(
    (state) => state.localCacheLimitMb,
  );
  const clearTasks = useGenerationTaskStore((state) => state.clearTasks);
  const [diagnostics, setDiagnostics] =
    useState<LocalStorageDiagnostics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await collectLocalStorageDiagnostics();
      setDiagnostics(next);
      recordRuntimeLog('INFO', 'storage-diagnostics', 'Local storage measured', {
        usageBytes: next.usageBytes,
        quotaBytes: next.quotaBytes,
        assetBytes: next.assetBytes,
        localStorageBytes: next.localStorageBytes,
        projectBackupCount: next.projectBackups.backupCount,
        projectBackupBytes: next.projectBackups.backupBytes,
      });
    } catch (measurementError) {
      const message =
        measurementError instanceof Error
          ? measurementError.message
          : String(measurementError);
      setError(message);
      recordRuntimeLog('ERROR', 'storage-diagnostics', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const cacheBytes =
    (diagnostics?.assetBytes ?? 0) +
    (diagnostics?.generationTaskBytes ?? 0);
  const cacheOverLimit = cacheBytes > localCacheLimitMb * 1024 * 1024;

  return (
    <section className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Database size={14} />
            本地缓存遥测
          </div>
          <div className="mt-1 text-[10px] text-zinc-500">
            浏览器存储、资产、文件夹、生成任务和项目备份
          </div>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="SettingsAction disabled:opacity-40"
          >
            <RefreshCw
              size={12}
              className={loading ? 'animate-spin' : undefined}
            />
            刷新
          </button>
          <button
            type="button"
            onClick={() => {
              clearTasks();
              void refresh();
            }}
            className="SettingsAction"
          >
            <Trash2 size={12} />
            清理生成缓存
          </button>
        </div>
      </div>
      {error ? (
        <div className="mt-3 rounded-lg bg-rose-500/[.06] px-2.5 py-2 text-[10px] text-rose-500">
          {error}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-3">
          <DiagnosticMetric
            label="浏览器已用"
            value={formatStorageBytes(diagnostics?.usageBytes)}
          />
          <DiagnosticMetric
            label="浏览器配额"
            value={formatStorageBytes(diagnostics?.quotaBytes)}
          />
          <DiagnosticMetric
            label="IndexedDB 资产"
            value={`${diagnostics?.assetCount ?? 0} 个 · ${formatStorageBytes(
              diagnostics?.assetBytes,
            )}`}
          />
          <DiagnosticMetric
            label="资产文件夹"
            value={`${diagnostics?.folderCount ?? 0} 个`}
          />
          <DiagnosticMetric
            label="localStorage"
            value={`${diagnostics?.localStorageKeys ?? 0} 键 · ${formatStorageBytes(
              diagnostics?.localStorageBytes,
            )}`}
          />
          <DiagnosticMetric
            label="生成任务缓存"
            value={`${diagnostics?.generationTaskCount ?? 0} 条 · ${formatStorageBytes(
              diagnostics?.generationTaskBytes,
            )}`}
          />
          <DiagnosticMetric
            label="项目备份"
            value={`${diagnostics?.projectBackups.backupCount ?? 0} 个 · ${formatStorageBytes(
              diagnostics?.projectBackups.backupBytes,
            )}`}
          />
          <DiagnosticMetric
            label="备份覆盖项目"
            value={`${diagnostics?.projectBackups.connectedProjects ?? 0} / ${
              diagnostics?.projectBackups.projectsScanned ?? 0
            }`}
          />
          <DiagnosticMetric
            label="最近备份"
            value={
              diagnostics?.projectBackups.latestBackupAt
                ? new Date(
                    diagnostics.projectBackups.latestBackupAt,
                  ).toLocaleString('zh-CN', { hour12: false })
                : '暂无'
            }
          />
        </div>
      )}
      {diagnostics?.projectBackups.errors.length ? (
        <div className="mt-2 rounded-lg bg-amber-500/[.08] px-2.5 py-2 text-[10px] text-amber-600 dark:text-amber-400">
          项目备份遥测有 {diagnostics.projectBackups.errors.length} 个目录读取失败
        </div>
      ) : null}
      <div
        className={`mt-3 rounded-lg px-2.5 py-2 text-[10px] ${
          cacheOverLimit
            ? 'bg-amber-500/[.08] text-amber-600 dark:text-amber-400'
            : 'bg-black/[.03] text-zinc-500 dark:bg-white/[.04]'
        }`}
      >
        当前缓存 {formatStorageBytes(cacheBytes)} / 上限 {localCacheLimitMb} MB
        {cacheOverLimit ? ' · 已超过配置上限' : ''}
      </div>
    </section>
  );
}

function DiagnosticMetric({ label, value }: { label: string; value: string }) {
  return (
    <div
      data-diagnostic-metric={label}
      className="rounded-lg bg-black/[.03] px-2.5 py-2 dark:bg-white/[.04]"
    >
      <div className="text-zinc-400">{label}</div>
      <div className="mt-1 font-mono text-[11px] text-zinc-700 dark:text-zinc-200">
        {value}
      </div>
    </div>
  );
}

export function LogSettings() {
  const pushToast = useShellStore((state) => state.pushToast);
  const entries = useRuntimeLogStore((state) => state.entries);
  const clear = useRuntimeLogStore((state) => state.clear);
  const exportLogs = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            entries,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = `unlimited-works-runtime-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    pushToast('本次运行日志已导出。', 'success');
  };
  return (
    <div className="space-y-4 px-6 py-5">
      <SettingsRow
        title="导出日志"
        description="仅包含本次运行的日志（由 remoteLog 记录）"
        control={
          <button
            type="button"
            onClick={exportLogs}
            className="SettingsAction"
          >
            <Download size={14} />
            导出日志
          </button>
        }
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-zinc-500">
          {entries.length} 条本次运行日志
        </span>
        <button
          type="button"
          onClick={clear}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
        >
          <RefreshCw size={12} />
          清空日志
        </button>
      </div>
      <div className="max-h-[360px] overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-[10px] leading-5 text-zinc-500 dark:border-white/10 dark:bg-black/20">
        {entries.length === 0 ? (
          <div className="py-8 text-center text-zinc-400">暂无运行日志</div>
        ) : (
          entries
            .slice()
            .reverse()
            .map((entry) => (
              <div
                key={entry.id}
                className="border-b border-black/5 py-1 last:border-0 dark:border-white/5"
              >
                <span className="text-zinc-400">
                  {new Date(entry.at).toLocaleTimeString()}
                </span>{' '}
                <span
                  className={
                    entry.level === 'ERROR'
                      ? 'text-rose-500'
                      : entry.level === 'WARN'
                        ? 'text-amber-500'
                        : 'text-cyan-500'
                  }
                >
                  [{entry.level}]
                </span>{' '}
                <span className="text-zinc-400">[{entry.tag}]</span>{' '}
                <span>{entry.message}</span>
              </div>
            ))
        )}
      </div>
    </div>
  );
}

export function ProSettings() {
  const pushToast = useShellStore((state) => state.pushToast);
  const unlocked = useProEntitlementStore(
    (state) => state.localResearchUnlocked,
  );
  const activationCode = useProEntitlementStore(
    (state) => state.activationCode,
  );
  const activatedAt = useProEntitlementStore((state) => state.activatedAt);
  const deviceId = useProEntitlementStore((state) => state.localDeviceId);
  const activateWithCode = useProEntitlementStore(
    (state) => state.activateWithCode,
  );
  const [codeDraft, setCodeDraft] = useState(activationCode);
  const [inviteCode, setInviteCode] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  return (
    <div className="space-y-4 px-6 py-5">
      <div className="rounded-xl border border-zinc-200 p-4 dark:border-white/10">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">授权状态</div>
          <span
            className={`rounded-full px-2 py-1 text-[10px] ${
              unlocked
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-zinc-100 text-zinc-500 dark:bg-white/[.06]'
            }`}
          >
            {unlocked ? '已激活 · 本地研究' : '未激活'}
          </span>
        </div>
        <div className="mt-2 font-mono text-[11px] text-zinc-400">
          HWID: {deviceId.slice(-12).toUpperCase()}
        </div>
        {unlocked && activatedAt && (
          <div className="mt-1 text-[10px] text-zinc-500">
            激活时间：{new Date(activatedAt).toLocaleString('zh-CN')}
          </div>
        )}
      </div>
      <label className="block">
        <span className="mb-1.5 block text-xs text-zinc-500">激活码</span>
        <input
          value={codeDraft}
          onChange={(event) => setCodeDraft(event.target.value)}
          placeholder='输入激活码后点击"激活"按钮完成激活'
          className="h-10 w-full rounded-lg border border-zinc-200 bg-transparent px-3 text-sm outline-none dark:border-white/10"
        />
      </label>
      <button
        type="button"
        onClick={() => {
          if (activateWithCode(codeDraft)) {
            pushToast('本地研究授权已启用。', 'success', '激活成功');
          } else {
            pushToast('请输入至少 4 个字符的本地研究激活码。', 'error', '激活失败');
          }
        }}
        className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
      >
        {unlocked ? '重新验证' : '激活'}
      </button>
      <label className="block">
        <span className="mb-1.5 block text-xs text-zinc-500">邀请码（选填）</span>
        <input
          value={inviteCode}
          onChange={(event) => setInviteCode(event.target.value)}
          placeholder="验证邮箱后，系统将自动为邀请人发放奖励天数"
          className="h-10 w-full rounded-lg border border-zinc-200 bg-transparent px-3 text-sm outline-none dark:border-white/10"
        />
      </label>
      <p className="text-xs leading-5 text-zinc-500">
        没有邀请码？可使用管理员推荐码
        <button
          type="button"
          onClick={() => setInviteCode('YKFTGGSN')}
          className="ml-1 font-mono text-violet-500 hover:text-violet-400"
        >
          YKFTGGSN
        </button>
        （点击填入）
      </p>
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-sm font-semibold">爱发电订单提货</div>
        <p className="mt-1 text-[10px] text-zinc-500">在爱发电购买后，输入订单号即可自动获取激活码</p>
        <div className="mt-3 flex gap-2">
          <input
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            placeholder="订单号"
            className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-transparent px-2.5 text-sm outline-none dark:border-white/10"
          />
          <button
            type="button"
            onClick={() =>
              pushToast(
                '本地研究环境不连接爱发电提货服务。',
                'error',
                '提货不可用',
              )
            }
            className="SettingsAction"
          >
            提货
          </button>
        </div>
      </div>
    </div>
  );
}

export function AboutSettings() {
  const pushToast = useShellStore((state) => state.pushToast);
  const [desktop, setDesktop] = useState<DesktopBridgeStatus>(() =>
    detectDesktopBridge(),
  );
  const [desktopVersion, setDesktopVersion] = useState<string>();
  const [desktopProbe, setDesktopProbe] =
    useState<DesktopBridgeProbeResult | null>(null);
  const [desktopContract, setDesktopContract] =
    useState<DesktopBridgeContractResult | null>(null);
  const [desktopMediaTools, setDesktopMediaTools] =
    useState<DesktopMediaToolsProbe | null>(null);
  const [desktopChatJobs, setDesktopChatJobs] =
    useState<DesktopChatJobProbe | null>(null);
  const [probingDesktop, setProbingDesktop] = useState(false);
  const [probingContract, setProbingContract] = useState(false);
  const [probingMediaTools, setProbingMediaTools] = useState(false);
  const [probingChatJobs, setProbingChatJobs] = useState(false);

  useEffect(() => {
    const status = detectDesktopBridge();
    setDesktop(status);
    if (status.kind !== 'browser') {
      void getDesktopVersion().then(setDesktopVersion);
    }
  }, []);

  const runDesktopProbe = async () => {
    setProbingDesktop(true);
    try {
      const result = await probeDesktopBridge();
      setDesktopProbe(result);
      recordRuntimeLog(
        result.ok ? 'INFO' : 'WARN',
        'desktop-bridge',
        result.ok ? 'Desktop bridge probe passed' : 'Desktop bridge probe failed',
        result,
      );
    } finally {
      setProbingDesktop(false);
    }
  };

  const runDesktopContractProbe = async () => {
    setProbingContract(true);
    try {
      const result = await probeDesktopContract();
      setDesktopContract(result);
      recordRuntimeLog(
        result.ok ? 'INFO' : 'WARN',
        'desktop-bridge',
        result.ok
          ? 'Desktop bridge command contract passed'
          : 'Desktop bridge command contract failed',
        result,
      );
    } finally {
      setProbingContract(false);
    }
  };

  const runDesktopMediaProbe = async () => {
    setProbingMediaTools(true);
    try {
      const result = await probeDesktopMediaTools();
      setDesktopMediaTools(result);
      recordRuntimeLog(
        result.ffmpeg.available && result.ffprobe.available ? 'INFO' : 'WARN',
        'desktop-media',
        result.ffmpeg.available && result.ffprobe.available
          ? 'Native FFmpeg tools detected'
          : 'Native FFmpeg tools unavailable',
        result,
      );
    } finally {
      setProbingMediaTools(false);
    }
  };

  const runDesktopChatJobProbe = async () => {
    setProbingChatJobs(true);
    try {
      const result = await probeDesktopChatJobs();
      setDesktopChatJobs(result);
      recordRuntimeLog(
        result.available ? 'INFO' : 'WARN',
        'desktop-chat',
        result.available
          ? 'Desktop durable Chat jobs available'
          : 'Desktop durable Chat jobs unavailable',
        result,
      );
    } finally {
      setProbingChatJobs(false);
    }
  };

  return (
    <div className="flex flex-col items-center px-6 py-7 text-center">
      <img src="/logo_dark.ico" alt="Unlimited Works" className="size-14 object-contain" />
      <h3 className="mt-3 text-lg font-semibold">Unlimited Works</h3>
      <p className="mt-1 text-xs text-zinc-500">Version 0.3.967</p>
      <div className="mt-4 w-full max-w-sm rounded-xl border border-zinc-200 p-3 text-left dark:border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium">桌面能力适配</span>
          <span className="rounded-full bg-black/5 px-2 py-1 text-[9px] uppercase text-zinc-500 dark:bg-white/[.06]">
            {desktop.kind}
          </span>
        </div>
        {desktopVersion && (
          <div className="mt-1 font-mono text-[10px] text-zinc-400">
            Host {desktopVersion}
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-1">
          {Object.entries(desktop.capabilities).map(([capability, enabled]) => (
            <span
              key={capability}
              className={`rounded px-1.5 py-0.5 text-[9px] ${
                enabled
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-zinc-500/10 text-zinc-500'
              }`}
            >
              {capability}
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-zinc-200 pt-2.5 dark:border-white/10">
          <div className="min-w-0">
            <div className="text-[11px] font-medium">桌面桥接诊断</div>
            <div
              className={`mt-0.5 text-[10px] ${
                desktopProbe?.ok
                  ? 'text-emerald-500'
                  : desktopProbe
                    ? 'text-rose-500'
                    : 'text-zinc-400'
              }`}
            >
              {desktopProbe
                ? desktopProbe.ok
                  ? `桥接正常 · ${desktopProbe.latencyMs}ms · Host ${
                      desktopProbe.version ?? desktopVersion ?? '-'
                    }`
                  : `桥接失败 · ${desktopProbe.error ?? 'unknown error'}`
                : '尚未执行宿主命令探针'}
            </div>
            <div
              className={`mt-0.5 text-[10px] ${
                desktopContract?.ok
                  ? 'text-emerald-500'
                  : desktopContract
                    ? 'text-rose-500'
                    : 'text-zinc-400'
              }`}
            >
              {desktopContract
                ? desktopContract.ok
                  ? `扩展桥接正常 · ${desktopContract.commands.length} 个命令`
                  : `扩展桥接失败 · ${desktopContract.error ?? 'unknown error'}`
                : '尚未验证文件、后台任务和通知命令'}
            </div>
            <div
              className={`mt-0.5 text-[10px] ${
                desktopMediaTools?.ffmpeg.available &&
                desktopMediaTools.ffprobe.available
                  ? 'text-emerald-500'
                  : desktopMediaTools
                    ? 'text-amber-500'
                    : 'text-zinc-400'
              }`}
            >
              {desktopMediaTools
                ? desktopMediaTools.ffmpeg.available &&
                  desktopMediaTools.ffprobe.available
                  ? `原生 FFmpeg 就绪 · ${desktopMediaTools.ffmpeg.path ?? 'ffmpeg'}`
                  : '原生 FFmpeg 或 FFprobe 不可用，将回退到 Next 导出'
                : '尚未探测原生 FFmpeg / FFprobe'}
            </div>
            <div
              className={`mt-0.5 text-[10px] ${
                desktopChatJobs?.available
                  ? 'text-emerald-500'
                  : desktopChatJobs
                    ? 'text-amber-500'
                    : 'text-zinc-400'
              }`}
            >
              {desktopChatJobs
                ? desktopChatJobs.available
                  ? `宿主持久 Chat 就绪${
                      desktopChatJobs.supportsTools
                        ? ' · 支持工具回调'
                        : ' · 仅文本任务'
                    }${
                      desktopChatJobs.version
                        ? ` · ${desktopChatJobs.version}`
                        : ''
                    }`
                  : '宿主持久 Chat 不可用，将使用应用内运行'
                : '尚未探测宿主持久 Chat job'}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            <button
              type="button"
              aria-label="检测宿主 Chat Job"
              disabled={probingChatJobs || desktop.kind === 'browser'}
              onClick={() => void runDesktopChatJobProbe()}
              className="SettingsAction disabled:opacity-40"
            >
              <RefreshCw
                size={12}
                className={probingChatJobs ? 'animate-spin' : undefined}
              />
              {probingChatJobs ? '探测中…' : 'Chat Job'}
            </button>
            <button
              type="button"
              aria-label="检测原生 FFmpeg"
              disabled={probingMediaTools || desktop.kind === 'browser'}
              onClick={() => void runDesktopMediaProbe()}
              className="SettingsAction disabled:opacity-40"
            >
              <RefreshCw
                size={12}
                className={probingMediaTools ? 'animate-spin' : undefined}
              />
              {probingMediaTools ? '探测中…' : '原生媒体'}
            </button>
            <button
              type="button"
              aria-label="验证桌面扩展桥接"
              disabled={probingContract || desktop.kind === 'browser'}
              onClick={() => void runDesktopContractProbe()}
              className="SettingsAction disabled:opacity-40"
            >
              <RefreshCw
                size={12}
                className={probingContract ? 'animate-spin' : undefined}
              />
              {probingContract ? '验证中…' : '扩展验证'}
            </button>
            <button
              type="button"
              aria-label="检测桌面桥接"
              disabled={probingDesktop}
              onClick={() => void runDesktopProbe()}
              className="SettingsAction disabled:opacity-40"
            >
              <RefreshCw
                size={12}
                className={probingDesktop ? 'animate-spin' : undefined}
              />
              {probingDesktop ? '检测中…' : '检测'}
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => pushToast('当前已是本地复刻版本。', 'success', '检查更新')}
        className="mt-3 SettingsAction"
      >
        <RefreshCw size={13} />
        检查更新
      </button>
      <div className="mt-5 max-w-sm text-sm leading-6 text-zinc-500">
        <div className="font-medium text-zinc-700 dark:text-zinc-300">Yukirito</div>
        <div>UE美术 &amp; 独立开发者</div>
        <div>YukiritoStudio</div>
        <div>-Yukirito-</div>
      </div>
      <div className="mt-5 grid w-full max-w-sm grid-cols-2 gap-3">
        {['Bilibili', '小红书', '抖音', 'Notion'].map((item) => (
          <button
            key={item}
            type="button"
            className="h-10 rounded-lg border border-zinc-200 text-xs text-zinc-600 hover:bg-black/[.04] dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[.05]"
          >
            {item}
          </button>
        ))}
      </div>
      <div className="mt-6 w-full rounded-xl bg-zinc-100 p-4 dark:bg-white/[.05]">
        <div className="text-xs font-medium">用户群</div>
        <p className="mt-1 text-[10px] text-zinc-500">若扫码失败，请联系微信号: YukiritoStudio</p>
      </div>
      <p className="mt-5 text-[10px] text-zinc-400">
        Copyright © 2026 Yukirito. All Rights Reserved.
      </p>
      <div className="mt-3 flex gap-3 text-[11px] text-violet-500">
        <button type="button">软件许可协议</button>
        <button type="button">隐私声明</button>
        <button type="button" className="text-rose-500">
          重置授权
        </button>
      </div>
    </div>
  );
}

