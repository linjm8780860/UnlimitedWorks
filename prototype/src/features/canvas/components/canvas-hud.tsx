'use client';

import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/features/settings/settings-store';
import {
  formatMemoryBytes,
  useMemoryTelemetryStore,
} from '@/features/settings/memory-telemetry-store';

export function CanvasHud({
  selectedCount,
  nodeCount,
  viewportCount,
}: {
  selectedCount: number;
  nodeCount: number;
  viewportCount: number;
}) {
  const [fps, setFps] = useState(0);
  const showPerformanceHud = useSettingsStore(
    (state) => state.showPerformanceHud,
  );
  const showMemoryHud = useSettingsStore(
    (state) => state.showMemoryHud,
  );
  const nativeSnapshot = useMemoryTelemetryStore(
    (state) => state.nativeSnapshot,
  );
  const jsHeapSnapshot = useMemoryTelemetryStore(
    (state) => state.jsHeapSnapshot,
  );
  const autoStatus = useMemoryTelemetryStore(
    (state) => state.autoStatus,
  );
  const automaticCleanup = useSettingsStore(
    (state) => state.automaticMemoryCleanupEnabled,
  );
  const cleanupThresholdGb = useSettingsStore(
    (state) => state.memoryCleanupThresholdGb,
  );

  useEffect(() => {
    let animationFrame = 0;
    let frames = 0;
    let sampledAt = performance.now();
    const sample = (now: number) => {
      frames += 1;
      if (now - sampledAt >= 1000) {
        setFps(Math.round((frames * 1000) / (now - sampledAt)));
        frames = 0;
        sampledAt = now;
      }
      animationFrame = window.requestAnimationFrame(sample);
    };
    animationFrame = window.requestAnimationFrame(sample);
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  return (
    <div
      className={`absolute right-4 top-4 z-[95] ${
        showMemoryHud ? 'min-w-[190px]' : 'w-[113px]'
      } whitespace-nowrap rounded-lg border border-zinc-200 bg-white/85 px-3 py-2 font-mono text-xs leading-4 text-zinc-800 dark:border-white/10 dark:bg-[#18181b]/75 dark:text-zinc-200`}
    >
      {showPerformanceHud && (
        <>
          <div>FPS {fps}</div>
          <div>
            Selected {selectedCount}/{nodeCount}
          </div>
          <div>Viewport {viewportCount}</div>
        </>
      )}
      {showMemoryHud && (
        <div
          className={
            showPerformanceHud
              ? 'mt-2 border-t border-zinc-200 pt-2 dark:border-white/10'
              : ''
          }
        >
          <div>
            WebView2{' '}
            {nativeSnapshot?.supported
              ? formatMemoryBytes(nativeSnapshot.webviewProcessBytes)
              : '不可用'}
          </div>
          <div>
            JS Heap{' '}
            {jsHeapSnapshot.available
              ? `${formatMemoryBytes(
                  jsHeapSnapshot.usedBytes,
                )} / ${formatMemoryBytes(jsHeapSnapshot.limitBytes)}`
              : '不可用'}
          </div>
          <div>
            Auto{' '}
            {automaticCleanup
              ? `${
                  nativeSnapshot?.supported
                    ? formatMemoryBytes(
                        nativeSnapshot.webviewProcessBytes,
                      )
                    : '不可用'
                } / ${cleanupThresholdGb} GB · ${
                  {
                    monitoring: '监测中',
                    deferred: '任务后清理',
                    cooldown: '冷却中',
                    cleaning: '清理中',
                    unavailable: '不可用',
                    off: '关闭',
                  }[autoStatus]
                }`
              : '关闭'}
          </div>
        </div>
      )}
    </div>
  );
}
