'use client';

import { create } from 'zustand';
import {
  sampleDesktopMemory,
  type DesktopMemorySnapshot,
} from '@/platform/desktop-bridge';

export type JsHeapSnapshot = {
  available: boolean;
  usedBytes: number;
  totalBytes: number;
  limitBytes: number;
  sampledAt?: number;
};

export type MemoryAutoStatus =
  | 'off'
  | 'monitoring'
  | 'deferred'
  | 'cooldown'
  | 'cleaning'
  | 'unavailable';

type MemoryTelemetryState = {
  nativeSnapshot: DesktopMemorySnapshot | null;
  jsHeapSnapshot: JsHeapSnapshot;
  autoStatus: MemoryAutoStatus;
  cleanupInProgress: boolean;
  lastCleanupAt: number | null;
  setSnapshots: (
    nativeSnapshot: DesktopMemorySnapshot | null,
    jsHeapSnapshot: JsHeapSnapshot,
  ) => void;
  setAutoStatus: (status: MemoryAutoStatus) => void;
  setCleanupInProgress: (inProgress: boolean) => void;
  markCleanupAt: (timestamp: number) => void;
};

const unavailableHeap: JsHeapSnapshot = {
  available: false,
  usedBytes: 0,
  totalBytes: 0,
  limitBytes: 0,
};

type ChromiumPerformance = Performance & {
  memory?: {
    usedJSHeapSize?: number;
    totalJSHeapSize?: number;
    jsHeapSizeLimit?: number;
  };
};

export const useMemoryTelemetryStore = create<MemoryTelemetryState>(
  (set) => ({
    nativeSnapshot: null,
    jsHeapSnapshot: unavailableHeap,
    autoStatus: 'off',
    cleanupInProgress: false,
    lastCleanupAt: null,
    setSnapshots: (nativeSnapshot, jsHeapSnapshot) =>
      set({ nativeSnapshot, jsHeapSnapshot }),
    setAutoStatus: (autoStatus) => set({ autoStatus }),
    setCleanupInProgress: (cleanupInProgress) =>
      set({ cleanupInProgress }),
    markCleanupAt: (lastCleanupAt) => set({ lastCleanupAt }),
  }),
);

export function collectJsHeapSnapshot(): JsHeapSnapshot {
  const memory = (performance as ChromiumPerformance).memory;
  if (
    !memory ||
    !Number.isFinite(memory.usedJSHeapSize) ||
    !Number.isFinite(memory.jsHeapSizeLimit)
  ) {
    return { ...unavailableHeap, sampledAt: Date.now() };
  }
  return {
    available: true,
    usedBytes: Math.max(0, memory.usedJSHeapSize ?? 0),
    totalBytes: Math.max(0, memory.totalJSHeapSize ?? 0),
    limitBytes: Math.max(0, memory.jsHeapSizeLimit ?? 0),
    sampledAt: Date.now(),
  };
}

export async function refreshMemoryTelemetry() {
  let nativeSnapshot: DesktopMemorySnapshot | null = null;
  try {
    nativeSnapshot = await sampleDesktopMemory();
  } catch (error) {
    nativeSnapshot = {
      supported: false,
      sampledAt: Date.now(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
  const jsHeapSnapshot = collectJsHeapSnapshot();
  useMemoryTelemetryStore
    .getState()
    .setSnapshots(nativeSnapshot, jsHeapSnapshot);
  return { nativeSnapshot, jsHeapSnapshot };
}

export function formatMemoryBytes(bytes: number | undefined) {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return '不可用';
  }
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  }
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

let cleanupPromise: Promise<{
  before: JsHeapSnapshot;
  after: JsHeapSnapshot;
  nativeBefore: DesktopMemorySnapshot | null;
  nativeAfter: DesktopMemorySnapshot | null;
  gcAvailable: boolean;
}> | null = null;

export async function cleanupRuntimeMemory() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const store = useMemoryTelemetryStore.getState();
    store.setCleanupInProgress(true);
    store.setAutoStatus('cleaning');
    const before = collectJsHeapSnapshot();
    const nativeBefore = store.nativeSnapshot;
    window.dispatchEvent(
      new CustomEvent('uw:runtime-memory-cleanup', {
        detail: { preserveActiveMedia: true },
      }),
    );
    const chromiumGc = (
      window as Window & { gc?: () => void }
    ).gc;
    const gcAvailable = typeof chromiumGc === 'function';
    if (gcAvailable) {
      chromiumGc();
      chromiumGc();
    }
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    const refreshed = await refreshMemoryTelemetry();
    store.markCleanupAt(Date.now());
    return {
      before,
      after: refreshed.jsHeapSnapshot,
      nativeBefore,
      nativeAfter: refreshed.nativeSnapshot,
      gcAvailable,
    };
  })().finally(() => {
    const store = useMemoryTelemetryStore.getState();
    store.setCleanupInProgress(false);
    store.setAutoStatus(
      store.autoStatus === 'cleaning'
        ? 'off'
        : store.autoStatus,
    );
    cleanupPromise = null;
  });
  return cleanupPromise;
}
