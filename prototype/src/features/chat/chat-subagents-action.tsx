'use client';

import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Popover } from '@/components/ui/popover';
import { useChatStore } from './chat-store';

export function ChatSubagentsAction({
  conversationId,
}: {
  conversationId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const setActiveConversationId = useChatStore(
    (state) => state.setActiveConversationId,
  );
  const currentConversationId = conversationId ?? activeConversationId;
  const rootConversationId = useMemo(() => {
    let current = conversations.find(
      (conversation) => conversation.id === currentConversationId,
    );
    const visited = new Set<string>();
    while (
      current?.parentConversationId &&
      !visited.has(current.id) &&
      visited.size < 64
    ) {
      visited.add(current.id);
      const parent = conversations.find(
        (conversation) =>
          conversation.id === current?.parentConversationId,
      );
      if (!parent) break;
      current = parent;
    }
    return current?.id;
  }, [conversations, currentConversationId]);
  const subagents = useMemo(
    () =>
      conversations
        .filter(
          (conversation) =>
            conversation.parentConversationId === rootConversationId &&
            conversation.origin === 'subagent',
        )
        .sort((left, right) => right.createdAt - left.createdAt),
    [conversations, rootConversationId],
  );

  if (subagents.length === 0) return null;

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className="w-[min(500px,calc(100vw-32px))] max-h-[min(680px,calc(100vh-140px))] overflow-y-auto rounded-xl p-0 shadow-2xl"
      trigger={
        <button
          type="button"
          aria-label={`${subagents.length} 个子智能体`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] text-zinc-400 hover:bg-black/5 hover:text-zinc-700 dark:hover:bg-white/[.06] dark:hover:text-zinc-100"
        >
          <GitBranch size={12} />
          <span>{subagents.length} 个子智能体</span>
          <ChevronDown
            size={12}
            className={open ? 'rotate-180 transition-transform' : ''}
          />
        </button>
      }
    >
      <div role="dialog" aria-label="子智能体" className="p-2">
        <div className="flex items-center gap-2 px-2 pb-2 pt-1">
          <GitBranch size={14} className="text-zinc-400" />
          <h3 className="text-xs font-medium">子智能体会话</h3>
          <span className="ml-auto text-[10px] text-zinc-400">
            {subagents.length}
          </span>
        </div>
        <div className="space-y-1.5">
          {subagents.map((conversation) => {
            const prompt =
              conversation.messages.find((message) => message.role === 'user')
                ?.content ?? '';
            const result =
              conversation.messages.find(
                (message) => message.role === 'assistant',
              )?.content ?? '';
            const active = conversation.id === activeConversationId;
            return (
              <button
                key={conversation.id}
                type="button"
                aria-label={`打开子智能体会话 ${conversation.title}`}
                onClick={() => {
                  setActiveConversationId(conversation.id);
                  setOpen(false);
                }}
                className={`flex w-full items-start gap-2 rounded-lg border-[.5px] px-3 py-2.5 text-left ${
                  active
                    ? 'border-sky-500/40 bg-sky-500/[.06] ring-1 ring-inset ring-sky-500/30'
                    : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-white/10 dark:bg-white/[.04] dark:hover:border-white/20'
                }`}
              >
                <span className="mt-0.5 shrink-0 text-emerald-500">
                  <CheckCircle2 size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs font-medium">
                      {conversation.title}
                    </span>
                    <span className="shrink-0 rounded bg-black/[.04] px-1 text-[10px] text-zinc-500 dark:bg-white/[.06]">
                      一次性
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-zinc-400">
                    已完成 · 模型: {conversation.subagentModel ?? '当前模型'}
                  </span>
                  <span className="mt-1 block line-clamp-2 text-[11px] leading-[17px] text-zinc-500">
                    {result || prompt}
                  </span>
                </span>
                <ChevronRight
                  size={13}
                  className="mt-0.5 shrink-0 text-zinc-400"
                />
              </button>
            );
          })}
        </div>
      </div>
    </Popover>
  );
}
