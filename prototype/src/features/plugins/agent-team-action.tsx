'use client';

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Circle,
  LoaderCircle,
  UsersRound,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Popover } from '@/components/ui/popover';
import { useChatStore } from '@/features/chat/chat-store';
import { usePromptsStore } from '@/features/settings/prompts-store';
import type { AgentTeamTask } from './agent-team-store';
import {
  agentTeamTaskReady,
  useAgentTeamStore,
} from './agent-team-store';
import { isPluginComponentEnabled } from './plugin-components-store';
import { getPluginSettingsSnapshot } from './plugin-settings-store';
import { usePluginsStore } from './plugins-store';

const taskStatusLabels = {
  todo: '待处理',
  'in-progress': '进行中',
  blocked: '受阻',
  done: '已完成',
} as const;

function TeamTaskCard({
  task,
  tasks,
}: {
  task: AgentTeamTask;
  tasks: AgentTeamTask[];
}) {
  const [expanded, setExpanded] = useState(false);
  const ready = agentTeamTaskReady(task, tasks);
  const blockedBy = task.dependencies.map(
    (dependency) =>
      tasks.find((candidate) => candidate.id === dependency)?.title ??
      dependency,
  );
  const StatusIcon =
    task.status === 'done'
      ? CheckCircle2
      : task.status === 'in-progress'
        ? LoaderCircle
        : task.status === 'blocked' || !ready
          ? AlertTriangle
          : Circle;

  return (
    <article className="rounded-[9px] border-[.5px] border-zinc-200 bg-white/[.72] px-[13px] py-[11px] dark:border-white/10 dark:bg-white/[.04]">
      <div className="flex items-center gap-2">
        <strong className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {task.title}
        </strong>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-400">
          <StatusIcon
            size={12}
            className={
              task.status === 'done'
                ? 'text-emerald-500'
                : task.status === 'in-progress'
                  ? 'animate-spin text-sky-500'
                  : !ready || task.status === 'blocked'
                    ? 'text-amber-500'
                    : 'text-zinc-400'
            }
          />
          {taskStatusLabels[task.status]}
        </span>
      </div>
      {task.description && (
        <p
          className={`mt-1.5 whitespace-pre-wrap text-[12px] leading-[18px] text-zinc-500 ${
            expanded ? '' : 'line-clamp-2'
          }`}
        >
          {task.description}
        </p>
      )}
      <div className="mt-1.5 text-[11px] leading-5 text-zinc-400">
        {task.description.length > 90 && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="float-right inline-flex items-center gap-0.5 text-[11px] hover:text-zinc-600 dark:hover:text-zinc-200"
          >
            {expanded ? '收起' : '展开'}
            <ChevronDown
              size={12}
              className={expanded ? 'rotate-180 transition-transform' : ''}
            />
          </button>
        )}
        <span className="mr-2.5">{task.id}</span>
        <span className="mr-2.5">Owner: {task.assignee}</span>
        {task.status === 'todo' && (
          <span className="mr-2.5">
            {ready ? '可开始' : '被依赖阻塞'}
          </span>
        )}
        {blockedBy.length > 0 && (
          <span className="mr-2.5">依赖: {blockedBy.join(', ')}</span>
        )}
        {task.writeScopes.length > 0 && (
          <span className="mr-2.5">
            写入范围: {task.writeScopes.join(', ')}
          </span>
        )}
      </div>
    </article>
  );
}

export function AgentTeamAction({
  conversationId,
}: {
  conversationId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const plugin = usePluginsStore((state) =>
    state.plugins.find((candidate) => candidate.id === 'agent-team'),
  );
  const conversations = useChatStore((state) => state.conversations);
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const selectedModel = useChatStore((state) => state.selectedModel);
  const runs = useChatStore((state) => state.runs);
  const createConversation = useChatStore(
    (state) => state.createConversation,
  );
  const updateConversation = useChatStore(
    (state) => state.updateConversation,
  );
  const setActiveConversationId = useChatStore(
    (state) => state.setActiveConversationId,
  );
  const agents = usePromptsStore((state) => state.agents);
  const tasks = useAgentTeamStore((state) => state.tasks);
  const currentConversation =
    conversations.find((conversation) => conversation.id === conversationId) ??
    conversations.find(
      (conversation) => conversation.id === activeConversationId,
    );
  const settings = plugin ? getPluginSettingsSnapshot(plugin) : {};
  const maxMembers =
    typeof settings.maxMembers === 'number'
      ? Math.max(1, Math.min(16, Math.floor(settings.maxMembers)))
      : 8;
  const shareTasks = settings.shareTasks !== false;
  const members = useMemo(() => {
    const lead = {
      id: currentConversation?.id ?? 'lead',
      name: currentConversation?.title ?? '当前会话',
      model: selectedModel,
      status:
        currentConversation &&
        Object.values(runs).some(
          (run) =>
            run.conversationId === currentConversation.id &&
            run.status === 'running',
        )
          ? 'running'
          : 'inactive',
      lead: true,
    };
    return [
      lead,
      ...agents.slice(0, Math.max(0, maxMembers - 1)).map((agent) => ({
        id: agent.id,
        name: agent.name,
        model: selectedModel,
        status: 'inactive',
        lead: false,
      })),
    ];
  }, [agents, currentConversation, maxMembers, runs, selectedModel]);
  const visibleTasks = useMemo(
    () =>
      tasks
        .filter(
          (task) =>
            !task.sessionId ||
            !currentConversation ||
            task.sessionId === currentConversation.id,
        )
        .sort((left, right) => {
          if (left.status === 'done' && right.status !== 'done') return 1;
          if (left.status !== 'done' && right.status === 'done') return -1;
          return right.updatedAt - left.updatedAt;
        }),
    [currentConversation, tasks],
  );

  if (
    !plugin?.enabled ||
    !isPluginComponentEnabled(plugin.id, {
      id: 'ui-agent-team',
      label: '团队面板',
      defaultEnabled: true,
    })
  ) {
    return null;
  }

  const compact = members.length === 1 && visibleTasks.length === 0;

  const openMember = (memberId: string) => {
    if (memberId === currentConversation?.id) return;
    const agent = agents.find((candidate) => candidate.id === memberId);
    if (!agent || !currentConversation) return;
    const title = `团队 · ${agent.name}`;
    const existing = conversations.find(
      (conversation) =>
        conversation.parentConversationId === currentConversation.id &&
        conversation.title === title,
    );
    if (existing) {
      setActiveConversationId(existing.id);
      return;
    }
    const conversation = createConversation(title, currentConversation.projectId);
    updateConversation(conversation.id, {
      parentConversationId: currentConversation.id,
      origin: 'team',
    });
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      className={`${compact ? 'w-[min(320px,calc(100vw-32px))]' : 'w-[min(500px,calc(100vw-32px))]'} max-h-[min(480px,calc(100vh-140px))] overflow-y-auto rounded-xl p-0 shadow-2xl`}
      trigger={
        <button
          type="button"
          aria-label="智能体团队"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-7 items-center gap-0.5 rounded-md px-0.5 py-0.5 text-[12px] leading-[18px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100"
        >
          <UsersRound size={14} />
          <span>智能体团队</span>
          <ChevronDown
            size={12}
            className={open ? 'rotate-180 transition-transform' : ''}
          />
        </button>
      }
    >
      <div role="dialog" aria-label="智能体团队" className="p-2 pb-4">
        <section>
          <h3 className="ml-1 mt-2 flex items-center gap-2 text-[13px] font-medium">
            成员
            {members.length > 1 && (
              <span className="text-[11px] font-normal text-zinc-400">
                {members.length}
              </span>
            )}
          </h3>
          <div
            className={`mt-2 grid gap-2 ${
              compact ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                aria-label={`打开成员会话 ${member.name}`}
                disabled={member.lead}
                onClick={() => openMember(member.id)}
                className={`flex min-w-0 items-start gap-2 rounded-lg border-[.5px] bg-zinc-50 px-3 py-2.5 text-left dark:bg-white/[.06] ${
                  member.id === currentConversation?.id
                    ? 'border-sky-500/40 ring-1 ring-inset ring-sky-500/40'
                    : 'border-zinc-200 hover:border-zinc-300 disabled:cursor-default dark:border-white/10 dark:hover:border-white/20'
                }`}
              >
                <span className="mt-0.5 shrink-0">
                  {member.status === 'running' ? (
                    <LoaderCircle
                      size={14}
                      className="animate-spin text-sky-500"
                    />
                  ) : (
                    <Circle size={14} className="text-zinc-400" />
                  )}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-xs font-medium">
                      {member.name}
                    </span>
                    {member.lead && (
                      <span className="shrink-0 rounded bg-sky-500/10 px-1 text-[10px] leading-[15px] text-sky-600 dark:text-sky-300">
                        当前会话
                      </span>
                    )}
                  </span>
                  <small className="truncate text-[11px] text-zinc-400">
                    {member.status === 'running' ? '运行中' : '未运行'} ·
                    模型: {member.model}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
        {shareTasks && (
          <section>
            {visibleTasks.length === 0 ? (
              <p className="ml-1 mt-4 text-xs text-zinc-400">
                暂无共享任务，可以通过对话创建
              </p>
            ) : (
              <>
                <h3 className="ml-1 mt-4 flex items-center gap-2 text-[13px] font-medium">
                  共享任务
                  <span className="text-[11px] font-normal text-zinc-400">
                    {visibleTasks.length}
                  </span>
                </h3>
                <div className="mt-2 flex flex-col gap-[7px]">
                  {visibleTasks.map((task) => (
                    <TeamTaskCard key={task.id} task={task} tasks={tasks} />
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </Popover>
  );
}
