'use client';

import Link from 'next/link';
import { CalendarClock, Link2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Plugin } from '@/lib/types';
import { automationStatus } from '@/features/automations/automation-schedule';
import { useAutomationsStore } from '@/features/automations/automations-store';
import { useChatStore } from '@/features/chat/chat-store';
import { usePromptsStore } from '@/features/settings/prompts-store';
import {
  createAgentTeamTaskAutomation,
  removeAgentTeamTask,
} from './agent-team-automation';
import { getPluginSettingsSnapshot } from './plugin-settings-store';
import {
  agentTeamTaskReady,
  normalizeAgentTeamStatus,
  useAgentTeamStore,
  type AgentTeamTask,
  type AgentTeamTaskStatus,
} from './agent-team-store';

const statusLabels: Record<AgentTeamTaskStatus, string> = {
  todo: '待处理',
  'in-progress': '进行中',
  blocked: '受阻',
  done: '已完成',
};

function readinessLabel(task: AgentTeamTask, tasks: AgentTeamTask[]) {
  if (task.dependencies.length === 0) return null;
  return agentTeamTaskReady(task, tasks) ? '依赖已就绪' : '依赖未完成';
}

export function AgentTeamTaskBoard({ plugin }: { plugin: Plugin }) {
  const tasks = useAgentTeamStore((state) => state.tasks);
  const createTask = useAgentTeamStore((state) => state.createTask);
  const updateTask = useAgentTeamStore((state) => state.updateTask);
  const automations = useAutomationsStore((state) => state.automations);
  const hydrateAutomations = useAutomationsStore(
    (state) => state.hydrateAutomations,
  );
  const agents = usePromptsStore((state) => state.agents);
  const activeConversationId = useChatStore(
    (state) => state.activeConversationId,
  );
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [status, setStatus] = useState<AgentTeamTaskStatus>('todo');
  const [dependencies, setDependencies] = useState<string[]>([]);
  const [error, setError] = useState('');
  const settings = getPluginSettingsSnapshot(plugin);
  const members = useMemo(
    () => [
      'Lead Agent',
      ...agents.map((agent) => agent.name),
      typeof settings.defaultAssignee === 'string'
        ? settings.defaultAssignee
        : 'Unassigned',
    ],
    [agents, settings.defaultAssignee],
  );
  const maxTasks =
    typeof settings.maxTasks === 'number' ? settings.maxTasks : 100;
  const byId = useMemo(
    () => new Map(tasks.map((task) => [task.id, task])),
    [tasks],
  );
  const automationById = useMemo(
    () => new Map(automations.map((automation) => [automation.id, automation])),
    [automations],
  );
  const selectedDependenciesReady = dependencies.every(
    (dependency) => byId.get(dependency)?.status === 'done',
  );

  useEffect(() => {
    hydrateAutomations();
  }, [hydrateAutomations]);

  const perform = (operation: () => void) => {
    try {
      operation();
      setError('');
    } catch (operationError) {
      setError(
        operationError instanceof Error
          ? operationError.message
          : String(operationError),
      );
    }
  };

  const changeCreateDependencies = (taskId: string, checked: boolean) => {
    const next = checked
      ? [...dependencies, taskId]
      : dependencies.filter((dependency) => dependency !== taskId);
    setDependencies(next);
    if (
      ['in-progress', 'done'].includes(status) &&
      !next.every((dependency) => byId.get(dependency)?.status === 'done')
    ) {
      setStatus('todo');
    }
  };

  const changeTaskDependencies = (
    task: AgentTeamTask,
    taskId: string,
    checked: boolean,
  ) => {
    const next = checked
      ? Array.from(new Set([...task.dependencies, taskId]))
      : task.dependencies.filter((dependency) => dependency !== taskId);
    perform(() => updateTask(task.id, { dependencies: next }));
  };

  return (
    <section className="mt-4 rounded-xl border border-zinc-200 p-5 dark:border-white/10 dark:bg-white/[.03]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">共享任务看板</h2>
          <p className="mt-1 text-[10px] text-zinc-500">
            团队 Agent 通过内置工具创建、依赖和更新任务。
          </p>
        </div>
        <span className="text-[10px] text-zinc-400">
          {tasks.length} / {maxTasks}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg bg-rose-500/[.08] px-3 py-2 text-[10px] text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          aria-label="团队任务标题"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="新增任务"
          className="h-9 min-w-[180px] flex-1 rounded-lg border border-zinc-200 px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
        />
        <select
          aria-label="团队任务成员"
          value={assignee}
          onChange={(event) => setAssignee(event.target.value)}
          className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
        >
          <option value="">默认成员</option>
          {members.map((member) => (
            <option key={member} value={member}>
              {member}
            </option>
          ))}
        </select>
        <select
          aria-label="团队任务状态"
          value={status}
          onChange={(event) =>
            setStatus(normalizeAgentTeamStatus(event.target.value))
          }
          className="h-9 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-zinc-800"
        >
          {(Object.keys(statusLabels) as AgentTeamTaskStatus[]).map((item) => (
            <option
              key={item}
              value={item}
              disabled={
                ['in-progress', 'done'].includes(item) &&
                !selectedDependenciesReady
              }
            >
              {statusLabels[item]}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!title.trim()}
          onClick={() => {
            perform(() => {
              createTask(
                {
                  title: title.trim(),
                  description: '',
                  assignee:
                    assignee ||
                    (typeof settings.defaultAssignee === 'string'
                      ? settings.defaultAssignee
                      : 'Unassigned'),
                  status,
                  dependencies,
                  writeScopes: [],
                  sessionId: activeConversationId ?? undefined,
                },
                maxTasks,
              );
              setTitle('');
              setDependencies([]);
              setStatus('todo');
            });
          }}
          className="inline-flex h-9 items-center gap-1 rounded-lg bg-zinc-900 px-3 text-xs text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
        >
          <Plus size={13} />
          添加
        </button>
      </div>

      {tasks.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-[10px] text-zinc-500">新任务依赖</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1.5">
            {tasks.map((task) => (
              <label
                key={task.id}
                className="inline-flex items-center gap-1.5 text-[10px] text-zinc-500"
              >
                <input
                  type="checkbox"
                  aria-label={`团队任务依赖 ${task.title}`}
                  checked={dependencies.includes(task.id)}
                  onChange={(event) =>
                    changeCreateDependencies(task.id, event.target.checked)
                  }
                  className="size-3 accent-zinc-900 dark:accent-white"
                />
                {task.title}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-4 space-y-2">
        {tasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-500 dark:border-white/10">
            暂无团队任务
          </div>
        ) : (
          tasks.map((task) => {
            const ready = agentTeamTaskReady(task, tasks);
            const readiness = readinessLabel(task, tasks);
            const automation = task.automationId
              ? automationById.get(task.automationId)
              : undefined;
            return (
              <article
                key={task.id}
                className="rounded-lg border border-zinc-100 px-3 py-2.5 dark:border-white/[.06]"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-xs font-medium">{task.title}</div>
                      {readiness && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] ${
                            ready
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-300'
                          }`}
                        >
                          {readiness}
                        </span>
                      )}
                    </div>
                    {task.description && (
                      <p className="mt-1 text-[10px] text-zinc-500">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-1 text-[10px] text-zinc-400">
                      {task.assignee} ·{' '}
                      {new Date(task.updatedAt).toLocaleTimeString('zh-CN')}
                    </div>
                  </div>
                  <select
                    aria-label={`团队任务状态 ${task.title}`}
                    value={task.status}
                    onChange={(event) =>
                      perform(() =>
                        updateTask(task.id, {
                          status: normalizeAgentTeamStatus(
                            event.target.value,
                          ),
                        }),
                      )
                    }
                    className="h-7 rounded-md border border-zinc-200 bg-white px-2 text-[10px] dark:border-white/10 dark:bg-zinc-800"
                  >
                    {(Object.keys(statusLabels) as AgentTeamTaskStatus[]).map(
                      (item) => (
                        <option
                          key={item}
                          value={item}
                          disabled={
                            ['in-progress', 'done'].includes(item) && !ready
                          }
                        >
                          {statusLabels[item]}
                        </option>
                      ),
                    )}
                  </select>
                  <button
                    type="button"
                    aria-label={`删除团队任务 ${task.title}`}
                    onClick={() => perform(() => removeAgentTeamTask(task.id))}
                    className="grid size-7 place-items-center rounded-md text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-2 dark:border-white/[.06]">
                  {task.dependencies.length > 0 ? (
                    task.dependencies.map((dependencyId) => (
                      <span
                        key={dependencyId}
                        className="inline-flex items-center gap-1 rounded bg-black/[.04] px-1.5 py-0.5 text-[9px] text-zinc-500 dark:bg-white/[.06]"
                      >
                        <Link2 size={9} />
                        {byId.get(dependencyId)?.title ?? dependencyId}
                      </span>
                    ))
                  ) : (
                    <span className="text-[9px] text-zinc-400">无依赖</span>
                  )}
                  {task.writeScopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded bg-violet-500/10 px-1.5 py-0.5 text-[9px] text-violet-600 dark:text-violet-300"
                    >
                      写入：{scope}
                    </span>
                  ))}
                  {automation ? (
                    <Link
                      href="/automations"
                      aria-label={`查看团队任务自动化 ${task.title}`}
                      className="inline-flex items-center gap-1 rounded bg-sky-500/10 px-1.5 py-0.5 text-[9px] text-sky-600 hover:bg-sky-500/15 dark:text-sky-300"
                    >
                      <CalendarClock size={9} />
                      {automation.title}
                      {automationStatus(automation) === 'active'
                        ? ' · 等待触发'
                        : automationStatus(automation) === 'error'
                          ? ' · 上次失败'
                          : automationStatus(automation) === 'ended'
                            ? ' · 已结束'
                            : ' · 未排期'}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      aria-label={`为团队任务创建自动化 ${task.title}`}
                      onClick={() =>
                        perform(() =>
                          createAgentTeamTaskAutomation(task.id),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] text-zinc-500 hover:bg-zinc-500/10 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      <CalendarClock size={9} />
                      创建自动化
                    </button>
                  )}
                  <details className="ml-auto">
                    <summary className="cursor-pointer list-none text-[9px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200">
                      管理依赖
                    </summary>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5">
                      {tasks
                        .filter((candidate) => candidate.id !== task.id)
                        .map((candidate) => (
                          <label
                            key={candidate.id}
                            className="inline-flex items-center gap-1.5 text-[9px] text-zinc-500"
                          >
                            <input
                              type="checkbox"
                              aria-label={`依赖 ${task.title} 于 ${candidate.title}`}
                              checked={task.dependencies.includes(candidate.id)}
                              onChange={(event) =>
                                changeTaskDependencies(
                                  task,
                                  candidate.id,
                                  event.target.checked,
                                )
                              }
                              className="size-3 accent-zinc-900 dark:accent-white"
                            />
                            {candidate.title}
                          </label>
                        ))}
                    </div>
                  </details>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
