'use client';

import {
  ChevronDown,
  Eye,
  EyeOff,
  Globe2,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ApiChannelConfig,
  ApiKeyColor,
  BaseUrlPreset,
} from '@/lib/types';
import {
  activateApiKeyEntry,
  activeApiKeyEntry,
  addApiKeyEntry,
  normalizeApiChannelConfig,
  removeApiKeyEntry,
  updateApiKeyEntry,
} from '@/features/settings/api-channel-config';

const colorClasses: Record<ApiKeyColor, string> = {
  violet: 'bg-violet-500',
  blue: 'bg-blue-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  cyan: 'bg-cyan-500',
  orange: 'bg-orange-500',
  zinc: 'bg-zinc-500',
};

function normalizedUrl(value: string) {
  return value.trim().replace(/\/+$/, '').toLowerCase();
}

export function ApiKeyField({
  channel,
  channelId,
  onChange,
  multiKeyEnabled = true,
}: {
  channel: ApiChannelConfig;
  channelId: string;
  onChange: (channel: ApiChannelConfig) => void;
  multiKeyEnabled?: boolean;
}) {
  const normalized = useMemo(
    () => normalizeApiChannelConfig(channelId, channel),
    [channel, channelId],
  );
  const active = activeApiKeyEntry(normalized);
  const [showKey, setShowKey] = useState(false);
  const [keyMenuOpen, setKeyMenuOpen] = useState(false);
  const [labelDraft, setLabelDraft] = useState(active?.label ?? 'Key 1');

  useEffect(() => {
    setLabelDraft(active?.label ?? 'Key 1');
  }, [active?.id, active?.label]);

  if (!active) return null;

  const updateEntry = (
    entryId: string,
    patch: { label?: string; key?: string; color?: ApiKeyColor },
  ) => {
    onChange(updateApiKeyEntry(normalized, entryId, patch));
  };

  const commitLabel = () => {
    const label = labelDraft.trim();
    if (!label || label === active.label) {
      setLabelDraft(active.label);
      return;
    }
    updateEntry(active.id, { label });
  };

  if (!multiKeyEnabled) {
    return (
      <div className="relative">
        <input
          type={showKey ? 'text' : 'password'}
          value={active.key}
          aria-label="API 密钥"
          onChange={(event) =>
            updateEntry(active.id, { key: event.target.value })
          }
          placeholder="输入 API 密钥..."
          className="uw-password-field h-[38px] w-full rounded-xl border border-zinc-200 bg-slate-100/50 py-2 pl-3 pr-3 text-sm text-zinc-800 outline-none transition-colors placeholder:text-zinc-400 focus:border-blue-500/50 dark:border-white/10 dark:bg-white/5 dark:text-[#f9fafb] dark:placeholder:text-zinc-600 dark:focus:border-blue-500/50"
        />
        <button
          type="button"
          onClick={() => setShowKey((current) => !current)}
          title={showKey ? '隐藏' : '显示'}
          aria-label={showKey ? '隐藏 API 密钥' : '显示 API 密钥'}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-500 transition-colors hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
        >
          {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <div className="flex min-h-10 max-w-[56%] shrink-0 items-center gap-1.5 overflow-visible rounded-xl border border-zinc-200 bg-white/80 px-2 py-2 text-zinc-900 backdrop-blur dark:border-white/10 dark:bg-black/55 dark:text-white/90">
          <Tag size={12} className="shrink-0 opacity-70" />
          <input
            value={labelDraft}
            aria-label="API Key 标签"
            onFocus={() => setLabelDraft(active.label)}
            onChange={(event) => setLabelDraft(event.target.value)}
            onBlur={commitLabel}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitLabel();
                event.currentTarget.blur();
              }
              if (event.key === 'Escape') {
                setLabelDraft(active.label);
                event.currentTarget.blur();
              }
            }}
            placeholder="标签"
            style={{
              width: `${Math.max(8, Math.min(36, labelDraft.length + 3))}ch`,
            }}
            className="h-[22px] min-w-[8ch] max-w-[36ch] border-none bg-transparent pr-2 text-[11px] font-bold leading-[22px] tracking-wide text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-white/90 dark:placeholder:text-white/30"
          />
        </div>
        <div className="relative min-w-0 flex-1">
          <input
            type={showKey ? 'text' : 'password'}
            value={active.key}
            aria-label="API 密钥"
            onChange={(event) =>
              updateEntry(active.id, { key: event.target.value })
            }
            placeholder="输入 API 密钥..."
            className="uw-password-field w-full rounded-xl border border-zinc-200 bg-slate-100/50 py-2 pl-3 pr-20 text-sm text-zinc-800 outline-none transition-colors placeholder:text-zinc-400 focus:border-blue-500/50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:placeholder:text-zinc-600 dark:focus:border-blue-500/50"
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            <button
              type="button"
              onClick={() => setShowKey((current) => !current)}
              title={showKey ? '隐藏' : '显示'}
              aria-label={showKey ? '隐藏 API 密钥' : '显示 API 密钥'}
              className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button
              type="button"
              onClick={() => setKeyMenuOpen((current) => !current)}
              title="切换 Key"
              aria-label="切换 API Key"
              aria-expanded={keyMenuOpen}
              className="rounded-md p-1 text-zinc-500 transition-colors hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
            >
              <ChevronDown
                size={16}
                className={`transition-transform ${keyMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>
      </div>
      {keyMenuOpen && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[300px] overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-xl dark:border-white/10 dark:bg-zinc-900">
          {(normalized.keys ?? []).map((entry, index) => {
            const selected = entry.id === normalized.activeKeyId;
            return (
              <div
                key={entry.id}
                className={`flex items-center gap-2 px-3 py-2 text-xs ${
                  selected
                    ? 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onChange(activateApiKeyEntry(normalized, entry.id));
                    setKeyMenuOpen(false);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white ${
                      colorClasses[entry.color]
                    }`}
                  >
                    {entry.label}
                  </span>
                  {selected && (
                    <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-600 dark:text-violet-300">
                      当前
                    </span>
                  )}
                </button>
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange(removeApiKeyEntry(normalized, entry.id))
                    }
                    title="删除 Key"
                    aria-label={`删除 Key ${entry.label}`}
                    className="rounded p-0.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              onChange(addApiKeyEntry(normalized));
              setKeyMenuOpen(false);
            }}
            className="flex w-full items-center justify-center gap-1 border-t border-zinc-200 px-3 py-2 text-xs text-zinc-500 hover:bg-zinc-100 dark:border-white/5 dark:text-zinc-400 dark:hover:bg-white/5"
          >
            <Plus size={12} />
            添加 Key
          </button>
        </div>
      )}
    </div>
  );
}

export function ApiBaseUrlField({
  value,
  presets,
  onChange,
  onAddPreset,
}: {
  value: string;
  presets: BaseUrlPreset[];
  onChange: (value: string) => void;
  onAddPreset: (preset: BaseUrlPreset) => void;
}) {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const selectedPreset = presets.find(
    (preset) => normalizedUrl(preset.url) === normalizedUrl(value),
  );

  const addCustomPreset = () => {
    const label = customLabel.trim();
    const url = customUrl.trim();
    if (!label || !url) return;
    const preset: BaseUrlPreset = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `base-url-${Date.now()}`,
      label,
      url,
      isCustom: true,
    };
    onAddPreset(preset);
    onChange(url);
    setCustomOpen(false);
    setCustomLabel('');
    setCustomUrl('');
    setOpen(false);
  };

  return (
    <>
      <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-black/5 px-3 py-2 text-sm text-zinc-800 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200">
        <Globe2 size={14} className="shrink-0 opacity-60" />
        <input
          type="text"
          value={value}
          aria-label="Base URL"
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://..."
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
        />
      </div>
      <div className="mt-2 flex min-h-9 items-start gap-2">
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            className="flex min-w-[220px] max-w-[280px] items-center gap-2 rounded-lg border border-zinc-200 bg-black/5 px-3 py-2 text-xs text-zinc-800 transition-colors hover:bg-black/10 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
          >
            <span className="flex-1 text-left text-zinc-500 dark:text-[#cfd3d6]">
              {selectedPreset?.label ?? '选择 Base URL 预设'}
            </span>
            <ChevronDown
              size={14}
              className={`transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
          {open && (
            <div className="absolute left-0 top-full z-50 mt-1 w-[280px] overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-white/10 dark:bg-zinc-900">
              <div className="max-h-[260px] overflow-y-auto py-1">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onChange(preset.url);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-zinc-100 dark:hover:bg-white/5 ${
                      normalizedUrl(preset.url) === normalizedUrl(value)
                        ? 'text-violet-600 dark:text-violet-300'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Globe2 size={14} className="shrink-0 opacity-60" />
                    <span className="min-w-0 flex-1 truncate">
                      {preset.label}
                    </span>
                    <span className="max-w-[140px] truncate text-[10px] text-zinc-400">
                      {preset.url}
                    </span>
                  </button>
                ))}
              </div>
              {customOpen ? (
                <div className="space-y-2 border-t border-zinc-200 p-2 dark:border-white/10">
                  <input
                    value={customLabel}
                    onChange={(event) => setCustomLabel(event.target.value)}
                    placeholder="预设名称"
                    aria-label="自定义 Base URL 名称"
                    className="h-8 w-full rounded-md border border-zinc-200 bg-transparent px-2 text-xs outline-none dark:border-white/10"
                  />
                  <input
                    value={customUrl}
                    onChange={(event) => setCustomUrl(event.target.value)}
                    placeholder="https://..."
                    aria-label="自定义 Base URL 地址"
                    className="h-8 w-full rounded-md border border-zinc-200 bg-transparent px-2 text-xs outline-none dark:border-white/10"
                  />
                  <button
                    type="button"
                    onClick={addCustomPreset}
                    disabled={!customLabel.trim() || !customUrl.trim()}
                    className="h-8 w-full rounded-md bg-zinc-900 text-xs text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
                  >
                    保存预设
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setCustomOpen(true)}
                  className="flex w-full items-center justify-center gap-1 border-t border-zinc-200 px-3 py-2 text-xs text-zinc-500 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/5"
                >
                  <Plus size={12} />
                  添加自定义 Base URL
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
