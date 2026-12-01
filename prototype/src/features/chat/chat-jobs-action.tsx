'use client';

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Circle,
  LoaderCircle,
  Square,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Popover } from '@/components/ui/popover';
import type { ChatRun } from '@/lib/types';
import { useChatStore } from './chat-store';
import {
  cancelActiveChatRun,
  cancelPersistedChatRun,
  hasActiveChatRun,
} from './chat-service';

const statusLabels: Record<ChatRun['status'], string> = {
  running: '运行中',
  completed: '已完成',
  failed: '已失败',
  cancelled: '已取消',
  interrupted: '已中断',
};

function durationLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainingSeconds = seconds % 60;
  if (hours > 0) return `${hours}小时${minutes}分`;
  if (minutes > 0) return `${minutes}分${remainingSeconds}秒`;
  return `${remainingSeconds}秒`;
}

function RunStatusIcon({ status }: { status: ChatRun['status'] }) {
  if (status === 'running') {
    return <LoaderCircle size={13} className="animate-spin text-sky-500" />;
  }
  if (status === 'completed') {
    return <CheckCircle2 size={13} className="text-emerald-500" />;
  }
  if (status === 'failed' || status === 'interrupted') {
    return <AlertCircle size={13} className="text-rose-500" />;
  }
  if (status === 'cancelled') {
    return <Square size={11} className="text-amber-500" />;
  }
  return <Circle size={13} className="text-zinc-400" />;
}

export function ChatJobsAction({
  conversationId,
}: {
  conversationId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [armedRunId, setArmedRunId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const runs = useChatStore((state) => state.runs);
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const removeChatRun = useChatStore((state) => state.removeChatRun);
  const currentConversationId = conversationId ?? activeConversationId;
  const visibleRuns = useMemo(() => {
    const conversationIds = new Set<string>();
    if (currentConversationId) conversationIds.add(currentConversationId);
    let changed = true;
    while (changed) {
      changed = false;
      for (const conversation of conversations) {
        if (
          conversation.parentConversationId &&
          conversationIds.has(conversation.parentConversationId) &&
          !conversationIds.has(conversation.id)
        ) {
          conversationIds.add(conversation.id);
          changed = true;
        }
      }
    }
    return Object.values(runs)
      .filter((run) => conversationIds.has(run.conversationId))
      .sort((left, right) => {
        const leftLive = left.status === 'running';
        const rightLive = right.status === 'running';
        if (leftLive !== rightLive) return leftLive ? -1 : 1;
        if (leftLive) return left.startedAt - right.startedAt;
        return (
          (right.finishedAt ?? right.startedAt) -
          (left.finishedAt ?? left.startedAt)
        );
      });
  }, [activeConversationId, conversationId, conversations, runs]);
  const liveRuns = visibleRuns.filter((run) => run.status === 'running');
  const settledRuns = visibleRuns.filter((run) => run.status !== 'running');

  useEffect(() => {
    if (!open || liveRuns.length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [liveRuns.length, open]);

  useEffect(() => {
    if (!armedRunId) return;
    const timer = window.setTimeout(() => setArmedRunId(null), 3_000);
    return () => window.clearTimeout(timer);
  }, [armedRunId]);

  if (!currentConversationId || visibleRuns.length === 0) return null;

  const conversationTitle = (run: ChatRun) =>
    conversations.find((conversation) => conversation.id === run.conversationId)
      ?.title ?? '会话任务';
  const triggerLabel =
    liveRuns.length > 0
      ? `${liveRuns.length} 个后台任务运行中`
      : `${visibleRuns.length} 个后台任务`;

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className="w-[min(500px,calc(100vw-32px))] max-h-[min(480px,calc(100vh-140px))] overflow-y-auto rounded-xl p-0 shadow-2xl"
      trigger={
        <button
          type="button"
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
        >
          {liveRuns.length > 0 && (
            <span className="size-1.5 rounded-full bg-sky-500" />
          )}
          <span>{triggerLabel}</span>
          <ChevronDown
            size={12}
            className={open ? 'rotate-180 transition-transform' : ''}
          />
        </button>
      }
    >
      <div role="dialog" aria-label="后台任务" className="p-1">
        {liveRuns.length > 0 && (
          <section>
            <h3 className="px-2 py-1 text-[11px] text-zinc-400">进行中</h3>
            <ul>
              {liveRuns.map((run) => {
                const expanded = expandedRunId === run.id;
                const canCancel =
                  hasActiveChatRun(run.conversationId) ||
                  Boolean(run.nativeJobId);
                return (
                  <li key={run.id} className="rounded-lg">
                    <div className="flex items-center gap-1.5 rounded-lg bg-black/[.04] pr-2 dark:bg-white/[.06]">
                      <button
                        type="button"
                        aria-label={`展开后台任务 ${conversationTitle(run)}`}
                        aria-expanded={expanded}
                        onClick={() =>
                          setExpandedRunId((value) =>
                            value === run.id ? null : run.id,
                          )
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-left text-xs"
                      >
                        <RunStatusIcon status={run.status} />
                        <span className="min-w-0 flex-1 truncate">
                          {conversationTitle(run)}
                        </span>
                        <span className="rounded bg-white/70 px-1 text-[10px] text-zinc-500 dark:bg-black/20">
                          Chat
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {durationLabel(now - run.startedAt)}
                        </span>
                        <ChevronDown
                          size={12}
                          className={expanded ? 'rotate-180' : ''}
                        />
                      </button>
                      {canCancel && (
                        <button
                          type="button"
                          aria-label={
                            armedRunId === run.id
                              ? `确认停止后台任务 ${conversationTitle(run)}`
                              : `停止后台任务 ${conversationTitle(run)}`
                          }
                          onClick={() => {
                            if (armedRunId !== run.id) {
                              setArmedRunId(run.id);
                              return;
                            }
                            if (run.nativeJobId) {
                              void cancelPersistedChatRun(run.id);
                            } else {
                              cancelActiveChatRun(run.conversationId);
                            }
                            setArmedRunId(null);
                          }}
                          className={`inline-flex h-5 items-center justify-center rounded border border-zinc-200 text-zinc-400 hover:border-rose-500/40 hover:text-rose-500 dark:border-white/10 ${
                            armedRunId === run.id
                              ? 'w-auto border-rose-500/40 bg-rose-500/10 px-1.5 text-[10px] text-rose-500'
                              : 'w-5'
                          }`}
                        >
                          {armedRunId === run.id ? '确认停止' : <Square size={9} />}
                        </button>
                      )}
                    </div>
                    {expanded && (
                      <div className="mx-2 mb-2 rounded-lg border border-zinc-200 px-3 py-2 text-[10px] text-zinc-500 dark:border-white/10">
                        <div>模型: {run.modelName}</div>
                        <div>运行 ID: {run.id}</div>
                        <div>状态: {statusLabels[run.status]}</div>
                        {run.nativeJobId && (
                          <div>宿主任务: {run.nativeJobId}</div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {settledRuns.length > 0 && (
          <section>
            <div className="flex items-center justify-between px-2 py-1">
              <h3 className="text-[11px] text-zinc-400">
                已结束 {settledRuns.length}
              </h3>
              <button
                type="button"
                aria-label="清空已结束后台任务"
                onClick={() => {
                  settledRuns.forEach((run) => removeChatRun(run.id));
                  setExpandedRunId(null);
                }}
                className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
              >
                清空
              </button>
            </div>
            <ul>
              {settledRuns.map((run) => {
                const expanded = expandedRunId === run.id;
                return (
                  <li key={run.id}>
                    <button
                      type="button"
                      aria-label={`展开后台任务 ${conversationTitle(run)}`}
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedRunId((value) =>
                          value === run.id ? null : run.id,
                        )
                      }
                      className="flex min-h-7 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs text-zinc-500 hover:bg-black/5 dark:hover:bg-white/[.06]"
                    >
                      <RunStatusIcon status={run.status} />
                      <span className="rounded bg-black/[.04] px-1 text-[10px] dark:bg-white/[.06]">
                        Chat
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {conversationTitle(run)}
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        {statusLabels[run.status]}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {durationLabel(
                          (run.finishedAt ?? run.startedAt) - run.startedAt,
                        )}
                      </span>
                      <ChevronDown
                        size={12}
                        className={expanded ? 'rotate-180' : ''}
                      />
                    </button>
                    {expanded && (
                      <div className="mx-2 mb-2 rounded-lg border border-zinc-200 px-3 py-2 text-[10px] text-zinc-500 dark:border-white/10">
                        <div>模型: {run.modelName}</div>
                        <div>运行 ID: {run.id}</div>
                        <div>状态: {statusLabels[run.status]}</div>
                        {run.nativeJobId && (
                          <div>宿主任务: {run.nativeJobId}</div>
                        )}
                        {run.error && (
                          <div className="mt-0.5 text-rose-500">
                            {run.error}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </Popover>
  );
}
