'use client';

import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Globe2,
  MessageSquare,
  Play,
  Search,
  Wrench,
} from 'lucide-react';
import type {
  ChatTrajectoryEvent,
  Conversation,
} from '@/lib/types';
import {
  parseWebToolTrajectory,
  type WebTrajectoryResult,
} from './chat-web-tool-trajectory';

function EventIcon({ event }: { event: ChatTrajectoryEvent }) {
  if (event.status === 'error') {
    return <AlertCircle size={13} className="text-rose-500" />;
  }
  if (event.status === 'success') {
    return <CheckCircle2 size={13} className="text-emerald-500" />;
  }
  if (event.status === 'warning') {
    return <AlertCircle size={13} className="text-amber-500" />;
  }
  if (event.kind === 'message') {
    return <MessageSquare size={13} className="text-sky-500" />;
  }
  if (event.kind === 'tool') {
    return <Wrench size={13} className="text-violet-500" />;
  }
  return <Play size={13} className="text-zinc-400" />;
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function WebToolResult({ result }: { result: WebTrajectoryResult }) {
  if (result.kind === 'search') {
    return (
      <div
        data-chat-web-tool="search"
        className="mt-2 overflow-hidden rounded-lg border border-zinc-200 dark:border-white/10"
      >
        <div className="flex items-center gap-1.5 border-b border-zinc-200 px-2.5 py-1.5 text-[10px] text-zinc-500 dark:border-white/10">
          <Search size={11} />
          来源 {result.sources.length}
          {result.truncated ? ' · 已截断' : ''}
        </div>
        <div className="divide-y divide-zinc-100 dark:divide-white/[.07]">
          {result.sources.map((source) => (
            <a
              key={source.url}
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="block px-2.5 py-2 transition-colors hover:bg-black/[.03] dark:hover:bg-white/[.04]"
            >
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                <span className="truncate">{source.title}</span>
                <ExternalLink size={10} className="shrink-0" />
              </span>
              {source.hostname && (
                <span className="mt-0.5 block truncate font-mono text-[9px] text-zinc-400">
                  {source.hostname}
                </span>
              )}
              {source.snippet && (
                <span className="mt-1 line-clamp-2 block text-[10px] leading-4 text-zinc-500">
                  {source.snippet}
                </span>
              )}
            </a>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div
      data-chat-web-tool="fetch"
      className="mt-2 rounded-lg border border-zinc-200 px-2.5 py-2 dark:border-white/10"
    >
      <a
        href={result.url}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400"
      >
        <Globe2 size={12} className="shrink-0" />
        <span className="truncate">{result.url}</span>
        <ExternalLink size={10} className="shrink-0" />
      </a>
      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[9px] text-zinc-500">
        {result.statusCode !== undefined && (
          <span className="rounded bg-black/[.04] px-1.5 py-0.5 dark:bg-white/[.06]">
            HTTP {result.statusCode}
          </span>
        )}
        <span className="rounded bg-black/[.04] px-1.5 py-0.5 dark:bg-white/[.06]">
          {result.truncated ? '已截断' : '正文完整'}
        </span>
        {result.totalChars !== undefined && (
          <span className="rounded bg-black/[.04] px-1.5 py-0.5 dark:bg-white/[.06]">
            {result.totalChars.toLocaleString()} 字符
          </span>
        )}
        {result.nextStartChar !== undefined && (
          <span className="rounded bg-black/[.04] px-1.5 py-0.5 dark:bg-white/[.06]">
            下次从 {result.nextStartChar.toLocaleString()} 开始
          </span>
        )}
      </div>
    </div>
  );
}

export function ChatTrajectoryView({
  conversation,
}: {
  conversation?: Conversation;
}) {
  const events = conversation?.trajectory ?? [];
  if (events.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Clock3 size={22} className="text-zinc-400" />
        <p className="mt-3 text-xs text-zinc-500">
          当前会话还没有可显示的运行轨迹。
        </p>
      </div>
    );
  }

  return (
    <div
      aria-label="会话轨迹"
      className="mx-auto w-full max-w-[760px] px-4 py-5"
    >
      <div className="relative space-y-2.5 pl-5 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-px before:bg-zinc-200 dark:before:bg-white/10">
        {events.map((event) => {
          const webResult = parseWebToolTrajectory(event);
          return (
            <article
              key={event.id}
              className="relative rounded-xl border border-zinc-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-white/[.035]"
            >
              <span className="absolute -left-[18px] top-4 grid size-[15px] place-items-center rounded-full bg-white ring-1 ring-zinc-200 dark:bg-[#18181b] dark:ring-white/10">
                <EventIcon event={event} />
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs font-medium">
                  {event.title}
                </span>
                <span className="rounded bg-black/[.04] px-1.5 py-0.5 text-[9px] text-zinc-500 dark:bg-white/[.06]">
                  {event.kind === 'message'
                    ? '消息'
                    : event.kind === 'tool'
                      ? '工具'
                      : '运行'}
                </span>
                <time className="shrink-0 font-mono text-[9px] text-zinc-400">
                  {formatTime(event.createdAt)}
                </time>
              </div>
              {webResult ? (
                <WebToolResult result={webResult} />
              ) : (
                event.detail && (
                  <pre className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-[18px] text-zinc-500">
                    {event.detail}
                  </pre>
                )
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
