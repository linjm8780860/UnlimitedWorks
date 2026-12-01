'use client';

import { CircleGauge } from 'lucide-react';
import { useState } from 'react';
import { Popover } from '@/components/ui/popover';
import type { Conversation } from '@/lib/types';

const segmentColors = {
  system: 'var(--meter-system, #71717a)',
  tools: 'var(--meter-tools, #a78bfa)',
  messages: 'var(--meter-messages, #3b82f6)',
} as const;

function tokenLabel(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return `${value}`;
}

export function ChatUsageMeter({
  conversation,
}: {
  conversation?: Conversation;
}) {
  const [open, setOpen] = useState(false);
  const usage = conversation?.contextUsage;
  if (!usage) return null;
  const percent =
    usage.windowTokens > 0
      ? Math.min(100, (usage.promptTokens / usage.windowTokens) * 100)
      : 0;
  const cachePercent =
    usage.promptTokens > 0
      ? Math.min(100, (usage.cachedTokens / usage.promptTokens) * 100)
      : 0;
  const rows = [
    ['系统', usage.systemTokens, segmentColors.system],
    ['工具', usage.toolTokens, segmentColors.tools],
    ['消息', usage.messageTokens, segmentColors.messages],
  ] as const;

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className="w-[264px] p-3"
      trigger={
        <button
          type="button"
          aria-label={`上下文用量 ${percent.toFixed(0)}%`}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[11px] text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
        >
          <CircleGauge size={13} />
          <span>{tokenLabel(usage.promptTokens)}</span>
          <span>/</span>
          <span>{tokenLabel(usage.windowTokens)}</span>
        </button>
      }
    >
      <div className="flex items-center gap-1.5 text-xs text-zinc-500">
        <CircleGauge size={14} />
        上下文用量
        <span className="ml-auto font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
          {tokenLabel(usage.promptTokens)} / {tokenLabel(usage.windowTokens)}
        </span>
      </div>
      <div className="mt-2.5 flex h-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
        {rows.map(([label, value, color]) => (
          <span
            key={label}
            title={`${label} ${tokenLabel(value)}`}
            style={{
              backgroundColor: color,
              flexGrow: Math.max(0, value),
              minWidth: value > 0 ? 2 : 0,
            }}
          />
        ))}
      </div>
      <dl className="mt-2.5 space-y-1 text-[11px]">
        {rows.map(([label, value, color]) => (
          <div key={label} className="flex items-center justify-between">
            <dt className="flex items-center gap-1.5 text-zinc-500">
              <span
                className="size-2 rounded-sm"
                style={{ backgroundColor: color }}
              />
              {label}
            </dt>
            <dd className="tabular-nums text-zinc-900 dark:text-zinc-100">
              {tokenLabel(value)}
            </dd>
          </div>
        ))}
        <div className="my-1 h-px bg-zinc-200 dark:bg-white/10" />
        <div className="flex items-center justify-between">
          <dt className="text-zinc-500">缓存命中</dt>
          <dd className="tabular-nums text-zinc-900 dark:text-zinc-100">
            {cachePercent.toFixed(0)}%
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-zinc-500">输出</dt>
          <dd className="tabular-nums text-zinc-900 dark:text-zinc-100">
            {tokenLabel(usage.completionTokens)}
          </dd>
        </div>
      </dl>
      <div className="mt-2 text-right text-[9px] text-zinc-400">
        {usage.source === 'provider' ? 'Provider usage' : '本地估算'}
      </div>
    </Popover>
  );
}
