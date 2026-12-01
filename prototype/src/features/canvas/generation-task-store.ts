'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';
import type {
  CanvasNodeType,
  GenerationTask,
  GenerationTaskStatus,
} from '@/lib/types';

const MAX_TASKS = 240;

type StartGenerationTaskInput = Pick<
  GenerationTask,
  'nodeId' | 'nodeType' | 'kind' | 'title' | 'model' | 'prompt'
> & {
  status?: GenerationTaskStatus;
};

type GenerationTaskState = {
  tasks: GenerationTask[];
  startTask: (input: StartGenerationTaskInput) => string;
  updateTask: (id: string, patch: Partial<GenerationTask>) => void;
  removeTask: (id: string) => void;
  clearNodeTasks: (nodeId: string) => void;
  clearTasks: () => void;
  reconcileInterruptedTasks: () => number;
};

export const useGenerationTaskStore = create<GenerationTaskState>()(
  persist(
    (set, get) => ({
      tasks: [],
      startTask: (input) => {
        const now = Date.now();
        const id = createId('task');
        set((state) => ({
          tasks: [
            {
              ...input,
              id,
              status: input.status ?? 'running',
              createdAt: now,
              updatedAt: now,
            },
            ...state.tasks,
          ].slice(0, MAX_TASKS),
        }));
        return id;
      },
      updateTask: (id, patch) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === id
              ? { ...task, ...patch, updatedAt: Date.now() }
              : task,
          ),
        })),
      removeTask: (id) =>
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== id),
        })),
      clearNodeTasks: (nodeId) =>
        set((state) => ({
          tasks: state.tasks.filter((task) => task.nodeId !== nodeId),
        })),
      clearTasks: () => set({ tasks: [] }),
      reconcileInterruptedTasks: (): number => {
        const active = get().tasks.filter(
          (task) => task.status === 'running' || task.status === 'queued',
        );
        if (active.length === 0) return 0;
        const activeIds = new Set(active.map((task) => task.id));
        set((state) => ({
          tasks: state.tasks.map((task) =>
            activeIds.has(task.id)
              ? {
                  ...task,
                  status: 'interrupted',
                  error: '任务因应用刷新或运行时重启而中断。',
                  updatedAt: Date.now(),
                }
              : task,
          ),
        }));
        return active.length;
      },
    }),
    {
      name: 'uw-next-generation-tasks',
      version: 1,
      partialize: (state) => ({ tasks: state.tasks }),
    },
  ),
);

export function generationKindForNode(
  type: CanvasNodeType,
): GenerationTask['kind'] {
  if (type === 'text') return 'text';
  if (type === 'audio-gen' || type === 'audio-input') return 'audio';
  if (type === '3d-gen') return '3d';
  if (
    type === 'video-gen' ||
    type === 'video-input' ||
    type === 'stage' ||
    type === 'filmboard'
  ) {
    return 'video';
  }
  return 'image';
}
