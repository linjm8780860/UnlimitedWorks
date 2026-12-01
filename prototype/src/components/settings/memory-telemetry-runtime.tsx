'use client';

import { useEffect, useRef } from 'react';
import { useChatStore } from '@/features/chat/chat-store';
import { useGenerationTaskStore } from '@/features/canvas/generation-task-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import {
  cleanupRuntimeMemory,
  formatMemoryBytes,
  refreshMemoryTelemetry,
  useMemoryTelemetryStore,
} from '@/features/settings/memory-telemetry-store';

const CLEANUP_COOLDOWN_MS = 60_000;

export function MemoryTelemetryRuntime() {
  const showMemoryHud = useSettingsStore(
    (state) => state.showMemoryHud,
  );
  const automaticCleanup = useSettingsStore(
    (state) => state.automaticMemoryCleanupEnabled,
  );
  const thresholdGb = useSettingsStore(
    (state) => state.memoryCleanupThresholdGb,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const chatRuns = useChatStore((state) => state.runs);
  const generationTasks = useGenerationTaskStore(
    (state) => state.tasks,
  );
  const cleanupStartedRef = useRef(false);
  const deferredToastRef = useRef(false);

  useEffect(() => {
    if (!showMemoryHud && !automaticCleanup) {
      useMemoryTelemetryStore.getState().setAutoStatus('off');
      return;
    }
    let stopped = false;
    let polling = false;
    const poll = async () => {
      if (stopped || polling) return;
      polling = true;
      try {
        const snapshot = await refreshMemoryTelemetry();
        if (!automaticCleanup || stopped) return;
        const store = useMemoryTelemetryStore.getState();
        if (!snapshot.nativeSnapshot?.supported) {
          store.setAutoStatus('unavailable');
          return;
        }
        const busy =
          Object.values(chatRuns).some(
            (run) => run.status === 'running',
          ) ||
          generationTasks.some(
            (task) =>
              task.status === 'running' ||
              task.status === 'queued',
          );
        const thresholdBytes = thresholdGb * 1024 ** 3;
        const webviewBytes =
          snapshot.nativeSnapshot.webviewProcessBytes ?? 0;
        if (webviewBytes < thresholdBytes) {
          deferredToastRef.current = false;
          store.setAutoStatus('monitoring');
          return;
        }
        if (busy) {
          store.setAutoStatus('deferred');
          if (!deferredToastRef.current) {
            deferredToastRef.current = true;
            pushToast(
              '内存已达到清理阈值，将在当前任务结束后自动清理。',
              'default',
              '内存保护',
            );
          }
          return;
        }
        const lastCleanupAt = store.lastCleanupAt;
        if (
          lastCleanupAt &&
          Date.now() - lastCleanupAt < CLEANUP_COOLDOWN_MS
        ) {
          store.setAutoStatus('cooldown');
          return;
        }
        if (cleanupStartedRef.current) return;
        cleanupStartedRef.current = true;
        deferredToastRef.current = false;
        const result = await cleanupRuntimeMemory();
        const before =
          result.nativeBefore?.webviewProcessBytes;
        const after =
          result.nativeAfter?.webviewProcessBytes;
        pushToast(
          `内存清理完成 · WebView2 ${formatMemoryBytes(before)} → ${formatMemoryBytes(after)}`,
          'success',
          '内存保护',
        );
        recordRuntimeLog(
          'INFO',
          'memory-guard',
          'Automatic runtime memory cleanup completed',
          {
            thresholdGb,
            webviewBeforeBytes: before,
            webviewAfterBytes: after,
            jsHeapBeforeBytes: result.before.usedBytes,
            jsHeapAfterBytes: result.after.usedBytes,
            gcAvailable: result.gcAvailable,
          },
        );
        useMemoryTelemetryStore.getState().setAutoStatus('cooldown');
      } catch (error) {
        recordRuntimeLog(
          'WARN',
          'memory-guard',
          'Runtime memory telemetry failed',
          {
            error:
              error instanceof Error ? error.message : String(error),
          },
        );
      } finally {
        cleanupStartedRef.current = false;
        polling = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [
    automaticCleanup,
    chatRuns,
    generationTasks,
    pushToast,
    showMemoryHud,
    thresholdGb,
  ]);

  return null;
}
