import {
  planDesktopPluginDependencyInstall,
  probeDesktopPluginDependencies,
  runDesktopPluginDependencyInstall,
} from '@/platform/desktop-bridge';
import type { PluginDependencyStatus } from './plugin-dependencies';

export type PluginDependencyInstallPlanView = {
  packageManager?: string;
  displayCommand?: string;
  autoInstall: boolean;
  reason: string;
};

export async function loadPluginDependencyStatuses() {
  const native = await probeDesktopPluginDependencies();
  if (native) {
    return native as PluginDependencyStatus[];
  }
  const response = await fetch('/api/plugins/dependencies', {
    cache: 'no-store',
  });
  const payload = (await response.json()) as {
    results?: PluginDependencyStatus[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }
  return payload.results ?? [];
}

export async function loadPluginDependencyInstallState(pluginId: string) {
  const nativePlan = await planDesktopPluginDependencyInstall(pluginId);
  if (nativePlan) {
    const nativeStatuses = await probeDesktopPluginDependencies();
    const status = nativeStatuses?.find(
      (entry) => entry.pluginId === pluginId,
    );
    return {
      status: status as PluginDependencyStatus | undefined,
      plan: nativePlan as PluginDependencyInstallPlanView,
    };
  }
  const response = await fetch(
    `/api/plugins/dependencies/install?pluginId=${encodeURIComponent(pluginId)}`,
    { cache: 'no-store' },
  );
  const payload = (await response.json()) as {
    status?: PluginDependencyStatus;
    plan?: PluginDependencyInstallPlanView;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }
  return payload;
}

export async function installPluginDependency(pluginId: string) {
  const native = await runDesktopPluginDependencyInstall(pluginId);
  if (native) {
    return native as {
      state: string;
      status: PluginDependencyStatus;
      error?: string;
    };
  }
  const response = await fetch('/api/plugins/dependencies/install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pluginId, autoInstall: true }),
  });
  const payload = (await response.json()) as {
    state?: string;
    status?: PluginDependencyStatus;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `HTTP ${response.status}`);
  }
  return payload as {
    state: string;
    status: PluginDependencyStatus;
    error?: string;
  };
}
