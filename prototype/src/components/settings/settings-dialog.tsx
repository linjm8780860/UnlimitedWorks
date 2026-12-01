'use client';

import {
  CircleHelp,
  FileText,
  Gauge,
  Globe2,
  KeyRound,
  LayoutGrid,
  Palette,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import { ApiSettings } from '@/features/settings/sections/api-settings';
import { GeneralSettings } from '@/features/settings/sections/general-settings';
import {
  AboutSettings,
  LogSettings,
  PerformanceSettings,
  ProSettings,
  ProxySettings,
} from '@/features/settings/sections/system-settings';
import { AssetLibrarySettings } from '@/features/assets/asset-library-settings';

type SettingsTab =
  | '通用'
  | 'UW Harness'
  | '资产库'
  | 'API 配置'
  | '代理设置'
  | '性能'
  | '日志'
  | 'UW Pro'
  | '关于';

const settingsTabs: Array<{
  id: SettingsTab;
  icon: typeof Palette;
}> = [
  { id: '通用', icon: Palette },
  { id: 'UW Harness', icon: Sparkles },
  { id: '资产库', icon: LayoutGrid },
  { id: 'API 配置', icon: KeyRound },
  { id: '代理设置', icon: Globe2 },
  { id: '性能', icon: Gauge },
  { id: '日志', icon: FileText },
  { id: 'UW Pro', icon: Wrench },
  { id: '关于', icon: CircleHelp },
];

const widthBySize = {
  compact: 'w-[680px]',
  default: 'w-[800px]',
  wide: 'w-[960px]',
} as const;

export function SettingsDialog() {
  const settingsOpen = useShellStore((state) => state.settingsOpen);
  const closeSettings = useShellStore((state) => state.closeSettings);
  const tab = useShellStore((state) => state.settingsTab) as SettingsTab;
  const setTab = useShellStore((state) => state.setSettingsTab);
  const settingsSize = useSettingsStore((state) => state.settingsSize);

  if (!settingsOpen) return null;

  return (
    <div
      data-settings-backdrop="1"
      className="fixed inset-0 z-[225] flex items-center justify-center bg-[#151517] px-3 py-3"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeSettings();
      }}
    >
      <div
        data-settings-mask="1"
        className="pointer-events-none absolute inset-0 bg-black/50"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        className={`VOzbGW_panel uw-settings-panel uw-system-font relative flex h-[min(800px,calc(100vh-24px))] max-w-[calc(100vw-24px)] ${widthBySize[settingsSize]} overflow-hidden rounded-[28px] bg-white text-[12px] leading-[18px] text-zinc-900 dark:bg-[#2c2c2e] dark:text-[#f9fafb]`}
      >
        <nav className="VOzbGW_nav flex w-[188px] shrink-0 flex-col gap-[18px] px-3 pb-0 pt-[22px]">
          <div className="VOzbGW_navTitle">设置</div>
          <div className="VOzbGW_navList flex flex-col gap-1">
            {settingsTabs.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-pressed={tab === item.id}
                  className={`flex h-10 w-[164px] items-center gap-2 rounded-xl py-[9px] pl-3 pr-4 text-left text-sm font-normal leading-[22px] transition-colors ${
                    tab === item.id
                      ? 'bg-black/[.06] text-zinc-950 dark:bg-[#43454a] dark:text-[#f9fafb]'
                      : 'text-zinc-500 hover:bg-black/[.04] hover:text-zinc-900 dark:text-[#f9fafb] dark:hover:bg-white/[.05]'
                  }`}
                >
                  <Icon size={16} />
                  <span className="min-w-0 flex-1 truncate">{item.id}</span>
                </button>
              );
            })}
          </div>
        </nav>
        <div className="VOzbGW_content flex min-w-0 flex-1 flex-col">
          <button
            type="button"
            onClick={closeSettings}
            title="关闭"
            aria-label="关闭设置"
            className="absolute right-3.5 top-5 z-10 grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-black/[.05] dark:hover:bg-white/[.08]"
          >
            <X size={15} />
          </button>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === '通用' && <GeneralSettings />}
            {tab === 'UW Harness' && <HarnessSettings />}
            {tab === '资产库' && <AssetLibrarySettings />}
            {tab === 'API 配置' && <ApiSettings />}
            {tab === '代理设置' && <ProxySettings />}
            {tab === '性能' && <PerformanceSettings />}
            {tab === '日志' && <LogSettings />}
            {tab === 'UW Pro' && <ProSettings />}
            {tab === '关于' && <AboutSettings />}
          </div>
        </div>
      </section>
    </div>
  );
}

function HarnessSettings() {
  return (
    <div className="space-y-5 px-6 py-5">
      <div className="rounded-xl border border-zinc-200 p-4 dark:border-white/10">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">通用设置</div>
            <div className="mt-1 text-xs text-zinc-500">Agent 预设</div>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-500">
            已就绪
          </span>
        </div>
        <div className="mt-4 text-[26px] font-bold tracking-[.18em] text-zinc-300 dark:text-zinc-600">
          UW
          <span className="ml-2 text-[10px] tracking-[.35em]">HARNESS</span>
        </div>
        <p className="mt-4 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
          UW 会话 Agent 工作台，支持目标、计划、任务、工具调用与画布协作。
        </p>
        <p className="mt-2 text-xs leading-5 text-zinc-500">
          连接插件服务后可配置语言、外观和工作视图。
        </p>
      </div>
    </div>
  );
}


