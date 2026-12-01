'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SettingsDialog } from '@/components/settings/settings-dialog';
import { AutomationRuntime } from '@/components/automations/automation-runtime';
import { AutomationDesktopRuntime } from '@/components/automations/automation-desktop-runtime';
import { GlobalToolIslands } from './global-tool-islands';
import { McpCanvasRuntime } from './mcp-canvas-runtime';
import { ToastStack } from '@/components/ui/toast-stack';
import { Sidebar } from './sidebar';
import { SplashScreen } from './splash-screen';
import { Titlebar } from './titlebar';
import { RuntimeLogBridge } from './runtime-log-bridge';
import { ChatRuntime } from '@/components/chat/chat-runtime';
import { GenerationTaskRuntime } from '@/components/canvas/generation-task-runtime';
import { AssetTrashRuntime } from '@/components/assets/asset-trash-runtime';
import { PluginPreviewRuntime } from '@/components/plugins/plugin-preview-runtime';
import { PluginOperationsRuntime } from '@/components/plugins/plugin-operations-runtime';
import { PluginDependencyRuntime } from '@/components/plugins/plugin-dependency-runtime';
import { MemoryTelemetryRuntime } from '@/components/settings/memory-telemetry-runtime';
import { AuthSessionRuntime } from '@/features/auth/auth-session-runtime';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useAssetStore } from '@/features/assets/asset-store';
import { useSkillsStore } from '@/features/skills/skills-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import { setDesktopTitlebarTheme } from '@/platform/desktop-bridge';

export function AppShell({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const theme = useShellStore((state) => state.theme);
  const sidebarCollapsed = useShellStore((state) => state.sidebarCollapsed);
  const sidebarWidth = useShellStore((state) => state.sidebarWidth);
  const setSidebarCollapsed = useShellStore((state) => state.setSidebarCollapsed);
  const pushToast = useShellStore((state) => state.pushToast);
  const hydrateAssets = useAssetStore((state) => state.hydrateAssets);
  const initializeBuiltInSkills = useSkillsStore(
    (state) => state.initializeBuiltInSkills,
  );
  const assetPersistenceError = useAssetStore((state) => state.persistenceError);
  const reportedAssetErrorRef = useRef<string | null>(null);
  const contentLeft = sidebarCollapsed ? 48 : sidebarWidth;

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-dark', 'theme-light');
    root.classList.add(`theme-${theme}`);
    root.dataset.uwTheme = theme;
    void setDesktopTitlebarTheme(theme === 'dark').catch((error) => {
      recordRuntimeLog(
        'WARN',
        'desktop-shell',
        'Failed to synchronize titlebar theme',
        {
          theme,
          error: error instanceof Error ? error.message : String(error),
        },
      );
    });
  }, [theme]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const collapseForMobile = () => {
      if (media.matches) setSidebarCollapsed(true);
    };
    collapseForMobile();
    media.addEventListener('change', collapseForMobile);
    return () => media.removeEventListener('change', collapseForMobile);
  }, [setSidebarCollapsed]);

  useEffect(() => {
    void hydrateAssets().catch(() => undefined);
  }, [hydrateAssets]);

  useEffect(() => {
    void initializeBuiltInSkills().catch((error) => {
      recordRuntimeLog(
        'ERROR',
        'skills',
        'Failed to initialize built-in skills',
        {
          error: error instanceof Error ? error.message : String(error),
        },
      );
    });
  }, [initializeBuiltInSkills]);

  useEffect(() => {
    if (
      !assetPersistenceError ||
      reportedAssetErrorRef.current === assetPersistenceError
    ) {
      return;
    }
    reportedAssetErrorRef.current = assetPersistenceError;
    recordRuntimeLog('ERROR', 'assets', assetPersistenceError);
    pushToast(assetPersistenceError, 'error', '资产持久化失败');
  }, [assetPersistenceError, pushToast]);

  return (
    <div
      className={`uw-workspace w-screen h-screen overflow-hidden ${
        theme === 'dark' ? 'dark text-zinc-100' : 'text-zinc-900'
      }`}
      data-theme={theme}
      data-app-hydrated={hydrated ? 'true' : 'false'}
      style={{
        backgroundColor: theme === 'dark' ? '#09090b' : '#f9fafb',
        ['--uw-sidebar-width' as string]: `${contentLeft}px`,
      }}
    >
      <Titlebar />
      <Sidebar />
      <GlobalToolIslands />
      <SplashScreen />
      <div
        className="uw-workspace-content"
        style={{
          position: 'absolute',
          left: contentLeft,
          right: 0,
          top: 32,
          bottom: 0,
        }}
      >
        {children}
      </div>
      <SettingsDialog />
      <AutomationRuntime />
      <AutomationDesktopRuntime />
      <ChatRuntime />
      <GenerationTaskRuntime />
      <AssetTrashRuntime />
      <PluginPreviewRuntime />
      <PluginOperationsRuntime />
      <PluginDependencyRuntime />
      <McpCanvasRuntime />
      <MemoryTelemetryRuntime />
      <RuntimeLogBridge />
      <AuthSessionRuntime />
      <ToastStack />
    </div>
  );
}

