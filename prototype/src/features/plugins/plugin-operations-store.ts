'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PluginOperationState =
  | 'verifying'
  | 'applying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type PluginOperation = {
  id: string;
  pluginId: string;
  state: PluginOperationState;
  startedAt: number;
  updatedAt: number;
  error?: string;
};

type PluginOperationsState = {
  operations: PluginOperation[];
  run: (
    pluginId: string,
    apply: () => void | Promise<void>,
  ) => Promise<PluginOperation>;
  cancel: (id: string) => void;
  clearCompleted: () => void;
  reconcileInterrupted: () => number;
};

const cancelled = new Set<string>();

function operationId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `plugin-op-${crypto.randomUUID()}`
    : `plugin-op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

export const usePluginOperationsStore = create<PluginOperationsState>()(
  persist(
    (set, get) => {
      const update = (id: string, patch: Partial<PluginOperation>) => {
        set((state) => ({
          operations: state.operations.map((operation) =>
            operation.id === id
              ? { ...operation, ...patch, updatedAt: Date.now() }
              : operation,
          ),
        }));
        return get().operations.find((operation) => operation.id === id)!;
      };

      return {
        operations: [],
        run: async (pluginId, apply) => {
          const id = operationId();
          const now = Date.now();
          set((state) => ({
            operations: [
              ...state.operations.slice(-19),
              {
                id,
                pluginId,
                state: 'verifying',
                startedAt: now,
                updatedAt: now,
              },
            ],
          }));
          try {
            await wait(180);
            if (cancelled.has(id)) return update(id, { state: 'cancelled' });
            update(id, { state: 'applying' });
            await wait(220);
            if (cancelled.has(id)) return update(id, { state: 'cancelled' });
            await apply();
            return update(id, { state: 'completed' });
          } catch (error) {
            return update(id, {
              state: 'failed',
              error: error instanceof Error ? error.message : String(error),
            });
          } finally {
            cancelled.delete(id);
          }
        },
        cancel: (id) => {
          cancelled.add(id);
          const operation = get().operations.find((item) => item.id === id);
          if (
            operation &&
            (operation.state === 'verifying' || operation.state === 'applying')
          ) {
            update(id, { state: 'cancelled' });
          }
        },
        clearCompleted: () =>
          set((state) => ({
            operations: state.operations.filter(
              (operation) =>
                operation.state === 'verifying' ||
                operation.state === 'applying',
            ),
          })),
        reconcileInterrupted: () => {
          let count = 0;
          set((state) => ({
            operations: state.operations.map((operation) => {
              if (
                operation.state !== 'verifying' &&
                operation.state !== 'applying'
              ) {
                return operation;
              }
              count += 1;
              return {
                ...operation,
                state: 'failed',
                error: '操作在页面关闭时中断，请重新安装。',
                updatedAt: Date.now(),
              };
            }),
          }));
          return count;
        },
      };
    },
    {
      name: 'uw-next-plugin-operations-domain',
      version: 1,
      partialize: (state) => ({ operations: state.operations }),
    },
  ),
);

export const pluginOperationLabels: Record<PluginOperationState, string> = {
  verifying: '验证中',
  applying: '应用中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
};
