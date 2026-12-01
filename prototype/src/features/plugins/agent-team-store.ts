'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';

export type AgentTeamTaskStatus =
  | 'todo'
  | 'in-progress'
  | 'blocked'
  | 'done';

export type AgentTeamTask = {
  id: string;
  title: string;
  description: string;
  status: AgentTeamTaskStatus;
  assignee: string;
  dependencies: string[];
  writeScopes: string[];
  sessionId?: string;
  automationId?: string;
  createdAt: number;
  updatedAt: number;
};

type AgentTeamState = {
  tasks: AgentTeamTask[];
  createTask: (
    input: Omit<AgentTeamTask, 'id' | 'createdAt' | 'updatedAt'>,
    maxTasks?: number,
  ) => AgentTeamTask;
  updateTask: (id: string, patch: Partial<AgentTeamTask>) => AgentTeamTask;
  removeTask: (id: string) => void;
  clearTasks: () => void;
};

const STATUSES = new Set<AgentTeamTaskStatus>([
  'todo',
  'in-progress',
  'blocked',
  'done',
]);

function stringIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.filter((item): item is string => typeof item === 'string')),
  );
}

function validateDependencies(
  tasks: AgentTeamTask[],
  dependencies: string[],
  taskId?: string,
) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  for (const dependency of dependencies) {
    if (dependency === taskId) throw new Error('任务不能依赖自身。');
    if (!byId.has(dependency)) {
      throw new Error(`依赖任务不存在：${dependency}`);
    }
  }
  const visit = (id: string, path: Set<string>): boolean => {
    if (!taskId) return false;
    if (id === taskId) return true;
    if (path.has(id)) return false;
    const task = byId.get(id);
    if (!task) return false;
    const nextPath = new Set(path).add(id);
    return task.dependencies.some((dependency) => visit(dependency, nextPath));
  };
  if (taskId && dependencies.some((dependency) => visit(dependency, new Set()))) {
    throw new Error('任务依赖形成了循环。');
  }
}

export function agentTeamTaskReady(
  task: Pick<AgentTeamTask, 'dependencies'>,
  tasks: AgentTeamTask[],
) {
  return task.dependencies.every(
    (dependency) => tasks.find((item) => item.id === dependency)?.status === 'done',
  );
}

export function normalizeAgentTeamStatus(
  value: unknown,
): AgentTeamTaskStatus {
  return typeof value === 'string' &&
    STATUSES.has(value as AgentTeamTaskStatus)
    ? (value as AgentTeamTaskStatus)
    : 'todo';
}

function normalizePersistedTasks(value: unknown): AgentTeamTask[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate, index) => {
    if (!candidate || typeof candidate !== 'object') return [];
    const task = candidate as Partial<AgentTeamTask>;
    if (
      typeof task.id !== 'string' ||
      typeof task.title !== 'string' ||
      typeof task.description !== 'string' ||
      typeof task.assignee !== 'string'
    ) {
      return [];
    }
    const createdAt =
      typeof task.createdAt === 'number' ? task.createdAt : Date.now() + index;
    return [
      {
        id: task.id,
        title: task.title,
        description: task.description,
        assignee: task.assignee,
        status: normalizeAgentTeamStatus(task.status),
        dependencies: stringIds(task.dependencies),
        writeScopes: stringIds(task.writeScopes),
        sessionId:
          typeof task.sessionId === 'string' ? task.sessionId : undefined,
        automationId:
          typeof task.automationId === 'string' ? task.automationId : undefined,
        createdAt,
        updatedAt:
          typeof task.updatedAt === 'number' ? task.updatedAt : createdAt,
      },
    ];
  });
}

function assertTaskReady(
  tasks: AgentTeamTask[],
  task: Pick<AgentTeamTask, 'id' | 'dependencies' | 'status'>,
) {
  if (!['in-progress', 'done'].includes(task.status)) return;
  if (!agentTeamTaskReady(task, tasks)) {
    throw new Error('依赖任务尚未完成，不能开始或完成任务。');
  }
}

export const useAgentTeamStore = create<AgentTeamState>()(
  persist(
    (set, get) => ({
      tasks: [],
      createTask: (input, maxTasks = 100) => {
        const now = Date.now();
        const dependencies = stringIds(input.dependencies);
        const writeScopes = stringIds(input.writeScopes);
        validateDependencies(get().tasks, dependencies);
        const status = normalizeAgentTeamStatus(input.status);
        const task: AgentTeamTask = {
          ...input,
          dependencies,
          writeScopes,
          status,
          id: createId('team-task'),
          createdAt: now,
          updatedAt: now,
        };
        assertTaskReady(get().tasks, task);
        const limit = Math.max(1, Math.min(200, Math.floor(maxTasks)));
        const retained = [...get().tasks, task];
        while (retained.length > limit) {
          const removableIndex = retained.findIndex(
            (candidate) =>
              !retained.some(
                (dependent) =>
                  dependent.id !== candidate.id &&
                  dependent.dependencies.includes(candidate.id),
              ),
          );
          if (removableIndex < 0) {
            throw new Error('任务数量已达上限，且较早任务仍被其他任务依赖。');
          }
          retained.splice(removableIndex, 1);
        }
        set({ tasks: retained });
        return task;
      },
      updateTask: (id, patch) => {
        const current = get().tasks.find((task) => task.id === id);
        if (!current) throw new Error(`Team task not found: ${id}`);
        const dependencies =
          patch.dependencies === undefined
            ? current.dependencies
            : stringIds(patch.dependencies);
        const writeScopes =
          patch.writeScopes === undefined
            ? current.writeScopes
            : stringIds(patch.writeScopes);
        validateDependencies(get().tasks, dependencies, id);
        const status =
          patch.status === undefined
            ? current.status
            : normalizeAgentTeamStatus(patch.status);
        const next: AgentTeamTask = {
          ...current,
          ...patch,
          id: current.id,
          dependencies,
          writeScopes,
          createdAt: current.createdAt,
          status,
          updatedAt: Date.now(),
        };
        const dependencyTasks = get().tasks.map((task) =>
          task.id === id ? next : task,
        );
        if (current.status === 'done' && status !== 'done') {
          const activeDependent = get().tasks.find(
            (task) =>
              task.dependencies.includes(id) &&
              ['in-progress', 'done'].includes(task.status),
          );
          if (activeDependent) {
            throw new Error(
              `「${activeDependent.title}」正在进行或已完成，不能回退该依赖任务。`,
            );
          }
        }
        assertTaskReady(dependencyTasks, next);
        set((state) => ({
          tasks: state.tasks.map((task) => (task.id === id ? next : task)),
        }));
        return next;
      },
      removeTask: (id) => {
        const dependent = get().tasks.find((task) =>
          task.dependencies.includes(id),
        );
        if (dependent) {
          throw new Error(`任务仍被「${dependent.title}」依赖，不能删除。`);
        }
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== id),
        }));
      },
      clearTasks: () => set({ tasks: [] }),
    }),
    {
      name: 'uw-next-agent-team-domain',
      version: 3,
      partialize: (state) => ({ tasks: state.tasks }),
      migrate: (persisted) => ({
        tasks: normalizePersistedTasks(
          (persisted as { tasks?: unknown } | undefined)?.tasks,
        ),
      }),
    },
  ),
);
