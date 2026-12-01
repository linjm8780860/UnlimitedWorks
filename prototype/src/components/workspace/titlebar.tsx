'use client';

import {
  LogOut,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Square,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import { clearBizyairSession } from '@/features/auth/auth-client';
import { useAuthStore } from '@/features/auth/auth-store';
import {
  controlDesktopWindow,
  detectDesktopBridge,
  type DesktopBridgeStatus,
} from '@/platform/desktop-bridge';

export function Titlebar() {
  const sidebarCollapsed = useShellStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useShellStore((state) => state.setSidebarCollapsed);
  const pushToast = useShellStore((state) => state.pushToast);
  const authenticated = useAuthStore((state) => state.authenticated);
  const authReady = useAuthStore((state) => state.ready);
  const user = useAuthStore((state) => state.user);
  const [desktop, setDesktop] = useState<DesktopBridgeStatus | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setDesktop(detectDesktopBridge());
  }, []);

  const controlWindow = async (action: 'minimize' | 'maximize' | 'close') => {
    try {
      await controlDesktopWindow(action);
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '窗口控制不可用',
      );
    }
  };

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await clearBizyairSession();
      useAuthStore.getState().reset();
      window.location.replace('/login');
    } catch (error) {
      setSigningOut(false);
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '退出失败',
      );
    }
  };

  return (
    <header
      data-testid="window-titlebar"
      className="fixed inset-x-0 top-0 z-[160] flex h-8 select-none items-center border-b border-white/[.06] bg-[#1b1b1c] text-zinc-300 dark:border-white/[.06] dark:bg-[#1b1b1c] dark:text-zinc-300 light:border-zinc-200 light:bg-white light:text-zinc-700"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex h-full shrink-0 items-center gap-1.5 pl-2.5 pr-1 text-[11px]">
        <img
          src="/logo_dark.ico"
          alt="UW Logo"
          className="pointer-events-none h-5 w-5 object-contain"
          draggable={false}
        />
        <span className="pointer-events-none font-medium">Unlimited Works</span>
      </div>
      <button
        type="button"
        aria-label={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
        title={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
        aria-expanded={!sidebarCollapsed}
        aria-controls="workspace-sidebar"
        onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
        className="flex h-8 w-10 items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 hover:bg-black/5 dark:hover:bg-white/10"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
      </button>
      <div
        className="h-full min-w-0 flex-1"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      />
      {authReady && authenticated && (
        <div
          className="flex h-full shrink-0 items-center gap-1.5 border-l border-white/[.06] px-2 text-[10px] text-zinc-500"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {user?.avatar ? (
            <img
              src={user.avatar}
              alt=""
              className="size-5 rounded-full object-cover"
            />
          ) : (
            <span className="grid size-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
              <UserRound size={12} />
            </span>
          )}
          <span className="max-w-[120px] truncate text-zinc-400">
            {user?.nick_name || user?.email || 'BizyAir'}
          </span>
          <button
            type="button"
            aria-label="退出 BizyAir 登录"
            title="退出登录"
            disabled={signingOut}
            onClick={() => void signOut()}
            className="grid size-6 place-items-center rounded text-zinc-600 transition hover:bg-white/10 hover:text-zinc-200 disabled:cursor-wait disabled:opacity-50"
          >
            <LogOut size={12} />
          </button>
        </div>
      )}
      {desktop?.capabilities.windowControls && (
        <div
          className="flex h-full shrink-0 items-center"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <button
            type="button"
            aria-label="最小化窗口"
            title="最小化"
            onClick={() => void controlWindow('minimize')}
            className="grid h-8 w-10 place-items-center text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            aria-label="最大化窗口"
            title="最大化"
            onClick={() => void controlWindow('maximize')}
            className="grid h-8 w-10 place-items-center text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            aria-label="关闭窗口"
            title="关闭"
            onClick={() => void controlWindow('close')}
            className="grid h-8 w-10 place-items-center text-zinc-500 hover:bg-rose-500 hover:text-white"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </header>
  );
}

