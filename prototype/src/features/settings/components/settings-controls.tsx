'use client';

import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Switch } from '@/components/ui/switch';

export function SettingsRow({
  title,
  description,
  detail,
  control,
}: {
  title: string;
  description: string;
  detail?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-4 border-b border-zinc-100 pb-4 last:border-b-0 dark:border-white/[.07]">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200">{title}</div>
        <div className="mt-1 text-[10px] leading-4 text-zinc-500">{description}</div>
        {detail && detail !== description && (
          <div className="mt-0.5 text-[10px] leading-4 text-zinc-500">{detail}</div>
        )}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

export function SettingsToggle({
  title,
  description,
  checked,
  onChange,
  boxed = true,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  boxed?: boolean;
}) {
  const content = (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200">{title}</div>
        <div className="mt-1 text-[10px] leading-4 text-zinc-500">{description}</div>
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
  return boxed ? (
    <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">{content}</div>
  ) : (
    content
  );
}

export function Segmented({
  value,
  options,
  onChange,
  className = '',
  fill = false,
  large = false,
}: {
  value: string;
  options: Array<[string, string]>;
  onChange: (value: string) => void;
  className?: string;
  fill?: boolean;
  large?: boolean;
}) {
  return (
    <div
      className={`inline-flex ${
        fill
          ? 'w-full gap-2'
          : 'rounded-xl border border-zinc-200 bg-black/[.03] p-1 dark:border-white/10 dark:bg-white/5'
      } ${className}`}
    >
      {options.map(([option, label]) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          style={value === option ? { boxShadow: 'none' } : undefined}
          className={`${large ? 'h-8' : 'h-7'} rounded-lg px-3 py-1.5 text-xs transition-colors ${
            fill ? 'flex-1' : ''
          } ${
            value === option
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/15 dark:text-[#f9fafb] dark:shadow-none'
              : 'text-zinc-500 dark:text-[#cfd3d6]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function SliderSetting({
  title,
  description,
  value,
  min,
  max,
  step,
  suffix,
  displayValue,
  onChange,
  compact = false,
}: {
  title: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  displayValue?: string;
  onChange: (value: number) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'mt-3' : 'rounded-xl border border-zinc-200 p-3 dark:border-white/10'}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-zinc-700 dark:text-zinc-200">{title}</div>
          <div className="mt-1 text-[10px] leading-4 text-zinc-500">{description}</div>
        </div>
        <span className="rounded-md bg-black/[.04] px-2 py-1 font-mono text-[10px] text-zinc-500 dark:bg-white/[.06]">
          {displayValue ?? `${value}${suffix}`}
        </span>
      </div>
      <input
        type="range"
        aria-label={title}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-3 w-full accent-violet-500"
      />
    </div>
  );
}

export function SelectLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 text-xs text-zinc-500">{label}</span>
      <button
        type="button"
        className="inline-flex h-8 min-w-[158px] items-center justify-between gap-2 rounded-lg border border-zinc-200 px-2.5 text-[11px] text-zinc-600 dark:border-white/10 dark:text-zinc-300"
      >
        {value}
        <ChevronRight size={12} />
      </button>
    </div>
  );
}

export function SettingsModelSelector({
  label,
  value,
  options,
  onChange,
  onSelectOption,
}: {
  label: string;
  value: string;
  options: Array<{ id: string; label: string; provider: string }>;
  onChange: (value: string) => void;
  onSelectOption?: (option: {
    id: string;
    label: string;
    provider: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = options.filter(
      (option) =>
        !normalized ||
        `${option.label} ${option.provider}`
          .toLowerCase()
          .includes(normalized),
    );
    const grouped = new Map<
      string,
      Array<{ id: string; label: string; provider: string }>
    >();
    for (const option of filtered) {
      grouped.set(option.provider, [
        ...(grouped.get(option.provider) ?? []),
        option,
      ]);
    }
    return Array.from(grouped.entries());
  }, [options, query]);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`选择${label}`}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-zinc-200 px-2.5 text-left text-xs text-zinc-700 hover:bg-black/[.03] dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/[.04]"
      >
        <span className="min-w-0 flex-1 truncate">
          {value || '选择模型'}
        </span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-zinc-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div className="mt-1 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-white/10 dark:bg-zinc-900">
          <label className="flex h-9 items-center gap-2 border-b border-zinc-100 px-2.5 dark:border-white/10">
            <Search size={12} className="text-zinc-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索模型或厂商"
              aria-label={`搜索${label}`}
              className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-zinc-400"
            />
          </label>
          <div className="max-h-64 overflow-y-auto p-1">
            {groups.length === 0 && (
              <div className="px-2 py-4 text-center text-xs text-zinc-400">
                没有匹配模型
              </div>
            )}
            {groups.map(([provider, providerOptions]) => (
              <section key={provider}>
                <div className="px-2 py-1 text-[9px] font-medium uppercase tracking-wide text-zinc-400">
                  {provider}
                </div>
                {providerOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      onChange(option.label);
                      onSelectOption?.(option);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${
                      option.label === value
                        ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300'
                        : 'text-zinc-700 hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {option.label}
                    </span>
                    {option.label === value && (
                      <span className="text-[9px] text-violet-500">当前</span>
                    )}
                  </button>
                ))}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

