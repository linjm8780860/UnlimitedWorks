'use client';

import { Sparkles } from 'lucide-react';
import type { Conversation } from '@/lib/types';
import { agentModeCopy } from './chat-constants';
import { useChatStore } from './chat-store';
import { usePromptsStore } from '@/features/settings/prompts-store';

export function AgentPresetLabel({
  conversation,
}: {
  conversation?: Conversation;
}) {
  const agentMode = useChatStore((state) => state.agentMode);
  const agents = usePromptsStore((state) => state.agents);
  if (!conversation) return null;
  const customAgent = conversation.agentPresetId
    ? agents.find((agent) => agent.id === conversation.agentPresetId)
    : undefined;
  const name = conversation.agentPresetId
    ? customAgent?.name ?? 'Agent 预设不可用'
    : agentModeCopy[conversation.agentMode ?? agentMode].label;
  const description = conversation.agentPresetId
    ? customAgent?.systemPrompt ?? '该 Agent 预设已被删除或尚不可用。'
    : agentModeCopy[conversation.agentMode ?? agentMode].description;

  return (
    <span
      title={description}
      className="inline-flex h-[22px] max-w-[180px] shrink items-center gap-1 truncate rounded bg-black/[.04] px-1.5 text-[12px] leading-[22px] text-zinc-400 dark:bg-white/[.06]"
    >
      <Sparkles size={14} className="shrink-0 opacity-70" />
      <span className="truncate">{name}</span>
    </span>
  );
}
